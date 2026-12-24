// The live station: every platform is a track, its trains glide in and out in real time.
// Above it a row of figures and a ticker, like at a stock exchange: lines are the shares, delay is the price.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AtStop } from "../../../../shared/contracts.ts";
import { now } from "../../core/clock.ts";
import { short } from "../../core/format.ts";
import { hm, LATE } from "../../core/time.ts";
import { cx } from "../../ui/cx.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useT } from "../../ui/T.tsx";
import { TickingFlaps } from "../../ui/Ticking.tsx";
import { useIsPhone } from "../../ui/useMedia.ts";
import { along, railSpan } from "../vehicle/index.ts";
import { ChooseStation } from "./ChooseStation.tsx";
import { runStation } from "./engine.ts";
import { Chart, KindSwitch, Quotes, Ticker } from "./Figures.tsx";
import { Lanes } from "./Lanes.tsx";
import { useStation } from "./store.ts";
import css from "./station.module.css";

/** at: show this station, without touching the one you chose. Left out: yours, or the nearest; beside your results (computers) the one where they start. */
export interface StationProps { at?: AtStop & { name?: string } }

/** The minutes above the rails. */
function Scale() {
  const t = useT();
  useIsPhone(); // the rails show 15 or 20 minutes
  const all = railSpan();
  return (
    <div className={css.scale} aria-hidden="true"><span /><div>
      {[0, 5, 10, 15].filter((m) => m < all).map((m) => <span key={m} style={{ left: `${along(m, all) * 100}%` }}>{m || t("st.nowMark")}</span>)}
      <span className={css.end}>{all} {t("st.min")}</span>
    </div></div>
  );
}
function Message() {
  const t = useT(), { data, failure, kind } = useStation();
  const empty = data && !data.trains.length;
  const text = failure ? (data ? t("st.asOf", { time: hm(data.checked) }) : failure.offline ? t("err.offline") : failure.text)
    : empty ? t(kind === "rail" && !data.platforms.length ? "st.noneRail" : "st.none") : "";
  return <p className={cx(css.msg, !failure && css.quietly)} role="status" hidden={!text}>{text}</p>;
}

export function StationBoard({ at }: StationProps) {
  const t = useT(), { data, name, failure, loading, picture } = useStation(), [choosing, setChoosing] = useState(false);
  const stop = !at ? "" : JSON.stringify("stopId" in at ? { stopId: at.stopId } : { lat: at.lat, lon: at.lon });
  useLayoutEffect(() => runStation(stop ? JSON.parse(stop) as AtStop : null), [stop]);
  // coming back to a station that is already there: nothing rolls in again
  const [still, setStill] = useState(() => !!useStation.getState().data);
  useEffect(() => setStill(false), []);
  // the button you were on is gone (its platform is no longer free, its train has left): the focus goes to the station's name
  const root = useRef<HTMLElement>(null), title = useRef<HTMLButtonElement>(null), inside = useRef(false);
  useLayoutEffect(() => {
    if (inside.current && document.activeElement === document.body) title.current?.focus({ preventScroll: true });
  }, [picture]);

  return (
    <section ref={root} className={cx(css.station, loading && css.loading, !data?.trains.length && css.nothing)} aria-label={t("st.title")}
      onFocus={() => { inside.current = true; }} onBlur={() => { inside.current = false; }}>
      <header className={css.head}>
        <button ref={title} type="button" className={css.name} onClick={() => setChoosing(true)}>
          <span>{short(name) || (data || failure ? t("st.title") : "")}</span><Icon name="down" size={22} /><span className="sr">{t("st.change")}</span>
        </button>
        <TickingFlaps text={() => hm(now())} className={css.clock} />
      </header>
      <div className={css.row}><Quotes /><KindSwitch /><Chart /></div>
      <Ticker />
      <Scale />
      <Message />
      {data && picture && <Lanes picture={picture} kind={data.kind} stop={data.stop} still={still} />}
      <p className={css.foot}>{t("st.live")}. {t("st.limit", { n: LATE })}</p>
      {choosing && <ChooseStation onClose={() => setChoosing(false)} />}
    </section>
  );
}
