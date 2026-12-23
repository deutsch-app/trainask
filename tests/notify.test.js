import { test } from "node:test";
import assert from "node:assert/strict";

const store = new Map(), shown = [];
let asked = 0;
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { serviceWorker: { getRegistration: async () => ({ showNotification: async (text) => shown.push(text), getNotifications: async () => [] }) } } });
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = globalThis;
globalThis.location = { pathname: "/", search: "" };
globalThis.document = { hidden: true, getElementById: () => null, documentElement: {} };
globalThis.Notification = { permission: "default", requestPermission: async () => { asked++; return (Notification.permission = "granted"); } };
const { note, switchNotes, notesOn } = await import("../public/js/notify.js");

test("off until you switch it on: nothing is sent and nobody is asked", async () => {
  await note("track", "a", "Platform 3");
  await note("off", "a", "Get off");
  assert.deepEqual([shown.length, asked, notesOn()], [0, 0, false]);
});

test("switched on: only platform changed and get off, each once, and never while the app is open", async () => {
  assert.equal(await switchNotes(), "on");
  await note("ready", "a", "Get ready");
  await note("track", "a", "Platform 3");
  await note("track", "a", "Platform 3");
  document.hidden = false;
  await note("off", "a", "Get off");
  document.hidden = true;
  await note("off", "a", "Get off");
  assert.deepEqual(shown, ["Platform 3", "Get off"]);
  assert.equal(await switchNotes(), "off");
  await note("off", "b", "Get off");
  assert.equal(shown.length, 2);
});
