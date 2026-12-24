// For the tests: a whole ride, second by second, with a made-up phone (clock, GPS, sound, voice, screen lock). Nothing leaves the computer.

import { vi } from "vitest";
import type { Leg, Pos, Query, Ride, Trip } from "../../../shared/contracts.ts";
import { fakeServer, type Replies } from "../../../shared/fixtures/fetch.ts";
import { me } from "../app/stores/me.ts";
import { search, useSearch } from "../app/stores/search.ts";
import { startViews } from "../app/stores/view.ts";
import { setLang } from "../core/i18n/index.ts";
import { device } from "../features/device/index.ts";
import { rideEngine } from "../features/ride/engine.ts";
import { useRideInfo } from "../features/ride/info.ts";
import { aRide, call, iso } from "../features/ride/track/testing.ts";
import type { Board, BoardName, BoardOf } from "../features/ride/view.ts";

export const T = Date.parse(iso(0));
/** km north of the first stop */
export const km = (north: number, east = 0): Pos => [50 + north / 111.32, 8 + east / 71.5];
export const query: Query = { from: { name: "A", place: "50,8" }, to: { name: "Goal", place: "50.18,8" }, time: null, arriveBy: false, prefer: null, dticket: false };
/** 20 km in 20 minutes with one stop halfway. */
export const train = (o: Partial<Ride> = {}): Ride => aRide({
  tripId: "T1", line: "RB75", headsign: "North", from: "A", to: "Goal", fromStopId: "a", toStopId: "b", fromPos: km(0), toPos: km(20), dep: iso(0), arr: iso(20), track: "1", trackPlanned: "1", minutes: 20,
  path: Array.from({ length: 81 }, (_, i) => km(i / 4)), stops: [call("Mid", iso(10), km(10))], realTime: true, ...o,
});
/** Goes on from Goal to End, 20 km further. */
export const onward = (dep = 26, o: Partial<Ride> = {}): Ride => train({ tripId: "T2", line: "RE2", from: "Goal", to: "End", fromStopId: "b", toStopId: "c", fromPos: km(20), toPos: km(40), dep: iso(dep), arr: iso(dep + 20), path: [km(20), km(40)], stops: [], ...o, ...(o.dep && !o.depPlanned ? { depPlanned: o.dep } : {}) });
export const tripOf = (...legs: Leg[]): Trip => ({ legs, start: legs[0]!.dep, end: legs.at(-1)!.arr, minutes: 20, transfers: legs.length - 1 });

/** What the phone did. */
export const phone = { chimes: [] as number[], said: [] as string[], locks: 0, audible: true, buzzes: [] as unknown[] };
class Sound {
  destination = {}; currentTime = 0;
  get state() { return phone.audible ? "running" : "interrupted"; }
  createGain() { return { connect: (x: unknown) => x, frequency: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, start() {}, stop() {} }; }
  createOscillator() { return { ...this.createGain(), start: () => { phone.chimes.push(Date.now()); } }; }
  resume = async () => {}; suspend = async () => {};
}
class Words { text: string; lang = ""; rate = 1; constructor(text: string) { this.text = text; } }

let stopViews = () => {};
/** A clean phone at minute -1. Call it first in every test. */
export function newPhone(replies: Replies = {}): ReturnType<typeof fakeServer> {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"], now: T - 60_000 });
  Object.assign(phone, { chimes: [], said: [], locks: 0, audible: true, buzzes: [] });
  vi.stubGlobal("AudioContext", Sound);
  vi.stubGlobal("SpeechSynthesisUtterance", Words);
  vi.stubGlobal("speechSynthesis", { speak: (w: Words) => { if (w.text) phone.said.push(w.text); }, cancel() {} });
  Object.defineProperty(navigator, "vibrate", { configurable: true, value: (p: unknown) => { phone.buzzes.push(p); return true; } });
  Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => { phone.locks++; return { released: false, addEventListener() {}, release: async () => { phone.locks--; } }; } } });
  const server = fakeServer({ "/api/status": (body) => ({ rides: body.rides.map(({ tripId }) => ({ tripId, found: false as const })), checked: iso(0) }), "/api/refresh": { trips: [], cancelledDepartures: [], checked: iso(0) }, "/api/detect": { sure: false, candidates: [] }, ...replies });
  vi.stubGlobal("fetch", server.fetch);
  setLang("en");
  me.reset();
  device.fake.gps(true);
  device.fake.movement(null);
  stopViews();
  stopViews = startViews();
  return server;
}
export function onScreen(...trips: Trip[]): void { search.clear(); useSearch.setState({ query, trips, sel: 0 }); }

/** Let answers of the server arrive. */
export const settle = async (): Promise<void> => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
/** where you are, in km along the line. null: no GPS */
export type Way = (minute: number) => number | null | Pos;
/** Go on until this minute. each: after every second. */
export async function travel(until: number, way: Way, each: (minute: number) => void = () => {}): Promise<void> {
  const place = (m: number) => { const x = way(m); return typeof x === "number" ? km(x) : x; };
  while (Date.now() < T + until * 60_000) {
    vi.advanceTimersByTime(1000);
    const m = (Date.now() - T) / 60_000, p = place(m), a = place(m - 0.01) ?? p, b = place(m + 0.01) ?? p;
    if (p && a && b) device.fake.fix({ lat: p[0], lon: p[1], accuracy: 10, speed: Math.hypot(b[0] - a[0], (b[1] - a[1]) * 0.643) * 111320 / 1.2, t: Date.now() });
    if (vi.getTimerCount() >= 0) await settle();
    each(m);
  }
}
/** Drives 1 km a minute from `late` on and stands at Mid for half a minute. */
export const drive = (late = 0) => (m: number): number => { const x = m - late; return x <= 0 ? 0 : x < 9.5 ? (x / 9.5) * 10 : x < 10 ? 10 : Math.min(20, x); };
/** The minutes at which it rang. */
export const rang = (): number[] => [...new Set(phone.chimes)].map((x) => (x - T) / 60_000);
export const board = (): (Board & { ringing: boolean }) => useRideInfo.getState().view!.board;
export function boardOf<N extends BoardName>(name: N): BoardOf<N> {
  const b = board();
  if (b.board !== name) throw new Error(`the board shows "${b.board}", not "${name}"`);
  return b as BoardOf<N>;
}
/** The page was closed and opened again: everything that was only in memory is gone, also the engine's. */
export function reload(): boolean {
  const kept = localStorage.getItem("liveTrip");
  rideEngine.end();
  if (kept) localStorage.setItem("liveTrip", kept);
  me.reset();
  search.clear();
  return rideEngine.resume();
}
