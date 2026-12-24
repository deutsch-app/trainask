// How you are moving, worked out from the phone's motion sensor. Pure maths.
// It notices a run within ~3 s, much faster than GPS, and it works underground.
// "vehicle" is only a hint: a train on good track feels like a hand holding a phone.

import type { Movement } from "../../core/where.ts";

/** m: strength of the acceleration including gravity, m/s² */
export interface Shake { t: number; m: number }
/** cadence: steps per second */
export interface Gait { activity: Movement | null; cadence: number | null }

const HZ = 50, NONE: Gait = { activity: null, cadence: null };
const mean = (x: number[]): number => x.reduce((s, v) => s + v, 0) / x.length;

/** The same spacing for every phone: they report anywhere from 15 to 100 times a second. */
function evenly(list: Shake[]): number[] {
  const out: number[] = [], end = list[list.length - 1]!.t;
  for (let t = list[0]!.t, i = 0; t <= end; t += 1000 / HZ) {
    while (i < list.length - 2 && list[i + 1]!.t < t) i++;
    const a = list[i]!, b = list[i + 1]!;
    out.push(a.m + (b.m - a.m) * Math.min(1, Math.max(0, (t - a.t) / Math.max(1, b.t - a.t))));
  }
  return out;
}

/** Steps repeat: the rhythm between 1.2 and 4 steps per second, and how regular it is (0..1). */
function rhythm(d: number[], power: number, rms: number): { rate: number | null; regular: number } {
  const like = (lag: number) => {
    let s = 0;
    for (let i = lag; i < d.length; i++) s += d[i]! * d[i - lag]!;
    return s / (d.length - lag) / power;
  };
  const from = Math.floor(HZ / 4), to = Math.ceil(HZ / 1.2), score: number[] = [];
  for (let lag = from - 1; lag <= to + 1; lag++) score[lag] = like(lag);
  let best = 0;
  for (let lag = from; lag <= to; lag++) if (score[lag]! > (score[best] ?? 0)) best = lag;
  // left and right foot differ a little, so two steps can match better than one: prefer the shorter rhythm
  for (let lag = from; lag < best; lag++) {
    if (score[lag]! > 0.75 * score[best]! && score[lag]! >= score[lag - 1]! && score[lag]! >= score[lag + 1]!) { best = lag; break; }
  }
  const regular = score[best] ?? 0;
  if (!best || regular <= 0.4) return { rate: null, regular };
  // between two samples: fit a curve through the peak
  const a = score[best - 1]!, c = score[best + 1]!, bend = a - 2 * regular + c;
  const rate = HZ / (best + (bend < 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * bend))) : 0));
  return { rate: rate < 1.7 && rms >= 2.5 ? rate * 2 : rate, regular }; // nobody hits the ground this hard this slowly: that was every second step
}

/** The movement in about 2-3 s of samples, oldest first. */
export function classify(list: Shake[]): Gait {
  if (list.length < 20 || list[list.length - 1]!.t - list[0]!.t < 1700) return NONE;
  const x = evenly(list), middle = mean(x), d = x.map((v) => v - middle), power = mean(d.map((v) => v * v)), rms = Math.sqrt(power);
  if (rms < 0.12) return { activity: "still", cadence: null };
  const { rate, regular } = rhythm(d, power, rms), cadence = rate && Math.round(rate * 10) / 10;
  // Running is quick steps; in the hand it doesn't shake harder than a firm walk with the phone in a pocket.
  if (rate && ((rate >= 2.42 && rms >= 1.8) || rms >= 6)) return { activity: "run", cadence };
  if (rate && (rms >= 0.5 || (rms >= 0.3 && regular > 0.65 && rate >= 1.4))) return { activity: "walk", cadence };
  return { activity: rms < 1.5 ? "vehicle" : null, cadence: null };
}
