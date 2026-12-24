// The end: the last bit on foot, and "You're there" with your train at the buffer stop.

import { useEffect, useRef, useState } from "react";
import { changesText } from "../../../core/format.ts";
import { dur, hm, lateLook } from "../../../core/time.ts";
import { cx } from "../../../ui/cx.ts";
import { Icon } from "../../../ui/Icon.tsx";
import { useT } from "../../../ui/T.tsx";
import { Flaps } from "../../../ui/Ticking.tsx";
import { openAid } from "../../aid/index.ts";
import { rideEngine, type BoardOf } from "../../ride/index.ts";
import { Act, Acts, Fact, Label, Main, StopName, Strip } from "./parts.tsx";
import css from "./board.module.css";
import done from "./arrived.module.css";

export function LastWalk({ b }: { b: BoardOf<"lastWalk"> }) {
  const t = useT();
  return (
    <>
      <div className={css.top}><span className={css.to}>{t("b.lastWalk")}</span></div>
      <Main><Fact big={b.minutes} unit="min">{b.to}</Fact></Main>
      <Strip icon="walk">{t("b.toGoShort", { m: b.meters })}</Strip>
    </>
  );
}

/** First the planned time, a moment later it flips to the real one, once. */
function ArrivalTime({ planned, end }: { planned: string; end: string }) {
  const [shown, setShown] = useState(planned), first = useRef(true);
  useEffect(() => {
    const timer = setTimeout(() => { first.current = false; setShown(end); }, first.current ? 900 : 0);
    return () => clearTimeout(timer);
  }, [end]);
  return <p className={done.time}><Flaps text={hm(shown)} /></p>;
}
/** When you arrived, compared with the plan you started with. */
export function Arrived({ b }: { b: BoardOf<"arrived"> }) {
  const t = useT(), { later: n } = b;
  return (
    <>
      <div className={done.scene} aria-hidden="true"><span className={done.train}><i /><i /><i /></span><span className={done.buffer} /></div>
      <Label>{t("b.done")}</Label>
      <StopName name={b.to} />
      <ArrivalTime planned={b.planned} end={b.end} />
      <p className={cx(done.verdict, n < 0 ? done.ok : lateLook(n) === "late" ? done.late : lateLook(n) === "ok" && done.ok)}>{n === 0 ? t("fin.onTime") : t(n < 0 ? "fin.early" : "fin.late", { n: Math.abs(n) })}</p>
      {b.claim && <button type="button" className={done.claim} data-do="claim" onClick={() => openAid("claim")}><span>{t("mb.btn")}</span><Icon name="right" size={20} /></button>}
      <p className={done.facts}>{[dur(b.minutes), t("fin.stations", { n: b.stations }), changesText(b.changes)].map((x) => <span key={x}>{x}</span>)}</p>
      <Acts><Act send="end" onClick={() => rideEngine.end()}>{t("b.finish")}</Act></Acts>
    </>
  );
}
