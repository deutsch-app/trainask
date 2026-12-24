// "Catch it ahead": you missed the 8, but bus H reaches Luisenplatz before the late 8 leaves there (the server finds it).
// The trip you get is always a safe one; the 8 is its `chance`. Pure functions; the look-ups are in features/results and features/ride.

import type { AheadBody, AheadGoal, Chance, Leg, Query, RideStatus, StatusRide, Trip } from "../../../shared/contracts.ts";
import { now } from "./clock.ts";
import { t } from "./i18n/index.ts";
import { mins, shift } from "./time.ts";
import { isRide, isWalk, previousRide } from "./transport.ts";
import { firstRide, isCancelled, walkMinutes } from "./trip.ts";
import type { Where } from "./where.ts";

const MIN = 60_000;
const lasts = (c: Chance) => (c.live ? 1.5 : 5) * MIN; // this long after its time it may still be worth a look

/** riding: on the way there | there: look for it now (li: the safe ride if it's gone) */
export type ChanceNow = Chance & ({ where: "riding" } | { where: "there"; li: number });
/** The chance of your trip while it lasts. li: the step you're at. lastFixAt: when GPS last knew where you are (ms). */
export function chanceNow(trip: Trip | null | undefined, where: Where | null, lastFixAt: number | null): ChanceNow | null {
  const c = trip?.chance, li = where?.li ?? -1, ride = trip?.legs[li];
  if (!trip || !where || !c || c.off || !ride || isWalk(ride)) return null;
  const late = now() - Date.parse(c.dep);
  if (ride.tripId === c.with) {
    if ((where.state !== "onboard" && where.state !== "alight") || where.offRoute) return null;
    // no location (switched off, underground): nobody sees you get off, so half a minute after the arrival it asks anyway
    const blind = !lastFixAt || now() - lastFixAt > MIN, next = trip.legs.findIndex((l, i) => i > li && isRide(l));
    return blind && next > 0 && now() > Date.parse(ride.arr) + MIN / 2 ? (late < lasts(c) ? { ...c, where: "there", li: next } : null) : { ...c, where: "riding" };
  }
  const before = trip.legs[previousRide(trip.legs, li)];
  return before?.tripId === c.with && ["heading", "atStop", "boarding"].includes(where.state) && late < lasts(c) ? { ...c, where: "there", li } : null;
}

/** What the live check asks about it … */
export const chanceRide = (trip: Trip | null | undefined): StatusRide | null =>
  (trip?.chance && !trip.chance.off ? { tripId: trip.chance.tripId, fromStopId: trip.chance.stopId, toStopId: trip.chance.goalId, depPlanned: trip.chance.depPlanned } : null);
/** … and what the answer means: after two looks that say "gone" it's off the screen. Nothing new: the same trip. */
export function chanceChecked(trip: Trip, r: RideStatus | undefined): Trip {
  const c = trip.chance;
  if (!c || !r?.found) return trip;
  const ride = trip.legs.find((l) => l.tripId === c.with), moved = Date.parse(r.dep) - Date.parse(c.dep);
  const next: Chance = { ...c, dep: r.dep, live: r.realTime, track: r.track || c.track, end: c.end && (moved ? shift(c.end, moved / MIN) : c.end) };
  next.gone = r.cancelled || (next.live && ride && Date.parse(next.dep) < Date.parse(ride.arr) - 2 * MIN) ? (c.gone || 0) + 1 : 0;
  if (r.cancelled || next.gone >= 2) next.off = true;
  return JSON.stringify(next) === JSON.stringify({ ...c, gone: c.gone ?? 0 }) ? trip : { ...trip, chance: next };
}
/** A change that just fails is still worth a look: the train may stand there. For the way round you take instead. */
export function hopeFor(trip: Trip, bad: number, keep: number): Chance | null {
  const lost = trip.legs[bad], ride = trip.legs[keep];
  if (!lost || !isRide(lost) || !lost.tripId || lost.cancelled || !ride || previousRide(trip.legs, bad) !== keep) return null;
  const spare = mins(ride.arr, lost.dep) - walkMinutes(trip.legs.slice(keep + 1, bad));
  return spare < -2 ? null : { tripId: lost.tripId, line: lost.line, mode: lost.mode, headsign: lost.headsign, with: ride.tripId, stop: lost.from, stopId: lost.fromStopId, goalId: lost.toStopId,
    track: lost.track, dep: lost.dep, depPlanned: lost.depPlanned, live: !!lost.realTime, spare, end: trip.end };
}
/** "Maybe you catch the 8 there" / "the 8 may still be there". */
export const chanceText = (c: Chance): string => t(c.live ? "ah.then" : "ah.maybe", { line: c.line, stop: c.stop });

/** Minutes on foot after the last ride. null: more rides follow, so an earlier arrival may not help. */
export const restAfter = (legs: Leg[], li: number): number | null => (legs.slice(li + 1).every(isWalk) ? walkMinutes(legs.slice(li + 1)) : null);
const stopOnly = (id: string) => String(id || "").split(":").slice(0, 3).join(":");
/** What to ask for this list, or null: only for "now", and from the stop most of the connections start at. */
export function listQuestion(trips: Trip[], query: Query | null, at = now()): AheadBody | null {
  const open = trips.filter((x) => !isCancelled(x) && !x.chance && isRide(firstRide(x)));
  if (!query?.to?.place || query.arriveBy || !open.length || Date.parse(query.time || "") > at + 2 * MIN) return null;
  const walkTo = (x: Trip) => walkMinutes(x.legs.slice(0, x.legs.indexOf(firstRide(x))));
  const near = open.toSorted((a, b) => walkTo(a) - walkTo(b))[0]!, stop = firstRide(near).fromStopId;
  if (!stop || walkTo(near) > 10) return null;
  const goals = new Map<string, AheadGoal>();
  for (const x of open) {
    const ride = firstRide(x), id = stopOnly(ride.toStopId);
    if (stopOnly(ride.fromStopId) === stopOnly(stop) && id && !goals.has(id)) goals.set(id, { stopId: ride.toStopId, rest: restAfter(x.legs, x.legs.indexOf(ride)) });
  }
  return { stopId: stop, goals: [...goals.values()], walk: walkTo(near) * 60, end: open.map((x) => x.end).toSorted()[0]!, skip: open.map((x) => firstRide(x).tripId), to: query.to };
}
