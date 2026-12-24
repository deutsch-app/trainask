import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Trip } from "../../../../shared/contracts.ts";
import { ask, cancelledTrip, chanceTrip, directTrip, footTrip, normalTrip, query, split } from "../../../../shared/fixtures/answers.ts";
import { at, NOW, ride, stop, trip, walk } from "../../../../shared/fixtures/build.ts";
import { fakeServer, type Replies } from "../../../../shared/fixtures/fetch.ts";
import { rideStore, useRide } from "../../app/stores/ride.ts";
import { currentTrip, search } from "../../app/stores/search.ts";
import { show, startViews, useView } from "../../app/stores/view.ts";
import { setClock } from "../../core/clock.ts";
import { setLang } from "../../core/i18n/index.ts";
import { useToast } from "../../ui/toast.ts";
import { device } from "../device/index.ts";
import { showWholeRoute, useMapFocus } from "../map/index.ts";
import { rideEngine } from "../ride/index.ts";
import { useVehicle } from "../vehicle/open.ts";
import { useMissed } from "./ifMissed.ts";
import { ShareTrip } from "./ShareTrip.tsx";
import { useSplits } from "./splits.ts";
import { Timeline } from "./Timeline.tsx";
import { TripScreen } from "./TripScreen.tsx";

let stopViews = () => {}, server = fakeServer();
const serve = (replies: Replies = {}) => { server = fakeServer(replies); vi.stubGlobal("fetch", server.fetch); };
const phone = (yes: boolean) => vi.stubGlobal("matchMedia", (media: string) => ({ matches: yes && media.includes("860px"), media, addEventListener() {}, removeEventListener() {} }));
const open = (x: Trip = normalTrip) => { search.setAnswer({ ...ask, trips: [x, directTrip] }); act(() => show("trip")); return render(<TripScreen />); };
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  setClock({ at: NOW, rate: 0 });
  serve();
  phone(true);
  stopViews = startViews();
  rideStore.end();
  search.clear();
  showWholeRoute();
  useSplits.setState({ known: {} });
  useMissed.setState({ known: {} });
  vi.spyOn(rideEngine, "check").mockResolvedValue();
  vi.spyOn(rideEngine, "start").mockImplementation(() => {});
});
afterEach(() => { stopViews(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); useToast.setState({ message: null }); });

test("head: departure of the first ride, arrival, duration, changes; checks the live data once", () => {
  open();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toMatch(/12:16.*12:50/);
  expect(screen.getByRole("banner").textContent).toContain("42 min · 1 Umstieg");
  expect(rideEngine.check).toHaveBeenCalledExactlyOnceWith({ shown: true });
  expect(screen.queryByText("Live-Status nicht geprüft", { exact: false })).toBeNull();
});

test("head: another day, and live data nobody looked up", () => {
  const far = trip([ride("n", "RE1", 13 * 60, 14 * 60)], { checked: false });
  open(far).unmount();
  open({ ...trip([ride("m", "RE1", 11 * 60, 15 * 60)]), checked: false });
  expect(screen.getByRole("banner").textContent).toContain("4 h 0 min · direkt");
  expect(screen.getByRole("banner").textContent).toContain("Live-Status nicht geprüft");
});

test("a ride card: delay, platform, direction, stops, level, notices", () => {
  open(trip([ride("re", "RE60", 14, 32, { late: 5, track: "7", trackPlanned: "5", toTrack: "12", fromLevel: 1, stops: [stop("Langen", 20), stop("Egelsbach", 25, null, { cancelled: true })],
    alerts: [{ title: "Eins", text: "a\nb" }, { title: "", text: "<b>x</b>" }, { title: "Drei", text: "c" }] })]));
  const card = screen.getAllByRole("listitem")[0]!;
  expect(card.textContent).toContain("12:19 12:14");
  expect(card.textContent).toContain("Heute Gleis 7 statt 5");
  expect(card.textContent).toContain("Ebene 1 (oben)");
  expect(card.textContent).toContain("3 Stationen · 18 min");
  expect(within(card).getByText("kein Halt")).toBeTruthy();
  expect(card.textContent).toContain("Eins");
  expect(card.textContent).toContain("Hinweis");
  expect(card.textContent).toContain("<b>x</b>"); // from outside: only ever text
  expect(card.textContent).not.toContain("Drei");
  fireEvent.click(within(card).getByRole("button", { name: "Wo ist die Bahn gerade?" }));
  expect(useVehicle.getState().ride?.tripId).toBe("re");
});

