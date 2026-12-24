// How the vehicles of a trip are doing. Asks for the exact trip (not a new route), so a cancelled train is reported as
// cancelled instead of just disappearing.

import type { Ride, RideStatus, StatusRide, Trip } from "../../shared/contracts.ts";
import { isKnown, routerGet, type RawLeg, type RawStop } from "./planner.ts";
import { cancelState, isCancelled, rides, toStop } from "./shape.ts";

const FRESH = 20_000;      // ms a trip's live data is reused, for everybody
const MAX_TRIPS = 8;       // vehicles double-checked per search (plus up to 4 look-ups in cancelled.ts)
const LIVE_AHEAD = 12 * 3600e3; // no live data exists further ahead than this

/** "de-DELFI_de:06411:4736:2:2" (platform 2) -> "de-DELFI_de:06411:4736" (the whole stop). */
export const parentStop = (id: string | null | undefined): string => String(id || "").split(":").slice(0, 3).join(":");

/** All stops of a trip's ride, first to last. */
export const stopsOf = (raw: RawLeg): RawStop[] => [raw.from, ...(raw.intermediateStops || []), raw.to];

const sameTime = (s: RawStop, at: number) => Math.min(...[s.scheduledDeparture, s.scheduledArrival, s.departure, s.arrival]
  .filter((x) => !!x).map((x) => Math.abs(Date.parse(x!) - at)), Infinity);

/**
 * Where `stopId` is in the list, searching from `start`: the exact platform first, then the same station.
 * Loop lines pass a stop twice: with `time` (when you board there) the pass closest to that time is taken.
 */
export function findStop(seq: RawStop[], stopId: string | null | undefined, start = 0, time: string | null | undefined = null): number {
  if (!stopId) return -1;
  const hits = seq.map((s, i) => ({ s, i })).filter(({ s, i }) => i >= start && parentStop(s.stopId) === parentStop(stopId));
  const exact = hits.find(({ s }) => s.stopId === stopId), at = Date.parse(time ?? "");
  if (Number.isNaN(at) || hits.length < 2) return (exact || hits[0])?.i ?? -1;
  return hits.sort((a, b) => sameTime(a.s, at) - sameTime(b.s, at) || Number(b.s.stopId === stopId) - Number(a.s.stopId === stopId))[0].i;
}

const pathOf = (tripId: string) => `/api/v5/trip?tripId=${encodeURIComponent(tripId)}`;
/** The whole run of one vehicle, live. fresh: ms, how old the answer may be. */
export const fetchTrip = (tripId: string, fresh = FRESH): Promise<RawLeg | null> =>
  routerGet<{ legs?: RawLeg[] }>(pathOf(tripId), fresh).then((it) => (it.legs || []).find((l) => l.mode !== "WALK") || null);
/** Its live data is here already: looking it up costs nothing. */
export const isFresh = (tripId: string): boolean => isKnown(pathOf(tripId), FRESH);

/** The part of the run between your two stops. */
export function sliceRide(raw: RawLeg | null, { tripId, fromStopId, toStopId, depPlanned }: StatusRide): RideStatus {
  const seq = raw ? stopsOf(raw) : [];
  const b = findStop(seq, fromStopId, 0, depPlanned), e = b < 0 ? -1 : findStop(seq, toStopId, b + 1);
  if (!raw || e < 0) return { tripId, found: false };
  const from = seq[b], to = seq[e];
  return {
    tripId, found: true, ...cancelState(raw, from, to), realTime: !!raw.realTime,
    dep: (from.departure || from.scheduledDeparture || from.arrival)!, depPlanned: (from.scheduledDeparture || from.scheduledArrival)!,
    arr: (to.arrival || to.scheduledArrival || to.departure)!, arrPlanned: (to.scheduledArrival || to.scheduledDeparture)!,
    track: from.track || "", trackPlanned: from.scheduledTrack || "", toTrack: to.track || "",
    stops: seq.slice(b + 1, e).map(toStop),
  };
}

/** Never an error: a failed look-up is "not found". */
export const lookUp = (ride: StatusRide): Promise<RideStatus> =>
  fetchTrip(ride.tripId).then((raw) => sliceRide(raw, ride)).catch(() => ({ tripId: ride.tripId, found: false }));

/**
 * Double-check planned trips for cancellations: the first ride of every trip, then the second ones …
 * Results count as they come in; after `wait` ms the search goes on with what is known by then.
 * trip.checked = every ride still ahead was looked up. If not, the plan's own data stays. The trips must be ours alone: they are changed.
 */
export async function verifyTrips(trips: Trip[], { wait = 1500, now = Date.now() } = {}): Promise<Trip[]> {
  const perTrip = trips.map((t) => rides(t).filter((l) => !(Date.parse(l.arr) <= now)));
  const wanted: Ride[] = [];
  for (let i = 0; i < Math.max(0, ...perTrip.map((r) => r.length)); i++) wanted.push(...perTrip.flatMap((r) => r[i] ?? []));
  const checkable = wanted.filter((l) => l.tripId && Date.parse(l.dep) - now < LIVE_AHEAD);
  const ids = new Set([...new Set(checkable.map((l) => l.tripId))].slice(0, MAX_TRIPS));

  const done = new Set<Ride>();
  let open = true; // after the deadline the answer is on its way: don't change it any more
  const all = Promise.all(checkable.filter((l) => ids.has(l.tripId)).map(async (leg) => {
    const s = await lookUp(leg);
    if (!open || !s.found) return;
    done.add(leg);
    if (s.cancelled || !leg.cancelled) Object.assign(leg, { cancelled: s.cancelled, cancelReason: s.cancelReason });
    if (s.stops.length === leg.stops.length) leg.stops.forEach((x, i) => { x.cancelled = s.stops[i].cancelled; });
  }));
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([all, new Promise((late) => { timer = setTimeout(late, wait); })]);
  clearTimeout(timer);
  open = false;
  trips.forEach((t, i) => { t.cancelled = isCancelled(t); t.checked = perTrip[i].every((l) => done.has(l)); });
  return trips;
}
