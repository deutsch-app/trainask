// Trip in the notification bar (installed app or browser): which train to catch, and by when you must leave
// to make it walking / jogging / running. Started from "Guide me" (the browser needs a tap to ask permission).
// Phones pause web apps in the background, so the text uses clock times ("leave by 13:58") that stay true
// even when it can't be updated.

import { hm, metersBetween } from "./util.js";
import { t } from "./i18n.js";
import { isWalk, stopWord, tripKey } from "./transport.js";

const TAG = "trainask-trip";
const DETOUR = 1.3;                                  // real paths are ~30% longer than a straight line
const SPEEDS = [["walk", 1.3], ["jog", 2.8], ["run", 4.2]]; // m/s
let on = false, last = "", lastShown = 0, warnedExit = "";

const supported = () => "Notification" in window && "serviceWorker" in navigator;

/** Ask once (needs a tap), then keep the notification up to date. */
export async function startNotify() {
  if (!supported()) return;
  if (Notification.permission === "default") { try { await Notification.requestPermission(); } catch {} }
  on = Notification.permission === "granted";
  last = "";
}

export async function stopNotify() {
  on = false;
  if (!supported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  (await reg?.getNotifications({ tag: TAG }))?.forEach((n) => n.close());
}

function leaveBy(meters, dep) {
  const need = (s) => new Date(new Date(dep) - 20000 - (meters * DETOUR / s) * 1000);
  const now = Date.now();
  const parts = SPEEDS.map(([k, s]) => [k, need(s)]).filter(([, d]) => d > now - 30000);
  return parts.length ? parts.map(([k, d]) => `${t(`ntf.${k}`)} ${hm(d.toISOString())}`).join(" · ") : t("ntf.tooLate");
}

/** Called by the coach on every update. `where` from tracker.js (may be null without GPS). */
export async function updateNotify(trip, where, pos, now = Date.now()) {
  if (!on || !trip || Notification.permission !== "granted") return;
  const legs = trip.legs;
  let li = where && where.li >= 0 ? where.li : legs.findIndex((l) => !isWalk(l) && new Date(l.dep) > now);
  const ride = legs[li];
  if (!ride || where?.state === "done") return stopNotify();
  const state = where?.state || "plan";
  const track = ride.track ? ` · ${stopWord(ride)} ${ride.track}` : "";
  const mins = (iso) => Math.max(0, Math.round((new Date(iso) - now) / 60000));

  let title, body, loud = false;
  if (state === "onboard") {
    title = t("ntf.onboard", { line: ride.line, to: ride.to, time: hm(ride.arr) });
    body = t("ntf.exitIn", { n: mins(ride.arr) });
    const exitKey = `${tripKey(trip)}#${li}`;
    if (mins(ride.arr) <= 2 && warnedExit !== exitKey) { warnedExit = exitKey; loud = true; title = t("ntf.exitNow", { to: ride.to }); }
  } else if (state === "missed") {
    title = t("ntf.missed", { line: ride.line });
    body = t("ntf.missedTap");
    loud = true;
  } else {
    title = t("ntf.catch", { line: ride.line, time: hm(ride.dep), from: ride.from }) + track;
    if (state === "atStop") body = t("ntf.atStop", { n: mins(ride.dep) });
    else if (pos && ride.fromPos) {
      const m = metersBetween([pos.lat, pos.lon], ride.fromPos);
      body = `${t("ntf.in", { n: mins(ride.dep), m: Math.round(m * DETOUR) })}\n${t("ntf.leaveBy")} ${leaveBy(m, ride.dep)}`;
    } else body = t("ntf.inOnly", { n: mins(ride.dep) });
  }

  const key = title + body;
  if (key === last && now - lastShown < 60000 && !loud) return; // nothing new
  last = key; lastShown = now;
  const reg = await navigator.serviceWorker.ready;
  reg.showNotification(title, {
    body, tag: TAG, renotify: loud, silent: !loud, requireInteraction: false,
    icon: "/icons/icon-192.png", badge: "/icons/favicon-32.png", vibrate: loud ? [200, 100, 200] : undefined,
    data: { url: location.pathname + location.search },
  }).catch(() => {});
}

// Phones pause the page soon after it goes to the background: write the latest state right before that.
export function initNotify(refresh) {
  document.addEventListener("visibilitychange", () => { if (document.hidden && on) { last = ""; refresh(); } });
}
