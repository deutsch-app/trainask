import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ride, stop, trip, walk } from "../../../../shared/fixtures/build.ts";
import type { Query, Trip } from "../../../../shared/contracts.ts";
import { me } from "../../app/stores/me.ts";
import { rideStore } from "../../app/stores/ride.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { useView, type View } from "../../app/stores/view.ts";
import { setLang } from "../../core/i18n/index.ts";
import type { Where } from "../../core/where.ts";
import { connectMap, goalOf } from "./connect.ts";
import { setMeIcon, showGuess, showLeg, showWholeRoute, useMapFocus } from "./focus.ts";
import type { TripMap } from "./tripMap.ts";

const DA: [number, number] = [49.87, 8.63], LA: [number, number] = [49.99, 8.66], FF: [number, number] = [50.1, 8.66];
const make = (id = "re60", late = 0) => trip([walk(5, 0, { toPos: DA }), ride(id, "RE60", 5, 25, { late, fromPos: DA, toPos: FF, stops: [stop("Langen", 15, LA)] })]);
const query = { from: { name: "A" }, to: { name: "B" } } as unknown as Query;
const run = (x: Trip) => ({ trips: [x], sel: 0, query });
const where = (o: Partial<Where>): Where => ({ state: "heading", li: 1, sure: true, ask: null, ...o });
const go = (view: View) => useView.setState({ view });

let log: string[], followed: ReturnType<TripMap["follow"]>, phone = false, stopIt = () => {};
const say = (name: string) => (...x: unknown[]) => { log.push([name, ...x.map((v) => JSON.stringify(v))].join(" ")); };
const fake = (): TripMap => ({
  el: document.createElement("div"), draw: (_, keep) => { log.push(keep ? "redraw" : "draw"); }, light: say("light"), fitRoute: say("route"), fitLeg: say("leg"), fitStop: say("stop"),
  you: (y) => { log.push(y ? `you ${y.pos[0]} ${y.icon}${y.guess ? " guess" : ""}` : "nobody"); }, follow: (goal) => { log.push(`follow ${goal[0]}`); return followed; }, hold: say("hold"), free: say("free"), reword: say("reword"),
});
const start = () => { stopIt = connectMap(fake()); expect(log.shift()).toBe("reword"); const out = log; log = []; return out; };
const news = () => { const out = log; log = []; return out; };

beforeEach(() => {
  log = []; followed = null; phone = false;
  vi.stubGlobal("matchMedia", () => ({ matches: phone, addEventListener() {}, removeEventListener() {} }));
  useSearch.setState({ trips: [make(), make("s3")], sel: 0, query });
  go("trip");
});
afterEach(() => { stopIt(); stopIt = () => {}; rideStore.end(); search.clear(); me.reset(); setMeIcon(null); showGuess(null); showWholeRoute(); go("home"); });

test("draws the trip on screen and shows all of it; another one replaces it; new times only redraw", () => {
  expect(start()).toEqual(["nobody", "draw", "free", "light null", "route"]);
  search.replaceTrip(useSearch.getState().trips[0]!, make("re60", 4));
  expect(news()).toEqual(["redraw"]);
  search.select(1);
  expect(news()).toEqual(["draw", "free", "light null", "route"]);
  search.setText("x");
  expect(news()).toEqual([]);
});

test("a tapped step on a computer; the second tap and Escape lead back", () => {
  start();
  showLeg(1);
  expect(news()).toEqual(["light 1", "hold", "leg 1"]);
  showLeg(1);
  expect(news()).toEqual(["free", "light null", "route"]);
  showLeg(0); news();
  dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(news()).toEqual(["free", "light null", "route"]);
  dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(news()).toEqual([]);
});

test("Escape in the question box or over a dialog doesn't touch the map", () => {
  start();
  showLeg(1); news();
  const input = document.body.appendChild(document.createElement("input"));
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  const dialog = document.body.appendChild(document.createElement("dialog"));
  dialog.setAttribute("open", "");
  dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(news()).toEqual([]);
  input.remove(); dialog.remove();
});

test("phones: the second tap shows the step again, closing the big map shows the whole route", () => {
  phone = true;
  start();
  useView.setState({ bigMap: true });
  showLeg(1); showLeg(1);
  expect(news()).toEqual(["light 1", "hold", "leg 1", "light 1", "hold", "leg 1"]);
  useView.setState({ bigMap: false });
  expect(news()).toEqual(["free", "light null", "route"]);
});

