// The dialogs on the way: help sheet, money back, "which one am I in?".
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import type { Mode, Ride } from "../../../../shared/contracts.ts";
import * as answers from "../../../../shared/fixtures/answers.ts";
import { at, NOW, ride, trip } from "../../../../shared/fixtures/build.ts";
import { fakeServer, type Replies } from "../../../../shared/fixtures/fetch.ts";
import { me, useMe } from "../../app/stores/me.ts";
import { rideStore } from "../../app/stores/ride.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { setClock } from "../../core/clock.ts";
import { setLang } from "../../core/i18n/index.ts";
import type { Promised, Where } from "../../core/where.ts";
import { useToast } from "../../ui/toast.ts";
import { rideEngine, useRideInfo } from "../ride/index.ts";
import { BOARDS, exampleView } from "../ride/examples.ts";
import { AidDialogs } from "./AidDialogs.tsx";
import { claimData, claimText } from "./claim.ts";
import { questions, sentence } from "./help.ts";
import { WhereYouAre } from "./HelpDialog.tsx";
import { boardVehicle, closeAid, openAid, useAid } from "./open.ts";

const bus = (o: Partial<Ride> = {}) => ride("b", "23", 5, 25, { mode: "BUS", headsign: "Marktplatz", from: "Schule", to: "Darmstadt Hauptbahnhof", ...o });
const where = (state: Where["state"], o: Partial<Where> = {}): Where => ({ state, li: 0, sure: true, ask: null, ...o });
const train = ride("re60", "RE60", 3, 21), running = trip([train]);
const begin = (o: Partial<Where> = {}) => { rideStore.begin({ trips: [running], sel: 0, query: answers.query }); rideStore.patch({ where: where("onboard", o) }); useRideInfo.setState({ view: exampleView(BOARDS.onboard) }); };
const serve = (replies: Replies) => { const server = fakeServer(replies); vi.stubGlobal("fetch", server.fetch); return server; };
const here = () => me.fix({ lat: 49.87, lon: 8.63, t: NOW, speed: 12, accuracy: 10 });
const show = async (open: () => void) => { render(<AidDialogs />); await act(async () => open()); await screen.findByRole("dialog", {}, { timeout: 8000 }); };

beforeEach(() => { setClock({ at: NOW, rate: 0 }); closeAid(); rideStore.end(); search.clear(); search.setTrips([], { query: null }); me.reset(); useRideInfo.setState({ view: null, other: null, pocket: false }); });

// ---- help ----
test("the German sentences to show someone fit the vehicle, also in English", () => {
  setLang("en");
  const ask = (what: "right" | "where" | "off" | "help", mode: Mode, line: string) => sentence(what, { ...bus(), mode, line });
  expect(ask("right", "BUS", "23")).toMatch(/dieser Bus nach Darmstadt Hbf\?/);
  expect(ask("right", "TRAM", "3")).toMatch(/diese Straßenbahn/);
  for (const mode of ["REGIONAL_RAIL", "SUBURBAN", "SUBWAY"] as const) expect(ask("right", mode, "X1")).toMatch(/dieser Zug/);
  expect(ask("where", "SUBURBAN", "S3")).toMatch(/die S3/);
  expect(ask("where", "REGIONAL_RAIL", "RE60")).toMatch(/der RE60/);
  expect(ask("where", "BUS", "Bus 23")).toMatch(/der Bus 23 Richtung/);
  expect(ask("off", "BUS", "23")).toMatch(/Darmstadt Hbf/);
  for (const what of ["right", "where", "off", "help"] as const) expect(ask(what, "BUS", "23")).not.toMatch(/[{}]|undefined|hc\./);
  expect(sentence("help", null).length).toBeGreaterThan(10);
});
test("only the questions that make sense now", () => {
  expect(questions(bus(), "onboard")).toEqual(["right", "off", "help"]);
  expect(questions(bus(), "atStop")).toEqual(["right", "where", "off", "help"]);
  expect(questions(bus(), "heading")).toEqual(["where", "off", "help"]);
  expect(questions(null, "done")).toEqual(["help"]);
});
test("where you are: names from outside stay plain text, the destination is always there", () => {
  const legs = [bus({ from: "<img src=x>", headsign: "<b onclick=1>" })];
  for (const state of ["heading", "atStop", "onboard", "missed", "done"] as const) {
    const { container, unmount } = render(<WhereYouAre trip={trip(legs)} where={where(state, { next: { name: "<script>", time: at(3) } })} />);
    expect(container.querySelector("img,script")).toBeNull();
    expect(container.textContent).toContain("Darmstadt Hbf");
    expect(container.textContent).not.toMatch(/[{}\u0001]|undefined/);
    unmount();
  }
});
test("the help sheet: a card in large letters, back again, emergency numbers", async () => {
  begin({ next: { name: "Langen", time: at(8) } });
  setLang("en");
  await show(() => openAid("help"));
  expect(screen.getByText("Langen")).toBeTruthy();
  expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["tel:112", "tel:110"]);
  fireEvent.click(screen.getByText("Please tell me when to get off"));
  expect(screen.getByText(/^Ich muss in Frankfurt/).getAttribute("lang")).toBe("de");
  expect(screen.getByText("Please tell me when to get off")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByText("Emergency")).toBeTruthy();
});
test("no trip, no help sheet", () => { openAid("help"); expect(useAid.getState().open).toBeNull(); });

