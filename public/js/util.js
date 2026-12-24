// Small helpers used everywhere.

import { t, locale } from "./i18n.js";
import { now } from "./clock.js";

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
export const minutesFromNow = (iso) => mins(now(), iso);

/** "1:08 min" / "45 s". */
export const fmtSec = (secs) => { const s = Math.max(0, Math.round(secs)); return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min` : `${s} s`; };

/** "direkt" / "1 Umstieg" / "2 Umstiege" (or English). */
export const changesText = (n) => (n === 0 ? t("direct") : t("changes", { n }));

/** "" for today, "morgen"/"tomorrow", or "Mo., 14. Dez." / "Mon 14 Dec". */
export function dayLabel(iso) {
  const ymd = (x) => new Date(x).toLocaleDateString("en-CA", { timeZone: TZ });
  const that = ymd(iso);
  if (that === ymd(now())) return "";
  if (that === ymd(now() + 864e5)) return t("tomorrow");
  return new Date(iso).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
}

/** Straight-line distance in metres between two [lat, lon] points. */
export function metersBetween(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Phone layout (one column) or computer layout (side panel)? */
export const isPhone = () => matchMedia("(max-width:860px)").matches;

/** A tiny vibration on Android phones. */
export const buzz = (pattern = 8) => {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return; // browsers only allow it after a tap
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
};

/** localStorage that never throws (private mode, blocked storage …). */
export const storage = {
  get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* ignore */ } },
  remove: (key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } },
};

/** Names as station signs write them: "Frankfurt (Main) Hauptbahnhof" -> "Frankfurt (Main) Hbf". */
export const short = (name) => String(name || "").replace(/,? ?Hauptbahnhof/g, " Hbf").trim();

/** Where a train goes, for display. Some data only says "Hauptbahnhof", without the city: then its last stop, your own stop or the line name. */
export const bare = (name) => !String(name || "").trim() || /^(Hauptbahnhof|Hbf\.?|Bahnhof)$/i.test(String(name).trim());
export const towards = (ride) => [ride.headsign, ride.last, ride.to].find((name) => !bare(name)) || ride.line || "";

/** Its trains should have been looked up, but weren't. For a trip days ahead nobody knows anything yet: no need to say so. */
export const notChecked = (trip) => trip.checked === false && new Date(trip.start) - now() < 12 * 3600e3;

/** From this many minutes on, late is shown in red. Red for every single minute would make the real trouble invisible. */
export const LATE = 3;
/** "ok" (on time) | "few" (a minute or two, nothing to worry about) | "late" */
export const lateLook = (minutes) => (minutes >= LATE ? "late" : minutes > 0 ? "few" : "ok");
