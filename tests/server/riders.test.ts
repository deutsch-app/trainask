// How many requests to the free timetable service does an hour of riding cost, old server and new? Transitous wants to hear from
// apps with more than about 720 a day. The numbers go to docs/rebuild/status/server.md: SHOW=1 npx vitest run tests/server/riders --reporter=verbose
// The page's rhythm (R155): status every 30 s for the rides ahead, two refreshes, a look at the vehicle for 5 minutes
// (every 15 s), "which train am I in" for 1 minute (every 10 s), the station for 5 minutes (every 30 s). Goes away together with src/.

import { afterAll, expect, test, vi } from "vitest";
import type { Ride, Route, Trip } from "../../shared/contracts.ts";
import { HANDLERS } from "../../server/http.ts";
import { forget } from "./help.ts";
import { world } from "./world.ts";

vi.hoisted(() => { // before src/config.js looks for the real settings
  Object.assign(process.env, { GROQ_API_KEY: "test", ANTHROPIC_API_KEY: "test", CARTO_KEY: "test", MODEL: "test", USER_AGENT: "test", PORT: "1", TRANSITOUS_URL: "http://timetable.test", STATUS_LOOKUPS: "99999" });
});
type Handle = (body: object, visitor: string) => Promise<unknown>;
const real = globalThis.fetch, NOW = Date.parse("2026-12-24T14:00:00Z");
/** The old server with an empty memory. */
async function freshOld(): Promise<Record<Route, Handle>> {
  vi.resetModules();
  const from = async (file: string, name: string) => (await import(`../../src/${file}.js`) as Record<string, Handle>)[name];
  return {
    "/api/status": await from("status", "handleStatus"), "/api/refresh": await from("handlers", "handleRefresh"), "/api/vehicle": await from("vehicle", "handleVehicle"),
    "/api/detect": await from("detect", "handleDetect"), "/api/station": await from("station", "handleStation"),
  } as unknown as Record<Route, Handle>;
}
afterAll(() => { globalThis.fetch = real; vi.useRealTimers(); });

const HOME = { name: "A", place: "49.8728,8.6303" }, GOAL = { name: "B", place: "50.943,6.959" };
/** Requests to the timetable for this many people on the same connection, each a few seconds after the other. */
async function hour(handlers: Record<Route, Handle>, people: number): Promise<number> {
  forget();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  const asked: string[] = [];
  globalThis.fetch = world(asked) as unknown as typeof fetch;
  const { trips } = await handlers["/api/refresh"]({ from: HOME, to: GOAL, time: "2026-12-24T14:00:00Z", gone: false }, "x") as { trips: Trip[] };
  const trip = trips.find((t) => t.legs.filter((l) => l.mode !== "WALK").length === 2) ?? trips[0];
  asked.length = 0;
  for (let s = 0; s < 3600; s++) {
    vi.setSystemTime(NOW + s * 1000);
    for (let p = 0; p < people; p++) {
      const at = s - (p * 7) % 30, me = `v${p}`;
      if (at < 0) continue;
      const rides = trip.legs.filter((l): l is Ride => l.mode !== "WALK" && Date.parse(l.arr) > NOW + s * 1000);
      if (at % 30 === 0 && rides.length) await handlers["/api/status"]({ rides }, me);
      if (at === 600 || at === 1800) await handlers["/api/refresh"]({ from: HOME, to: GOAL, time: "2026-12-24T14:00:00Z", show: 1, gone: false }, me);
      if (at >= 600 && at < 900 && at % 15 === 0 && rides[0]) await handlers["/api/vehicle"]({ tripId: rides[0].tripId }, me);
      if (at >= 900 && at < 960 && at % 10 === 0) await handlers["/api/detect"]({ fixes: [0, 1, 2].map((i) => ({ lat: 49.875 + i * 0.001, lon: 8.633 + i * 0.001, t: Date.now() - (2 - i) * 10_000, speed: 12, accuracy: 15 })) }, me);
      if (at < 300 && at % 30 === 0) await handlers["/api/station"]({ stopId: "de-DELFI_de:06411:4734", kind: "rail" }, me);
    }
  }
  return asked.length;
}

test("requests per hour, before and after", async () => {
  const table: Record<string, { before: number; after: number }> = {};
  for (const people of [1, 5, 20]) table[`${people} on the same connection`] = { before: await hour(await freshOld(), people), after: await hour(HANDLERS as unknown as Record<Route, Handle>, people) };
  if (process.env.SHOW) console.table(table);
  const [one, five, twenty] = Object.values(table);
  expect(one.after).toBeLessThanOrEqual(one.before);
  expect(five.after).toBeLessThanOrEqual(five.before);
  expect(twenty.after).toBeLessThan(twenty.before);
}, 60_000);
