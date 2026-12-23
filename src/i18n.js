// Server texts in German (default) and English. The page sends { lang: "de" | "en" } with every request.

/** An error whose text is meant for the person using the app. Any other error is only logged. */
export class UserError extends Error {}

export const LANGS = ["de", "en"];

/** Anything that isn't "en" becomes German – German is the default. */
export const pickLang = (lang) => (lang === "en" ? "en" : "de");

const TEXT = {
  de: {
    badRequest: "Diese Anfrage konnte nicht gelesen werden.",
    tooMany: "Zu viele Anfragen. Bitte warte ein paar Minuten.",
    trouble: "Das hat gerade nicht geklappt. Versuch es gleich noch einmal.",
    noText: "Gib ein, wohin du willst.",
    noDestination: "Ich konnte nicht erkennen, wohin du willst.",
    needStart: "Erlaube den Standortzugriff oder sag, wo du startest, z. B. „von Berlin Hbf nach Hamburg“.",
    currentLocation: "Dein aktueller Standort",
    noDticketTrips: "Keine Verbindungen mit dem Deutschlandticket für diese Strecke und Zeit. Versuch eine andere Zeit oder schalte Deutschlandticket aus.",
    noTrips: "Keine Verbindungen für diese Strecke und Zeit gefunden.",
    nothingToRefresh: "Nichts zu aktualisieren.",
    notFound: "„{name}“ wurde in Deutschland nicht gefunden. Prüf die Schreibweise oder ergänze Stadt oder Straße (z. B. „…, Frankfurt“).",
    whichTown: "„{name}“ gibt es in vielen Städten. Schreib die Stadt dazu oder schalte den Standort ein.",
    justWalk: "Dorthin sind es nur etwa {n} Minuten zu Fuß.",
    busy: "Die KI antwortet gerade nicht. Versuch es in einer Minute noch einmal oder schreib nur „von … nach …“.",
    notSure: "Unklar, was „{name}“ ist.",
    noDepartures: "Hier wurden keine Abfahrten gefunden.",
    noVehicle: "Für dieses Fahrzeug gibt es gerade keine Live-Daten.",
    switchFailed: "Für dieses Fahrzeug wurde keine Weiterfahrt zu deinem Ziel gefunden.",
    switchedTo: "Du bist in {line} Richtung {to}. ",
  },
  en: {
    badRequest: "This request couldn't be read.",
    tooMany: "Too many requests. Please wait a few minutes.",
    trouble: "That didn't work just now. Please try again in a moment.",
    noText: "Type where you want to go.",
    noDestination: "I couldn't tell where you want to go.",
    needStart: 'Allow location access, or say where you start, e.g. "from Berlin Hbf to Hamburg".',
    currentLocation: "Your current location",
    noDticketTrips: "No connections with the Deutschlandticket for that trip and time. Try a different time, or untick Deutschlandticket.",
    noTrips: "No connections found for that trip and time.",
    nothingToRefresh: "Nothing to refresh.",
    notFound: 'I couldn\'t find "{name}" in Germany. Check the spelling, or add the city or street (e.g. "…, Frankfurt").',
    whichTown: 'Many towns have "{name}". Add the town or turn on your location.',
    justWalk: "It's only about {n} minutes on foot.",
    busy: 'The AI is not answering right now. Try again in a minute, or write just "from … to …".',
    notSure: 'Not sure what "{name}" is.',
    noDepartures: "No departures found here.",
    noVehicle: "No live data for this vehicle right now.",
    switchFailed: "No way on to your destination was found from that vehicle.",
    switchedTo: "You're on the {line} towards {to}. ",
  },
};

/** Text for `key` in `lang`, with {placeholders} filled in. */
export function msg(lang, key, vars = {}) {
  const text = TEXT[pickLang(lang)][key] ?? TEXT.en[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (m, name) => (vars[name] ?? m));
}
