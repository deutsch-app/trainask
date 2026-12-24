import { beforeEach, expect, test } from "vitest";
import type { Leg, StatusFound, Trip } from "../../../shared/contracts.ts";
import { chanceTrip, directTrip, normalTrip, query } from "../../../shared/fixtures/answers.ts";
import { at, NOW, ride, stop, trip, walk } from "../../../shared/fixtures/build.ts";
import { chanceChecked, chanceNow, chanceRide, hopeFor, listQuestion } from "./chance.ts";
import { setClock } from "./clock.ts";
import { backupTrip, brokenRide, measured, retime, withHead } from "./moving.ts";
import { changePace, NO_SPEED, paceFor, trackSpeed } from "./pace.ts";
import type { Where } from "./where.ts";

beforeEach(() => setClock({ at: NOW, rate: 0 }));
const here = (o: Partial<Where>): Where => ({ state: "onboard", li: 0, sure: true, ask: null, ...o });

/** RE60 to B (arrives +20), 2 min walk, S8 at +gap. */
const tripAt = (gap = 26): Trip => trip([ride("one", "RE60", 0, 20, { stops: [stop("X", 6), stop("Y", 12)] }), walk(2, 20, { meters: 120 }), ride("two", "S8", gap, gap + 10)]);

test("measured delay: later stops, arrival, walk and end move; the ride keeps its server times", () => {
  const x = tripAt(), where = here({ lag: 3, next: { name: "Y", time: at(12) } }), m = measured(x, where, false), first = m.legs[0]!;
  expect(first.stops.map((s) => s.time)).toEqual([at(6), at(15)]);
  expect([first.arr, (first as { measured?: number }).measured, m.legs[1]!.dep, m.legs[2]!.dep]).toEqual([at(23), 3, at(23), at(26)]);
  expect(x.legs[0]!.arr).toBe(at(20));
  expect(measured(x, where, false)).toBe(m); // every second: no new work
  expect(measured(x, { ...where, lag: null }, false)).toBe(x);
});
test("a change that only breaks by the measured delay is at risk, not broken", () => {
  const x = tripAt(), where = here({ lag: 8, next: null }), m = measured(x, where, false);
  expect((m.legs[2] as { risk?: boolean }).risk).toBe(true);
  expect(brokenRide(m, where, false)).toBe(-1);
  expect(m.end).toBe(x.end);
});
test("on top of the server's delay: `measured` is the whole delay", () => {
  const x = tripAt();
  x.legs[0]!.arr = at(24);
  expect((measured(x, here({ lag: 2, next: null }), false).legs[0] as { measured?: number }).measured).toBe(6);
});
test("where a trip breaks: a cancelled ride, a change that fails, not the one you're in", () => {
  expect(brokenRide(tripAt(21), null, false)).toBe(2);
  const x = tripAt();
  x.legs[0]!.cancelled = true;
  expect([brokenRide(x, null, false), brokenRide(x, here({}), false)]).toEqual([0, -1]);
  expect(brokenRide(x, here({ offRoute: true, stopsLeft: 0 }), false)).toBe(0); // carried past your stop
});
test("new times: walks follow their ride, the first walk its train", () => {
  const legs = normalTrip.legs.map((l) => (l.tripId === "re60" ? { ...l, dep: at(20), arr: at(40) } : l)), x = retime(normalTrip, legs);
  expect([x.start, x.legs[0]!.arr, x.legs[2]!.dep, x.legs[2]!.arr]).toEqual([at(14), at(20), at(40), at(44)]);
  expect(normalTrip.start).toBe(at(8));
});
test("kept rides and a new rest; the next connection if you miss it", () => {
  const x = withHead([ride("h", "H", 3, 8)], directTrip);
  expect([x.start, x.minutes, x.transfers]).toEqual([at(3), 46, 1]);
  expect(backupTrip([normalTrip, directTrip, chanceTrip], 0)).toEqual({ trip: directTrip, i: 1, later: -1 });
  expect(backupTrip([directTrip], 0)).toBeNull();
});

