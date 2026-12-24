// One made-up view for every board, and the special cases that look different. For tests and for building the live screen without an engine.
// Never imported by the page itself. "Now" is Monday 28 December 2026, 12:00 in Germany: setClock({ at: EXAMPLE_NOW, rate: 0 }).

import type { Iso, Pos, Ride, Trip } from "../../../../shared/contracts.ts";
import { changePace } from "../../core/pace.ts";
import type { Board, BoardName, BoardOf, ChanceView, LiveView, LookedFor, RunView } from "./view.ts";

export const EXAMPLE_NOW = Date.parse("2026-12-28T11:00:00Z");
const at = (min: number): Iso => new Date(EXAMPLE_NOW + min * 60_000).toISOString();
const DA: Pos = [49.8725, 8.6293], LANGEN: Pos = [49.9936, 8.6569], FFM: Pos = [50.1071, 8.6636], DOM: Pos = [50.1106, 8.6848];
const stop = (name: string, min: number, pos: Pos | null = null) => ({ name, time: at(min), planned: at(min), pos, track: "", cancelled: false });

function ride(tripId: string, line: string, dep: number, arr: number, { late = 0, ...o }: Partial<Ride> & { late?: number } = {}): Ride {
  return {
    mode: "REGIONAL_RAIL", tripId, line, number: "", headsign: "Frankfurt(Main)Hbf", direction: "0", from: "Darmstadt Hauptbahnhof", to: "Frankfurt (Main) Hauptbahnhof", fromStopId: "de:06411:4734:1", toStopId: "de:06412:10:1",
    fromPos: DA, toPos: FFM, fromLevel: 1, toLevel: 0, dep: at(dep + late), depPlanned: at(dep), arr: at(arr + late), arrPlanned: at(arr), track: "7", trackPlanned: "7", toTrack: "12", realTime: true, cancelled: false, cancelReason: null, alerts: [],
    minutes: arr - dep, meters: 27000, path: [DA, LANGEN, FFM], stops: [], steps: [], ...o,
  };
}
const calls = (from: number) => [stop("Darmstadt-Arheilgen", from + 4), stop("Darmstadt-Wixhausen", from + 6), stop("Erzhausen", from + 9), stop("Langen (Hess)", from + 13, LANGEN)];
/** The same train, leaving (or having left) at minute `dep`, 18 minutes to its end. */
const re60 = (dep: number, o: Parameters<typeof ride>[4] = {}) => ride("re60", "RE60", dep, dep + 18, { stops: calls(dep), ...o });
const u4 = (dep: number, o: Partial<Ride> = {}) => ride("u4", "U4", dep, dep + 4, { mode: "SUBWAY", headsign: "Bockenheimer Warte", from: "Frankfurt Hauptbahnhof (U)", to: "Dom/Römer", fromPos: FFM, toPos: DOM, fromLevel: -2, track: "2", trackPlanned: "2", stops: [stop("Willy-Brandt-Platz", dep + 2)], ...o });
const bus = (dep: number, o: Partial<Ride> = {}) => ride("h", "H", dep, dep + 5, { mode: "BUS", headsign: "Anne-Frank-Straße", from: "Hauptbahnhof", to: "Luisenplatz", track: "Bstg. 2", trackPlanned: "Bstg. 2", ...o });
const tram8 = (dep: number, o: Parameters<typeof ride>[4] = {}) => ride("t8", "8", dep, dep + 15, { mode: "TRAM", headsign: "Arheilgen Dreieichweg", from: "Hauptbahnhof", to: "Kranichstein Bahnhof", track: "4", trackPlanned: "4", ...o });
const LONG = "Mönchengladbach-Rheydt Hauptbahnhof, Bahnhofsvorplatz Süd"; // a name that has to be broken

