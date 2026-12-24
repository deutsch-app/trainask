import { test } from "vitest";
import assert from "node:assert/strict";
import type { Ride, Trip } from "../../shared/contracts.ts";
import { decodePolyline, tripKey } from "../../server/timetable/shape.ts";
import { summarize } from "../../server/timetable/summary.ts";
import { fits, placeLabel } from "../../server/understand/match.ts";

test("route paths are decoded", () => {
  // Google's documented example polyline (precision 5)
  const pts = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@", 5);
  assert.deepEqual(pts, [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
});

test("place names: typo check and readable labels", () => {
  const da = [{ name: "Darmstadt", default: true }];
  assert.equal(fits("Darmstadt", { type: "STOP", name: "Darmstadt Hbf", areas: da }), true);
  assert.equal(fits("neckastrasse 15 darmsatd", { type: "ADDRESS", name: "Neckarstraße", houseNumber: "15", areas: da }), true); // typos are forgiven
  assert.equal(fits("McFit in Pallas Darmstadt", { type: "PLACE", name: "Nails in Darmstadt", areas: da }), false); // same town, another place
  assert.equal(placeLabel({ type: "ADDRESS", name: "Neckarstraße", street: "Neckarstraße", houseNumber: "15", areas: [{ name: "Darmstadt", default: true }] }),
    "Neckarstraße 15, Darmstadt");
  assert.equal(placeLabel({ type: "STOP", name: "Frankfurt (Main) Hbf", areas: [{ name: "Frankfurt am Main", default: true }] }), "Frankfurt (Main) Hbf");
});

const leg = (o: Partial<Ride> = {}) => ({ mode: "REGIONAL_RAIL", line: "RE 1", from: "A", to: "B", track: "3", dep: "2026-12-14T06:00:00Z", depPlanned: "2026-12-14T06:00:00Z", ...o }) as Ride;
const trip = (o: Partial<Trip> = {}): Trip => ({ start: "2026-12-14T05:50:00Z", end: "2026-12-14T06:50:00Z", minutes: 60, transfers: 0, legs: [leg()], ...o });

test("same trains give the same trip key", () => {
  assert.equal(tripKey(trip({ legs: [leg({ tripId: "x1" })] })), tripKey(trip({ legs: [leg({ tripId: "x1" })], end: "later" })));
});

test("summary for arrive-by shows the early and the slightly late option", () => {
  const trips = [trip({ vsTarget: -10 }), trip({ vsTarget: 15, start: "2026-12-14T06:15:00Z", end: "2026-12-14T07:15:00Z" })];
  const s = summarize(trips, { arriveBy: "2026-12-14T07:00:00Z", lang: "en" })!;
  assert.match(s, /To be there by 08:00/);
  assert.match(s, /10 min early/);
  assert.match(s, /If you can be a bit late: .*15 min late/);

  const de = summarize(trips, { arriveBy: "2026-12-14T07:00:00Z" })!; // German is the default
  assert.match(de, /Für Ankunft bis .*08:00: Abfahrt/);
  assert.match(de, /10 min früher/);
  assert.match(de, /Wenn du etwas später sein darfst: .*15 min zu spät/);
});
