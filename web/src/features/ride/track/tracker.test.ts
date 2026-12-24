// The old tests of the tracker, case by case.
import { assert, test } from "vitest";
import type { Leg, Pos, RideMode } from "../../../../../shared/contracts.ts";
import type { Movement, Where } from "../../../core/where.ts";
import { buildJourney, type Scenario } from "../sim.ts";
import { metersToPath } from "./line.ts";
import { aRide, aWalk, call, iso, K, line, LON, M, pt, T0 } from "./testing.ts";
import { createTracker, type Tracker } from "./tracker.ts";

const train = aRide({ tripId: "one", line: "RE60", fromPos: pt(0), toPos: pt(20000), dep: iso(0), arr: iso(20), path: line(pt(0), pt(20000)), stops: [call("Langen", iso(6), pt(6000)), call("Neu-Isenburg", iso(12), pt(12000))] });
const second = aRide({ tripId: "two", mode: "SUBURBAN", line: "S8", fromPos: pt(20000, 60), toPos: pt(20000, 9060), dep: iso(26), arr: iso(36), path: line(pt(20000, 60), pt(20000, 9060), 90), stops: [call("Süd", iso(31), pt(20000, 4560))] });
const walk = (a: number, b: number) => aWalk({ dep: iso(a), arr: iso(b) });
const one: Leg[] = [walk(-5, 0), train], two: Leg[] = [walk(-5, 0), train, walk(20, 25), second];

interface Seen { p?: Pos; speed?: number | null; act?: Movement | null; acc?: number }
type At = (sec: number) => Seen | null;
let fixNow: { pos: Pos | null; accuracy: number | null; fixAt: number | null } | null = null;
/** Replay seconds from..to (every 5 s). at(sec) -> { p, speed, act, acc } or null for no GPS. Returns every state seen. */
function replay(tr: Tracker, legs: Leg[], from: number, to: number, at: At): Where[] {
  const seen: Where[] = [];
  for (let s = from; s <= to; s += 5) {
    const x = at(s) ?? {}, now = T0 + s * 1000;
    if (x.p) fixNow = { pos: x.p!, accuracy: x.acc ?? 20, fixAt: now };
    seen.push(tr.update(legs, { ...(fixNow ?? { pos: null, accuracy: null, fixAt: null }), speed: x.p ? x.speed ?? null : null, activity: x.act ?? null, now }));
  }
  return seen;
}
const start = () => { fixNow = null; return createTracker(); };
const STILL: Seen = { p: pt(20), speed: 0, act: "still" };
const states = (seen: Where[]) => [...new Set(seen.map((x) => x.state))];
const last = (seen: Where[]) => seen.at(-1)!;
/** Metres north at second s when the train leaves `late` seconds late. */
const STOPS = [0, 6000, 12000, 20000];
/** The train stands 30 s at each stop and makes up for it on the way; `express` drives through. */
const north = (s: number, late = 0, express = false) => {
  const x = Math.min(1200, Math.max(0, s - late));
  if (express) return (x / 1200) * 20000;
  const i = STOPS.findIndex((_, k) => k > 0 && x <= STOPS[k] * 0.06), a = STOPS[i - 1], b = STOPS[i], from = a * 0.06, to = b * 0.06 - (b < 20000 ? 30 : 0);
  return a + Math.min(1, (x - from) / (to - from)) * (b - a);
};
const riding = (late = 0, seat = 0, express = false) => (s: number): Seen => {
  const p = north(s, late, express);
  return { p: pt(Math.min(20000, p + seat)), speed: north(s + 2, late, express) - north(s - 2, late, express) > 30 ? 16.7 : 0, act: s > late ? "vehicle" : "still" };
};

test("front car, 200 m past the stop's point: at the stop, then on board – never missed", () => {
  const seen = replay(start(), one, -180, 900, riding(0, 200));
  assert.ok(!states(seen).includes("missed"));
  assert.strictEqual(seen[0].state, "atStop");
  assert.deepEqual([last(seen).state, last(seen).sure, last(seen).next], ["onboard", true, null]);
  assert.ok(seen.findIndex((x) => x.state === "onboard") * 5 - 180 < 40, "on board within 40 s");
});

test("rear car, behind the stop's point, is at the stop too", () => {
  assert.strictEqual(last(replay(start(), one, -60, 0, () => ({ p: pt(-300), speed: 0 }))).state, "boarding");
});

