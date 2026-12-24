// A trip that is under way: new times, the delay your phone measured, and where it breaks. Pure functions.

import type { Leg, Ride, Trip } from "../../../shared/contracts.ts";
import { now } from "./clock.ts";
import { changePace, IMPOSSIBLE } from "./pace.ts";
import { mins, shift } from "./time.ts";
import { isRide, isWalk } from "./transport.ts";
import { firstRide, isCancelled } from "./trip.ts";
import type { Where } from "./where.ts";

/** New times for walks and for the whole trip, after its rides moved. Returns a new trip. */
export function retime(trip: Trip, legs: Leg[]): Trip {
  const out = legs.map((l) => ({ ...l }));
  out.forEach((leg, li) => { // a walk starts when the ride before it arrives
    if (isWalk(leg) && li > 0) { leg.dep = out[li - 1]!.arr; leg.arr = shift(leg.dep, leg.minutes); }
  });
  const first = out.findIndex(isRide);
  for (let i = first - 1; i >= 0; i--) { const leg = out[i]!; leg.arr = out[i + 1]!.dep; leg.dep = shift(leg.arr, -leg.minutes); }
  const start = out[0]!.dep, end = out[out.length - 1]!.arr;
  return { ...trip, legs: out, start, end, minutes: mins(start, end), cancelled: out.some((l) => l.cancelled && isRide(l)) };
}

/** Carried past your stop: a new route has to start here, not at the stop. */
export const pastStop = (w: Where | null | undefined): boolean => w?.state === "onboard" && !!w.offRoute && w.stopsLeft === 0;
/** In the ride of your trip, and on the way to where you want to get off. */
export const isRiding = (w: Where | null | undefined): boolean => !!w && (w.state === "onboard" || w.state === "alight") && !pastStop(w);

/** The ride the trip breaks at: cancelled, or a change that can't be made any more. -1 = all fine. */
export function brokenRide(trip: Trip, where: Where | null, moreTime: boolean): number {
  const from = Math.max(0, where?.li ?? 0), riding = isRiding(where);
  return trip.legs.findIndex((l, li) => isRide(l) && li >= from && !(riding && li === from)
    && (l.cancelled || (li > from && !l.risk && changePace(trip.legs, li, moreTime)?.i === IMPOSSIBLE)));
}

let kept: { trip: Trip; key: string; out: Trip } | null = null;
/**
 * The trip with the delay your phone measured (where.lag), for showing only: the ride you're in and everything after it
 * moves later, never earlier. That ride gets `measured` = minutes late in all. A change that only breaks because of it
 * gets `risk`: trains catch up, so it isn't called broken. Nothing measured: the same trip object comes back, and so does the last result.
 */
export function measured(trip: Trip, where: Where | null, moreTime: boolean): Trip {
  const lag = where?.lag, li = where?.li ?? -1, ride = trip.legs[li];
  if (!where || !lag || lag <= 0 || !ride || !isRide(ride) || !isRiding(where)) return trip;
  const key = `${li}|${lag}|${where.next?.name}|${moreTime}`;
  if (kept?.trip === trip && kept.key === key) return kept.out;
  const first = where.next ? ride.stops.findIndex((s) => s.name === where.next?.name) : ride.stops.length;
  const arr = shift(ride.arr, lag), legs = [...trip.legs];
  const late: Ride = { ...ride, arr, measured: Math.max(lag, ride.arrPlanned ? mins(ride.arrPlanned, arr) : lag),
    stops: ride.stops.map((s, i) => (first >= 0 && i >= first && s.time ? { ...s, time: shift(s.time, lag) } : s)) };
  legs[li] = late;
  const out = retime(trip, legs), lost = (list: Leg[], i: number) => changePace(list, i, moreTime)?.i === IMPOSSIBLE;
  out.legs = out.legs.map((l, i) => (i > li && isRide(l) && lost(out.legs, i) && !lost(trip.legs, i) ? { ...l, risk: true } : l));
  kept = { trip, key, out };
  return out;
}

/** The rides you keep + a freshly planned rest = one trip. */
export function withHead(head: Leg[], trip: Trip): Trip {
  const legs = [...head, ...trip.legs], start = head[0]?.dep ?? trip.start;
  return { ...trip, legs, start, minutes: mins(start, trip.end), transfers: Math.max(0, legs.filter(isRide).length - 1) };
}

/** The next working connection among those already loaded, for "If you miss it: …". */
export function backupTrip(trips: Trip[], sel: number): { trip: Trip; i: number; later: number } | null {
  const trip = trips[sel];
  if (!trip) return null;
  const dep = Date.parse(firstRide(trip).dep);
  let best: { trip: Trip; i: number; later: number } | null = null;
  for (const [i, x] of trips.entries()) {
    if (i === sel || isCancelled(x) || !x.legs.some(isRide)) continue;
    if (Date.parse(firstRide(x).dep) > Math.max(dep, now()) && (!best || Date.parse(x.end) < Date.parse(best.trip.end))) best = { trip: x, i, later: mins(trip.end, x.end) };
  }
  return best;
}
