// Practice rides (?demo in the URL): a pretend phone that travels along your trip, so the live screen can be tried at a desk.
// It feeds the same functions as the real GPS and motion sensor; only the clock runs faster.

import type { Pos, Ride, Trip } from "../../../../shared/contracts.ts";
import { now, resetClock, setClock } from "../../core/clock.ts";
import { isRide, isRoad, isWalk } from "../../core/transport.ts";
import type { Movement } from "../../core/where.ts";
import { liveTrip, rideStore } from "../../app/stores/ride.ts";
import { device } from "../device/index.ts";
import { apart, MIN, ms, rideLine } from "./track/line.ts";

export const SCENARIOS = ["ride", "miss", "tunnel", "run", "track"] as const;
export type Scenario = (typeof SCENARIOS)[number];
const M = 111320;
const between = (a: Pos, b: Pos, f: number): Pos => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];

export interface Piece { from: number; to: number; activity: Movement; gps: boolean; at: (time: number) => Pos }
type Placed = Ride & { fromPos: Pos; toPos: Pos };

/**
 * The pretend journey as a list of pieces. Pure, so it can be tested.
 * "ride": front car, every change, arrive · "miss": still far from the station when it leaves · "tunnel": no GPS on the first ride · "run": late, running
 * · "track": the platform changes while you wait for the first train
 */
export function buildJourney(trip: Pick<Trip, "legs">, scenario: Scenario = "ride"): Piece[] {
  const rides = trip.legs.filter((l): l is Placed => isRide(l) && !!l.fromPos && !!l.toPos), first = rides[0];
  if (!first) return [];
  const pieces: Piece[] = [];
  const stay = (from: number, to: number, p: Pos) => { if (to > from) pieces.push({ from, to, activity: "still", gps: true, at: () => p }); };
  const walk = (from: number, to: number, a: Pos, b: Pos, activity: Movement = "walk") => { if (to > from) pieces.push({ from, to, activity, gps: true, at: (t) => between(a, b, (t - from) / (to - from)) }); };
  // where in the train you sit: well ahead of the stop's point on long trains
  const seat = (leg: Ride) => (isRoad(leg) ? 10 : Math.min(180, rideLine(leg).total * 0.1));

  const dep0 = ms(first.dep), stop0 = first.fromPos, door0 = rideLine(first).pointAt(seat(first));
  // start a few hundred metres away, to the side of the track
  const home = (dist: number): Pos => [stop0[0] + (dist * 0.8) / M, stop0[1] - (dist * 0.6) / (M * Math.cos((stop0[0] * Math.PI) / 180))];

  if (scenario === "miss") {
    walk(dep0 - 4 * MIN, dep0 + 14 * MIN, home(1400), stop0);
    stay(dep0 + 14 * MIN, dep0 + 20 * MIN, stop0);
    return pieces;
  }
  if (scenario === "run") {
    walk(dep0 - 3 * MIN, dep0 - 45_000, home(440), stop0, "run"); // to the platform, then along it to the front car
    walk(dep0 - 45_000, dep0 - 5_000, stop0, door0);
    stay(dep0 - 5_000, dep0, door0);
  } else {
    walk(dep0 - 6 * MIN, dep0 - 2 * MIN, home(320), door0);
    stay(dep0 - 2 * MIN, dep0, door0);
  }

  rides.forEach((leg, i) => {
    const line = rideLine(leg), offset = seat(leg), a = ms(leg.dep), b = ms(leg.arr);
    pieces.push({ from: a, to: b, activity: "vehicle", gps: !(scenario === "tunnel" && i === 0), at: (t) => line.pointAt(Math.min(line.total, line.alongAt(t) + offset)) });
    const next = rides[i + 1];
    if (!next) { // out of the station and on to where you really want to go
      const end = leg.toPos, on = trip.legs.slice(trip.legs.indexOf(leg) + 1).filter(isWalk), goal: Pos = on.at(-1)?.toPos ?? [end[0] + 40 / M, end[1]];
      const way = rideLine({ mode: "WALK", dep: leg.arr, arr: leg.arr, stops: [], fromPos: end, toPos: goal, path: [end, ...on.flatMap((l) => l.path ?? []), goal] });
      const out = b + 20_000, there = out + Math.max(30_000, (way.total / 1.3) * 1000);
      stay(b, out, end);
      pieces.push({ from: out, to: there, activity: "walk", gps: true, at: (t) => way.pointAt((way.total * (t - out)) / (there - out)) });
      stay(there, there + 2 * MIN, goal);
      return;
    }
    const door = rideLine(next).pointAt(seat(next)), dep = ms(next.dep), gap = dep - b, off = b + Math.min(20_000, gap * 0.2);
    const there = Math.min(dep - Math.min(15_000, gap * 0.1), off + (Math.max(40, apart(leg.toPos, door)) / 1.3) * 1000);
    stay(b, off, leg.toPos);
    walk(off, there, leg.toPos, door);
    stay(there, dep, door);
  });
  return pieces;
}

/** "Today from platform 7" while you stand on platform 4; none known: first 4, then 7. True: it has changed. */
function movePlatform(t: number): boolean {
  const trip = liveTrip(), i = trip?.legs.findIndex(isRide) ?? -1, first = trip?.legs[i];
  if (!trip || !first) return false;
  const old = first.track, late = t > ms(first.dep) - 80_000;
  if (late === !!old) rideStore.replaceTrip(trip, { ...trip, legs: trip.legs.map((l, k) => (k === i ? { ...l, track: old ? String((parseInt(old, 10) || 4) + 3) : "4" } : l)) });
  return late && !!old;
}

let timer: ReturnType<typeof setInterval> | undefined;
/** Travel along `trip`. False: it can't be played. rate: how many times faster than real time. */
export function startSim(trip: Trip, { rate = 20, scenario = "ride" as Scenario } = {}): boolean {
  stopSim();
  const journey = buildJourney(trip, scenario), start = journey[0];
  if (!start) return false;
  device.fake.gps(true);
  setClock({ at: start.from, rate });
  let last: { p: Pos; t: number } | null = null, motion: Movement | undefined, changed = scenario !== "track";
  const step = () => {
    const t = now(), piece = journey.find((p) => t >= p.from && t < p.to);
    if (!changed) changed = movePlatform(t);
    if (!piece) { if (t >= journey.at(-1)!.to) clearInterval(timer); return; }
    if (piece.activity !== motion) { motion = piece.activity; device.fake.movement(motion); }
    if (!piece.gps) { last = null; return; }
    const p = piece.at(t), speed = last && t > last.t ? apart(last.p, p) / ((t - last.t) / 1000) : 0;
    last = { p, t };
    device.fake.fix({ lat: p[0], lon: p[1], accuracy: 15, speed, t });
  };
  step();
  timer = setInterval(step, Math.max(100, Math.min(1000, 4000 / rate))); // a fix about every 4 s of pretend time
  return true;
}
/** Stop pretending: real clock, real sensors. */
export function stopSim(): void {
  clearInterval(timer);
  device.fake.movement(undefined);
  device.fake.gps(false);
  resetClock();
}
