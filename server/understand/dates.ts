// Everything about time. Germany switches between winter time (UTC+1) and summer time (UTC+2),
// so we never hard-code an offset: we ask the built-in time zone data instead.

import type { Lang } from "../../shared/contracts.ts";

const TZ = "Europe/Berlin";
export const pad = (n: string | number) => String(n).padStart(2, "0");
export const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
export const WOCHENTAGE = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
/** German words the AI (or a person) might use for a day -> the English ones below. */
const GERMAN_DAYS: Record<string, string> = { heute: "today", morgen: "tomorrow", "übermorgen": "day after tomorrow", dayaftertomorrow: "day after tomorrow", sonnabend: "saturday" };

/** Current German local time as "YYYY-MM-DDTHH:MM:SS". */
export function berlinNow(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T");
}

/** Minutes Germany is ahead of UTC at a given moment (60 in winter, 120 in summer). */
function berlinOffsetMinutes(date: Date): number {
  const local = new Date(date.toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T") + "Z");
  return Math.round((local.getTime() - date.getTime()) / 60000);
}

/**
 * "2026-12-14" + "08:00" German time -> ISO timestamp (UTC).
 * The offset has to be the one of that moment, not of an hour or two later: on the two days the clocks change that matters.
 * 02:30 in spring doesn't exist and becomes 03:30; in autumn it comes twice and the second one is taken.
 */
export function berlinMoment(ymd: string, hhmm: string): string {
  const said = Date.parse(`${ymd}T${hhmm}:00Z`), minus = (at: number) => said - berlinOffsetMinutes(new Date(at)) * 60000;
  return new Date(minus(minus(said))).toISOString();
}

function addDays(ymd: string, n: number): string {
  const d = new Date(ymd + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "28.12." without a year: the AI guesses one, often a past one. They mean the next 28 December. */
function comingDate(monthDay: string, today: string): string {
  const year = Number(today.slice(0, 4));
  const days = [0, 1, 2, 3, 4].map((n) => `${year + n}-${monthDay}`); // 29 February: not every year has one
  return days.find((x) => x >= today && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().startsWith(x)) || today;
}

/**
 * Turn what the AI understood ("monday" + "08:00") into an exact moment.
 * The AI never does date maths itself: it got that wrong too often.
 * @param day   "today" | "tomorrow" | "dayaftertomorrow" | "monday".."sunday" | "YYYY-MM-DD" | null (German words work too)
 * @param clock "HH:MM" (24h) | null
 * @returns ISO timestamp, or null for "now"
 */
export function whenFrom(day: string | null, clock: string | null): string | null {
  if (!day && !clock) return null;
  const m = String(clock || "").match(/(\d{1,2})[:.](\d{2})/);
  const hhmm = m ? `${pad(+m[1])}:${m[2]}` : null;
  const now = berlinNow();
  const today = now.slice(0, 10);
  let d = (day || "today").toLowerCase().trim();
  d = GERMAN_DAYS[d] || d;

  let ymd = today;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) ymd = d < today ? comingDate(d.slice(5), today) : d;
  else if (d === "tomorrow") ymd = addDays(today, 1);
  else if (d === "day after tomorrow") ymd = addDays(today, 2);
  else if (d !== "today") {
    let want = WEEKDAYS.findIndex((w) => d.startsWith(w.slice(0, 3)));
    if (want < 0) want = WOCHENTAGE.findIndex((w) => d.startsWith(w.slice(0, 3)));
    if (want >= 0) {
      const todayIndex = new Date(today + "T12:00:00Z").getUTCDay();
      let add = (want - todayIndex + 7) % 7;
      if (add === 0 && hhmm && hhmm <= now.slice(11, 16)) add = 7; // "monday 8:00" said on Monday at 9:00 -> next week
      ymd = addDays(today, add);
    }
  }

  if (!hhmm) return ymd === today ? null : berlinMoment(ymd, "08:00"); // a day without a time: plan from the morning
  let moment = berlinMoment(ymd, hhmm);
  // "at 7:00" when it's already 20:00 -> they mean tomorrow
  if (!day && Date.parse(moment) < Date.now() - 30 * 60000) moment = berlinMoment(addDays(today, 1), hhmm);
  return moment;
}

/** "08:15" in German time. */
export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

/** "heute" | "morgen" | "Mo., 14. Dez.", or in English: "today" | "tomorrow" | "Mon 14 Dec". */
export function dayName(iso: string, lang: Lang = "de"): string {
  const de = lang !== "en", today = berlinNow().slice(0, 10);
  const that = new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
  if (that === today) return de ? "heute" : "today";
  if (that === addDays(today, 1)) return de ? "morgen" : "tomorrow";
  return new Date(iso).toLocaleDateString(de ? "de-DE" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
}

/** Whole minutes from a to b. */
export const minutesBetween = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / 60000);
