import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { RefreshAnswer, RefreshBody } from "../../../../shared/contracts.ts";
import { at, NOW, ride, trip, walk } from "../../../../shared/fixtures/build.ts";
import { fakeServer, type Replies } from "../../../../shared/fixtures/fetch.ts";
import { me } from "../../app/stores/me.ts";
import { rideStore } from "../../app/stores/ride.ts";
import { useSearch } from "../../app/stores/search.ts";
import { setSetting } from "../../app/stores/settings.ts";
import { startViews, useView } from "../../app/stores/view.ts";
import { setClock } from "../../core/clock.ts";
import { setLang } from "../../core/i18n/index.ts";
import { storage } from "../../core/storage.ts";
import { setMyRoute, useMyRoute } from "../../ui/myRoute.ts";
import * as searching from "../search/index.ts";
import { RouteCard } from "./RouteCard.tsx";
import { useRouteLoader } from "./routeLoader.ts";

vi.mock("../search/index.ts", () => ({ ask: vi.fn(), dropQuestion: vi.fn() }));

const A = { name: "Darmstadt Hauptbahnhof", place: "49.8726,8.6302" }, B = { name: "Frankfurt Hbf", place: "50.1063,8.662" }, MIN = 60_000;
const near = (min: number, line = "RE60") => trip([walk(4, min - 4), ride(`${line}-${min}`, line, min, min + 20, { track: "7", trackPlanned: "7" })]);
const answer = (trips = [near(10), near(30), near(50), near(70)]): RefreshAnswer => ({ trips, cancelledDepartures: [], checked: at(0) });

let stopViews = () => {};
/** The time goes on by `ms`, for the page clock and all timers. */
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
async function open(replies: Replies = {}) {
  const server = fakeServer({ "/api/refresh": answer(), ...replies });
  vi.stubGlobal("fetch", server.fetch);
  const page = render(<StrictMode><RouteCard /></StrictMode>);
  await pass(20);
  return { ...page, asked: () => server.asked("/api/refresh") as unknown as RefreshBody[], rows: () => [...page.container.querySelectorAll("li")].map((x) => x.textContent ?? "") };
}
const button = (name: RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  setClock({ at: NOW, rate: 1 });
  stopViews = startViews();
  setMyRoute({ a: A, b: B, prefer: "fastest", dticket: true, dir: "ab", at: null });
});
afterEach(() => {
  act(() => { stopViews(); me.reset(); rideStore.end(); setMyRoute(null); setSetting("moreTime", false); });
  vi.mocked(searching.ask).mockClear();
  useRouteLoader.setState({ kept: null, loading: "" });
  vi.useRealTimers();
});

test("the next three, asked for once, with the route's own wishes", async () => {
  const { rows, asked, container } = await open();
  expect(rows()).toHaveLength(3);
  expect(rows()[0]).toMatch(/RE60.*12:10.*Gleis 7.*los in [56] min.*an 12:30/);
  expect(asked()).toEqual([{ from: A, to: B, time: null, prefer: "fastest", dticket: true, show: 3, lang: "de" }]);
  expect(container.textContent).toContain("Darmstadt Hbf");
  act(() => setLang("en"));
  expect(rows()[0]).toMatch(/Platform 7.*go in [56] min.*arr\. 12:30/);
  expect(asked()).toHaveLength(1);
});

test("more than two rides: the first and +n; a changed platform is red; a delay is shown", async () => {
  const long = trip([ride("a", "S3", 5, 10, { late: 5, track: "3", trackPlanned: "1" }), ride("b", "RE1", 20, 30), ride("c", "U4", 40, 50)]);
  const { rows, container } = await open({ "/api/refresh": answer([long]) });
  expect(rows()[0]).toMatch(/S3\+2.*12:10 12:05.*Gleis 3/);
  expect(container.querySelector("[class*=moved]")?.textContent).toBe("Gleis 3");
});

test("no route or a running trip: no card and no request", async () => {
  rideStore.begin({ trips: [near(5)], sel: 0, query: { from: A, to: B, time: null, arriveBy: false, prefer: null, dticket: false } });
  const { container, asked } = await open();
  expect(container.innerHTML).toBe("");
  act(() => { setMyRoute(null); rideStore.end(); });
  await pass(2000);
  expect([container.innerHTML, asked().length]).toEqual(["", 0]);
});

