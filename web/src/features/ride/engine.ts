// NOT BUILT YET: the ride department fills this in (tracker, alerts, chase, live checks, other ways) and keeps the signatures.

import { create } from "zustand";
import type { Iso, Query, Trip } from "../../../../shared/contracts.ts";
import type { ChanceNow } from "../../core/chance.ts";

/** What you can tell the engine by tapping on the live screen (the old page's data-do). */
export type RideCommand =
  | "aboard" | "missed" | "gone" | "off"       // I'm in it / it left without me / it never came / I got off
  | "alt" | "take" | "ahead"                    // look for another way / take the first one found / take the way with a chance
  | "caught" | "notthere" | "there" | "notmine" // the chance: got it / it isn't there; I'm at the right place; this isn't my vehicle
  | "run-no" | "run-try"                        // I can't run / I'll try anyway
  | "awake";                                    // stop ringing

/** "Catch it": the runner on the board. */
export interface RunView {
  key: string; i: number; calm: boolean;
  verdict: "" | "ok" | "slow" | "go" | "away";
  /** the position is too rough for a speed */
  vague: boolean;
  meters: number; secs: number; gap: number; kmh: number | null; you: number | null; done: number; due: number;
  /** where to */
  place: string; sign: string; norun: boolean; unsure: boolean;
}
/** What the engine knows besides app/stores/ride.ts. */
export interface RideInfo {
  chase: RunView | null;
  /** the last look at the live data; at: ms, null = none yet. live: with real times, not only the timetable */
  checked: { at: number | null; live: boolean; failed: boolean; noData: boolean };
  /** in the evening: the next connection only leaves at `time`, `gap` minutes after yours */
  later: { time: Iso; gap: number } | null;
  /** a safe way with a chance to catch the ride you missed */
  way: Trip | null;
  chance: ChanceNow | null;
}
const NOTHING: RideInfo = { chase: null, checked: { at: null, live: true, failed: false, noData: false }, later: null, way: null, chance: null };
export const useRideInfo = create<RideInfo>()(() => NOTHING);

export interface RideEngine {
  /** "Start trip": the trip on screen. aboard: you're in its first ride already. Call it inside the tap (sound, motion). */
  start: (options?: { aboard?: boolean }) => void;
  /** After a reload: goes on with the saved trip. False: there is none, or it's over. */
  resume: () => boolean;
  /** undo: offer "go on" in a message for a few seconds. */
  end: (options?: { undo?: boolean }) => void;
  /** Another connection instead of the running one ("another train", a way round). */
  change: (trips: Trip[], sel: number, query: Query) => void;
  send: (command: RideCommand) => void;
  /** Look at the live data now. shown: of the trip on screen instead of the running one. */
  check: (options?: { shown?: boolean }) => Promise<void>;
}
export const rideEngine: RideEngine = { start() {}, resume: () => false, end() {}, change() {}, send() {}, check: async () => {} };