test("a step tapped while the map was still loading is shown as soon as it's there", () => {
  showLeg(1);
  expect(start()).toEqual(["nobody", "draw", "light 1", "hold", "leg 1"]);
});

test("the running trip: follows you to the stop, then to the next stop", () => {
  const live = make();
  rideStore.begin(run(live));
  rideStore.patch({ where: where({}) });
  go("live");
  followed = "moved";
  expect(start()).toEqual(["nobody", "follow 49.87", "draw", "free", "light 1", "follow 49.87"]);
  rideStore.patch({ where: where({ state: "onboard", next: { name: "Langen", time: "" } }) });
  expect(news()).toEqual(["follow 49.99"]);
  me.fix({ lat: 49.9, lon: 8.6, t: 1, speed: 1, accuracy: 9 });
  expect(news()).toEqual(["you 49.9 null", "follow 49.99"]);
  showLeg(1, "path");
  expect(news()).toEqual(["light 1", "follow 49.99"]);
});

test("without your position the engine's look shows the stop or the ride itself", () => {
  rideStore.begin(run(make()));
  go("live");
  start();
  showLeg(1, "board");
  expect(news()).toEqual(["light 1", "stop 1"]);
  showLeg(1, "path");
  expect(news()).toEqual(["light 1", "leg 1"]);
  go("trip"); news();
  showLeg(1, "path");
  expect(news()).toEqual([]);                    // the map shows another screen's trip now
});

test("a tapped step is forgotten when the map follows you again", () => {
  rideStore.begin(run(make()));
  rideStore.patch({ where: where({}) });
  go("live");
  followed = "stays";
  start();
  showLeg(0);
  expect(news()).toEqual(["light 0", "hold", "leg 0"]);
  rideStore.patch({ where: where({ stopsLeft: 2 }) });
  expect([news(), useMapFocus.getState().leg]).toEqual([["follow 49.87"], 0]);
  followed = "moved";
  rideStore.patch({ where: where({ stopsLeft: 1 }) });
  expect([news(), useMapFocus.getState().leg]).toEqual([["follow 49.87", "light 1"], null]);
});

test("from the trip to the live screen and back: the same map, looked at anew", () => {
  start();
  rideStore.begin(run(useSearch.getState().trips[0]!));
  rideStore.patch({ where: where({ state: "atStop" }) });
  expect(news()).toEqual([]);
  go("live");
  expect(news()).toEqual(["free", "light 1", "follow 49.87", "stop 1"]);
  go("trip");
  expect(news()).toEqual(["free", "light null", "route"]);
});

test("the trip ended: the last picture stays until the screen changes", () => {
  rideStore.begin(run(make()));
  go("live");
  start();
  rideStore.end();
  expect(news()).toEqual([]);
});

test("your symbol, and where you should be in a tunnel", () => {
  start();
  me.fix({ lat: 50, lon: 8, t: 1, speed: 1, accuracy: 9 });
  setMeIcon("train"); setMeIcon("train");
  showGuess([50.05, 8.6]);
  showGuess(null);
  expect(news()).toEqual(["you 50 null", "you 50 train", "you 50.05 train guess", "you 50 train"]);
});

test("a language switch, and nothing at all after the end", () => {
  start();
  setLang("en");
  expect(news()).toEqual(["reword"]);
  showLeg(1); stopIt(); news();
  search.select(1); setLang("de"); showLeg(0); setMeIcon("bus");
  expect(news()).toEqual([]);
});

test("the goal: place to get on, next stop, last stop; none on foot, without a trip or at the end", () => {
  const x = make();
  expect(goalOf(x, where({}))).toEqual({ goal: DA, riding: false });
  expect(goalOf(x, where({ state: "onboard", next: { name: "Langen", time: "" } }))).toEqual({ goal: LA, riding: true });
  expect(goalOf(x, where({ state: "alight", next: null }))).toEqual({ goal: FF, riding: true });
  expect([goalOf(x, where({ li: 0 })), goalOf(x, where({ state: "done" })), goalOf(null, where({})), goalOf(x, null), goalOf(x, where({ li: -1 }))]).toEqual([null, null, null, null, null]);
});
