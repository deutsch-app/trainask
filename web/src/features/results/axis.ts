// The time axis all connections share, as numbers: you see which one leaves first, takes longest and waits most. Positions are percent.

import type { Trip } from "../../../../shared/contracts.ts";
import { now } from "../../core/clock.ts";
import { hm } from "../../core/time.ts";
import { colorOf, isRide, isWalk, previousRide } from "../../core/transport.ts";
import { isCancelled, walkMinutes } from "../../core/trip.ts";

const MIN = 60_000, STEPS = [5, 10, 15, 30, 60, 120, 180, 360, 720];

/** live: "now" is on it. */
export interface Axis { from: number; to: number; live: boolean }
/** From now (or from the first departure, if that is an hour away) to the last arrival. Cancelled ones only count if there is nothing else. */
export function axisOf(trips: Trip[], at = now()): Axis {
  const runs = trips.filter((x) => !isCancelled(x)), list = runs.length ? runs : trips;
  const first = Math.min(...list.map((x) => Date.parse(x.start))), last = Math.max(...list.map((x) => Date.parse(x.end)));
  const live = first - at < 60 * MIN && last > at, from = live ? Math.min(first, at) : first;
  return { from: from - Math.max(5 * MIN, last - from) * 0.035, to: last, live };
}
export const place = (axis: Axis, time: number): number => ((time - axis.from) / (axis.to - axis.from)) * 100;

/** Round times on a German clock, none at the edges or under the word "now". */
export function ticksOf(axis: Axis, at = now()): number[] {
  const minutes = (axis.to - axis.from) / MIN, step = STEPS.find((x) => minutes / x <= 4.5) ?? 1440;
  const [h = 0, m = 0] = hm(axis.from).split(":").map(Number), out: number[] = [];
  for (let time = Math.floor(axis.from / MIN) * MIN + (step - ((h * 60 + m) % step)) * MIN; time < axis.to; time += step * MIN) {
    const x = place(axis, time);
    if (x > 5 && x < 93 && !(axis.live && Math.abs(x - place(axis, at)) < 13)) out.push(time);
  }
  return out;
}

/** way: you walk or wait | tight: hardly any time left at this change | ride | out: this one is cancelled */
export interface Piece { is: "way" | "tight" | "ride" | "out"; left: number; width: number; color?: string }
/** One connection as a ribbon. */
export function ribbonOf(trip: Trip, axis: Axis): Piece[] {
  const out: Piece[] = [], { legs } = trip;
  const add = (is: Piece["is"], from: string, to: string, color?: string) => {
    const a = Math.max(0, place(axis, Date.parse(from))), b = Math.min(100, place(axis, Date.parse(to)));
    if (b > a) out.push({ is, left: a, width: b - a, ...(color ? { color } : {}) });
  };
  add("way", trip.start, trip.end);
  legs.forEach((leg, li) => {
    const prev = previousRide(legs, li), before = legs[prev];
    if (isWalk(leg) || !before || leg.cancelled || before.cancelled) return;
    if ((Date.parse(leg.dep) - Date.parse(before.arr)) / MIN - walkMinutes(legs.slice(prev + 1, li)) <= 2) add("tight", before.arr, leg.dep);
  });
  for (const leg of legs.filter(isRide)) add(leg.cancelled ? "out" : "ride", leg.dep, leg.arr, colorOf(leg.mode));
  return out;
}
