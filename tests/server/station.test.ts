import { test } from "vitest";
import assert from "node:assert/strict";
import { UserError } from "../../server/messages.ts";
import { station } from "../../server/routes/station.ts";
import { boardFrom, platformOf } from "../../server/timetable/station.ts";
import type { StationKind } from "../../shared/contracts.ts";
import type { RawDeparture, RawStop } from "../../server/timetable/planner.ts";
import { fake } from "./help.ts";

const NOW = Date.now();
const at = (min: number) => new Date(Math.floor(NOW / 60000) * 60000 + min * 60000).toISOString();
/** One departure as the planner sends it. */
const dep = (tripId: string, displayName: string, min: number, { track, headsign = "Ziel", arr = min - 1, late = 0, place = {}, ...o }: Partial<Omit<RawDeparture, "place">> & { track?: string; arr?: number | null; late?: number; place?: Partial<RawStop> } = {}): RawDeparture => ({
  tripId, displayName, mode: "REGIONAL_RAIL", headsign, realTime: true, ...o,
  place: { name: "Test Hbf", stopId: "de-DELFI_de:1:1", lat: 50, lon: 8, departure: at(min + late), scheduledDeparture: at(min), ...(arr == null ? {} : { arrival: at(arr + late), scheduledArrival: at(arr) }), track, ...place },
});
async function withPlanner(reply: (url: URL) => unknown, run: (calls: string[]) => Promise<void>) {
  const real = globalThis.fetch, calls: string[] = [];
  globalThis.fetch = fake(async (url) => { calls.push(String(url)); return { ok: true, json: async () => reply(new URL(url)) }; });
  try { return await run(calls); } finally { globalThis.fetch = real; }
}

test("platform names: sections and words go, bus bays stay", () => {
  assert.deepEqual(platformOf("4 A-C"), { track: "4", section: "A-C" });
  assert.deepEqual(platformOf("Gleis 12"), { track: "12", section: "" });
  assert.equal(platformOf("4 Ost", "road").track, "4 Ost");
  assert.equal(platformOf("Pl. 5", "road").track, "5");
  assert.equal(platformOf(undefined).track, "");
});

test("the same train from two timetables: once, with its platform and its live times", () => {
  const { trains } = boardFrom([
    dep("a1", "RE60 (4673)", 10, { late: 4, headsign: "Frankfurt Hauptbahnhof" }),
    dep("b1", "RE60 (4673)", 10, { track: "7", realTime: false, headsign: "Frankfurt" }),
    dep("a2", "S6", 12, { headsign: "Groß-Karben" }), dep("b2", "S6", 12, { headsign: "Groß-Karben", track: "3" }),
  ], "rail", NOW);
  assert.deepEqual(trains.map((x) => [x.line, x.track, x.realTime]), [["S6", "3", true], ["RE60", "7", true]]); // by live departure
  assert.equal(trains[1].dep, at(14));
  assert.equal(trains[1].planned, at(10));
});

test("different trains stay apart: other number, direction, minute or platform", () => {
  const { trains } = boardFrom([
    dep("a", "RB1 (1)", 10), dep("b", "RB1 (2)", 10), dep("c", "S1", 5, { headsign: "A" }), dep("d", "S1", 5, { headsign: "B" }), dep("e", "S1", 6, { headsign: "A" }),
    dep("f", "S2", 5, { track: "1" }), dep("g", "S2", 5, { track: "2" }),
  ], "rail", NOW);
  assert.equal(trains.length, 7);
});

test("empty platforms stay, trains without a platform get none, later trains are left out", () => {
  const { platforms, trains } = boardFrom([
    dep("a", "ICE 1", 5, { track: "10" }), dep("b", "RE1", 6), dep("c", "RE2", 50, { track: "2 A-C" }), dep("gone", "RE3", -3, { track: "4" }),
  ], "rail", NOW);
  assert.deepEqual(platforms, ["2", "4", "10"]);
  assert.deepEqual(trains.map((x) => [x.line, x.track]), [["ICE 1", "10"], ["RE1", ""]]);
});

test("cancelled trains stay and are marked; a train without an arrival starts here", () => {
  const { trains } = boardFrom([dep("a", "RB10", 5, { tripCancelled: true }), dep("b", "RE5", 8, { arr: null })], "rail", NOW);
  assert.deepEqual(trains.map((x) => [x.cancelled, x.starts, x.arr === null]), [[true, false, false], [false, true, true]]);
});

test("asking again: one request for everybody, platforms are remembered", async () => {
  let stopTimes = [dep("a", "ICE 1", 5, { track: "8" })];
  await withPlanner(() => ({ stopTimes }), async (calls: string[]) => {
    const ask = (kind?: StationKind) => station({ stopId: "de-DELFI_de:7:7:1:1", kind });
    const [a, b] = await Promise.all([ask(), ask()]);
    assert.equal(a, b);
    assert.equal(calls.length, 2); // departures, and arrivals for trains that end here
    assert.match(calls[0], /stopId=de-DELFI_de%3A7%3A7&/); // the whole station, not one platform
    assert.match(calls[0], /mode=HIGHSPEED_RAIL,/);
    await ask("road");
    assert.equal(calls.length, 3);
    assert.match(calls[2], /mode=SUBWAY,TRAM,BUS/);

    const realNow = Date.now;
    Date.now = () => realNow() + 20_000;
    try {
      stopTimes = [dep("b", "ICE 2", 9, { track: "3" })];
      assert.deepEqual((await ask()).platforms, ["3", "8"]);
      assert.equal(calls.length, 5);
    } finally { Date.now = realNow; }
  });
});

