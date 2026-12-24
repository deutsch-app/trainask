// From two places to connections: what else to try when there are none, "arrive by" with a bit late, and the order.

import type { Prefer, Trip } from "../../shared/contracts.ts";
import { minutesBetween } from "../understand/dates.ts";
import type { Found } from "../understand/places.ts";
import { posOf } from "./geo.ts";
import { nearestStops } from "./nearby.ts";
import { NO_TRIPS, plan, type Planned, type PlanWishes } from "./routing.ts";
import { isCancelled, tripKey } from "./shape.ts";

const DEFAULT_LATE_OK = 30; // for "arrive by": also show connections up to 30 min late
export const clampLateOk = (minutes: number | null | undefined): number => Math.max(0, Math.min(120, minutes ?? DEFAULT_LATE_OK));

/** The middle of an airport or a town can be too far from any stop: then from and to the nearest one. */
async function fromStops(from: Found, to: Found, q: PlanWishes): Promise<Planned> {
  const stop = async (p: Found) => {
    const at = p.kind === "station" ? null : posOf(p.place);
    const best = at && (await nearestStops(at).catch(() => [])).slice(0, 5).sort((a, b) => (b.importance || 0) - (a.importance || 0))[0];
    return best ? `${best.lat},${best.lon}` : p.place;
  };
  const [a, b] = await Promise.all([stop(from), stop(to)]);
  return a === from.place && b === to.place ? NO_TRIPS : plan(a, b, q);
}

/**
 * Connections, and what helps if there are none. lateOk: minutes, only for "arrive by". another: a place with the same name will do.
 * to: where they really go. direct: the whole way on foot, in minutes; walk: the same, if that is the answer.
 */
export async function findTrips(from: Found, to: Found, q: PlanWishes, { lateOk, another }: { lateOk: number; another: boolean }): Promise<{ trips: Trip[]; to: Found; direct: number | null; walk: number | null }> {
  let found = await plan(from.place, to.place, q);
  const { direct } = found, nothing = () => !found.trips.length && !found.walk;
  if (nothing()) found = await fromStops(from, to, q);
  if (nothing() && another) { // a shop no bus goes to (a motorway stop): the next one with the same name
    const first = (name: string) => name.split(",")[0].toLowerCase(), next = to.kind === "place" ? to.options.find((o) => first(o.name) === first(to.name)) : undefined;
    const others = next ? await plan(from.place, next.place, q) : NO_TRIPS;
    if (next && others.trips.length) { found = others; to = { ...to, ...next, options: [{ name: to.name, kind: to.kind, place: to.place }, ...to.options.filter((o) => o !== next)] }; }
  }
  if (nothing()) found = await plan(from.place, to.place, { ...q, farWalk: true }); // last try: a long walk is better than nothing
  const trips = q.arriveBy && q.time ? await withSlightlyLate(found.trips, from.place, to.place, { ...q, time: q.time }, lateOk) : found.trips;
  return { trips, to, direct, walk: trips.length ? null : found.walk };
}

/** "Arrive by 8:00": also look for connections arriving a bit later, and label each one early/late (vsTarget). */
async function withSlightlyLate(trips: Trip[], from: string, to: string, q: PlanWishes & { time: string }, lateOk: number): Promise<Trip[]> {
  let all = trips;
  if (lateOk) {
    const later = await plan(from, to, { ...q, time: new Date(Date.parse(q.time) + lateOk * 60000).toISOString() }).catch(() => NO_TRIPS);
    const seen = new Set(trips.map(tripKey));
    all = trips.concat(later.trips.filter((t) => !seen.has(tripKey(t))));
  }
  return all.map((t) => ({ ...t, vsTarget: minutesBetween(q.time, t.end) })).filter((t) => t.vsTarget <= lateOk); // minus = early, plus = late
}

type Ordered = Pick<Trip, "transfers" | "vsTarget" | "minutes">;
export function orderTrips<T extends Partial<Ordered>>(trips: T[], q: { prefer?: Prefer | null; arriveBy?: boolean; time?: string | null }): T[] {
  const changes = (a: T, b: T) => (a.transfers ?? 0) - (b.transfers ?? 0), target = (t: T) => t.vsTarget ?? 0;
  const fewest = q.prefer === "fewest_changes" ? changes : () => 0;
  if (q.prefer === "fastest") return [...trips].sort((a, b) => (a.minutes ?? 0) - (b.minutes ?? 0));
  if (q.arriveBy && q.time) {
    // on time first (latest arrival first), then the late ones (least late first)
    const onTime = trips.filter((t) => target(t) <= 0).sort((a, b) => fewest(a, b) || target(b) - target(a));
    const late = trips.filter((t) => target(t) > 0).sort((a, b) => fewest(a, b) || target(a) - target(b));
    return [...onTime, ...late].slice(0, 7);
  }
  return [...trips].sort(fewest); // same number of changes: keeps the timetable's order (by time)
}

/** Minutes on foot if that gets you there before the first train or bus does, else null. */
export function walkFirst(minutes: number | null, trips: Pick<Trip, "legs" | "end">[], q: { arriveBy?: boolean; time?: string | null }, now = Date.now()): number | null {
  if (!minutes || minutes > 45 || q.arriveBy) return null;
  const go = Math.max(now, q.time ? Date.parse(q.time) : 0), first = Math.min(...trips.filter((t) => !isCancelled(t)).map((t) => Date.parse(t.end)));
  return go + minutes * 60000 <= first ? minutes : null;
}