test("the train leaves 6 min late, without live data: asks, never says missed, then on board to the end", () => {
  const seen = replay(start(), one, -120, 1500, riding(360, 200));
  assert.ok(!states(seen).includes("missed"));
  assert.strictEqual(seen[(120 + 200) / 5].state, "boarding");
  assert.strictEqual(seen[(120 + 200) / 5].ask, "aboard");
  assert.strictEqual(seen[(120 + 1300) / 5].state, "onboard"); // past the timetable's arrival, still riding
});

test("red signal between stations: still on board", () => {
  const seen = replay(start(), one, -60, 900, (s) => (s < 300 ? riding()(s) : { p: pt(north(300)), speed: 0, act: "still" }));
  assert.deepEqual(states(seen).slice(-1), ["onboard"]);
  assert.strictEqual(last(seen).sure, true);
  assert.strictEqual(last(seen).next!.name, "Langen");
});

test("tunnel without GPS for 8 min: stays on board, progress goes on", () => {
  const seen = replay(start(), one, -60, 720, (s) => (s < 180 ? riding()(s) : { act: "vehicle" }));
  assert.ok(!states(seen).includes("missed"));
  assert.strictEqual(last(seen).state, "onboard");
  assert.ok(last(seen).progress! > 0.5 && last(seen).progress! < 0.7, String(last(seen).progress));
});

test("underground from the start: likely on board, and asks", () => {
  const seen = replay(start(), one, -120, 600, (s) => (s < -20 ? { p: pt(50), speed: 0 } : { act: "vehicle" }));
  assert.deepEqual([last(seen).state, last(seen).sure, last(seen).ask], ["onboard", false, "aboard"]);
});

test("waiting at the platform while the phone sends no new GPS: still at the stop", () => {
  const seen = replay(start(), one, -400, -10, (s) => (s < -300 ? { p: pt(30), speed: 0 } : null));
  assert.deepEqual(states(seen), ["atStop"]);
});

test("one wild GPS jump changes nothing", () => {
  const seen = replay(start(), one, -60, 600, (s) => (s === 300 ? { p: pt(1000, 7000), speed: null } : riding()(s)));
  const after = seen.slice(20);
  assert.ok(after.every((x) => x.state === "onboard" && !x.offRoute));
});

test("really missed: still walking to the station when it's gone", () => {
  const at = (s: number): Seen => ({ p: pt(-100, Math.max(400, 1500 - (s + 120) * 1.3)), speed: 1.3, act: "walk" });
  const seen = replay(start(), one, -120, 480, at);
  assert.strictEqual(seen[(120 + 30) / 5].state, "heading"); // not accused right after departure
  assert.ok(seen.some((x) => x.ask === "aboard" && x.state !== "missed"));
  assert.strictEqual(last(seen).state, "missed");
});

test("in the station zone 'missed' is never decided for you, however long it takes", () => {
  const seen = replay(start(), one, -60, 3600, () => STILL);
  assert.ok(!states(seen).includes("missed"));
  assert.deepEqual([seen[(60 + 90) / 5].state, seen[(60 + 90) / 5].ask], ["boarding", "aboard"]);
  assert.deepEqual([last(seen).state, last(seen).ask], ["boarding", "aboard"]);
});

test("then walking out of the station on foot is 'missed'", () => {
  const seen = replay(start(), one, -60, 1200, (s) => (s < 400 ? { p: pt(20), speed: 0, act: "still" } : { p: pt(20, (s - 400) * 1.3), speed: 1.3, act: "walk" }));
  assert.strictEqual(last(seen).state, "missed");
});

test("your answer counts at once, and a wrong 'missed' heals", () => {
  const a = start();
  replay(a, one, -60, 30, () => ({ p: pt(20), speed: 0 }));
  a.answer("aboard", T0 + 30000);
  const on = replay(a, one, 35, 300, () => STILL);
  assert.deepEqual(states(on), ["onboard"]);

  const b = start(), known: Leg[] = [one[0]!, { ...train, realTime: true }];
  replay(b, known, -60, 30, () => ({ p: pt(20), speed: 0 }));
  b.answer("missed", T0 + 30000);
  assert.strictEqual(last(replay(b, known, 35, 60, () => ({ p: pt(20), speed: 0 }))).state, "missed");
  assert.strictEqual(last(replay(b, known, 65, 400, riding(60))).state, "onboard");
});

