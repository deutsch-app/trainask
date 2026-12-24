// The numbers above the rails: lines are the shares, delay is the price. Pure.

import type { StationTrain } from "../../../../shared/contracts.ts";
import { LATE, mins } from "../../core/time.ts";
import { kindOf, type Kind } from "../../core/transport.ts";

/** Minutes late. Early counts as on time. */
export const lateBy = (x: Pick<StationTrain, "planned" | "dep">): number => Math.max(0, mins(x.planned, x.dep));

/** onTime: share in %, average: minutes; null if no train has live times. */
export function figures(trains: StationTrain[]): { onTime: number | null; average: number | null; off: number } {
  const live = trains.filter((x) => x.realTime && !x.cancelled), off = trains.filter((x) => x.cancelled).length;
  if (!live.length) return { onTime: null, average: null, off };
  return { onTime: Math.round((live.filter((x) => lateBy(x) < LATE).length / live.length) * 100), average: live.reduce((sum, x) => sum + lateBy(x), 0) / live.length, off };
}

export interface Price { line: string; kind: Kind; late: number; off: boolean }
/** The ticker: the next train of each line, at most 12. Fewer than three prices are no market. */
export function prices(trains: StationTrain[]): Price[] {
  const seen = new Set<string>();
  const list = trains.filter((x) => (x.realTime || x.cancelled) && !seen.has(x.line) && seen.add(x.line)).slice(0, 12);
  return list.length < 3 ? [] : list.map((x) => ({ line: x.line, kind: kindOf(x.mode), late: lateBy(x), off: x.cancelled }));
}
/** How often the prices stand in one half of the tape: it has to be wider than the screen, so the loop never shows a hole. */
export const repeats = (count: number): number => Math.ceil(11 / count);

const WIDE = 240, HIGH = 34;
/** One bar per train in time order, as high as its delay. null: too few trains for a chart. */
export function bars(trains: StationTrain[]): { width: number; bar: number; ok: string; late: string; off: string } | null {
  const list = trains.filter((x) => x.realTime || x.cancelled).slice(0, 40);
  if (list.length < 4) return null;
  const pitch = Math.min(16, Math.max(1.6, WIDE / list.length)), bar = Math.min(4, pitch * 0.66), d = { ok: "", late: "", off: "" }; // few trains: wider apart, never a tiny corner chart
  for (const [i, x] of list.entries()) {
    const n = lateBy(x), h = x.cancelled ? HIGH : n < LATE ? 4 + n * 2 : Math.round(6 + (Math.min(15, n) / 15) * 28);
    d[x.cancelled ? "off" : n < LATE ? "ok" : "late"] += `M${(i * pitch + bar / 2).toFixed(1)} 36v-${h}`;
  }
  return { width: Math.ceil((list.length - 1) * pitch + bar), bar: +bar.toFixed(1), ...d };
}
