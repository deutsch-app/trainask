import { create } from "zustand";

/** What the map should look at. null: the whole route. n counts up, so the same leg can be tapped twice. */
export const useMapFocus = create<{ leg: number | null; n: number }>()(() => ({ leg: null, n: 0 }));

/** Show leg `li` of the trip on screen. On phones call setBigMap(true) (app/stores/view.ts) as well. */
export const showLeg = (li: number): void => useMapFocus.setState((s) => ({ leg: li, n: s.n + 1 }));
export const showWholeRoute = (): void => useMapFocus.setState((s) => ({ leg: null, n: s.n + 1 }));
