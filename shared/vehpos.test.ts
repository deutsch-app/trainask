import { expect, test } from "vitest";
import type { Pos } from "./contracts.ts";
import { locate, stopIndexAt } from "./vehpos.ts";

const T = (min: number) => new Date(Date.UTC(2026, 0, 1, 12, min)).toISOString();
const stops = [
  { name: "A", pos: [50, 8] as Pos, arr: T(0), dep: T(0) },
  { name: "B", pos: [50, 8.1] as Pos, arr: T(10), dep: T(11) },
  { name: "C", pos: [50, 8.2] as Pos, arr: T(20), dep: T(20) },
];
const at = (min: number) => Date.parse(T(0)) + min * 60000;

test("vehicle position from live times", () => {
  expect(locate(stops, [], at(-5)).status).toBe("before");
  const mid = locate(stops, [], at(5));
  expect(mid.status).toBe("moving");
  expect([mid.prev, mid.next]).toEqual([0, 1]);
  expect(mid.pos![1]).toBeGreaterThan(8.04);
  expect(mid.pos![1]).toBeLessThan(8.05);
  expect(locate(stops, [], at(10.5)).status).toBe("moving");        // timetable says 1 min at B, really ~20 s
  expect(locate(stops, [], at(10.8)).status).toBe("at");            // standing at B
  expect(locate(stops, [], at(25)).status).toBe("done");
  const path: Pos[] = [[50, 8], [50.05, 8.05], [50, 8.1]];           // follows the track, not a straight line
  expect(locate(stops, path, at(5)).pos![0]).toBeGreaterThan(50.04);
});

test("place along the stops, for the strip: standing is a whole number, driving a share", () => {
  expect(stopIndexAt(stops, at(-5))).toBe(0);
  expect(Math.abs(stopIndexAt(stops, at(5)) - 0.47)).toBeLessThan(0.02);
  expect(stopIndexAt(stops, at(10.8))).toBe(1);
  expect(stopIndexAt(stops, at(30))).toBe(2);
});
