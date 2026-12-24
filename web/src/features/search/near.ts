// The stops around one place: loaded once and shared by every box on the page, so the list answers each letter at once.

import type { Here, StopHint } from "../../../../shared/contracts.ts";
import { api } from "../../app/api.ts";

export const areaOf = (pos: Here): string => `${pos.lat.toFixed(2)},${pos.lon.toFixed(2)}`;
let around: { area: string; stops: Promise<StopHint[]> } | null = null;

export function stopsNear(pos: Here): Promise<StopHint[]> {
  const area = areaOf(pos);
  if (around?.area === area) return around.stops;
  const mine = around = { area, stops: api.suggest({ lat: pos.lat, lon: pos.lon }) };
  void mine.stops.then((list) => { if (!list.length && around === mine) around = null; }); // offline: try again next time
  return mine.stops;
}
/** For tests. */
export const forgetStops = (): void => { around = null; };