test("'No' for a late train: you wait on, a new departure time brings it back, and it's noticed when you get on", () => {
  const stand = (): Seen => ({ p: pt(20), speed: 0, act: "still" });
  // no live data: nobody knows whether it has left
  const a = start();
  replay(a, one, -60, 60, stand);
  a.answer("missed", T0 + 60000);
  const wait = replay(a, one, 65, 500, stand);
  assert.deepEqual([states(wait), wait.every((x) => x.waits && !x.ask)], [["boarding"], true]);
  assert.strictEqual(last(replay(a, one, 505, 900, riding(500))).state, "onboard");
  // you say it's gone, or walk away: then it is
  const b = start();
  replay(b, one, -60, 60, stand);
  b.answer("gone", T0 + 60000);
  assert.strictEqual(last(replay(b, one, 65, 90, stand)).state, "missed");
  // live data said it had left, then it says 12 min late
  const c = start(), live = (dep: number): Leg[] => [one[0]!, { ...train, realTime: true, dep: iso(dep), arr: iso(dep + 20) }];
  replay(c, live(0), -60, 60, stand);
  c.answer("missed", T0 + 60000);
  assert.strictEqual(last(replay(c, live(0), 65, 120, stand)).state, "missed");
  assert.strictEqual(last(replay(c, live(12), 125, 300, stand)).state, "atStop");
});

test("arriving: get off, and walking away from a standing train ends the ride", () => {
  const at = (s: number): Seen => (s <= 1200 ? riding(0, 100)(s) : s < 1230 ? { p: pt(20000), speed: 0, act: "still" } : { p: pt(20000, (s - 1230) * 1.3), speed: 1.3, act: "walk" });
  const seen = replay(start(), one, -60, 1290, at);
  assert.strictEqual(seen[(60 + 1160) / 5].state, "alight");
  assert.strictEqual(seen[(60 + 1215) / 5].state, "alight");
  assert.strictEqual(last(seen).state, "done");
  assert.strictEqual(last(seen).movedAs, "walk");
});

test("staying seated past the exit is noticed", () => {
  const at = (s: number): Seen => (s <= 1200 ? riding()(s) : s < 1260 ? { p: pt(20000), speed: 0, act: "still" } : { p: pt(20000 + (s - 1260) * 16), speed: 16, act: "vehicle" });
  const x = last(replay(start(), one, -60, 1380, at));
  assert.deepEqual([x.state, x.offRoute, x.stopsLeft], ["onboard", true, 0]);
});

test("a bus on a road 250 m beside the track is not the train; GPS 60 m off is", () => {
  const beside = (m: number) => (s: number) => ({ ...riding()(s), p: pt(north(s), m) });
  const wrong = replay(start(), one, 60, 600, beside(250));
  assert.ok(!states(wrong).includes("onboard"));
  assert.strictEqual(last(wrong).offRoute, true);
  assert.strictEqual(last(replay(start(), one, -60, 600, beside(60))).state, "onboard");
});

test("the right train, then its line is left: off route, and asks", () => {
  const at = (s: number): Seen => (s < 400 ? riding()(s) : { p: pt(north(400), (s - 400) * 15), speed: 15, act: "vehicle" });
  const x = last(replay(start(), one, -60, 600, at));
  assert.deepEqual([x.offRoute, x.sure, x.ask], [true, false, "aboard"]);
});

test("a change between two trains, with the sensor and without", () => {
  for (const sensor of [true, false]) {
    const at = (s: number): Seen => {
      const x: Seen = s <= 1200 ? riding(0, 100)(s)
        : s < 1230 ? { p: pt(20000), speed: 0, act: "still" }
        : s < 1280 ? { p: pt(20000, 60 * ((s - 1230) / 50)), speed: 1.2, act: "walk" }
        : s < 1560 ? { p: pt(20000, 60), speed: 0, act: "still" }
        : { p: pt(20000, 60 + Math.min(9000, (s - 1560) * 15)), speed: 15, act: "vehicle" };
      return sensor ? x : { ...x, act: null };
    };
    const seen = replay(start(), two, -60, 1900, at);
    assert.strictEqual(seen[(60 + 1500) / 5].state, "atStop", `sensor ${sensor}`);
    assert.strictEqual(seen[(60 + 1500) / 5].li, 3);
    assert.deepEqual([last(seen).state, last(seen).li], ["onboard", 3]);
    assert.ok(!states(seen).includes("missed") && !states(seen).includes("done"));
  }
});

test("running to the platform shows as running at once, by sensor or GPS", () => {
  const at = (act: Movement | null, speed: number | null) => (s: number) => ({ p: pt(-100, 600 + s * 3), speed, act });
  assert.strictEqual(last(replay(start(), one, -120, -110, at("run", null))).movedAs, "run");
  assert.strictEqual(last(replay(start(), one, -120, -110, at(null, 3.2))).movedAs, "run");
  assert.strictEqual(last(replay(start(), one, -120, -110, at("run", null))).state, "heading");
});

