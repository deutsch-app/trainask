// Two panels that several screens open: your address for "home" / "work", and your own AI key. Drawn by Panels.tsx.

import { create } from "zustand";

export type PlaceName = "home" | "work";
export type Panel = { is: "place"; place: PlaceName; then: (() => void) | null } | { is: "key"; then: (() => void) | null };
export const usePanel = create<{ panel: Panel | null }>()(() => ({ panel: null }));

/** then: the question that needs this address. It goes on once one is saved, not after an empty box. */
export const openPlace = (place: PlaceName, then: (() => void) | null = null): void => usePanel.setState({ panel: { is: "place", place, then } });
/** then: runs once a key is saved. */
export const openKey = (then: (() => void) | null = null): void => usePanel.setState({ panel: { is: "key", then } });
export const closePanel = (): void => usePanel.setState({ panel: null });
