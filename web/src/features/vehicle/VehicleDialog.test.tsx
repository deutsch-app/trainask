import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import * as good from "../../../../shared/fixtures/answers.ts";
import { at, NOW } from "../../../../shared/fixtures/build.ts";
import { fakeServer, type Replies } from "../../../../shared/fixtures/fetch.ts";
import { setClock } from "../../core/clock.ts";
import { setLang } from "../../core/i18n/index.ts";
import { closeVehicle, openVehicle, VehicleDialog, type VehicleOf } from "./index.ts";
import { headingOf } from "./open.ts";

vi.mock("../map/index.ts", () => ({ smallMap: async () => null, travelIcon: () => ({}) })); // no map library: strip and words have to do
const ride: VehicleOf = { tripId: "re60", line: "RE60", mode: "REGIONAL_RAIL", headsign: "Frankfurt(Main)Hbf", from: "Langen (Hess)", to: "" };
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(50); });
async function open(replies: Replies = {}, which = ride) {
  const server = fakeServer(replies);
  vi.stubGlobal("fetch", server.fetch);
  render(<VehicleDialog />);
  act(() => openVehicle(which));
  await settle();
  await vi.dynamicImportSettled();
  await settle();
  return server;
}
const text = () => document.querySelector("dialog")?.textContent ?? "";

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(400);
  setClock({ at: NOW, rate: 1 });
  return () => { act(closeVehicle); vi.useRealTimers(); };
});

test("where it is in words, with its delay; works without a map", async () => {
  await open();
  expect(screen.getByRole("heading").textContent).toBe("RE60 → Frankfurt(Main)Hbf");
  expect(text()).toContain("Zwischen Darmstadt Hauptbahnhof und Langen (Hess) (an 12:05) · +2 min");
  expect(text()).toContain("kein GPS");
  expect(screen.getByText("+2 min").className).toBe("");
  expect(document.querySelector("[data-yours]")?.textContent).toBe("Langen (Hess)");
});
test.each([
  [-10, "Fährt noch nicht – Abfahrt ab Darmstadt Hauptbahnhof um 11:57"], [5.9, "Steht gerade in Langen (Hess) (Abfahrt 12:06)"], [20, "Angekommen in Frankfurt (Main) Hauptbahnhof um 12:16"],
])("at minute %s: %s", async (min, words) => {
  setClock({ at: Date.parse(at(min)), rate: 0 });
  await open();
  expect(text()).toContain(words);
});
test("late from 3 minutes is red; on time only with live times; unknown says nothing", async () => {
  await open({ "/api/vehicle": { ...good.vehicle, delay: 3 } });
  expect(screen.getByText("+3 min").className).toBe("late");
  act(closeVehicle);
  await open({ "/api/vehicle": { ...good.vehicle, delay: 0 } });
  expect(text()).toContain("pünktlich");
  act(closeVehicle);
  await open({ "/api/vehicle": { ...good.vehicle, delay: 0, realTime: false } });
  expect(text()).not.toMatch(/pünktlich|kein GPS/);
  expect(text()).toContain("Keine Live-Daten");
});
test("fresh times every 15 s, counting up between; later failures keep the last ones", async () => {
  const server = await open({ "/api/vehicle": (_, nth) => (nth > 1 ? "offline" : good.vehicle) });
  await act(async () => { await vi.advanceTimersByTimeAsync(9000); });
  expect(text()).toContain("vor 9 s geprüft");
  expect(server.asked("/api/vehicle")).toHaveLength(1);
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
  expect(server.asked("/api/vehicle")).toHaveLength(2);
  expect(text()).toContain("vor 19 s geprüft");
});
test("the first look fails: only the message, and it tries again", async () => {
  await open({ "/api/vehicle": (_, nth) => (nth === 1 ? "offline" : good.vehicle) });
  expect(screen.getByRole("alert").textContent).toMatch(/Verbindung|Internet/);
  expect(document.querySelector("[data-look]")).toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(16_000); });
  expect(text()).toContain("Zwischen");
});
test("closed: a late answer changes nothing, nobody asks any more, the focus goes back", async () => {
  render(<button>Gleis 7</button>);
  screen.getByText("Gleis 7").focus();
  let answer = (_: typeof good.vehicle) => {};
  const server = await open({ "/api/vehicle": () => new Promise<typeof good.vehicle>((done) => { answer = done; }) });
  fireEvent.click(screen.getByRole("button", { name: "Schließen" }));
  expect(document.querySelector("dialog")).toBeNull();
  expect(document.activeElement?.textContent).toBe("Gleis 7");
  await act(async () => { answer(good.vehicle); await vi.advanceTimersByTimeAsync(60_000); });
  expect(document.querySelector("dialog")).toBeNull();
  expect(server.asked("/api/vehicle")).toHaveLength(1);
});
test("switching the language in the middle", async () => {
  await open();
  act(() => setLang("en"));
  expect(text()).toContain("Between Darmstadt Hauptbahnhof and Langen (Hess)");
});
test("heading: never only 'Hauptbahnhof'", () => {
  expect(headingOf({ line: "S1", headsign: "Hauptbahnhof", last: "Stuttgart Hauptbahnhof" })).toBe("S1 → Stuttgart Hbf");
  expect(headingOf({ line: "S1", headsign: "Hbf", last: "", to: "Mainz Hauptbahnhof" })).toBe("S1 → Mainz Hbf");
  expect(headingOf({ line: "S1", headsign: "" })).toBe("S1");
});
