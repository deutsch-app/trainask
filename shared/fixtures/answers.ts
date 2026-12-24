// One realistic answer for every route, and every kind of error. Typed: if the contract changes, these fail first.

import type { AheadAnswer, AskChoose, AskTrips, CancelledDeparture, Chance, ConfigAnswer, DeparturesAnswer, DetectAnswer, KeyAnswer, Pos, Problem, Query, RefreshAnswer, SplitAnswer, SpotsAnswer, StationAnswer, StatusAnswer, StatusFound, SuggestAnswer, SwitchAnswer, Trip, Understood, VehicleAnswer } from "../contracts.ts";
import { at, ride, stop, trip, walk } from "./build.ts";

const HBF: Pos = [49.8725, 8.6293], LANGEN: Pos = [49.9936, 8.6569], FFM: Pos = [50.1071, 8.6636], CENTRAL: Pos = [49.8728, 8.6512], DOM: Pos = [50.1106, 8.6848];
const step = (dir: string, meters: number, street = "", fromLevel: number | null = 0, toLevel = fromLevel) => ({ dir, meters, street, fromLevel, toLevel });

// ---- trips ----
/** Walk, RE60 (2 min late, other platform), change to U4, walk: everything a normal trip has. */
export const normalTrip: Trip = trip([
  walk(6, 8, { to: "Darmstadt Hauptbahnhof", fromPos: [49.8741, 8.6352], toPos: HBF, meters: 420, path: [[49.8741, 8.6352], HBF], steps: [step("DEPART", 120, "Rheinstraße"), step("LEFT", 260, "Platz der Deutschen Einheit"), step("STAIRS", 12, "", 0, 1)] }),
  ride("re60", "RE60", 14, 32, { late: 2, number: "4562", track: "7", trackPlanned: "5", toTrack: "12", fromPos: HBF, toPos: FFM, fromLevel: 1, toLevel: 0, path: [HBF, LANGEN, FFM], stops: [stop("Langen (Hess)", 25, LANGEN)], meters: 27000 }),
  walk(4, 34, { from: "Frankfurt (Main) Hauptbahnhof", to: "Frankfurt Hauptbahnhof (U)", fromPos: FFM, toPos: FFM, fromLevel: 0, toLevel: -2, meters: 190, steps: [step("ESCALATOR", 0, "", 0, -1), step("STAIRS", 9, "", -1, -2)] }),
  ride("u4", "U4", 43, 47, { mode: "SUBWAY", headsign: "Bockenheimer Warte", from: "Frankfurt Hauptbahnhof (U)", to: "Dom/Römer", fromStopId: "de:06412:7010:1", toStopId: "de:06412:45:1", fromPos: FFM, toPos: DOM, fromLevel: -2, track: "2", trackPlanned: "2", path: [FFM, DOM], stops: [stop("Willy-Brandt-Platz", 45)] }),
  walk(3, 47, { from: "Dom/Römer", fromPos: DOM, toPos: DOM }),
]);
export const directTrip: Trip = trip([ride("rb68", "RB68", 28, 49, { track: "4", trackPlanned: "4", fromPos: HBF, toPos: FFM, alerts: [{ title: "Aufzug defekt", text: "Der Aufzug zu Gleis 4 ist außer Betrieb." }] })], { checked: false });
export const cancelledTrip: Trip = trip([ride("s3", "S3", 20, 55, { mode: "SUBURBAN", headsign: "Bad Soden", cancelled: true, cancelReason: "trip" })]);
export const footTrip: Trip = trip([walk(14, 0, { to: "END" })], { transfers: 0 });
/** The tram 8 is gone; bus H overtakes it on the way to the next square. */
export const chance: Chance = { tripId: "t8", line: "8", mode: "TRAM", headsign: "Arheilgen", with: "bush", stop: "Luisenplatz", stopId: "de:06411:24116:4", goalId: "de:06411:24500:1", track: "4", dep: at(9), depPlanned: at(6), live: true, spare: 1, end: at(24) };
export const chanceTrip: Trip = trip([
  ride("bush", "H", 3, 8, { mode: "BUS", headsign: "Anne-Frank-Straße", from: "Hauptbahnhof", to: "Luisenplatz", toPos: CENTRAL }),
  ride("t4", "4", 14, 30, { mode: "TRAM", headsign: "Arheilgen", from: "Luisenplatz", to: "Kranichstein Bahnhof", fromStopId: "de:06411:24116:4", toStopId: "de:06411:24500:1" }),
], { chance });
export const cancelledDeparture: CancelledDeparture = { tripId: "rb75", line: "RB75", number: "28754", mode: "REGIONAL_RAIL", headsign: "Aschaffenburg Hbf", planned: at(22), stop: "Darmstadt Hauptbahnhof", track: "3", cancelled: true };

