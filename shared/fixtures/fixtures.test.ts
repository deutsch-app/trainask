import { expect, test } from "vitest";
import * as good from "./answers.ts";
import { fakeServer } from "./fetch.ts";

const post = (server: ReturnType<typeof fakeServer>, route: string, body = {}, signal: AbortSignal | null = null) => server.fetch(route, { method: "POST", body: JSON.stringify(body), signal });

test("every trip hangs together: in order, no gap backwards, times that fit", () => {
  for (const trip of [good.normalTrip, good.directTrip, good.cancelledTrip, good.footTrip, good.chanceTrip]) {
    expect(trip.start).toBe(trip.legs[0]!.dep);
    expect(trip.end).toBe(trip.legs.at(-1)!.arr);
    trip.legs.forEach((l, i) => {
      expect(Date.parse(l.arr)).toBeGreaterThanOrEqual(Date.parse(l.dep));
      if (i) expect(Date.parse(l.dep)).toBeGreaterThanOrEqual(Date.parse(trip.legs[i - 1]!.arr));
    });
  }
});

test("the fake server: answers, errors, no connection, and it remembers the questions", async () => {
  const server = fakeServer({ "/api/ask": good.problems.needStart, "/api/status": "offline", "/api/station": (_, n) => (n === 1 ? "garbage" : good.station) });
  const res = await post(server, "/api/ask", { text: "nach Mainz" });
  expect([res.status, (await res.json() as { needStart: boolean }).needStart]).toEqual([400, true]);
  await expect(post(server, "/api/status")).rejects.toThrow("Failed to fetch");
  await expect((await post(server, "/api/station")).json()).rejects.toThrow();
  expect((await post(server, "/api/station")).ok).toBe(true);
  expect((await post(server, "/api/split")).ok).toBe(true);
  expect(server.asked("/api/ask")).toEqual([{ text: "nach Mainz" }]);
  await expect(post(server, "/api/nothing")).rejects.toThrow("doesn't know");
});
