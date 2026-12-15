// Trip in the notification bar (installed app or browser): which train to catch, and by when you must leave
// to make it walking / jogging / running. Started from "Guide me" (the browser needs a tap to ask permission).
// Phones pause web apps in the background, so the text uses clock times ("leave by 13:58") that stay true
// even when it can't be updated.

import { hm, metersBetween } from "./util.js";
import { t } from "./i18n.js";
import { isWalk, stopWord } from "./transport.js";
import { paceFor } from "./pace.js";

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

/** Text progress bar, like a ride-hailing card: 🚶━━━━●┈┈┈┈ 🚆 */
function bar(f, from, to) {
  const N = 12, k = Math.round(Math.min(1, Math.max(0, f)) * (N - 1));
  return `${from} ${"━".repeat(k)}●${"┈".repeat(N - 1 - k)} ${to}`;
}

// ---- The Uber-style picture: drawn on a canvas each update (Android puts it in the notification) ----
const canvas = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
const minText = (n) => (n === "!" ? "!" : String(n));

/** Small square icon: the minutes left, big. */
function minutesIcon(c) {
  const el = canvas(192, 192), g = el.getContext("2d");
  g.fillStyle = c.color; g.beginPath(); g.roundRect(0, 0, 192, 192, 44); g.fill();
  g.fillStyle = "#fff"; g.textAlign = "center";
  g.font = "800 96px Inter, system-ui, sans-serif"; g.fillText(minText(c.n), 96, c.n === "!" ? 130 : 112);
  if (c.n !== "!") { g.font = "700 34px Inter, system-ui, sans-serif"; g.fillText("min", 96, 156); }
  return el.toDataURL("image/png");
}

/** Wide card: headline, one line of detail, and a progress track with the moving icon. */
function cardImage(title, c) {
  const W = 720, H = 300, el = canvas(W, H), g = el.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#111827"; g.font = "800 44px Inter, system-ui, sans-serif";
  const [head, ...rest] = title.split(" ");                           // "6 min until …": number in colour
  g.fillStyle = c.color; g.fillText(head, 40, 78);
  const hw = g.measureText(head + " ").width;
  g.fillStyle = "#111827"; g.font = "700 40px Inter, system-ui, sans-serif";
  g.fillText(fit(g, rest.join(" "), W - 80 - hw), 40 + hw, 78);
  g.fillStyle = "#6b7280"; g.font = "500 30px Inter, system-ui, sans-serif";
  g.fillText(fit(g, c.sub, W - 80), 40, 130);
  const x0 = 70, x1 = W - 90, y = 215, f = Math.min(1, Math.max(0, c.f)), x = x0 + (x1 - x0) * f;
  g.lineCap = "round";
  g.strokeStyle = "#d1d5db"; g.lineWidth = 8; g.setLineDash([2, 18]);     // the way still to go: dots
  g.beginPath(); g.moveTo(x, y); g.lineTo(x1, y); g.stroke();
  g.setLineDash([]); g.strokeStyle = c.color; g.lineWidth = 14;          // done: solid colour
  g.beginPath(); g.moveTo(x0, y); g.lineTo(x, y); g.stroke();
  g.fillStyle = "#e5e7eb"; g.beginPath(); g.arc(x0, y, 10, 0, 7); g.fill(); // start
  g.fillStyle = "#fff"; g.strokeStyle = c.color; g.lineWidth = 6;         // you
  g.beginPath(); g.arc(x, y, 34, 0, 7); g.fill(); g.stroke();
  g.font = "38px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(c.a, x, y + 2);
  g.fillText(c.b, x1 + 40, y + 2);                                      // where you're going
  return el.toDataURL("image/png");
}
function fit(g, s, w) {
  if (g.measureText(s).width <= w) return s;
  while (s.length > 1 && g.measureText(s + "…").width > w) s = s.slice(0, -1);
  return s + "…";
}

