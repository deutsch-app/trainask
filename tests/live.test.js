import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.document ??= { addEventListener() {}, documentElement: { lang: "en" }, getElementById: () => null, querySelector: () => null };
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} }); globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} }; globalThis.ResizeObserver ??= globalThis.IntersectionObserver;
const { measured, brokenRide, check, checkedText, startLive, stopLive, lastConnection } = await import("../public/js/live.js");
const { state } = await import("../public/js/state.js");
const { setClock, resetClock } = await import("../public/js/clock.js");

const at = (base) => (min) => new Date(base + min * 60000).toISOString();
/** RE60 to B (arrives +20), 5 min walk, S8 at +26 – all from `base`. */
function tripAt(base, { gap = 26 } = {}) {
  const iso = at(base), ride = (tripId, line, dep, arr, o = {}) => ({ mode: "REGIONAL_RAIL", tripId, line, headsign: "Z", from: "A", to: "B", fromPos: [50, 8], toPos: [50.1, 8], fromStopId: "a", toStopId: "b", dep: iso(dep), depPlanned: iso(dep), arr: iso(arr), arrPlanned: iso(arr), track: "3", stops: [], path: [], ...o });
  const legs = [ride("one", "RE60", 0, 20, { stops: [{ name: "X", time: iso(6) }, { name: "Y", time: iso(12) }] }), { mode: "WALK", minutes: 2, meters: 120, dep: iso(20), arr: iso(22), stops: [], path: [] }, ride("two", "S8", gap, gap + 10)];
  return { legs, start: legs[0].dep, end: legs[2].arr, minutes: gap + 10, transfers: 1 };
}
const query = { from: { name: "A", place: "50,8" }, to: { name: "B", place: "50.1,8" } };
function ride(trip, where = null) { Object.assign(state, { live: true, where, alt: null, trips: [trip], sel: 0, run: { trips: [trip], sel: 0, lastQuery: query } }); }
async function withServer(reply, run) {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, o) => { const body = JSON.parse(o.body); calls.push([url, body]); const r = reply(url, body); if (r instanceof Error) throw r; return { ok: true, status: 200, json: async () => r }; };
  try { return await run(calls); } finally { globalThis.fetch = real; stopLive(); resetClock(); state.live = false; }
}
const soon = () => new Promise((r) => setTimeout(r, 20));

test("measured delay: later stops, arrival, walk and end move; the ride keeps its server times", () => {
  const T = Date.now(), iso = at(T), trip = tripAt(T), where = { state: "onboard", li: 0, lag: 3, next: { name: "Y" } };
  ride(trip, where);
  const m = measured(trip, where);
  assert.deepEqual(m.legs[0].stops.map((s) => s.time), [iso(6), iso(15)]);
  assert.deepEqual([m.legs[0].arr, m.legs[0].measured, m.legs[1].dep, m.legs[2].dep], [iso(23), 3, iso(23), iso(26)]);
  assert.equal(trip.legs[0].arr, iso(20));
  assert.equal(measured(trip, where), m);                                  // every second: no new work
  assert.equal(measured(trip, { ...where, lag: null }), trip);
});

test("a change that only breaks by the measured delay is at risk, not broken", () => {
  const T = Date.now(), trip = tripAt(T), where = { state: "onboard", li: 0, lag: 8, next: null };
  ride(trip, where);
  const m = measured(trip, where);
  assert.equal(m.legs[2].risk, true);
  assert.equal(brokenRide(m), -1);
  assert.equal(m.end, trip.end);
});

test("on top of the server's delay: `measured` is the whole delay", () => {
  const T = Date.now(), trip = tripAt(T), where = { state: "onboard", li: 0, lag: 2, next: null };
  trip.legs[0].arr = at(T)(24);
  ride(trip, where);
  assert.equal(measured(trip, where).legs[0].measured, 6);
});

test("the server didn't find the ride: never 'checked just now'", async () => {
  const trip = tripAt(Date.now() + 600000);
  let found = false;
  await withServer((url) => (url === "/api/status" ? { rides: [{ found, realTime: true }, { found: true, realTime: true }] } : { trips: [] }), async () => {
    ride(trip);
    startLive();
    assert.equal(checkedText(), "");
    await soon();
    const none = checkedText();
    assert.ok(none && !/gerade|just now/.test(none), none);
    found = true;
    await check();
    assert.match(checkedText(), /gerade geprüft|just now/);
    found = false;
    const real = Date.now;
    await check();
    Date.now = () => real() + 5 * 60000;
    try { assert.match(checkedText(), /(zuletzt geprüft|last checked) \d\d:\d\d/); } finally { Date.now = real; }
  });
});

/** Start at 23:00 German time; the next connections leave `gaps` minutes after ours. */
async function evening(gaps, { hour = 22, fail = false } = {}) {
  const T = Date.parse(`2026-12-15T${hour}:10:00Z`), trip = tripAt(T);
  trip.legs[0].tripId = `one-${hour}`; // real trip ids carry their date and time
  const next = gaps.map((g) => { const x = tripAt(T + g * 60000); x.legs[0].tripId = `n${g}`; return x; });
  return withServer((url) => (url !== "/api/refresh" ? { rides: [] } : fail ? new Error("down") : { trips: next }), async (calls) => {
    setClock({ at: T - 10 * 60000 });
    ride(trip);
    startLive();
    await soon();
    return [lastConnection(), calls.filter(([u]) => u === "/api/refresh").length, T];
  });
}
test("the next connection leaves hours later: warn, also over midnight", async () => {
  const [x, calls, T] = await evening([240, 300]);
  assert.deepEqual([x, calls], [{ time: at(T)(240), gap: 240 }, 1]);
});
test("another one soon, no answer, an error, or daytime: say nothing", async () => {
  assert.equal((await evening([30, 240], { hour: 21 }))[0], null);
  assert.equal((await evening([], { hour: 20 }))[0], null);
  assert.equal((await evening([240], { hour: 19, fail: true }))[0], null);
  assert.deepEqual((await evening([240], { hour: 12 })).slice(0, 2), [null, 0]);
});

test("the app is in the background: it goes on looking, half as often, only with notifications on", async () => {
  const { mock } = await import("node:test"), kept = {}, was = globalThis.localStorage, nav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const T = Date.now(), trip = tripAt(T + 600000);
  Object.defineProperty(globalThis, "localStorage", { value: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, configurable: true, writable: true });
  Object.defineProperty(globalThis, "navigator", { value: { serviceWorker: {} }, configurable: true });
  globalThis.Notification = { permission: "granted" };
  try {
    for (const [on, want] of [["1", 5], ["0", 0]]) {
      kept["al.note"] = on;
      mock.timers.enable({ apis: ["setInterval"] });
      await withServer(() => ({ rides: [{ found: true }, { found: true }] }), async (calls) => {
        ride(trip); startLive(); await soon();
        document.hidden = true;
        calls.length = 0;
        for (let s = 0; s < 300; s += 30) { mock.timers.tick(30_000); await soon(); }
        assert.equal(calls.filter(([u]) => u === "/api/status").length, want);
      });
      mock.timers.reset();
    }
  } finally {
    document.hidden = false; delete globalThis.Notification;
    Object.defineProperty(globalThis, "localStorage", { value: was, configurable: true, writable: true });
    if (nav) Object.defineProperty(globalThis, "navigator", nav);
  }
});
