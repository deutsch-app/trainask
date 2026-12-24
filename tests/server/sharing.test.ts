// Asking the timetable less: the same question from several people is one request, and nobody sees older times than before.

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { departures } from "../../server/routes/departures.ts";
import { detect } from "../../server/routes/detect.ts";
import { refresh } from "../../server/routes/refresh.ts";
import { station } from "../../server/routes/station.ts";
import { status } from "../../server/routes/status.ts";
import { vehicle } from "../../server/routes/vehicle.ts";
import { routerGet } from "../../server/timetable/planner.ts";
import { fake, forget } from "./help.ts";
import { world } from "./world.ts";

const real = globalThis.fetch, NOW = Date.parse("2026-12-24T14:03:00Z");
let asked: string[] = [];
beforeEach(() => {
  asked = [];
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  const w = world(asked);
  globalThis.fetch = fake((url, o) => w(url, o));
});
afterEach(() => { globalThis.fetch = real; vi.useRealTimers(); });
const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);
const TRIP = `0~49.8728~8.6303~50.1071~8.6638~${NOW / 60_000 - 5}`, ride = { tripId: TRIP, fromStopId: "de-DELFI_de:06411:4734", toStopId: "de-DELFI_de:06412:10" };
const A = { place: "49.8728,8.6303", name: "A" }, B = { place: "50.0013,8.2589", name: "B" };

test("fifty people in the same train: one request, and a new one when they ask again", async () => {
  await Promise.all(Array.from({ length: 50 }, (_, i) => status({ rides: [ride] }, `visitor ${i}`)));
  expect(asked.length).toBe(1);
  later(30); // the page asks every 30 s: always something new
  await status({ rides: [ride] }, "visitor 1");
  expect(asked.length).toBe(2);
});

test("the live position: at most 10 s old, shared with the status", async () => {
  await status({ rides: [ride] });
  later(9); await vehicle({ tripId: TRIP });
  expect(asked.length).toBe(1);
  later(2); await vehicle({ tripId: TRIP });
  expect(asked.length).toBe(2);
});

test("the same trip refreshed by two people at once is planned once, and each gets their own copy", async () => {
  const body = { from: A, to: B, time: "2026-12-24T14:10:00Z" };
  const [a, b] = await Promise.all([refresh(body), refresh(body)]);
  expect(asked.filter((x) => x.includes("/plan"))).toHaveLength(1);
  expect(a.trips).toEqual(b.trips);
  expect(a.trips[0]).not.toBe(b.trips[0]);
  a.trips[0].legs[0].dep = "changed";
  expect((await refresh(body)).trips[0].legs[0].dep).not.toBe("changed");
  later(16); await refresh(body);
  expect(asked.filter((x) => x.includes("/plan"))).toHaveLength(2);
});

test("one station board for everybody, new after 15 s", async () => {
  await Promise.all([1, 2, 3].map(() => station({ stopId: "de-DELFI_de:06411:4734", kind: "rail" })));
  const first = asked.length;
  await departures({ lat: 49.8728, lon: 8.6303 }); await departures({ lat: 49.87281, lon: 8.63031 });
  const second = asked.length;
  expect(second - first).toBe(3); // the stops around (once for both), the last ten minutes, the next twenty
  later(16); await station({ stopId: "de-DELFI_de:06411:4734", kind: "rail" });
  expect(asked.length).toBeGreaterThan(second);
});

test("which train am I in: two people side by side", async () => {
  const fixes = Array.from({ length: 6 }, (_, i) => ({ lat: 49.875 + i * 0.0005, lon: 8.634 + i * 0.0005, t: NOW - (6 - i) * 10_000, speed: 12, accuracy: 15 }));
  await Promise.all([detect({ fixes }), detect({ fixes: fixes.map((f) => ({ ...f, lat: f.lat + 0.0001 })) })]);
  expect(asked.filter((x) => x.includes("/map/trips"))).toHaveLength(1);
});

test("a failed request isn't kept, and running ones are joined", async () => {
  forget();
  let n = 0;
  globalThis.fetch = fake(async () => { n++; await new Promise((r) => setTimeout(r, 10)); return n === 1 ? new Response("", { status: 503 }) : Response.json([n]); });
  const both = await Promise.allSettled([routerGet("/x"), routerGet("/x")]);
  expect([n, both.map((x) => x.status)]).toEqual([1, ["rejected", "rejected"]]);
  expect(await routerGet("/x")).toEqual([2]);
  expect(await routerGet("/x")).toEqual([3]); // nobody said an older one will do
  expect(await routerGet("/x", 1000)).toEqual([4]);
  expect(await routerGet("/x", 1000)).toEqual([4]);
});
