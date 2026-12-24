import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as good from "../../../../shared/fixtures/answers.ts";
import type { StationAnswer } from "../../../../shared/contracts.ts";
import { at, NOW } from "../../../../shared/fixtures/build.ts";
import { fakeServer, type Replies } from "../../../../shared/fixtures/fetch.ts";
import { me } from "../../app/stores/me.ts";
import { setClock } from "../../core/clock.ts";
import { setLang } from "../../core/i18n/index.ts";
import { storage } from "../../core/storage.ts";
import { closeVehicle } from "../vehicle/index.ts";
import { useVehicle } from "../vehicle/open.ts";
import { restartStation } from "./engine.ts";
import { StationBoard } from "./index.ts";

const R = "/api/station", wait = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const [re60, ice, s3] = good.station.trains as [StationAnswer["trains"][number], StationAnswer["trains"][number], StationAnswer["trains"][number]];
async function show(replies: Replies = {}) {
  const server = fakeServer(replies);
  vi.stubGlobal("fetch", server.fetch);
  restartStation();
  const page = render(<StrictMode><StationBoard /></StrictMode>);
  await wait();
  return { ...page, server };
}
const lane = (name: RegExp) => screen.getByRole("button", { name });
beforeEach(() => { vi.useFakeTimers({ now: NOW }); setClock({ at: NOW, rate: 1 }); });
afterEach(() => { closeVehicle(); me.reset(); vi.useRealTimers(); });

