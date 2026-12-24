// Where a bus / tram / train is right now, from its stops' live times and its line on the map.
// Shared: the server uses it, and the "Where is it now?" popup runs it every second so the vehicle moves smoothly.

import type { Iso, Pos, VehiclePlace } from "./contracts.ts";

/** All that is needed of a stop. */
export interface Call { name?: string; pos?: Pos | null; arr: Iso; dep: Iso }

const ms = (iso: Iso) => Date.parse(iso);
const DWELL = 20000; // a normal stop: ~20 s
const dist = (a: Pos, b: Pos) => {
  const r = Math.PI / 180;
  return Math.hypot((b[1] - a[1]) * Math.cos(((a[0] + b[0]) / 2) * r), b[0] - a[0]);
};
const nearestIndex = (path: Pos[], p: Pos, from = 0) => {
  let best = from, bd = Infinity;
  for (let i = from; i < path.length; i++) { const d = dist(path[i], p); if (d < bd) { bd = d; best = i; } }
  return best;
};

/** Point a fraction f (0..1) of the way along path[a..b], by distance. */
function along(path: Pos[], a: number, b: number, f: number): Pos {
  if (b <= a) return path[a];
  let total = 0;
  for (let i = a; i < b; i++) total += dist(path[i], path[i + 1]);
  let left = total * f;
  for (let i = a; i < b; i++) {
    const d = dist(path[i], path[i + 1]);
    if (left <= d) {
      const k = d ? left / d : 0;
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * k, path[i][1] + (path[i + 1][1] - path[i][1]) * k];
    }
    left -= d;
  }
  return path[b];
}

// Timetables are in whole minutes: "arr 14:06, dep 14:07" doesn't mean a minute standing still.
// Such short stops last DWELL ms, the rest of that minute is driving. From 2 minutes on the train really stands there.
const arrivesAt = (stops: Call[], k: number) => (k === stops.length - 1 || ms(stops[k].dep) - ms(stops[k].arr) >= 120_000 ? ms(stops[k].arr) : Math.max(ms(stops[k].arr), ms(stops[k].dep) - DWELL));

/** How far along its stops the vehicle is: 2 = standing at the third stop, 2.5 = halfway to the fourth. */
export function stopIndexAt(stops: Call[], now: number): number {
  for (let i = 0; i < stops.length - 1; i++) {
    const dep = ms(stops[i].dep), arr = arrivesAt(stops, i + 1);
    if (now < dep) return i;
    if (now < arr) return i + (now - dep) / Math.max(1, arr - dep);
  }
  return stops.length - 1;
}

/** Where the vehicle is at time `now`, from its stops (each { name, pos, arr, dep }) and its line on the map. */
export function locate(stops: Call[], path: Pos[], now: number): VehiclePlace {
  const first = stops[0], last = stops[stops.length - 1];
  if (now < ms(first.dep)) return { status: "before", pos: first.pos ?? null, prev: null, next: 0 };
  if (now >= ms(last.arr)) return { status: "done", pos: last.pos ?? null, prev: stops.length - 1, next: null };
  const arrOf = (k: number) => arrivesAt(stops, k);
  for (let i = 0; i < stops.length - 1; i++) {
    const s = stops[i], n = stops[i + 1];
    if (now < ms(s.dep)) return { status: "at", pos: s.pos ?? null, prev: i, next: i + 1 };   // standing at a stop
    if (now < arrOf(i + 1)) {
      const f = (now - ms(s.dep)) / Math.max(1, arrOf(i + 1) - ms(s.dep));
      let pos: Pos | null = s.pos && n.pos ? [s.pos[0] + (n.pos[0] - s.pos[0]) * f, s.pos[1] + (n.pos[1] - s.pos[1]) * f] : s.pos || n.pos || null;
      if (path.length > 1 && s.pos && n.pos) {                                         // follow the real track
        const a = nearestIndex(path, s.pos), b = nearestIndex(path, n.pos, a);
        pos = along(path, a, b, f);
      }
      return { status: "moving", pos, prev: i, next: i + 1 };
    }
  }
  return { status: "at", pos: last.pos ?? null, prev: stops.length - 1, next: null };
}