function trip(rides: Ride[]): Trip {
  const start = rides[0]!.dep, end = rides.at(-1)!.arr;
  return { start, end, minutes: Math.round((Date.parse(end) - Date.parse(start)) / 60_000), transfers: rides.length - 1, legs: rides, cancelled: false, checked: true };
}
const run = (o: Partial<RunView> = {}): RunView => ({ key: "re60", i: 2, calm: false, verdict: "slow", vague: false, meters: 450, secs: 185, gap: 25, kmh: 10, you: 7, done: 0.3, due: 0.45, place: "Gleis 7", sign: "7", norun: false, ...o });
const chance: ChanceView = { line: "8", mode: "TRAM", stop: "Luisenplatz", dep: at(9), live: true };
const looked: LookedFor = { tripId: "t8", line: "8", mode: "TRAM", headsign: "Arheilgen Dreieichweg", dep: at(2), depPlanned: at(-1), track: "4", live: true };
const other = { is: "way" as const, ride: ride("rb68", "RB68", 14, 35, { track: "4", trackPlanned: "4" }), end: at(39) };
const later = { is: "later" as const, n: 12, much: false };
const changeAt = (from: Ride, dep: number, o: Partial<Ride> = {}, risk = false) => {
  const next = u4(dep, o), pace = changePace([from, next], 1, false)!;
  return { ride: next, pace, minutes: Math.max(0, Math.round((Date.parse(next.dep) - Date.parse(from.arr)) / 60_000)), meters: Math.round(pace.meters / 10) * 10, risk };
};

/** A whole view around a board. */
export function exampleView(board: Board, o: Partial<LiveView> & { ringing?: boolean } = {}): LiveView {
  const { ringing = false, ...part } = o;
  const mine = "ride" in board && "stops" in board.ride ? (board.ride as Ride) : re60(16), riding = ["onboard", "ready", "alight", "past"].includes(board.board), over = board.board === "arrived" || board.board === "lastWalk";
  return {
    board: { ...board, ringing }, rail: riding || over ? null : mine, trip: trip([mine, u4(45)]), current: over ? 2 : 0, riding, over, guess: null, last: null, backup: null,
    sense: over ? null : riding ? { icon: "train", text: `Du bist in ${mine.line}`, how: "", checked: "Live, gerade geprüft" } : { icon: "walk", text: "Du gehst", how: "", checked: "Live, gerade geprüft" },
    next: over ? null : riding ? { is: "walk", title: "Umsteigen: U-Bahn U4", sub: "4 min · 190 m · Rolltreppe" } : { is: "ride", ride: mine, stops: mine.stops.length + 1 },
    pocket: over ? null : { big: "14 min", sub: `${mine.line} · Gleis 7 · 12:16`, mood: "" }, ...part,
  };
}

const onTrain = re60(-6), lateTrain = re60(-6, { late: 4, measured: 4 }), arriving = re60(-14), there = re60(-17), here = re60(3, { late: 2, track: "3", trackPlanned: "7" });
const quiet = { question: null, split: null, chance: null } as const;
/** The plain case of every board. */
export const BOARDS: { [N in BoardName]: BoardOf<N> } = {
  leave: { ringing: false, board: "leave", ride: re60(16), until: { is: "min", n: 9 }, walk: { stop: "Darmstadt Hauptbahnhof", minutes: 6 } },
  heading: { ringing: false, board: "heading", ride: re60(8), until: { is: "min", n: 8 }, way: { is: "pace", i: 0, meters: 320, stop: "Darmstadt Hauptbahnhof" } },
  run: { ringing: false, board: "run", ride: re60(3), run: run() },
  calm: { ringing: false, board: "calm", ride: re60(2), needsRun: false, cost: later, other, canTry: true },
  waiting: { ringing: false, board: "waiting", ride: re60(4), until: { is: "min", n: 4 }, spot: { is: "rail" }, split: null },
  moved: { ringing: false, board: "moved", ride: here, until: { is: "min", n: 5 }, from: "7", to: "3", leaving: false },
  boarding: { ringing: false, board: "boarding", ride: re60(0) },
  ask: { ringing: false, board: "ask", ride: re60(-2), late: 0 },
  waits: { ringing: false, board: "waits", ride: re60(-3, { realTime: false }) },
  onboard: { ringing: false, board: "onboard", ride: onTrain, stops: 3, of: 5, minutes: 12, next: { name: "Erzhausen", time: at(3) }, ...quiet },
  ready: { ringing: false, board: "ready", ride: arriving, minutes: 4, pressStop: false, change: changeAt(arriving, 11), ...quiet },
  alight: { ringing: false, board: "alight", ride: there, minutes: 1, pressStop: false, trouble: null, then: u4(8), question: null, chance: null },
  broken: { ringing: false, board: "broken", ride: re60(10, { cancelled: true, cancelReason: "trip" }), why: { k: "live.cancelled", v: { line: "RE60", stop: "Darmstadt Hauptbahnhof" } }, stay: null, first: null, cost: later, other },
  missed: { ringing: false, board: "missed", ride: re60(-4), early: false, cost: later, other },
  catchUp: { ringing: false, board: "catchUp", ride: tram8(-1), bus: bus(2), chance, safe: ride("t4", "4", 12, 28, { mode: "TRAM", headsign: "Kranichstein", from: "Luisenplatz" }), end: at(28), wait: tram8(14) },
  look: { ringing: false, board: "look", ride: looked, coming: true, inside: null, safe: ride("t4", "4", 12, 28, { mode: "TRAM", headsign: "Kranichstein", track: "4", trackPlanned: "4" }), end: at(28), other: null },
  past: { ringing: false, board: "past", ride: re60(-22), cost: { is: "later", n: 25, much: true }, other },
  lastWalk: { ringing: false, board: "lastWalk", to: "Dom/Römer", minutes: 4, meters: 290 },
  arrived: { ringing: false, board: "arrived", to: "Dom/Römer", planned: at(-3), end: at(0), later: 3, minutes: 46, stations: 7, changes: 1, claim: false },
};

