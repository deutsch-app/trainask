// Notifications: only two, "Platform changed" and "Get off", and only for people who switched them on (off by default).
// Never while the app is open: there the screen and the chime already say it. The browser is asked for permission on that tap, never before.

import { setSetting, useSettings } from "../../app/stores/settings.ts";

export type NoteKind = "track" | "off";
/** blocked: the browser or phone doesn't allow it */
export type NoteState = "on" | "off" | "blocked";
const KINDS: readonly string[] = ["track", "off"] satisfies NoteKind[];
const said = new Set<string>();

const supported = (): boolean => "Notification" in globalThis && "serviceWorker" in navigator;
const worker = () => navigator.serviceWorker.getRegistration().catch(() => undefined);
export const notesOn = (): boolean => useSettings.getState().note && supported() && Notification.permission === "granted";

export async function switchNotes(): Promise<NoteState> {
  if (notesOn()) { setSetting("note", false); void clearNotes(); return "off"; }
  if (!supported()) return "blocked";
  if (Notification.permission === "default") { try { await Notification.requestPermission(); } catch { /* old browser */ } }
  if (Notification.permission !== "granted") return "blocked";
  setSetting("note", true);
  return "on";
}

/** You opened the app: it says it itself now. */
const opened = () => { if (!document.hidden) void clearNotes(); };

export async function notify(kind: NoteKind, ride: string, text: string): Promise<boolean> {
  const key = `${kind}|${ride}|${text}`;
  if (!KINDS.includes(kind) || !notesOn() || !document.hidden || said.has(key)) return false;
  said.add(key);
  try {
    const reg = await worker();
    if (!reg) throw new Error("no service worker");
    await reg.showNotification(text, { tag: `trainask-${kind}`, icon: "/icons/icon-192.png", badge: "/icons/favicon-32.png", data: { url: location.pathname + location.search } });
    document.addEventListener("visibilitychange", opened);
    opened();                                    // you came back in this very moment
    return true;
  } catch { said.delete(key); return false; }    // not shown: it may be tried again
}

export async function clearNotes(over = false): Promise<void> {
  if (over) said.clear();
  document.removeEventListener("visibilitychange", opened);
  if (!supported()) return;
  const reg = await worker();
  try { (await reg?.getNotifications())?.forEach((n) => n.close()); } catch { /* old browser */ }
}