test("departed ones vanish and the focus stays on the card; only when nothing is left it asks again", async () => {
  const { rows, asked } = await open({ "/api/refresh": (_, nth) => (nth === 1 ? answer([near(5), near(8)]) : answer([near(30)])) });
  button(/12:05/).focus();
  await pass(6 * MIN);
  expect([rows().length, asked().length]).toEqual([1, 1]);
  expect(document.activeElement?.textContent).toContain("12:08");
  await pass(3 * MIN);
  expect([rows().length, asked().length]).toEqual([1, 2]);
  expect(rows()[0]).toContain("12:30");
});

test("nothing found: says so and asks at most every 90 seconds; the button asks at once", async () => {
  const { asked, container } = await open({ "/api/refresh": answer([]) });
  expect(container.textContent).toContain("Gerade keine Verbindung gefunden.");
  await pass(80_000);
  expect(asked()).toHaveLength(1);
  fireEvent.click(button(/Neu laden/));
  await pass(20);
  expect(asked()).toHaveLength(2);
  await pass(100_000);
  expect(asked()).toHaveLength(3);
});

test("no connection: the old rows stay and say how old they are; back online it asks again", async () => {
  const { rows, asked, container } = await open({ "/api/refresh": (_, nth) => (nth === 2 ? "offline" : answer()) });
  await pass(91_000);
  act(() => void document.dispatchEvent(new Event("visibilitychange"))); // the app comes back to the front
  await pass(20);
  expect([asked().length, rows().length]).toEqual([2, 3]);
  expect(container.textContent).toContain("Keine Verbindung, Stand 12:00");
  act(() => void window.dispatchEvent(new Event("online")));
  await pass(20);
  expect(asked()).toHaveLength(3);
  expect(container.textContent).not.toContain("Stand");
});

test("failed without old rows: says so, with a way to try again", async () => {
  const { container } = await open({ "/api/refresh": "offline" });
  expect(container.textContent).toContain("Das hat gerade nicht geklappt.");
  expect(button(/Neu laden/)).toBeTruthy();
});

test("turned round: loads the other direction, and the late answer of the first one never shows", async () => {
  let first = (_: RefreshAnswer) => {};
  const { asked, rows, container } = await open({ "/api/refresh": (_, nth) => (nth === 1 ? new Promise((done) => { first = done; }) : answer([near(15, "S6")])) });
  expect(container.textContent).toContain("Verbindungen werden geladen");
  fireEvent.click(button(/Richtung tauschen/));
  await pass(20);
  expect(asked().map((x) => x.from.name)).toEqual([A.name, B.name]);
  await act(async () => { first(answer()); await vi.advanceTimersByTimeAsync(20); });
  expect(rows()).toHaveLength(1);
  expect(rows()[0]).toContain("S6");
  expect(storage.get("route")).toMatchObject({ dir: "ba", at: expect.any(Number) as number });
});

test("a new position turns the direction", async () => {
  const { asked } = await open();
  act(() => me.fix({ lat: 50.11, lon: 8.66, t: NOW, speed: null, accuracy: 10 }));
  await pass(20);
  expect(asked().map((x) => x.from.name)).toEqual([A.name, B.name]);
  expect(storage.get("route")?.dir).toBe("ba");
});

test("old bug P271: switching 'more time' loads anew instead of 'loading' for good", async () => {
  const { asked, rows } = await open();
  act(() => void setSetting("moreTime", true));
  await pass(20);
  expect(asked()).toHaveLength(2);
  expect(asked()[1]).toMatchObject({ moreTime: true });
  expect(rows()).toHaveLength(3);
});

test("back within 90 seconds: the same rows without asking", async () => {
  const { asked, unmount } = await open();
  unmount();
  render(<RouteCard />);
  await pass(20);
  expect(asked()).toHaveLength(1);
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
});

