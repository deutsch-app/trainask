import { test } from "vitest";
import assert from "node:assert/strict";
import { detect } from "../../server/routes/detect.ts";
import { vehiclesFrom, rank } from "../../server/timetable/detect.ts";
import type { Match, RawSegment } from "../../server/timetable/detect.ts";
import { fake } from "./help.ts";

// A line going north, 10 km in 10 minutes. You're on it from minute 3 to 5.
const T0 = Date.parse("2026-12-15T10:00:00Z");
const iso = (min: number) => new Date(T0 + min * 60000).toISOString();
type Stop = { lat: number; lon: number; name: string; stopId: string };
const S = { lat: 50, lon: 8, name: "South", stopId: "s" }, N = { lat: 50.09, lon: 8, name: "North", stopId: "n" };
const seg = (tripId: string, from: Stop, to: Stop, min: number, o: Partial<RawSegment> = {}): RawSegment => ({ trips: [{ tripId, displayName: tripId }], mode: "SUBURBAN", from, to, departure: iso(min), arrival: iso(min + 10), ...o });
const east = (p: Stop) => ({ ...p, lon: p.lon + 0.008 }); // a parallel line ~570 m further east
const mine = seg("mine", S, N, 0), opposite = seg("opposite", N, S, -1), parallel = seg("parallel", east(S), east(N), 0), later = seg("later", S, N, 10);
const fixes = [3, 3.5, 4, 4.5, 5].map((m) => ({ lat: 50 + 0.009 * m, lon: 8.0003, t: T0 + m * 60000, accuracy: 20, speed: null as number | null }));
const names = (r: ReturnType<typeof rank>) => r.list.map((c: Match) => c.tripId);

test("finds the train you're in; opposite, parallel and later ones lose", () => {
  const r = rank(vehiclesFrom([opposite, parallel, later, mine]), fixes);
  assert.equal(r.list[0].tripId, "mine");
  assert.equal(r.sure, true);
  for (const c of r.list.slice(1)) assert.ok(c.score < 0.3, `${c.tripId} ${c.score}`);
  assert.ok(!names(r).includes("parallel"));
});

test("still found when it runs 3 minutes off its timetable", () => {
  const r = rank(vehiclesFrom([seg("mine", S, N, -3), opposite, parallel]), fixes);
  assert.equal(r.list[0].tripId, "mine");
  assert.ok(r.list[0].score > 0.4);
});

test("never certain from one point, or on foot", () => {
  const all = vehiclesFrom([mine, opposite]);
  assert.equal(rank(all, fixes.slice(0, 1)).sure, false);
  assert.equal(rank(vehiclesFrom([mine]), fixes.map((f, i) => ({ ...f, lat: 50.036 + i * 0.0002 }))).sure, false);
});

test("standing still with a jumping GPS is never sure", () => {
  assert.equal(rank(vehiclesFrom([mine]), fixes.map((f, i) => ({ ...f, lat: 50.036 + (i % 2 ? 0 : -0.002) + i * 0.0004, accuracy: 200 }))).sure, false);
});

test("two trains on the same track at the same time: not certain, the planned one first", () => {
  const twin = seg("other", S, N, 1);
  const r = rank(vehiclesFrom([twin, mine]), fixes, ["mine"]);
  assert.equal(r.sure, false);
  assert.equal(r.list[0].tripId, "mine");
});

test("planes are ignored and one train listed twice counts once", () => {
  const plane = seg("plane", S, N, 0, { mode: "AIRPLANE" });
  const copy = seg("copy", S, N, 0, { trips: [{ tripId: "copy", displayName: "mi ne" }] });
  const r = rank(vehiclesFrom([plane, mine, copy]), fixes);
  assert.equal(r.list.length, 1);
  assert.equal(r.sure, true);
});

// ---- on the street: is it the bus, or a car on the same road? Stops every 500 m, 75 s apart (60 s driving, 15 s standing). ----
const stopAt = (i: number) => ({ lat: 50 + 0.0045 * i, lon: 8, name: `stop ${i}`, stopId: `b${i}` });
const bus = Array.from({ length: 8 }, (_, i) => ({ trips: [{ tripId: "bus", displayName: "30" }], mode: "BUS", from: stopAt(i), to: stopAt(i + 1),
  departure: iso(i * 1.25), arrival: iso(i * 1.25 + 1) }));
const street = (where: (s: number) => number, late = 0) => Array.from({ length: 19 }, (_, i) => { const s = 60 + i * 10; return { lat: 50 + 0.0045 * where(s), lon: 8, t: T0 + (s + late) * 1000, accuracy: 10, speed: Math.abs(where(s + 1) - where(s - 1)) * 250 }; });
const busAt = (s: number) => Math.floor(s / 75) + Math.min(1, (s % 75) / 60); // drives 60 s, stands 15 s

test("bus: sure when you stop where and when it stops, also when it is late", () => {
  for (const late of [0, 60]) assert.equal(rank(vehiclesFrom(bus), street(busAt, late)).sure, true, `late ${late}`);
});

test("a car on the bus's street is never sure", () => {
  assert.equal(rank(vehiclesFrom(bus), street((s: number) => s / 75)).sure, false);                  // drives past every stop
  assert.equal(rank(vehiclesFrom(bus), street((s: number) => busAt(s + 37.5) - 0.5)).sure, false);   // red lights between the stops
});

test("detect: a point far back doesn't widen the search, and the same area is asked once", async () => {
  const real = globalThis.fetch, urls: URL[] = [];
  globalThis.fetch = fake(async (u) => { urls.push(new URL(u)); return { ok: true, json: async () => [] }; });
  try {
    const t = Date.now();
    const body = { fixes: [{ lat: 10, lon: 100, t: t - 60000 }, { lat: 50, lon: 8, t }] };
    await detect(body);
    await detect(body);
    assert.equal(urls.length, 1);
    const [a, b] = ["min", "max"].map((k) => urls[0].searchParams.get(k)!.split(",").map(Number));
    assert.ok(b[0] - a[0] < 0.06 && b[1] - a[1] < 0.06);
  } finally { globalThis.fetch = real; }
});