// ---- money back ----
const promise: Promised = { start: at(0), planned: at(60), to: "Ziel", rides: [bus(), ride("r", "RE60", 30, 50)] };
test("money back: the data for the form, without buses", () => {
  const text = claimText(claimData(promise, at(130)));
  expect(text).toMatch(/28\. Dezember 2026/);
  expect(text).toMatch(/RE60: .*12:30 → .*12:50/);
  expect(text).toMatch(/13:00[\s\S]*14:10/);
  expect(text).not.toMatch(/23:|undefined|NaN/);
});
test("money back: copies, or marks the text when the browser doesn't allow it", async () => {
  rideStore.begin({ trips: [running], sel: 0, query: { ...answers.query, dticket: true } }, { promise });
  useRideInfo.setState({ view: exampleView({ ...BOARDS.arrived, end: at(130) }) });
  await show(() => openAid("claim"));
  expect(screen.getByText(/^Deutschlandticket: 1,50/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Daten kopieren" }));
  await screen.findByRole("button", { name: "Text ist markiert, jetzt kopieren" });
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  fireEvent.click(screen.getByRole("button", { name: /markiert/ }));
  await screen.findByRole("button", { name: "Daten kopiert" });
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("Ankunft tatsächlich: 14:10"));
});

// ---- which one am I in ----
const [first, second] = answers.detect.candidates;
test("the list: most likely first, then departures; cancelled ones can't be tapped", async () => {
  begin(); here();
  serve({ "/api/detect": { sure: false, candidates: [first!] }, "/api/departures": { stop: "Schule", departures: [...answers.departures.departures, { ...answers.departures.departures[0]!, tripId: "gone", line: "X9", cancelled: true }] } });
  await show(() => openAid("other"));
  await screen.findByText("Wahrscheinlich");
  await screen.findByText("Abfahrten: Schule");
  expect((screen.getByText("X9").closest("button")!).disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Ich bin schon ausgestiegen" })).toBeTruthy();
});
test("rows keep their place when the list gets better", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  begin(); here();
  serve({ "/api/detect": (_, nth) => ({ sure: false, candidates: nth === 1 ? [first!] : [second ?? { ...first!, tripId: "z", line: "Z1" }, first!] }), "/api/departures": { stop: "", departures: [] } });
  await show(() => openAid("other"));
  await screen.findByText(first!.line);
  await act(() => vi.advanceTimersByTimeAsync(10_500));
  const lines = [...document.querySelectorAll("dialog button")].map((b) => b.textContent);
  expect(lines.findIndex((x) => x?.startsWith(first!.line))).toBeLessThan(lines.findIndex((x) => x?.startsWith(second?.line ?? "Z1")));
  vi.useRealTimers();
});
test("sure, and it is your train: closes and says so", async () => {
  begin(); here();
  const send = vi.spyOn(rideEngine, "send");
  serve({ "/api/detect": { sure: true, candidates: [{ ...first!, tripId: "re60" }] }, "/api/departures": "offline" });
  render(<AidDialogs />);
  act(() => openAid("other"));
  await waitFor(() => expect(send).toHaveBeenCalledWith("aboard"));
  expect(useAid.getState().open).toBeNull();
  expect(useToast.getState().message?.text).toBe("Alles gut, du bist richtig: RE60");
});
test("without location: a stop by name, and a chip from your trip", async () => {
  begin();
  const server = serve({ "/api/departures": answers.departures, "/api/ask": answers.ask });
  await show(() => openAid("other"));
  fireEvent.click(await screen.findByRole("button", { name: "Darmstadt Hauptbahnhof" }));
  await waitFor(() => expect(server.calls.filter((c) => c.route === "/api/departures").length).toBeGreaterThan(1));
  fireEvent.change(screen.getByLabelText(/Ohne Standort/), { target: { value: "Langen" } });
  fireEvent.click(screen.getByRole("button", { name: "Abfahrten zeigen" }));
  await waitFor(() => expect(server.calls.find((c) => c.route === "/api/ask")?.body.text).toBe("von Langen nach Langen"));
});

test("the stop you typed is found although the answer is slower than the next look around", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  begin();
  rideStore.begin({ trips: [trip([{ ...train, fromStopId: "" }])], sel: 0, query: answers.query });
  let reply = (_: typeof answers.ask) => {};
  const server = serve({ "/api/departures": answers.departures, "/api/ask": () => new Promise((done) => { reply = done; }) });
  await show(() => openAid("other"));
  fireEvent.change(await screen.findByLabelText(/Ohne Standort/), { target: { value: "Langen" } });
  fireEvent.click(screen.getByRole("button", { name: "Abfahrten zeigen" }));
  expect(screen.getByRole("button", { name: "Abfahrten zeigen …" })).toBeTruthy();
  await act(() => vi.advanceTimersByTimeAsync(11_000));
  await act(async () => reply(answers.ask));
  await waitFor(() => expect(server.asked("/api/departures")).toHaveLength(1));
  expect(await screen.findByRole("button", { name: "Abfahrten zeigen" })).toBeTruthy();
  vi.useRealTimers();
});
test("odd answers are no lists: nothing breaks", async () => {
  const errors = vi.spyOn(console, "error");
  begin(); here();
  serve({ "/api/departures": {} as never, "/api/detect": {} as never, "/api/switch": {} as never });
  await show(() => openAid("other"));
  await screen.findByText("In deiner Nähe finde ich gerade kein Fahrzeug.");
  await act(() => boardVehicle(picked));
  await screen.findByRole("alert");
  expect(errors).not.toHaveBeenCalled();
});
test("the minutes in the list go on counting", async () => {
  begin(); here();
  const row = { ...answers.departures.departures[0]!, dep: at(5), planned: at(5), cancelled: false };
  serve({ "/api/detect": "offline", "/api/departures": { stop: "Schule", departures: [row] } });
  await show(() => openAid("other"));
  await screen.findByText("5 min");
  act(() => setClock({ at: NOW + 4 * 60_000, rate: 0 }));
  await screen.findByText("1 min");
});
test("'No, show others' really looks for others", async () => {
  begin(); here();
  serve({ "/api/detect": { sure: false, candidates: [{ ...first!, tripId: "x1" }] }, "/api/departures": answers.departures });
  await show(() => openAid("other", [{ ...first!, tripId: "x1" }]));
  fireEvent.click(screen.getByRole("button", { name: "Nein, andere zeigen" }));
  await screen.findByText(/^Abfahrten: /);
});
test("closed, and the button that opened it is gone: the focus goes to the board", async () => {
  begin();
  const board = document.createElement("div"), button = document.createElement("button");
  board.id = "board"; board.tabIndex = -1; document.body.append(board, button); button.focus();
  await show(() => openAid("help"));
  button.remove();
  act(closeAid);
  expect(document.activeElement).toBe(board);
  board.remove();
});

