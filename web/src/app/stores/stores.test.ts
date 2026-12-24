import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ask, cancelledTrip, directTrip, normalTrip, query } from "../../../../shared/fixtures/answers.ts";
import { at, NOW, ride, trip } from "../../../../shared/fixtures/build.ts";
import { setClock } from "../../core/clock.ts";
import { onTick } from "../ticker.ts";
import { me, useMe } from "./me.ts";
import { isLive, isMine, liveTrip, rideStore, useRide } from "./ride.ts";
import { currentTrip, keepResults, restoreResults, saveResults, search, useSearch } from "./search.ts";
import { rereadSettings, setSetting, useSettings } from "./settings.ts";
import { goBack, layer, setBigMap, show, startViews, useView } from "./view.ts";

beforeEach(() => { search.clear(); rideStore.end(); me.reset(); rereadSettings(); });
afterEach(() => { vi.useRealTimers(); });

test("newer trips: the shown one stays shown, also when the same vehicle is listed from two stops", () => {
  const near = trip([ride("t1", "8", 5, 20, { from: "Near" })]), far = trip([ride("t1", "8", 9, 20, { from: "Far" })]);
  search.setTrips([near, far]);
  search.select(1);
  search.setTrips([{ ...near }, { ...far }]);
  expect(useSearch.getState().sel).toBe(1);
  search.setTrips([near, far], {}, 0);
  expect(useSearch.getState().sel).toBe(0);
});

test("settings: saved at once, in the old shape", () => {
  expect(useSettings.getState()).toMatchObject({ dticket: false, sound: true, aiKey: null });
  setSetting("dticket", true); setSetting("sound", false); setSetting("aiKey", "test");
  expect(["dticket", "al.sound", "aikey"].map((k) => localStorage.getItem(k))).toEqual(["1", "0", "test"]);
  setSetting("aiKey", null);
  expect([localStorage.getItem("aikey"), useSettings.getState().aiKey]).toEqual([null, null]);
});

test("results: names filled in, the shown trip stays shown when others come in between", () => {
  search.setAnswer(ask);
  expect(currentTrip()?.legs.at(-1)?.to).toBe(query.to.name);
  expect(normalTrip.legs.at(-1)?.to).toBe("END"); // the answer itself wasn't touched
  search.select(1);
  search.setTrips([cancelledTrip, normalTrip, { ...directTrip, end: at(60) }]);
  expect([useSearch.getState().sel, currentTrip()?.end]).toEqual([2, at(60)]);
  const old = currentTrip()!;
  search.replaceTrip(old, { ...old, end: at(61) });
  expect([currentTrip()?.end, old.end]).toEqual([at(61), at(60)]);
});

test("results come back after a reload, for ten minutes; broken ones don't", () => {
  setClock({ at: NOW, rate: 0 });
  search.setText("nach Frankfurt"); search.setAnswer(ask); search.select(1); saveResults();
  const written = sessionStorage.getItem("results")!;
  search.clear(); search.setText("");
  expect(restoreResults()).toBe(true);
  expect([useSearch.getState().text, useSearch.getState().sel, useSearch.getState().trips.length]).toEqual(["nach Frankfurt", 1, 3]);
  setClock({ at: NOW + 11 * 60_000, rate: 0 });
  search.clear(); search.setText("");
  expect([restoreResults(), useSearch.getState().text]).toEqual([false, "nach Frankfurt"]); // too old: only the question
  sessionStorage.setItem("results", written);
  const stop = keepResults();
  search.setText("nach Mainz"); search.setAnswer(ask); search.clear(); // a new question is running
  stop();
  expect(JSON.parse(sessionStorage.getItem("results")!).now).toMatchObject({ lastText: "nach Mainz", trips: [] });
  for (const bad of ["{", "5", "null", '{"now":{"trips":[]}}', '{"at":1}']) { sessionStorage.setItem("results", bad); expect(restoreResults()).toBe(false); }
});

test("the running trip doesn't care what you search for", () => {
  rideStore.begin({ trips: [normalTrip, directTrip], sel: 0, query }, { norun: true });
  search.clear();
  expect([isLive(), isMine(normalTrip), isMine(directTrip), isMine(null)]).toEqual([true, true, false, false]);
  const old = liveTrip()!;
  rideStore.replaceTrip(old, { ...old, end: at(70) });
  expect([liveTrip()?.end, isMine(old)]).toEqual([at(70), true]);
  rideStore.patch({ tryRun: "re60" });
  rideStore.change({ trips: [directTrip], sel: 0, query });
  expect(useRide.getState()).toMatchObject({ tryRun: null, norun: true });
  rideStore.end();
  expect([isLive(), liveTrip()]).toEqual([false, null]);
});

test("your trail: a point every 10 s, never more than 30", () => {
  for (let s = 0; s < 400; s += 5) me.fix({ lat: 50, lon: 8 + s / 1e5, t: s * 1000, speed: 1, accuracy: 9 });
  const { trail, pos, fixAt, location } = useMe.getState();
  expect([trail.length, trail[1]!.t - trail[0]!.t, fixAt, location, pos?.lat]).toEqual([30, 10_000, 395_000, "on", 50]);
});

test("one clock: beats while somebody listens, stands still in the background except for the engine", () => {
  vi.useFakeTimers();
  let hidden = false, seen = 0, engine = 0;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  const turn = (h: boolean) => { hidden = h; document.dispatchEvent(new Event("visibilitychange")); };
  const stop = onTick(() => { seen++; });
  vi.advanceTimersByTime(3000);
  expect(seen).toBe(3);
  turn(true);
  expect(vi.getTimerCount()).toBe(0);
  const stopEngine = onTick(() => { engine++; }, { inBackground: true });
  vi.advanceTimersByTime(5000);
  expect([seen, engine]).toEqual([3, 5]);
  turn(false);
  expect(seen).toBe(4); // coming back: at once
  stop(); stopEngine();
  expect(vi.getTimerCount()).toBe(0);
});

const settle = () => new Promise((r) => setTimeout(r, 60));
test("screens with the real browser history: back closes the big map first, an empty screen is never shown", async () => {
  const stop = startViews();
  try {
    search.setAnswer(ask);
    show("results"); show("trip"); setBigMap(true);
    expect(useView.getState()).toMatchObject({ view: "trip", before: "results", dir: "on", bigMap: true });
    history.back(); await settle();
    expect(useView.getState()).toMatchObject({ view: "trip", bigMap: false });
    let closed = 0;
    const done = layer(() => { closed++; });
    done(); await settle();
    goBack(); await settle();
    expect([useView.getState().view, useView.getState().dir, closed]).toEqual(["results", "back", 0]);
    show("trip"); search.clear(); history.back(); await settle();
    expect(useView.getState().view).toBe("home");
  } finally { stop(); }
});
