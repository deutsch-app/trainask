import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { ahead, ask, cancelledTrip, directTrip, footTrip, normalTrip, query, understood } from "../../../../shared/fixtures/answers.ts";
import { at, NOW, ride, trip } from "../../../../shared/fixtures/build.ts";
import { fakeServer } from "../../../../shared/fixtures/fetch.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { startViews, useView } from "../../app/stores/view.ts";
import { setClock } from "../../core/clock.ts";
import { setLang } from "../../core/i18n/index.ts";
import { storage } from "../../core/storage.ts";
import { setMyRoute } from "../../ui/myRoute.ts";
import { hideToast, useToast } from "../../ui/toast.ts";
import { ResultsScreen } from "./ResultsScreen.tsx";

const asked = vi.hoisted(() => ({ editQuestion: vi.fn(), repeat: vi.fn(), boardVehicle: vi.fn() }));
vi.mock("../search/index.ts", async () => {
  const { create } = await import("zustand");
  return { ...asked, SearchState: () => null, useAsking: create(() => ({ busy: false })) };
});
vi.mock("../aid/index.ts", () => asked);

let stop = () => {};
beforeEach(() => {
  setClock({ at: NOW, rate: 0 });
  vi.stubGlobal("fetch", fakeServer().fetch);
  vi.clearAllMocks();
  history.replaceState(null, "");
  stop = startViews();
  return () => { stop(); act(() => { search.clear(); setMyRoute(null); hideToast(); }); };
});
const draw = (part: Partial<typeof ask> = {}) => { search.setAnswer({ ...ask, ...part }); return render(<StrictMode><ResultsScreen /></StrictMode>); };
const rows = () => within(screen.getByRole("list")).getAllByRole("listitem").map((x) => x.textContent!.replace(/\s+/g, " ").trim());

