// Questions about a trip. Every function is pure: what changes a trip returns a new one.

import type { Iso, Leg, Ride, Trip } from "../../../shared/contracts.ts";
import { now } from "./clock.ts";
import { bare } from "./format.ts";
import { t } from "./i18n/index.ts";
import { dayLabel, hm, mins } from "./time.ts";
import { isRide, isWalk, previousRide } from "./transport.ts";

// ---- which trip ----
/** The planner's ids tell two rides apart; without one, line and time do. */
export const legKey = (leg: Leg): string => leg.tripId || `${leg.line}@${leg.depPlanned || leg.dep}`;
/** The same vehicles in the same order: the same trip, however late. */
export const tripKey = (trip: Trip): string => trip.legs.filter(isRide).map(legKey).join("|");
/** Never compare trips with ===: every live update makes a new object. */
export const sameTrip = (a: Trip | null | undefined, b: Trip | null | undefined): boolean => !!a && !!b && (a === b || (tripKey(a) !== "" && tripKey(a) === tripKey(b)));

/** The first train, bus …; for a trip on foot its walk. */
export const firstRide = (trip: Trip): Leg => trip.legs.find(isRide) ?? trip.legs[0]!;
export const lastRide = (trip: Trip): Ride | undefined => trip.legs.findLast(isRide);
export const isCancelled = (trip: Trip): boolean => !!trip.cancelled || trip.legs.some((l) => l.cancelled && isRide(l));
/** Its trains should have been looked up, but weren't. For a trip days ahead nobody knows anything yet: no need to say so. */
export const notChecked = (trip: Trip): boolean => trip.checked === false && Date.parse(trip.start) - now() < 12 * 3600e3;

/** Minutes on foot, all of these legs together. */
export const walkMinutes = (legs: Leg[]): number => legs.reduce((sum, l) => sum + l.minutes, 0);

// ---- when to go ----
/** in: n minutes left | tight: you should have left already, n minutes' walk | departed: by its live time | later: over an hour away */
export type Leaving = { is: "in" | "tight"; n: number } | { is: "now" | "departed" | "later"; n?: undefined };
export function leaving(trip: Trip): Leaving {
  const first = firstRide(trip), dep = (Date.parse(first.dep) - now()) / 60000;
  if (dep < 0) return { is: isWalk(first) ? "now" : "departed" };
  const walk = walkMinutes(trip.legs.slice(0, trip.legs.indexOf(first)));
  if (dep < walk) return { is: "tight", n: walk };
  const m = Math.floor(dep - walk);
  return m === 0 ? { is: "now" } : m < 60 ? { is: "in", n: m } : { is: "later" };
}
/** "go in 6 min" / "now" / "tight, 2 min walk" / "departed" / "" when it's hours away. */
export function countdown(trip: Trip): string {
  const { is, n } = leaving(trip);
  return is === "later" ? "" : t(`cd.${is}`, { n });
}
/** The same, and the clock time when it's hours away. day: a time on the day that is already written above (otherwise today). */
export function leaveText(trip: Trip, day: Iso | number = now()): string {
  const soon = countdown(trip), label = dayLabel(trip.start);
  if (soon) return soon;
  return label && label !== dayLabel(day) ? t("cd.atDay", { day: label, time: hm(trip.start) }) : t("cd.at", { time: hm(trip.start) });
}

// ---- changes ----
/** Minutes left over at the change before ride `li` (after walking), or null if it isn't a change. */
export function spareMinutes(legs: Leg[], li: number): number | null {
  const ride = legs[li], prev = previousRide(legs, li);
  if (!ride || isWalk(ride) || prev < 0) return null;
  return mins(legs[prev]!.arr, ride.dep) - walkMinutes(legs.slice(prev + 1, li));
}
/** The longest wait between two rides, from 45 minutes on. */
export function longWait(trip: Trip): { minutes: number; at: string } | null {
  let best: { minutes: number; at: string } | null = null;
  trip.legs.forEach((l, li) => {
    const minutes = spareMinutes(trip.legs, li) ?? 0;
    if (minutes >= 45 && minutes > (best?.minutes ?? 0)) best = { minutes, at: l.from };
  });
  return best;
}
/** "S3 is cancelled" / "S3 doesn't stop at Langen today". */
export const cancelText = (leg: Leg): string =>
  t(leg.cancelReason === "from" ? "cancel.from" : leg.cancelReason === "to" ? "cancel.to" : "live.cancelled", { line: leg.line, stop: leg.cancelReason === "to" ? leg.to : leg.from });

// ---- names and times the planner leaves open ----
const nameless = (name: string) => !name || /^(END|START)$/.test(name);
/** The end of the trip by name; the planner calls it "END": then it's the place you asked for. */
export const goalName = (last: Leg, asked?: string): string => (nameless(last.to) ? asked || t("map.dest") : last.to);

/** Fills in missing walk times and the planner's "START"/"END" names. asked: name of the destination in the query. Nothing to do: the same trip. */
export function tidyTrip(trip: Trip, asked?: string): Trip {
  const legs = [...trip.legs], end = legs.length - 1, set = (i: number, part: Partial<Ride>) => { legs[i] = { ...legs[i]!, ...part } as Leg; };
  if (end >= 0 && asked && nameless(legs[end]!.to)) set(end, { to: asked });
  // "Hauptbahnhof" without a town, and you asked for "Stuttgart Hbf": now we know the town (for towards() only, the tracker compares the real names)
  const i = legs.findLastIndex(isRide), ride = legs[i];
  if (ride && isRide(ride) && ride.last !== asked && bare(ride.headsign) && bare(ride.to) && asked && !bare(asked) && /(Hauptbahnhof|Hbf\.?|Bahnhof)$/i.test(asked)) set(i, { last: asked });
  legs.forEach((leg, li) => {
    if (!leg.dep) set(li, { dep: li === 0 ? trip.start : legs[li - 1]!.arr });
    if (!leg.arr) set(li, { arr: legs[li + 1]?.dep || trip.end });
  });
  return legs.every((l, li) => l === trip.legs[li]) ? trip : { ...trip, legs };
}
/** The planned arrival of a trip, before any delay. */
export function plannedEnd(trip: Trip): Iso {
  const last = lastRide(trip);
  return last?.arrPlanned ? new Date(Date.parse(trip.end) - (Date.parse(last.arr) - Date.parse(last.arrPlanned))).toISOString() : trip.end;
}