test("a failed request is not remembered", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = fake(async () => ({ ok: false, status: 503 }));
  try { await assert.rejects(station({ stopId: "x_1" })); } finally { globalThis.fetch = real; }
  await withPlanner(() => ({ stopTimes: [dep("a", "RE1", 5)] }), async () => assert.equal((await station({ stopId: "x_1" })).trains.length, 1));
});

test("by name and by position: the station with trains, not the bus stop in front of it", async () => {
  const stops = [{ id: "de-DELFI_de:9:1:1", score: 5, modes: ["BUS", "TRAM", "SUBWAY"] }, { id: "de-DELFI_de:9:2:1", score: 90, modes: ["REGIONAL_RAIL"] }];
  const reply = (url: URL) => (url.pathname.endsWith("/reverse-geocode") ? stops
    : url.pathname.endsWith("/geocode") ? [{ type: "PLACE", name: "München", lat: 48.13, lon: 11.57 }, { type: "STOP", name: "München Hbf", lat: 48.14, lon: 11.56 }]
    : { stopTimes: [dep("a", "RE1", 5)] });
  await withPlanner(reply, async (calls: string[]) => {
    assert.equal((await station({ name: "München" })).id, "de-DELFI_de:9:2");
    assert.ok(calls.some((c: string) => /place=48\.14,11\.56/.test(c)));
    assert.equal((await station({ lat: 50.5, lon: 8.5 })).id, "de-DELFI_de:9:2");
  });
});

test("nothing running is an answer; bad input is a clear error", async () => {
  await withPlanner(() => ({ stopTimes: [], place: { name: "Dorf", lat: 50, lon: 8 } }), async () => {
    const quiet = await station({ stopId: "de-DELFI_de:3:3" });
    assert.deepEqual([quiet.stop, quiet.trains, quiet.platforms], ["Dorf", [], []]);
  });
  await withPlanner(() => { throw new Error("must not be asked"); }, async (calls: string[]) => {
    for (const bad of [{}, { stopId: 5 }, { lat: "50", lon: 8 }, { lat: 500, lon: 8 }, { name: "" }, { name: "x".repeat(101) }]) await assert.rejects(station(bad), UserError);
    assert.equal(calls.length, 0);
  });
});

test("a typed name never leads to another town", async () => {
  const at = { "Koeln": [{ type: "PLACE", name: "Aeroporto di Colonia Koeln", lat: 50.87, lon: 7.14 }], "Köln": [{ type: "STOP", name: "Köln Hbf", lat: 50.94, lon: 6.96 }],
    Soest: [{ type: "STOP", name: "Soest", lat: 51.58, lon: 8.1 }], "Söst": [{ type: "STOP", name: "Šoštanj", lat: 46.38, lon: 15.05 }] };
  const reply = (url: URL) => (url.pathname.endsWith("/reverse-geocode") ? [{ id: "de-DELFI_de:9:2:1", score: 1, modes: ["REGIONAL_RAIL"] }]
    : url.pathname.endsWith("/geocode") ? at[url.searchParams.get("text") as keyof typeof at] || [] : { stopTimes: [dep("a", "RE1", 5)] });
  await withPlanner(reply, async (calls: string[]) => {
    await station({ name: "Koeln" });
    assert.ok(calls.some((c: string) => c.includes("place=50.94,6.96")));
    await station({ name: "Soest" });
    assert.ok(calls.some((c: string) => c.includes("place=51.58,8.1")) && !calls.some((c: string) => c.includes("place=46.38")));
  });
});

test("a running replacement is not hidden by the cancelled bus; one train known by its number is", () => {
  const { trains } = boardFrom([dep("plan", "10", 5, { tripCancelled: true }), dep("extra", "10", 5), dep("a", "RB1 (7)", 6, { tripCancelled: true }), dep("b", "RB1 (7)", 6)], "road", NOW);
  assert.deepEqual(trains.map((x) => [x.line, x.cancelled]), [["10", true], ["10", false], ["RB1", true]]);
});

test("a train that ends here is on its platform, with where it comes from", async () => {
  const ending = dep("e", "RE50 (1)", 4, { track: "6", tripFrom: { name: "Bamberg" }, place: { departure: undefined, scheduledDeparture: undefined } });
  const reply = (url: URL) => ({ stopTimes: url.searchParams.get("arriveBy") ? [ending, dep("a", "ICE 1", 5)] : [dep("a", "ICE 1", 5, { track: "7" }), null] });
  await withPlanner(reply, async () => {
    const { trains, platforms } = await station({ stopId: "de-DELFI_de:8:8" });
    assert.deepEqual(trains.map((x) => [x.line, x.track, x.ends, x.from]), [["RE50", "6", true, "Bamberg"], ["ICE 1", "7", false, ""]]);
    assert.deepEqual(platforms, ["6", "7"]);
  });
});

test("only bus stops around you: the nearest station with trains", async () => {
  const reply = (url: URL) => (url.pathname.endsWith("/reverse-geocode") ? [{ id: "de-DELFI_de:5:1:1", score: 5, modes: ["BUS"] }]
    : url.pathname.endsWith("/stops") ? [{ stopId: "de-DELFI_de:5:9", lat: 50.03, lon: 8, modes: ["REGIONAL_RAIL"] }, { stopId: "de-DELFI_de:5:8", lat: 50.01, lon: 8, modes: ["REGIONAL_RAIL"] }, { stopId: "de-DELFI_de:5:7", lat: 50, lon: 8, modes: ["BUS"] }]
    : { stopTimes: [dep("a", "RE1", 5)] });
  await withPlanner(reply, async () => assert.equal((await station({ lat: 50, lon: 8.001 })).id, "de-DELFI_de:5:8"));
});
