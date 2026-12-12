// The short recommendation shown above the results. Written by the app from the trip data – no AI tokens.
// German and English: the page gets both, so switching language needs no new request.

import { clockTime as at, dayName, minutesBetween } from "./dates.js";
import { isRide } from "./routing.js";

// Buses and trams leave from a stop ("Steig"), trains from a platform ("Gleis").
const atStop = (l) => ["BUS", "TRAM", "COACH"].includes(l.mode);

const WORDS = {
  de: {
    changes: (n) => (n === 0 ? "ohne Umstieg" : `${n} ${n === 1 ? "Umstieg" : "Umstiege"}`),
    late: (d) => ` (${d} min Verspätung)`,
    walkOnly: (m) => `${m} min zu Fuß – kein Zug nötig.`,
    take: (l, late) => `Nimm ${l.line} um ${at(l.dep)}${late} ab ${l.from}${l.track ? `, ${atStop(l) ? "Steig" : "Gleis"} ${l.track}` : ""}`,
    then: (l, late) => `, dann in ${l.from} umsteigen in ${l.line}${l.track ? ` (${atStop(l) ? "Steig" : "Gleis"} ${l.track})` : ""}${late}`,
    arrive: (trip, changes) => `. Ankunft um ${at(trip.end)} – ${trip.minutes} min, ${changes}.`,
    cancelled: " Achtung: Ein Teil dieser Fahrt fällt aus.",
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
    then: (l, late) => `, then change to the ${l.line} at ${l.from}${l.track ? ` (${l.track})` : ""}${late}`,
    arrive: (trip, changes) => `. You arrive at ${at(trip.end)} – ${trip.minutes} min, ${changes}.`,
    cancelled: " Warning: part of this trip is cancelled.",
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
function describeTrip(trip, dticket, w) {
  const rides = trip.legs.filter(isRide);
  if (!rides.length) return w.walkOnly(trip.minutes);

  const late = (l) => {
    const d = l.depPlanned ? minutesBetween(l.depPlanned, l.dep) : 0;
    return d > 0 ? w.late(d) : "";
  };
  const [first, ...rest] = rides;
  let s = w.take(first, late(first));
  for (const l of rest) s += w.then(l, late(l));
  s += w.arrive(trip, w.changes(trip.transfers));
  if (rides.some((l) => l.cancelled)) s += w.cancelled;
  if (dticket) s += w.dticket;
  return s;
}

/**
 * @param {Array}  trips    ordered connections (best first)
 * @param {object} options  { dticket, arriveBy: ISO time or null, lang: "de" | "en" }
 */
export function summarize(trips, { dticket = false, arriveBy = null, lang = "de" } = {}) {
  const w = WORDS[lang] || WORDS.de;
  const best = trips[0];
  if (!best) return null;
  if (!arriveBy) return describeTrip(best, dticket, w);

  const by = w.by(arriveBy, lang);
  if (best.vsTarget > 0) return w.none(by, best) + describeTrip(best, dticket, w);

  let s = w.toBeThere(by, best) + (best.vsTarget < 0 ? w.early(-best.vsTarget) : w.onTime);
  const aBitLate = trips.find((t) => t.vsTarget > 0);
  if (aBitLate) s += w.aBitLate(aBitLate);
  return s + " " + describeTrip(best, dticket, w);
}
