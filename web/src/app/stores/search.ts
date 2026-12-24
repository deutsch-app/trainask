// The question, what the server understood, and the list of connections. Trips in here are replaced, never edited.

import { create } from "zustand";
import type { AskTrips, CancelledDeparture, HereDeparture, Picks, Prefer, Query, Trip, Understood } from "../../../../shared/contracts.ts";
import { session } from "../../core/storage.ts";
import { firstRide, sameTrip, tidyTrip } from "../../core/trip.ts";
import { now } from "../../core/clock.ts";

export interface SearchState {
  /** the question as typed */
  text: string;
  /** places tapped for it, or typed for a missing start or destination */
  picks: Picks;
  prefer: Prefer | null;
  understood: Understood | null;
  query: Query | null;
  trips: Trip[];
  /** cancelled departures between them */
  cancelled: CancelledDeparture[];
  /** a departure that may still stand at your stop */
  here: HereDeparture | null;
  /** minutes on foot, if that is faster than the first connection */
  walk: number | null;
  answers: AskTrips["answers"] | null;
  /** which connection is shown */
  sel: number;
}
const EMPTY: SearchState = { text: "", picks: {}, prefer: null, understood: null, query: null, trips: [], cancelled: [], here: null, walk: null, answers: null, sel: 0 };
export const useSearch = create<SearchState>()(() => EMPTY);
const { setState: set, getState: get } = useSearch;

/** The connection on screen. */
export const currentTrip = (s: SearchState = get()): Trip | undefined => s.trips[s.sel];
const tidy = (trips: Trip[], query: Query | null) => trips.map((x) => tidyTrip(x, query?.to.name));

export const search = {
  setText: (text: string) => set({ text }),
  setPicks: (picks: Picks) => set({ picks }),
  setPrefer: (prefer: Prefer | null) => set({ prefer }),
  setUnderstood: (understood: Understood | null) => set({ understood }),
  /** A new answer: the old list is gone. */
  setAnswer: (a: AskTrips) => set({ understood: a.understood, query: a.query, trips: tidy(a.trips, a.query), cancelled: a.cancelledDepartures, walk: a.walk, answers: a.answers, here: null, sel: 0 }),
  /** The same question with newer or more trips; keeps the shown one selected if it is still there. sel: where it is now, if you know. */
  setTrips(trips: Trip[], part: Partial<Pick<SearchState, "cancelled" | "query" | "answers" | "walk">> = {}, sel?: number) {
    const shown = currentTrip(), query = part.query ?? get().query;
    // the same vehicles can be there twice, from two stops: first the very same trip, then one from the same stop
    const at = [sel ?? -1, shown ? trips.indexOf(shown) : -1, trips.findIndex((x) => sameTrip(x, shown) && firstRide(x).from === firstRide(shown!).from), trips.findIndex((x) => sameTrip(x, shown))].find((i) => i >= 0) ?? 0;
    set({ ...part, trips: tidy(trips, query), sel: at });
  },
  select: (sel: number) => set({ sel }),
  /** Newer times for this trip, wherever it is in the list. */
  replaceTrip: (old: Trip, fresh: Trip) => set((s) => ({ trips: s.trips.map((x) => (x === old ? tidyTrip(fresh, s.query?.to.name) : x)) })),
  setHere: (here: HereDeparture | null) => set({ here }),
  clear: () => set({ ...EMPTY, text: get().text, prefer: get().prefer }),
};

// ---- a reload shows the same results again (this tab only, 10 minutes) ----
const KEEP = 10 * 60_000;
interface Kept { at: number; answer: SearchState["answers"]; now: { lastText: string; picks: Picks; trips: Trip[]; cancelled: CancelledDeparture[]; lastQuery: Query | null; lastUnderstood: Understood | null; walk: number | null; sel: number } }
export function saveResults(): void {
  const s = get();
  if (!s.trips.length && !s.text) return session.remove("results");
  const kept: Kept = { at: now(), answer: s.answers, now: { lastText: s.text, picks: s.picks, trips: s.trips, cancelled: s.cancelled, lastQuery: s.query, lastUnderstood: s.understood, walk: s.walk, sel: s.sel } };
  session.set("results", kept);
}
/** From now on every new list is kept by itself. While a question is running only the question is: a reload never shows old results for it. */
export const keepResults = (): (() => void) => useSearch.subscribe((s, was) => { if (s.trips !== was.trips || s.sel !== was.sel || s.query !== was.query) saveResults(); });
/** True: they are there again. Too old: only the question is back in the box. */
export function restoreResults(): boolean {
  const kept = session.get("results") as Partial<Kept> | null, x = kept?.now;
  if (typeof x?.lastText === "string") set({ text: x.lastText });
  if (!x || !Array.isArray(x.trips) || !x.trips.length || !(now() - (kept.at ?? 0) < KEEP)) return false;
  set({ text: x.lastText ?? "", picks: x.picks ?? {}, trips: x.trips, cancelled: x.cancelled ?? [], query: x.lastQuery ?? null, understood: x.lastUnderstood ?? null, walk: x.walk ?? null, answers: kept.answer ?? null, sel: x.trips[x.sel] ? x.sel : 0, here: null });
  return true;
}