export const query: Query = { from: { name: "Darmstadt Hauptbahnhof", place: HBF.join(",") }, to: { name: "Frankfurt Dom/Römer", place: DOM.join(",") }, time: null, arriveBy: false, prefer: null, dticket: false };
export const understood: Understood = {
  from: { name: query.from.name, kind: "station", place: query.from.place, options: [{ name: "Darmstadt Nordbahnhof", kind: "station", place: "49.8916,8.6535" }] },
  to: { name: query.to.name, kind: "station", place: query.to.place, options: [] },
  time: null, arriveBy: false, prefer: null, dticket: false, lateOk: null, early: null,
};

// ---- /api/ask ----
const words = { de: "Nimm um 12:16 die RE60 von Gleis 7.", en: "Take the RE60 at 12:16 from platform 7." };
export const ask: AskTrips = {
  understood, query, from: query.from.name, to: query.to.name, trips: [normalTrip, directTrip, cancelledTrip],
  cancelledDepartures: [cancelledDeparture], walk: null, answer: words.de, answers: words, ai: false,
};
export const askChoose: AskChoose = { choose: [{ from: "Darmstadt", to: "Frankfurt" }, { from: "Frankfurt", to: "Mainz" }], two: false };
export const askTwo: AskChoose = { choose: [{ from: "Darmstadt", to: "Frankfurt" }, { from: "Frankfurt", to: "Darmstadt" }], two: true };
export const askNoAI: AskTrips = { ...ask, noAI: true };
export const askKeyRefused: AskTrips = { ...ask, keyRefused: true };

// ---- problems, with the status they come with ----
export interface Failure { status: 400 | 429 | 502; body: Problem }
export const problems = {
  needStart: { status: 400, body: { error: "Wo startest du?", needStart: true, understood: { ...understood, from: null } } },
  needTo: { status: 400, body: { error: "Wohin möchtest du?", needTo: true, understood: { ...understood, to: null } } },
  notFound: { status: 400, body: { error: "„Entenhausen“ habe ich in Deutschland nicht gefunden.", understood: { ...understood, to: { name: "Entenhausen", kind: "place", place: null, unknown: true, options: [{ name: "Oberhausen Hbf", kind: "station", place: "51.4746,6.8516" }] } } } },
  justWalk: { status: 400, body: { error: "Zu Fuß bist du am schnellsten.", justWalk: 9, understood } },
  noAI: { status: 502, body: { error: "Die KI ist gerade nicht erreichbar.", noAI: true, understood: null } },
  keyRefused: { status: 400, body: { error: "Dein KI-Schlüssel wurde abgelehnt.", keyRefused: true, understood: null } },
  tooMany: { status: 429, body: { error: "Zu viele Anfragen. Warte kurz." } },
  down: { status: 502, body: { error: "Der Fahrplan ist gerade nicht erreichbar.", understood } },
} satisfies Record<string, Failure>;

