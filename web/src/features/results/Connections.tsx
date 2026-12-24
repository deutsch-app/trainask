// The list of connections as a train graph: all rows share one time axis.

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type RefObject } from "react";
import type { Query } from "../../../../shared/contracts.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { useSettings } from "../../app/stores/settings.ts";
import { show } from "../../app/stores/view.ts";
import { onTick } from "../../app/ticker.ts";
import { now } from "../../core/clock.ts";
import { capital } from "../../core/format.ts";
import { dayLabel, hm } from "../../core/time.ts";
import { firstRide, isCancelled } from "../../core/trip.ts";
import { Button } from "../../ui/Button.tsx";
import { useCarry } from "../../ui/carry.ts";
import { cx } from "../../ui/cx.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useLang, useT } from "../../ui/T.tsx";
import { useTick } from "../../ui/Ticking.tsx";
import { boardVehicle } from "../aid/index.ts";
import { axisOf, place, ticksOf, type Axis } from "./axis.ts";
import { loadLater, useLater } from "./later.ts";
import { firstOpen, inOrder, maybeHere, rowsOf, tagsOf } from "./list.ts";
import { GoneRow, HereRow, TripRow } from "./Rows.tsx";
import { Star } from "./Star.tsx";
import { tellStation } from "./tellStation.ts";
import css from "./results.module.css";

const REDRAW = 5 * 60_000; // the axis starts at "now": left open for long, it moves on
/** The rows of the search you've seen already: only new ones slide in, also after coming back from a trip. */
let seen: { query: Query | null; keys: Set<string> } = { query: null, keys: new Set() };

export function Connections() {
  const t = useT(), lang = useLang(), { trips: stored, cancelled, here, walk, answers, query } = useSearch(), moreTime = useSettings((s) => s.moreTime), later = useLater();
  const graph = useRef<HTMLDivElement>(null), scale = useRef<HTMLDivElement>(null);
  useTick(() => `${Math.floor(now() / REDRAW)} ${axisOf(stored).live}`);
  const trips = inOrder(stored), axis = axisOf(trips), ticks = ticksOf(axis), rows = rowsOf(trips, cancelled);
  const dayAt = firstRide(trips[0]!).dep, day = useTick(() => capital(dayLabel(dayAt)));
  const open = useTick(() => { const x = firstOpen(trips); return x ? trips.indexOf(x) : -1; }), standing = useTick(() => maybeHere(here));

  const known = seen.query === query ? seen.keys : null;
  let n = 0;
  const enter = rows.map((x) => (known?.has(x.key) ? -1 : Math.min(n++, 8)));
  useEffect(() => { seen = { query, keys: new Set(rows.map((x) => x.key)) }; });
  useNow(graph, axis);
  useCarry("results", "trip", () => [...(graph.current?.querySelectorAll(`[data-i="${useSearch.getState().sel}"] [data-time]`) ?? [])], () => [scale.current]);
  useEffect(() => () => tellStation(null), []);

  const answer = answers?.[lang], tricky = query?.arriveBy || isCancelled(trips[0]!);
  const lines = ticks.map((x) => { const p = `${place(axis, x).toFixed(2)}%`; return `,transparent calc(${p} - .5px),rgb(var(--white)/.22) calc(${p} - .5px) calc(${p} + .5px),transparent calc(${p} + .5px)`; }).join("");
  const none = !!query?.arriveBy || later.none === query;
  // nothing later: the button goes, and what had the focus stays near it
  const wasNone = useRef(none);
  useEffect(() => { if (none && !wasNone.current && document.activeElement === document.body) [...(graph.current?.querySelectorAll("button") ?? [])].at(-1)?.focus({ preventScroll: true }); wasNone.current = none; }, [none]);
  return (
    <>
      {answer && tricky && <p className={css.answer}>{answer}</p>}
      <div className={css.dayrow}><h2>{day}</h2><Star /></div>
      {walk ? <p className={css.walkline}><Icon name="walk" size={20} /><span>{t("rs.walk", { n: walk })}</span></p> : null}
      <div className={cx(css.graph, axis.live && css.live)} ref={graph} style={{ "--ticks": `linear-gradient(90deg,transparent 0${lines},transparent 100%)` } as CSSProperties}>
        <div className={css.axis} ref={scale} aria-hidden="true">
          {ticks.map((x) => <i key={x} style={{ transform: `translateX(${place(axis, x).toFixed(2)}%)` }}><span>{hm(x)}</span></i>)}
          {axis.live && <i className={css.now}><span>{t("rs.now")}</span></i>}
        </div>
        <ol className={css.cons} aria-label={t("results.title")} onPointerLeave={() => tellStation(null)}>
          {here && standing && <HereRow dep={here} onBoard={() => boardVehicle(here, query?.to ?? null, { inside: true })} />}
          {rows.map((x, i) => (x.is === "gone"
            ? <GoneRow key={x.key} dep={x.dep} enter={enter[i]!} />
            : <TripRow key={x.key} trip={x.trip} i={stored.indexOf(x.trip)} axis={axis} day={dayAt} first={x.trip === trips[open]} tags={tagsOf(x.trip, trips, moreTime)} enter={enter[i]!}
                onOpen={() => { search.select(stored.indexOf(x.trip)); show("trip"); }} />))}
        </ol>
      </div>
      {!none && <Button wide className={css.more} aria-disabled={later.busy === query} onClick={() => { void loadLater(); }}>{t("results.later")}</Button>}
    </>
  );
}

/** Where "now" is, on the scale and in every ribbon. Moved without drawing anything again. */
function useNow(graph: RefObject<HTMLDivElement | null>, axis: Axis) {
  useLayoutEffect(() => {
    let was = "";
    const mark = () => { const x = `${Math.min(100, place(axis, now())).toFixed(1)}%`; if (x !== was) graph.current?.style.setProperty("--now", was = x); };
    mark();
    return onTick(mark);
  });
}
