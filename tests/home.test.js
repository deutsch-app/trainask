import { test } from "node:test";
import assert from "node:assert/strict";

// just enough of a page for the modules to load
const nothing = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => "" : nothing), apply: () => nothing, set: () => true });
globalThis.document ??= nothing;
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.addEventListener ??= () => {};
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };

const { partOf, putStop, validPicks, withPlaces, matching } = await import("../public/js/suggest.js");
const { direction, matches, upcoming } = await import("../public/js/route.js");

test("the part of the question you are typing", () => {
  const cases = {
    "mai": ["mai", "to"], "von dar": ["dar", "from"], "from dar": ["dar", "from"], "ab dar": ["dar", "from"], "nach Mainz von dar": ["dar", "from"],
    "von Darmstadt nach mai": ["mai", "to"], "to frank": ["frank", "to"], "morgen um 9 nach mai": ["mai", "to"], "how do i get to ber": ["ber", "to"], "zum fl": ["fl", "to"],
    "Neckarstraße 15": ["Neckarstraße 15", "to"], "Frankfurt am Main": ["Frankfurt am Main", "to"], "nach Rust in Baden": ["Rust in Baden", "to"],
  };
  for (const [text, [part, role]] of Object.entries(cases)) { const p = partOf(text); assert.deepEqual([p?.part, p?.role], [part, role], text); assert.equal(p.before + p.part, text); }
  for (const text of ["", "m", "ich will", "nach Mainz morgen", "nach Mainz um 9", "to Mainz at 9", "nach Mainz 9 Uhr", "nach Mainz 9:30", "nach Köln direkt", "nach Köln mit D-Ticket", "von Darmstadt nach", "nach Hause", "to work", "nach Mainz in 20 min", "nach Mainz\nund", `nach ${"x".repeat(41)}`]) assert.equal(partOf(text), null, text);
});

test("a tapped station goes where you were typing", () => {
  assert.deepEqual(putStop("mai", "Mainz Hbf").ready, true);
  assert.equal(putStop("morgen um 9 nach mai", "Mainz Hbf").text, "morgen um 9 nach Mainz Hbf");
  assert.deepEqual(putStop("von dar", "Darmstadt Hbf"), { text: "von Darmstadt Hbf nach ", role: "from", ready: false });
  assert.deepEqual(putStop("from dar", "Darmstadt Hbf"), { text: "from Darmstadt Hbf to ", role: "from", ready: false });
  assert.deepEqual(putStop("nach Mainz von dar", "Darmstadt Hbf"), { text: "von Darmstadt Hbf nach Mainz", role: "from", ready: true }); // the order that needs no AI
});

test("a tapped station only counts while the question still names it", () => {
  const picks = { fromPick: { name: "Darmstadt Hbf" }, toPick: { name: "Frankfurt (Main) Hbf" } };
  const sent = (text) => Object.keys(validPicks(picks, text)).join();
  assert.equal(sent("von Darmstadt Hbf nach Frankfurt (Main) Hbf"), "fromPick,toPick");
  assert.equal(sent("von Darmstadt nach Frankfurt (Main) Hbf morgen um 9"), "toPick");
  assert.equal(sent("von Frankfurt (Main) Hbf nach Darmstadt Hbf"), ""); // turned round
  assert.equal(sent("nach Frankfurt (Main) Hbfs"), "");
  assert.equal(sent("nach Frankfurt (Main) Hbf und dann nach Köln"), ""); // which one?
  assert.deepEqual(validPicks({ toPick: null }, "nach Mainz"), {});
});

test("home and work become the saved addresses", () => {
  const saved = { home: "Weg 1, Ulm", work: "Merck" }, say = (text) => withPlaces(text, saved).text;
  assert.equal(say("take me home"), "take me to Weg 1, Ulm");
  assert.equal(say("nach Hause"), "nach Weg 1, Ulm");
  assert.equal(say("von zu Hause nach Mainz"), "von Weg 1, Ulm nach Mainz");
  assert.equal(say("von der Arbeit nach Hause morgen um 5"), "von Merck nach Weg 1, Ulm morgen um 5");
  assert.equal(say("from home to work"), "from Weg 1, Ulm to Merck");
  assert.equal(say("to work at 9"), "to Merck at 9");
  assert.equal(say("ins Büro"), "nach Merck");
  for (const text of ["nach Hausen", "nach Homburg", "Home Depot", "zum Haus der Kunst", "Büro Müller", "work: Merck Tor 3", "zur Arbeit, also Merck", "to work at Merck", "nursing home Mainz", "Mannheim"]) assert.equal(say(text), text);
  assert.equal(withPlaces("zur Arbeit", { home: "x" }).missing, "work");
  assert.equal(withPlaces("nach Mainz", {}).missing, null);
});

test("the closest stop first, a misspelled one still found", () => {
  const stops = [{ name: "Darmstadt Schloss", km: 1 }, { name: "Darmstadt Luisenplatz", km: 0.2 }];
  assert.deepEqual(matching(stops, "darm").map((s) => s.km), [0.2, 1]);
  assert.equal(matching(stops, "luisnplatz")[0].name, "Darmstadt Luisenplatz");
});

const route = { a: { name: "Darmstadt Hbf", place: "49.8726,8.6302" }, b: { name: "Frankfurt Hbf", place: "50.1063,8.662" }, dir: "ab", at: null };
test("my route: which way", () => {
  const now = Date.parse("2026-12-24T10:00:00Z"), atB = { lat: 50.11, lon: 8.66 }, atA = { lat: 49.87, lon: 8.65 }, middle = { lat: 49.99, lon: 8.65 };
  assert.equal(direction(route, null, now), "ab");
  assert.equal(direction(route, atB, now), "ba");
  assert.equal(direction({ ...route, dir: "ba" }, atA, now), "ab");
  assert.equal(direction({ ...route, dir: "ba" }, middle, now), "ba"); // not clearly closer: as last time
  assert.equal(direction({ ...route, dir: "ab", at: now - 60 * 60000 }, atB, now), "ab"); // turned round by hand an hour ago
  assert.equal(direction({ ...route, dir: "ab", at: now - 121 * 60000 }, atB, now), "ba");
});

test("my route: recognised in both directions, also under another name nearby", () => {
  const { a, b } = route;
  assert.ok(matches(route, a, b) && matches(route, b, a));
  assert.ok(matches(route, { name: "Darmstadt Hauptbahnhof", place: "49.873,8.6315" }, b));
  assert.ok(!matches(route, a, { name: "Mainz Hbf", place: "50.0012,8.2587" }));
  assert.ok(!matches(null, a, b));
});

test("my route: departed ones vanish, cancelled ones of the next hour stand in between", () => {
  const now = Date.parse("2026-12-24T10:00:00Z"), at = (min) => new Date(now + min * 60000).toISOString();
  const trip = (min, o = {}) => ({ legs: [{ mode: "WALK", dep: at(min - 5) }, { mode: "RAIL", line: `RE${min}`, dep: at(min), depPlanned: at(min), ...o }] });
  const data = { trips: [trip(-1), trip(4), trip(20), trip(30, { cancelled: true }), trip(50), trip(70)], cancelledDepartures: [{ line: "S1", planned: at(10) }, { line: "S2", planned: at(61) }, { line: "S3", planned: at(-2) }] };
  assert.deepEqual(upcoming(data, now).map((x) => x.gone?.line ?? x.i), [1, "S1", 2, "RE30", 4]);
  assert.deepEqual(upcoming(data, now + 200 * 60000), []);
  assert.deepEqual(upcoming(null, now), []);
});
