// Checks what the page sends. Anything unexpected becomes null or an error in plain words – never a program error.

import { UserError, msg } from "./i18n.js";

/** A non-empty text of sensible length, or null. */
export const text = (v, max = 200) => (typeof v === "string" && v.trim() && v.length <= max ? v : null);
const number = (v, limit) => (typeof v === "number" && Math.abs(v) <= limit ? v : null); // NaN fails the comparison
/** A real position { lat, lon }, or null. */
export function position(v) {
  const lat = number(v?.lat, 90), lon = number(v?.lon, 180);
  return lat == null || lon == null ? null : { lat, lon };
}
/** A date that can be read, as ISO text, or null. */
export function time(v) {
  const d = typeof v === "string" || typeof v === "number" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}
/** A visitor's own Groq key, or null. */
export const userKey = (v) => (typeof v === "string" && /^gsk_[A-Za-z0-9]{20,200}$/.test(v) ? v : null);
export const prefer = (v) => (["fastest", "fewest_changes", "no_highspeed"].includes(v) ? v : null);
/** { name, place } where place is "lat,lon" or a stop id. */
export function place(v) {
  const p = text(v?.place);
  return p ? { name: text(v.name, 300) || "", kind: text(v.kind, 20) || "place", place: p } : null;
}
export const list = (v, max) => (Array.isArray(v) ? v : []).slice(0, max);
export const bad = (lang) => new UserError(msg(lang, "badRequest"));
