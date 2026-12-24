// What others ask the map to look at, and what the engine knows about you. The map itself reads it in connect.ts.

import { create } from "zustand";
import type { Pos } from "../../../../shared/contracts.ts";
import { isPhone } from "../../ui/useMedia.ts";

/** "tap": you tapped this step, it stays for a while. "path", "board": the running trip moved on to this leg, or waits at its stop. */
export type Look = "tap" | "path" | "board";
export interface MapFocus { leg: number | null; how: Look; n: number }
/** leg null: the whole route. n counts up, so the same leg can be asked for twice. */
export const useMapFocus = create<MapFocus>()(() => ({ leg: null, how: "tap", n: 0 }));

/** Nothing is tapped any more; the map stays as it is. */
export const forgetTap = (): void => useMapFocus.setState({ leg: null });
export const showWholeRoute = (): void => useMapFocus.setState((s) => ({ leg: null, how: "tap", n: s.n + 1 }));

/** Show leg `li` of the trip on screen. On phones call setBigMap(true) (app/stores/view.ts) as well; on computers a second tap leads back to the whole route. The engine says "path" or "board". */
export function showLeg(li: number, how: Look = "tap"): void {
  const { leg, how: before } = useMapFocus.getState();
  if (how === "tap" && before === "tap" && leg === li && !isPhone()) return showWholeRoute();
  useMapFocus.setState((s) => ({ leg: li, how, n: s.n + 1 }));
}

export type Travel = "walk" | "run" | "train" | "tram" | "bus" | "ferry";
export interface MapYou { icon: Travel | null; guess: Pos | null }
export const useMapYou = create<MapYou>()(() => ({ icon: null, guess: null }));

/** How you travel, as the symbol on your position. null: the blue dot. */
export function setMeIcon(icon: Travel | null): void { if (icon !== useMapYou.getState().icon) useMapYou.setState({ icon }); }
/** In a tunnel: where you should be by the timetable, drawn paler. null: the measured position again. */
export function showGuess(guess: Pos | null): void { if (guess !== useMapYou.getState().guess) useMapYou.setState({ guess }); }
