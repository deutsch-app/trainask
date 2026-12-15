import { test } from "node:test";
import assert from "node:assert/strict";
import { whereAmI, metersToPath, nextStop } from "../public/js/tracker.js";

// A train from Darmstadt Hbf to Frankfurt Hbf (about 26 km, straight line for the test), 20 minutes.
const A = [49.8728, 8.6293], B = [50.1071, 8.6625];
const at = (f) => ({ lat: A[0] + (B[0] - A[0]) * f, lon: A[1] + (B[1] - A[1]) * f }); // f of the way along
const path = Array.from({ length: 11 }, (_, i) => [A[0] + (B[0] - A[0]) * i / 10, A[1] + (B[1] - A[1]) * i / 10]);
const T0 = Date.parse("2026-12-15T10:00:00Z");
const iso = (min) => new Date(T0 + min * 60000).toISOString();
const ride = {
  mode: "REGIONAL_RAIL", line: "RE60", fromPos: A, toPos: B, dep: iso(0), arr: iso(20), path, to: "Frankfurt Hbf",
  stops: [{ name: "Langen", time: iso(10) }],
};
const walk = { mode: "WALK", path: [], dep: iso(-5), arr: iso(0) };
const legs = [walk, ride];
const min = (m) => T0 + m * 60000;
const away = { lat: A[0] + 0.009, lon: A[1] + 0.012 }; // ~1.3 km from the station, off the line

test("sitting in the train before it leaves is not 'run, you'll miss it'", () => {
  // GPS inside a station is often 50–100 m off the boarding point
  assert.equal(whereAmI(legs, { lat: A[0] + 0.0008, lon: A[1] }, min(-3), { accuracy: 60 }).state, "atStop");
});

test("on the way to the station: pace coach", () => {
  assert.deepEqual(whereAmI(legs, away, min(-8)), { state: "heading", li: 1 });
});

test("riding the train: on board", () => {
  assert.equal(whereAmI(legs, at(0.5), min(10), { speed: 25 }).state, "onboard");
  assert.equal(whereAmI(legs, at(0.5), min(10), { speed: null }).state, "onboard"); // phone gives no speed
  assert.equal(whereAmI(legs, at(0.05), min(0.5), { speed: 12 }).state, "onboard"); // pulling out
});

test("missed it", () => {
  assert.equal(whereAmI(legs, at(0), min(8), { speed: 0 }).state, "missed");  // still on the platform
  assert.equal(whereAmI(legs, away, min(5), { speed: 1 }).state, "missed");   // somewhere else
});

test("after the last ride: done", () => {
  assert.equal(whereAmI(legs, at(1), min(25)).state, "done");
});

test("next stop while on board", () => {
  assert.equal(nextStop(ride, min(5)).name, "Langen");
  assert.equal(nextStop(ride, min(15)), null); // next stop is where you get off
  assert.ok(metersToPath([at(0.5).lat, at(0.5).lon], path) < 5);
});
