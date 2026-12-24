// Cancelled departures that belong to your search. The route planner simply leaves cancelled trains out, so the
// 15:59 you take every day would be missing without a word. This looks at the departure boards of the stops where
// the found trips start, and picks out cancelled ones that would have helped you:
//   - the same line in the same direction as a found trip, or
//   - another line that goes to your destination or to a stop where a found trip changes (looked up, a few at most).

import type { CancelledDeparture, Pos, Ride, RideMode, Trip } from "../../shared/contracts.ts";
import { metres } from "./geo.ts";
import { routerGet, type RawBoard, type RawDeparture } from "./planner.ts";
import { lineName, rides } from "./shape.ts";
import { fetchTrip, findStop, parentStop, stopsOf } from "./status.ts";

const MIN = 60_000;
const AHEAD = 120 * MIN;  // cancellations are only looked up for trips leaving this soon
const KEEP = 30_000;      // ms a departure board is reused
const MAX_STOPS = 3;      // departure boards per search
const MAX_LOOKUPS = 4;    // runs of other lines looked up per search (with the 8 in verifyTrips: 12 in all)
const REGIONAL = ["REGIONAL_RAIL", "REGIONAL_FAST_RAIL", "SUBURBAN"];
const LONG = ["HIGHSPEED_RAIL", "LONG_DISTANCE"];
const ms = (iso: string) => Date.parse(iso);
const plain = (s: string | undefined) => (s || "").toLowerCase().replace(/hauptbahnhof|bahnhof|hbf|bhf|\bbf\b/g, "").replace(/[^\p{L}\d]/gu, "");
const planned = (s: RawDeparture): string => (s.place?.scheduledDeparture || s.place?.departure) ?? "";

/** A departure board, shared for a while. */
const board = (url: string) => routerGet<RawBoard>(url, KEEP).then((r) => (r.stopTimes || []).filter((s) => !!s));

const lineOf = (s: RawDeparture) => plain(lineName(s.displayName || s.routeShortName || s.mode).line);
const directionOf = (s: RawDeparture) => (s.routeId ? `${s.routeId}|${s.directionId ?? ""}` : "");
const sameWay = (s: RawDeparture, l: Ride) => lineOf(s) === plain(l.line) && (plain(s.headsign) === plain(l.headsign) || (!!l.direction && directionOf(s) === l.direction));

/** The results of everything that finishes in time; failures and stragglers are left out. */
async function inTime<T>(promises: Promise<T>[], deadline: number): Promise<T[]> {
  const done: T[] = [];
  let timer: NodeJS.Timeout | undefined, open = true;
  const all = Promise.all(promises.map((p) => p.then((x) => { if (open) done.push(x); }, () => {})));
  await Promise.race([all, new Promise((late) => { timer = setTimeout(late, Math.max(0, deadline - Date.now())); })]);
  clearTimeout(timer);
  open = false;
  return done;
}

interface Target { id?: string; pos: Pos | null | undefined }
/** Would this run have taken you to your destination, or to a stop where a found trip changes? */
async function goesYourWay(s: RawDeparture, targets: Target[]): Promise<boolean> {
  const raw = await fetchTrip(s.tripId!);
  if (!raw) return false;
  const seq = stopsOf(raw), on = findStop(seq, s.place.stopId, 0, planned(s));
  return on >= 0 && seq.slice(on + 1).some((x) => targets.some((t) =>
    (t.id && parentStop(x.stopId) === t.id) || (t.pos && x.lat != null && metres([x.lat, x.lon], t.pos) < 300))); // data sources use different ids
}

/**
 * time: leave-at time of the search (null: now, or an arrive-by search); dticket: regional transport only;
 * wait: ms after which it answers with what is known by then.
 */
export async function cancelledFor(trips: Trip[], { time = null, dticket = false, wait = 1500, now = Date.now() }: { time?: string | null; dticket?: boolean; wait?: number; now?: number } = {}): Promise<CancelledDeparture[]> {
  const deadline = Date.now() + wait;
  const firstRides = trips.flatMap((t) => rides(t)[0] ?? []).filter((l) => l.fromStopId && ms(l.dep) <= now + AHEAD);
  if (!firstRides.length) return [];
  const deps = firstRides.map((l) => ms(l.depPlanned || l.dep));
  const from = Math.floor(Math.max(now - 2 * MIN, time ? ms(time) : Math.min(...deps) - 30 * MIN) / MIN) * MIN;
  const until = Math.min(now + AHEAD, Math.max(...deps, from + 60 * MIN));
  if (until < now) return [];

  // ---- the departure boards ----
  const stops = new Map<string, { own: string; modes: Set<string> }>(); // station -> its id in the results and the kinds of vehicle to look for
  for (const l of firstRides) {
    const id = parentStop(l.fromStopId);
    const { modes } = stops.get(id) ?? { modes: new Set<string>() };
    if (!stops.has(id)) stops.set(id, { own: l.fromStopId, modes });
    modes.add(l.mode);
    if ([...REGIONAL, ...LONG].includes(l.mode)) [...REGIONAL, ...(dticket ? [] : LONG)].forEach((m) => modes.add(m));
  }
  const boardsFound = await inTime([...stops].slice(0, MAX_STOPS).map(([id, { own, modes }]) => {
    const ask = (stopId: string) => board(`/api/v5/stoptimes?${new URLSearchParams({
      stopId, n: "10", window: String(Math.ceil((until - from) / MIN) * 60), mode: [...modes].sort().join(","), time: new Date(from).toISOString() })}`);
    return ask(id).catch((e: unknown) => { if (own === id) throw e; return ask(own); });
  }), deadline);

  const seen = new Set<string>();
  const cancelled = boardsFound.flat()
    .filter((s) => s.tripId && planned(s) && (s.cancelled || s.tripCancelled || s.place.cancelled))
    .filter((s) => ms(planned(s)) >= from && ms(planned(s)) <= until)
    // the results may list the same train from another data source, where it runs (or is shown as cancelled already)
    .filter((s) => !firstRides.some((l) => l.tripId === s.tripId || (sameWay(s, l) && ms(l.depPlanned) === ms(planned(s)))))
    .sort((a, b) => ms(planned(a)) - ms(planned(b)))
    .filter((s) => { const k = `${lineOf(s)}|${plain(s.headsign)}|${planned(s)}`; return !seen.has(k) && seen.add(k); });

  // ---- lines that aren't in the results: one look-up per line and direction, soonest first ----
  const lines = new Set(firstRides.map((l) => plain(l.line)));
  const key = (s: RawDeparture) => `${lineOf(s)}|${directionOf(s)}|${plain(s.headsign)}`;
  const others = new Map<string, RawDeparture>();
  for (const s of cancelled) if (!lines.has(lineOf(s)) && !others.has(key(s))) others.set(key(s), s);
  const targets: Target[] = trips.flatMap((t) => [...rides(t).map((l) => ({ id: parentStop(l.toStopId), pos: l.toPos })), { pos: t.legs[t.legs.length - 1]?.toPos }]);
  const useful = new Set(await inTime([...others].slice(0, MAX_LOOKUPS)
    .map(([k, s]) => goesYourWay(s, targets).then((yes) => (yes ? k : null))), deadline));

  return cancelled.filter((s) => firstRides.some((l) => sameWay(s, l)) || useful.has(key(s))).slice(0, 5).map((s) => ({
    tripId: s.tripId!, ...lineName(s.displayName || s.routeShortName || s.mode), mode: s.mode as RideMode, headsign: s.headsign || "",
    planned: planned(s), stop: s.place.name!, track: s.place.track || s.place.scheduledTrack || "", cancelled: true,
  }));
}
