// Times and durations in words. Clock times are always German time, whatever the phone's zone.

import type { Iso } from "../../../shared/contracts.ts";
import { now } from "./clock.ts";
import { locale, t } from "./i18n/index.ts";

export const TZ = "Europe/Berlin";
type When = Iso | number | Date;

/** "08:15" in German time. */
export const hm = (at: When | null | undefined): string =>
  (at ? new Date(at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: TZ }) : "–");

/** "1 h 10 min" / "25 min". */
export const dur = (m: number): string => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

/** Whole minutes from a to b. */
export const mins = (a: When, b: When): number => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000);
export const minutesFromNow = (at: When): number => mins(now(), at);

/** `m` minutes later (or earlier). */
export const shift = (at: Iso, m: number): Iso => new Date(Date.parse(at) + m * 60000).toISOString();

/** "1:08 min" / "45 s". */
export const fmtSec = (secs: number): string => {
  const s = Math.max(0, Math.round(secs));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min` : `${s} s`;
};

/** The hour of day in Germany, 0 to 23. */
export const berlinHour = (at: When): number => +new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: TZ }).format(new Date(at));

/** "" for today, "morgen"/"tomorrow", or "Mo., 14. Dez." / "Mon 14 Dec". */
export function dayLabel(at: When): string {
  const ymd = (x: When) => new Date(x).toLocaleDateString("en-CA", { timeZone: TZ });
  const that = ymd(at);
  if (that === ymd(now())) return "";
  if (that === ymd(now() + 864e5)) return t("tomorrow");
  return new Date(at).toLocaleDateString(locale(), { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
}

/** From this many minutes on, late is shown in red. Red for every single minute would make the real trouble invisible. */
export const LATE = 3;
/** "ok" (on time) | "few" (a minute or two, nothing to worry about) | "late" */
export const lateLook = (minutes: number): "ok" | "few" | "late" => (minutes >= LATE ? "late" : minutes > 0 ? "few" : "ok");
