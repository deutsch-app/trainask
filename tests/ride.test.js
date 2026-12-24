// The live screen as a whole, in a page made of nothing: what rings, what stops, what the arrival screen claims.
import { test, mock } from "node:test";
import assert from "node:assert/strict";

const T0 = Date.parse("2026-12-15T10:00:00Z");
mock.timers.enable({ apis: ["setInterval", "setTimeout", "Date"], now: T0 });

// ---- a page: every element exists, keeps its texts, and finds nothing inside ----
const make = () => { const e = { dataset: {}, hidden: false, textContent: "", innerHTML: "", className: "", style: {}, on: {}, isConnected: true, clientWidth: 0,
  classList: { contains: (c) => ` ${e.className} `.includes(` ${c} `), add() {}, remove() {}, toggle() {} }, setAttribute() {}, focus() {}, append() {}, remove() {}, replaceChildren() {}, scrollTo() {}, scrollIntoView() {},
  querySelector: () => null, querySelectorAll: () => [], closest: () => null, addEventListener: (type, fn) => { (e.on[type] ||= []).push(fn); } }; return e; };
const byId = new Map(), $ = (id) => byId.get(id) || byId.set(id, make()).get(id);
const set = (o) => { for (const [k, v] of Object.entries(o)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
const store = { lang: "en" }, chimes = [], said = [];
let locks = 0;
class AudioContext {
  static ready = true;
  destination = {}; currentTime = 0;
  get state() { return AudioContext.ready ? "running" : "interrupted"; }
  createOscillator() { const o = this.createGain(); o.start = () => chimes.push(Date.now()); return o; }
  createGain() { return { connect: (x) => x, frequency: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, start() {}, stop() {} }; }
  resume() {} suspend() {}
}
set({
  document: Object.assign(make(), { documentElement: Object.assign(make(), { lang: "en" }), body: make(), getElementById: $, createElement: make, fonts: { ready: Promise.resolve() } }),
  localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, location: { search: "", pathname: "/" }, window: globalThis,
  history: { state: null, replaceState() {}, pushState() {} }, matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {}, removeEventListener() {},
  navigator: { language: "en", onLine: true, vibrate() {}, audioSession: { type: "auto" }, wakeLock: { request: async () => { locks++; return { release: async () => { locks--; } }; } } },
  IntersectionObserver: class { observe() {} unobserve() {} }, ResizeObserver: class { observe() {} unobserve() {} }, AudioContext,
  speechSynthesis: { speak: (u) => u.text && said.push(u.text), cancel() {} }, SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
  fetch: async () => ({ ok: true, status: 200, json: async () => ({ rides: [], trips: [] }) }),
});
const status = make(); $("loc").querySelector = () => status;
const { state } = await import("../public/js/state.js");
(await import("../public/js/views.js")).initViews();
const { startRide, endRide, tick } = await import("../public/js/ride.js");
const { handleFix, takenAt } = await import("../public/js/location.js");

const iso = (min) => new Date(T0 + min * 60000).toISOString(), pt = (km) => [50 + km / 111.32, 8];
/** 20 km in 20 minutes with one stop halfway; `skip`: how far along the drawn stops are. */
const ride = (o = {}) => ({ mode: "REGIONAL_RAIL", tripId: "T1", line: "RB75", headsign: "North", from: "A", to: "Goal", fromStopId: "a", toStopId: "b", fromPos: pt(0), toPos: pt(20), dep: iso(0), depPlanned: iso(0), arr: iso(20), arrPlanned: iso(20),
  track: "1", trackPlanned: "1", minutes: 20, path: Array.from({ length: 81 }, (_, i) => pt(i / 4)), stops: [{ name: "Mid", time: iso(10), pos: pt(10) }], ...o });

/** Ride from minute -1 on. km(min) -> where you are, null = no GPS. Returns the minutes at which it rang. */
function travel(until, km, { legs = [ride()], store: keep = {}, each = () => {} } = {}) {
  mock.timers.setTime(T0 - 60_000);
  for (const k of Object.keys(store)) delete store[k];
  Object.assign(store, keep);
  chimes.length = said.length = 0;
  Object.assign(state, { pos: null, accuracy: null, lastFix: null, fixes: [], mySpeed: null, moveSpeed: null, trips: [{ legs, start: legs[0].dep, end: legs.at(-1).arr, minutes: 20, transfers: 0 }], sel: 0, lastQuery: { from: { name: "A", place: "50,8" }, to: { name: "Goal", place: "50.2,8" } } });
  startRide();
  for (let s = -59; s <= until * 60; s++) {
    mock.timers.tick(1000);
    const p = km(s / 60);
    if (p != null) handleFix({ lat: pt(p)[0], lon: 8, accuracy: 10, speed: (Math.abs(km(s / 60 + 0.01) - km(s / 60 - 0.01)) * 1000) / 1.2, t: Date.now() });
    each(s / 60);
  }
  return [...new Set(chimes)].map((x) => (x - T0) / 60000);
}
const near = (list, want, off = 0.8) => { assert.equal(list.length, want.length, list.join()); list.forEach((x, i) => assert.ok(Math.abs(x - want[i]) <= off, `${list} instead of ${want}`)); };
/** Drives 1 km a minute from `late` on and stands at Mid for half a minute. */
const drive = (late = 0) => (m) => { const x = m - late; return x <= 0 ? 0 : x < 9.5 ? (x / 9.5) * 10 : x < 10 ? 10 : Math.min(20, x); };

test("location off, nobody answers: get ready and get off ring once each, and say what they assume", () => {
  near(travel(19.5, () => null, { store: { "al.voice": "1" } }), [13, 18]);
  assert.equal(state.where.ask, "aboard");
  assert.match(said[0], /^If you're on the RB75: Get ready/);
  assert.match($("b-in").innerHTML, /Get off[\s\S]*data-do="aboard"/);
  endRide();
});

test("the only stop is skipped, nobody answers: still once each", () => {
  near(travel(19.8, (m) => Math.max(0, Math.min(20, m))), [15, 18.6]);
  assert.equal(state.where.doubt?.why, "skipped");
  endRide();
});

test("6 min late, then a tunnel until the end: rings for the real arrival", () => {
  near(travel(25.5, (m) => (m < 17 ? drive(6)(m) : null)), [19, 24], 1.2);
  endRide();
});

test("no sound yet (after a reload, during a call): rings as soon as it can", () => {
  AudioContext.ready = false;
  near(travel(17, drive(), { each: (m) => { if (m >= 16) AudioContext.ready = true; } }), [16], 0.1);
  AudioContext.ready = true;
  assert.equal(navigator.audioSession.type, "playback");
  endRide();
});

test("'Wake me' repeats, and stops when you got off", () => {
  const on = ride({ tripId: "T2", line: "RE2", from: "Goal", to: "End", fromPos: pt(20), toPos: pt(40), dep: iso(50), depPlanned: iso(50), arr: iso(70), arrPlanned: iso(70), path: [pt(20), pt(40)], stops: [] });
  const rang = travel(32, (m) => (m < 21 ? drive()(m) : 20 + Math.min(0.5, (m - 21) * 0.08)), { legs: [ride(), on], store: { "al.wake": "1" } });
  assert.ok(rang.filter((m) => m < 20).length > 40);
  assert.equal(state.where.li, 1);
  assert.ok(rang.at(-1) < 26, `last at ${rang.at(-1)}`);
  endRide();
});

test("5 min late on the way, on time in the end: the arrival screen doesn't claim a delay", () => {
  const km = (m) => (m < 11 ? drive(5)(m) : Math.min(20, drive(5)(11) + ((m - 11) * (20 - drive(5)(11))) / 9));
  let seen = 0;
  travel(24, (m) => (m < 20.5 ? km(m) : 20 + (m - 20.5) * 0.08), { each: () => { if (state.where?.lag) seen++; } });
  assert.equal(state.where.state, "done");
  assert.ok(seen > 0, "a delay was measured on the way");
  assert.match($("b-in").innerHTML, /Exactly as planned/);
  endRide();
});

test("after arriving: no lock, and the trip ends by itself after 10 minutes", async () => {
  travel(24, (m) => (m < 20.5 ? drive()(m) : 20 + (m - 20.5) * 0.08));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([state.where.state, state.live, locks], ["done", true, 0]);
  mock.timers.tick(11 * 60_000);
  assert.equal(state.live, false);
});

test("underground, last fix a minute old: no race, just the platform", async () => {
  const { boardFor } = await import("../public/js/board.js");
  const at = (age) => {
    mock.timers.setTime(T0 - 120_000);
    Object.assign(state, { live: true, spot: null, alt: null, accuracy: 15, mySpeed: 1.4, pos: { lat: pt(-0.23)[0], lon: 8 }, lastFix: { lat: 50, lon: 8, t: Date.now() - age * 1000 } });
    return boardFor({ legs: [ride({ tripId: `u${age}`, track: "3" })] }, { state: "heading", li: 0, movedAs: "walk", stopsLeft: 0 }, -1);
  };
  assert.equal(at(20)[0], "run");
  for (const age of [90, 300]) { const [color, html, run] = at(age); assert.deepEqual([color, run], ["blue", undefined]); assert.match(html, /No GPS: go to <strong>platform 3/); }
  state.live = false;
});

test("'Wake me' in the bar: switches the sound on with it, and off again stops the ringing but keeps the sound", async () => {
  const { toggleWake, isOn } = await import("../public/js/alarm.js");
  store["al.sound"] = "0"; store["al.wake"] = "0";
  assert.deepEqual([toggleWake(), isOn("sound")], [true, true]);
  assert.deepEqual([toggleWake(), isOn("sound")], [false, true]);
});

test("a phone whose clock is wrong: a new GPS reading still counts as new, a late one as old", () => {
  const at = 1_800_000_000_000, ahead = 50_000;
  for (let s = 0; s < 5; s++) assert.equal(takenAt(at + s * 1000 - ahead, at + s * 1000), at + s * 1000);
  assert.equal(takenAt(at + 5000 - ahead, at + 25_000), at + 5000);      // reached the page 20 s late
  assert.equal(takenAt(undefined, at), at);
});

test("the chance to catch the 8: shown on the way, a question on arrival, gone after two looks that say so", async () => {
  const { boardFor } = await import("../public/js/board.js");
  const { chanceNow, chanceChecked, hopeFor, listQuestion } = await import("../public/js/ahead.js");
  const t0 = Date.now(), at = (m) => new Date(t0 + m * 60000).toISOString();
  const leg = (line, a, b, o = {}) => ({ mode: "TRAM", tripId: line, line, headsign: "x", from: "s", to: "t", fromStopId: `de:1:${line}f:1`, toStopId: `de:1:goal:1`, dep: at(a), depPlanned: at(a), arr: at(b), arrPlanned: at(b), stops: [], alerts: [], minutes: b - a, realTime: true, ...o });
  const trip = () => ({ legs: [leg("H", -4, -1), leg("4", 8, 11)], start: at(-4), end: at(11), chance: { tripId: "8", line: "8", with: "H", dep: at(0), depPlanned: at(-3), live: true, end: at(4), stop: "square", stopId: "de:1:sq:4", goalId: "de:1:goal:1" } });
  const x = trip();
  state.lastFix = { t: t0 };
  assert.equal(chanceNow(x, { li: 0, state: "onboard" }).where, "riding");
  state.lastFix = null; // no location: the bus is due there a minute ago, so it asks, and names the safe ride
  assert.deepEqual([chanceNow(x, { li: 0, state: "alight" }).where, chanceNow(x, { li: 0, state: "alight" }).li], ["there", 1]);
  assert.match(boardFor(x, { li: 0, state: "onboard" }, -1)[1], /ah\.out|Erst in|First get off at/, "you may still be on the bus: it keeps saying where to get off");
  assert.equal(chanceNow({ ...x, legs: [leg("H", -4, 1), x.legs[1]] }, { li: 0, state: "onboard" }).where, "riding", "not there yet");
  assert.equal(chanceNow(x, { li: 0, state: "boarding" }), null, "not on the bus yet");
  assert.equal(chanceNow(x, { li: 1, state: "heading" }).where, "there");
  assert.equal(chanceNow({ ...x, chance: { ...x.chance, dep: at(-2) } }, { li: 1, state: "atStop" }), null, "live: it left 2 minutes ago");
  assert.ok(chanceNow({ ...x, chance: { ...x.chance, dep: at(-4), live: false } }, { li: 1, state: "atStop" }), "no live data: worth a look");
  chanceChecked(x, { found: true, realTime: true, dep: at(2), arr: at(6) });
  assert.deepEqual([x.chance.dep, x.chance.end], [at(2), at(6)]);
  const gone = { found: true, realTime: true, dep: at(-4), arr: at(0) };
  chanceChecked(x, gone); assert.ok(!x.chance.off, "once may be a jump in the data");
  chanceChecked(x, gone); assert.ok(x.chance.off);
  // a change that fails by a minute: remembered for the way round; by five: not
  const broken = (a) => ({ legs: [leg("H", -4, 3), leg("8", a, 9)], end: at(12) });
  assert.equal(hopeFor(broken(2), 1, 0).tripId, "8");
  assert.equal(hopeFor(broken(-2), 1, 0), null);
  assert.equal(hopeFor({ ...broken(2), legs: [leg("H", -4, 3), leg("8", 2, 9, { cancelled: true })] }, 1, 0), null);
  // the list: only for "now"
  const list = [{ legs: [{ mode: "WALK", minutes: 2 }, leg("4", 8, 11), { mode: "WALK", minutes: 12 }], end: at(23) }], to = { name: "Gym", place: "49,8" };
  assert.deepEqual(listQuestion(list, { to }, t0).goals, [{ stopId: "de:1:goal:1", rest: 12 }]);
  assert.equal(listQuestion(list, { to, time: at(60) }, t0), null);
  assert.equal(listQuestion(list, { to, arriveBy: true }, t0), null);
});
