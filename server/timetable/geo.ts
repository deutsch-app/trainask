// Distances, good enough within Germany.

import type { Pos } from "../../shared/contracts.ts";

const RAD = Math.PI / 180;
/** Metres per degree of latitude. */
export const DEGREE = 111_320;

const flat = (a: Pos, b: Pos) => Math.hypot((b[1] - a[1]) * Math.cos(((a[0] + b[0]) / 2) * RAD), b[0] - a[0]);
export const metres = (a: Pos, b: Pos): number => flat(a, b) * DEGREE;
export const km = (a: Pos, b: Pos): number => flat(a, b) * RAD * 6371;
/** "50.1,8.6" -> [50.1, 8.6]; a stop's id -> null */
export function posOf(place: string | null | undefined): Pos | null {
  const m = place?.match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}