test("one sentence per lane; the name is a button with 'Hbf'", async () => {
  await show();
  expect(lane(/^Darmstadt Hbf\s*Anderen Bahnhof wählen$/)).toBeTruthy();
  expect(lane(/^Gleis 7, RE60 nach Frankfurt\(Main\)Hbf, 12:16, 2 Minuten später$/)).toBeTruthy();
  expect(lane(/^Gleis 1, ICE 372 nach Berlin Ostbahnhof, 12:05$/)).toBeTruthy();
});
test("words follow the clock, the language and the state of the train", async () => {
  await show();
  await wait(3.5 * 60_000);
  expect(lane(/^Gleis 1, .*fährt ein$/)).toBeTruthy();
  await wait(60_000);
  expect(lane(/^Gleis 1, .*steht jetzt hier$/)).toBeTruthy();
  act(() => setLang("en"));
  expect(lane(/^Platform 1, ICE 372 to Berlin Ostbahnhof, 12:05, standing here now$/)).toBeTruthy();
});
test("a tap opens the train; a cancelled one the next that runs, or nothing", async () => {
  await show({ [R]: { ...good.station, trains: [{ ...ice, cancelled: true }, { ...re60, track: "1" }, { ...s3, dep: at(8), planned: at(8), arr: at(8), starts: false }] } });
  fireEvent.click(lane(/^Gleis 1, ICE 372 .*fällt aus, nächster 12:16$/));
  expect(useVehicle.getState().ride).toMatchObject({ tripId: "re60", from: "Darmstadt Hauptbahnhof", to: "" });
  act(closeVehicle);
  const dead = lane(/^Gleis 2, S3 .*fällt aus$/);
  fireEvent.click(dead);
  expect([useVehicle.getState().ride, dead.getAttribute("aria-disabled")]).toEqual([null, "true"]);
});
test("free platforms: buttons with the next train, the others plain; the focus survives a refresh and is never lost", async () => {
  const soon = { ...re60, dep: at(22), planned: at(22), arr: at(22), track: "3" };
  await show({ [R]: { ...good.station, trains: [ice, soon] } });
  const free = lane(/^Gleis 3, frei, nächster 12:22$/);
  expect(screen.queryByRole("button", { name: /^Gleis 4/ })).toBeNull();
  free.focus();
  await wait(31_000);
  expect(document.activeElement).toBe(free);
  await wait(60_000);                                   // now it is in view: no longer free
  expect(document.activeElement?.textContent).toMatch(/^Darmstadt Hbf/);
});
test("elements stay between refreshes, and nothing rolls in again on coming back", async () => {
  const { container, unmount } = await show(), first = container.querySelector("[data-arr]");
  expect(first!.hasAttribute("data-intro")).toBe(true);
  await wait(31_000);
  expect(container.querySelector("[data-arr]")).toBe(first);
  unmount();
  const again = render(<StationBoard />);
  await wait();
  expect(again.container.querySelector("[data-arr]")).not.toBeNull();
  expect(again.container.querySelector("[data-intro]")).toBeNull();
});
test("no trains, no connection, an old picture", async () => {
  let reply: "offline" | StationAnswer = { ...good.station, trains: [], platforms: [] };
  await show({ [R]: () => reply });
  expect(screen.getByText("Hier halten gerade keine Züge.")).toBeTruthy();
  reply = "offline";
  await wait(31_000);
  expect(screen.getByText("Stand 12:00, keine Verbindung")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Bus & Tram" }));
  await wait();
  expect(screen.getByText(/Keine Internetverbindung/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Bus & Tram" }).getAttribute("aria-pressed")).toBe("true");
});
test("show all, show fewer", async () => {
  await show({ [R]: { ...good.station, trains: [ice, ...Array.from({ length: 9 }, (_, i) => ({ ...re60, tripId: `x${i}`, line: `L${i}`, track: "" }))] } });
  const count = () => screen.getAllByRole("button", { name: /^L\d nach/ }).length;
  expect(count()).toBe(6);
  fireEvent.click(screen.getByRole("button", { name: "Alle 9 zeigen" }));
  expect(count()).toBe(9);
  fireEvent.click(screen.getByRole("button", { name: "Weniger zeigen" }));
  expect(count()).toBe(6);
});

const open = async () => { fireEvent.click(lane(/Anderen Bahnhof wählen/)); await wait(); };
const box = () => screen.getByRole<HTMLInputElement>("combobox");
const type = async (text: string, ms = 300) => { fireEvent.change(box(), { target: { value: text } }); await wait(ms); };
test("choosing: the box has the focus; a tapped stop without trains is shown with its buses", async () => {
  const { server } = await show();
  await open();
  expect(document.activeElement).toBe(box());
  await type("lui");
  fireEvent.click(screen.getByRole("option", { name: /Luisenplatz/ }));
  await wait();
  expect(server.asked(R).at(-1)).toMatchObject({ lat: 49.8728, kind: "road" });
  expect(document.querySelector("dialog")).toBeNull();
  expect([storage.get("station"), storage.get("stationKind"), storage.get("stations")[0]?.name]).toEqual([{ stopId: good.station.id }, "road", "Darmstadt Hauptbahnhof"]);
});
test("choosing by a typed name; an error stays in the dialog and it works again", async () => {
  const { server } = await show({ "/api/suggest": { stops: [] }, [R]: (b) => ("name" in b && b.name === "xyz" ? { status: 400, body: { error: "Nicht gefunden." } } : good.station) });
  await open();
  await type("xyz");
  const go = screen.getByRole<HTMLButtonElement>("button", { name: "Anzeigen" });
  fireEvent.click(go);
  await wait();
  expect(screen.getByRole("alert").textContent).toBe("Nicht gefunden.");
  expect(go.disabled).toBe(false);
  await type("Mainz");
  fireEvent.click(go);
  await wait();
  expect(server.asked(R).at(-1)).toMatchObject({ name: "Mainz" });
  expect(document.querySelector("dialog")).toBeNull();
});
test("closed while it loads: you changed your mind", async () => {
  let done = (_: StationAnswer) => {};
  await show({ "/api/suggest": { stops: [] }, [R]: (b) => ("name" in b ? new Promise<StationAnswer>((yes) => { done = yes; }) : good.station) });
  await open();
  await type("Mainz");
  fireEvent.click(screen.getByRole("button", { name: "Anzeigen" }));
  fireEvent.click(screen.getByRole("button", { name: "Schließen" }));
  done({ ...good.station, id: "z", stop: "Mainz Hauptbahnhof" });
  await wait();
  expect([storage.get("station"), screen.queryByText("Mainz Hbf")]).toEqual([null, null]);
});
test("chips: the last ones looked at, then those of your trips, each once, not the one on screen; 'near me' only with a position", async () => {
  storage.set("stations", [{ name: "Darmstadt Hauptbahnhof", ask: { stopId: "a" } }, { name: "Mainz Hauptbahnhof", ask: { stopId: "b" } }]);
  storage.set("recent", [{ to: { name: "Mainz Hbf", kind: "station", place: "50,8" }, from: { name: "Worms Hauptbahnhof", kind: "station", place: "49.6,8.3" } }, { to: { name: "Zeil 1", kind: "address", place: "50,8" }, from: null }]);
  const { server } = await show();
  await open();
  const dialog = within(document.querySelector("dialog")!);
  expect(dialog.getAllByRole("button").map((b) => b.textContent).filter((x) => /Hbf|Zeil|Nähe/.test(x ?? ""))).toEqual(["Mainz Hbf", "Worms Hbf"]);
  act(() => me.fix({ lat: 49.87, lon: 8.63, t: NOW, speed: null, accuracy: 5 }));
  expect(dialog.getByRole("button", { name: "Bahnhof in meiner Nähe" })).toBeTruthy();
  await type("w");
  expect(dialog.queryByRole("button", { name: "Worms Hbf" })).toBeNull();
  await type("");
  fireEvent.click(dialog.getByRole("button", { name: "Worms Hbf" }));
  await wait();
  expect(server.asked(R).at(-1)).toMatchObject({ lat: 49.6, lon: 8.3 });
});
