// The short recommendation shown above the results. Written from the trip data, no AI.
// German and English: the page gets both, so switching language needs no new request.

import type { Both, CancelledDeparture, Lang, Ride, Trip } from "../../shared/contracts.ts";
import { clockTime as at, dayName, minutesBetween } from "../understand/dates.ts";
import { isCancelled, isRide, rides as ridesOf } from "./shape.ts";

// Buses and trams leave from a stop ("Steig"), trains from a platform ("Gleis").
const atStop = (l: Ride) => ["BUS", "TRAM", "COACH"].includes(l.mode);

interface Words {
  changes: (n: number) => string; late: (d: number) => string; walkOnly: (m: number) => string;
  take: (l: Ride, late: string) => string; then: (l: Ride, late: string) => string; arrive: (trip: Trip, changes: string) => string;
  goneBefore: (d: CancelledDeparture) => string; allCancelled: string; dticket: string; by: (iso: string, lang: Lang) => string;
  none: (by: string, t: Trip) => string; toBeThere: (by: string, t: Trip) => string; early: (n: number) => string; onTime: string; aBitLate: (t: Trip) => string;
}
const WORDS: Both<Words> = {
  de: {
    changes: (n) => (n === 0 ? "ohne Umstieg" : `${n} ${n === 1 ? "Umstieg" : "Umstiege"}`),
    late: (d) => ` (${d} min Verspätung)`,
    walkOnly: (m) => `${m} min zu Fuß – kein Zug nötig.`,
    take: (l, late) => `Nimm ${l.line} um ${at(l.dep)}${late} ab ${l.from}${l.track ? `, ${atStop(l) ? "Steig" : "Gleis"} ${l.track}` : ""}`,
    then: (l, late) => `, dann in ${l.from} umsteigen in ${l.line}${l.track ? ` (${atStop(l) ? "Steig" : "Gleis"} ${l.track})` : ""}${late}`,
    arrive: (trip, changes) => `. Ankunft um ${at(trip.end)} – ${trip.minutes} min, ${changes}.`,
    goneBefore: (d) => ` Achtung: ${d.line} um ${at(d.planned)} fällt aus.`,
    allCancelled: "Alle gefundenen Verbindungen fallen aus. Such mit einer anderen Uhrzeit oder einem anderen Startort.",
    dticket: " Alles mit dem Deutschlandticket fahrbar.",
    by: (iso, lang) => `${dayName(iso, lang)} ${at(iso)}`,
    none: (by, t) => `Keine Verbindung bringt dich bis ${by} hin. Frühestens: Abfahrt ${at(t.start)}, Ankunft ${at(t.end)} (${t.vsTarget} min zu spät). `,
    toBeThere: (by, t) => `Für Ankunft bis ${by}: Abfahrt ${at(t.start)}, Ankunft ${at(t.end)}`,
    early: (n) => ` (${n} min früher).`,
    onTime: " (genau pünktlich).",
    aBitLate: (t) => ` Wenn du etwas später sein darfst: Abfahrt ${at(t.start)}, Ankunft ${at(t.end)} (${t.vsTarget} min zu spät).`,
  },
  en: {
    changes: (n) => (n === 0 ? "no changes" : `${n} change${n === 1 ? "" : "s"}`),
    late: (d) => ` (${d} min late)`,
    walkOnly: (m) => `Walk ${m} min – no train needed.`,
    take: (l, late) => `Take the ${l.line} at ${at(l.dep)}${late} from ${l.from}${l.track ? `, ${atStop(l) ? "stop" : "platform"} ${l.track}` : ""}`,
    then: (l, late) => `, then change to the ${l.line} at ${l.from}${l.track ? ` (${atStop(l) ? "stop" : "platform"} ${l.track})` : ""}${late}`,
    arrive: (trip, changes) => `. You arrive at ${at(trip.end)} – ${trip.minutes} min, ${changes}.`,
    goneBefore: (d) => ` Note: the ${at(d.planned)} ${d.line} is cancelled.`,
    allCancelled: "Every connection found is cancelled. Try another time or another starting point.",
    dticket: " All covered by the Deutschlandticket.",
    by: (iso, lang) => `${at(iso)} ${dayName(iso, lang)}`,
    none: (by, t) => `No connection gets you there by ${by}. Earliest: leave ${at(t.start)}, arrive ${at(t.end)} (${t.vsTarget} min late). `,
    toBeThere: (by, t) => `To be there by ${by}: leave at ${at(t.start)}, you arrive ${at(t.end)}`,
    early: (n) => ` (${n} min early).`,
    onTime: " (right on time).",
    aBitLate: (t) => ` If you can be a bit late: leave ${at(t.start)}, arrive ${at(t.end)} (${t.vsTarget} min late).`,
  },
};

/** "Nimm S3 um 18:52 ab Darmstadt Hbf, Gleis 9, dann … Ankunft um 19:55 – 70 min, 2 Umstiege." */
function describeTrip(trip: Trip, dticket: boolean, w: Words): string {
  const rides = ridesOf(trip);
  if (!rides.length) return w.walkOnly(trip.minutes);

  const late = (l: Ride) => {
    const d = l.depPlanned ? minutesBetween(l.depPlanned, l.dep) : 0;
    return d > 0 ? w.late(d) : "";
  };
  const [first, ...rest] = rides;
  let s = w.take(first, late(first));
  for (const l of rest) s += w.then(l, late(l));
  s += w.arrive(trip, w.changes(trip.transfers));
  if (dticket) s += w.dticket;
  return s;
}

export interface SummaryOptions { dticket?: boolean; arriveBy?: string | null; cancelledDepartures?: CancelledDeparture[]; lang?: Lang }
/** all: ordered connections, best first; cancelled ones are never recommended. */
export function summarize(all: Trip[], { dticket = false, arriveBy = null, cancelledDepartures = [], lang = "de" }: SummaryOptions = {}): string | null {
  const w = WORDS[lang];
  if (!all.length) return null;
  const trips = all.filter((t) => !isCancelled(t));
  const best = trips[0];
  if (!best) return w.allCancelled;
  // a cancelled one that would have left before the recommended trip: the one closest to it is worth knowing about
  const first = best.legs.find(isRide);
  const gone = first && cancelledDepartures.filter((d) => Date.parse(d.planned) < Date.parse(first.dep)).pop();
  const note = gone ? w.goneBefore(gone) : "";
  if (!arriveBy) return describeTrip(best, dticket, w) + note;

  const by = w.by(arriveBy, lang);
  const early = -(best.vsTarget ?? 0);
  if (early < 0) return w.none(by, best) + describeTrip(best, dticket, w) + note;

  let s = w.toBeThere(by, best) + (early > 0 ? w.early(early) : w.onTime);
  const aBitLate = trips.find((t) => (t.vsTarget ?? 0) > 0);
  if (aBitLate) s += w.aBitLate(aBitLate);
  return s + " " + describeTrip(best, dticket, w) + note;
}
