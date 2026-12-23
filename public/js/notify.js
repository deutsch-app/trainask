// Notifications: only two, "Platform changed" and "Get off", and only for people who switched them on (off by default).
// Never while the app is open: there the screen and the chime already say it. The browser is asked for permission on that tap, never before.

import { storage } from "./util.js";

const KEY = "al.note", TAG = "trainask-";
const KINDS = ["track", "off"];
let said = new Set();

const supported = () => "Notification" in globalThis && "serviceWorker" in navigator;
export const notesOn = () => storage.get(KEY) === "1" && supported() && Notification.permission === "granted";

/** The switch. Returns "on", "off" or "blocked" (the browser or phone doesn't allow it). */
export async function switchNotes() {
  if (notesOn()) { storage.set(KEY, "0"); clearNotes(); return "off"; }
  if (!supported()) return "blocked";
  if (Notification.permission === "default") { try { await Notification.requestPermission(); } catch { /* old browser */ } }
  if (Notification.permission !== "granted") return "blocked";
  storage.set(KEY, "1");
  return "on";
}

/** kind: "track" | "off"; anything else is never sent. id: the ride, so the same news comes once. */
export async function note(kind, id, text) {
  const key = `${kind}|${id}|${text}`;
  if (!KINDS.includes(kind) || !notesOn() || !document.hidden || said.has(key)) return false;
  said.add(key);
  const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
  await reg?.showNotification(text, { tag: TAG + kind, icon: "/icons/icon-192.png", badge: "/icons/favicon-32.png", data: { url: location.pathname + location.search } }).catch(() => {});
  return !!reg;
}

/** Take them away: you opened the app, or the trip is over. */
export async function clearNotes(over = false) {
  if (over) said = new Set();
  if (!supported()) return;
  const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
  (await reg?.getNotifications?.())?.forEach((n) => n.close());
}
