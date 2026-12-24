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
  /** your trail: up to 30 fixes, 10 s apart, to recognise the train you're in */
  trail: Fix[];
}
const NOWHERE: Me = { pos: null, accuracy: null, location: "off", fixAt: null, speeds: NO_SPEED, trail: [] };
export const useMe = create<Me>()(() => NOWHERE);
const EVERY = 10_000, MOST = 30;

export const me = {
  fix({ lat, lon, t, speed, accuracy }: Fix) {
    useMe.setState((s) => {
      const last = s.trail.at(-1), fix = { lat, lon, t, speed, accuracy };
      return { pos: { lat, lon }, accuracy, location: "on", fixAt: t, speeds: trackSpeed(s.speeds, fix, speed), trail: !last || t - last.t >= EVERY ? [...s.trail, fix].slice(-MOST) : s.trail };
    });
  },
  setLocation: (location: LocationState) => useMe.setState({ location }),
  /** The demo's own person, or none. */
  reset: () => useMe.setState(NOWHERE, true),
};
