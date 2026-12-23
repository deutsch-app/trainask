import { test } from "node:test";
import assert from "node:assert/strict";
import { rank } from "../src/places.js";

const FRANKFURT = [50.107, 8.663], DRESDEN = [51.05, 13.74], HANNOVER = [52.37, 9.73];
const stop = (name, lat, lon) => ({ type: "STOP", name, lat, lon });
const first = (name, list, center) => rank(name, list, center)[0];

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
  const at = (lat, lon) => ({ type: "ADDRESS", name: "Hauptstraße 5", lat, lon });
  assert.equal(first("Hauptstraße 5", [at(48.7, 9.1), at(51.1, 13.0), at(52.4, 9.7)], HANNOVER).lat, 52.4);
});
