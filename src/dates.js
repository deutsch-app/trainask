// Everything about time. Germany switches between winter time (UTC+1) and summer time (UTC+2),
// so we never hard-code an offset – we ask the built-in time zone data instead.

const TZ = "Europe/Berlin";
const pad = (n) => String(n).padStart(2, "0");
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WOCHENTAGE = ["sonntag", "montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag"];
/** German words the AI (or a person) might use for a day -> the English ones below. */
const GERMAN_DAYS = { heute: "today", morgen: "tomorrow", "übermorgen": "day after tomorrow", dayaftertomorrow: "day after tomorrow", sonnabend: "saturday" };

/** Current German local time as "YYYY-MM-DDTHH:MM:SS". */
export function berlinNow() {
  return new Date().toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T");
}

/** Minutes Germany is ahead of UTC at a given moment (60 in winter, 120 in summer). */
function berlinOffsetMinutes(date) {
  const local = new Date(date.toLocaleString("sv-SE", { timeZone: TZ }).replace(" ", "T") + "Z");
  return Math.round((local - date) / 60000);
}

/** "2026-12-14" + "08:00" German time -> ISO timestamp (UTC). */
export function berlinMoment(ymd, hhmm) {
  const guess = new Date(`${ymd}T${hhmm}:00Z`);
  return new Date(guess - berlinOffsetMinutes(guess) * 60000).toISOString();
}

function addDays(ymd, n) {
  const d = new Date(ymd + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "28.12." without a year: the AI guesses one, often a past one. They mean the next 28 December. */
function comingDate(monthDay, today) {
  const year = Number(today.slice(0, 4));
  const days = [0, 1, 2, 3, 4].map((n) => `${year + n}-${monthDay}`); // 29 February: not every year has one
  return days.find((x) => x >= today && !Number.isNaN(Date.parse(x)) && new Date(x).toISOString().startsWith(x)) || today;
}

/**
 * Turn what the AI understood ("monday" + "08:00") into an exact moment.
 * The AI never does date maths itself – it got that wrong too often.
 * @param {string|null} day   "today" | "tomorrow" | "dayaftertomorrow" | "monday".."sunday" | "YYYY-MM-DD" | null (German words work too)
 * @param {string|null} clock "HH:MM" (24h) | null
 * @returns {string|null} ISO timestamp, or null for "now"
 */
export function whenFrom(day, clock) {
  if (!day && !clock) return null;
  const m = String(clock || "").match(/(\d{1,2})[:.](\d{2})/);
  const hhmm = m ? `${pad(+m[1])}:${m[2]}` : null;
  const now = berlinNow();
  const today = now.slice(0, 10);
  let d = String(day || "today").toLowerCase().trim();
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
  if (!day && new Date(moment) < Date.now() - 30 * 60000) moment = berlinMoment(addDays(today, 1), hhmm);
  return moment;
}

// "in 20 min", "in half an hour", "in anderthalb Stunden": plain sums, no AI needed
const HOW_MANY = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, thirty: 30,
  eine: 1, einer: 1, ner: 1, zwei: 2, drei: 3, vier: 4, "fünf": 5, sechs: 6, zehn: 10, "fünfzehn": 15, zwanzig: 20, "dreißig": 30,
  anderthalb: 1.5, eineinhalb: 1.5, zweieinhalb: 2.5, dreieinhalb: 3.5 };
const COUNT = `(\\d{1,3}(?:[.,]\\d)?|${Object.keys(HOW_MANY).join("|")})`, MINUTES = "min(?:ute[ns]?|s|\\.)?", HOURS = "(?:h|hrs?|hours?|std\\.?|stunden?)";
const WHILE = new RegExp(`(?<!\\p{L})in\\s+(?:(?:about|around|ca\\.?|circa|etwa|ungefähr|rund)\\s+)?(?:${[
  "(?<half>half\\s+an?\\s+hour|(?:einer\\s+|ner\\s+)?halben\\s+stunde)", "(?<long>an\\s+hour\\s+and\\s+a\\s+half|one\\s+and\\s+a\\s+half\\s+hours)",
  "(?<three>(?:einer\\s+|ner\\s+)?dreiviertelstunde)", "(?<quarter>a\\s+quarter\\s+of\\s+an\\s+hour|(?:einer\\s+|ner\\s+)?viertelstunde)",
  `(?<hours>${COUNT})\\s*${HOURS}(?:\\s*(?:and|und)?\\s*(?<rest>\\d{1,2})\\s*${MINUTES})?`, `(?<minutes>${COUNT})\\s*${MINUTES}`].join("|")})(?!\\p{L})`, "iu");

/** "nach Mainz in 20 Minuten" -> { minutes: 20, text: "nach Mainz" }, or null. At most a day ahead. */
export function inAWhile(text) {
  const m = text.match(WHILE);
  if (!m) return null;
  const g = m.groups, count = (x) => HOW_MANY[x.toLowerCase()] ?? Number(x.replace(",", "."));
  const minutes = g.half ? 30 : g.long ? 90 : g.three ? 45 : g.quarter ? 15 : g.hours ? count(g.hours) * 60 + Number(g.rest || 0) : count(g.minutes);
  return minutes <= 24 * 60 ? { minutes: Math.round(minutes), text: text.replace(m[0], " ") } : null;
}

/** "08:15" in German time. */
export function clockTime(iso) {
  return new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
}

/** "heute" | "morgen" | "Mo., 14. Dez." – or in English: "today" | "tomorrow" | "Mon 14 Dec". */
export function dayName(iso, lang = "de") {
  const de = lang !== "en";
  const ymd = (x) => new Date(x).toLocaleDateString("en-CA", { timeZone: TZ });
  const that = ymd(iso);
  if (that === ymd(Date.now())) return de ? "heute" : "today";
  if (that === ymd(Date.now() + 864e5)) return de ? "morgen" : "tomorrow";
  return new Date(iso).toLocaleDateString(de ? "de-DE" : "en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: TZ });
}

/** Whole minutes from a to b (ISO strings or Dates). */
export const minutesBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 60000);
