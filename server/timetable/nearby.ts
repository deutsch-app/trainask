// Stops around a position. Stops don't move: asked once in a while for everybody.

import type { Pos } from "../../shared/contracts.ts";
import { memory } from "../memory.ts";
import { routerGet, type RawPlace } from "./planner.ts";

const around = memory<RawPlace[]>(10 * 60_000, 500);
/** The closest stops, closest first. */
export const nearestStops = ([lat, lon]: Pos): Promise<RawPlace[]> => around(`${lat.toFixed(4)},${lon.toFixed(4)}`, async () => {
  const r = await routerGet<RawPlace[]>(`/api/v1/reverse-geocode?place=${lat},${lon}&type=STOP`);
  return Array.isArray(r) ? r : [];
});

/** Every stop in a box `far` degrees to each side. */
export async function stopsInBox([lat, lon]: Pos, far: number, digits?: number): Promise<RawPlace[]> {
  const n = (x: number) => (digits == null ? String(x) : x.toFixed(digits));
  const r = await routerGet<RawPlace[]>(`/api/v1/map/stops?min=${n(lat - far)},${n(lon - far * 1.6)}&max=${n(lat + far)},${n(lon + far * 1.6)}`);
  return Array.isArray(r) ? r : [];
}

/**
 * The most useful stop nearby: a big station a few steps further beats a lonely entry of a foreign timetable.
 * German stops exist in several data sources; "de-DELFI_de:06411:4734" is the whole station with all its lines.
 * Returns the ids to try, best first (a few stations aren't in the "de-DELFI" source).
 */
export function bestStops(found: Pick<RawPlace, "id" | "score" | "modes">[]): string[] {
  const german = found.flatMap((p) => { const id = p.id?.match(/_(de:\d+:\d+)/)?.[1]; return p.id && id ? [{ p, own: p.id, id }] : []; });
  if (!german.length) return found[0]?.id ? [found[0].id] : [];
  const cost = ({ p }: (typeof german)[number]) => (p.score ?? 0) - 40 * (p.modes?.length || 0); // score = metres away
  const best = german.sort((a, b) => cost(a) - cost(b))[0];
  return [`de-DELFI_${best.id}`, best.own];
}
