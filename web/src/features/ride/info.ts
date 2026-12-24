// What the engine publishes for the screens, next to app/stores/ride.ts.

import { create } from "zustand";
import type { LiveView, OtherVehicle } from "./view.ts";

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
export const clearInfo = (): void => useRideInfo.setState(NOTHING);

/** The same facts? Objects that weren't replaced count as equal at once. */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>, keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && same(x[k], y[k]));
}
/** Only news make the screen draw again. */
export function publish(view: LiveView): void { if (!same(view, useRideInfo.getState().view)) useRideInfo.setState({ view }); }
