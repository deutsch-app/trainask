import { act } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { StatusFound } from "../../../../shared/contracts.ts";
import { ahead, ask, cancelledTrip, chanceTrip, directTrip, normalTrip, query, refresh } from "../../../../shared/fixtures/answers.ts";
import { at, NOW, ride, trip } from "../../../../shared/fixtures/build.ts";
import { fakeServer, type Replies } from "../../../../shared/fixtures/fetch.ts";
import { rideStore } from "../../app/stores/ride.ts";
import { currentTrip, search, useSearch } from "../../app/stores/search.ts";
import { setClock } from "../../core/clock.ts";
import { firstRide } from "../../core/trip.ts";
import { useToast } from "../../ui/toast.ts";
import { freshen, keepFresh, lookAhead, ridesSoon, withTimes } from "./fresh.ts";
import { loadLater, useLater } from "./later.ts";

beforeEach(() => { vi.useFakeTimers({ now: NOW }); rideStore.end(); return () => vi.useRealTimers(); });
const serve = (replies: Replies = {}) => { const s = fakeServer(replies); vi.stubGlobal("fetch", s.fetch); return s; };
const list = (trips = [normalTrip, directTrip, cancelledTrip], q = {}) => search.setAnswer({ ...ask, trips, query: { ...query, ...q } });
const trips = () => useSearch.getState().trips;
const found = (t = directTrip, late = 4, o: Partial<StatusFound> = {}): StatusFound => {
  const { tripId, depPlanned, arrPlanned, track, trackPlanned, toTrack } = firstRide(t), later = (x: string) => new Date(Date.parse(x) + late * 60_000).toISOString();
  return { tripId, found: true, cancelled: false, cancelReason: null, realTime: true, dep: later(depPlanned), depPlanned, arr: later(arrPlanned), arrPlanned, track, trackPlanned, toTrack, stops: [], ...o };
};

test("who is looked up: first rides within the hour, each once, at most six, not the trip you're on", () => {
  const many = Array.from({ length: 9 }, (_, i) => trip([ride(`r${i}`, "8", i * 9 - 9, i * 9 + 20)]));
  expect(ridesSoon(many).map((x) => x.tripId)).toEqual(["r1", "r2", "r3", "r4", "r5", "r6"]);
  expect(ridesSoon([normalTrip, normalTrip])).toHaveLength(1);
  rideStore.begin({ trips: [normalTrip], sel: 0, query });
  expect(ridesSoon([normalTrip, directTrip]).map((x) => x.tripId)).toEqual(["rb68"]);
});
test("newer times: a new trip, 'too late' moves along; nothing new: the same trip", () => {
  const old = { ...directTrip, vsTarget: -2 }, next = withTimes(old, ridesSoon([old]), [found(directTrip, 4, { track: "9" })]);
  expect([next.end, next.vsTarget, next.checked, firstRide(next).track, old.vsTarget]).toEqual([at(53), 2, true, "9", -2]);
  expect(withTimes(old, ridesSoon([old]), [found(directTrip, 0)])).toBe(old);
  expect(withTimes(old, ridesSoon([old]), [{ tripId: "rb68", found: false }])).toBe(old);
});
test("a cancellation found by the list: the selected one stays selected", async () => {
  serve({ "/api/status": { rides: [found(normalTrip, 2, { cancelled: true, cancelReason: "trip" })], checked: at(0) } });
  list([normalTrip, directTrip]); search.select(1);
  await freshen();
  expect([trips()[0]!.cancelled, currentTrip()?.legs[0]?.tripId]).toEqual([true, "rb68"]);
});
test("an answer for another list, a trip changed meanwhile, or no connection: nothing happens", async () => {
  const status = { rides: [found(directTrip, 9)], checked: at(0) };
  serve({ "/api/status": () => { list([directTrip]); return status; } });
  list([directTrip]);
  await freshen();
  expect(trips()[0]!.end).toBe(directTrip.end);
  serve({ "/api/status": () => { search.replaceTrip(trips()[0]!, { ...directTrip, checked: true }); return status; } });
  await freshen();
  expect(trips()[0]!.end).toBe(directTrip.end);
  serve({ "/api/status": "offline" });
  await expect(freshen()).resolves.toBeUndefined();
});
test("every 45 s while the list is seen; back after longer: at once; never with the demo's clock", async () => {
  const s = serve();
  list();
  let stop = keepFresh();
  await vi.advanceTimersByTimeAsync(45_000);
  expect(s.asked("/api/status")).toHaveLength(0); // the first beat starts the count
  await vi.advanceTimersByTimeAsync(1_000);
  expect(s.asked("/api/status")).toHaveLength(1);
  stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.asked("/api/status")).toHaveLength(1);
  stop = keepFresh();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(s.asked("/api/status")).toHaveLength(2);
  setClock({ at: NOW + 9e6 });
  await vi.advanceTimersByTimeAsync(100_000);
  stop();
  expect(s.asked("/api/status")).toHaveLength(2);
});

