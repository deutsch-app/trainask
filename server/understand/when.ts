// Days and times in the usual words: "in 20 min", "tomorrow at 8 am", "am Freitag bis 18 Uhr". No AI needed.

import { berlinNow, pad, WEEKDAYS, whenFrom, WOCHENTAGE } from "./dates.ts";

type Groups = Record<string, string | undefined>;

// "in 20 min", "in half an hour", "in anderthalb Stunden": plain sums, no AI needed
const HOW_MANY: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10, fifteen: 15, twenty: 20, thirty: 30,
  eine: 1, einer: 1, ner: 1, zwei: 2, drei: 3, vier: 4, "fünf": 5, sechs: 6, zehn: 10, "fünfzehn": 15, zwanzig: 20, "dreißig": 30,
  anderthalb: 1.5, eineinhalb: 1.5, zweieinhalb: 2.5, dreieinhalb: 3.5 };
const COUNT = `(\\d{1,3}(?:[.,]\\d)?|${Object.keys(HOW_MANY).join("|")})`, MINUTES = "min(?:ute[ns]?|s|\\.)?", HOURS = "(?:h|hrs?|hours?|std\\.?|stunden?)";
const WHILE = new RegExp(`(?<!\\p{L})in\\s+(?:(?:about|around|ca\\.?|circa|etwa|ungefähr|rund)\\s+)?(?:${[
  "(?<half>half\\s+an?\\s+hour|(?:einer\\s+|ner\\s+)?halben\\s+stunde)", "(?<long>an\\s+hour\\s+and\\s+a\\s+half|one\\s+and\\s+a\\s+half\\s+hours)",
  "(?<three>(?:einer\\s+|ner\\s+)?dreiviertelstunde)", "(?<quarter>a\\s+quarter\\s+of\\s+an\\s+hour|(?:einer\\s+|ner\\s+)?viertelstunde)",
  `(?<hours>${COUNT})\\s*${HOURS}(?:\\s*(?:and|und)?\\s*(?<rest>\\d{1,2})\\s*${MINUTES})?`, `(?<minutes>${COUNT})\\s*${MINUTES}`].join("|")})(?!\\p{L})`, "iu");

/** "nach Mainz in 20 Minuten" -> { minutes: 20, text: "nach Mainz" }, or null. At most a day ahead. */
export function inAWhile(text: string): { minutes: number; text: string } | null {
  const m = text.match(WHILE);
  if (!m?.groups) return null;
  const g: Record<string, string | undefined> = m.groups, count = (x: string) => HOW_MANY[x.toLowerCase()] ?? Number(x.replace(",", "."));
  const minutes = g.half ? 30 : g.long ? 90 : g.three ? 45 : g.quarter ? 15 : g.hours ? count(g.hours) * 60 + Number(g.rest || 0) : count(g.minutes!);
  return minutes <= 24 * 60 ? { minutes: Math.round(minutes), text: text.replace(m[0], " ") } : null;
}