test("the rows: times, delay, platform, countdown, cancelled ones", () => {
  draw({ understood: { ...understood, from: { ...understood.from!, options: [] } } });
  expect(rows()).toEqual([
    "ab 12:16+2 an 12:50RE60U4 42 min 1 Umstieg Gleis7neu los in 10 min",
    "12:22RB75Aschaffenburg HbfFällt aus",
    "ab 12:28 an 12:49RB68 21 min direkt Gleis4 Schnellste Live-Status nicht geprüft los in 28 min",
    "ab 12:20 an 12:55S3 S3 fällt aus",
  ]);
  act(() => setLang("en"));
  expect(rows()[0]).toBe("dep. 12:16+2 arr. 12:50RE60U4 42 min 1 change Platform7new go in 10 min");
  expect(screen.getByRole("list").getAttribute("aria-label")).toBe("Connections");
});
test("late from three minutes on; on foot only; a wait of hours", () => {
  const { container } = draw({ trips: [trip([ride("a", "RB1", 10, 30, { late: 3 })]), trip([ride("b", "RE2", 12, 30), ride("c", "RB3", 100, 120, { from: "Gießen Bahnhof" })]), footTrip], cancelledDepartures: [] });
  expect(container.querySelector("s")?.textContent).toBe("12:10");
  expect(rows()[1]).toContain("1 h 10 min Warten in Gießen");
  expect(rows()[2]).toContain("Fußweg");
});
test("the head: what was understood, notes, 'Wrong place?' asks again", () => {
  draw({ understood: { ...understood, time: at(60), arriveBy: true, prefer: "no_highspeed", dticket: true, ignored: ["via"], leftOut: "Blubb" } });
  const head = screen.getByRole("button", { name: /Suche ändern/ });
  expect(head.textContent).toBe("Darmstadt HbfFrankfurt Dom/RömerAnkunft bis Mo., 28. Dez., 13:00 · nur Nahverkehr · Deutschlandticket");
  fireEvent.click(head);
  expect(asked.editQuestion).toHaveBeenCalledOnce();
  expect(screen.getByText(/„Blubb“ kenne ich nicht/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Darmstadt Nordbahnhof" }));
  expect(asked.repeat).toHaveBeenCalledWith({ fromPick: understood.from!.options![0] });
  act(() => search.setPicks({ fromPick: understood.from!.options![0]! })); // you picked it yourself
  expect(screen.queryByText("Falscher Ort?")).toBeNull();
});
test("the times fly from the row you tapped, also the second time (P47)", () => {
  const from: (string | null)[] = [];
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) { from.push(this.textContent); return new DOMRect(0, 0, 10, 10); });
  draw({ cancelledDepartures: [] });
  act(() => useView.setState({ view: "results" }));
  fireEvent.click(screen.getByRole("button", { name: /RB68/ }));
  expect(from.slice(-2)).toEqual(["12:28", "12:49"]);
  act(() => useView.setState({ view: "results" }));
  fireEvent.click(screen.getByRole("button", { name: /S3/ }));
  expect(from.slice(-2)).toEqual(["12:20", "12:55"]);
});
test("nothing understood yet: the question as it was typed", () => {
  search.clear(); search.setText("nach <b>Mainz");
  render(<ResultsScreen />);
  expect(screen.getByRole("button", { name: "nach <b>Mainz. Suche ändern" }).textContent).toBe("nach <b>Mainz");
  expect(screen.queryByRole("list")).toBeNull();
});
test("the sentence only for 'arrive by' or when all are cancelled; walking is faster", () => {
  draw({ walk: 9 });
  expect([screen.queryByText(ask.answers.de!), screen.queryByText("Zu Fuß bist du schneller: etwa 9 min") !== null]).toEqual([null, true]);
  act(() => search.setAnswer({ ...ask, trips: [cancelledTrip] }));
  expect(screen.getByText(ask.answers.de!)).toBeTruthy();
  act(() => setLang("en"));
  expect(screen.getByText(ask.answers.en!)).toBeTruthy();
});
test("a tap opens that connection, a cancelled one too", () => {
  draw({ trips: [cancelledTrip, directTrip] });
  fireEvent.click(screen.getByRole("button", { name: /S3 fällt aus/ }));
  expect([useSearch.getState().sel, useView.getState().view]).toEqual([0, "trip"]);
});
test("time goes by: countdown, highlight and 'departed' change, the list isn't drawn again", () => {
  vi.useFakeTimers();
  try {
    setClock({ at: NOW, rate: 0 });
    draw({ trips: [trip([ride("a", "8", 2, 20)]), directTrip], cancelledDepartures: [] });
    const [one, two] = screen.getAllByRole("button", { name: /min/ }).filter((x) => x.dataset.i), marks = () => [one, two].map((x) => /first/.test(x!.className));
    expect([one!.textContent!.endsWith("los in 2 min"), marks()]).toEqual([true, [true, false]]);
    act(() => setClock({ at: NOW + 3 * 60_000, rate: 0 }));
    expect([one!.textContent!.endsWith("abgefahren"), marks(), one!.isConnected]).toEqual([true, [false, true], true]);
  } finally { vi.useRealTimers(); }
});
test("it may still be there: goes on with it, and goes away by itself (P273)", async () => {
  vi.stubGlobal("fetch", fakeServer({ "/api/ahead": { way: null, here: ahead.here } }).fetch);
  setClock({ at: Date.now() }); // looked up only with the real time
  const soon = trip([ride("a", "8", 5, 20, { base: Date.now() })]), here = { ...ahead.here[0]!, dep: new Date().toISOString() };
  vi.stubGlobal("fetch", fakeServer({ "/api/ahead": { way: null, here: [here] } }).fetch);
  draw({ trips: [soon], cancelledDepartures: [], query: { ...query } });
  fireEvent.click(await screen.findByRole("button", { name: "Ich bin drin" }));
  expect(asked.boardVehicle).toHaveBeenCalledWith(here, query.to, { inside: true });
  act(() => setClock({ at: Date.now() + 6 * 60_000 }));
  expect(screen.queryByRole("button", { name: "Ich bin drin" })).toBeNull();
});
test("new rows slide in once, newer times keep row and focus", () => {
  const { container, unmount } = draw(), sliding = () => container.querySelectorAll("li.in").length;
  expect(sliding()).toBe(4);
  const row = screen.getByRole("button", { name: /RB68/ });
  row.focus();
  act(() => search.replaceTrip(directTrip, { ...directTrip, checked: true }));
  expect([document.activeElement === row, row.textContent!.includes("nicht geprüft")]).toEqual([true, false]);
  act(() => search.replaceTrip(useSearch.getState().trips[0]!, { ...normalTrip, legs: normalTrip.legs.map((l, i) => (i === 1 ? { ...l, cancelled: true } : l)), cancelled: true }));
  expect(document.activeElement).toBe(row); // the other one went to the end
  unmount();
  expect(render(<ResultsScreen />).container.querySelectorAll("li.in")).toHaveLength(0);
});
test("later connections: the button goes when there are none, not for 'arrive by'", async () => {
  draw();
  fireEvent.click(screen.getByRole("button", { name: "Spätere Verbindungen" }));
  expect(screen.getByRole("button", { name: "Spätere Verbindungen" })).toMatchObject({ disabled: false, ariaDisabled: "true" }); // a switched off button would lose the focus
  await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Spätere Verbindungen" })).toBeNull());
  act(() => search.setAnswer({ ...ask, query: { ...query, arriveBy: true } }));
  expect(screen.queryByRole("button", { name: "Spätere Verbindungen" })).toBeNull();
});
test("the station hears which train you point at", () => {
  const heard: unknown[] = [], listen = (e: Event) => heard.push((e as CustomEvent<{ tripId: string } | null>).detail?.tripId ?? null);
  document.addEventListener("result-focus", listen);
  const { unmount } = draw(), row = screen.getByRole("button", { name: /RB68/ });
  fireEvent.pointerEnter(row); fireEvent.pointerLeave(row);
  act(() => row.focus());
  unmount();
  document.removeEventListener("result-focus", listen);
  expect(heard).toEqual(["rb68", null, "rb68", null]);
});
test("the star: saved, replaced, removed with undo; from your position the first stop", () => {
  draw();
  const star = () => screen.getByRole("button", { name: /Strecke/ }), message = () => useToast.getState().message!;
  fireEvent.click(star());
  expect([star().getAttribute("aria-pressed"), storage.get("route")?.a.name, message().text]).toEqual(["true", "Darmstadt Hbf", "Gemerkt. Du findest die Strecke auf der Startseite."]);
  fireEvent.click(star());
  expect([star().getAttribute("aria-pressed"), storage.get("route")]).toEqual(["false", null]);
  act(() => message().action!.run());
  expect(star().getAttribute("aria-pressed")).toBe("true");
  act(() => search.setAnswer({ ...ask, understood: { ...understood, from: { name: "", kind: "gps", place: "1,1" }, to: { name: "Mainz", kind: "place", place: "50,8.2" } } }));
  fireEvent.click(star());
  expect([message().text, storage.get("route")?.a]).toEqual(["Gemerkt statt Darmstadt Hbf → Frankfurt Dom/Römer.", { name: "Darmstadt Hbf", place: "49.8725,8.6293" }]);
  act(() => search.setAnswer({ ...ask, trips: [footTrip] }));
  expect(screen.queryByRole("button", { name: /Strecke/ })).toBeNull();
});
