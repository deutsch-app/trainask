import type { Here, Pos } from "../../../shared/contracts.ts";

/** Straight-line distance in metres between two [lat, lon] points. */
export function metersBetween(a: Pos, b: Pos): number {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const posOf = (here: Here): Pos => [here.lat, here.lon];
/** "49.87,8.63" as the server wants it. */
export const placeAt = (p: Pos): string => p.join(",");

/** "49.87,8.63" -> [49.87, 8.63]; null for a stop id. */
export function pointOf(place: string): Pos | null {
  const p = place.split(",").map(Number);
  return p.length === 2 && p.every(Number.isFinite) ? [p[0]!, p[1]!] : null;
}

/** Real paths are about 30 % longer than a straight line. */
export const DETOUR = 1.3;