// ---- pace ----
test("a change of 2, 6 and 20 minutes: the pace shown before you arrive", () => {
  const legs = (min: number): Leg[] => [ride("A", "A", 0, 20, { toLevel: 0 }), walk(3, 20, { meters: 200 }), ride("B", "B", 20 + min, 50, { fromLevel: 1 })];
  expect([2, 6, 20].map((m) => changePace(legs(m), 2, false)?.key)).toEqual(["run", "easy", "easy"]);
  expect(changePace(legs(6), 2, false)?.floors).toBe(1);
  expect(changePace(legs(6), 0, false)).toBeNull();
});
test("more time: slower paces, and never a jog or a run", () => {
  for (let m = 20; m < 1500; m += 20) expect(["easy", "fast", "no"]).toContain(paceFor(m, 200, true).key);
});
test("your speed: smoothed, measured if the phone says nothing, a train is no walk", () => {
  const a = trackSpeed(NO_SPEED, { lat: 50, lon: 8, t: 0 }, null), b = trackSpeed(a, { lat: 50.0001, lon: 8, t: 10_000 }, null);
  expect(a.walking).toBeNull();
  expect(b.walking).toBeCloseTo(1.11, 1);
  const train = trackSpeed(b, { lat: 50.01, lon: 8, t: 20_000 }, 40);
  expect([train.walking, Math.round(train.moving!)]).toEqual([b.walking, 17]);
});

// ---- the chance to catch it further on ----
test("the chance: on the way there, then look for it, then over", () => {
  const riding = here({}), change = here({ state: "atStop", li: 1 });
  expect(chanceNow(chanceTrip, riding, NOW)).toMatchObject({ where: "riding" });
  expect(chanceNow(chanceTrip, { ...riding, offRoute: true }, NOW)).toBeNull();
  setClock({ at: Date.parse(at(9)), rate: 0 });
  expect(chanceNow(chanceTrip, change, NOW)).toMatchObject({ where: "there", li: 1 });
  expect(chanceNow(chanceTrip, riding, null)).toMatchObject({ where: "there", li: 1 }); // no location: half a minute after the arrival it asks anyway
  setClock({ at: Date.parse(at(11)), rate: 0 });
  expect(chanceNow(chanceTrip, change, NOW)).toBeNull();
  expect(chanceNow(normalTrip, riding, NOW)).toBeNull();
});
test("the chance: two looks that say 'gone' end it, one doesn't, and the old trip stays as it was", () => {
  const c = chanceTrip.chance!, look = (o: Partial<StatusFound> = {}): StatusFound => ({ tripId: c.tripId, found: true, cancelled: false, cancelReason: null, realTime: true, dep: c.dep, depPlanned: c.depPlanned, arr: at(20), arrPlanned: at(20), track: "", trackPlanned: "", toTrack: "", stops: [], ...o });
  expect(chanceRide(chanceTrip)).toEqual({ tripId: "t8", fromStopId: c.stopId, toStopId: c.goalId, depPlanned: c.depPlanned });
  expect(chanceChecked(chanceTrip, look())).toBe(chanceTrip);
  expect(chanceChecked(chanceTrip, look({ dep: at(10) })).chance).toMatchObject({ dep: at(10), end: at(25), track: "4" });
  const once = chanceChecked(chanceTrip, look({ dep: at(5) })), twice = chanceChecked(once, look({ dep: at(5) }));
  expect([once.chance?.off, twice.chance?.off, chanceTrip.chance?.gone]).toEqual([undefined, true, undefined]);
  expect(chanceRide(twice)).toBeNull();
  expect(chanceChecked(chanceTrip, look({ cancelled: true })).chance?.off).toBe(true);
});
test("a change that just fails is worth a look, one that is long gone isn't", () => {
  expect(hopeFor(tripAt(20), 2, 0)).toMatchObject({ tripId: "two", with: "one", spare: -2 });
  expect(hopeFor(tripAt(19), 2, 0)).toBeNull();
});
test("asking for chances: only for 'now', and from the stop most connections start at", () => {
  expect(listQuestion([normalTrip, directTrip], query)).toEqual({ stopId: "de:06411:4734:1", goals: [{ stopId: "de:06412:10:1", rest: null }], walk: 0, end: directTrip.end, skip: ["re60", "rb68"], to: query.to });
  expect(listQuestion([normalTrip], { ...query, time: at(3) })).toBeNull();
  expect(listQuestion([normalTrip], { ...query, arriveBy: true })).toBeNull();
  expect(listQuestion([chanceTrip], query)).toBeNull();
});
