// One platform (or one line, if nobody knows the platform): its sign, its next train in words, its rail.

import { memo, useLayoutEffect, useRef, useState } from "react";
import type { StationKind } from "../../../../shared/contracts.ts";
import { hm, lateLook } from "../../core/time.ts";
import { trackText } from "../../core/transport.ts";
import { cx } from "../../ui/cx.ts";
import { flip } from "../../ui/flip.ts";
import { LineBadge } from "../../ui/signs.tsx";
import { useT } from "../../ui/T.tsx";
import { openVehicle, Rail } from "../vehicle/index.ts";
import { whereTo } from "./names.ts";
import type { LaneView } from "./picture.ts";
import css from "./station.module.css";

/** Flaps once the time really changes: until then it is a plain text, which costs nothing. */
function Time({ text, late }: { text: string; late: boolean }) {
  const el = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const at = el.current!;
    if (at.dataset.v) flip(at, text); else { at.dataset.v = text; at.textContent = text; }
  }, [text]);
  return <span ref={el} className={cx(css.time, late && css.late)} />;
}
/** A short red or green light over the time when the delay of this train changes. */
function useGlow(trip: string | undefined, late: number, shown: boolean) {
  const el = useRef<HTMLElement>(null), was = useRef({ trip, late });
  useLayoutEffect(() => {
    const before = was.current;
    was.current = { trip, late };
    if (!shown || !el.current || !trip || before.trip !== trip || before.late === late) return;
    el.current.dataset.to = late > before.late ? "later" : "earlier";
    el.current.animate([{ opacity: 0 }, { opacity: 0.55, offset: 0.2 }, { opacity: 0 }], { duration: 1400, easing: "ease-out" });
  }, [trip, late, shown]);
  return el;
}

interface LaneProps { view: LaneView; order: number; kind: StationKind; stop: string; still: boolean }
export const Lane = memo(function Lane({ view, order, kind, stop, still }: LaneProps) {
  const t = useT(), { platform, look, first, next, late, trains, wish } = view;
  const [arriving, setArriving] = useState(!still && order < 8), [delay] = useState(order * 25); // the first ones come one after the other, once
  const glow = useGlow(first?.tripId, late, look !== "free" && look !== "far");

  const word = t(kind === "rail" ? "st.track" : "st.stop"), name = trackText(platform), free = look === "free" || !first, off = look === "off";
  const place = first && whereTo(first, kind, stop), to = place ? (place.from ? t("st.from", { place: place.name }) : place.name) : "";
  const after = !free ? "" : !first ? "" : first.cancelled ? `${hm(first.planned)} ${t("st.tickOff")}` : t("st.next", { time: hm(first.dep) });
  const state = off ? t("st.tickOff") : look === "in" ? t(first?.ends ? "st.ends" : "st.here") : look === "out" ? t("st.leaving") : look === "near" ? t("st.arriving") : "";
  // a minute or two is no trouble: only the small number tells it. Red starts at three
  const few = !free && !first.cancelled && lateLook(late) === "few", aside = free ? "" : few ? `+${late}` : late || first.cancelled ? hm(first.planned) : "";
  const said = [
    platform && `${word} ${name}`,
    ...(free ? [t("st.free"), after] : [
      t(first.ends ? "st.sayEnds" : "st.say", { line: first.line, to, time: hm(first.cancelled ? first.planned : first.dep) }),
      late > 0 && !first.cancelled && t("st.sayLate", { n: late }),
      !(look === "in" && first.ends) && state,
      off && next && t("st.next", { time: hm(next.dep) }),
    ]),
  ].filter(Boolean).join(", ");

  return (
    <li className={cx(css.lane, arriving && css.new, wish && css.wish)} data-look={look} style={arriving ? { animationDelay: `${delay}ms` } : undefined} onAnimationEnd={() => setArriving(false)}>
      <button type="button" className={css.go} aria-disabled={!next || undefined} onClick={() => { if (next) openVehicle({ ...next, from: stop, to: "" }); }}>
        <span className={cx(css.tile, name.length > 3 && css.small)} aria-hidden="true">
          {platform ? <><small>{word}</small><b>{name}</b>{!free && first.section && <small>{first.section}</small>}</> : first && <LineBadge line={first.line} mode={first.mode} className={css.badge} />}
        </span>
        <span className={css.main} aria-hidden="true">
          <span className={css.text}>
            <b className={css.to}>{free ? t("st.free") : to}</b>
            <small className={css.state}>{state}</small>
            <span className={cx(css.when, few && css.few)} data-was={aside}>
              {free ? <span className={css.time}>{after}</span> : first.cancelled ? <span className={css.time} /> : <Time text={hm(first.dep)} late={lateLook(late) === "late"} />}
              <i ref={glow} className={css.glow} />
            </span>
          </span>
          <Rail trains={trains} still={still} />
        </span>
        <span className="sr">{said}</span>
      </button>
    </li>
  );
});
