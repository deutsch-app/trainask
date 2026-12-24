// What you switched on. Every change is saved at once. The language lives in core/i18n (setLang), the "My route" and station choices with their features.

import { create } from "zustand";
import { storage } from "../../core/storage.ts";

export interface Settings {
  dticket: boolean;
  /** longer changes, slower paces, never told to run */
  moreTime: boolean;
  /** your own AI key */
  aiKey: string | null;
  sound: boolean;
  voice: boolean;
  /** wake me before I have to get off */
  wake: boolean;
  /** notifications switched on (the browser's permission is asked for separately: features/device) */
  note: boolean;
}
const KEYS = { dticket: "dticket", moreTime: "moretime", aiKey: "aikey", sound: "al.sound", voice: "al.voice", wake: "al.wake", note: "al.note" } as const;
const read = (): Settings => ({
  dticket: storage.get("dticket"), moreTime: storage.get("moretime"), aiKey: storage.get("aikey"),
  sound: storage.get("al.sound"), voice: storage.get("al.voice"), wake: storage.get("al.wake"), note: storage.get("al.note"),
});

export const useSettings = create<Settings>()(read);

/** Change and save one setting. False: it works now, but this browser forgets it (private window). */
export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]): boolean {
  useSettings.setState({ [key]: value } as Pick<Settings, K>);
  if (key === "aiKey" && !value) { storage.remove("aikey"); return true; }
  return storage.set(KEYS[key], value as never);
}
/** For tests, and after the storage changed in another tab. */
export const rereadSettings = (): void => useSettings.setState(read(), true);
