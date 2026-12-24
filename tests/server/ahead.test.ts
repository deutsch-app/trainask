// "Catch it ahead": tram 8 left without you, bus H reaches the square before it leaves there. Or doesn't.
import { test } from "vitest";
import assert from "node:assert/strict";
import { ahead } from "../../server/routes/ahead.ts";
import { switchTo } from "../../server/routes/switch.ts";
import { chances } from "../../server/timetable/ahead.ts";
import type { AheadQuestion } from "../../server/timetable/ahead.ts";
import type { RawDeparture, RawStop } from "../../server/timetable/planner.ts";
import { fake } from "./help.ts";

const MIN = 60_000, NOW = Math.floor(Date.now() / MIN) * MIN, iso = (min: number) => new Date(NOW + min * MIN).toISOString();
const id = (stop: string, platform = 1) => `de-DELFI_de:06411:${stop}:${platform}:${platform}`;
type Run = RawDeparture & { tripId: string; nextStops: RawStop[] };
/** A stop at `min`, `late` minutes late. */
const at = (stop: string, min: number, { late = 0, live = true, platform = 1, lat = 49.87, ...o }: { late?: number; live?: boolean; platform?: number } & Partial<RawStop> = {}): RawStop => ({ name: stop, stopId: id(stop, platform), lat, lon: 8.65, arrival: iso(min + late), departure: iso(min + late), scheduledArrival: iso(min), scheduledDeparture: iso(min),
  departureTimestampReason: live ? "PREDICTED" : "NO_RT_DATA", track: String(platform), ...o });
const run = (tripId: string, mode: string, live: boolean, [place, ...nextStops]: RawStop[], o: Partial<RawDeparture> = {}): Run => ({ tripId, mode, displayName: tripId.split("-")[0], headsign: `to ${nextStops.at(-1)!.name}`, realTime: live, place, nextStops, ...o });
/** The 8 left your stop 1 minute ago, on time; from the square on it is `late` minutes late. */
const eight = (late: number, live = true) => run("8-a", "TRAM", live, [at("start", -1, { live }), at("square", 2, { late, live, platform: 4 }), at("goal", 5, { late, live })]);
const bus = (dep = 2, arr = 4, o: Partial<RawDeparture> = {}) => run("H-a", "BUS", false, [at("start", dep, { live: false, platform: 2 }), at("square", arr, { live: false }), at("far", arr + 5, { live: false })], o);
const four = run("4-a", "TRAM", true, [at("start", 9), at("square", 12, { platform: 4 }), at("goal", 15)]);
const q = { now: NOW, goals: [{ stopId: id("goal"), rest: 10 }], end: NOW + 25 * MIN, missed: "8-a" };
const best = (list: Run[], o: Partial<AheadQuestion> = {}) => chances(list, { ...q, ...o }).catches[0];

test("the late 8 can be caught at the square, on time it can't", () => {
  const c = best([eight(3), bus(), four]);
  assert.deepEqual([c.V.tripId, c.x.name, c.spare, c.known], ["H-a", "square", 1, true]);
  assert.equal(c.end, NOW + 18 * MIN);
  assert.ok(best([eight(2), bus(), four]), "the same minute");
  for (const late of [0, 1]) assert.equal(best([eight(late), bus(), four]), undefined, `${late} min late`);
});

test("never offered: cancelled, too late to board, a long way across the station, no gain, or it comes to you anyway", () => {
  assert.equal(best([{ ...eight(3), cancelled: true }, bus(), four]), undefined);
  assert.equal(best([eight(3), bus(2, 4, { tripCancelled: true }), four]), undefined);
  assert.equal(best([eight(3), bus(0, 4), four]), undefined, "the bus leaves this minute");
  assert.equal(best([eight(3), bus(), four], { walk: 180 }), undefined, "you're 3 minutes away");
  const far = eight(5); far.nextStops[0].lat += 0.004;
  assert.equal(best([far, bus(), four]), undefined, "450 m between the platforms");
  assert.equal(best([eight(3), bus(), four], { end: NOW + 19 * MIN }), undefined, "one minute earlier isn't worth it");
  const comes = eight(4); comes.place = at("start", -1, { late: 4 });
  assert.equal(best([comes, bus(), four]), undefined, "late at your own stop, too");
  const skips = eight(3); skips.nextStops[0].cancelled = true;
  assert.equal(best([skips, bus(), four]), undefined);
});

test("without live data only the one you say you missed counts; with 'more time' only a relaxed change", () => {
  assert.equal(best([eight(0, false), bus(), four]).known, false);
  assert.equal(best([eight(0, false), bus(), four], { missed: null }), undefined);
  assert.ok(best([eight(3), bus(), four], { missed: null }), "live: found by itself");
  assert.equal(best([eight(3), bus(), four], { slow: true }), undefined);
  assert.ok(best([eight(7), bus(), four], { slow: true }));
});

test("'may still be there': due or just gone at your stop, not in the list yet, and only if you're there", () => {
  const here = (o: Partial<AheadQuestion> = {}, live = false) => chances([eight(0, live), bus(), four], { ...q, missed: null, ...o }).here.map((x) => x.s.tripId);
  assert.deepEqual(here(), ["8-a"]);
  assert.deepEqual(here({ walk: 300 }), []);
  assert.deepEqual(here({ skip: ["8-a"] }), []);
  assert.deepEqual(here({ now: NOW + 5 * MIN }), []);
  assert.deepEqual(here({ now: NOW + 2 * MIN }, true), [], "live data says it's gone");
});

