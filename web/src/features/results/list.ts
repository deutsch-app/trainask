// What the list shows, as plain data: the order of the rows, their labels, which one you can still take.

import type { CancelledDeparture, HereDeparture, Trip } from "../../../../shared/contracts.ts";
import { now } from "../../core/clock.ts";
import type { TextKey, Vars } from "../../core/i18n/index.ts";
import { hasLostChange } from "../../core/pace.ts";
import { hm } from "../../core/time.ts";
import { firstRide, isCancelled, leaving, tripKey } from "../../core/trip.ts";

const MIN = 60_000;

/** Cancelled ones last. */
export const inOrder = (trips: Trip[]): Trip[] => [...trips.filter((x) => !isCancelled(x)), ...trips.filter(isCancelled)];

type What = { is: "trip"; trip: Trip } | { is: "gone"; dep: CancelledDeparture };
export type Row = { key: string } & What;
/** Connections, with the cancelled departures at their time in between. trips: inOrder. */
export function rowsOf(trips: Trip[], cancelled: CancelledDeparture[]): Row[] {
  const waiting = [...cancelled].sort((a, b) => Date.parse(a.planned) - Date.parse(b.planned)), out: Row[] = [], used = new Map<string, number>();
  const add = (key: string, what: What) => {
    const n = used.get(key) ?? 0;
    used.set(key, n + 1);
    out.push({ ...what, key: n ? `${key}#${n}` : key }); // the same vehicles from another stop
  };
  const gone = (dep: CancelledDeparture) => add(`gone ${dep.tripId || dep.line + dep.planned}`, { is: "gone", dep });
  for (const trip of trips) {
    const time = isCancelled(trip) ? Infinity : Date.parse(firstRide(trip).dep);
    while (waiting[0] && Date.parse(waiting[0].planned) <= time) gone(waiting.shift()!);
    add(tripKey(trip) || "on foot", { is: "trip", trip });
  }
  waiting.forEach(gone);
  return out;
}

export interface TripTag { k: TextKey; v?: Vars; look?: "ok" | "lt" }
/** The labels of one connection: "Fastest" and "Fewest changes" only once, and only if there is a difference. */
export function tagsOf(trip: Trip, trips: Trip[], moreTime: boolean): TripTag[] {
  const lost = (x: Trip) => hasLostChange(x.legs, moreTime), { chance } = trip;
  if (isCancelled(trip) || lost(trip)) return [];
  if (chance) return chance.off ? [] : [{ k: "ah.tag", v: { line: chance.line, time: hm(chance.end) }, look: "lt" }]; // tight: never "fastest"
  const ok = trips.filter((x) => !isCancelled(x) && !x.chance && !lost(x)), out: TripTag[] = [];
  const isBest = (f: (x: Trip) => number) => new Set(ok.map(f)).size > 1 && trip === ok.reduce((a, b) => (f(b) < f(a) ? b : a));
  const late = trip.vsTarget;
  if (late != null) out.push(late > 0 ? { k: "tag.late", v: { n: late }, look: "lt" } : late < 0 ? { k: "tag.early", v: { n: -late }, look: "ok" } : { k: "tag.ontime", look: "ok" });
  if (isBest((x) => x.minutes)) out.push({ k: "tag.fastest" });
  if (trip.transfers && isBest((x) => x.transfers)) out.push({ k: "tag.fewest" });
  return out;
}

/** The first one you can still take. */
export const firstOpen = (trips: Trip[]): Trip | undefined => trips.find((x) => !isCancelled(x) && !x.chance && leaving(x).is !== "departed");
/** soon: from five minutes before until it leaves | later: over an hour away */
export function urgency(trip: Trip): "soon" | "later" | "" {
  if (leaving(trip).is === "later") return "later";
  return Date.parse(trip.start) - now() <= 5 * MIN && Date.parse(firstRide(trip).dep) >= now() ? "soon" : "";
}
/** Due now, or just gone by the timetable: worth a look for 6 minutes, with live times for one and a half. */
export const maybeHere = (d: HereDeparture | null): boolean => !!d && now() - Date.parse(d.dep) < (d.realTime ? 1.5 : 6) * MIN;
