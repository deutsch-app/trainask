import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ride, trip } from "../../../../shared/fixtures/build.ts";
import { fakeServer, type Replies } from "../../../../shared/fixtures/fetch.ts";
import { rideStore } from "../../app/stores/ride.ts";
import { setSetting, useSettings } from "../../app/stores/settings.ts";
import { startViews, useView } from "../../app/stores/view.ts";
import { storage } from "../../core/storage.ts";
import { setMyPlace } from "../../ui/myPlaces.ts";
import { closePanel, openKey, openPlace } from "../../ui/panels.ts";
import { useToast } from "../../ui/toast.ts";
import { openAid } from "../aid/index.ts";
import { ask } from "../search/index.ts";
import { HomeScreen } from "./HomeScreen.tsx";
import { useInstall } from "./install.ts";

vi.mock("../search/index.ts", () => ({ ask: vi.fn(), dropQuestion: vi.fn(), SearchBox: () => null }));
vi.mock("../aid/index.ts", () => ({ openAid: vi.fn() }));
vi.mock("../station/index.ts", () => ({ StationBoard: () => <p>station</p> }));

const KEY = `gsk_${"a".repeat(26)}`;
let stop = () => {};
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name });
const box = () => screen.getByRole<HTMLInputElement>("textbox");
const dialog = () => document.querySelector("dialog");
const toastText = () => useToast.getState().message?.text;
const home = () => render(<StrictMode><HomeScreen /></StrictMode>);
const submit = () => act(async () => { fireEvent.submit(document.querySelector("form")!); await new Promise((r) => setTimeout(r, 5)); });
function saveKey(value: string, reply: Replies["/api/key"]) {
  vi.stubGlobal("fetch", fakeServer({ "/api/key": reply }).fetch);
  fireEvent.change(box(), { target: { value } });
  return submit();
}
beforeEach(() => { stop = startViews(); vi.mocked(ask).mockClear(); });
afterEach(() => {
  act(() => { closePanel(); setMyPlace("home", ""); setMyPlace("work", ""); setSetting("aiKey", null); rideStore.end(); useInstall.setState({ way: "none" }); useToast.setState({ message: null }); });
  stop();
});

test("home and work: add, use, change, delete", async () => {
  home();
  fireEvent.click(button(/Zuhause/));
  expect(document.activeElement).toBe(box());
  fireEvent.change(box(), { target: { value: "  Weg 1, Ulm " } });
  await submit();
  expect([dialog(), storage.get("places")]).toEqual([null, { home: "Weg 1, Ulm" }]);
  fireEvent.click(button(/Weg 1/));
  expect(ask).toHaveBeenCalledWith("nach Weg 1, Ulm");
  fireEvent.click(button("Zuhause ändern"));
  expect(box().value).toBe("Weg 1, Ulm");
  fireEvent.change(box(), { target: { value: " " } });
  await submit();
  expect(storage.get("places")).toEqual({});
  expect(button(/Zuhause/).textContent).toContain("Hinzufügen");
});

test("a question that needs the address goes on once it is saved, not with an empty box", async () => {
  home();
  const then = vi.fn();
  act(() => openPlace("work", then));
  expect(dialog()?.textContent).toContain("Speicher zuerst deine Adresse für Arbeit");
  await submit();
  expect([dialog(), then.mock.calls.length]).toEqual([null, 0]);
  act(() => openPlace("work", then));
  fireEvent.change(box(), { target: { value: "Merck" } });
  await submit();
  expect(then).toHaveBeenCalledOnce();
});

test("recent trips: exactly these places again; from your position if there was no start", () => {
  const ulm = { name: "Ulm Hbf", place: "48.4,9.98", kind: "station" as const }, mainz = { name: "Mainz Hbf", place: "50,8.26", kind: "station" as const };
  storage.set("recent", [{ to: ulm, from: mainz }, { to: mainz, from: null }]);
  home();
  fireEvent.click(button(/^Ulm Hbf/));
  expect(ask).toHaveBeenLastCalledWith("von Mainz Hbf nach Ulm Hbf", { picks: { toPick: ulm, fromPick: mainz } });
  fireEvent.click(button(/^Mainz Hbf/));
  expect(ask).toHaveBeenLastCalledWith("nach Mainz Hbf", { picks: { toPick: mainz } });
});

test("broken recent trips count as none", () => {
  localStorage.setItem("recent", "{broken");
  home();
  expect(screen.queryByText("Zuletzt gesucht")).toBeNull();
});

