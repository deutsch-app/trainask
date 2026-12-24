// A change: how much of the gap you walk, what is left over, whether to hurry, and what happens if you miss it.

import { createContext, useContext } from "react";
import type { Leg, Query } from "../../../../shared/contracts.ts";
import { useSettings } from "../../app/stores/settings.ts";
import { changePace, IMPOSSIBLE, type ChangePace } from "../../core/pace.ts";
import { fmtSec, mins } from "../../core/time.ts";
import { isWalk, previousRide } from "../../core/transport.ts";
import { spareMinutes } from "../../core/trip.ts";
import { cx } from "../../ui/cx.ts";
import { Icon } from "../../ui/Icon.tsx";
import { Note } from "../../ui/signs.tsx";
import { useT } from "../../ui/T.tsx";
import { missedLine, useMissed } from "./ifMissed.ts";
import css from "./Timeline.module.css";

/** What the trip was planned with: the way on goes to the same place. */
export const AskedFor = createContext<Query | null>(null);

/** The change before ride `li` as a bar: the grey part you walk, the green part is yours. */
export function Gauge({ legs, li }: { legs: Leg[]; li: number }) {
  const t = useT(), spare = spareMinutes(legs, li);
  if (spare == null) return null;
  const gap = Math.max(1, mins(legs[previousRide(legs, li)]!.arr, legs[li]!.dep)), way = Math.max(0, gap - spare);
  return (
    <span className={cx(css.gauge, spare <= 2 && css.tight)}>
      <span className={css.bar} aria-hidden="true"><i style={{ width: `${Math.min(100, (way / gap) * 100).toFixed(1)}%` }} /></span>
      <small>{spare < 0 ? t("tr.short", { n: -spare }) : <>{way > 0 && `${t("tr.way", { n: way })}, `}<b>{t("tr.spare", { n: spare })}</b></>}</small>
    </span>
  );
}

/** Below the bar: what happens if you miss this change (nothing if it isn't known). */
export function IfMissed({ legs, li }: { legs: Leg[]; li: number }) {
  useT();
  const known = useMissed((s) => s.known), query = useContext(AskedFor), line = missedLine(known, legs, li, query);
  return line && <p className={cx(css.missed, line.bad && css.bad)}><Icon name="clock" size={18} /><span>{line.text}</span></p>;
}

function PaceNote({ pace }: { pace: ChangePace }) {
  const t = useT(), { i, line, seconds, meters, floors } = pace;
  return (
    <Note look={i >= 3 ? "bad" : "warn"} icon={pace.icon}><b>{t(`pace.${pace.key}`)}</b>{" "}
      {i === IMPOSSIBLE ? t("pace.cant", { line }) : t("pace.for", { time: fmtSec(seconds), m: Math.round(meters) }) + (floors ? t("pace.floors", { n: floors }) : "")}
    </Note>
  );
}

/** On the card of ride `li`. The bar is there only if you change without a walk: otherwise the walk has it. */
export function ChangeNote({ legs, li }: { legs: Leg[]; li: number }) {
  const moreTime = useSettings((s) => s.moreTime), pace = changePace(legs, li, moreTime), before = legs[li - 1];
  return (
    <>
      {before && !isWalk(before) && <><Gauge legs={legs} li={li} /><IfMissed legs={legs} li={li} /></>}
      {pace && pace.i >= 1 && <PaceNote pace={pace} />}
    </>
  );
}