// ---- "tomorrow at 8 am", "am Freitag bis 18 Uhr": said clearly enough to need no AI ----
const word = (x: string) => `(?<![\\p{L}\\d])(?:${x})(?![\\p{L}\\d])`;
const MONTHS = ["jan(?:uary|uar)?", "feb(?:ruary|ruar)?", "m(?:ar(?:ch)?|ärz|aerz)", "apr(?:il)?", "ma[iy]", "june?i?|juni", "july?i?|juli", "aug(?:ust)?", "sept?(?:ember)?", "o[ck]t(?:ober)?", "nov(?:ember)?", "de[cz](?:ember)?"];
const MONTH = MONTHS.map((x, i) => `(?<m${i}>${x})`).join("|"), monthOf = (g: Groups) => MONTHS.findIndex((_, i) => g[`m${i}`]) + 1;
const DATE = new RegExp(word(`(?:am\\s+|on\\s+|den\\s+)?(?<d>\\d{1,2})\\.(?<m>\\d{1,2})\\.(?<y>20\\d{2})?`).replace(/\(\?!\[\\p\{L\}\\d\]\)$/, "(?!\\d)"), "iu");
const DAY_MONTH = new RegExp(word(`(?:am\\s+|on\\s+|the\\s+)*(?<d>\\d{1,2})(?:\\.|st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTH})\\.?(?:\\s+(?<y>20\\d{2}))?`), "iu");
const MONTH_DAY = new RegExp(word(`(?:on\\s+)?(?:${MONTH})\\s+(?<d>\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(?<y>20\\d{2}))?`), "iu");
const DAYS = [["dayaftertomorrow", "übermorgen|uebermorgen|(?:the\\s+)?day\\s+after\\s+tom+o+r+o+w"], ["today", "heute|today|tonight"], ["tomorrow", "tom+o+r+o+w|tmrw?|morgen"],
  ...WEEKDAYS.map((d, i) => [d, `(?:(?:am|on|next|this|nächste[nr]?|kommende[nr]?|diese[nr]?)\\s+)*(?:${d}|${WOCHENTAGE[i]}${i === 6 ? "|sonnabend" : ""})`])].map(([day, x]): [string, RegExp] => [day, new RegExp(word(x), "iu")]);
// a part of the day: its hour if none is said, and whether "8" means 20 then
const PARTS = ([["08:00", false, "früh(?:\\s*morgens)?|morgens|(?:in\\s+the\\s+|this\\s+)?(?:early\\s+)?morning|in\\s+der\\s+früh"], ["10:00", false, "(?:am\\s+)?vormittags?"], ["12:00", true, "(?:am\\s+|um\\s+|at\\s+)?(?:mittags?|noon|midday)"],
  ["15:00", true, "(?:am\\s+)?nachmittags?|(?:in\\s+the\\s+|this\\s+)?afternoon"], ["18:00", true, "(?:am\\s+)?abends?|(?:in\\s+the\\s+|this\\s+)?evening"]] as [string, boolean, string][]).map(([clock, late, x]) => ({ clock, late, re: new RegExp(word(x), "iu") }));
const LEAD = "(?:(?<by>(?:ankunft|ankommen|arrive|arriving|arrival)(?:\\s+(?:um|at|by|before|bis|vor|spätestens))?|by|before|until|bis(?:\\s+spätestens)?|vor|spätestens(?:\\s+(?:um|bis))?)|(?<go>(?:(?:abfahrt|abfahren|losfahren|leave|leaving|departing|departure)\\s+)?(?:um|at|gegen|ab|around|about|from)))\\s+(?:(?:circa|ca\\.?|etwa|about|around)\\s+)?";
const HOUR = "(?<h>[01]?\\d|2[0-4])", NUMBER = "(?![\\p{L}\\d]|[.:]\\d|\\s*-\\s*\\d|\\s+(?:vor|nach|past|to)\\s+\\d)", FREE = "(?<![\\p{L}\\d.,:-])";
const CLOCKS = [
  `${FREE}(?:${LEAD})?(?<part>halb|half\\s+past|viertel\\s+nach|quarter\\s+past|viertel\\s+vor|quarter\\s+to)\\s+${HOUR}(?:\\s*(?:uhr|(?<ap>[ap])\\.?m\\.?))?${NUMBER}`,
  `${FREE}(?:${LEAD}|(?:nach|after)\\s+)?${HOUR}[:.](?<min>[0-5]\\d)(?:\\s*(?:uhr|h|(?<ap>[ap])\\.?m\\.?))?${NUMBER}`,
  `${FREE}(?:${LEAD}|(?:nach|after)\\s+)?${HOUR}\\s*(?:(?<uhr>uhr|h)(?:\\s+(?<min>[0-5]\\d)(?!\\s*min))?|(?<ap>[ap])\\.?m\\.?)${NUMBER}`,
  `${FREE}${LEAD}${HOUR}${NUMBER}`,
].map((x) => new RegExp(x, "iu"));

