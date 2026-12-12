// Small helpers used everywhere.

import { t, locale } from "./i18n.js";

const TZ = "Europe/Berlin";

/** Element by id. */
export const $ = (id) => document.getElementById(id);

/** Make text safe to put inside HTML. */
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** "08:15" in German time. */
export const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: TZ }) : "–");

/** "1 h 10 min" / "25 min". */
export const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

/** Whole minutes from a to b. */
export const mins = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000);
export const minutesFromNow = (iso) => mins(new Date().toISOString(), iso);

/** "1:08 min" / "45 s". */
export const fmtSec = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")} min` : `${Math.max(0, Math.round(s))} s`);

/** "direkt" / "1 Umstieg" / "2 Umstiege" (or English). */
export const changesText = (n) => (n === 0 ? t("direct") : t("changes", { n }));

/** "" for today, "morgen"/"tomorrow", or "Mo., 14. Dez." / "Mon 14 Dec". */
export function dayLabel(iso) {
  const ymd = (x) => new Date(x).toLocaleDateString("en-CA", { timeZone: TZ });
  const that = ymd(iso);
  if (that === ymd(Date.now())) return "";
  if (that === ymd(Date.now() + 864e5)) return t("tomorrow");
  return new Date(iso).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
}

/** Straight-line distance in metres between two [lat, lon] points. */
export function metersBetween(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Phone layout (bottom sheet) or computer layout (side panel)? */
export const isPhone = () => matchMedia("(max-width:860px)").matches;

/** A tiny vibration on Android phones. */
export const buzz = (pattern = 8) => { try { navigator.vibrate?.(pattern); } catch { /* not supported */ } };

/** Play a CSS animation again. */
export function restartAnimation(el, className) {
  el.classList.remove(className);
  void el.offsetWidth; // forces the browser to notice the class was removed
  el.classList.add(className);
}

/** localStorage that never throws (private mode, blocked storage …). */
export const storage = {
  get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* ignore */ } },
};