test("a bus: which side of the road; nothing to look up without a trip id", () => {
  open(trip([ride("", "H", 4, 9, { mode: "BUS", headsign: "Anne-Frank-Straße" })]));
  expect(screen.getByText(/Auf der Seite für/).textContent).toBe("Auf der Seite für Busse Richtung Anne-Frank-Straße warten.");
  expect(screen.queryByRole("button", { name: /Wo ist/ })).toBeNull();
  expect(screen.getByText(/Ohne Halt/)).toBeTruthy();
});

test("a change: how much of the gap you walk, what is left; red at two minutes, and too short", () => {
  const change = (dep: number) => trip([ride("a", "RE1", 0, 20), walk(4, 20), ride("b", "U4", dep, 40, { mode: "SUBWAY" })]);
  const { rerender } = render(<Timeline trip={change(30)} />), all = () => screen.getByRole("list").textContent;
  expect(all()).toContain("4 min Weg, 6 min Luft");
  expect(all()).not.toContain("gehen");
  rerender(<Timeline trip={change(26)} />);
  expect(all()).toContain("2 min Luft");
  rerender(<Timeline trip={change(21)} />);
  expect(all()).toContain("3 min zu wenig für diesen Umstieg");
  expect(all()).toContain("U4 ist wohl nicht mehr zu schaffen");
});

test("the way on after a missed change and the divided train come by themselves, only after a moment, and opened parts stay open", async () => {
  serve({ "/api/refresh": { trips: [trip([ride("u4b", "U5", 53, 60)])], cancelledDepartures: [], checked: at(0) }, "/api/split": (b) => (b.tripId === "sp1" ? split : { split: null }) });
  const x = trip([ride("sp1", "S1", 14, 32, { mode: "SUBURBAN", toPos: [50, 8] }), ride("sp2", "U4", 43, 47, { mode: "SUBWAY" })]), { container } = open(x);
  container.querySelector("details")!.open = true;
  await pass(1100);
  expect(server.calls).toHaveLength(0);
  await pass(300);
  expect(screen.getByText("Dieser Zug wird in Neufahrn geteilt")).toBeTruthy();
  expect(screen.getByText("Verpasst? Weiter um 12:53 mit U5, 13 min später am Ziel.")).toBeTruthy();
  act(() => search.replaceTrip(currentTrip()!, { ...x, legs: x.legs.map((l) => ({ ...l })) }));
  expect(container.querySelector("details")!.open).toBe(true);
  await pass(5000);
  expect(server.calls.map((c) => c.route)).toEqual(["/api/split", "/api/refresh"]);
});

test("left before the moment is over: nothing is asked", async () => {
  open().unmount();
  await pass(5000);
  expect(server.calls).toHaveLength(0);
});

