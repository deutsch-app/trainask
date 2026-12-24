// POST /api/detect: which train am I in? Your last positions next to where every train and bus should be.

import type { Candidate, DetectAnswer, Fix, RideMode } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { rank, vehiclesFrom, vehiclesIn } from "../timetable/detect.ts";
import { metres } from "../timetable/geo.ts";
import { fetchTrip, findStop, stopsOf } from "../timetable/status.ts";

const REACH = 15_000; // metres: points further back than this don't widen the search

/** A reading of the position, or nothing if it can't be used. */
function toFix(v: unknown): Fix[] {
  const f = check.fields(v), here = check.position(v), t = Date.parse(check.time(f.t) ?? "");
  if (!here || !(Math.abs(t - Date.now()) < 86400e3)) return [];
  return [{ ...here, t, speed: typeof f.speed === "number" ? f.speed : null, accuracy: typeof f.accuracy === "number" ? Math.max(0, f.accuracy) : 0 }];
}

export async function detect(body: check.Sent<"/api/detect">): Promise<DetectAnswer> {
  const fixes = check.list(body.fixes, 60).flatMap(toFix).sort((a, b) => a.t - b.t), last = fixes.at(-1);
  if (!last) return { sure: false, candidates: [] };
  const prefer = check.list(body.prefer, 10).flatMap((x) => check.text(x) ?? []);

  const recent = fixes.filter((f) => last.t - f.t < 10 * 60_000 && metres([f.lat, f.lon], [last.lat, last.lon]) < REACH);
  const { sure, list } = rank(vehiclesFrom(await vehiclesIn(recent), prefer), recent, prefer);

  const candidates = await Promise.all(list.map(async (c): Promise<Candidate> => {
    const seg = c.segment, raw = await fetchTrip(c.tripId).catch(() => null);
    const seq = raw ? stopsOf(raw) : [];
    const at = findStop(seq, seg.from.stopId, 0, seg.departure), next = at >= 0 ? seq[at + 1] : undefined;
    return {
      tripId: c.tripId, line: c.line, mode: c.mode as RideMode, headsign: raw?.headsign || raw?.to?.name || seg.to.name,
      score: Math.round(c.score * 100) / 100, meters: c.meters, stopId: seg.from.stopId, stop: seg.from.name, planned: seg.scheduledDeparture || seg.departure,
      next: next ? { name: next.name!, time: (next.arrival || next.departure)! } : { name: seg.to.name, time: seg.arrival },
      delay: seg.realTime && seg.scheduledDeparture ? Math.round((seg.dep - Date.parse(seg.scheduledDeparture)) / 60_000) : null,
    };
  }));
  return { sure, candidates };
}
