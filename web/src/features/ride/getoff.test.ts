// "Get off" on real lines (testlines.json: ten rides from Transitous, © OpenStreetMap contributors and the transport companies), to every stop on them.
// It must never ring before the vehicle has left the stop before yours, never too late, and the ride goes on until you're there.
import { assert, test, vi } from "vitest";
import type { Pos, Ride, RideMode } from "../../../../shared/contracts.ts";
import { createAlerts } from "./alerts.ts";
import lines from "./testlines.json";
import { rideLine } from "./track/line.ts";
import { aRide, call, iso, T0 } from "./track/testing.ts";
import { createTracker } from "./track/tracker.ts";

interface Line { line: string; mode: RideMode; from: string; to: string; arr: number; path: number[]; stops: [string, number, number, number][] }
vi.setConfig({ testTimeout: 120_000 }); // thousands of rides, second by second
const LINES = lines as unknown as Line[];
const TOP: Partial<Record<RideMode, number>> = { BUS: 11, TRAM: 11, SUBWAY: 18, SUBURBAN: 33, REGIONAL_RAIL: 40, HIGHSPEED_RAIL: 65 }, PULL = 0.9; // m/s, m/s²

/** Every ride with up to three stops that ends at a stop of the line, cut out of its real shape. */
function* rides(): Generator<Ride> {
  for (const l of LINES) {
    const path: Pos[] = Array.from({ length: l.path.length / 2 }, (_, i) => [l.path[2 * i]!, l.path[2 * i + 1]!]);
    const all = [...l.stops.map(([name, min, lat, lon]) => ({ name, min, pos: [lat, lon] as Pos })), { name: l.to, min: l.arr, pos: null }];
    const full = rideLine({ mode: l.mode, dep: iso(0), arr: iso(l.arr), path, fromPos: null, toPos: null, stops: all.slice(0, -1).map((s) => call(s.name, iso(s.min), s.pos)) });
    const along = (i: number) => (i < 0 ? 0 : i === all.length - 1 ? full.total : full.alongAt(T0 + all[i].min * 60000));
    for (let e = 1; e < all.length; e++) {
      const s = Math.max(-1, e - 3), a = along(s), len = along(e) - a, n = Math.max(4, Math.round(len / Math.max(20, len / 300)));
      if (along(e) - along(e - 1) < 60) continue; // two stops drawn on the same spot
      const cut = Array.from({ length: n + 1 }, (_, i) => full.pointAt(a + (len * i) / n));
      const dep = s < 0 ? 0 : all[s].min;
      yield aRide({ mode: l.mode, line: l.line, tripId: `${l.line}-${e}`, realTime: true, from: s < 0 ? l.from : all[s].name, to: all[e].name, fromPos: cut[0], toPos: cut[n], dep: iso(dep), depPlanned: iso(dep), arr: iso(all[e].min), arrPlanned: iso(all[e].min),
        path: cut, stops: all.slice(s + 1, e).map((x) => call(x.name, iso(x.min), x.pos)) });
    }
  }
}

/** Travel it second by second: pull away, brake, stand 20 s. creep: the last 150 m at this speed.
 * held: a signal stops it for 40 s, this far before the stop before yours. Returns seconds before arrival. */
