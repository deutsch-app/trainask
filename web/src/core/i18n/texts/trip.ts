// The list of results and the trip screen.
import { plural, type Same, type Texts } from "../text.ts";

export const de = {
  // results
  "arr": "an",
  "cd.departed": "abgefahren",
  "cd.tight": "knapp, {n} min Fußweg",
  "cd.now": "jetzt",
  "cd.in": "los in {n} min",
  "unchecked": "Live-Status nicht geprüft",
  "results.later": "Spätere Verbindungen",
  "view.home": "Start",
  "view.trip": "Verbindung im Detail",
  "view.live": "Deine Fahrt",
  "results.title": "Verbindungen",
  "und.now": "Jetzt losfahren",
  "und.wrong": "Falscher Ort?",
  "und.insteadOf": "Statt „{name}“:",

  // trip
  "trip.back": "Zurück zur Fahrt",
  "trip.start": "Fahrt starten",
  "trip.cancelled": "Andere Verbindung wählen",
  "share": "Ankunft teilen",
  "share.text": "Ich komme voraussichtlich um {time} an: {to}.",
  "share.late": "(aktuell {n} min später)",
  "share.copied": "Text kopiert",
  "veh.btn": "Wo ist die Bahn gerade?",
  "ride.changed": "Heute <b>{word} {track}</b> statt {was}",
  "ride.roadSide": "Auf der Seite für {vehicles} Richtung <b>{to}</b> warten.",
  "ride.stops": plural("{n} Station", "{n} Stationen"),
  "ride.nonstop": "Ohne Halt",
  "cancel.from": "{line} hält heute nicht in {stop}",
  "cancel.to": "{line} hält heute nicht in {stop}",
  "cancel.stop": "kein Halt",
  "live.cancelled": "{line} fällt aus",

  // newer texts of both
  "cd.at": "los um {time}", "cd.atDay": "{day} los um {time}",
  "rs.wait": "{time} Warten in {stop}",
  "tr.leaveIn": "In {n} min los", "tr.leaveNow": "Jetzt los",
  "im.next": "Verpasst? Weiter um {time} mit {line}, {n} später am Ziel.", "im.same": "Verpasst? Weiter um {time} mit {line}, ohne Zeitverlust.", "im.long": "Nicht verpassen: Danach geht es erst um {time} weiter.",
  "sp.title": "Dieser Zug wird in {at} geteilt", "sp.text": "Nur ein Teil fährt nach {to}, der andere nach {other}. Achte beim Einsteigen auf die Anzeige am Wagen oder frag das Personal.",
  "walk.stairs": "Treppe", "walk.lift": "Aufzug", "walk.escalator": "Rolltreppe",
  "rs.walk": "Zu Fuß bist du schneller: etwa {n} min", "rs.laterFail": "Spätere Verbindungen konnten nicht geladen werden.", "und.regional": "nur Nahverkehr",
  "ig.via": "Einen Ort zum Durchfahren (über, via) kann ich noch nicht einplanen.", "ig.last": "Nach der letzten Verbindung kann ich noch nicht suchen. Gib eine Uhrzeit an.", "ig.back": "Das ist nur die Hinfahrt. Such die Rückfahrt bitte extra.",
} satisfies Texts;

export const en: Same<typeof de> = {
  // results
  "arr": "arr.",
  "cd.departed": "departed",
  "cd.tight": "tight, {n} min walk",
  "cd.now": "now",
  "cd.in": "go in {n} min",
  "unchecked": "Live status not checked",
  "results.later": "Later connections",
  "view.home": "Home",
  "view.trip": "Trip details",
  "view.live": "Your trip",
  "results.title": "Connections",
  "und.now": "Leaving now",
  "und.wrong": "Wrong place?",
  "und.insteadOf": "Instead of “{name}”:",

  // trip
  "trip.back": "Back to trip",
  "trip.start": "Start trip",
  "trip.cancelled": "Choose another connection",
  "share": "Share arrival",
  "share.text": "I should be at {to} around {time}.",
  "share.late": "(currently {n} min late)",
  "share.copied": "Text copied",
  "veh.btn": "Where is it now?",
  "ride.changed": "Today <b>{word} {track}</b>, not {was}",
  "ride.roadSide": "Wait on the side for {vehicles} towards <b>{to}</b>.",
  "ride.stops": plural("{n} stop", "{n} stops"),
  "ride.nonstop": "Non-stop",
  "cancel.from": "{line} doesn't stop at {stop} today",
  "cancel.to": "{line} doesn't stop at {stop} today",
  "cancel.stop": "not stopping",
  "live.cancelled": "{line} is cancelled",

  // newer texts of both
  "cd.at": "leave at {time}", "cd.atDay": "{day}, leave at {time}",
  "rs.wait": "{time} wait in {stop}",
  "tr.leaveIn": "Leave in {n} min", "tr.leaveNow": "Leave now",
  "im.next": "Missed it? Go on at {time} with {line} and arrive {n} later.", "im.same": "Missed it? Go on at {time} with {line}, no time lost.", "im.long": "Don't miss this one: the next way on only leaves at {time}.",
  "sp.title": "This train splits in {at}", "sp.text": "Only one part goes to {to}, the other to {other}. Check the display on the carriage when you get on, or ask the staff.",
  "walk.stairs": "stairs", "walk.lift": "lift", "walk.escalator": "escalator",
  "rs.walk": "Walking is faster: about {n} min", "rs.laterFail": "Later connections couldn't be loaded.", "und.regional": "regional transport only",
  "ig.via": "I can't plan a stop on the way (via) yet.", "ig.last": "I can't search for the last connection yet. Please add a time.", "ig.back": "This is only the way there. Please search the way back separately.",
};