const picked = { tripId: "h1", line: "H", mode: "BUS" as const, headsign: "Kleyerstraße", stopId: "s", stop: "Schule", planned: at(3), dep: at(4) };
test("planning on: the same journey changes the trip, another one starts it anew", async () => {
  const change = vi.spyOn(rideEngine, "change"), start = vi.spyOn(rideEngine, "start"), send = vi.spyOn(rideEngine, "send");
  const server = serve({ "/api/switch": answers.switched });
  begin();
  await act(() => boardVehicle(picked, undefined, { inside: true }));
  expect(server.calls[0]?.body).toMatchObject({ tripId: "h1", dep: at(3), to: answers.query.to });
  expect(change).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledWith("aboard");
  expect(useAid.getState().open).toBeNull();
  await act(() => boardVehicle(picked, { name: "Mainz", place: "50,8.2" }));
  expect(start).toHaveBeenCalledWith({ aboard: false }); // it only leaves in 4 minutes
  expect(useSearch.getState().trips[0]?.legs[0]?.tripId).toBe("rb68");
});
test("closing 'Planning on from here' stops it: the ride isn't switched (old bug R383)", async () => {
  begin();
  let reply = (_: typeof answers.switched) => {};
  serve({ "/api/switch": () => new Promise((done) => { reply = done; }) });
  const change = vi.spyOn(rideEngine, "change");
  render(<AidDialogs />);
  let done: Promise<void>;
  act(() => { done = boardVehicle(picked); });
  await screen.findByText("Plane ab hier weiter …");
  fireEvent.click(screen.getByRole("button", { name: "Schließen" }));
  await act(async () => { reply(answers.switched); await done; });
  expect(change).not.toHaveBeenCalled();
  expect(screen.queryByRole("dialog")).toBeNull();
});
test("planning on fails: says why, and tries again", async () => {
  begin();
  const server = serve({ "/api/switch": "offline" });
  await show(() => void boardVehicle(picked));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Nochmal versuchen" }));
  await waitFor(() => expect(server.calls).toHaveLength(2));
});
test("nobody knows where you're going: asks, and what you typed stays offline", async () => {
  serve({ "/api/ask": "offline" });
  await show(() => void boardVehicle(picked, null));
  const field = await screen.findByRole("textbox");
  fireEvent.change(field, { target: { value: "Mainz" } });
  fireEvent.submit(field.closest("form")!);
  await screen.findByText(/Keine Internetverbindung/);
  expect((field as HTMLInputElement).value).toBe("Mainz");
});
test("noticed by itself: asks once, not in the pocket, not about your own train", async () => {
  begin();
  render(<AidDialogs />);
  await act(async () => useRideInfo.setState({ pocket: true, other: { n: 1, list: [{ ...first!, tripId: "x1" }] } }));
  await act(() => new Promise((r) => setTimeout(r, 50)));
  expect(useAid.getState().open).toBeNull();
  await act(async () => useRideInfo.setState({ pocket: false }));
  await waitFor(() => expect(useAid.getState().open).toBe("other"));
  await screen.findByText("Sitzt du hier drin?");
  act(closeAid);
  await act(async () => useRideInfo.setState({ pocket: true }));
  await act(async () => useRideInfo.setState({ pocket: false }));
  expect(useAid.getState().open).toBeNull();
  await act(async () => useRideInfo.setState({ other: { n: 2, list: [{ ...first!, tripId: "re60" }] } }));
  expect(useAid.getState().open).toBeNull();
  expect(useMe.getState().pos).toBeNull();
});