const startDist = new Map(); // how far you were from each boarding point when the guide began (for the bar)
const RIDE = { BUS: "🚌", COACH: "🚌", TRAM: "🚊", SUBWAY: "🚇", SUBURBAN: "🚈", FERRY: "⛴️" };
const rideIcon = (leg) => RIDE[leg.mode] || "🚆";

/** Called by the coach on every update. `where` from tracker.js (may be null without GPS). */
export async function updateNotify(trip, where, pos, now = Date.now()) {
  if (!on || !trip || Notification.permission !== "granted") return;
  const legs = trip.legs;
  const li = where && where.li >= 0 ? where.li : legs.findIndex((l) => !isWalk(l) && new Date(l.dep) > now);
  const ride = legs[li];
  if (!ride || where?.state === "done") return stopNotify();
  const state = where?.state || "plan";
  const mins = (iso) => Math.max(0, Math.round((new Date(iso) - now) / 60000));
  const where2 = ride.track ? `${stopWord(ride)} ${ride.track}` : ride.from;

  let title, body, card; // card: the picture (Android) – { n, sub, f, a, b, color }
  if (state === "onboard") {
    const n = mins(ride.arr);
    title = n <= 1 ? t("ntf.exitNow", { to: ride.to }) : t("ntf.toStop", { n, to: ride.to });
    const f = (now - new Date(ride.dep)) / Math.max(1, new Date(ride.arr) - new Date(ride.dep));
    body = `${t("ntf.onLine", { line: ride.line, time: hm(ride.arr) })}\n${bar(f, rideIcon(ride), "🏁")}`;
    card = { n, sub: t("ntf.onLine", { line: ride.line, time: hm(ride.arr) }), f, a: rideIcon(ride), b: "🏁", color: "#2563eb" };
  } else if (state === "missed") {
    title = t("ntf.missed", { line: ride.line });
    body = t("ntf.missedTap");
    card = { n: "!", sub: body, f: 0, a: "⛔", b: rideIcon(ride), color: "#d62828" };
  } else {
    const n = mins(ride.dep);
    title = t("ntf.leaves", { n, line: ride.line });
    if (state === "atStop" || !pos || !ride.fromPos) {
      body = `${state === "atStop" ? t("ntf.here") : ride.from} · ${where2}\n${bar(state === "atStop" ? 1 : 0, "🚶", rideIcon(ride))}`;
      card = { n, sub: body.split("\n")[0], f: state === "atStop" ? 1 : 0, a: "🚶", b: rideIcon(ride), color: "#1d7a3a" };
    } else {
      const m = metersBetween([pos.lat, pos.lon], ride.fromPos) * DETOUR;
      const k = `${li}@${ride.dep}`;
      if (!startDist.has(k) || startDist.get(k) < m) startDist.set(k, m);
      const p = paceFor(m, (new Date(ride.dep) - now) / 1000 - 20);
      body = `${p.icon} ${p.label} · ${t("ntf.to", { m: Math.round(m / 10) * 10, where: where2 })}\n${bar(1 - m / startDist.get(k), p.icon, rideIcon(ride))}`;
      card = { n, sub: body.split("\n")[0], f: 1 - m / startDist.get(k), a: p.icon, b: rideIcon(ride), color: p.color };
    }
  }

  if (title + body === last) return; // nothing changed
  last = title + body;
  // same tag = the one notification is replaced in place, silently (no sound, no pop-up, no vibration)
  const reg = await navigator.serviceWorker.ready;
  reg.showNotification(title, {
    body, tag: TAG, renotify: false, silent: true,
    icon: card ? minutesIcon(card) : "/icons/icon-192.png", badge: "/icons/favicon-32.png",
    image: card ? cardImage(title, card) : undefined, // Android shows it as a big picture; iPhone ignores it
    data: { url: location.pathname + location.search },
  }).catch(() => {});
}

// Phones pause the page soon after it goes to the background: write the latest state right before that.
export function initNotify(refresh) {
  document.addEventListener("visibilitychange", () => { if (document.hidden && on) { last = ""; refresh(); } });
}
