// Reading places out of a question: spelling mistakes, no "nach", two places at once.
import { test } from "vitest";
import assert from "node:assert/strict";
import { config } from "../../server/config.ts";
import { spots } from "../../server/routes/spots.ts";
import { leftOut, placesIn, readPlaces, isBare } from "../../server/understand/spots.ts";
import { readAround, mentioned } from "../../server/understand/spotsAround.ts";
import { understand } from "../../server/understand/understand.ts";
import type { Entry } from "../../server/understand/spots.ts";
import { fake } from "./help.ts";

const stop = (name: string, called?: string): Entry[] => [name, called].filter((x) => x !== undefined).map((n): Entry => { const words = n.toLowerCase().replace(/ß/g, "ss").split(/[^a-z]+/).filter(Boolean); return { name, kind: "stop", words, key: words.join(""), place: "49.87,8.64" }; });
const STOPS = [...stop("Darmstadt Luisenplatz", "Luisenplatz"), ...stop("Darmstadt Rhein-/Neckarstraße", "Rhein-/Neckarstraße"), ...stop("Darmstadt Pallaswiesenstraße", "Pallaswiesenstraße")];
const read = (text: string) => { const q = readPlaces(text, STOPS); return q && [q.from, q.to, !!q.two]; };

test("spelling mistakes and missing words: still the right place", () => {
  for (const [text, to] of [["macfi darmstadt", "McFit, Darmstadt"], ["to macfi darmstadt", "McFit, Darmstadt"], ["mcfitt", "McFit"], ["mc donalds darmstat", "McDonald's, Darmstadt"], ["ikae frankfurt", "IKEA, Frankfurt"],
    ["darmsatd hbf", "Darmstadt Hbf"], ["frankfrut flughafn", "Flughafen Frankfurt"], ["luisen plaz", "Darmstadt Luisenplatz"], ["pallaswisen str", "Darmstadt Pallaswiesenstraße"], ["rein neckastarse", "Darmstadt Rhein-/Neckarstraße"],
    ["ich will zum luisenplaz", "Darmstadt Luisenplatz"], ["nahc mainz", "Mainz"], ["koeln", "Köln"], ["Lübeck", "Lübeck"]]) assert.deepEqual(read(text), [null, to, false], text);
});

test("two places: from and to if the words say so, else both ways are open", () => {
  assert.deepEqual(read("von luisnplatz macfit"), ["Darmstadt Luisenplatz", "McFit", false]);
  assert.deepEqual(read("nach mainz von darmstat"), ["Darmstadt", "Mainz", false]);
  assert.deepEqual(read("darmstadt frankfurt"), ["Darmstadt", "Frankfurt", true]);
  assert.deepEqual(read("rein neckastarse mcfit"), ["Darmstadt Rhein-/Neckarstraße", "McFit", true]);
});

test("not everything is a place: other words, similar towns, small words", () => {
  for (const text of ["wie geht es dir", "hello how are you", "engale darmsatd hbf", "mafia restaurant", "neckarstr 15 darmstadt", "von mainz", "maria", "markt", "frankfurt süd", "nach mainz nach ulm"]) assert.equal(read(text), null, text);
  assert.deepEqual(read("karlstadt"), [null, "Karlstadt", false], "not Karlsruhe or Darmstadt");
  assert.deepEqual(read("arnstadt"), [null, "Arnstadt", false]);
  assert.deepEqual([isBare("engale darmstadt hbf"), isBare("ich will nach mainz"), isBare("ulm hbf i want pizza")], [true, false, false]);
});

test("the marks are exactly the letters of the places", () => {
  const text = "engale darmsatd hbf", marks = placesIn(text, STOPS).map((s) => text.slice(s.start, s.end));
  assert.deepEqual(marks, ["darmsatd", "hbf"]);
  assert.deepEqual(placesIn("  nach Mainz, bitte").map((s) => [s.start, s.end]), [[7, 12]]);
});

/** A map that knows only these places. */
async function withMap(known: string[], job: () => Promise<void>) {
  const real = globalThis.fetch;
  globalThis.fetch = fake(async (url) => { const u = new URL(url), said = (u.searchParams.get("text") || "").toLowerCase(); return { ok: true, json: async () => (u.pathname.includes("map/stops") ? [] : known.filter((n: string) => said.includes(n.toLowerCase())).map((name: string) => ({ type: "PLACE", category: "town", name, lat: 49.7, lon: 8.6, country: "DE", areas: [], importance: 0.1 }))) }; });
  try { return await job(); } finally { globalThis.fetch = real; }
}
test("a real place keeps its name, however close it is to a bigger one", () => withMap(["Alsbach"], async () => {
  assert.equal((await readAround("alsbach", null))?.to, "alsbach");
  assert.equal((await readAround("darmstat", null))?.to, "Darmstadt");
  assert.deepEqual(await spots({ text: "alsbach" }), { marks: [[0, 7]], read: null });
  assert.deepEqual(await spots({ text: "macfi darmstadt" }), { marks: [[0, 15]], read: "McFit, Darmstadt" });
  assert.equal((await spots({ text: "engale darmsatd hbf" })).read, "Darmstadt Hbf");
  assert.deepEqual(await spots({ text: 5 }), { marks: [], read: null });
  assert.deepEqual(await mentioned("engale darmsatd hbf", null), ["Darmstadt Hbf"]);
}));

test("a word nobody knows is named, not dropped silently", () => {
  assert.equal(leftOut("xyzzyplof darmstadt", [null, "Darmstadt Hbf"]), "xyzzyplof");
  for (const [text, to] of [["macfi darmstadt", "McFit, Darmstadt"], ["hastane darmstadt", "Krankenhaus, Darmstadt"], ["leopold münchen", "Leopoldstraße, München"], ["ich will nach foo mainz", "Mainz"], ["darmstadt", "Darmstadt Hbf"]]) assert.equal(leftOut(text, [null, to]), null, text);
});

test("the AI keeps the unknown word and drops the town: the whole question is looked up", async () => {
  const was = { ...config.ai }, real = globalThis.fetch, log = console.log;
  Object.assign(config.ai, { provider: "groq", groqUrl: "http://ai.test" });
  console.log = () => {};
  let to = "xyzzyplof";
  globalThis.fetch = fake(async (url) => (String(url).includes("ai.test") ? { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify({ from: null, to }) } }] }) } : { ok: true, json: async () => [] }));
  try {
    assert.equal((await understand("xyzzyplof darmstadt")).to, "xyzzyplof darmstadt");
    to = "Ulm Hbf";
    const q = await understand("xyzzyplof ulm");
    assert.deepEqual([q.to, q.leftOut], ["Ulm Hbf", "xyzzyplof"]);
  } finally { globalThis.fetch = real; console.log = log; Object.assign(config.ai, was); }
});

test("two places without 'to': four trips to choose from, the two from your location last", () => withMap([], async () => {
  const q = await understand("darmstadt frankfurt");
  assert.deepEqual(q.trips!.map((x) => [x.from, x.to]), [["Darmstadt", "Frankfurt"], ["Frankfurt", "Darmstadt"], [null, "Darmstadt"], [null, "Frankfurt"]]);
}));