export interface When { text: string; time: string | null; arriveBy: boolean; clock: boolean }
/**
 * "nach Mainz morgen um 8" -> { text: "nach Mainz", time, arriveBy: false, clock: true }. clock: an hour was said. null: no time in it, or one that isn't clear.
 * What is left over and still speaks of a time is for the AI (see understand.js).
 */
export function readWhen(said: string): When | null {
  if (/(?<!\p{L})(?:guten|good|jeden|every|zwischen|between)(?!\p{L})/iu.test(said)) return null;
  const now = berlinNow(), today = now.slice(0, 10);
  let text = said.replace(/(?<!\p{L})(heute|today)\s+morgen(?!\p{L})/iu, "$1 früh").replace(/(?<!\p{L})tonight(?!\p{L})/iu, "today evening"), day: string | null = null, part: (typeof PARTS)[number] | null = null, clock: { h: number; min: number } | null = null, arriveBy = false, loose = false;
  const take = (re: RegExp) => { const m = text.match(re); if (m) text = `${text.slice(0, m.index)} ${text.slice(m.index! + m[0].length)}`; return m; };
  const date = take(DATE) || take(DAY_MONTH) || take(MONTH_DAY);
  if (date) {
    const g = date.groups as Groups, d = `${g.y || today.slice(0, 4)}-${pad(g.m || monthOf(g))}-${pad(g.d!)}`;
    if (Number.isNaN(Date.parse(d)) || !new Date(d).toISOString().startsWith(d) || (g.y && d < today)) return null;
    day = d;
  }
  for (const [name, re] of DAYS) if (take(re)) { if (day && !date) return null; day ||= name; } // "Friday, 25 December" is one day, "today or tomorrow" are two
  for (const re of CLOCKS) {
    const m = take(re);
    if (!m) continue;
    const g = m.groups as Groups, what = (g.part || "").toLowerCase().replace(/\s+/g, " ");
    let h = +g.h!, min = +(g.min || 0);
    if (/^(halb|viertel vor|quarter to)$/.test(what)) { h -= 1; min = what === "halb" ? 30 : 45; } else if (what) min = what === "half past" ? 30 : 15;
    if (g.ap && h <= 12) h = (h % 12) + (/p/i.test(g.ap) ? 12 : 0);
    if (h < 0) h += 12;
    clock = { h: h % 24, min };
    if (+g.h! === 24) return null; // which midnight?
    loose = !g.ap && !g.min && h < 12 && !/^0/.test(g.h!); // "today at 8", said at 15:00, is 20:00
    arriveBy = !!g.by;
    break;
  }
  for (const p of PARTS) if (take(p.re)) { if (part) return null; part = p; }
  if (!day && !clock && !part) return null;
  if (part && clock && part.late && clock.h < 12 && !(part.clock === "12:00" && clock.h > 9)) clock.h += 12;
  const soonest = now.slice(11, 16), at = clock ? `${pad(clock.h)}:${pad(clock.min)}` : part?.clock || null, isToday = !day || day === "today" || day === today, evening = clock && `${pad(clock.h + 12)}:${pad(clock.min)}`;
  let time: string | null;
  if (isToday && day && loose && !part && at! < soonest && evening! > soonest) time = whenFrom("today", evening);
  else if (isToday && day && part && !clock && at! < soonest) time = null; // "this evening", said at 20:00
  else time = whenFrom(day, at);
  text = text.replace(/\s+/g, " ").replace(/\s+([,;.?!])/g, "$1").replace(/,(?:\s*,)+/g, ",").replace(/^[\s,;.]+|[\s,;]+$/g, "").replace(/\s+(?:am|on|um|at|in the)$/i, "");
  return { text, time, arriveBy: !!time && arriveBy, clock: !!clock };
}
