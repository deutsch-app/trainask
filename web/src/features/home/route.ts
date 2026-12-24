// "My route" in plain sums: which way round, and which departures the card shows.

import type { CancelledDeparture, Here, RefreshAnswer, Trip } from "../../../../shared/contracts.ts";
import { metersBetween, pointOf, posOf } from "../../core/geo.ts";
import type { MyRoute, RouteEnd } from "../../core/storage.ts";
import { firstRide, isCancelled } from "../../core/trip.ts";
import { isRide } from "../../core/transport.ts";

export type Dir = "ab" | "ba";
/** Turned round by hand: that counts for two hours. */
const SWAPPED = 2 * 60 * 60_000, HOUR = 60 * 60_000;
export const ROWS = 3;

/** Which way now? A swap by hand, then the end you are clearly closer to, else the way you looked at last. */
export function direction(r: MyRoute, pos: Here | null, time: number): Dir {
  const last = r.dir === "ba" ? "ba" : "ab", a = pointOf(r.a.place), b = pointOf(r.b.place);
  if (r.at && time - r.at < SWAPPED) return last;
  if (!pos || !a || !b) return last;
  const toA = metersBetween(posOf(pos), a), toB = metersBetween(posOf(pos), b);
  return toA < 0.6 * toB ? "ab" : toB < 0.6 * toA ? "ba" : last;
}
export const endsOf = (r: MyRoute, dir: Dir): [from: RouteEnd, to: RouteEnd] => (dir === "ab" ? [r.a, r.b] : [r.b, r.a]);

export interface Gone { line: string; planned: string }
export type Row = { at: number; trip: Trip; gone?: undefined } | { at: number; gone: Gone; trip?: undefined };

/** Connections you can still catch, and the cancelled ones of the next hour in between (two at most), by time. */
export function upcoming(data: Pick<RefreshAnswer, "trips" | "cancelledDepartures"> | null, time: number): Row[] {
  if (!data) return [];
  const byTime = (a: Row, b: Row) => a.at - b.at, seen = new Set<string>();
  const rows = data.trips.filter((x) => !isCancelled(x)).map((trip): Row => ({ at: Date.parse(firstRide(trip).dep), trip })).filter((x) => x.at >= time);
  const inTrips = data.trips.filter(isCancelled).map((x) => x.legs.find((l) => l.cancelled && isRide(l))).filter((l) => l !== undefined);
  const gone = [...data.cancelledDepartures.map((d: CancelledDeparture): Gone => d), ...inTrips.map((l): Gone => ({ line: l.line, planned: l.depPlanned || l.dep }))]
    .map((d): Row => ({ at: Date.parse(d.planned), gone: { line: d.line, planned: d.planned } }))
    .filter((x) => { const key = `${x.gone?.line}${x.at}`; return x.at >= time && x.at <= time + HOUR && !seen.has(key) && seen.add(key); });
  return [...rows.sort(byTime).slice(0, ROWS), ...gone.sort(byTime).slice(0, 2)].sort(byTime);
}
