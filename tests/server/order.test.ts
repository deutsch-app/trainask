import { test } from "vitest";
import assert from "node:assert/strict";
import { orderTrips } from "../../server/timetable/search.ts";

const ids = (list: { id: string }[]) => list.map((t: { id: string }) => t.id).join("");

test("fewest changes: direct trains first, then by time", () => {
  const trips = [{ id: "a", transfers: 1 }, { id: "b", transfers: 0 }, { id: "c", transfers: 2 }, { id: "d", transfers: 0 }];
  assert.equal(ids(orderTrips(trips, { prefer: "fewest_changes" })), "bdac");
  assert.equal(ids(orderTrips(trips, {})), "abcd");
});

test("fewest changes with an arrival time: a late trip never comes before one that is on time", () => {
  const trips = [{ id: "a", transfers: 0, vsTarget: 5 }, { id: "b", transfers: 1, vsTarget: -3 }, { id: "c", transfers: 0, vsTarget: -20 }];
  assert.equal(ids(orderTrips(trips, { prefer: "fewest_changes", arriveBy: true, time: "2026-12-23T18:00:00Z" })), "cba");
});
