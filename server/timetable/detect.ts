// "Which train am I in?"
// Compares your last GPS points with every vehicle running near you: is it on the same line, at the same time,
// in the same direction? Several points while moving give a sure answer; one point only gives suggestions.

import type { Fix, Pos } from "../../shared/contracts.ts";
import { DEGREE as M, metres } from "./geo.ts";
import { routerGet } from "./planner.ts";
import { decodePolyline, lineName } from "./shape.ts";

const SLACK = 180_000;   // vehicles may be 3 min off their (live) timetable
const PAD = 0.012;       // degrees around your points, ~1 km
const KEEP = 15_000;     // ms the vehicles of one area are reused
const ROAD = ["BUS", "TRAM", "COACH"]; // share the street with cars
const RAD = Math.PI / 180;

type End = { lat: number; lon: number; name: string; stopId: string };
/** A stretch of a vehicle's run between two stops, as the timetable sends it. */
export interface RawSegment {
  mode: string; trips?: { tripId: string; displayName?: string }[]; polyline?: string; precision?: number; from: End; to: End;
  departure: string; arrival: string; scheduledDeparture?: string; realTime?: boolean;
}
export interface Segment extends Omit<RawSegment, "departure" | "arrival"> { departure: string; arrival: string; path: Pos[]; dep: number; arr: number; box?: [s: number, w: number, n: number, e: number]; length?: number }
export interface Vehicle { tripId: string; line: string; mode: string; segments: Segment[] }
export type Match = Vehicle & { score: number; meters: number; segment: Segment };

/** Nearest spot on a line: { off: metres beside it, along: metres from its start, length }. */
export function project(point: Pos, path: Pos[]): { off: number; along: number; length: number } {
  const k = Math.cos(point[0] * RAD) * M;
  const xy = ([lat, lon]: Pos) => [(lon - point[1]) * k, (lat - point[0]) * M];
  let off = Infinity, along = 0, length = 0;
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = xy(path[i - 1]), [bx, by] = xy(path[i]);
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    const f = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (len * len))) : 0;
    const d = Math.hypot(ax + f * dx, ay + f * dy);
    if (d < off) { off = d; along = length + f * len; }
    length += len;
  }
  return { off, along, length };
}

/** Is the point anywhere near this stretch? A cheap look before measuring exactly. */
function near(seg: Segment, [lat, lon]: Pos, reach: number): boolean {
  if (!seg.box) {
    let box: Segment["box"] = [90, 180, -90, -180];
    for (const [y, x] of seg.path) box = [Math.min(box[0], y), Math.min(box[1], x), Math.max(box[2], y), Math.max(box[3], x)];
    seg.box = box;
    seg.length = seg.path.reduce((sum, p, i) => sum + (i ? metres(seg.path[i - 1], p) : 0), 0);
  }
  const [s, w, n, e] = seg.box, dy = reach / M, dx = dy / Math.cos(lat * RAD);
  return lat > s - dy && lat < n + dy && lon > w - dx && lon < e + dx;
}

/** Group the planner's map segments (stop to stop) by vehicle, in driving order. */
export function vehiclesFrom(segments: RawSegment[], prefer: string[] = []): Vehicle[] {
  const byTrip = new Map<string, Vehicle>();
  for (const s of segments) {
    if (s.mode === "AIRPLANE" || !s.trips?.length) continue;
    const trip = s.trips.find((x) => prefer.includes(x.tripId)) || s.trips[0];
    let path: Pos[] = s.polyline ? decodePolyline(s.polyline, s.precision ?? 5) : [];
    if (path.length < 2) path = [[s.from.lat, s.from.lon], [s.to.lat, s.to.lon]];
    const known = byTrip.get(trip.tripId), v = known ?? { tripId: trip.tripId, line: lineName(trip.displayName || s.mode).line, mode: s.mode, segments: [] };
    if (!known) byTrip.set(trip.tripId, v);
    v.segments.push({ ...s, path, dep: Date.parse(s.departure), arr: Date.parse(s.arrival) });
  }
  for (const v of byTrip.values()) v.segments.sort((a, b) => a.dep - b.dep);
  return [...byTrip.values()];
}

interface Fit { fit: number; seg: Segment; off: number; at: number }
/** How well one vehicle fits your points: 0 (not at all) … 1. */
export function scoreVehicle(vehicle: Vehicle, fixes: Fix[]): { score: number; meters: number; segment: Segment } {
  let sum = 0, first: Fit | null = null, last: Fit | null = null;
  for (const fix of fixes) {
    const here: Pos = [fix.lat, fix.lon];
    const width = 60 + Math.min(200, fix.accuracy || 0);
    let best: Fit | null = null, before = 0;
    for (const seg of vehicle.segments) {
      if (!near(seg, here, width * 3)) { best ||= { fit: 0, seg, off: Infinity, at: before }; before += seg.length!; continue; }
      const p = project(here, seg.path);
      const shouldBeHere = seg.dep + (p.length ? p.along / p.length : 0) * (seg.arr - seg.dep);
      const wrong = Math.max(0, Math.abs(shouldBeHere - fix.t) - 60_000);      // timetables only know whole minutes
      const fit = Math.exp(-((p.off / width) ** 2)) * Math.exp(-((wrong / 150_000) ** 2));
      if (!best || fit > best.fit) best = { fit, seg, off: p.off, at: before + p.along };
      before += p.length;
    }
    sum += best!.fit;
    first ??= best;
    last = best;
  }
  const moved = metres([fixes[0].lat, fixes[0].lon], [fixes[fixes.length - 1].lat, fixes[fixes.length - 1].lon]);
  const along = last!.at - first!.at;                                            // minus = it drives the other way
  const direction = moved < 60 ? 0.7 : along < 0 ? 0.1 : along < moved * 0.5 ? 0.5 : 1;
  return { score: (sum / fixes.length) * direction, meters: Math.round(last!.off), segment: last!.seg };
}

