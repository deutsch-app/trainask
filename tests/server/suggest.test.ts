import { test } from "vitest";
import assert from "node:assert/strict";
import { suggest } from "../../server/routes/suggest.ts";
import { findPlace } from "../../server/understand/places.ts";
import { toldBy } from "../../server/messages.ts";
import { oneEach } from "../../server/understand/suggest.ts";
import type { StopAt } from "../../server/understand/suggest.ts";
import { fake } from "./help.ts";

async function withMap(reply: (url: URL) => unknown, run: (calls: URL[]) => Promise<void>) {
  const real = globalThis.fetch, calls: URL[] = [];
  globalThis.fetch = fake(async (url) => { const u = new URL(url); calls.push(u); return { ok: true, json: async () => reply(u) }; });
  try { return await run(calls); } finally { globalThis.fetch = real; }
}
const stop = (name: string, lat: number, lon: number, modes = ["BUS"]) => ({ name, lat, lon, modes });
const place = (type: string, name: string, lat: number, lon: number, city: string, more = {}) => ({ type, name, lat, lon, areas: [{ name: city, adminLevel: 6, default: true }], ...more });

test("stops around you: one per name, closest first, asked only once", async () => {
  await withMap(() => [stop("Schloss", 49.88, 8.66), stop("Luisenplatz", 49.8727, 8.6516), stop("Luisenplatz", 49.8729, 8.6512, ["TRAM"]), stop("Hbf", 49.873, 8.63, ["REGIONAL_RAIL"])], async (calls: URL[]) => {
    const { stops } = await suggest({ lat: 49.8728, lon: 8.6512 });
    assert.deepEqual(stops.map((s) => s.name), ["Luisenplatz", "Schloss", "Hbf"]);
    assert.equal(stops[2].rail, true);
    await suggest({ lat: 49.8729, lon: 8.6513 });
    assert.equal(calls.length, 1);
  });
});

test("the first letters find the big stations without asking anyone", async () => {
  await withMap(() => [], async (calls: URL[]) => {
    assert.equal((await suggest({ text: "fr" })).stops[0].name, "Frankfurt (Main) Hbf");
    assert.ok((await suggest({ text: "mü" })).stops.some((s) => s.name === "München Hbf"));
    assert.equal(calls.length, 0);
    assert.deepEqual((await suggest({})).stops, []);
  });
});

test("a business, its street and its town: the right one, not just something in the town", async () => {
  const mcfit = place("PLACE", "McFit", 49.8819, 8.6427, "Darmstadt", { category: "fitness" });
  const reply = (u: URL) => {
    const text = u.searchParams.get("text")!.toLowerCase();
    if (text.includes("mcfit") && text.includes("pallas")) return [place("PLACE", "Nails in Darmstadt", 49.8717, 8.6543, "Darmstadt")];
    if (text.includes("mcfit")) return [place("PLACE", "McFit", 50.09, 8.76, "Offenbach", { category: "fitness" }), mcfit];
    return [place("STOP", "Darmstadt Pallaswiesenstraße", 49.8807, 8.6508, "Darmstadt")];
  };
  await withMap(reply, async () => {
    const p = await findPlace("McFit, Pallas, Darmstadt", { near: "49.873,8.63" });
    assert.equal(p.name, "McFit, Darmstadt");
  });
});

test("nothing fits: an error with what is close, never a random place", async () => {
  await withMap(() => [place("PLACE", "Nails in Darmstadt", 49.8717, 8.6543, "Darmstadt")], async () => {
    await assert.rejects(findPlace("Xyzzy, Darmstadt", { near: "49.873,8.63" }), (e) => toldBy(e).options?.[0].name === "Nails in Darmstadt");
  });
});

test("Munich is the city, not a hamlet with the same name closer to you", async () => {
  await withMap(() => [place("PLACE", "München", 48.137, 11.575, "München", { category: "place_6" }), place("PLACE", "München", 50.72, 14.08, "Velké Chvojno", { category: "hamlet" })], async () => {
    assert.equal((await findPlace("München", { near: "51.05,13.74" })).place, "48.137,11.575");
  });
});

test("one station under several names is shown once, with its best name", async () => {
  const rail = (name: string, lat: number, lon: number, importance = 0.07) => ({ name, lat, lon, rail: true, importance });
  const bus = (name: string, lat: number, lon: number) => ({ name, lat, lon, rail: false, importance: 0.07 });
  const names = (list: StopAt[]) => oneEach(list).map((s) => s.name);
  assert.deepEqual(names([rail("FRANKFURT(MAIN)HBF", 50.107, 8.664), rail("Frankfurt (M) Hbf", 50.107, 8.664), rail("Frankfurt (Main) Hauptbahnhof tief", 50.107, 8.663), rail("Frankfurt (Main) Hauptbahnhof", 50.107, 8.663), bus("Frankfurt Hbf", 50.107, 8.663), rail("Francfort sur le Main", 50.107, 8.662, 0.001)]), ["Frankfurt (Main) Hauptbahnhof"]);
  assert.deepEqual(names([rail("Mainz Hbf", 50.0012, 8.2587), rail("Mainz Römisches Theater", 49.9937, 8.2785)]), ["Mainz Hbf", "Mainz Römisches Theater"]);
  assert.deepEqual(names([rail("Frankfurt (Main) Hbf", 50.107, 8.663), bus("Frankfurt (Main) Hbf Südseite", 50.106, 8.664), bus("Hafenstraße", 50.107, 8.664)]).length, 3); // other stops stay
  await withMap(() => [place("STOP", "Frankfurt Hauptbahnhof", 50.106, 8.662, "Frankfurt", { country: "DE", importance: 0.07, modes: ["REGIONAL_RAIL"] })], async () => {
    const { stops } = await suggest({ text: "frankfurt h" });
    assert.equal(stops.filter((s) => /Frankfurt.*(Hbf|Hauptbahnhof)/.test(s.name)).length, 1);
    assert.deepEqual([stops[0].name, stops[0].lat], ["Frankfurt (Main) Hbf", 50.106]); // the big one takes the position found on the map
  });
});

test("what begins with your letters comes first, and small places abroad stay out", async () => {
  await withMap(() => [place("STOP", "Luino", 46, 8.7, "Luino", { country: "IT", importance: 0.0007, modes: ["REGIONAL_RAIL"] })], async () => {
    assert.equal((await suggest({ text: "mai" })).stops[0].name, "Mainz Hbf");
    assert.deepEqual((await suggest({ text: "lui" })).stops, []);
  });
});
