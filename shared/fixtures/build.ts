// Building blocks for made-up trips. No real person, no real request.

import type { Alert, Leg, Pos, Ride, Step, Stop, Trip, Walk } from "../contracts.ts";

/** "Now" of all fixtures: Monday 28 December 2026, 12:00 in Germany. In tests: setClock({ at: NOW, rate: 0 }). */
export const NOW = Date.parse("2026-12-28T11:00:00Z");
/** ISO time `min` minutes after NOW (or after `base`). */
export const at = (min: number, base = NOW): string => new Date(base + min * 60_000).toISOString();

const none = { fromPos: null, toPos: null, fromLevel: null, toLevel: null, track: "", trackPlanned: "", toTrack: "", cancelled: false, cancelReason: null, alerts: [] as Alert[], path: [] as Pos[], stops: [] as Stop[], steps: [] as Step[] };

/** A ride from minute `dep` to minute `arr`; late: minutes late the whole way. */
export function ride(tripId: string, line: string, dep: number, arr: number, { late = 0, base = NOW, ...o }: Partial<Ride> & { late?: number; base?: number } = {}): Ride {
  return {
    ...none, mode: "REGIONAL_RAIL", tripId, line, number: "", headsign: "Frankfurt(Main)Hbf", direction: "0", from: "Darmstadt Hauptbahnhof", to: "Frankfurt (Main) Hauptbahnhof",
    fromStopId: "de:06411:4734:1", toStopId: "de:06412:10:1", dep: at(dep + late, base), depPlanned: at(dep, base), arr: at(arr + late, base), arrPlanned: at(arr, base),
    realTime: true, minutes: arr - dep, meters: 0, ...o,
  };
}
export function walk(minutes: number, dep: number, o: Partial<Walk> & { base?: number } = {}): Walk {
  const { base = NOW, ...rest } = o;
  return {
    ...none, mode: "WALK", tripId: "", line: "", number: "", headsign: "", direction: "", from: "START", to: "END", fromStopId: "", toStopId: "",
    dep: at(dep, base), depPlanned: at(dep, base), arr: at(dep + minutes, base), arrPlanned: at(dep + minutes, base), realTime: false, minutes, meters: minutes * 70, ...rest,
  };
}
export const stop = (name: string, min: number, pos: Pos | null = null, o: Partial<Stop> = {}): Stop => ({ name, time: at(min), planned: at(min), pos, track: "", cancelled: false, ...o });
export function trip(legs: Leg[], o: Partial<Trip> = {}): Trip {
  const start = legs[0]!.dep, end = legs.at(-1)!.arr;
  return { start, end, minutes: Math.round((Date.parse(end) - Date.parse(start)) / 60_000), transfers: Math.max(0, legs.filter((l) => l.mode !== "WALK").length - 1), legs, cancelled: legs.some((l) => l.cancelled), checked: true, ...o };
}