/**
 * On a street a car moves along the same line as the bus. Only the stops tell them apart: did you slow down at
 * (at least two of) its stops, both equally early or late compared with its times?
 */
export function stopsLikeIt(vehicle: Vehicle, fixes: Fix[]): boolean {
  const speedAt = (i: number) => {
    const told = fixes[i].speed;
    if (told != null && Number.isFinite(told) && told >= 0) return told;
    const between = (a: Fix | undefined, b: Fix | undefined) => (a && b && b.t > a.t ? metres([a.lat, a.lon], [b.lat, b.lon]) / ((b.t - a.t) / 1000) : Infinity);
    return Math.min(between(fixes[i - 1], fixes[i]), between(fixes[i], fixes[i + 1])); // the phone gave no speed
  };
  const stood = fixes.map((f, i) => ({ f, slow: speedAt(i) < 2 }));
  const start = fixes[0].t, end = fixes[fixes.length - 1].t;
  const visits: (number | null)[] = []; // per stop you passed: how late you stood there, or null if you drove past
  let halts = 0;     // how often you stood still at all
  stood.forEach((x, i) => { if (x.slow && !stood[i - 1]?.slow) halts++; });
  for (const seg of vehicle.segments) {
    const at: Pos = [seg.to.lat, seg.to.lon];
    const close = stood.filter(({ f }) => metres([f.lat, f.lon], at) < 35 + Math.min(25, f.accuracy || 0));
    const passed = close.length || (seg.arr > start + 30_000 && seg.arr < end - 30_000);
    if (!passed) continue;
    const slow = close.filter((x) => x.slow);
    visits.push(slow.length ? slow[0].f.t - seg.arr : null);
  }
  const late = visits.filter((v): v is number => v != null && Math.abs(v) <= SLACK);
  return late.length >= 2 && Math.max(...late) - Math.min(...late) <= 45_000   // the same delay at each stop
    && late.length >= visits.length * 0.6 && halts <= late.length + 1;          // hardly any stop skipped, few other halts
}

const plain = (line: string) => line.replace(/\s+/g, "").toLowerCase();
/** The same train is often listed by two data sources: keep the better one. */
function withoutTwins(list: Match[]): Match[] {
  const kept: Match[] = [];
  for (const c of list) {
    const twin = kept.some((k) => plain(k.line) === plain(c.line) && Math.abs(k.segment.dep - c.segment.dep) <= 60_000
      && metres([k.segment.to.lat, k.segment.to.lon], [c.segment.to.lat, c.segment.to.lon]) < 400);
    if (!twin) kept.push(c);
  }
  return kept;
}

/** Best matches first, and whether the first one is certain. */
export function rank(vehicles: Vehicle[], fixes: Fix[], prefer: string[] = []): { sure: boolean; list: Match[] } {
  // first only vehicles that pass your last point; the exact comparison is slow
  const you = fixes[fixes.length - 1], here: Pos = [you.lat, you.lon], reach = 3 * (60 + Math.min(200, you.accuracy || 0));
  const passing = vehicles.filter((v) => v.segments.some((s) => near(s, here, reach) && project(here, s.path).off < reach));
  const list = withoutTwins(passing
    .map((v) => ({ ...v, ...scoreVehicle(v, fixes) }))
    .filter((c) => c.score >= 0.12)
    .map((c) => ({ ...c, score: Math.min(1, c.score + (prefer.includes(c.tripId) ? 0.1 : 0)) }))
    .sort((a, b) => b.score - a.score)).slice(0, 5);

  const a = fixes[0], b = fixes[fixes.length - 1], seconds = (b.t - a.t) / 1000;
  const moved = metres([a.lat, a.lon], [b.lat, b.lon]);
  const riding = fixes.length >= 3 && moved >= 150 + 1.5 * ((a.accuracy || 0) + (b.accuracy || 0)) && seconds > 0 && moved / seconds > 3; // faster than on foot, and more than GPS noise
  const sure = riding && list.length > 0 && list[0].score >= 0.6 && list[0].score - (list[1]?.score ?? 0) >= 0.2
    && (!ROAD.includes(list[0].mode) || stopsLikeIt(list[0], fixes));
  return { sure, list };
}

/** Every vehicle's stretches in an area. Rounded, so asking again a moment later uses the same answer. */
export function vehiclesIn(fixes: Fix[]): Promise<RawSegment[]> {
  const lats = fixes.map((f) => f.lat), lons = fixes.map((f) => f.lon);
  const down = (x: number) => (Math.floor((x - PAD) * 100) / 100).toFixed(2), up = (x: number) => (Math.ceil((x + PAD) * 100) / 100).toFixed(2);
  const half = 30_000, t = (x: number) => new Date(x).toISOString();
  return routerGet<RawSegment[]>(`/api/v5/map/trips?${new URLSearchParams({
    min: `${down(Math.min(...lats))},${down(Math.min(...lons))}`, max: `${up(Math.max(...lats))},${up(Math.max(...lons))}`,
    startTime: t(Math.floor((fixes[0].t - SLACK) / half) * half), endTime: t(Math.ceil((fixes[fixes.length - 1].t + SLACK) / half) * half), zoom: "16" })}`, KEEP).then((r) => (Array.isArray(r) ? r : []));
}
