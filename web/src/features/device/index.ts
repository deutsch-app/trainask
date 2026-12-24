// Everything the phone can do: location, motion, sound, voice, wake lock, vibration, notifications, sharing, installing.
// Writes to app/stores/me.ts. What needs a tap (sound, motion, permissions) is called directly in the click handler.
// NOT BUILT YET: the device department fills these in and keeps the signatures.

import type { Movement } from "../../core/where.ts";

export interface Device {
  /** Ask for the location and follow it. Returns a function that stops. ask: only with a tap the browser may show its question. */
  watchLocation: (options?: { ask?: boolean }) => () => void;
  /** Motion sensor: walking, running, standing, in a vehicle. Call the first time inside a tap (iPhone asks). */
  startMotion: () => Promise<boolean>;
  stopMotion: () => void;
  movement: () => Movement | null;
  /** Inside the tap on "Start trip": unlocks sound for later. */
  unlockSound: () => void;
  chime: (kind: "track" | "ready" | "off") => void;
  /** Rings until hush(): "wake me". */
  ring: () => void;
  hush: () => void;
  say: (text: string) => void;
  /** Keep the screen on while a trip runs. */
  stayAwake: (on: boolean) => Promise<void>;
  /** The only two notifications. True: it was shown. */
  notify: (kind: "track" | "off", ride: string, text: string) => Promise<boolean>;
  clearNotes: (over?: boolean) => Promise<void>;
  switchNotes: () => Promise<"on" | "off" | "blocked">;
  /** copied: there was no share menu */
  share: (text: string, url?: string) => Promise<"shared" | "copied" | "failed">;
}
export const device: Device = {
  watchLocation: () => () => {}, startMotion: async () => false, stopMotion() {}, movement: () => null, unlockSound() {}, chime() {}, ring() {}, hush() {}, say() {},
  stayAwake: async () => {}, notify: async () => false, clearNotes: async () => {}, switchNotes: async () => "blocked", share: async () => "failed",
};