test("cancelled: says so, asks nothing, and the button goes back to the list", async () => {
  search.setAnswer({ ...ask, trips: [cancelledTrip] });
  act(() => { show("results"); show("trip"); });
  render(<TripScreen />);
  await pass(3000);
  expect(server.calls).toHaveLength(0);
  expect(screen.getByText("S3 fällt aus")).toBeTruthy();
  expect(screen.queryByText(/los in|Los/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Andere Verbindung wählen" }));
  await pass(50);
  expect(rideEngine.start).not.toHaveBeenCalled();
});

test("when to go, by itself: in n minutes, now, tight, gone", async () => {
  open(trip([walk(5, 5), ride("a", "RE1", 10, 20)]));
  const line = () => screen.queryByText(/los|knapp/i, { selector: "p" });
  expect(line()?.textContent).toBe("In 5 min los");
  setClock({ at: Date.parse(at(5)), rate: 0 });
  await pass(1000);
  expect(line()?.textContent).toBe("Jetzt los");
  setClock({ at: Date.parse(at(7)), rate: 0 });
  await pass(1000);
  expect(line()?.textContent).toBe("Knapp, 5 min Fußweg");
  expect(line()?.className).toContain("late");
  setClock({ at: Date.parse(at(11)), rate: 0 });
  await pass(1000);
  expect(line()).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Fahrt starten" }));
  expect(rideEngine.start).toHaveBeenCalledOnce();
});

test("the trip you're on: newest times from the ride, the step you're at, and the way back to it", () => {
  search.setAnswer({ ...ask, trips: [normalTrip] });
  rideStore.begin({ trips: [normalTrip], sel: 0, query });
  rideStore.patch({ where: { state: "onboard", li: 1, sure: true, ask: null } });
  act(() => show("trip"));
  render(<TripScreen />);
  expect(rideEngine.check).not.toHaveBeenCalled();
  expect(document.querySelectorAll("[aria-current=step]")).toHaveLength(1);
  act(() => rideStore.replaceTrip(useRide.getState().run!.trips[0]!, { ...normalTrip, end: at(66) }));
  expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("13:06");
  fireEvent.click(screen.getByRole("button", { name: "Zurück zur Fahrt" }));
  expect(useView.getState().view).toBe("live");
});

test("back from the running trip: its plan as it is now, another train and all", () => {
  search.setAnswer({ ...ask, trips: [normalTrip, directTrip] });
  rideStore.begin({ trips: [directTrip, chanceTrip], sel: 1, query });
  act(() => { show("live"); show("trip"); });
  render(<TripScreen />);
  expect(currentTrip()?.legs[0]?.line).toBe("H");
  expect(rideEngine.check).not.toHaveBeenCalled(); // the engine looks after it by itself
  expect(screen.getByRole("button", { name: "Zurück zur Fahrt" })).toBeTruthy();
  expect(screen.getByText(/Erwischst du in Luisenplatz noch 8 um 12:09/)).toBeTruthy();
});

test("a walk: phones open the big map there; computers go there, and back with a second tap", () => {
  const { unmount } = open(), tap = () => fireEvent.click(screen.getByRole("button", { name: /Umsteigen in U-Bahn U4/ }));
  tap();
  expect([useView.getState().bigMap, useMapFocus.getState().leg]).toEqual([true, 2]);
  unmount();
  act(() => { show("results"); showWholeRoute(); });
  phone(false);
  open();
  tap();
  expect([useView.getState().bigMap, useMapFocus.getState().leg]).toEqual([false, 2]);
  tap();
  expect(useMapFocus.getState().leg).toBeNull();
});

test("the running trip keeps the way on to its own destination while you search for something else", () => {
  const x = trip([ride("a", "RE1", 0, 20), ride("b", "RE2", 23, 40)]), key = `b|${at(23)}|${query.to.place}`;
  useMissed.setState({ known: { [key]: { dep: at(50), line: "RB9", end: at(70) } } });
  rideStore.begin({ trips: [x], sel: 0, query });
  search.setAnswer({ ...ask, query: { ...query, to: { name: "Kassel", place: "51,9" } } });
  render(<Timeline trip={x} current={0} />);
  expect(screen.getByText("Verpasst? Weiter um 12:50 mit RB9, 30 min später am Ziel.")).toBeTruthy();
});

test("phones have back and share over the map, computers in the head", () => {
  open().unmount();
  expect(screen.queryByRole("button", { name: "Ankunft teilen" })).toBeNull();
  phone(false);
  open();
  expect(screen.getByRole("button", { name: "Zurück" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Ankunft teilen" })).toBeTruthy();
});

test("sharing: no share menu says it's copied, no copying shows the text itself, a closed menu says nothing", async () => {
  search.setAnswer({ ...ask, trips: [normalTrip] });
  render(<ShareTrip />);
  const share = vi.spyOn(device, "share"), tap = () => act(async () => { fireEvent.click(screen.getByRole("button")); });
  share.mockResolvedValue("shared");
  await tap();
  expect(useToast.getState().message).toBeNull();
  share.mockResolvedValue("copied");
  await tap();
  expect(useToast.getState().message?.text).toBe("Text kopiert");
  share.mockResolvedValue("failed");
  await tap();
  expect(useToast.getState().message?.text).toBe("Ich komme voraussichtlich um 12:50 an: Frankfurt Dom/Römer.");
  expect(share.mock.calls[0]).toEqual(["Ich komme voraussichtlich um 12:50 an: Frankfurt Dom/Römer."]); // no link, no place
});

test("a trip on foot, and the other language in the middle", () => {
  open(footTrip);
  expect(screen.getByText("Zu Fuß zum Ziel")).toBeTruthy();
  expect(screen.getByRole("list").textContent).toContain("Frankfurt Dom/Römer");
  act(() => setLang("en"));
  expect(screen.getByText("Walk to your destination")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Start trip" })).toBeTruthy();
});

test("no trip (a reload that knows nothing): an empty screen, no crash", () => {
  render(<TripScreen />);
  expect(document.body.textContent).toBe("");
});
