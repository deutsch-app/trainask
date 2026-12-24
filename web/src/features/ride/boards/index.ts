// THE BOARD: one question at a time, like the display above a platform. This decides which one, and gathers its facts.

import type { Ride, Trip } from "../../../../../shared/contracts.ts";
import { useRide } from "../../../app/stores/ride.ts";
import { now } from "../../../core/clock.ts";
import { DETOUR } from "../../../core/geo.ts";
import { pastStop } from "../../../core/moving.ts";
import { changePace } from "../../../core/pace.ts";
import { mins } from "../../../core/time.ts";
import { isRide, kindOf, lateBy, rideAfter } from "../../../core/transport.ts";
import { goalName, plannedEnd } from "../../../core/trip.ts";
import type { Promised, Where } from "../../../core/where.ts";
import { arrivedAt, atSpot, inVehicle, lastMetres, mayBeWalking, moreTime, practice } from "../look/you.ts";
import { wayAhead } from "../look/overtake.ts";
import { firstWay, newRide } from "../look/ways.ts";
import type { Board, ChangeView } from "../view.ts";
import { heading, tooFar, until, waiting } from "./before.ts";
import { asChance, chanceOf, chanceOnTheWay, costNow, minutesTo, otherNow, pressStop, questionNow, splitAhead, trouble } from "./parts.ts";

const HOUR = 3_600_000, WALK = 75;               // metres a minute on the last bit

/** Is a claim worth a thought? Only an hour or more after the plan you started with, only if that had a train or S-Bahn, never in the demo. */
export const mayClaim = (promise: Promised | null, end: string): boolean =>
  !practice() && !!promise?.rides.some((r) => ["train", "S-Bahn"].includes(kindOf(r.mode))) && Date.parse(end) - Date.parse(promise.planned) >= HOUR;

function atTheEnd(trip: Trip): Board {
  const { arrived, promise } = useRide.getState(), last = trip.legs.at(-1)!, far = arrived ? 0 : lastMetres(trip);
  if (far) return { board: "lastWalk", to: goalName(last), minutes: Math.max(1, Math.round((far * DETOUR) / WALK)), meters: Math.round((far * DETOUR) / 10) * 10 };
  if (!arrived && mayBeWalking(trip)) return { board: "lastWalk", to: goalName(last), minutes: last.minutes, meters: Math.round(last.meters / 10) * 10 };
  const end = arrivedAt(trip), planned = promise?.planned ?? plannedEnd(trip), rides = trip.legs.filter(isRide);
  return {
    board: "arrived", to: goalName(last), planned, end, later: mins(planned, end), minutes: Math.max(1, mins(promise?.start ?? trip.start, end)),
    stations: rides.reduce((sum, l) => sum + l.stops.filter((s) => !s.cancelled).length + 1, 0), changes: Math.max(0, rides.length - 1), claim: mayClaim(promise, end),
  };
}
/** The change after ride `li`, before you get there. */
function changeAfter(trip: Trip, li: number, risk: boolean): ChangeView | null {
  const at = rideAfter(trip.legs, li), next = trip.legs[at], pace = changePace(trip.legs, at, moreTime());
  return next && isRide(next) && pace ? { ride: next, pace, minutes: Math.max(0, mins(trip.legs[li]!.arr, next.dep)), meters: Math.round(pace.meters / 10) * 10, risk } : null;
}
function onboard(trip: Trip, ride: Ride, where: Where): Board {
  const question = questionNow(where), split = splitAhead(ride, where), chance = chanceOnTheWay(trip, where);
  if (where.stage) return { board: "ready", ride, minutes: Math.max(0, Math.ceil((Date.parse(ride.arr) - now()) / 60_000)), question, pressStop: pressStop(ride, where), split, change: changeAfter(trip, where.li, !!where.risk), chance };
  const stops = where.stopsLeft || 1, of = Math.max(stops, ride.stops.filter((s) => !s.cancelled).length + 1);
  return { board: "onboard", ride, stops, of, minutes: Math.max(0, minutesTo(ride.arr)), question, next: stops > 1 && where.next ? where.next : null, split, chance };
}
function alight(trip: Trip, ride: Ride, bad: number, where: Where): Board {
  const next = trip.legs[rideAfter(trip.legs, where.li)], broken = trip.legs[bad];
  return { board: "alight", ride, minutes: minutesTo(ride.arr), question: questionNow(where), pressStop: pressStop(ride, where), trouble: broken && isRide(broken) ? trouble(broken) : null, then: next && isRide(next) ? next : null, chance: chanceOnTheWay(trip, where) };
}
/** "Catch up with the 8?": the bus that overtakes it, what you get there, and what happens if it's gone. */
function catchUp(way: Trip, ride: Ride): Board | null {
  const [bus, safe] = way.legs.filter(isRide), other = firstWay();
  return way.chance && bus && safe ? { board: "catchUp", ride, bus, chance: asChance(way.chance), safe, end: way.end, wait: (other && newRide(other)) ?? null } : null;
}

/** bad: the ride that is cancelled or can't be reached any more, or -1. where: with stage, moved and risk. */
export function boardFor(trip: Trip, where: Where, bad: number): Board {
  const { legs } = trip, ride = legs[where.li], riding = inVehicle(where);
  if (where.state === "done" || !ride || !isRide(ride)) return atTheEnd(trip);
  if (pastStop(where)) return { board: "past", ride, cost: costNow(), other: otherNow() };

  const chance = chanceOf(trip, where), safe = chance?.where === "there" ? legs[chance.li] : null;
  if (chance?.where === "there" && safe && isRide(safe)) {
    const { tripId, line, mode, headsign, dep, depPlanned, track, live } = chance;
    return { board: "look", ride: { tripId, line, mode, headsign, dep, depPlanned, track, live }, coming: live && Date.parse(dep) - now() > 60_000, inside: riding ? ride : null, safe, end: trip.end, other: bad === chance.li ? otherNow() : null };
  }
  if (where.state === "onboard" && where.stage === "off") return alight(trip, ride, bad, where); // nothing is more urgent
  const broken = legs[bad];
  if (broken && isRide(broken) && where.state !== "alight" && where.state !== "missed")
    return { board: "broken", ride: broken, why: trouble(broken), stay: riding ? ride : null, first: !riding && broken !== ride ? ride : null, cost: costNow(), other: otherNow() }; // a later ride broke: the first one still counts
  const { moved } = where, boarding = where.state === "boarding";
  if (moved?.li === where.li && !where.ask && (boarding || where.state === "atStop" || (where.state === "heading" && atSpot(ride, where)))) return { board: "moved", ride, until: until(ride.dep), from: moved.from, to: moved.to, leaving: boarding };
  if (where.waits) return { board: "waits", ride }; // "No" to "Are you on it?" at the stop, and nobody knows where it is
  if (where.ask && !riding && where.state !== "missed" && !tooFar(ride, where)) return { board: "ask", ride, late: lateBy(ride) };
  switch (where.state) {
    case "heading": return heading(ride, legs, where);
    case "boarding": return { board: "boarding", ride };
    case "atStop": return waiting(ride, where);
    case "onboard": return onboard(trip, ride, where);
    case "alight": return alight(trip, ride, bad, where);
    default: { const way = wayAhead(); return (way && catchUp(way, ride)) ?? { board: "missed", ride, early: !!where.offRoute, cost: costNow(), other: otherNow() }; }
  }
}
