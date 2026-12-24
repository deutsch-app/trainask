// What the phone remembers. Names and shapes are those of the old page: nobody loses home, work, their route or a running trip.
// Broken or missing data never throws: you get the empty value. A new key gets a line in SAVED, nothing else uses localStorage.

import type { AtStop, Lang, Place, Prefer, StationKind, Trip, Query } from "../../../shared/contracts.ts";
import type { AlertsSaved, AltFound, Promised, TrackerSaved } from "./where.ts";

export interface MyPlaces { home?: string; work?: string }
export interface Recent { to: Place; from: Place | null }
export interface RouteEnd { name: string; place: string }
/** "My route". at: when you turned it round by hand (ms). */
export interface MyRoute { a: RouteEnd; b: RouteEnd; prefer?: Prefer | null; dticket?: boolean; dir?: "ab" | "ba"; at?: number | null }
export interface KnownStation { name: string; ask: AtStop }
/** The running trip, for after a reload. */
export interface SavedRide {
  trip: Trip; backup?: Trip; alt?: AltFound | null; query: Query;
  tracker?: TrackerSaved; alarms?: AlertsSaved; promise?: Promised | null; norun?: boolean;
}

/** What a Groq key looks like. */
export const AI_KEY = /^gsk_[A-Za-z0-9]{20,200}$/;

interface Item<T> { read: (raw: string | null) => T; write: (value: T) => string }
type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const isText = (x: unknown): x is string => typeof x === "string" && x !== "";

const flag = (first = false): Item<boolean> => ({ read: (raw) => (raw ?? (first ? "1" : "0")) === "1", write: (v) => (v ? "1" : "0") });
/** JSON that has to pass `ok`, otherwise `empty`. */
const json = <T>(empty: T, ok: (x: unknown) => T | null): Item<T> => ({
  read: (raw) => { try { return (raw ? ok(JSON.parse(raw)) : null) ?? empty; } catch { return empty; } },
  write: (v) => JSON.stringify(v),
});
const list = <T>(ok: (x: unknown) => boolean) => json<T[]>([], (x) => (Array.isArray(x) ? (x.filter(ok) as T[]) : null));
const isPlace = (x: unknown) => isObj(x) && isText(x.name);
const isEnd = (x: unknown) => isPlace(x) && isText((x as Obj).place);
const isStop = (x: unknown) => isObj(x) && (isText(x.stopId) || (typeof x.lat === "number" && typeof x.lon === "number"));
const stop = json<{ stopId: string } | null>(null, (x) => (isObj(x) && isText(x.stopId) ? { stopId: x.stopId } : null));

const SAVED = {
  lang: { read: (raw) => (raw === "en" ? "en" : "de"), write: (v) => v } as Item<Lang>,
  dticket: flag(),
  moretime: flag(),
  aikey: { read: (raw) => (raw && AI_KEY.test(raw) ? raw : null), write: (v) => v ?? "" } as Item<string | null>,
  places: json<MyPlaces>({}, (x) => (isObj(x) ? { ...(isText(x.home) && { home: x.home }), ...(isText(x.work) && { work: x.work }) } : null)),
  recent: list<Recent>((x) => isObj(x) && isPlace(x.to) && (x.from == null || isPlace(x.from))),
  route: json<MyRoute | null>(null, (x) => (isObj(x) && isEnd(x.a) && isEnd(x.b) ? (x as unknown as MyRoute) : null)),
  station: stop,
  stationLast: stop,
  stationKind: { read: (raw) => (raw === "road" ? "road" : "rail"), write: (v) => v } as Item<StationKind>,
  stations: list<KnownStation>((x) => isObj(x) && isText(x.name) && isStop(x.ask)),
  liveTrip: json<SavedRide | null>(null, (x) => (isObj(x) && isObj(x.trip) && Array.isArray(x.trip.legs) && x.trip.legs.length ? (x as unknown as SavedRide) : null)),
  "al.sound": flag(true),
  "al.voice": flag(),
  "al.wake": flag(),
  "al.note": flag(),
};
export type StorageKey = keyof typeof SAVED;
export type Saved<K extends StorageKey> = (typeof SAVED)[K] extends Item<infer T> ? T : never;

export const storage = {
  get<K extends StorageKey>(key: K): Saved<K> {
    let raw: string | null = null;
    try { raw = localStorage.getItem(key); } catch { /* some private windows allow nothing */ }
    return (SAVED[key] as unknown as Item<Saved<K>>).read(raw);
  },
  /** False: the browser saved nothing (private window, full). */
  set<K extends StorageKey>(key: K, value: Saved<K>): boolean {
    try { localStorage.setItem(key, (SAVED[key] as unknown as Item<Saved<K>>).write(value)); return true; } catch { return false; }
  },
  remove(key: StorageKey): void { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};

/** For this tab only: the results, so a reload shows them again. The caller checks what comes back. */
export const session = {
  get(key: "results"): unknown { try { return JSON.parse(sessionStorage.getItem(key) || "null"); } catch { return null; } },
  set(key: "results", value: unknown): void { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { session.remove(key); } }, // full: nothing is better than something old
  remove(key: "results"): void { try { sessionStorage.removeItem(key); } catch { /* ignore */ } },
};
