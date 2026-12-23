import { test } from "node:test";
import assert from "node:assert/strict";
import { locate } from "../src/vehicle.js";
import { stopIndexAt } from "../public/js/vehpos.js";

const T = (min) => new Date(Date.UTC(2026, 0, 1, 12, min)).toISOString();
const stops = [
  { name: "A", pos: [50, 8], arr: T(0), dep: T(0) },
  { name: "B", pos: [50, 8.1], arr: T(10), dep: T(11) },
  { name: "C", pos: [50, 8.2], arr: T(20), dep: T(20) },
];
const at = (min) => Date.parse(T(0)) + min * 60000;

test("vehicle position from live times", () => {
  assert.equal(locate(stops, [], at(-5)).status, "before");
  const mid = locate(stops, [], at(5));
  assert.equal(mid.status, "moving");
  assert.deepEqual([mid.prev, mid.next], [0, 1]);
  assert.ok(mid.pos[1] > 8.04 && mid.pos[1] < 8.05);
  assert.equal(locate(stops, [], at(10.5)).status, "moving");        // timetable says 1 min at B, really ~20 s
  assert.equal(locate(stops, [], at(10.8)).status, "at");            // standing at B
  assert.equal(locate(stops, [], at(25)).status, "done");
  const path = [[50, 8], [50.05, 8.05], [50, 8.1]];                   // follows the track, not a straight line
  assert.ok(locate(stops, path, at(5)).pos[0] > 50.04);
});

test("place along the stops, for the strip: standing is a whole number, driving a share", () => {
  assert.equal(stopIndexAt(stops, at(-5)), 0);
  assert.ok(Math.abs(stopIndexAt(stops, at(5)) - 0.47) < 0.02);
  assert.equal(stopIndexAt(stops, at(10.8)), 1);
  assert.equal(stopIndexAt(stops, at(30)), 2);
});