function travel(leg: Ride, { seat = 0, creep = 0, held = 0, sensor = true, speeds = true } = {}) {
  const line = rideLine(leg), T = [leg.dep, ...leg.stops.map((s) => s.time), leg.arr].map((x) => Date.parse(x));
  const A = T.map((t, i) => (i === 0 ? 0 : i === T.length - 1 ? line.total : line.alongAt(t)));
  if (held && A.length > 2 && A.at(-2)! - A.at(-3)! > held * 3) { A.splice(-2, 0, A.at(-2)! - held); T.splice(-2, 0, T.at(-2)! - 60_000); }
  const hops: { dep: number; d: number; v: number; up: number; dur: number; from: number }[] = [];
  let clock = T[0];
  for (let i = 1; i < T.length; i++) {
    const d = Math.max(1, A[i] - A[i - 1]), dep = i === 1 ? clock : Math.max(clock + 20_000, T[i - 1]);
    const v = Math.min(TOP[leg.mode]!, Math.sqrt(PULL * d)), dur = v / PULL + d / v;
    hops.push({ dep, d, v, up: v / PULL, dur, from: A[i - 1] });
    clock = dep + dur * 1000;
  }
  const end = hops.at(-1)!, brink = line.total - 150, slow = creep && end.d > 250;
  let creeping = 0;
  const at = (t: number) => {
    const h = hops.findLast((x) => t >= x.dep);
    if (!h) return { m: 0, v: 0 };
    const y = (t - h.dep) / 1000, z = h.dur - y;
    const x = z <= 0 ? { m: h.from + h.d, v: 0 } : y < h.up ? { m: h.from + (PULL * y * y) / 2, v: PULL * y } : z < h.up ? { m: h.from + h.d - (PULL * z * z) / 2, v: PULL * z } : { m: h.from + h.v * (y - h.up / 2), v: h.v };
    if (!slow || h !== end || x.m <= brink) return x;
    creeping ||= t;
    return { m: Math.min(line.total, brink + (creep * (t - creeping)) / 1000), v: creep };
  };
  const tracker = createTracker(), alerts = createAlerts();
  let rang: number | null = null, over: number | null = null, t = T[0] - 20_000, smooth = 0, noise = 7;
  const shake = () => { noise = (noise * 16807) % 2147483647; return (noise / 2147483647 - 0.5) / 9000; }; // about 6 m
  for (;; t += 1000) {
    const x = at(t);
    if (t >= end.dep && x.m >= line.total - 0.5) break;
    const p = line.pointAt(Math.max(0, Math.min(line.total, x.m + seat)));
    smooth = smooth * 0.6 + x.v * 0.4;
    const where = tracker.update([leg], { pos: [p[0] + shake(), p[1] + shake()], accuracy: 12, speed: speeds ? x.v : null, fixAt: t, activity: !sensor ? null : x.v > 0.5 ? "vehicle" : "still", now: t });
    const { events } = alerts.update({ legs: [leg], where, now: t, fresh: true, speed: smooth, metersLeft: ["onboard", "alight"].includes(where.state) && where.progress! > 0 ? (1 - where.progress!) * line.total : null });
    if (events.some((e) => e.kind === "off")) rang ??= t;
    if (["done", "missed"].includes(where.state) && t > T[0] + 60_000) over ??= t;
  }
  return { rang: rang && (t - rang) / 1000, over: over && (t - over) / 1000, hop: (t - end.dep) / 1000 };
}

const all = [...rides()], city = (leg: Ride) => ["BUS", "TRAM", "SUBWAY"].includes(leg.mode);
const say = (leg: Ride, r: object) => `${leg.line} to ${leg.to}: ${JSON.stringify(r)}`;

const SEATS: [string, { seat?: number; sensor?: boolean; speeds?: boolean }][] = [["middle of the train", {}], ["front car", { seat: 60 }], ["rear car", { seat: -60 }], ["a phone that reports no speed and has no sensor", { sensor: false, speeds: false }]];
for (const [name, o] of SEATS)
  test(`"get off" rings between the stop before yours and yours: ${name}`, () => {
    assert.ok(all.length > 60);
    for (const leg of all) {
      if (o.seat && ["BUS", "TRAM"].includes(leg.mode)) continue; // no front car
      const r = travel(leg, o);
      assert.ok(r.rang, `never: ${say(leg, r)}`);
      assert.ok(r.rang <= r.hop, `before it left the stop before: ${say(leg, r)}`);
      assert.ok(r.rang >= Math.min(city(leg) ? 30 : 60, r.hop * (o.speeds === false ? 0.25 : 0.45)), `too late: ${say(leg, r)}`); // on a very short hop: soon after the doors have closed
      assert.strictEqual(r.over, null, `over too early: ${say(leg, r)}`);
    }
  });

test("held at a signal just before the stop before yours: \"get off\" waits until that stop is behind you", () => {
  for (const leg of all) {
    if (["BUS", "TRAM"].includes(leg.mode)) continue;
    const r = travel(leg, { held: 220, seat: 60 });
    assert.ok(r.rang && r.rang <= r.hop, say(leg, r));
  }
});

for (const creep of [1, 2, 3]) test(`creeping into your stop at ${creep} m/s: the ride isn't over yet, so "Wake me" goes on`, () => {
  for (const leg of all) for (const sensor of [true, false]) {
    const r = travel(leg, { creep, sensor });
    assert.ok(r.rang && r.over == null, say(leg, r));
  }
});
