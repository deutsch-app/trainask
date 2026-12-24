import { create } from "zustand";

/** help: cards to show people | claim: money back | other: "I'm in another one" | which: "which one am I in?" */
export type AidDialog = "help" | "claim" | "other" | "which";
export const useAid = create<{ open: AidDialog | null }>()(() => ({ open: null }));
export const openAid = (open: AidDialog): void => useAid.setState({ open });
export const closeAid = (): void => useAid.setState({ open: null });

/** Once in the app shell: shows the one that was opened. */
export const AidDialogs = () => { useAid(); return null; };