test("walking through a moving train is still riding", () => {
  const x = last(replay(start(), one, -60, 500, (s) => ({ ...riding()(s), act: s > 300 ? "walk" : "vehicle" })));
  assert.deepEqual([x.state, x.movedAs], ["onboard", "vehicle"]);
});

test("app opened in the middle of the ride", () => {
  const seen = replay(start(), one, 500, 530, riding());
  assert.strictEqual(seen[0].state, "onboard");
  assert.deepEqual([last(seen).state, last(seen).sure, last(seen).stopsLeft], ["onboard", true, 2]);
});

test("survives a reload and a refreshed plan", () => {
  const a = start();
  replay(a, one, -60, 300, riding());
  const b = createTracker();
  b.restore(JSON.parse(JSON.stringify(a.serialize())));
  const x = last(replay(b, [{ ...train, arr: iso(24) }], 305, 310, () => ({ act: "still" })));
  assert.deepEqual([x.state, x.sure, x.li], ["onboard", true, 0]);
});

test("location off: follows the timetable and asks", () => {
  const seen = replay(start(), one, -60, 1700, () => null);
  assert.strictEqual(seen[0].state, "heading");
  assert.deepEqual([seen[(60 + 600) / 5].state, seen[(60 + 600) / 5].sure], ["onboard", false]);
  assert.strictEqual(last(seen).state, "done");
});

test("the demo rides give the states they promise", () => {
  const play = (scenario: Scenario) => {
    const j = buildJourney({ legs: two }, scenario), tr = start();
    let prev: Pos | null = null;
    return replay(tr, two, (j[0].from - T0) / 1000, (j[j.length - 1].to - T0) / 1000 - 1, (s) => {
      const t = T0 + s * 1000, x = j.find((y) => t >= y.from && t < y.to);
      if (!x) return null;
      if (!x.gps) return { act: x.activity };
      const p = x.at(t), speed = prev ? Math.hypot((p[1] - prev[1]) * K, p[0] - prev[0]) * M / 5 : 0;
      prev = p;
      return { p, speed, act: x.activity };
    });
  };
  const ride = play("ride");
  for (const st of ["heading", "atStop", "onboard", "alight", "done"] as const) assert.ok(states(ride).includes(st), st);
  assert.ok(!states(ride).includes("missed"));
  assert.strictEqual(last(ride).state, "done");
  assert.ok(!states(play("tunnel")).includes("missed"));
  assert.strictEqual(last(play("tunnel")).state, "done");
  assert.ok(play("run").some((x) => x.movedAs === "run"));
  assert.strictEqual(last(play("miss")).state, "missed");
});

// ---- noisy replays: the same situations with GPS that wanders, 20 different ways ----

/** Random but repeatable numbers around 0. */
function noise(seed: number) {
  let x = seed * 7919 + 1;
  const r = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  return () => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());
}
/** `at` with GPS error of about `acc` / 2 metres that drifts like real GPS. speed: false = the phone reports no speed. */
function shaky(at: At, seed: number, { acc = 25, speed = true } = {}) {
  const g = noise(seed);
  let n = 0, e = 0;
  return (s: number): Seen | null => {
    const x = at(s);
    if (!x?.p) return x;
    n = n * 0.7 + g() * acc * 0.3; e = e * 0.7 + g() * acc * 0.3;
    return { ...x, acc, p: [x.p[0] + n / M, x.p[1] + e / (M * K)], speed: speed ? Math.max(0, (x.speed ?? 0) + g() * 0.3) : null };
  };
}
/** Run a situation 20 times with noise (half of them without GPS speed) and hand every result to `check`. */
function often(legs: Leg[], from: number, to: number, at: At, check: (seen: Where[], seed: number) => void) {
  for (let seed = 1; seed <= 20; seed++) check(replay(start(), legs, from, to, shaky(at, seed, { speed: seed % 2 === 0 })), seed);
}
const live = { ...train, realTime: true };
const mid = (seen: Where[], from: number, sec: number) => seen[(sec - from) / 5];