test("on board, the running trip, the language", () => {
  home();
  fireEvent.click(button(/Ich sitze schon drin/));
  expect(openAid).toHaveBeenCalledWith("which");
  expect(screen.queryByText("Deine Fahrt läuft")).toBeNull();
  act(() => rideStore.begin({ trips: [trip([ride("a", "S3", 5, 20)])], sel: 0, query: { from: { name: "a", place: "1" }, to: { name: "b", place: "2" }, time: null, arriveBy: false, prefer: null, dticket: false } }));
  fireEvent.click(button(/Deine Fahrt läuft/));
  expect(useView.getState().view).toBe("live");
  fireEvent.click(button("EN"));
  expect(button("EN").getAttribute("aria-pressed")).toBe("true");
  expect(screen.getByText("About TrainAsk")).toBeTruthy();
});

test("own key: empty, incomplete, refused and offline are said below the box, and nothing is saved", async () => {
  home();
  fireEvent.click(button(/Eigener KI-Schlüssel/));
  const cases: [string, Replies["/api/key"], RegExp][] = [["", undefined, /Füg zuerst/], ["sk-123", undefined, /kein vollständiger/], [KEY, { key: "refused" }, /kennt diesen Schlüssel nicht/], [KEY, "offline", /Keine Internet/]];
  for (const [value, reply, text] of cases) {
    await saveKey(value, reply);
    expect(dialog()?.querySelector("[role=alert]")?.textContent).toMatch(text);
    expect(document.activeElement).toBe(box());
  }
  expect(useSettings.getState().aiKey).toBeNull();
});

test("own key: saved without the spaces it was copied with, shown by its end, removed again", async () => {
  home();
  const then = vi.fn();
  act(() => openKey(then));
  await saveKey(` ${KEY.slice(0, 10)} ${KEY.slice(10)} `, { key: "ok" });
  expect([dialog(), storage.get("aikey"), then.mock.calls.length]).toEqual([null, KEY, 1]);
  expect(toastText()).toMatch(/Schlüssel gespeichert\. Deine Fragen/);
  fireEvent.click(button(/endet auf aaaa/));
  fireEvent.click(button("Schlüssel entfernen"));
  expect([dialog(), storage.get("aikey"), toastText()]).toEqual([null, null, "Schlüssel entfernt."]);
});

test("own key: not checked, or only for this visit", async () => {
  home();
  act(() => openKey());
  await saveKey(KEY, { status: 502, body: { error: "x" } });
  expect(toastText()).toContain("Prüfen ging gerade nicht");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
  act(() => openKey());
  await saveKey(KEY, { key: "ok" });
  expect(toastText()).toContain("gilt nur, bis du die Seite schließt");
  expect(useSettings.getState().aiKey).toBe(KEY);
});

test("own key: closed while it is being checked, it is not wanted any more", async () => {
  home();
  let done = (_: { key: "ok" }) => {};
  act(() => openKey());
  await saveKey(KEY, () => new Promise((ok) => { done = ok; }));
  expect(button("Wird geprüft …").disabled).toBe(true);
  act(closePanel);
  await act(async () => { done({ key: "ok" }); await new Promise((r) => setTimeout(r, 5)); });
  expect([useSettings.getState().aiKey, toastText()]).toEqual([null, undefined]);
});

test("install: the browser's question is asked once, then the button goes; not there without it", async () => {
  home();
  expect(screen.queryByRole("button", { name: "App installieren" })).toBeNull();
  const prompt = vi.fn(async () => {}), e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt, userChoice: Promise.resolve({ outcome: "dismissed" }) });
  act(() => void window.dispatchEvent(e));
  expect(e.defaultPrevented).toBe(true);
  await act(async () => { fireEvent.click(button("App installieren")); await new Promise((r) => setTimeout(r, 5)); });
  expect(prompt).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", { name: "App installieren" })).toBeNull();
});

test("install on the iPhone: the steps, for Safari and for others", () => {
  useInstall.setState({ way: "steps" });
  home();
  fireEvent.click(button("App installieren"));
  expect(dialog()?.textContent).toContain("Tippe in Safari unten");
  fireEvent.click(button("Schließen"));
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone CriOS/120");
  fireEvent.click(button("App installieren"));
  expect(dialog()?.textContent).toContain("oben in der Adressleiste");
});

test("phones show the station inside, computers don't", () => {
  home();
  expect(screen.queryByText("station")).toBeNull();
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  home();
  expect(screen.getByText("station")).toBeTruthy();
});
