// The timeline of one connection: where to stand, what to board, where to get off, how tight each change is.

import { type CSSProperties, type ReactNode } from "react";
import type { Leg, Trip } from "../../../../shared/contracts.ts";
import { short } from "../../core/format.ts";
import { hm } from "../../core/time.ts";
import { colorOf, isRide } from "../../core/transport.ts";
import { goalName } from "../../core/trip.ts";
import { cx } from "../../ui/cx.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useT } from "../../ui/T.tsx";
import { RideRow } from "./RideRow.tsx";
import { AskedFor } from "./Change.tsx";
import { useQueryOf } from "./shown.ts";
import { WalkRow } from "./WalkRow.tsx";
import "./tokens.css";
import css from "./Timeline.module.css";

/** The timeline of a trip. current: the leg you're at, everything before it is faded; -1: not under way. */
export interface TimelineProps { trip: Trip; current?: number }

const Row = ({ look, now, color, children }: { look: string; now?: boolean; color?: string; children: ReactNode }) => (
  <li className={cx(css.leg, look)} aria-current={now ? "step" : undefined} style={color ? { "--c": color } as CSSProperties : undefined}><i className={css.rail} /><div className={css.body}>{children}</div></li>
);

/** "Tight: if you still catch the 8 here …" after the ride that overtakes it. */
function ChanceRow({ trip, leg }: { trip: Trip; leg: Leg }) {
  const t = useT(), c = trip.chance;
  if (!c || c.off || !isRide(leg) || leg.tripId !== c.with) return null;
  return <Row look={cx(css.walk, css.chance)}><p className={css.missed}><Icon name="alert" size={18} /><span>{t(c.live ? "ah.trip" : "ah.maybe", { stop: short(c.stop), line: c.line, time: hm(c.dep), end: hm(c.end) })}</span></p></Row>;
}

export function Timeline({ trip, current = -1 }: TimelineProps) {
  useT();
  const query = useQueryOf(trip);
  const { legs } = trip;
  return (
    <AskedFor value={query}>
      <ol className={css.tl}>
        {legs.map((leg, li) => {
          const now = current >= 0 && li === current, when = now ? css.now : li < current && css.past;
          return [
            isRide(leg) ? <Row key={li} look={cx(css.ride, leg.cancelled && css.off, when)} now={now} color={colorOf(leg.mode)}><RideRow legs={legs} li={li} ride={leg} /></Row>
              : <Row key={li} look={cx(css.walk, when)} now={now}><WalkRow legs={legs} li={li} /></Row>,
            <ChanceRow key={`c${li}`} trip={trip} leg={leg} />,
          ];
        })}
        <Row look={css.goal!}><div className={css.stop}><time>{hm(trip.end)}</time><b>{goalName(legs.at(-1)!, query?.to.name)}</b><Icon name="flag" size={22} /></div></Row>
      </ol>
    </AskedFor>
  );
}
