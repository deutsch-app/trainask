// "Run now": the board when you're late. A runner moves at the pace you need, beside the speed to aim for; below, you race
// a marker that shows where you'd have to be.

import { memo } from "react";
import { fmtSec } from "../../../core/time.ts";
import { cx } from "../../../ui/cx.ts";
import { Icon } from "../../../ui/Icon.tsx";
import { useT } from "../../../ui/T.tsx";
import { Flaps } from "../../../ui/Ticking.tsx";
import { rideEngine, type BoardOf, type RunView } from "../../ride/index.ts";
import { Departing } from "./parts.tsx";
import css from "./run.module.css";

const NAMES = ["easy", "fast", "jog", "run"] as const;
const Leg = ({ far }: { far?: boolean }) => <g className={cx(css.leg, far && css.far)}><path d="M30 44V60" /><g className={css.shin}><path d="M30 60V75H36" /></g></g>;
const Arm = ({ far }: { far?: boolean }) => <g className={cx(css.arm, far && css.far)}><path d="M34 25V37" /><g className={css.fore}><path d="M34 37V48" /></g></g>;
/** A runner made of bones: hip and shoulder turn, knee and elbow bend. The strides are pure CSS (transform only). Drawn once. */
const Runner = memo(function Runner() {
  return (
    <div className={css.stage} aria-hidden="true">
      <i className={css.wind} /><i className={css.wind} /><i className={css.wind} />
      <svg className={css.runner} viewBox="0 0 72 80"><g className={css.bob}><Arm far /><Leg far /><path className={css.body} d="M30 44L34 24" /><circle cx="38" cy="12" r="7" /><Leg /><Arm /></g></svg>
      <i className={css.ground} />
    </div>
  );
});

function useVerdict({ verdict, gap, place, vague }: RunView): string {
  const t = useT();
  if (verdict === "ok" || verdict === "go") return t(`run.${verdict}`);
  if (verdict === "away") return t("run.away", { place });
  if (verdict === "slow") return gap == null ? t("run.slowOnly") : gap >= 90 ? t("run.slowMin", { n: Math.round(gap / 60) }) : t("run.slow", { n: gap });
  return t(vague ? "run.vague" : "run.measuring");
}
const at = (part: number) => ({ transform: `translate3d(${(part * 100).toFixed(1)}%,0,0)` });

export function Run({ b }: { b: BoardOf<"run"> }) {
  const t = useT(), { run } = b, name = NAMES[run.i] ?? "run", verdict = useVerdict(run);
  return (
    <>
      <Departing ride={b.ride} />
      <div className={css.run} data-pace={name} data-verdict={run.verdict} data-vague={run.vague || undefined}>
        <div className={css.hero}>
          <Runner />
          <div className={css.aim}><p className={css.word}>{t(`run.${name}`)}</p><p className={css.speed}><b><Flaps text={String(run.kmh)} /></b><span>km/h</span></p></div>
        </div>
        <p className={css.verdict}><Icon name={run.verdict === "ok" ? "check" : run.verdict === "away" ? "alert" : "run"} size={22} /><span>{verdict}</span></p>
        <div className={css.race} aria-hidden="true"><i className={css.due} style={at(run.due)}><b /></i><i style={at(run.done)}><b /></i><span className={css.end}>{run.sign}</span></div>
        <dl className={css.facts}>
          <div><dd>{fmtSec(run.secs).replace(" min", "")}</dd><dt>{t("run.left")}</dt></div>
          <div><dd>~{run.meters} m</dd><dt lang="de">{t("run.to", { place: run.place })}</dt></div>
          <div><dd>{run.you == null ? "–" : `${run.you} km/h`}</dd><dt>{t("run.you")}</dt></div>
        </dl>
        <div className={css.foot}><small>{t("run.care")}</small>{!run.norun && <button type="button" data-do="run-no" onClick={() => rideEngine.send("run-no")}>{t("run.cant")}</button>}</div>
      </div>
    </>
  );
}
