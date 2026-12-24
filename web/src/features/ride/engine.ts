// NOT BUILT YET: signatures are final, the engine follows.

import { create } from "zustand";
import type { Query, Trip } from "../../../../shared/contracts.ts";
import type { LiveView, OtherVehicle } from "./view.ts";

/** What you can tell the engine by tapping. Every answer also means "I'm awake". */
export type RideCommand =
  | "aboard" | "missed" | "gone" | "off"       // I'm in it / it left without me / it never came / I got off
  | "alt" | "take" | "ahead" | "backup"         // look for another way / take the first one found / the way with a chance / the next connection
  | "notthere" | "there"                        // the vehicle I hoped for isn't there / I'm at the new platform
  | "run-no" | "run-try"                        // I can't run / I'll try anyway
  | "awake";                                    // stop ringing (also before opening "which one am I in?")

export interface RideInfo {
  /** null: no trip is running */
  view: LiveView | null;
  /** it noticed by itself that you sit in something else: ask "Is this the one you're on?" */
  other: OtherVehicle | null;
  /** the phone is in your pocket: then trouble gets a sound of its own */
  pocket: boolean;
}
const NOTHING: RideInfo = { view: null, other: null, pocket: false };
export const useRideInfo = create<RideInfo>()(() => NOTHING);

export interface RideEngine {
  /** "Start trip": the trip on screen. aboard: you're in its first ride already. Call it inside the tap (sound, motion). */
  start: (options?: { aboard?: boolean }) => void;
  /** After a reload: goes on with the saved trip. False: there is none, or it's over. */
  resume: () => boolean;
  /** undo: offer "go on" in a message for a few seconds. */
  end: (options?: { undo?: boolean }) => void;
  /** Another connection instead of the running one ("another train", a way round). Keeps the promise; send("aboard") right after it counts. */
  change: (trips: Trip[], sel: number, query: Query) => void;
  send: (command: RideCommand) => void;
  /** Look at the live data now. shown: of the trip on screen instead of the running one. */
  check: (options?: { shown?: boolean }) => Promise<void>;
  /** The phone goes into the pocket or comes out. Call it inside the tap. */
  setPocket: (on: boolean) => void;
}
export const rideEngine: RideEngine = { start() {}, resume: () => false, end() {}, change() {}, send() {}, check: async () => {}, setPocket() {} };

/** The switches "sound", "voice", "wake me". Their state: useSettings. */
export interface Alarm {
  /** Switches one over, with what belongs to it. True: it is on now. */
  toggle: (what: "sound" | "voice" | "wake") => boolean;
  /** What "get off" sounds like. */
  test: () => void;
}
export const alarm: Alarm = { toggle: () => false, test() {} };