test("held 400 m outside the station, walking to the door: not off the train, also with a connection waiting", () => {
  const at = (s: number): Seen => (s < 1180 ? { p: pt(Math.max(0, (s / 1180) * 19600)), speed: s > 0 ? 16.6 : 0, act: s > 0 ? "vehicle" : "still" }
    : s < 1740 ? { p: pt(19600), speed: 0, act: s >= 1200 && s < 1215 ? "walk" : "still" }
    : { p: pt(Math.min(20000, 19600 + (s - 1740) * 8)), speed: s < 1790 ? 8 : 0, act: "vehicle" });
  for (const legs of [one, two]) often(legs, -60, 1780, at, (seen, k) => {
    assert.ok(seen.every((x) => x.li === 1 && x.state !== "done" && x.state !== "missed"), `#${k} ${states(seen)}`);
    assert.strictEqual(mid(seen, -60, 1700).ask, "aboard", `#${k}`); // after minutes of standing it does ask
  });
});

test("creeping into the last 200 m without a motion sensor is not walking", () => {
  const at = (s: number): Seen => (s < 1133 ? { p: pt(Math.max(0, (s / 1133) * 19800)), speed: s > 0 ? 17 : 0 } : { p: pt(Math.min(20000, 19800 + (s - 1133) * 3)), speed: s < 1200 ? 3 : 0 });
  often(one, -60, 1200, at, (seen, k) => assert.ok(seen.every((x) => x.li === 1), `#${k}`));
});

test("a ride ended too early comes back when the train rolls on", () => {
  for (const legs of [one, two]) {
    const tr = start();
    replay(tr, legs, -60, 1140, riding(200));
    tr.answer("off", T0 + 1140000); // e.g. tapped by mistake
    const seen = replay(tr, legs, 1145, 1390, riding(200));
    assert.notStrictEqual(seen[0].li, 1);
    assert.deepEqual([last(seen).state, last(seen).li], ["alight", 1]);
  }
});

test("got off one stop early and stayed near the line: noticed, never 'sure on board' for hours", () => {
  for (const side of [100, 150, 300]) {
    const at = (s: number): Seen => (s < 360 ? riding()(s) : s < 390 ? { p: pt(6000), speed: 0, act: "still" }
      : { p: pt(6000, Math.min(side, (s - 390) * 1.3)), speed: (s - 390) * 1.3 < side ? 1.3 : 0, act: (s - 390) * 1.3 < side ? "walk" : "still" });
    often([walk(-5, 0), live], -60, 3000, at, (seen, k) => {
      assert.deepEqual([last(seen).state, last(seen).offRoute], ["missed", true], `${side} m #${k}`);
    });
  }
  // right beside the track it could be a broken-down train: ask, and give up later
  const beside = (s: number): Seen => (s < 360 ? riding()(s) : { p: pt(6000, 40), speed: 0, act: "still" });
  const seen = replay(start(), [walk(-5, 0), live], -60, 3000, beside);
  assert.deepEqual([mid(seen, -60, 1200).ask, mid(seen, -60, 1200).sure], ["aboard", false]);
  assert.strictEqual(last(seen).state, "missed");
});

test("pacing the platform, or seated in a train that leaves 6 or 14 min late: asked, never 'missed'", () => {
  for (const late of [360, 840]) for (const pacing of [true, false]) {
    const at = (s: number): Seen => (s >= late ? riding(late, 150)(s) : pacing ? { p: pt(60 * Math.sin(s / 30)), speed: 1.2, act: "walk" } : { p: pt(150), speed: 0, act: "still" });
    for (const leg of [train, live]) often([leg], -120, late + 120, at, (seen, k) => {
      assert.ok(!states(seen).includes("missed"), `${late} ${pacing} #${k}`);
      assert.strictEqual(last(seen).state, "onboard");
    });
  }
});

// A city line: 2.5 km with stops, never faster than 18 km/h.
const slowBus = (mode: RideMode, v: number) => aRide({ tripId: "bus", mode, line: "30", realTime: true, fromPos: pt(0), toPos: pt(2500), dep: iso(0), arr: iso(2500 / v / 60), path: line(pt(0), pt(2500), 50),
  stops: [1, 2, 3, 4].map((i) => call(`H${i}`, iso((i * 500) / v / 60), pt(i * 500))) });

test("a slow bus or tram counts as riding, with and without the motion sensor", () => {
  for (const mode of ["BUS", "TRAM"] as const) for (const v of [3.5, 4.5, 5.5]) for (const act of ["vehicle", null] as const) {
    const at = (s: number): Seen => ({ p: pt(Math.min(2500, Math.max(0, s * v))), speed: s > 0 ? v : 0, act: act && (s > 0 ? act : "still") });
    often([slowBus(mode, v)], -60, 240, at, (seen, k) => {
      assert.ok(mid(seen, -60, 120).state === "onboard" && last(seen).state !== "missed", `${mode} ${v} ${act} #${k}`);
    });
  }
});

