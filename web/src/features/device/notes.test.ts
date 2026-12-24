import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { rereadSettings } from "../../app/stores/settings.ts";
import { device } from "./index.ts";

const shown: { text: string; tag?: string }[] = [], close = vi.fn(), requestPermission = vi.fn();
const reg = { showNotification: vi.fn(async (text: string, o: NotificationOptions) => { shown.push({ text, tag: o.tag! }); }), getNotifications: async () => shown.map(() => ({ close })) };
const Note = { permission: "default", requestPermission };
let hidden = true;

beforeEach(() => {
  shown.length = 0; close.mockClear(); hidden = true; Note.permission = "default";
  requestPermission.mockReset().mockImplementation(async () => (Note.permission = "granted"));
  vi.stubGlobal("Notification", Note);
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => reg } });
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
});
afterEach(async () => { await device.clearNotes(true); localStorage.clear(); rereadSettings(); Reflect.deleteProperty(navigator, "serviceWorker"); });

test("off until you switch it on: nothing is sent and nobody is asked", async () => {
  await device.notify("track", "a", "Platform 3");
  await device.notify("off", "a", "Get off");
  expect([shown.length, requestPermission.mock.calls.length, device.notesOn()]).toEqual([0, 0, false]);
});

test("switched on: only platform changed and get off, each once, and never while the app is open", async () => {
  expect(await device.switchNotes()).toBe("on");
  await device.notify("ready" as "off", "a", "Get ready");
  expect(await device.notify("track", "a", "Platform 3")).toBe(true);
  expect(await device.notify("track", "a", "Platform 3")).toBe(false);
  hidden = false;
  await device.notify("off", "a", "Get off");
  hidden = true;
  await device.notify("off", "a", "Get off");
  expect(shown).toEqual([{ text: "Platform 3", tag: "trainask-track" }, { text: "Get off", tag: "trainask-off" }]);
  expect(await device.switchNotes()).toBe("off");
  await device.notify("off", "b", "Get off");
  expect(shown).toHaveLength(2);
});

test("opening the app takes them away; after the trip the same news may come again", async () => {
  await device.switchNotes();
  await device.notify("off", "a", "Get off");
  hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.waitFor(() => expect(close).toHaveBeenCalled());
  hidden = true;
  expect(await device.notify("off", "a", "Get off")).toBe(false);
  await device.clearNotes(true);
  expect(await device.notify("off", "a", "Get off")).toBe(true);
});

test("news from before a reload goes when the page opens", async () => {
  shown.push({ text: "old" });
  hidden = false;
  vi.resetModules();
  await import("./index.ts");
  await vi.waitFor(() => expect(close).toHaveBeenCalled());
});

test("refused, taken away later or not possible: blocked, whatever is stored", async () => {
  requestPermission.mockImplementation(async () => (Note.permission = "denied"));
  expect(await device.switchNotes()).toBe("blocked");
  Note.permission = "granted";
  expect(await device.switchNotes()).toBe("on");
  Note.permission = "denied";
  expect([device.notesOn(), await device.switchNotes()]).toEqual([false, "blocked"]);
  Reflect.deleteProperty(navigator, "serviceWorker");
  expect(await device.switchNotes()).toBe("blocked");
});

test("the phone couldn't show it: false, and it may be tried again", async () => {
  await device.switchNotes();
  reg.showNotification.mockRejectedValueOnce(new Error("no"));
  expect(await device.notify("track", "a", "Platform 3")).toBe(false);
  expect(await device.notify("track", "a", "Platform 3")).toBe(true);
});
