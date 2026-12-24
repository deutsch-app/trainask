import { test } from "node:test";
import assert from "node:assert/strict";
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const { createAlerts, leadTimes } = await import("../public/js/alerts.js");
const { state } = await import("../public/js/state.js");
const { changePace, paceFor } = await import("../public/js/pace.js");
const { createChase } = await import("../public/js/chase.js");

const T0 = Date.parse("2026-12-15T10:00:00Z"), iso = (s) => new Date(T0 + s * 1000).toISOString();
const leg = (id, from, to, o = {}) => ({ tripId: id, line: id, mode: "REGIONAL_RAIL", dep: iso(from), depPlanned: iso(from), arr: iso(to), arrPlanned: iso(to), track: "7", stops: [], ...o });

/** Ride `legs[0]` second by second; returns { ready: [seconds before arrival], off: [...] }. */
function ride(l, { fresh = () => true, km = null, step = 1 } = {}) {
  const a = createAlerts(), end = (Date.parse(l.arr) - T0) / 1000, seen = { ready: [], off: [], track: [] };
  for (let s = 0; s <= end + 20; s += step) {
    const gps = fresh(s), v = km ? (km * 1000) / end : null, metersLeft = km ? Math.max(0, km * 1000 - v * s) : null;
    const state = gps && metersLeft != null && metersLeft < 1500 ? "alight" : "onboard"; // what the tracker does
    a.update({ legs: [l], where: { state, li: 0, stopsLeft: 1 }, now: T0 + s * 1000, fresh: gps, metersLeft, speed: v }).events.forEach((e) => seen[e.kind].push(end - s));
  }
  return seen;
}

for (const kmh of [60, 100, 200]) test(`get off alarm at ${kmh} km/h: both stages once, with time to pack`, () => {
  const s = ride(leg("A", 0, 1200), { km: kmh / 3 });
  assert.deepEqual([s.ready, s.off.length], [[300], 1]);
  assert.ok(s.off[0] >= 74 && s.off[0] < 95, `${s.off[0]} s before`);
});

test("tunnel: rings earlier than with GPS, once", () => {
  const s = ride(leg("A", 0, 1200), { km: 20, fresh: (t) => t < 300 });
  assert.deepEqual([s.ready, s.off], [[420], [120]]);
});

test("GPS comes and goes: still once each", () => {
  const s = ride(leg("A", 0, 1200), { km: 20, fresh: (t) => t % 60 < 30 });
  assert.deepEqual([s.ready.length, s.off.length], [1, 1]);
});

test("bus, tram and U-Bahn: 2 minutes", () => {
  for (const mode of ["BUS", "TRAM", "SUBWAY"]) assert.deepEqual(ride(leg("B", 0, 900, { mode })).ready, [120]);
});

test("one stop of 90 seconds: not when you get on, both once, in order", () => {
  const s = ride(leg("U", 0, 90, { mode: "SUBWAY" }));
  assert.deepEqual([s.ready.length, s.off.length], [1, 1]);
  assert.ok(s.ready[0] <= 45 && s.off[0] < s.ready[0]);
});

test("the delay your phone measured moves the alarm", () => {
  const a = createAlerts(), at = (l) => a.update({ legs: [l], where: { state: "onboard", li: 0, stopsLeft: 2 }, now: T0 + 1000 * 1000 }).stage;
  assert.equal(at(leg("A", 0, 1200, { arr: iso(1680) })), "");
  assert.ok(leadTimes(leg("A", 0, 1200), false).off > leadTimes(leg("A", 0, 1200), true).off);
});

test("platform 7 -> 3 while you wait: one alarm, stays until you're there", () => {
  const a = createAlerts(), look = (track, s) => a.update({ legs: [leg("A", 600, 1200, { track })], where: { state: "atStop", li: 0 }, now: T0 + s * 1000 });
  assert.deepEqual([look("7", 0).events, look("7", 1).moved], [[], null]);
  const r = look("3", 2);
  assert.deepEqual([r.events.map(({ kind, li, from, to }) => ({ kind, li, from, to })), r.moved], [[{ kind: "track", li: 0, from: "7", to: "3" }], { li: 0, from: "7", to: "3" }]);
  assert.deepEqual([look("3", 3).events, look("3", 400).moved?.to], [[], "3"]);
  const kept = JSON.parse(JSON.stringify(a.serialize())), b = createAlerts(); // reload
  b.restore(kept);
  assert.equal(b.update({ legs: [leg("A", 600, 1200, { track: "3" })], where: { state: "atStop", li: 0 }, now: T0 }).moved?.to, "3");
  a.there();
  assert.equal(look("3", 401).moved, null);
});