test("walking beside the line of a bus you missed is not riding it", () => {
  often([slowBus("BUS", 4.5)], -60, 1200, (s) => ({ p: pt(-150 + Math.max(0, s) * 1.4), speed: 1.4, act: "walk" }), (seen, k) => {
    assert.ok(!states(seen).includes("onboard"), `#${k}`);
  });
});

test("walking off a tram is noticed when the phone gives a fix every second, but no speed and no sensor", () => {
  const leg = { ...slowBus("TRAM", 5.6), realTime: true };
  const at = (s: number): Seen => (s < 446 ? { p: pt(Math.max(0, s * 5.6)) } : s < 466 ? { p: pt(2500) } : { p: pt(2500, (s - 466) * 1.3) });
  for (let seed = 1; seed <= 20; seed++) {
    const tr = start(), wobble = shaky(at, seed, { acc: 20, speed: false });
    let r: Where | undefined;
    for (let s = -60; s <= 640; s++) {
      const x = wobble(s)!, now = T0 + s * 1000;
      r = tr.update([leg], { pos: x.p!, accuracy: 20, speed: null, fixAt: now, activity: null, now });
      if (s < 440) assert.notStrictEqual(r.state, "done");
    }
    assert.strictEqual(r!.state, "done", `#${seed}`);
  }
});

test("leaving the exit by car is arriving, not 'carried past your stop'", () => {
  const at = (s: number): Seen => (s <= 1200 ? riding()(s) : s < 1215 ? { p: pt(20000), speed: 1, act: "walk" } : { p: pt(20000, (s - 1215) * 12), speed: 12, act: "vehicle" });
  often(one, -60, 1500, at, (seen, k) => assert.strictEqual(last(seen).state, "done", `#${k}`));
});

test("the phone slept through your stop and wakes kilometres past it, off to the side: never 'get off now'", () => {
  for (let deg = 0; deg < 360; deg += 30) for (const speed of [0, 25]) { // 0: straight on, 180: back where it came from, but not on the line
    const a = (deg * Math.PI) / 180, side = deg % 180 ? 0 : 900;
    const at = (s: number): Seen => { const d = 5200 + speed * (s - 1560); return s <= 600 ? riding()(s) : s < 1560 ? {} : { p: pt(20000 + d * Math.cos(a), d * Math.sin(a) + side), speed, act: speed ? "vehicle" : "still" }; };
    const seen = replay(start(), one, -60, 2100, at), woke = seen.slice((1560 + 60) / 5);
    assert.ok(woke.every((x) => x.state !== "alight"), `${deg}°, ${speed} m/s: ${states(woke)}`);
    if (deg <= 60 || deg >= 300) assert.ok(woke[0].offRoute && woke[0].stopsLeft === 0, `${deg}°, ${speed} m/s: past your stop`);
  }
  // far from the line in the middle of a late ride: that isn't past your stop
  const late = replay(start(), one, -60, 1300, (s) => (s <= 600 ? riding()(s) : s < 1280 ? {} : { p: pt(13000, 4000), speed: 20, act: "vehicle" }));
  assert.notStrictEqual(last(late).stopsLeft === 0 && last(late).offRoute, true);
});

test("GPS running speed turns 'walk' from the sensor into 'run'", () => {
  assert.strictEqual(last(replay(start(), one, -120, -110, (s) => ({ p: pt(-100, 600 + s * 3), speed: 3.1, act: "walk" }))).movedAs, "run");
});

test("walking up to the station is still 'on your way'; at the stop only near the boarding point or once you stand", () => {
  // from 320 m, along the track: "at the stop" may start in the last ~150 m, not 250 m before
  often(one, -300, -5, (s) => ({ p: pt(-320 + Math.min(320, (s + 300) * 1.3)), speed: s < -54 ? 1.3 : 0, act: s < -54 ? "walk" : "still" }), (seen, k) => {
    const i = seen.findIndex((x) => x.state === "atStop"), left = 320 - i * 5 * 1.3;
    assert.ok(i > 0 && left < 160, `#${k} ${left} m left`);
    assert.strictEqual(last(seen).state, "atStop");
  });
  // a pause on the way (lift, traffic light) doesn't keep saying "you're there"
  const pause = (s: number): Seen => (s < -240 ? { p: pt(20, 400 - (s + 400) * 1.3), speed: 1.3, act: "walk" } : s < -200 ? { p: pt(20, 192), speed: 0, act: "still" } : { p: pt(20, 192 - Math.min(192, (s + 200) * 1)), speed: 1, act: "walk" });
  const seen = replay(start(), one, -400, -5, pause);
  assert.strictEqual(last(seen).state, "atStop");
  assert.strictEqual(mid(seen, -400, -150).state, "heading");
});

