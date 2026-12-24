// Stations you looked at or travelled from, one tap away.

import type { StationAnswer } from "../../../../shared/contracts.ts";
import { short } from "../../core/format.ts";
import { pointOf } from "../../core/geo.ts";
import { storage, type KnownStation } from "../../core/storage.ts";

const MOST = 5;
const idOf = (s: KnownStation) => ("stopId" in s.ask ? s.ask.stopId : null);

export const storedName = (stopId: string): string | null => storage.get("stations").find((s) => idOf(s) === stopId)?.name ?? null;
export function remember({ id, stop }: StationAnswer): void {
  if (stop) storage.set("stations", [{ name: stop, ask: { stopId: id } }, ...storage.get("stations").filter((s) => idOf(s) !== id)].slice(0, MOST));
}
/** The last ones looked at, then those of your trips; each once, without the one on screen. */
export function recentStations(shown: string): KnownStation[] {
  const trips = storage.get("recent").flatMap((r) => [r.from, r.to]).flatMap((p): KnownStation[] => {
    if (p?.kind !== "station" || !p.place) return [];
    const point = pointOf(p.place);
    return [{ name: p.name, ask: point ? { lat: point[0], lon: point[1] } : { stopId: p.place } }];
  });
  const seen = new Set([short(shown)]);
  return [...storage.get("stations"), ...trips].filter((s) => !seen.has(short(s.name)) && seen.add(short(s.name))).slice(0, MOST);
}
