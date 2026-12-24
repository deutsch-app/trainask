import { test } from "vitest";
import assert from "node:assert/strict";
import { rank, fits, onlySaid } from "../../server/understand/match.ts";
import { findPlace } from "../../server/understand/places.ts";
import type { Pos } from "../../shared/contracts.ts";
import type { RawPlace } from "../../server/timetable/planner.ts";
import { fake } from "./help.ts";

const FRANKFURT: Pos = [50.107, 8.663], DRESDEN: Pos = [51.05, 13.74], HANNOVER: Pos = [52.37, 9.73];
const stop = (name: string, lat: number, lon: number) => ({ type: "STOP" as const, name, lat, lon });
const first = (name: string, list: RawPlace[], center: Pos | null) => rank(name, list, center)[0];

test("a closer station with another name never wins", () => {
  const list = [stop("Köln Hbf", 50.943, 6.959), stop("Bonn Hauptbahnhof", 50.732, 7.097), stop("Aachen Hauptbahnhof", 50.768, 6.091)];
  assert.equal(first("Köln Hbf", list, FRANKFURT).name, "Köln Hbf");
  assert.equal(first("Koeln Hauptbahnhof", list, FRANKFURT).name, "Köln Hbf");
});

test("the city wins over a small place with a similar name nearby", () => {
  const list = [{ type: "PLACE", name: "München", lat: 48.137, lon: 11.575 }, stop("München Hbf", 48.14, 11.56), stop("München (EE)", 51.6, 13.3)];
  assert.equal(first("München", list, DRESDEN).name, "München");
});

test("a name that exists many times: the one near you", () => {
  const at = (lat: number, lon: number) => ({ type: "ADDRESS", name: "Hauptstraße 5", lat, lon });
  assert.equal(first("Hauptstraße 5", [at(48.7, 9.1), at(51.1, 13.0), at(52.4, 9.7)], HANNOVER).lat, 52.4);
});

const P = (type: string, name: string, lat: number, lon: number, city: string, more = {}) => ({ type, name, lat, lon, country: "DE", areas: [{ name: city, adminLevel: 6, default: true }], ...more });
const HERE: Pos = [49.873, 8.651];
test("whole words beat words that only begin the same", () => {
  assert.equal(first("Rewe, Darmstadt", [P("PLACE", "Reweda", 49.861, 8.638, "Darmstadt"), P("PLACE", "REWE", 49.882, 8.644, "Darmstadt")], HERE).name, "REWE");
});
test("a place abroad with the same name, a car park beside it: not what you meant", () => {
  assert.equal(first("Halle", [{ ...P("STOP", "Halle", 50.734, 4.241, "Halle"), country: "BE", importance: 0.006 }, P("PLACE", "Halle", 51.482, 11.971, "Halle (Saale)", { category: "place_6" })], HERE).country, "DE");
  assert.equal(first("Universitätsklinikum", [P("PLACE", "Universitätsklinikum Parkhaus", 49.419, 8.661, "Heidelberg", { category: "parking_16" }), P("PLACE", "Universitätsklinikum Heidelberg", 49.418, 8.661, "Heidelberg", { category: "hospital_14" })], HERE).category, "hospital_14");
});
test("the suburb you're close to, not a village elsewhere", () => {
  assert.equal(first("Eberstadt", [P("PLACE", "Eberstadt", 49.18, 9.32, "Heilbronn", { category: "village" }), P("PLACE", "Eberstadt", 49.817, 8.644, "Darmstadt", { category: "suburb" })], HERE).lat, 49.817);
});
test("half a name is not enough", () => {
  assert.equal(fits("Hofgut Quatschmania 7", P("ADDRESS", "Am Hofgut", 50.147, 8.614, "Frankfurt am Main", { houseNumber: "7" })), false);
  assert.equal(fits("Ausländerbehörde, Darmstadt", P("PLACE", "Ausländerbehörde", 50.835, 10.951, "Arnstadt"), HERE), false);
  assert.equal(fits("darmsatd", P("STOP", "Darmstadt Hbf", 49.873, 8.63, "Darmstadt")), true);
});
test("two towns with the same name: the one that has the place", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = fake(async (url) => {
    const text = new URL(url).searchParams.get("text");
    const park = P("STOP", "Rust, Europa-Park", 48.269, 7.722, "Rust"), rusts = [P("PLACE", "Rust", 47.8, 16.67, "Rust", { category: "town", country: "AT" }), P("PLACE", "Rust", 48.266, 7.725, "Rust", { category: "village" })];
    return { ok: true, json: async () => (/europa/i.test(text ?? "") ? [park] : rusts) };
  });
  try { assert.equal((await findPlace("Europa-Park, Rust", { near: "49.873,8.651" })).name, "Rust, Europa-Park"); } finally { globalThis.fetch = real; }
});
test("a city gate or a church is not a city", () => {
  const gate = P("PLACE", "Brandenburger Tor", 52.4, 13.048, "Potsdam", { category: "city_gate_14" }), berlin = P("PLACE", "Brandenburger Tor", 52.516, 13.378, "Berlin", { category: "attraction_12" });
  assert.equal(first("Brandenburger Tor", [gate, berlin], [52.52, 13.4]).lat, 52.516);
  const far = P("PLACE", "Marienkirche", 52.36, 14.06, "Fürstenwalde", { category: "place_of_worship_14" }), near = P("PLACE", "Marienkirche", 52.52, 13.407, "Berlin", { category: "place_of_worship_14" });
  assert.equal(first("Marienkirche", [far, near], [52.52, 13.4]).lat, 52.52);
});
test("the AI can't add a street or town nobody typed", () => {
  assert.equal(onlySaid("McFit, Pallaswiesenstraße, Darmstadt", "looking for mcfit"), "McFit");
  assert.equal(onlySaid("McFit, Pallaswiesenstraße, Darmstadt", "darmsatd hbf i want mcfit in pallas darmsatd"), "McFit, Pallaswiesenstraße, Darmstadt");
  assert.equal(onlySaid("Marienplatz, München", "to marienplatz munich"), "Marienplatz, München");
  assert.equal(onlySaid("Universität, Frankfurt", "جامعة فرانكفورت"), "Universität, Frankfurt");
  assert.equal(onlySaid("Charité, Berlin", "ich muss in die charité"), "Charité, Berlin");
});
test("one word means the one right here, not the famous one elsewhere", () => {
  const far = P("STOP", "Rathaus", 48.774, 9.18, "Stuttgart", { importance: 0.013 }), next = P("PLACE", "Rathaus", 49.894, 8.611, "Weiterstadt", { category: "town_hall_16" });
  assert.equal(first("Rathaus", [far, next, P("PLACE", "Neues Rathaus", 49.872, 8.652, "Darmstadt", { category: "town_hall_16" }), P("PLACE", "Apotheke am Rathaus", 49.873, 8.651, "Darmstadt", { category: "pharmacy_14" })], HERE).name, "Neues Rathaus");
});

test("a station by name is the station, not a nearer thing on the map with the same name", () => {
  const station = P("STOP", "Frankfurt Hauptbahnhof", 50.1063, 8.6620, "Frankfurt am Main", { importance: 0.074 });
  const list = [station, P("PLACE", "Frankfurt(M)Hbf", 50.0966, 8.6385, "Frankfurt am Main")];
  for (const from of [null, [49.8728, 8.6303], [50.0013, 8.2589], [50.0707, 8.2434], [50.1206, 8.929]] as (Pos | null)[]) assert.equal(first("Frankfurt Hbf", list, from), station, String(from));
});
