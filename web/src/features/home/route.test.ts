import { expect, test } from "vitest";
import type { CancelledDeparture } from "../../../../shared/contracts.ts";
import { at, NOW, ride, trip as made, walk } from "../../../../shared/fixtures/build.ts";
import type { MyRoute } from "../../core/storage.ts";
import { matchesRoute } from "../../ui/myRoute.ts";
import { direction, upcoming } from "./route.ts";

const route: MyRoute = { a: { name: "Darmstadt Hbf", place: "49.8726,8.6302" }, b: { name: "Frankfurt Hbf", place: "50.1063,8.662" }, dir: "ab", at: null };

test("which way", () => {
  const atB = { lat: 50.11, lon: 8.66 }, atA = { lat: 49.87, lon: 8.65 }, middle = { lat: 49.99, lon: 8.65 }, min = 60_000;
  expect(direction(route, null, NOW)).toBe("ab");
  expect(direction(route, atB, NOW)).toBe("ba");
  expect(direction({ ...route, dir: "ba" }, atA, NOW)).toBe("ab");
  expect(direction({ ...route, dir: "ba" }, middle, NOW)).toBe("ba"); // not clearly closer: as last time
  expect(direction({ ...route, dir: "ab", at: NOW - 60 * min }, atB, NOW)).toBe("ab"); // turned round by hand an hour ago
  expect(direction({ ...route, dir: "ab", at: NOW - 121 * min }, atB, NOW)).toBe("ba");
  expect(direction({ ...route, a: { name: "x", place: "de:1" }, dir: "ba" }, atA, NOW)).toBe("ba"); // a stop id has no position
});

test("recognised in both directions, also under another name nearby", () => {
  const { a, b } = route;
  expect(matchesRoute(route, a, b) && matchesRoute(route, b, a)).toBe(true);
  expect(matchesRoute(route, { name: "Darmstadt Hauptbahnhof", place: "49.873,8.6315" }, b)).toBe(true);
  expect(matchesRoute(route, a, { name: "Mainz Hbf", place: "50.0012,8.2587" })).toBe(false);
  expect(matchesRoute(null, a, b)).toBe(false);
});

test("departed ones vanish, cancelled ones of the next hour stand in between", () => {
  const trip = (min: number, o = {}) => made([walk(5, min - 5), ride(`t${min}`, `RE${min}`, min, min + 20, o)]);
  const gone = (line: string, min: number) => ({ line, planned: at(min) }) as CancelledDeparture;
  const data = { trips: [trip(-1), trip(4), trip(20), trip(30, { cancelled: true }), trip(50), trip(70)], cancelledDepartures: [gone("S1", 10), gone("S1", 10), gone("S2", 61), gone("S3", -2)] };
  expect(upcoming(data, NOW).map((x) => x.gone?.line ?? data.trips.indexOf(x.trip!))).toEqual([1, "S1", 2, "RE30", 4]);
  expect(upcoming(data, NOW + 200 * 60_000)).toEqual([]);
  expect(upcoming(null, NOW)).toEqual([]);
});
