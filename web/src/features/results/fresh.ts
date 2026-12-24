// What the list looks up by itself: newer times, and a tram you may still catch. No drawing: it all goes into stores/search.

import type { Query, Ride, RideStatus, Trip } from "../../../../shared/contracts.ts";
import { api } from "../../app/api.ts";
import { isMine } from "../../app/stores/ride.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { onTick } from "../../app/ticker.ts";
import { listQuestion } from "../../core/chance.ts";
import { isRealTime, now } from "../../core/clock.ts";
import { retime } from "../../core/moving.ts";
import { mins } from "../../core/time.ts";
import { isRide } from "../../core/transport.ts";
import { firstRide, isCancelled } from "../../core/trip.ts";
import { inOrder } from "./list.ts";

const MIN = 60_000, EVERY = 45_000, MOST = 6;
const mayAsk = () => isRealTime() && navigator.onLine !== false;

// ---- newer times for what leaves within the hour ----
const same = (a: Ride, b: Ride) => a.tripId === b.tripId && a.toStopId === b.toStopId && a.depPlanned === b.depPlanned;
/** The first rides to look up, each once. The trip you are on has its own check. */
export function ridesSoon(trips: Trip[], at = now()): Ride[] {
  const out: Ride[] = [];
  for (const trip of trips) {
    const ride = firstRide(trip), left = Date.parse(ride.dep) - at;
    if (isRide(ride) && ride.tripId && left > -2 * MIN && left < 60 * MIN && !isMine(trip) && !out.some((x) => same(x, ride))) out.push(ride);
  }
  return out.slice(0, MOST);
}
/** The trip with the new times of its first ride. Nothing new: the same trip. */
export function withTimes(trip: Trip, asked: Ride[], answers: RideStatus[]): Trip {
  const ride = firstRide(trip);
  if (!isRide(ride) || isMine(trip)) return trip;
  const r = answers[asked.findIndex((x) => same(x, ride))];
  if (!r?.found || (r.dep === ride.dep && r.arr === ride.arr && r.cancelled === ride.cancelled && (r.track || ride.track) === ride.track && r.realTime === ride.realTime)) return trip;
  const { dep, arr, cancelled, cancelReason, realTime } = r;
  const next = { ...retime(trip, trip.legs.map((l) => (l === ride ? { ...ride, dep, arr, cancelled, cancelReason, realTime, track: r.track || ride.track } : l))), checked: true };
  return trip.vsTarget == null ? next : { ...next, vsTarget: trip.vsTarget + mins(trip.end, next.end) };
}
export async function freshen(): Promise<void> {
  const { trips, query } = useSearch.getState(), soon = ridesSoon(trips);
  if (!soon.length || !mayAsk()) return;
  const answer = await api.status(soon.map(({ tripId, fromStopId, toStopId, depPlanned }) => ({ tripId, fromStopId, toStopId, depPlanned }))).catch(() => null);
  const s = useSearch.getState();
  if (!answer || s.query !== query) return; // you asked something else meanwhile
  const next = s.trips.map((x) => (trips.includes(x) ? withTimes(x, soon, answer.rides) : x)); // changed meanwhile: that is newer
  if (next.some((x, i) => x !== s.trips[i])) search.setTrips(next, {}, s.sel);
}
let watched: Query | null = null, last = 0, busy = false;
/** While the list is on screen. The time also counts while you look at something else: coming back late looks at once. */
export const keepFresh = (): (() => void) => onTick(() => {
  const { query } = useSearch.getState();
  if (query !== watched) { watched = query; last = Date.now(); }
  if (busy || Date.now() - last < EVERY) return;
  busy = true; last = Date.now();
  void freshen().finally(() => { busy = false; });
});

// ---- "catch it ahead" and "may still be there" ----
let looked: Query | null = null;
/** Once per list. */
export async function lookAhead(): Promise<void> {
  const { trips, query } = useSearch.getState();
  if (!query || !trips.length || looked === query) return;
  looked = query;
  const body = mayAsk() && !trips.some((x) => x.chance) ? listQuestion(trips, query) : null;
  if (!body) return;
  const { way, here } = await api.ahead({ ...body, prefer: query.prefer, dticket: query.dticket }), s = useSearch.getState();
  if (s.query !== query) return;
  if (here[0]) search.setHere(here[0]);
  if (!way || s.trips.some((x) => x.chance)) return;
  const list = inOrder(s.trips), i = list.findIndex((x) => isCancelled(x) || Date.parse(firstRide(x).dep) > Date.parse(firstRide(way).dep));
  search.setTrips(i < 0 ? [...list, way] : [...list.slice(0, i), way, ...list.slice(i)]);
}
