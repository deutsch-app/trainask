import { memo, useLayoutEffect, useRef } from "react";
import type { RideMode } from "../../../../../shared/contracts.ts";
import { kindOf, type Kind } from "../../../core/transport.ts";
import { cx } from "../../../ui/cx.ts";
import { nudge } from "./loop.ts";
import { observeRail } from "./rail.ts";
import { runStrip, type StripStop } from "./strip.ts";
import { times, type RailRide } from "./times.ts";
import "../tokens.css";
import css from "./rails.module.css";

const LOOK: Record<Kind, string | undefined> = { train: css.train, "S-Bahn": css.s, "U-Bahn": css.u, tram: css.tram, bus: css.bus, ferry: css.ferry, walk: css.train };
const LONG = ["HIGHSPEED_RAIL", "LONG_DISTANCE", "NIGHT_RAIL"];
const cars = (mode: RideMode) => (["bus", "ferry"].includes(kindOf(mode)) ? 0 : LONG.includes(mode) ? 2 : 1);

/** The line's name on the engine, then its cars. */
const Shape = ({ line, mode }: { line: string; mode: RideMode }) => <><b>{line}</b>{cars(mode) > 0 && <i />}{cars(mode) > 1 && <i />}</>;

/**
 * One track with its trains. It only shows what the text beside it says, so screen readers skip it.
 * It moves and cleans up by itself; a train with a new tripId (or planned time) rolls in, one with new times glides on.
 * still: these trains were on screen before, they don't roll in again.
 */
export const Rail = memo(function Rail({ trains, className, still = false }: { trains: readonly RailRide[]; className?: string; still?: boolean }) {
  const el = useRef<HTMLSpanElement>(null), first = useRef(still);
  useLayoutEffect(() => observeRail(el.current!, { still: first.current }), []);
  useLayoutEffect(nudge, [trains]);
  return (
    <span ref={el} className={cx(css.rail, className)} aria-hidden="true">
      {trains.map((ride) => {
        const at = times(ride);
        return <span key={`${ride.tripId}|${ride.planned ?? ""}|${ride.cancelled ? 1 : 0}`} className={cx(css.tr, LOOK[kindOf(ride.mode)], ride.cancelled && css.off)} data-arr={at.arr} data-dep={at.dep} data-off={ride.cancelled ? "" : undefined}><Shape line={ride.line} mode={ride.mode} /></span>;
      })}
    </span>
  );
});

/** Your train stands, the stations come toward it. stops in travel order. */
export function StopStrip({ ride, stops, className }: { ride: { line: string; mode: RideMode }; stops: readonly StripStop[]; className?: string }) {
  const el = useRef<HTMLDivElement>(null), belt = useRef<HTMLDivElement>(null), strip = useRef<ReturnType<typeof runStrip>>(null);
  useLayoutEffect(() => {
    const mine = strip.current = runStrip(el.current!, belt.current!);
    return () => mine.stop();
  }, []);
  useLayoutEffect(() => strip.current?.update([...stops]), [stops]);
  return (
    <div ref={el} className={cx(css.strip, className)} aria-hidden="true">
      <div ref={belt} className={css.belt} />
      <span className={css.now}><span className={cx(css.tr, LOOK[kindOf(ride.mode)])}><Shape line={ride.line} mode={ride.mode} /></span></span>
    </div>
  );
}