test("a row opens that trip with the list behind it; the head opens the list; nothing there yet: a search", async () => {
  await open({ "/api/refresh": (_, nth) => (nth === 1 ? answer() : "silence") });
  fireEvent.click(button(/12:30.*los|RE60.*12:30Gleis/));
  expect([useView.getState().view, useSearch.getState().sel, useSearch.getState().text]).toEqual(["trip", 1, "von Darmstadt Hauptbahnhof nach Frankfurt Hbf"]);
  expect(useSearch.getState().query).toMatchObject({ from: A, to: B, prefer: "fastest", dticket: true });
  expect(searching.dropQuestion).toHaveBeenCalled();
  fireEvent.click(button(/Alle Verbindungen/));
  expect([useView.getState().view, useSearch.getState().sel, useSearch.getState().trips.length]).toEqual(["results", 0, 4]);
  expect(searching.ask).not.toHaveBeenCalled();
  fireEvent.click(button(/Richtung tauschen/));
  await pass(20);
  fireEvent.click(button(/Alle Verbindungen/));
  expect(searching.ask).toHaveBeenCalledWith("von Frankfurt Hbf nach Darmstadt Hauptbahnhof", { picks: { fromPick: { ...B, kind: "station" }, toPick: { ...A, kind: "station" } } });
});

test("another route instead of this one is loaded at once", async () => {
  const { asked } = await open(), C = { name: "Mainz Hbf", place: "50.0012,8.2587" };
  act(() => setMyRoute({ a: A, b: C, dir: "ab", at: null }));
  await pass(20);
  expect(asked()[1]).toMatchObject({ to: C, prefer: null, dticket: false });
  expect(useMyRoute.getState().route?.b).toEqual(C);
});

/** The second answer (the unwanted one) comes when `late` is called. */
async function openWithLate(reply: RefreshAnswer | "offline") {
  let late = () => {};
  const page = await open({ "/api/refresh": (_, nth) => (nth === 2 ? new Promise((done) => { late = () => done(reply); }) : answer()) });
  return { ...page, rows: () => page.rows().map((x) => x.slice(0, 9)), late: () => act(async () => { late(); await vi.advanceTimersByTimeAsync(20); }) };
}
test("turned round and back before the answer is there: the rows stay, no third request (P130)", async () => {
  const { asked, rows, container, late } = await openWithLate("offline"), before = rows();
  fireEvent.click(button(/Richtung tauschen/));
  await pass(20);
  fireEvent.click(button(/Richtung tauschen/));
  await pass(20);
  expect(rows()).toEqual(before);
  await late();
  expect([asked().length, rows()]).toEqual([2, before]);
  expect(container.textContent).not.toMatch(/nicht geklappt|Stand|geladen/);
});

test("'more time' on and off before the answer is there: the rows stay, no third request (P130)", async () => {
  const { asked, rows, late } = await openWithLate(answer([near(15, "S6")])), before = rows();
  act(() => void setSetting("moreTime", true));
  await pass(20);
  act(() => void setSetting("moreTime", false));
  await pass(20);
  await late();
  expect([asked().length, rows()]).toEqual([2, before]);
});

const saveTrip = (end: number) => storage.set("liveTrip", { trip: { ...near(5), end: at(end) }, query: { from: A, to: B, time: null, arriveBy: false, prefer: null, dticket: false } });
test("reloaded during a trip: the card waits for it and asks nothing (P125, P132)", async () => {
  saveTrip(25);
  const { container, asked } = await open();
  await pass(2000);
  expect([container.innerHTML, asked().length]).toEqual(["", 0]);
  act(() => rideStore.begin({ trips: [near(5)], sel: 0, query: { from: A, to: B, time: null, arriveBy: false, prefer: null, dticket: false } }));
  await pass(20_000);
  expect([container.innerHTML, asked().length]).toEqual(["", 0]);
});

test("a saved trip that isn't resumed doesn't hide the card for good; one that is long over not at all", async () => {
  saveTrip(-10);
  const { rows, unmount } = await open();
  expect(rows()).toHaveLength(0);
  await pass(6000);
  expect(rows()).toHaveLength(3);
  unmount();
  saveTrip(-300);
  expect((await open()).rows()).toHaveLength(3);
});
