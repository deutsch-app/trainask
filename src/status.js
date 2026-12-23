// "Is my train still running?"  POST /api/status { rides: [{ tripId, fromStopId, toStopId, depPlanned? }] }
// Asks the planner for the exact trip (not a new route), so a cancelled train is reported as cancelled
// instead of just disappearing. Also used to double-check fresh search results.

import { config } from "./config.js";
import * as check from "./check.js";
import { routerGet, isRide, toStop, cancelState, isCancelled, rides } from "./routing.js";

const KEEP = 20_000;       // ms a trip's live data is reused
const MAX_RIDES = 8;       // rides per status request
const MAX_TRIPS = 8;       // vehicles double-checked per search (plus up to 4 look-ups in cancelled.js)
const LIVE_AHEAD = 12 * 3600e3; // no live data exists further ahead than this

/** "de-DELFI_de:06411:4736:2:2" (platform 2) -> "de-DELFI_de:06411:4736" (the whole stop). */
export const parentStop = (id) => String(id || "").split(":").slice(0, 3).join(":");

/** All stops of a trip's ride, first to last. */
export const stopsOf = (raw) => [raw.from, ...(raw.intermediateStops || []), raw.to];

const sameTime = (s, at) => Math.min(...[s.scheduledDeparture, s.scheduledArrival, s.departure, s.arrival]
  .filter(Boolean).map((x) => Math.abs(Date.parse(x) - at)), Infinity);

/**
 * Where `stopId` is in the list, searching from `start`: the exact platform first, then the same station.
 * Loop lines pass a stop twice: with `time` (when you board there) the pass closest to that time is taken.
 */
export function findStop(seq, stopId, start = 0, time = null) {
  if (!stopId) return -1;
  const hits = seq.map((s, i) => ({ s, i })).filter(({ s, i }) => i >= start && parentStop(s.stopId) === parentStop(stopId));
  const exact = hits.find(({ s }) => s.stopId === stopId), at = Date.parse(time);
  if (Number.isNaN(at) || hits.length < 2) return (exact || hits[0])?.i ?? -1;
  return hits.sort((a, b) => sameTime(a.s, at) - sameTime(b.s, at) || (b.s.stopId === stopId) - (a.s.stopId === stopId))[0].i;
}

const cache = new Map(); // tripId -> { at, promise }
/** The whole run of one vehicle, live. The same trip is only asked for once every 20 s. */
export function fetchTrip(tripId) {
  const now = Date.now(), hit = cache.get(tripId);
  if (hit && now - hit.at < KEEP) return hit.promise;
  for (const [k, v] of cache) if (now - v.at >= KEEP) cache.delete(k);
  const promise = routerGet(`/api/v5/trip?tripId=${encodeURIComponent(tripId)}`).then((it) => (it.legs || []).find(isRide) || null);
  cache.set(tripId, { at: now, promise });
  promise.catch(() => cache.delete(tripId)); // a failed look-up may be tried again right away
  return promise;
}

/** The part of the run between your two stops. */
export function sliceRide(raw, { tripId, fromStopId, toStopId, depPlanned }) {
  const seq = raw ? stopsOf(raw) : [];
  const b = findStop(seq, fromStopId, 0, depPlanned), e = b < 0 ? -1 : findStop(seq, toStopId, b + 1);
  if (e < 0) return { tripId, found: false };
  const from = seq[b], to = seq[e];
  return {
    tripId, found: true, ...cancelState(raw, from, to), realTime: !!raw.realTime,
    dep: from.departure || from.scheduledDeparture || from.arrival, depPlanned: from.scheduledDeparture || from.scheduledArrival,
    arr: to.arrival || to.scheduledArrival || to.departure, arrPlanned: to.scheduledArrival || to.scheduledDeparture,
    track: from.track || "", trackPlanned: from.scheduledTrack || "", toTrack: to.track || "",
    stops: seq.slice(b + 1, e).map(toStop),
  };
}

const notFound = ({ tripId }) => ({ tripId, found: false });
const lookUp = (ride) => fetchTrip(ride.tripId).then((raw) => sliceRide(raw, ride)).catch(() => notFound(ride));
const isFresh = (tripId) => Date.now() - (cache.get(tripId)?.at ?? 0) < KEEP;

// ---- look-ups per visitor and hour: one request may ask for several vehicles, so counting requests isn't enough ----
const used = new Map(); // visitor -> { since, n }
function mayLookUp(visitor, now = Date.now()) {
  if (used.size > 20_000) used.clear();
  let u = used.get(visitor);
  if (!u || now - u.since > 3600e3) used.set(visitor, u = { since: now, n: 0 });
  return u.n < config.statusLookups && ++u.n > 0;
}

export async function handleStatus(body, visitor = "") {
  const list = check.list(body.rides, MAX_RIDES)
    .map((r) => ({ tripId: check.text(r?.tripId), fromStopId: check.text(r?.fromStopId), toStopId: check.text(r?.toStopId), depPlanned: check.time(r?.depPlanned) }))
    .filter((r) => r.tripId);
  const rides = await Promise.all(list.map((r) => (isFresh(r.tripId) || mayLookUp(visitor) ? lookUp(r) : notFound(r))));
  return { rides, checked: new Date().toISOString() };
}

/**
 * Double-check planned trips for cancellations: the first ride of every trip, then the second ones …
 * Results count as they come in; after `wait` ms the search goes on with what is known by then.
 * trip.checked = every ride still ahead was looked up. If not, the planner's own data stays.
 */
export async function verifyTrips(trips, { wait = 1500, now = Date.now() } = {}) {
  const perTrip = trips.map((t) => rides(t).filter((l) => !(Date.parse(l.arr) <= now)));
  const wanted = [];
  for (let i = 0; i < Math.max(0, ...perTrip.map((r) => r.length)); i++) wanted.push(...perTrip.map((r) => r[i]).filter(Boolean));
  const checkable = wanted.filter((l) => l.tripId && Date.parse(l.dep) - now < LIVE_AHEAD);
  const ids = new Set([...new Set(checkable.map((l) => l.tripId))].slice(0, MAX_TRIPS));

  const done = new Set();
  let open = true; // after the deadline the answer is on its way: don't change it any more
  const all = Promise.all(checkable.filter((l) => ids.has(l.tripId)).map(async (leg) => {
    const s = await lookUp(leg);
    if (!open || !s.found) return;
    done.add(leg);
    if (s.cancelled || !leg.cancelled) Object.assign(leg, { cancelled: s.cancelled, cancelReason: s.cancelReason });
    if (s.stops.length === leg.stops.length) leg.stops.forEach((x, i) => { x.cancelled = s.stops[i].cancelled; });
  }));
  let timer;
  await Promise.race([all, new Promise((late) => { timer = setTimeout(late, wait); })]);
  clearTimeout(timer);
  open = false;
  trips.forEach((t, i) => { t.cancelled = isCancelled(t); t.checked = perTrip[i].every((l) => done.has(l)); });
  return trips;
}
