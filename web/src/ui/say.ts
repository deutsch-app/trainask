import { create } from "zustand";

/** What a screen reader says at once, whatever it is reading. Drawn (invisibly) by the app shell. */
export const useSaid = create<{ text: string }>()(() => ({ text: "" }));
export const say = (text: string): void => useSaid.setState({ text });