test("platform changed: getting on clears it; back to the old one clears it; none known yet is no change", () => {
  const legs = (track) => [leg("A", 600, 1200, { track })], go = (a, track, state = "atStop") => a.update({ legs: legs(track), where: { state, li: 0, stopsLeft: 3 }, now: T0 });
  const a = createAlerts(); go(a, "7"); go(a, "3");
  assert.equal(go(a, "3", "onboard").moved, null);
  const b = createAlerts(); go(b, "7"); go(b, "3");
  const back = go(b, "7");
  assert.deepEqual([back.moved, back.events], [null, []]); // you still stand there: no second alarm
  const c = createAlerts(); go(c, "");
  assert.equal(go(c, "3").events.length, 0);
});

test("rang early in a tunnel, and the stop is still ahead when GPS returns: once more, not twice", () => {
  const a = createAlerts(), l = leg("A", 0, 1200), offs = [];
  for (let s = 0; s <= 1700; s++) { // really 8 min late; no GPS from 600 to 1200
    const fresh = s < 600 || s > 1200, metersLeft = Math.max(0, (1680 - s) * 16);
    a.update({ legs: [l], where: { state: fresh && metersLeft < 1500 ? "alight" : "onboard", li: 0, stopsLeft: 1 }, now: T0 + s * 1000, fresh, metersLeft, speed: 16 }).events.forEach((e) => e.kind === "off" && offs.push(s));
  }
  assert.equal(offs.length, 2);
  assert.ok(offs[0] < 1200 && 1680 - offs[1] >= 70 && 1680 - offs[1] <= 100, offs.join());
});

test("not heard: it comes again until it is, or until you tap", () => {
  const a = createAlerts(), look = (s) => a.update({ legs: [leg("A", 0, 1200)], where: { state: "onboard", li: 0, stopsLeft: 1, ask: "aboard" }, now: T0 + s * 1000 }).events;
  const [e] = look(1000);
  a.again(e);
  assert.equal(look(1001)[0]?.kind, "ready");
  assert.equal(look(1002).length, 0);
  a.again(e); a.heard();
  assert.equal(look(1003).length, 0);
});

test("a change of 2, 6 and 20 minutes: the pace shown before you arrive", () => {
  const legs = (min) => [leg("A", 0, 1200, { toLevel: 0 }), { mode: "WALK", minutes: 3, meters: 200 }, leg("B", 1200 + min * 60, 3000, { fromLevel: 1 })];
  assert.deepEqual([2, 6, 20].map((m) => changePace(legs(m), 2).key), ["run", "easy", "easy"]);
  assert.equal(changePace(legs(6), 2).floors, 1);
});

test("more time: slower paces, and never a jog or a run", () => {
  state.moreTime = true;
  try {
    for (let m = 20; m < 1500; m += 20) assert.ok(["easy", "fast", "no"].includes(paceFor(m, 200).key));
    for (const meters of [40, 100, 230, 300, 600]) { const c = createChase().update({ key: "x", meters, secs: 180, at: 0, norun: true }); assert.ok(c.calm || c.i <= 1, `${meters} m`); }
  } finally { state.moreTime = false; }
});

test("won't make it: one bad fix doesn't end the chase, four seconds do", () => {
  const c = createChase(), at = (meters, s) => c.update({ key: "x", meters, secs: 200 - s, at: s * 1000 }).calm;
  assert.equal(at(500, 0), false);
  assert.deepEqual([at(1500, 1), at(490, 2), at(1500, 3), at(1500, 8)], [false, false, false, true]);
});

test("rough or old GPS: no speed is claimed", () => {
  const c = createChase().update({ key: "x", meters: 400, secs: 180, speed: 3, at: 0, vague: true });
  assert.deepEqual([c.you, c.verdict], [null, ""]);
});

test("the platform changes twice: the sign keeps where you stood, the voice says what it said last", () => {
  const a = createAlerts(), look = (track, s) => a.update({ legs: [leg("A", 600, 1200, { track })], where: { state: "atStop", li: 0 }, now: T0 + s * 1000 });
  look("6", 0); look("9", 2);
  const r = look("11", 4);
  assert.deepEqual([r.events.map((e) => [e.from, e.to]), [r.moved.from, r.moved.to]], [[["9", "11"]], ["9", "11"]]);
  assert.equal(look("6", 6).moved, null); // back to where you still stand
});

test("rolling into the stop before yours: no 'get off' before it has left", () => {
  const a = createAlerts(), go = (clear) => a.update({ legs: [leg("A", 0, 600)], where: { state: "onboard", li: 0, stopsLeft: 1, clear }, now: T0 + 590_000, metersLeft: 300, speed: 10 });
  assert.notEqual(go(false).stage, "off");
  assert.equal(go(true).stage, "off");
});
