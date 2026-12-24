// The line of a ride as metres and times: where along it are you, and when should the vehicle be there? Pure maths.
// Trains are up to 400 m long, so "at the station" is a zone along the track, never one point.

import type { Mode, Pos, Ride } from "../../../../../shared/contracts.ts";

export const SEC = 1000, MIN = 60 * SEC;
export const ms = (iso: string): number => Date.parse(iso);
const M_PER_DEG = 111320;

/** Straight distance in metres; flat maths, exact enough for a few kilometres and quick. */
export function apart(a: Pos, b: Pos): number {
  const k = Math.cos((((a[0] + b[0]) / 2) * Math.PI) / 180);
  return Math.hypot((b[1] - a[1]) * k, b[0] - a[0]) * M_PER_DEG;
}
/** Nearest spot on the piece a–b to point p: { off: metres away, f: 0..1 along the piece }. */
export function toSegment(p: Pos, a: Pos, b: Pos): { off: number; f: number } {
  const k = Math.cos((p[0] * Math.PI) / 180) * M_PER_DEG;
  const ax = (a[1] - p[1]) * k, ay = (a[0] - p[0]) * M_PER_DEG;
  const dx = (b[1] - a[1]) * k, dy = (b[0] - a[0]) * M_PER_DEG, len2 = dx * dx + dy * dy;
  const f = len2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return { off: Math.hypot(ax + f * dx, ay + f * dy), f };
}
/** Shortest distance in metres from a point to a line. */
export function metersToPath(point: Pos, path: Pos[]): number {
  if (!path.length) return Infinity;
  if (path.length === 1) return apart(point, path[0]!);
  let best = Infinity;
  for (let i = 1; i < path.length; i++) best = Math.min(best, toSegment(point, path[i - 1]!, path[i]!).off);
  return best;
}

// ---- how big things are, by kind of transport ----
/** How far from the stop's point you can be and still be "at" it (metres along the track). */
export function zoneOf(mode: Mode): number {
  if (mode === "BUS" || mode === "COACH") return 80;
  if (mode === "TRAM") return 120;
  if (mode === "SUBWAY") return 250;
  if (mode === "FERRY") return 200;
  return 450; // trains
}
/** How far past a stop's point you can be while the vehicle stands there: half its length and a blurred stop. */
export const halfOf = (mode: Mode): number => (mode === "BUS" || mode === "COACH" ? 30 : mode === "TRAM" ? 45 : mode === "SUBWAY" ? 80 : mode === "SUBURBAN" ? 130 : 220);
export const isRoadMode = (mode: Mode): boolean => ["BUS", "COACH", "TRAM"].includes(mode);

// ---- the line of a ride, measured once per leg ----
/** along: metres from the start; t: when the vehicle is there; i: which stop (missing for both ends) */
interface Mark { along: number; t: number; i?: number }
/** real: the drawn track, not only stops joined by straight lines. before: the line made longer backwards. */
export interface Shape { line: Pos[]; cum: number[]; total: number; real: boolean; before: Pos | null; marks: Mark[] }
/** What a line needs: every ride has it, and so do the demo's walks. */
export type Drawn = Pick<Ride, "dep" | "arr" | "path" | "stops" | "fromPos" | "toPos"> & { mode: Mode };

const shapes = new WeakMap<Drawn, Shape>();
export function shapeOf(leg: Drawn): Shape {
  const kept = shapes.get(leg);
  if (kept) return kept;
  const stops = leg.stops ?? [], drawn = (leg.path?.length ?? 0) > 1;
  const line = drawn ? leg.path : [leg.fromPos, ...stops.map((s) => s.pos), leg.toPos].filter((p) => p != null);
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1]! + apart(line[i - 1]!, line[i]!));
  const shape: Shape = { line, cum, total: cum.at(-1) || 0, real: drawn, before: null, marks: [] };

  // The front or back of a long train stands *before* the boarding point too: extend the line backwards.
  if (line.length > 1 && shape.total > 0) {
    let i = 1;
    while (i < line.length - 1 && cum[i]! < 150) i++;
    const a = line[0]!, b = line[i]!, f = zoneOf(leg.mode) / Math.max(1, apart(a, b));
    shape.before = [a[0] - (b[0] - a[0]) * f, a[1] - (b[1] - a[1]) * f];
  }

  // where along the line, and when, each stop is
  let at = 0;
  shape.marks.push({ along: 0, t: ms(leg.dep) });
  stops.forEach((s, i) => {
    const t = ms(s.time), guess = ((t - ms(leg.dep)) / Math.max(1, ms(leg.arr) - ms(leg.dep))) * shape.total;
    const along = s.pos && line.length > 1 ? project(shape, s.pos, Math.max(at, guess)).along : guess;
    at = Math.min(shape.total, Math.max(at, Number.isFinite(along) ? along : at));
    if (!s.cancelled && Number.isFinite(t)) shape.marks.push({ along: at, t, i });
  });
  shape.marks.push({ along: shape.total, t: ms(leg.arr) });
  shapes.set(leg, shape);
  return shape;
}

