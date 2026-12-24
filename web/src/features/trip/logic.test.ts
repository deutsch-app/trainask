// The old tests of tests/trip.test.js that belong to the trip screen, with the same cases (walks and "when to go": core/trip.test.ts).

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Leg, Ride, Trip, Walk } from "../../../../shared/contracts.ts";
import { query } from "../../../../shared/fixtures/answers.ts";
import { ride as aRide, walk as aWalk } from "../../../../shared/fixtures/build.ts";
import { fakeServer } from "../../../../shared/fixtures/fetch.ts";
import { setClock } from "../../core/clock.ts";
import { t } from "../../core/i18n/index.ts";
import { loadIfMissed, missedLine, missedText, tightChanges, useMissed, wayOn } from "./ifMissed.ts";
import { arrivalText } from "./share.ts";
import { loadSplits, splitOf, useSplits } from "./splits.ts";

const T = (hhmm: string) => `2026-12-28T${hhmm}:00Z`;
const ride = (tripId: string, line: string, dep: string, arr: string, o: Partial<Ride> = {}): Ride => ({ ...aRide(tripId, line, 0, 1), from: "A", to: "B", dep: T(dep), depPlanned: T(dep), arr: T(arr), arrPlanned: T(arr), ...o });
const walk = (minutes: number, o: Partial<Walk> = {}): Walk => ({ ...aWalk(minutes, 0), ...o });
const trip = (...legs: Leg[]): Trip => ({ start: legs[0]!.dep, end: legs.at(-1)!.arr, minutes: 0, transfers: 0, legs });
const yes = () => true;

beforeEach(() => { setClock({ at: Date.parse(T("07:00")), rate: 0 }); useMissed.setState({ known: {} }); useSplits.setState({ known: {} }); });
afterEach(() => { vi.unstubAllGlobals(); });

test("missed a change: the tightest ones that still work", () => {
  const legs = [ride("1", "RE1", "08:00", "08:20"), walk(3), ride("2", "RE2", "08:30", "08:40"), ride("3", "RE3", "08:41", "09:00"), ride("4", "RE4", "09:20", "09:30"), ride("5", "RE5", "09:33", "09:40")] as const;
  expect(tightChanges([...legs])).toEqual([3, 5]);                                  // 1 and 3 min; not the one with 7, nor the one with 20
  expect(tightChanges([legs[0], walk(12), legs[2]])).toEqual([]);                   // broken already: the live check says so
  expect(tightChanges([legs[0], walk(3), { ...legs[2], cancelled: true }])).toEqual([]);
  expect(tightChanges([{ ...legs[0], cancelled: true }, walk(3), legs[2]])).toEqual([]);
});

test("missed a change: the next trip that runs, without the missed ride", () => {
  const missed = ride("m", "RB82", "22:45", "23:45");
  const trips = [
    trip(ride("m", "RB82", "22:46", "23:46")),                                      // the one you missed, late
    trip(ride("other", "RB82", "22:45", "23:45")),                                  // the same one under another id
    { ...trip(ride("c", "RB82", "23:10", "23:59")), cancelled: true },
    trip(ride("d", "RB82", "23:11", "23:59", { cancelled: true })),
    trip(walk(9, { dep: T("22:50"), arr: T("22:59") })),
    trip(walk(2), ride("n", "RB81", "23:20", "23:55")),
  ];
  expect(wayOn(trips, missed)).toEqual({ dep: T("23:20"), line: "RB81", end: T("23:55") });
  expect(wayOn(trips.slice(0, 5), missed)).toBe(null);
});

test("missed a change: what is said, and from an hour on in red", () => {
  const missed = ride("m", "RB82", "18:00", "19:00"), say = (dep: string, end: string) => missedText({ dep: T(dep), line: "RB81", end: T(end) }, missed, T("19:00"));
  const next = (time: string, n: string) => t("im.next", { time, line: "RB81", n });
  expect(say("18:20", "19:25")).toEqual({ text: next("19:20", "25 min"), bad: false }); // clock times in Germany
  expect(say("18:59", "19:59")).toEqual({ text: next("19:59", "59 min"), bad: false });
  expect(say("19:00", "20:12")).toEqual({ text: next("20:00", "1 h 12 min"), bad: true });
  expect(say("18:05", "18:58")).toEqual({ text: t("im.same", { time: "19:05", line: "RB81" }), bad: false });
  expect(say("21:00", "22:00").text).toBe(next("22:00", "3 h 0 min"));
  expect(say("21:01", "22:01")).toEqual({ text: t("im.long", { time: "22:01", line: "RB81" }), bad: true });
});