test("catch it ahead: asked once per list, sorted in by departure, the selected trip stays", async () => {
  const s = serve({ "/api/ahead": ahead });
  list([normalTrip, directTrip]); search.select(0);
  await Promise.all([lookAhead(), lookAhead()]);
  await lookAhead();
  expect(s.asked("/api/ahead")).toHaveLength(1);
  expect(s.asked("/api/ahead")[0]).toMatchObject({ stopId: "de:06411:4734:1", skip: ["re60", "rb68"], dticket: false });
  expect(trips().map((x) => x.legs.find((l) => l.tripId)?.tripId)).toEqual(["bush", "re60", "rb68"]);
  expect([useSearch.getState().sel, useSearch.getState().here?.line]).toEqual([1, "8"]);
});
test("catch it ahead: not for later or 'arrive by', and not into another list", async () => {
  const s = serve({ "/api/ahead": () => { list([directTrip]); return ahead; } });
  list([directTrip], { time: at(30) }); await lookAhead();
  list([directTrip], { arriveBy: true }); await lookAhead();
  list([directTrip, chanceTrip]); await lookAhead();
  expect(s.calls).toHaveLength(0);
  list([directTrip]); await lookAhead();
  expect([trips().length, useSearch.getState().here]).toEqual([1, null]);
});
test("the same vehicle from two stops: the one you opened stays open, whatever comes in", async () => {
  const far = { ...directTrip, start: at(20) }, sel = () => useSearch.getState().sel;
  serve({ "/api/status": { rides: [found(directTrip, 4)], checked: at(0) }, "/api/ahead": ahead, "/api/refresh": { ...refresh, trips: [trip([ride("rb70", "RB70", 58, 80)])] } });
  list([directTrip, far]); search.select(1);
  await freshen();
  expect([sel(), firstRide(trips()[1]!).dep]).toEqual([1, at(32)]);
  await lookAhead();
  expect([sel(), trips().length]).toEqual([2, 3]);
  await loadLater();
  expect([sel(), trips().length]).toEqual([2, 4]);
});
test("catch it ahead: in the right place although a check has cancelled one in the middle", async () => {
  serve({ "/api/ahead": ahead });
  list([cancelledTrip, directTrip, normalTrip]);
  await lookAhead();
  expect(trips().map((x) => x.legs.find((l) => l.tripId)?.tripId)).toEqual(["bush", "rb68", "re60", "s3"]);
});

test("later connections: from a minute after the last one, only new ones, cancelled ones last", async () => {
  const fresh = trip([ride("rb70", "RB70", 58, 80)]), s = serve({ "/api/refresh": { ...refresh, trips: [{ ...directTrip, end: at(51) }, fresh], cancelledDepartures: [] } });
  list();
  await loadLater();
  expect(s.asked("/api/refresh")[0]).toMatchObject({ time: at(29), arriveBy: false });
  expect(trips().map((x) => x.legs.find((l) => l.tripId)?.tripId)).toEqual(["re60", "rb68", "rb70", "s3"]);
  expect(useLater.getState()).toEqual({ busy: null, none: null });
});
test("later connections: nothing new, or it fails", async () => {
  serve();
  list();
  await loadLater();
  expect(useLater.getState().none).toBe(useSearch.getState().query);
  serve({ "/api/refresh": "garbage" });
  list();
  await loadLater();
  expect(useToast.getState().message).toMatchObject({ level: "warn", text: "Spätere Verbindungen konnten nicht geladen werden." });
  serve({ "/api/refresh": () => { act(() => list([directTrip])); return refresh; } });
  await loadLater(); // you searched for something else meanwhile
  expect(trips()).toHaveLength(1);
});
test("later connections: a slow answer for the old search doesn't block the button of the new one", async () => {
  let answer = () => {};
  const s = serve({ "/api/refresh": (_, nth) => (nth === 1 ? new Promise((done) => { answer = () => done(refresh); }) : refresh) });
  list();
  const old = loadLater();
  await vi.advanceTimersByTimeAsync(1);
  list();
  const fresh = loadLater();
  expect(useLater.getState().busy).toBe(useSearch.getState().query);
  await fresh; answer(); await old;
  expect([s.asked("/api/refresh").length, useLater.getState().busy]).toEqual([2, null]);
});