/** off: metres from the fitting piece; min: from the line at all; slack: how much this piece may be off */
export interface Spot { off: number; along: number; slack: number; min: number }
let offs = new Float64Array(512), spots = new Float64Array(512); // reused: this runs every second over thousands of points
/** Where on the line you are. `expected` picks the right spot when a line passes the same place twice. */
export function project(shape: Shape, p: Pos, expected: number | null = null): Spot {
  const { line, cum } = shape;
  if (line.length < 2) { const off = line.length ? apart(p, line[0]!) : Infinity; return { off, along: 0, slack: 0, min: off }; }
  const n = line.length;
  if (offs.length < n) { offs = new Float64Array(n * 2); spots = new Float64Array(n * 2); }
  let min = Infinity;
  for (let i = 1; i < n; i++) {
    const { off, f } = toSegment(p, line[i - 1]!, line[i]!);
    offs[i] = off;
    spots[i] = cum[i - 1]! + f * (cum[i]! - cum[i - 1]!);
    if (off < min) min = off;
  }
  let best = 0, score = Infinity;
  for (let i = 1; i < n; i++) {
    if (!(offs[i]! <= min + 25)) continue;
    const x = expected == null ? offs[i]! : Math.abs(spots[i]! - expected);
    if (!best || x < score) { best = i; score = x; }
  }
  if (!best) return { off: Infinity, along: 0, slack: 0, min: Infinity };
  // a very long straight piece is usually a simplified curve: allow more there
  const len = cum[best]! - cum[best - 1]!;
  return { off: offs[best]!, along: spots[best]!, slack: shape.real ? Math.min(400, Math.max(0, len - 500) * 0.1) : 1500, min };
}

/** When the vehicle should be at `along` metres. */
export function timeAt(shape: Shape, along: number): number {
  const m = shape.marks;
  for (let i = 1; i < m.length; i++) {
    const a = m[i - 1]!, b = m[i]!;
    if (along <= b.along || i === m.length - 1) {
      const span = b.along - a.along;
      return a.t + (span > 0 ? Math.min(1, Math.max(0, (along - a.along) / span)) : 0) * (b.t - a.t);
    }
  }
  return m[0]!.t;
}
/** Where the vehicle should be at `now` (metres along the line). */
export function alongAt(shape: Shape, now: number): number {
  const m = shape.marks;
  if (now <= m[0]!.t) return 0;
  for (let i = 1; i < m.length; i++) {
    const a = m[i - 1]!, b = m[i]!;
    if (now < b.t) return a.along + ((now - a.t) / Math.max(1, b.t - a.t)) * (b.along - a.along);
  }
  return shape.total;
}
export function pointAt(shape: Shape, along: number): Pos {
  const { line, cum } = shape;
  if (line.length < 2) return line[0] ?? [0, 0];
  let i = 1;
  while (i < line.length - 1 && cum[i]! < along) i++;
  const a = line[i - 1]!, b = line[i]!, f = Math.min(1, Math.max(0, (along - cum[i - 1]!) / Math.max(1, cum[i]! - cum[i - 1]!)));
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/** Which way the line runs around `along`: a unit vector in metres [north, east]. */
export function directionAt(shape: Shape, along: number): Pos {
  const a = pointAt(shape, Math.max(0, along - 250)), b = pointAt(shape, Math.min(shape.total, Math.max(along, 250)));
  const n = (b[0] - a[0]) * M_PER_DEG, e = (b[1] - a[1]) * M_PER_DEG * Math.cos((a[0] * Math.PI) / 180), d = Math.hypot(n, e) || 1;
  return [n / d, e / d];
}
/** From a to b, seen along `dir`, in metres. */
export function movement(a: Pos, b: Pos, dir: Pos): { fwd: number; side: number; dist: number } {
  const n = (b[0] - a[0]) * M_PER_DEG, e = (b[1] - a[1]) * M_PER_DEG * Math.cos((a[0] * Math.PI) / 180);
  return { fwd: n * dir[0] + e * dir[1], side: Math.abs(n * dir[1] - e * dir[0]), dist: Math.hypot(n, e) };
}

/** For the tunnel and the demo: the vehicle stands up to 30 s at every stop. */
export function rideLine(leg: Drawn): { total: number; alongAt: (now: number) => number; pointAt: (along: number) => Pos } {
  const shape = shapeOf(leg), m = shape.marks;
  const real = (now: number) => {
    const i = m.findIndex((x, k) => k > 0 && now < x.t), b = m[i], a = m[i - 1];
    if (!a || !b || b.i == null) return alongAt(shape, now);
    const whole = b.t - a.t, drive = whole - Math.min(30 * SEC, whole * 0.4);
    return a.along + Math.min(1, Math.max(0, (now - a.t) / Math.max(1, drive))) * (b.along - a.along);
  };
  return { total: shape.total, alongAt: real, pointAt: (along) => pointAt(shape, along) };
}
