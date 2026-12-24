// The help sheet, "Money back?", and what the board says in the moments that count.
import { test } from "node:test";
import assert from "node:assert/strict";

const make = () => ({ dataset: {}, style: {}, classList: { contains: () => false, add() {}, remove() {}, toggle() {} }, setAttribute() {}, focus() {}, append() {}, querySelector: () => null, querySelectorAll: () => [], closest: () => null, addEventListener() {} });
const kept = {};
const set = (o) => { for (const [k, v] of Object.entries(o)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); };
set({
  document: { ...make(), documentElement: { lang: "de" }, body: make(), getElementById: () => ({ ...make(), querySelector: make }), createElement: make }, window: globalThis, location: { search: "", pathname: "/" },
  localStorage: { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, matchMedia: () => ({ matches: false, addEventListener() {} }), navigator: { language: "de" },
  IntersectionObserver: class { observe() {} unobserve() {} }, ResizeObserver: class { observe() {} unobserve() {} },
});
kept.lang = "de";
const { sentence, questions, whereYouAre } = await import("../public/js/help.js");
const { mayClaim, plannedRides, claimData } = await import("../public/js/rights.js");
const { boardFor, splitStrip, pressStop, spoken } = await import("../public/js/board.js");
const { handleFix } = await import("../public/js/location.js");
const { state } = await import("../public/js/state.js");
const { setClock, resetClock } = await import("../public/js/clock.js");

const iso = (min) => new Date(Date.now() + min * 60000).toISOString();
const ride = (o = {}) => ({ mode: "BUS", tripId: "b", line: "23", headsign: "Marktplatz", from: "Schule", to: "Darmstadt Hauptbahnhof", fromPos: [49.87, 8.63], toPos: [49.9, 8.63], dep: iso(5), depPlanned: iso(5), arr: iso(25), arrPlanned: iso(25), stops: [], path: [], ...o });
const text = (html) => html.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

test("the German sentences to show someone fit the vehicle", () => {
  const ask = (what, mode, line) => sentence(what, ride({ mode, line }));
  assert.match(ask("right", "BUS", "23"), /dieser Bus nach Darmstadt Hbf\?/);
  assert.match(ask("right", "TRAM", "3"), /diese Straßenbahn/);
  for (const mode of ["REGIONAL_RAIL", "SUBURBAN", "SUBWAY"]) assert.match(ask("right", mode, "X1"), /dieser Zug/);
  assert.match(ask("where", "SUBURBAN", "S3"), /die S3/);
  assert.match(ask("where", "REGIONAL_RAIL", "RE60"), /der RE60/);
  assert.match(ask("where", "BUS", "Bus 23"), /der Bus 23(?! *Bus)/);
  assert.doesNotMatch(ask("where", "BUS", "Bus 23"), /Bus Bus/);
  assert.match(ask("off", "BUS", "23"), /Darmstadt Hbf/);
  for (const what of ["right", "where", "off", "help"]) assert.doesNotMatch(ask(what, "BUS", "23"), /[{}]|undefined|hc\./);
  assert.ok(sentence("help", null).length > 10);
});

test("only the questions that make sense now", () => {
  assert.deepEqual(questions(ride(), "onboard"), ["right", "off", "help"]);
  assert.deepEqual(questions(ride(), "atStop"), ["right", "where", "off", "help"]);
  assert.deepEqual(questions(ride(), "heading"), ["where", "off", "help"]);
  assert.deepEqual(questions(null, "done"), ["help"]);
});

test("where you are: names from outside can't put anything into the page", () => {
  const legs = [ride({ from: "<img src=x>", headsign: "<b onclick=1>" })];
  for (const now of ["heading", "atStop", "onboard", "missed", "done"]) {
    const html = whereYouAre({ legs }, { state: now, li: 0, next: { name: "<script>", time: iso(3) } });
    assert.doesNotMatch(html, /<img|<script|onclick=1>/);
    assert.ok(text(html).includes("Darmstadt Hbf"));
  }
});

test("money back: an hour or more, with a train in it, never in practice mode", () => {
  const legs = [{ mode: "WALK" }, ride(), ride({ mode: "REGIONAL_RAIL", line: "RE60" })], promise = { planned: iso(0), rides: plannedRides({ legs }), to: "Ziel" };
  assert.equal(mayClaim(promise, new Date(Date.parse(promise.planned) + 60 * 60000).toISOString(), false), true);
  assert.equal(mayClaim(promise, new Date(Date.parse(promise.planned) + 59 * 60000).toISOString(), false), false);
  assert.equal(mayClaim(promise, iso(90), true), false);
  assert.equal(mayClaim({ ...promise, rides: plannedRides({ legs: [ride()] }) }, iso(90), false), false);
  for (const none of [null, undefined, { planned: iso(0) }]) assert.equal(mayClaim(none, iso(90), false), false);
  const data = claimData(promise, iso(90)).flat().join(" ");
  assert.match(data, /RE60/);
  assert.doesNotMatch(data, /23:|undefined|NaN/); // buses don't belong into the form
});

test("press STOP: only in a bus, and only once it has left the stop before yours", () => {
  const on = { state: "onboard", li: 0, stopsLeft: 1, clear: true };
  assert.match(pressStop(ride(), on), /STOP/);
  assert.equal(pressStop(ride(), { ...on, stopsLeft: 2 }), "");
  assert.equal(pressStop(ride(), { ...on, clear: false }), "");
  assert.equal(pressStop(ride(), { ...on, ask: true }), "");
  for (const mode of ["TRAM", "REGIONAL_RAIL", "SUBWAY"]) assert.equal(pressStop(ride({ mode }), on), "");
});

test("the train is divided: said until that station, not after it", () => {
  const train = ride({ mode: "REGIONAL_RAIL", stops: ["A", "B", "C"].map((name, i) => ({ name, time: iso(8 + i) })), split: { at: "B", to: "Ziel", others: ["X"] } });
  const at = (name) => splitStrip(train, { state: "onboard", li: 0, next: name && { name } });
  assert.match(at("A"), /B/);
  assert.match(at("B"), /B/);
  assert.equal(at("C"), "");
  assert.match(splitStrip(train, { state: "atStop", li: 0 }), /B/);
  assert.equal(splitStrip(ride(), { state: "atStop", li: 0 }), "");
});

test("a later ride is cancelled: the board still says which one to take first", () => {
  Object.assign(state, { live: true, alt: null, pos: null });
  const legs = [ride({ track: "6" }), ride({ tripId: "c", mode: "REGIONAL_RAIL", line: "RE60", from: "Darmstadt Hauptbahnhof", cancelled: true, dep: iso(35), arr: iso(50) })];
  const [color, html] = boardFor({ legs, start: legs[0].dep, end: legs[1].arr }, { state: "heading", li: 0 }, 1);
  assert.equal(color, "red");
  assert.match(text(html), /Zuerst:? 23 .*6/);
  const say = spoken({ legs: [ride({ cancelled: true })] }, { state: "heading", li: 0 }, 0);
  assert.doesNotMatch(say, /Unterwegs|Auf dem Weg/i); // nothing about how to catch a bus that doesn't run
});

test("far too late: the advice stays when its time has come; rough GPS never says 'hardly possible'", () => {
  const T = Date.now(), train = ride({ tripId: "far", mode: "REGIONAL_RAIL", line: "RE60", dep: new Date(T + 60000).toISOString() }), trip = { legs: [train], start: train.dep, end: train.arr };
  const where = { state: "heading", li: 0, movedAs: "walk", stopsLeft: 1 };
  const look = (accuracy, later = 0) => {
    setClock({ at: T + later });
    Object.assign(state, { live: true, alt: null, spot: null, mySpeed: 1.2, accuracy, pos: { lat: 49.855, lon: 8.63 }, lastFix: { lat: 49.855, lon: 8.63, t: T + later } });
    return boardFor(trip, where, -1);
  };
  try {
    assert.ok(!look(1500)[2]?.calm);
    assert.equal(look(10)[2]?.calm, true);
    assert.equal(look(10, 70_000)[2]?.calm, true);
  } finally { resetClock(); state.live = false; }
});

test("a rough point from a phone mast doesn't replace a good one of the last minute and a half", () => {
  const T = Date.now(), fix = (lat, accuracy, s) => handleFix({ lat, lon: 8.6, accuracy, t: T + s * 1000 });
  Object.assign(state, { lastFix: null, fixes: [], pos: null, accuracy: null });
  fix(49.8, 900, 0); assert.equal(state.pos.lat, 49.8);   // better than nothing
  fix(49.9, 12, 5); fix(49.95, 1500, 20); assert.equal(state.pos.lat, 49.9);
  fix(49.95, 1500, 120); assert.equal(state.pos.lat, 49.95);
});
