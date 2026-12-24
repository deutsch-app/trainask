import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { storage } from "../core/storage.ts";
import { keepOffline } from "./pwa.ts";

const sent: unknown[] = [];
const reg = Object.assign(new EventTarget(), { waiting: { postMessage: (m: unknown) => sent.push(m) }, installing: null, update: async () => {} });
let hidden = false;
beforeEach(() => {
  sent.length = 0; hidden = false;
  vi.useFakeTimers();
  vi.stubEnv("PROD", true);
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: Object.assign(new EventTarget(), { controller: {}, register: async () => reg }) });
  document.body.innerHTML = '<script type="module" src="/assets/index-a.js"></script><textarea></textarea>';
  localStorage.clear();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
/** A new version is waiting. Which messages does it get at the start, and after a minute elsewhere? */
async function visit(): Promise<number> {
  keepOffline();
  dispatchEvent(new Event("load"));
  await vi.advanceTimersByTimeAsync(1000);
  hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(61_000);
  return sent.filter((m) => (m as { now?: true }).now).length;
}

test("a new version takes over at a calm moment", async () => {
  expect(await visit()).toBeGreaterThan(0);
  expect(sent[0]).toEqual({ script: "/assets/index-a.js" }); // is it the version of this page already?
});
test("never while something is typed, also in a field React controls", async () => {
  const box = document.querySelector("textarea")!;
  box.value = "nach Mai"; box.defaultValue = "nach Mai";
  expect(await visit()).toBe(0);
});
test("never during a trip", async () => {
  localStorage.setItem("liveTrip", JSON.stringify({ trip: { legs: [{ mode: "WALK" }] }, query: {} }));
  expect(storage.get("liveTrip")).toBeTruthy();
  expect(await visit()).toBe(0);
});
test("another tab brought in a new version: this one loads it once nobody looks", async () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { ...location, href: location.href, reload });
  let copy: object | undefined = {};
  vi.stubGlobal("caches", { match: async () => copy });
  keepOffline(); dispatchEvent(new Event("load"));
  await vi.advanceTimersByTimeAsync(10);
  const changed = async () => { navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { changed: true } })); await vi.advanceTimersByTimeAsync(10); };
  await changed(); // the same version: nothing happens
  copy = undefined; await changed(); // an old one, but you're looking at it
  expect(reload).not.toHaveBeenCalled();
  hidden = true; document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(61_000);
  expect(reload).toHaveBeenCalled();
});