const tight = trip(ride("1", "RE1", "08:00", "08:20", { toPos: [50, 8] }), ride("2", "RE2", "08:23", "08:40", { from: "Gießen Hauptbahnhof" }));
const wayAt = (dep: string) => ({ trips: [trip(ride("n", "RB9", dep, "09:30"))], cancelledDepartures: [], checked: T("07:00") });

test("missed a change: asked once, for the same destination, a minute after the missed ride", async () => {
  const server = fakeServer({ "/api/refresh": wayAt("09:00") });
  vi.stubGlobal("fetch", server.fetch);
  await Promise.all([loadIfMissed(tight, query, yes), loadIfMissed(tight, query, yes)]);
  expect(server.asked("/api/refresh")).toEqual([{ from: { name: "Gießen Hbf", place: "50,8" }, to: query.to, prefer: null, dticket: false, arriveBy: false, show: 2, gone: false, time: "2026-12-28T08:24:00.000Z", lang: "de" }]);
  const { known } = useMissed.getState();
  expect(missedLine(known, tight.legs, 1, query)).toEqual({ text: t("im.next", { time: "10:00", line: "RB9", n: "50 min" }), bad: false });
  expect(missedLine(known, tight.legs, 1, { ...query, to: { name: "X", place: "1,2" } })).toBe(null); // that was for another destination
  expect(missedLine(known, tight.legs, 0, query)).toBe(null);
});

test("missed a change: a failure says nothing and is asked again; not for the past, not without a connection", async () => {
  const server = fakeServer({ "/api/refresh": (_, nth) => (nth === 1 ? "garbage" : wayAt("09:00")) });
  vi.stubGlobal("fetch", server.fetch);
  await loadIfMissed(tight, query, yes);
  expect(useMissed.getState().known).toEqual({});
  await loadIfMissed(tight, query, () => false);
  await loadIfMissed(tight, null, yes);
  expect(server.calls).toHaveLength(1);
  await loadIfMissed(tight, query, yes);
  expect(server.calls).toHaveLength(2);
  useMissed.setState({ known: {} });
  setClock({ at: Date.parse(T("08:30")), rate: 0 });
  await loadIfMissed(tight, query, yes);
  expect(server.calls).toHaveLength(2);
  setClock({ at: Date.parse(T("07:00")), rate: 0 });
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  await loadIfMissed(tight, query, yes);
  expect(server.calls).toHaveLength(2);
  vi.restoreAllMocks();
});

test("divided trains: at most three rides, never a bus, each once, and the trip itself isn't touched", async () => {
  const split = { at: "Neufahrn", to: "Flughafen", others: ["Freising"] }, server = fakeServer({ "/api/split": (b) => ({ split: b.tripId === "d2" ? split : null }) });
  vi.stubGlobal("fetch", server.fetch);
  const x = trip(ride("bus", "H", "08:00", "08:10", { mode: "BUS" }), ride("d1", "S1", "08:12", "08:20", { mode: "SUBURBAN" }), ride("d2", "ICE 1", "08:30", "08:40", { mode: "HIGHSPEED_RAIL" }), ride("d3", "RE3", "08:50", "09:00"), ride("d4", "RE4", "09:10", "09:20"));
  const before = structuredClone(x);
  await loadSplits(x, yes);
  await loadSplits(x, yes);
  expect(server.asked("/api/split").map((b) => b.tripId)).toEqual(["d1", "d2", "d3"]);
  expect(x).toEqual(before);
  const late = { ...(x.legs[2] as Ride), dep: T("08:35") }; // newer times: still the same ride
  expect(splitOf(useSplits.getState().known, late)).toEqual(split);
  expect(splitOf(useSplits.getState().known, x.legs[1] as Ride)).toBe(null);
});

test("sharing: where to and when, how late, nothing else", () => {
  const late = trip(ride("1", "RE1", "08:00", "08:25", { arrPlanned: T("08:20"), to: "Gießen" }));
  expect(arrivalText(late)).toBe("Ich komme voraussichtlich um 09:25 an: Gießen. (aktuell 5 min später)");
  expect(arrivalText(trip(ride("1", "RE1", "08:00", "08:18", { arrPlanned: T("08:20"), to: "Gießen" })))).toBe("Ich komme voraussichtlich um 09:18 an: Gießen.");
  expect(arrivalText(trip(walk(5, { arr: T("08:05"), to: "END" })))).toContain(t("map.dest"));
  expect(arrivalText(trip(walk(5, { arr: T("08:05"), to: "END" })), "Gießen")).toContain("an: Gießen.");
});