test("standing far along a 400 m platform is there; a change half way to another level isn't yet", () => {
  for (const far of [-380, 380]) often(one, -300, -5, () => ({ p: pt(far), speed: 0, act: "still" }), (seen, k) => {
    assert.ok(seen.slice(8).every((x) => x.state === "atStop"), `${far} #${k}`);
  });
  const next: Leg[] = [{ ...second, fromPos: pt(0, 0), path: line(pt(0), pt(0, 9000), 90), toPos: pt(0, 9000), dep: iso(0), arr: iso(10), stops: [] }];
  const seen = replay(start(), next, -200, -5, (s) => ({ p: pt(240 - Math.min(240, (s + 200) * 1.3)), speed: 1.3, act: "walk" }));
  assert.strictEqual(mid(seen, -200, -110).state, "heading"); // 123 m to go, still walking
  assert.strictEqual(last(seen).state, "atStop");
});

test("rail joints in a tunnel feel like steps: still in the vehicle, until the exit is due", () => {
  const seen = replay(start(), one, -60, 1300, (s) => (s < 180 ? riding()(s) : { act: s < 1190 ? "walk" : s < 1215 ? "still" : "walk" }));
  assert.ok(seen.filter((_, i) => i * 5 - 60 > 240 && i * 5 - 60 < 1120).every((x) => x.movedAs === "vehicle" && x.state === "onboard"));
  assert.strictEqual(last(seen).state, "done");
  // late in the tunnel, joints all the way: the timetable's arrival alone doesn't end it
  const late = replay(start(), one, -60, 1380, (s) => (s < 180 ? riding()(s) : { act: "walk" }));
  assert.strictEqual(late.every((x) => x.state !== "done"), true);
});

test("the demo walks to the real destination, in every scenario, with and without a change", () => {
  const goal = pt(20300, 250), goal2 = pt(20250, 9300);
  const trips: Leg[][] = [[...one, aWalk({ dep: iso(20), arr: iso(26), path: [pt(20000), pt(20300), goal], toPos: goal })],
    [...two, aWalk({ dep: iso(36), arr: iso(42), toPos: goal2 })], two];
  for (const legs of trips) for (const scenario of ["ride", "tunnel", "run", "miss"] as const) {
    const j = buildJourney({ legs }, scenario), tr = start(), end = j[j.length - 1].to;
    const seen = replay(tr, legs, (j[0].from - T0) / 1000, (end - T0) / 1000 - 1, (s) => {
      const t = T0 + s * 1000, x = j.find((y) => t >= y.from && t < y.to)!, p = x.gps ? x.at(t) : null, q = p && x.at(Math.max(x.from, t - 1000));
      return p && q ? { p, speed: Math.hypot((p[1] - q[1]) * K, p[0] - q[0]) * M, act: x.activity } : { act: x.activity };
    });
    assert.strictEqual(last(seen).state, scenario === "miss" ? "missed" : "done", `${scenario} ${legs.length}`);
    if (scenario === "miss") continue;
    const dest = legs === trips[0] ? goal : legs === trips[1] ? goal2 : second.toPos!, p = j[j.length - 1].at(end - 1);
    assert.ok(metersToPath(p, [dest]) < 45, `${scenario} ends ${metersToPath(p, [dest])} m away`);
    assert.ok(!states(seen).includes("missed"));
  }
});

test("helper: distance to the line", () => {
  assert.ok(Math.abs(metersToPath(pt(5000, 40), train.path) - 40) < 2);
});

// ---- measured delay, and "is this really your train?" ----
const doubts = (seen: Where[]) => [...new Set(seen.map((x) => x.doubt?.why).filter(Boolean))];

test("8 min late without live data: measured after 2 minutes, the next stop moves with it", () => {
  const seen = replay(start(), one, -120, 1500, riding(480)), at = (s: number) => seen[(120 + s) / 5];
  assert.strictEqual(at(500).lag, null);                      // not sure yet
  for (const s of [700, 900, 1200, 1500]) assert.ok(Math.abs(at(s).lag! - 8) <= 1, `${s}: ${at(s).lag}`);
  assert.strictEqual(at(700).next!.time, iso(6 + at(700).lag!));
  assert.deepEqual(doubts(seen), []);
});

