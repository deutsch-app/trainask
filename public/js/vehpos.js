// Where a bus / tram / train is right now, from its stops' live times and its line on the map.
// Shared: the server uses it, and the "Where is it now?" popup runs it every second so the vehicle moves smoothly.

const ms = (iso) => Date.parse(iso);
const DWELL = 20000; // a normal stop: ~20 s
const dist = (a, b) => {
  const r = Math.PI / 180;
  return Math.hypot((b[1] - a[1]) * Math.cos(((a[0] + b[0]) / 2) * r), b[0] - a[0]);
};
const nearestIndex = (path, p, from = 0) => {
  let best = from, bd = Infinity;
  for (let i = from; i < path.length; i++) { const d = dist(path[i], p); if (d < bd) { bd = d; best = i; } }
  return best;
};

/** Point a fraction f (0..1) of the way along path[a..b], by distance. */
function along(path, a, b, f) {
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

/** Where the vehicle is at time `now`, from its stops (each { name, pos, arr, dep }) and its line on the map. */
export function locate(stops, path, now) {
  const first = stops[0], last = stops[stops.length - 1];
  if (now < ms(first.dep)) return { status: "before", pos: first.pos, prev: null, next: 0 };
  if (now >= ms(last.arr)) return { status: "done", pos: last.pos, prev: stops.length - 1, next: null };
  // Timetables are in whole minutes: "arr 14:06, dep 14:07" doesn't mean a minute standing still.
  // Stops last at most DWELL ms (longer only at the last stop); the rest of that minute is driving.
  const arrOf = (k) => (k === stops.length - 1 ? ms(stops[k].arr) : Math.max(ms(stops[k].arr), ms(stops[k].dep) - DWELL));
  for (let i = 0; i < stops.length - 1; i++) {
    const s = stops[i], n = stops[i + 1];
    if (now < ms(s.dep)) return { status: "at", pos: s.pos, prev: i, next: i + 1 };   // standing at a stop
    if (now < arrOf(i + 1)) {
      const f = (now - ms(s.dep)) / Math.max(1, arrOf(i + 1) - ms(s.dep));
      let pos = s.pos && n.pos ? [s.pos[0] + (n.pos[0] - s.pos[0]) * f, s.pos[1] + (n.pos[1] - s.pos[1]) * f] : s.pos || n.pos;
      if (path.length > 1 && s.pos && n.pos) {                                         // follow the real track
        const a = nearestIndex(path, s.pos), b = nearestIndex(path, n.pos, a);
        pos = along(path, a, b, f);
      }
      return { status: "moving", pos, prev: i, next: i + 1 };
    }
  }
  return { status: "at", pos: last.pos, prev: stops.length - 1, next: null };
}

