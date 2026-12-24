// Checks what the page sends. Anything unexpected becomes null or an error in plain words, never a program error.

import type { Api, Here, Lang, Prefer, Route } from "../shared/contracts.ts";
import { msg, UserError } from "./messages.ts";

type Keys<T> = T extends unknown ? keyof T : never;
/** A request as it comes in: the names are known, nothing else is sure. */
export type Sent<R extends Route> = { [K in Keys<Api[R]["body"]>]?: unknown } & { lang?: unknown; moreTime?: unknown };

const field = (v: unknown, name: string): unknown => (typeof v === "object" && v !== null ? (v as Record<string, unknown>)[name] : undefined);

/** A non-empty text of sensible length, or null. */
export const text = (v: unknown, max = 200): string | null => (typeof v === "string" && v.trim() && v.length <= max ? v : null);
const number = (v: unknown, limit: number) => (typeof v === "number" && Math.abs(v) <= limit ? v : null); // NaN fails the comparison
/** A real position, or null. */
export function position(v: unknown): Here | null {
  const lat = number(field(v, "lat"), 90), lon = number(field(v, "lon"), 180);
  return lat == null || lon == null ? null : { lat, lon };
}
/** A date that can be read, as ISO text, or null. */
export function time(v: unknown): string | null {
  const d = typeof v === "string" || typeof v === "number" ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
}
/** A visitor's own Groq key, or null. */
export const userKey = (v: unknown): string | null => (typeof v === "string" && /^gsk_[A-Za-z0-9]{20,200}$/.test(v) ? v : null);
const PREFER: readonly unknown[] = ["fastest", "fewest_changes", "no_highspeed"];
export const prefer = (v: unknown): Prefer | null => (PREFER.includes(v) ? (v as Prefer) : null);
export interface CheckedPlace { name: string; kind: string; place: string }
/** place: "lat,lon" or a stop id. */
export function place(v: unknown): CheckedPlace | null {
  const p = text(field(v, "place"));
  return p ? { name: text(field(v, "name"), 300) || "", kind: text(field(v, "kind"), 20) || "place", place: p } : null;
}
/** The fields of each entry of a list, at most `max`. */
export const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v : []).slice(0, max);
export const fields = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
export const bad = (lang: Lang) => new UserError(msg(lang, "badRequest"));
