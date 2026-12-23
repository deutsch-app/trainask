// Demo rides (?demo in the URL): a pretend phone that travels along your trip, so the live screen can be tried at a desk.
// It feeds the same functions as the real GPS and motion sensor; only the clock runs faster.

import { setClock, resetClock, now } from "./clock.js";
import { setFakeMotion } from "./sensors.js";
import { rideLine } from "./tracker.js";
import { state, liveTrip } from "./state.js";

export const SCENARIOS = ["ride", "miss", "tunnel", "run", "track"];

const MIN = 60_000;
const ms = (iso) => Date.parse(iso);
const isWalk = (leg) => leg.mode === "WALK";
const M = 111320;
const meters = (a, b) => Math.hypot((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), b[0] - a[0]) * M;
const between = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

/**
 * The pretend journey as a list of pieces { from, to, activity, gps, at(time) -> [lat, lon] }. Pure, so it can be tested.
 * "ride": front car, every change, arrive · "miss": still far from the station when it leaves · "tunnel": no GPS on the first ride · "run": late, running
 * · "track": the platform changes while you wait for the first train
 */
export function buildJourney(trip, scenario = "ride") {
  const rides = trip.legs.filter((l) => !isWalk(l) && l.fromPos && l.toPos);
  if (!rides.length) return [];
  const pieces = [];
  const stay = (from, to, p) => { if (to > from) pieces.push({ from, to, activity: "still", gps: true, at: () => p }); };
  const walk = (from, to, a, b, activity = "walk") => { if (to > from) pieces.push({ from, to, activity, gps: true, at: (t) => between(a, b, (t - from) / (to - from)) }); };

  // where in the train you sit: well ahead of the stop's point on long trains
  const seat = (leg) => {
    const { total } = rideLine(leg);
    return ["BUS", "COACH", "TRAM"].includes(leg.mode) ? 10 : Math.min(180, total * 0.1);
  };

  const dep0 = ms(rides[0].dep), stop0 = rides[0].fromPos;
  const door0 = rideLine(rides[0]).pointAt(seat(rides[0]));
  // start a few hundred metres away, to the side of the track
  const home = (dist) => [stop0[0] + (dist * 0.8) / M, stop0[1] - (dist * 0.6) / (M * Math.cos((stop0[0] * Math.PI) / 180))];

  if (scenario === "miss") {
    walk(dep0 - 4 * MIN, dep0 + 14 * MIN, home(1400), stop0);
    stay(dep0 + 14 * MIN, dep0 + 20 * MIN, stop0);
    return pieces;
  }
  if (scenario === "run") {
    const start = dep0 - 3 * MIN;
    walk(start, dep0 - 45_000, home(440), stop0, "run"); // to the platform, then along it to the front car
    walk(dep0 - 45_000, dep0 - 5_000, stop0, door0);
    stay(dep0 - 5_000, dep0, door0);
  } else {
    walk(dep0 - 6 * MIN, dep0 - 2 * MIN, home(320), door0);
    stay(dep0 - 2 * MIN, dep0, door0);
  }

  rides.forEach((leg, i) => {
    const line = rideLine(leg), offset = seat(leg), a = ms(leg.dep), b = ms(leg.arr);
    pieces.push({
      from: a, to: b, activity: "vehicle", gps: !(scenario === "tunnel" && i === 0), riding: true,
      at: (t) => line.pointAt(Math.min(line.total, line.alongAt(t) + offset)),
    });
    const next = rides[i + 1];
    if (!next) {
      // out of the station and on to where you really want to go
      const end = leg.toPos, on = trip.legs.slice(trip.legs.indexOf(leg) + 1).filter(isWalk);
      const goal = on[on.length - 1]?.toPos || [end[0] + 40 / M, end[1]];
      const way = rideLine({ mode: "WALK", dep: leg.arr, arr: leg.arr, stops: [], path: [end, ...on.flatMap((l) => l.path || []), goal] });
      const there = b + 20_000 + Math.max(30_000, (way.total / 1.3) * 1000);
      stay(b, b + 20_000, end);
      pieces.push({ from: b + 20_000, to: there, activity: "walk", gps: true, at: (t) => way.pointAt((way.total * (t - b - 20_000)) / (there - b - 20_000)) });
      stay(there, there + 2 * MIN, goal);
      return;
    }
    const door = rideLine(next).pointAt(seat(next)), gap = ms(next.dep) - b;
    const off = b + Math.min(20_000, gap * 0.2);
    const there = Math.min(ms(next.dep) - Math.min(15_000, gap * 0.1), off + (Math.max(40, meters(leg.toPos, door)) / 1.3) * 1000);
    stay(b, off, leg.toPos);
    walk(off, there, leg.toPos, door);
    stay(there, ms(next.dep), door);
  });
  return pieces;
}

let timer = null;

/**
 * Travel along `trip`. Resolves at once with false if the trip can't be played.
 * @param {{ rate?: number, scenario?: string, onEnd?: Function }} options  rate: how many times faster than real time
 */
export async function startSim(trip, { rate = 20, scenario = "ride", onEnd } = {}) {
  stopSim();
  const journey = buildJourney(trip, scenario);
  if (!journey.length) return false;
  const { handleFix } = await import("./location.js");
  setClock({ at: journey[0].from, rate });

  let last = null, motion, changed = scenario !== "track";
  const step = () => {
    const t = now(), mine = changed ? null : liveTrip(), first = mine?.legs.findIndex((l) => !isWalk(l)) ?? -1;
    if (first >= 0) { // "today from platform 7" while you stand on platform 4
      const old = mine.legs[first].track, late = t > ms(mine.legs[first].dep) - 80_000;
      changed = late && !!old;
      if (late === !!old) state.run.trips[state.run.sel] = { ...mine, legs: mine.legs.map((l, i) => (i === first ? { ...l, track: old ? String((parseInt(old, 10) || 4) + 3) : "4" } : l)) };
    }
    const piece = journey.find((p) => t >= p.from && t < p.to);
    if (!piece) {
      if (t >= journey[journey.length - 1].to) { clearInterval(timer); timer = null; onEnd?.(); }
      return;
    }
    if (piece.activity !== motion) { motion = piece.activity; setFakeMotion(motion); }
    if (!piece.gps) { last = null; return; }
    const p = piece.at(t);
    const speed = last && t > last.t ? meters(last.p, p) / ((t - last.t) / 1000) : 0;
    last = { p, t };
    handleFix({ lat: p[0], lon: p[1], accuracy: 15, speed, t });
  };
  step();
  timer = setInterval(step, Math.max(100, Math.min(1000, 4000 / rate))); // a fix about every 4 s of pretend time
  return true;
}

/** Stop pretending: real clock, real sensors. */
export function stopSim() {
  clearInterval(timer);
  timer = null;
  setFakeMotion(undefined);
  resetClock();
}