test("on time, front car or rear car: no delay, no doubt", () => {
  for (const seat of [200, 0, -200]) {
    const seen = replay(start(), one, -120, 1190, riding(0, seat));
    assert.ok(seen.every((x) => x.lag === null && x.doubt === null), String(seat));
  }
});

test("red signal for 6 min: the delay grows while it stands, and stays known when GPS is lost", () => {
  const seen = replay(start(), one, -60, 1000, (s) => (s < 200 ? riding()(s) : s < 560 ? { p: pt(north(200)), speed: 0, act: "vehicle" } : { act: "vehicle" })), at = (s: number) => seen[(60 + s) / 5];
  assert.ok(at(280).lag === null && at(550).lag! >= 3 && at(550).lag! <= 6, String(at(550).lag));
  assert.strictEqual(at(1000).lag, at(560).lag);
  assert.strictEqual(at(550).doubt, null);
});

test("a tunnel: the measured delay stays, and isn't counted twice when the live times catch up", () => {
  const ride = { ...train }, legs: Leg[] = [walk(-5, 0), ride], tr = start();
  const at = (s: number): Seen => (s < 1000 ? riding(360)(s) : { act: "vehicle" });
  const seen = replay(tr, legs, -60, 1400, at);
  assert.strictEqual(last(seen).lag, 6);
  assert.strictEqual(last(replay(tr, [legs[0], { ...ride, arr: iso(24) }], 1405, 1420, at)).lag, 2);
  assert.strictEqual(last(replay(tr, [legs[0], { ...ride, arr: iso(26) }], 1425, 1440, at)).lag, null);
});

test("an express seen once a second, on a line drawn with few points: it skipped the stop", () => {
  for (const [points, every] of [[40, 1], [40, 2], [40, 5], [200, 1], [1000, 1]]) {
    const leg = { ...train, path: line(pt(0), pt(20000), points) }, tr = start();
    let doubt: Where["doubt"] = null;
    for (let s = -30; s < 500 && !doubt; s += every) {
      const n = Math.max(0, s) * 16.7;
      ({ doubt } = tr.update([leg], { pos: [pt(n)[0], LON], accuracy: 15, speed: s > 0 ? 16.7 : 0, activity: s > 0 ? "vehicle" : "still", fixAt: T0 + s * 1000, now: T0 + s * 1000 }));
    }
    assert.deepEqual([doubt?.why, doubt?.stop], ["skipped", "Langen"], `${points} points, every ${every} s`);
  }
});

test("the server already knows the delay: nothing on top", () => {
  const later = { ...train, realTime: true, dep: iso(8), arr: iso(28), stops: train.stops.map((s) => ({ ...s, time: new Date(Date.parse(s.time) + 480000).toISOString() })) };
  assert.ok(replay(start(), [walk(-5, 0), later], 300, 1600, riding(480)).every((x) => x.lag === null));
});

test("an express on the same track: asks after the first stop it skips, once", () => {
  const tr = start(), seen = replay(tr, one, -60, 420, riding(0, 0, true));
  const i = seen.findIndex((x) => x.doubt);
  assert.deepEqual(seen[i].doubt, { why: "skipped", stop: "Langen" });
  assert.ok(i * 5 - 60 < 400);
  assert.deepEqual([last(seen).sure, last(seen).ask, last(seen).state], [false, "aboard", "onboard"]);
  tr.answer("aboard", T0 + 420000);
  assert.ok(replay(tr, one, 425, 1100, riding(0, 0, true)).every((x) => x.doubt === null));
});

test("no question when the stop is cancelled, GPS is rough or was gone there", () => {
  const without = { ...train, stops: train.stops.map((s) => ({ ...s, cancelled: true })) };
  assert.deepEqual(doubts(replay(start(), [walk(-5, 0), without], -60, 1100, riding(0, 0, true))), []);
  assert.deepEqual(doubts(replay(start(), one, -60, 1100, (s) => ({ ...riding(0, 0, true)(s), acc: 90 }))), []);
  assert.deepEqual(doubts(replay(start(), one, -60, 600, (s) => (s > 330 && s < 390 ? { act: "vehicle" } : riding(0, 0, true)(s)))), []);
});

test("running 3.5 min early: it may be another train", () => {
  const seen = replay(start(), one, -60, 500, (s) => (s < 20 ? riding()(s) : riding(-210)(s)));
  assert.deepEqual(doubts(seen), ["early"]);
});
