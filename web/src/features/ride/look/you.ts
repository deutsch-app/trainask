// You and your ride: how far is it, are you there, how old is the position. The engine and the boards ask here.

import type { Pos, Ride, Trip } from "../../../../../shared/contracts.ts";
import { rideStore, useRide } from "../../../app/stores/ride.ts";
import { useMe } from "../../../app/stores/me.ts";
import { useSettings } from "../../../app/stores/settings.ts";
import { clockRate, now } from "../../../core/clock.ts";
import { metersBetween, posOf } from "../../../core/geo.ts";
import { isRoad, isWalk } from "../../../core/transport.ts";
import type { Sample, Where } from "../../../core/where.ts";
import { device } from "../../device/index.ts";
import { metersToPath } from "../track/line.ts";

export const moreTime = (): boolean => useSettings.getState().moreTime;
export const myPos = (): Pos | null => { const { pos } = useMe.getState(); return pos && posOf(pos); };
export const rideKey = (ride: Ride): string => ride.tripId || ride.line;
/** In the vehicle, also when it carries you past your stop. */
export const inVehicle = (where: Where | null): boolean => where?.state === "onboard" || where?.state === "alight";
/** One reading for the tracker. */
export function sample(): Sample {
  const { accuracy, fixAt, trail } = useMe.getState();
  return { pos: myPos(), accuracy, speed: trail.at(-1)?.speed ?? null, fixAt, activity: device.movement(), now: now() };
}
/** Is the last position from the last `seconds`? The demo's clock runs faster than its fixes come. */
export function gpsFresh(seconds: number): boolean {
  const { fixAt } = useMe.getState();
  return fixAt !== null && now() - fixAt < seconds * 1000 * Math.max(1, clockRate() / 10);
}

/** Metres in a straight line to where this ride starts. */
export function awayFrom(ride: Ride): number | null {
  const pos = myPos();
  return pos && ride.fromPos ? metersBetween(pos, ride.fromPos) : null;
}
/**
 * Are you really where you should wait? Close to the boarding point and not walking; for trains anywhere along the
 * platform counts (the front car can be 200 m from the station's point). Stays true until you walk well away.
 */
export function atSpot(ride: Ride, where: Where): boolean {
  const away = awayFrom(ride), pos = myPos(), key = rideKey(ride), { spot } = useRide.getState();
  let there = false;
  if (away !== null && pos) {
    const blur = Math.min(60, useMe.getState().accuracy ?? 0);
    const platform = !isRoad(ride) && away < 250 && metersToPath(pos, ride.path) < 25 + blur / 2;
    there = (spot === key && away < 300) || (where.movedAs !== "walk" && where.movedAs !== "run" && (away < 60 + blur || platform));
  }
  const next = there ? key : null;
  if (next !== spot) rideStore.patch({ spot: next });
  return there;
}

/** Metres left on foot after the last ride (0 = you're there, or nothing to walk). */
export function lastMetres(trip: Trip): number {
  const last = trip.legs.at(-1), pos = myPos();
  const far = last && isWalk(last) && last.minutes > 0 && pos && last.toPos ? metersBetween(pos, last.toPos) : 0;
  return far > 80 && far < 5000 ? far : 0;
}
/** GPS is still looking for you (just after a reload): nobody knows yet how far it is. Once the walk should be over, you count as there. */
export function mayBeWalking(trip: Trip): boolean {
  const last = trip.legs.at(-1), { pos, location } = useMe.getState();
  return !!last && isWalk(last) && last.minutes > 0 && !pos && (location === "searching" || location === "failed") && now() < Date.parse(last.arr);
}
/** When you arrived: measured by GPS, if that is later than the live times. */
export function arrivedAt(trip: Trip): string {
  const { reached } = useRide.getState();
  return reached && Date.parse(reached) > Date.parse(trip.end) ? reached : trip.end;
}
/** ?demo in the address: a practice ride. Never kept, no money back. */
export const practice = (): boolean => new URLSearchParams(location.search).has("demo");
