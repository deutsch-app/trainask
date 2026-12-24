import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as good from "../../../../shared/fixtures/answers.ts";
import type { StationAnswer } from "../../../../shared/contracts.ts";
import { at, NOW, ride, trip } from "../../../../shared/fixtures/build.ts";
import { fakeServer, type Replies } from "../../../../shared/fixtures/fetch.ts";
import { me } from "../../app/stores/me.ts";
import { search } from "../../app/stores/search.ts";
import { useView } from "../../app/stores/view.ts";
import { setClock } from "../../core/clock.ts";
import { storage } from "../../core/storage.ts";
import { cancelPick, pick, pickNear, restartStation, runStation, setKind } from "./engine.ts";
import { useStation } from "./store.ts";

const R = "/api/station", s = () => useStation.getState(), wait = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
const GONE = { status: 400, body: { error: "Keine Abfahrten" } } as const;
/** Answers with a station named after what was asked. */
const echo = (b: object): StationAnswer => ({ ...good.station, id: "stopId" in b ? String(b.stopId) : "lat" in b ? `at${String(b.lat)}` : `new-${"name" in b ? String(b.name) : ""}`, kind: "kind" in b && b.kind === "road" ? "road" : "rail" });
let stop = () => {};
async function start(reply: Replies[typeof R] = echo) {
  const server = fakeServer({ [R]: reply });
  vi.stubGlobal("fetch", server.fetch);
  restartStation();
  stop = runStation();
  await wait();
  return () => server.asked(R).map((b) => b.stopId ?? b.name ?? b.lat);
}
const fix = (lat: number) => me.fix({ lat, lon: 8.6, t: Date.now(), speed: null, accuracy: 10 });
const phone = (on: boolean) => { window.matchMedia = ((query: string) => ({ matches: on && query.includes("max-width"), media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia; };

beforeEach(() => { vi.useFakeTimers({ now: NOW }); setClock({ at: NOW, rate: 1 }); phone(false); });
afterEach(() => { stop(); me.reset(); search.clear(); useView.setState({ view: "home" }); vi.useRealTimers(); });

test("which one: picked, near you, last shown, Frankfurt", async () => {
  expect((await start())()).toEqual(["de-DELFI_de:06412:10"]);
  expect(storage.get("stationLast")).toEqual({ stopId: "de-DELFI_de:06412:10" });
  stop();
  storage.set("stationLast", { stopId: "last" });
  expect((await start())()).toEqual(["last"]);
  stop();
  fix(50);
  expect((await start())()).toEqual([50]);
  stop();
  storage.set("station", { stopId: "mine" });
  expect((await start())()).toEqual(["mine"]);
});
test("again after 30 s, for the same id; not while it isn't shown, at once when it is shown again", async () => {
  const asked = await start();
  await wait(29_000);
  expect(asked()).toHaveLength(1);
  await wait(2000);
  expect(asked()).toEqual(["de-DELFI_de:06412:10", "de-DELFI_de:06412:10"]);
  stop();
  await wait(90_000);
  expect(asked()).toHaveLength(2);
  stop = runStation();
  await wait();
  expect(asked()).toHaveLength(3);
});
test("a request that takes long is not given up for a newer one", async () => {
  let done = (_: StationAnswer) => {};
  const asked = await start(() => new Promise<StationAnswer>((yes) => { done = yes; }));
  await wait(29_500);
  done(good.station);
  await wait();
  expect(asked()).toHaveLength(1);
  expect(s().data?.id).toBe(good.station.id);
});
test("old bug: a picked station whose id is gone is found by its name", async () => {
  storage.set("station", { stopId: "old" });
  storage.set("stations", [{ name: "Mainz Hauptbahnhof", ask: { stopId: "old" } }]);
  expect((await start((b) => ("stopId" in b && b.stopId === "old" ? GONE : echo(b))))()).toEqual(["old", "Mainz Hauptbahnhof"]);
  expect(storage.get("station")).toEqual({ stopId: "new-Mainz Hauptbahnhof" });
  expect(s().failure).toBeNull();
});
test("old bug: gone for good, then the next in order, and the next visit too", async () => {
  storage.set("station", { stopId: "old" });
  storage.set("stationLast", { stopId: "older" });
  const reply: Replies[typeof R] = (b) => ("stopId" in b && b.stopId.startsWith("old") ? GONE : echo(b));
  expect((await start(reply))()).toEqual(["old", "older", "de-DELFI_de:06412:10"]);
  expect([storage.get("station"), s().data?.id]).toEqual([null, "de-DELFI_de:06412:10"]);
});
test("no connection doesn't forget the picked station", async () => {
  storage.set("station", { stopId: "mine" });
  await start("offline");
  expect(s().failure).toMatchObject({ offline: true });
  expect(storage.get("station")).toEqual({ stopId: "mine" });
});
test("old bug: more than 500 m further on the station there is shown, at most once a minute", async () => {
  fix(50);
  const asked = await start();
  await wait(5000);
  fix(50.1);
  await wait();
  expect(asked()).toEqual([50]);                        // too soon
  await wait(56_000);
  expect([asked().at(-1), s().data?.id]).toEqual([50.1, "at50.1"]);
  const before = asked().length;
  await wait(61_000);
  fix(50.101);                                          // 110 m
  await wait();
  expect(asked().slice(before).filter((x) => typeof x === "number")).toEqual([]);
});
test("walking on without a connection keeps the station, and tries again", async () => {
  let down = false;
  fix(50);
  const asked = await start((b) => (down ? "offline" : echo(b)));
  await wait(61_000);
  down = true;
  fix(50.1);
  await wait();
  expect([s().data?.id, s().failure?.offline]).toEqual(["at50", true]);
  await wait(61_000);
  down = false;
  await wait(61_000);
  expect([asked().find((x) => x === 50.1), s().data?.id]).toEqual([50.1, "at50.1"]);
});
test("a picked station stays where you go", async () => {
  storage.set("station", { stopId: "mine" });
  const asked = await start();
  await wait(61_000);
  fix(50);
  await wait();
  expect(new Set(asked())).toEqual(new Set(["mine"]));
});
test("only the newest request counts", async () => {
  const open: Record<string, (a: StationAnswer) => void> = {};
  await start((b) => new Promise<StationAnswer>((yes) => { open[b.kind] = yes; }));
  setKind("road");
  await wait();
  open.road!(echo({ kind: "road", stopId: "r" }));
  await wait();
  open.rail!(echo({ kind: "rail", stopId: "t" }));
  await wait();
  expect(s().data?.kind).toBe("road");
  expect(storage.get("stationKind")).toBe("road");
});
test("a failed refresh keeps the trains; other kind failing clears them but keeps the name", async () => {
  let down = false;
  await start((b) => (down ? "offline" : echo(b)));
  down = true;
  await wait(31_000);
  expect([s().data !== null, s().failure !== null]).toEqual([true, true]);
  setKind("road");
  expect(s().loading).toBe(true);
  await wait();
  expect([s().data, s().name, s().loading]).toEqual([null, good.station.stop, false]);
  down = false;
  window.dispatchEvent(new Event("online"));
  await wait();
  expect([s().data?.kind, s().failure]).toEqual(["road", null]);
});
test("last shown: only trains, only with one", async () => {
  await start((b) => ({ ...echo(b), trains: [] }));
  expect(storage.get("stationLast")).toBeNull();
  setKind("road");
  await wait();
  expect(storage.get("stationLast")).toBeNull();
});

const results = (stopId: string) => { search.setTrips([trip([ride("re60", "RE60", 14, 32, { fromStopId: stopId })])]); useView.setState({ view: "results" }); };
test("beside the results: where they start; back home your own without a request, and nothing is saved", async () => {
  const asked = await start();
  results("guest");
  await wait();
  expect([s().data?.id, s().guest !== null]).toEqual(["guest", true]);
  setKind("road");
  await wait();
  expect(storage.get("stationKind")).toBe("rail");
  expect(storage.get("stationLast")).toEqual({ stopId: "de-DELFI_de:06412:10" });
  const before = asked().length;
  useView.setState({ view: "home" });
  await wait();
  expect([asked().length, s().data?.id, s().kind, s().guest]).toEqual([before, "de-DELFI_de:06412:10", "rail", null]);
});
test("new results: their station; phones never show a guest", async () => {
  await start();
  results("one");
  await wait();
  results("two");
  await wait();
  expect(s().data?.id).toBe("two");
  stop();
  useView.setState({ view: "home" });
  phone(true);
  const asked = await start();
  results("three");
  await wait();
  expect(asked()).not.toContain("three");
});
test("picked beside the results: it stays at home", async () => {
  await start();
  results("guest");
  await wait();
  expect(await pick({ stopId: "mine" }, "rail")).toBe(true);
  useView.setState({ view: "home" });
  await wait();
  expect([s().data?.id, storage.get("station")]).toEqual(["mine", { stopId: "mine" }]);
  results("guest2");
  await wait();
  fix(50);
  pickNear();
  await wait();
  expect([s().data?.id, storage.get("station")]).toEqual(["at50", null]);
});
test("picking: closed meanwhile changes nothing; an error is thrown and nothing is saved", async () => {
  let done = (_: StationAnswer) => {};
  await start((b) => ("name" in b ? (b.name === "bad" ? GONE : new Promise<StationAnswer>((yes) => { done = yes; })) : echo(b)));
  const going = pick({ name: "Mainz" }, "rail");
  await wait(40_000 - 20_000);
  cancelPick();
  done(good.station);
  expect(await going).toBe(false);
  await expect(pick({ name: "bad" }, "rail")).rejects.toThrow("Keine Abfahrten");
  expect([storage.get("station"), s().data?.id]).toEqual([null, "de-DELFI_de:06412:10"]);
});
test("the load a cancelled choice had replaced is made up for", async () => {
  const asked = await start((b, n) => (n === 1 || "name" in b ? new Promise<StationAnswer>(() => {}) : echo(b)));
  void pick({ name: "Mainz" }, "rail");
  await wait();
  cancelPick();
  await wait();
  expect(asked()).toHaveLength(3);
  expect(s().data?.id).toBe("de-DELFI_de:06412:10");
});
test("StationBoard({ at }): shown as a guest, your own is untouched", async () => {
  await start();
  stop();
  stop = runStation({ stopId: "there" });
  await wait();
  expect([s().data?.id, storage.get("station"), storage.get("stationLast")]).toEqual(["there", null, { stopId: "de-DELFI_de:06412:10" }]);
  stop();
  stop = runStation();
  await wait();
  expect(s().data?.id).toBe("de-DELFI_de:06412:10");
});
test("pointing at a result", async () => {
  await start((b) => echo(b));
  results("guest");
  await wait();
  document.dispatchEvent(new CustomEvent("result-focus", { detail: { tripId: "re60", line: "RE60", dep: at(16) } }));
  expect([...s().picture!.known, ...s().picture!.open].filter((l) => l.wish).map((l) => l.first?.tripId)).toEqual(["re60"]);
  document.dispatchEvent(new CustomEvent("result-focus", { detail: null }));
  expect(s().picture!.known.some((l) => l.wish)).toBe(false);
});

// ---- found by the checker: a load that takes the place of another ----
const never = () => new Promise<StationAnswer>(() => {});
test("picked beside the results, then the trips start elsewhere: home shows the picked one", async () => {
  const asked = await start();
  results("guest");
  await wait();
  await pick({ stopId: "mine" }, "road");
  results("elsewhere");
  await wait();
  expect(s().data?.id).toBe("elsewhere");
  const before = asked().length;
  useView.setState({ view: "home" });
  await wait();
  expect([s().data?.id, s().kind, asked().length]).toEqual(["mine", "road", before]);
});
test("picked beside the results: going home changes nothing on screen", async () => {
  await start();
  results("guest");
  await wait();
  await pick({ stopId: "mine" }, "rail");
  const { round } = s();
  useView.setState({ view: "home" });
  await wait();
  expect([s().round, s().guest]).toEqual([round, null]);
});
test.each([[GONE, false], ["offline", true]] as const)("the first position arrives while the other kind is loading and fails: no old trains stay", async (trouble, offline) => {
  await start((b) => ("lat" in b ? trouble : b.kind === "road" ? never() : echo(b)));
  setKind("road");
  await wait();
  fix(50);
  await wait();
  expect([s().data, s().loading, s().failure?.offline, s().name]).toEqual([null, false, offline, good.station.stop]);
});
test("back online while the other kind is loading: no old trains stay", async () => {
  let down = false;
  await start((b) => (down ? "offline" : b.kind === "road" ? never() : echo(b)));
  down = true;
  await wait(31_000);
  down = false;
  setKind("road");
  await wait();
  down = true;
  window.dispatchEvent(new Event("online"));
  await wait();
  expect([s().data, s().loading]).toEqual([null, false]);
});
test("looking for the station near you was interrupted: it is made up for", async () => {
  let slow = true;
  await start((b) => ("name" in b ? GONE : "lat" in b && slow ? "silence" : echo(b)));
  fix(50);
  await wait();
  await expect(pick({ name: "xyz" }, "rail")).rejects.toThrow();
  slow = false;
  await wait(2000);
  expect(s().data?.id).toBe("at50");
});
test("the first position while results are open is used at home", async () => {
  await start();
  results("guest");
  await wait();
  fix(50);
  useView.setState({ view: "home" });
  await wait(1100);
  expect(s().data?.id).toBe("at50");
});
test("nothing is asked while the page is hidden", async () => {
  const asked = await start(), hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  document.dispatchEvent(new Event("visibilitychange"));
  fix(50);
  await wait(120_000);
  expect(asked()).toHaveLength(1);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event("visibilitychange"));
  await wait();
  expect(asked().at(-1)).toBe(50);
});
test("other trips while a choice is loading, and the choice is given up: the new guest is shown", async () => {
  await start((b) => ("name" in b ? never() : echo(b)));
  results("one");
  await wait();
  void pick({ name: "Mainz" }, "rail");
  results("two");
  await wait();
  cancelPick();
  await wait();
  expect(s().data?.id).toBe("two");
});
test("other kind tapped, results opened before the answer, back home: never the old trains under the new kind", async () => {
  let slow = true;
  const asked = await start((b) => (b.kind === "road" && slow ? "silence" : echo(b)));
  setKind("road");
  results("guest");
  await wait();
  useView.setState({ view: "home" });
  await wait();
  expect([s().data, s().loading, s().name]).toEqual([null, true, good.station.stop]);
  slow = false;
  await wait(35_000);
  expect([s().data?.kind, s().kind, asked().includes("guest")]).toEqual(["road", "road", true]);
});