/** A planner that answers from these runs; onward: trips from the square, as [line, departure, arrival at the destination]. */
async function withPlanner(list: Run[], onward: [string, number, number][], job: (asked: string[]) => Promise<void>, { foot = null }: { foot?: number | null } = {}) {
  const real = globalThis.fetch, asked: string[] = [];
  const leg = (s: Run) => ({ mode: s.mode, tripId: s.tripId, displayName: s.displayName, headsign: s.headsign, realTime: s.realTime, from: s.place, to: s.nextStops.at(-1), intermediateStops: s.nextStops.slice(0, -1), startTime: s.place.departure, endTime: s.nextStops.at(-1)!.arrival });
  const trip = ([line, dep, arr]: [string, number, number]) => { const s = run(line, "TRAM", true, [at("square", dep, { platform: 4 }), at("goal", dep + 3)]), l = leg(s); return { startTime: iso(dep), endTime: iso(arr), duration: (arr - dep) * 60, legs: [l, { mode: "WALK", from: s.nextStops[0], to: { name: "END", lat: 49.88, lon: 8.64 }, startTime: iso(dep + 3), endTime: iso(arr), duration: (arr - dep - 3) * 60 }] }; };
  globalThis.fetch = fake(async (url) => {
    const u = new URL(url), g = (k: string) => u.searchParams.get(k);
    asked.push(u.pathname);
    const o = u.pathname.endsWith("stoptimes") ? { stopTimes: list } : u.pathname.endsWith("trip") ? { legs: list.filter((s: Run) => s.tripId === g("tripId")).map(leg) }
      : { itineraries: onward.map(trip), direct: foot ? [{ startTime: g("time"), endTime: new Date(Date.parse(g("time")!) + foot * MIN).toISOString(), duration: foot * 60, legs: [{ mode: "WALK", from: { name: "START" }, to: { name: "END" }, duration: foot * 60 }] }] : [] };
    return { ok: true, json: async () => structuredClone(o) };
  });
  try { return await job(asked); } finally { globalThis.fetch = real; }
}
let stops = 0;
const body = (o = {}) => ({ stopId: `${id("start")}:x${stops++}`, missed: "8-a", goals: [{ stopId: id("goal"), rest: 10 }], end: iso(25), to: { name: "Gym", place: "49.88,8.64" }, ...o });

test("/api/ahead hands out the safe trip with the 8 as a chance on top", () => withPlanner([eight(3), bus(), four], [["8-a", 5, 18], ["4-a", 12, 25]], async (asked: string[]) => {
  const { way } = await ahead(body());
  assert.ok(way?.chance);
  assert.deepEqual(way.legs.map((l) => l.line), ["H", "4", "WALK"], "the 8 itself is never planned");
  assert.equal(way.end, iso(25), "the arrival shown is the safe one");
  assert.deepEqual([way.chance.line, way.chance.stop, way.chance.live, way.chance.with, way.chance.end, way.chance.goalId], ["8", "square", true, "H-a", iso(18), id("goal")]);
  assert.equal(asked.length, 3, asked.join());
}));

test("the safe way is safe: 2 minutes to change platforms, 5 with 'more time'", async () => {
  const rides = (dep: number): [string, number, number][] => [["3-a", dep, 17], ["4-a", 12, 25]];
  await withPlanner([eight(3), bus(), four], rides(4), async () => assert.equal((await ahead(body())).way?.legs[1].line, "4", "leaves the minute you arrive"));
  await withPlanner([eight(3), bus(), four], rides(6), async () => assert.equal((await ahead(body())).way?.legs[1].line, "3"));
  await withPlanner([eight(7), bus(), four], rides(8), async () => assert.equal((await ahead(body({ moreTime: true }))).way?.legs[1].line, "4"));
});

test("/api/ahead says nothing if the way on costs more than waiting, if there is none, or if the question is broken", async () => {
  await withPlanner([eight(3), bus(), four], [["4-a", 14, 27]], async () => assert.equal((await ahead(body())).way, null));
  await withPlanner([eight(3), bus(), four], [], async () => assert.equal((await ahead(body())).way, null));
  await withPlanner([], [], async (asked: string[]) => {
    for (const x of [{}, { stopId: 5 }, body({ end: iso(-5) }), body({ goals: "x" }), body({ to: null })]) assert.deepEqual(await ahead(x), { way: null, here: [] });
    assert.equal(asked.length, 0);
  });
  const real = globalThis.fetch;
  globalThis.fetch = fake(async () => { throw new Error("down"); });
  try { assert.deepEqual(await ahead(body()), { way: null, here: [] }); } finally { globalThis.fetch = real; }
});

test("Deutschlandticket: no long-distance train as the one to catch or to overtake with", () => withPlanner([eight(3), { ...bus(), mode: "HIGHSPEED_RAIL" }, four], [["4-a", 12, 25]], async () => {
  assert.equal((await ahead(body({ dticket: true }))).way, null);
  assert.ok((await ahead(body())).way);
}));

test("in another vehicle: from a stop near the goal you walk, you don't wait for a bus", () => withPlanner([{ ...eight(0), tripId: "8-b" }], [["9-a", 20, 30]], async () => {
  const { trips } = await switchTo({ tripId: "8-b", stopId: id("start"), dep: iso(-1), to: { name: "Gym", place: "49.88,8.64" } });
  assert.deepEqual(trips[0].legs.map((l) => l.line), ["8", "WALK"]);
}, { foot: 11 }));

test("in another vehicle: a long walk that saves a minute doesn't win", () => withPlanner([{ ...eight(0), tripId: "8-c" }], [["9-a", 7, 17]], async () => {
  const { trips } = await switchTo({ tripId: "8-c", stopId: id("start"), dep: iso(-1), to: { name: "Gym", place: "49.88,8.64" } });
  assert.deepEqual(trips[0].legs.map((l) => l.line), ["8", "9", "WALK"], "19 minutes on foot from the goal would be there at 24, from the square at 21");
}, { foot: 19 }));
