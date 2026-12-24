// You: where you are and how fast. Written by features/device (GPS, motion), read by everybody.

import { create } from "zustand";
import type { Fix, Here } from "../../../../shared/contracts.ts";
import { NO_SPEED, trackSpeed, type Speeds } from "../../core/pace.ts";

export type LocationState = "off" | "searching" | "on" | "denied" | "failed";
export interface Me {
  pos: Here | null;
  /** metres */
  accuracy: number | null;
  location: LocationState;
  /** time of the last fix, ms */
  fixAt: number | null;
  speeds: Speeds;
  /** your trail: up to 30 fixes, 10 s apart, and the newest one, to recognise the train you're in */
  trail: Fix[];
}
const NOWHERE: Me = { pos: null, accuracy: null, location: "off", fixAt: null, speeds: NO_SPEED, trail: [] };
export const useMe = create<Me>()(() => NOWHERE);
const EVERY = 10_000, MOST = 30;                 // the trail: a point every 10 s for 5 minutes, enough to tell a bus from a car
/** The newest point always counts; it stays once it is 10 s after the one before. */
export function longerTrail(trail: Fix[], fix: Fix): Fix[] {
  const last = trail.at(-1), before = trail.at(-2), stays = !last || !before || last.t - before.t >= EVERY;
  return [...(stays ? trail : trail.slice(0, -1)), fix].slice(-MOST);
}

export const me = {
  fix({ lat, lon, t, speed, accuracy }: Fix) {
    useMe.setState((s) => {
      const fix = { lat, lon, t, speed, accuracy };
      return { pos: { lat, lon }, accuracy, location: "on", fixAt: t, speeds: trackSpeed(s.speeds, fix, speed), trail: longerTrail(s.trail, fix) };
    });
  },
  setLocation: (location: LocationState) => useMe.setState({ location }),
  /** The demo's own person, or none. */
  reset: () => useMe.setState(NOWHERE, true),
};