/** What looks different from the plain case. */
export const SPECIAL: Record<string, LiveView> = {
  leaveNow: exampleView({ ...BOARDS.leave, until: { is: "now" } }),
  leaveInHours: exampleView({ ...BOARDS.leave, ride: re60(200), until: { is: "at", at: at(190) } }),
  leaveLateTrain: exampleView({ ...BOARDS.leave, ride: re60(16, { late: 5, track: "3", trackPlanned: "7" }) }, { last: at(240) }),
  headingWarn: exampleView({ ...BOARDS.heading, way: { is: "pace", i: 2, meters: 640, stop: "Darmstadt Hauptbahnhof" } }),
  headingNoGps: exampleView({ ...BOARDS.heading, way: { is: "noGps" } }, { sense: { icon: "still", text: "", how: "kein GPS, weiter nach Fahrplan", checked: "Vor 2 min geprüft" } }),
  headingRough: exampleView({ ...BOARDS.heading, ride: re60(8, { track: "", trackPlanned: "" }), way: { is: "place" } }),
  headingInBus: exampleView({ ...BOARDS.heading, way: { is: "toGo", meters: 1200, stop: LONG } }),
  headingBackup: exampleView(BOARDS.heading, { backup: { command: "backup", ride: ride("rb68", "RB68", 28, 49), later: 14, way: null } }),
  runOk: exampleView({ ...BOARDS.run, run: run({ i: 3, verdict: "ok", gap: null, kmh: 13, you: 14, done: 0.6, due: 0.5 }) }),
  runMinutesShort: exampleView({ ...BOARDS.run, run: run({ gap: 95 }) }),
  runNoNumber: exampleView({ ...BOARDS.run, run: run({ gap: null }) }),
  runGo: exampleView({ ...BOARDS.run, run: run({ verdict: "go", you: 0 }) }),
  runAway: exampleView({ ...BOARDS.run, run: run({ i: 1, verdict: "away", place: LONG, sign: "" }) }),
  runVague: exampleView({ ...BOARDS.run, run: run({ verdict: "", vague: true, you: null, gap: null }) }),
  runCant: exampleView({ ...BOARDS.run, run: run({ i: 1, verdict: "ok", norun: true }) }),
  calmNeedsRun: exampleView({ ...BOARDS.calm, needsRun: true }),
  calmLoading: exampleView({ ...BOARDS.calm, cost: null, other: { is: "loading" }, canTry: false }),
  waitingAhead: exampleView({ ...BOARDS.waiting, spot: { is: "ahead", meters: 250 } }),
  waitingGetOn: exampleView({ ...BOARDS.waiting, until: { is: "now" }, spot: { is: "getOn" } }),
  waitingBus: exampleView({ ...BOARDS.waiting, ride: bus(3), spot: { is: "road", to: "Anne-Frank-Straße" } }),
  waitingSplit: exampleView({ ...BOARDS.waiting, ride: re60(4, { track: "", trackPlanned: "" }), split: { at: "Hanau Hauptbahnhof", to: "Aschaffenburg Hauptbahnhof", others: ["Fulda"] } }),
  movedLeaving: exampleView({ ...BOARDS.moved, until: { is: "now" }, leaving: true }, { pocket: { big: "Gleis 3", sub: "Geh zu Gleis 3, nicht 7", mood: "track" } }),
  askLate: exampleView({ ...BOARDS.ask, ride: re60(-6, { late: 5 }), late: 5 }),
  askCatchUp: exampleView(BOARDS.waits, { backup: { command: "ahead", ride: bus(2), later: 0, way: chance } }),
  onboardLate: exampleView({ ...BOARDS.onboard, ride: lateTrain, minutes: 16 }),
  onboardLast: exampleView({ ...BOARDS.onboard, stops: 1, next: null, minutes: 7 }),
  onboardLastSoon: exampleView({ ...BOARDS.onboard, stops: 1, next: null, minutes: 4 }),
  onboardOffRoute: exampleView({ ...BOARDS.onboard, question: { is: "offRoute" } }),
  onboardSkipped: exampleView({ ...BOARDS.onboard, question: { is: "doubt", stop: "Erzhausen" } }),
  onboardEarly: exampleView({ ...BOARDS.onboard, question: { is: "doubt", stop: null } }),
  onboardAsk: exampleView({ ...BOARDS.onboard, question: { is: "ask" } }, { sense: { icon: "train", text: "Vermutlich in RE60", how: "Standort aus, weiter nach Fahrplan", checked: "Gerade geprüft, nur Fahrplanzeiten" } }),
  onboardChance: exampleView({ ...BOARDS.onboard, chance }),
  onboardTunnel: exampleView(BOARDS.onboard, { guess: LANGEN }),
  readyLast: exampleView({ ...BOARDS.ready, change: null }),
  readyRisk: exampleView({ ...BOARDS.ready, change: changeAt(arriving, 5, { track: "3", trackPlanned: "2" }, true) }),
  readyNoTrack: exampleView({ ...BOARDS.ready, change: changeAt(arriving, 11, { track: "", trackPlanned: "" }) }),
  readyBus: exampleView({ ...BOARDS.ready, ride: bus(-3, { to: LONG }), minutes: 1, pressStop: true, change: null }),
  readyRinging: exampleView(BOARDS.ready, { ringing: true, pocket: { big: "4 min", sub: "Mach dich bereit: Frankfurt (Main) Hauptbahnhof", mood: "ready" } }),
  alightNow: exampleView({ ...BOARDS.alight, minutes: 0, then: null }),
  alightRinging: exampleView({ ...BOARDS.alight, question: { is: "ask" } }, { ringing: true, pocket: { big: "Aussteigen", sub: "Frankfurt (Main) Hauptbahnhof", mood: "off" } }),
  alightTrouble: exampleView({ ...BOARDS.alight, trouble: { k: "live.cancelled", v: { line: "U4", stop: "" } }, then: null }),
  brokenChange: exampleView({ ...BOARDS.broken, ride: u4(13), why: { k: "b.changeBroken", v: { line: "U4" } }, stay: onTrain }),
  brokenLater: exampleView({ ...BOARDS.broken, ride: u4(40, { cancelled: true }), why: { k: "live.cancelled", v: { line: "U4", stop: "" } }, first: re60(16) }),
  brokenNothing: exampleView({ ...BOARDS.broken, cost: null, other: { is: "none", why: { k: "live.noOther" } } }),
  missedEarly: exampleView({ ...BOARDS.missed, early: true, cost: { is: "arrives", at: at(20) } }),
  missedOffline: exampleView({ ...BOARDS.missed, cost: null, other: { is: "none", why: { k: "err.offline" } } }),
  lookGone: exampleView({ ...BOARDS.look, ride: { ...looked, live: false, dep: at(-1) }, coming: false, inside: bus(-6) }),
  arrivedOnTime: exampleView({ ...BOARDS.arrived, planned: at(0), later: 0 }),
  arrivedEarly: exampleView({ ...BOARDS.arrived, planned: at(2), later: -2 }),
  arrivedClaim: exampleView({ ...BOARDS.arrived, to: LONG, planned: at(-65), later: 65, claim: true }),
};
/** Everything, by name: "board" for the plain ones. */
export const EXAMPLES: Record<string, LiveView> = { ...Object.fromEntries(Object.entries(BOARDS).map(([name, board]) => [name, exampleView(board)])), ...SPECIAL };
