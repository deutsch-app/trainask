// Trip in the notification bar (installed app or browser): which train to catch, and by when you must leave
// to make it walking / jogging / running. Started from "Start trip" (the browser needs a tap to ask permission).
// Phones pause web apps in the background, so the text uses clock times ("leave by 13:58") that stay true
// even when it can't be updated.

import { hm, metersBetween } from "./util.js";
import { t } from "./i18n.js";
import { isWalk, stopWord } from "./transport.js";
import { PACES } from "./pace.js";

const TAG = "trainask-trip";
const DETOUR = 1.3;                                  // real paths are ~30% longer than a straight line
let on = false, last = "";

const supported = () => "Notification" in window && "serviceWorker" in navigator;

/** Ask once (needs a tap), then keep the notification up to date. */
export async function startNotify() {
  if (!supported()) return;
  if (Notification.permission === "default") { try { await Notification.requestPermission(); } catch {} }
  on = Notification.permission === "granted";
  last = "";
  // only ever one notification: clear anything older from this app
  const reg = await navigator.serviceWorker.getRegistration();
  (await reg?.getNotifications())?.forEach((n) => n.close());
}

export async function stopNotify() {
  on = false;
  if (!supported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  (await reg?.getNotifications({ tag: TAG }))?.forEach((n) => n.close());
}

const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

/** Small square icon: a clock time, big. */
function timeIcon(text, color) {
  const el = canvas(192, 192), g = el.getContext("2d");
  g.fillStyle = color; g.beginPath(); g.roundRect(0, 0, 192, 192, 44); g.fill();
  g.fillStyle = "#fff"; g.textAlign = "center";
  g.font = `800 ${text.length > 2 ? 66 : 120}px "Barlow Semi Condensed", Barlow, system-ui, sans-serif`;
  g.fillText(text, 96, text.length > 2 ? 119 : 138);
  return el.toDataURL("image/png");
}

/**
 * What the notification says: { title, body, sign, color }, or null when the trip is over. Only clock times, never "in 8 min":
 * a phone may show the same text for the next half hour.
 */
export function noteFor(trip, where, pos, now = Date.now()) {
  const legs = trip.legs;
  const li = where && where.li >= 0 ? where.li : legs.findIndex((l) => !isWalk(l) && new Date(l.dep) > now);
  const ride = legs[li];
  if (!ride || where?.state === "done") return null;
  const state = where?.state || "plan";
  if (state === "onboard" || state === "alight") {
    return { title: t("ms.ntfGetOff", { time: hm(ride.arr), to: ride.to }), body: t("ntf.onLine", { line: ride.line, time: hm(ride.arr) }), sign: hm(ride.arr), color: "#10276f" };
  }
  if (state === "missed") return { title: t(where.offRoute ? "b.leftEarly" : "b.missed", { line: ride.line }), body: t("ntf.missedTap"), sign: "!", color: "#c3122f" };
  const note = { title: t("ms.ntfLeaves", { line: ride.line, time: hm(ride.dep) }), body: `${ride.from}${ride.track ? ` · ${stopWord(ride)} ${ride.track}` : ""}`, sign: hm(ride.dep), color: "#10276f" };
  const m = state === "heading" && pos && ride.fromPos ? metersBetween([pos.lat, pos.lon], ride.fromPos) * DETOUR : Infinity;
  if (m < 5000) { // the calmest pace that still works, and until when you can set off with it
    const latest = (p) => new Date(ride.dep).getTime() - 20_000 - (m / p.max) * 1000;
    const p = PACES.find((x) => x.max < Infinity && latest(x) >= now);
    if (p) { note.body = `${t("ms.ntfGoBy", { pace: p.label, time: hm(Math.floor(latest(p) / 60000) * 60000) })} · ${note.body}`; note.color = p.color; }
  }
  return note;
}

/** Called by ride.js on every update. `where` from tracker.js (may be null without GPS). */
export async function updateNotify(trip, where, pos, now = Date.now()) {
  if (!on || !trip || Notification.permission !== "granted") return;
  const note = noteFor(trip, where, pos, now);
  if (!note) return stopNotify();
  const { title, body, sign, color } = note;
  if (title + body === last) return; // nothing changed
  last = title + body;
  // same tag = the one notification is replaced in place, silently (no sound, no pop-up, no vibration)
  const reg = await navigator.serviceWorker.ready;
  reg.showNotification(title, {
    body, tag: TAG, renotify: false, silent: true,
    icon: timeIcon(sign, color), badge: "/icons/favicon-32.png",
    data: { url: location.pathname + location.search },
  }).catch(() => {});
}

// Phones pause the page soon after it goes to the background: write the latest state right before that.
export function initNotify(refresh) {
  document.addEventListener("visibilitychange", () => { if (document.hidden && on) { last = ""; refresh(); } });
}
