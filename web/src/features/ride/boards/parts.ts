// Facts several boards share: the other way on and what it costs, the divided train, what is wrong with a ride.

import type { Ride, Split, Trip } from "../../../../../shared/contracts.ts";
import { liveTrip, useRide } from "../../../app/stores/ride.ts";
import { chanceNow } from "../../../core/chance.ts";
import { useMe } from "../../../app/stores/me.ts";
import { now } from "../../../core/clock.ts";
import { mins } from "../../../core/time.ts";
import type { Where } from "../../../core/where.ts";
import { inVehicle } from "../look/you.ts";
import { firstWay, newRide } from "../look/ways.ts";
import type { ChanceView, Cost, OtherView, Question, Say } from "../view.ts";

/** "Take the RE60 at 15:12" from what's already loaded. */
export function otherNow(): OtherView {
  const { alt } = useRide.getState(), way = firstWay(), ride = way && newRide(way);
  if (way && ride) return { is: "way", ride, end: way.trip.end };
  if (alt && "loading" in alt) return { is: "loading" };
  return { is: "none", why: alt && "error" in alt ? (alt.errorKey ? { k: alt.errorKey } : alt.error || null) : null };
}
/** What the way round costs you. Compared with the live times, not with the delay your phone measured. */
export function costNow(): Cost {
  const way = firstWay(), end = liveTrip()?.end;
  if (!way || !end) return null;
  const n = mins(end, way.trip.end);
  return n <= 0 ? { is: "arrives", at: way.trip.end } : { is: "later", n, much: n > 20 };
}
/** This train is divided on the way, and part of it goes somewhere else: until that stop is behind you. */
export function splitAhead(ride: Ride, where: Where): Split | null {
  const { split } = ride;
  if (!split?.at) return null;
  if (!inVehicle(where)) return split;
  const next = ride.stops.findIndex((s) => s.name === where.next?.name);
  return next >= 0 && ride.stops.slice(next).some((s) => s.name === split.at) ? split : null;
}
/** Buses only stop if someone wants to get off. Not before the bus has left the stop in front of yours. */
export const pressStop = (ride: Ride, where: Where): boolean =>
  ride.mode === "BUS" && where.stopsLeft === 1 && where.clear !== false && !where.ask && !where.doubt && !where.offRoute;
/** What went wrong with a ride: cancelled, or the change to it no longer works. */
export const trouble = (ride: Ride): Say => (!ride.cancelled ? { k: "b.changeBroken", v: { line: ride.line } }
  : { k: ride.cancelReason === "from" ? "cancel.from" : ride.cancelReason === "to" ? "cancel.to" : "live.cancelled", v: { line: ride.line, stop: ride.cancelReason === "to" ? ride.to : ride.from } });
export const questionNow = (where: Where): Question =>
  (where.offRoute ? { is: "offRoute" } : where.doubt ? { is: "doubt", stop: where.doubt.stop } : where.ask ? { is: "ask" } : null);

export const chanceOf = (trip: Trip, where: Where) => chanceNow(trip, where, useMe.getState().fixAt);
export const asChance = ({ line, mode, stop, dep, live }: ChanceView): ChanceView => ({ line, mode, stop, dep, live });
/** On the way there: what may still stand at your change. */
export function chanceOnTheWay(trip: Trip, where: Where): ChanceView | null {
  const c = chanceOf(trip, where);
  return c?.where === "riding" ? asChance(c) : null;
}
export const minutesTo = (at: string): number => Math.round((Date.parse(at) - now()) / 60_000);
