// Two made-up trains for the tests: the first runs 20 km north in 20 minutes with stops at 6 and 12 km; you change to a second one going east.
import type { Pos, Ride, Stop, Walk } from "../../../../../shared/contracts.ts";

export const M = 111320, LAT = 50, LON = 8.6, K = Math.cos((LAT * Math.PI) / 180);
/** metres north and east of the first stop */
export const pt = (north: number, east = 0): Pos => [LAT + north / M, LON + east / (M * K)];
export const T0 = Date.parse("2026-12-15T10:00:00Z");
export const iso = (min: number): string => new Date(T0 + min * 60000).toISOString();
export const line = (a: Pos, b: Pos, n = 200): Pos[] => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
export const call = (name: string, time: string, pos: Pos | null, o: Partial<Stop> = {}): Stop => ({ name, time, planned: time, pos, track: "", cancelled: false, ...o });

const none = { number: "", headsign: "", direction: "", from: "A", to: "B", fromStopId: "a", toStopId: "b", fromPos: null, toPos: null, fromLevel: null, toLevel: null, track: "", trackPlanned: "", toTrack: "",
  realTime: false, cancelled: false, cancelReason: null, alerts: [], minutes: 0, meters: 0, path: [], stops: [], steps: [] };
type Times = { dep: string; arr: string };
export const aRide = (o: Partial<Ride> & Times): Ride => ({ ...none, tripId: "", mode: "REGIONAL_RAIL", line: "RE60", depPlanned: o.dep, arrPlanned: o.arr, ...o });
export const aWalk = (o: Partial<Walk> & Times): Walk => ({ ...none, tripId: "", mode: "WALK", line: "", depPlanned: o.dep, arrPlanned: o.arr, ...o });