// ---- the other routes ----
export const key: KeyAnswer = { key: "ok" };
export const refresh: RefreshAnswer = { trips: ask.trips, cancelledDepartures: [cancelledDeparture], checked: at(0) };
export const departures: DeparturesAnswer = { stop: "Darmstadt Hauptbahnhof", departures: [
  { tripId: "re60", line: "RE60", number: "4562", mode: "REGIONAL_RAIL", headsign: "Frankfurt(Main)Hbf", dep: at(16), planned: at(14), realTime: true, cancelled: false, track: "7", stopId: "de:06411:4734:1", stop: "Darmstadt Hauptbahnhof" },
  { tripId: "h1", line: "H", number: "", mode: "BUS", headsign: "Anne-Frank-Straße", dep: at(3), planned: at(3), realTime: false, cancelled: false, track: "", stopId: "de:06411:4734:9", stop: "Hauptbahnhof" },
] };
export const switched: SwitchAnswer = { trips: [directTrip], answer: words.de, answers: words, query: { ...query, head: [ride("h1", "H", 3, 8, { mode: "BUS" })] } };
const found = (l: typeof normalTrip.legs[number]): StatusFound => ({ tripId: l.tripId, found: true, cancelled: l.cancelled, cancelReason: l.cancelReason, realTime: l.realTime, dep: l.dep, depPlanned: l.depPlanned, arr: l.arr, arrPlanned: l.arrPlanned, track: l.track, trackPlanned: l.trackPlanned, toTrack: l.toTrack, stops: l.stops });
export const status: StatusAnswer = { rides: normalTrip.legs.filter((l) => l.mode !== "WALK").map(found), checked: at(0) };
export const statusMissing: StatusAnswer = { rides: status.rides.map(({ tripId }) => ({ tripId, found: false })), checked: at(0) };
export const detect: DetectAnswer = { sure: true, candidates: [
  { tripId: "re60", line: "RE60", mode: "REGIONAL_RAIL", headsign: "Frankfurt(Main)Hbf", score: 92, meters: 35, stopId: "de:06411:4734:1", stop: "Darmstadt Hauptbahnhof", planned: at(-9), next: { name: "Langen (Hess)", time: at(2) }, delay: 2 },
  { tripId: "s3b", line: "S3", mode: "SUBURBAN", headsign: "Bad Soden", score: 41, meters: 160, stopId: "de:06411:4734:2", stop: "Darmstadt Hauptbahnhof", planned: at(-12), next: { name: "Erzhausen", time: at(1) }, delay: null },
] };
const train = { arr: at(4), arrPlanned: at(4), realTime: true, cancelled: false, section: "", starts: false, ends: false, stopId: "de:06411:4734:1" };
export const station: StationAnswer = { id: "de:06411:4734", stop: "Darmstadt Hauptbahnhof", place: query.from.place, kind: "rail", checked: at(0), platforms: ["1", "2", "3", "4", "5", "7"], trains: [
  { ...train, tripId: "re60", line: "RE60", number: "4562", mode: "REGIONAL_RAIL", headsign: "Frankfurt(Main)Hbf", dep: at(16), planned: at(14), track: "7", trackPlanned: "5", from: "Mannheim Hbf", last: "Frankfurt(Main)Hbf" },
  { ...train, tripId: "ice", line: "ICE 372", number: "372", mode: "HIGHSPEED_RAIL", headsign: "Berlin Ostbahnhof", dep: at(5), planned: at(5), track: "1", section: "A-D", trackPlanned: "1", from: "Interlaken Ost", last: "Berlin Ostbahnhof" },
  { ...train, tripId: "s3", line: "S3", number: "", mode: "SUBURBAN", headsign: "Bad Soden", arr: null, arrPlanned: null, dep: at(20), planned: at(20), cancelled: true, track: "2", trackPlanned: "2", starts: true, from: "", last: "Bad Soden" },
] };
export const suggest: SuggestAnswer = { stops: [{ name: "Darmstadt Hauptbahnhof", rail: true }, { name: "Darmstadt Luisenplatz", lat: CENTRAL[0], lon: CENTRAL[1], rail: false, km: 0.4 }] };
export const spots: SpotsAnswer = { marks: [[3, 12]], read: null };
export const spotsRead: SpotsAnswer = { marks: [[0, 13]], read: "Darmstadt Hauptbahnhof" };
export const split: SplitAnswer = { split: { at: "Neufahrn", to: "Flughafen München", others: ["Freising"] } };
export const splitNone: SplitAnswer = { split: null };
export const ahead: AheadAnswer = { way: chanceTrip, here: [{ tripId: "t8", line: "8", number: "", mode: "TRAM", headsign: "Arheilgen", dep: at(0), planned: at(-1), realTime: false, track: "2", stopId: "de:06411:4734:9", stop: "Hauptbahnhof", end: at(24) }] };
export const aheadNone: AheadAnswer = { way: null, here: [] };
export const vehicle: VehicleAnswer = { line: "RE60", mode: "REGIONAL_RAIL", headsign: "Frankfurt(Main)Hbf", realTime: true, status: "moving", pos: [49.93, 8.64], prev: 0, next: 1, delay: 2, now: at(0), path: [HBF, LANGEN, FFM],
  stops: [{ name: "Darmstadt Hauptbahnhof", pos: HBF, arr: at(-4), dep: at(-3), track: "7" }, { name: "Langen (Hess)", pos: LANGEN, arr: at(5), dep: at(6), track: "2" }, { name: "Frankfurt (Main) Hauptbahnhof", pos: FFM, arr: at(16), dep: at(16), track: "12" }] };
export const config: ConfigAnswer = { cartoKey: "" };
