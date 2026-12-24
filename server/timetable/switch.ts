// "I took another one": what just left or is about to leave your stop, the ride you're on in another vehicle,
// and the best way on from it.

import type { Departure, Pos, Prefer, Ride, RideMode, Trip } from "../../shared/contracts.ts";
import { memory } from "../memory.ts";
import { km } from "./geo.ts";
import { routerGet, type RawBoard, type RawDeparture, type RawLeg, type RawStop } from "./planner.ts";
import { NO_TRIPS, plan } from "./routing.ts";
import { cancelState, isCancelled, lineName, rides, toLeg, tripKey } from "./shape.ts";

const MIN = 60_000;
const ms = (iso: string) => Date.parse(iso);
const pages = memory<RawBoard>(15_000, 200); // people at the same stop share the list

/** Departure time at this stop (a cancelled one may only have the planned time). */
const leaves = (s: RawDeparture) => s.place?.departure || s.place?.scheduledDeparture;

/** What left in the last 10 minutes and what leaves in the next 20. */
export async function departuresAt(stopId: string): Promise<Departure[]> {
  // two windows, so a busy stop still shows both what just left and what's coming
  const now = Date.now();
  const page = (back: number) => pages(`${stopId}|${back}`, () => routerGet<RawBoard>(`/api/v5/stoptimes?stopId=${encodeURIComponent(stopId)}&n=40&time=${new Date(now - back * MIN).toISOString()}`)).then((r) => (r.stopTimes || []).filter((s) => !!s), () => []);
  const all = (await Promise.all([page(10), page(0)])).flat();
  const seen = new Set<string>();
  return all
    .filter((s): s is RawDeparture & { tripId: string } => !!s.tripId && !!leaves(s))
    .filter((s) => ms(leaves(s)!) >= now - 10 * MIN && ms(leaves(s)!) <= now + 20 * MIN)
    .filter((s) => !seen.has(s.tripId) && seen.add(s.tripId))
    .sort((x, y) => ms(leaves(x)!) - ms(leaves(y)!))
    .map((s) => ({
      tripId: s.tripId, ...lineName(s.displayName || s.routeShortName || s.mode), mode: s.mode as RideMode, headsign: s.headsign || "",
      dep: leaves(s)!, planned: (s.place.scheduledDeparture || leaves(s))!, realTime: !!s.realTime,
      cancelled: !!(s.cancelled || s.tripCancelled || s.place.cancelled), // shown as cancelled, not hidden
      track: s.place.track || "", stopId: s.place.stopId!, stop: s.place.name!,
    }));
}

/** The part of the vehicle's run you're on: from stop `b` to stop `e` of `seq`. */
export function rideLeg(raw: RawLeg, seq: RawStop[], b: number, e: number): Ride {
  const full = toLeg(raw), from = seq[b], to = seq[e];
  const pos = (s: RawStop): Pos => [s.lat, s.lon];
  // cut the drawn line to the stretch you ride
  const nearest = (p: Pos, start = 0) => {
    let best = start, d = Infinity;
    for (let i = start; i < full.path.length; i++) { const x = km(full.path[i], p); if (x < d) { d = x; best = i; } }
    return best;
  };
  const i0 = nearest(pos(from)), i1 = nearest(pos(to), i0);
  return {
    ...full,
    ...cancelState(raw, from, to),
    from: from.name, to: to.name, fromPos: pos(from), toPos: pos(to),
    fromStopId: from.stopId || "", toStopId: to.stopId || "",
    fromLevel: from.level ?? null, toLevel: to.level ?? null,
    dep: from.departure || from.arrival, depPlanned: from.scheduledDeparture || from.scheduledArrival,
    arr: to.arrival || to.departure, arrPlanned: to.scheduledArrival || to.scheduledDeparture,
    track: from.track || "", trackPlanned: from.scheduledTrack || "", toTrack: to.track || "",
    stops: full.stops.slice(b, e - 1),          // full.stops are seq[1 … n-2]
    minutes: Math.round((ms((to.arrival || to.departure)!) - ms((from.departure || from.arrival)!)) / MIN),
    meters: 0,
    path: full.path.length > 1 ? full.path.slice(i0, i1 + 1) : [],
    steps: [],
  } as Ride;
}

export interface Onward { ride: Ride; trips: Trip[]; from: { name: string; place: string }; time: string }
/**
 * Where to get off? Tries the 3 stops closest to your destination, the next stop (wrong direction? get off right away)
 * and the last stop, and plans on from each. b: where in `seq` you got on. null: no way on.
 */
export async function onwardFrom(raw: RawLeg, seq: RawStop[], b: number, goal: { place: string; pos: Pos }, q: { prefer: Prefer | null; dticket: boolean; moreTime: boolean }): Promise<Onward | null> {
  const rest = seq.slice(b + 1).map((s, i) => ({ s, e: b + 1 + i, d: km([s.lat, s.lon], goal.pos) }))
    .filter((x) => !x.s.cancelled); // it doesn't stop there today
  if (!rest.length) return null;
  const candidates = [...rest].sort((x, y) => x.d - y.d).slice(0, 3);
  for (const c of [rest[0], rest[rest.length - 1]]) if (!candidates.includes(c)) candidates.push(c);

  // Arrival, and a long walk has to pay off: 10 minutes more on foot must save 4 ("More time": 8)
  const cost = (t: Trip) => ms(t.end) + t.legs.reduce((sum, l) => sum + (l.mode === "WALK" ? l.minutes : 0), 0) * (q.moreTime ? 0.8 : 0.4) * MIN;
  const tried = await Promise.all(candidates.map(async (c) => {
    const arrive = (c.s.arrival || c.s.departure)!, from = c.s.stopId || `${c.s.lat},${c.s.lon}`;
    const { trips, onFoot } = await plan(from, goal.place, { ...q, time: arrive }).catch(() => NO_TRIPS);
    const onward = [...trips, ...(onFoot ? [onFoot] : [])].filter((t) => !isCancelled(t) && ms(t.start) >= ms(arrive) - MIN).sort((x, y) => cost(x) - cost(y));
    return { c, arrive, from, onward };
  }));
  const best = tried.filter((x) => x.onward.length)
    .sort((x, y) => cost(x.onward[0]) - cost(y.onward[0]) || x.onward[0].transfers - y.onward[0].transfers)[0];
  if (!best) return null;

  const ride = rideLeg(raw, seq, b, best.c.e), seen = new Set<string>();
  const trips = best.onward.slice(0, 3).map((t): Trip => {
    const legs = [ride, ...t.legs];
    return { start: ride.dep, end: t.end, legs, minutes: Math.round((ms(t.end) - ms(ride.dep)) / MIN), transfers: Math.max(0, rides({ legs }).length - 1) };
  }).filter((t) => !seen.has(tripKey(t)) && seen.add(tripKey(t)));
  return { ride, trips, from: { name: seq[best.c.e].name!, place: best.from }, time: best.arrive };
}
