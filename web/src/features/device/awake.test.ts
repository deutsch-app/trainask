import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { device } from "./index.ts";

class Lock { released = false; release() { this.released = true; return Promise.resolve(); } }
let locks: Lock[] = [], hidden = false;
const request = vi.fn(async () => { const l = new Lock(); locks.push(l); return l; });
const held = () => locks.filter((l) => !l.released).length;
/** The phone lets go of the lock when the page is hidden. */
const turn = async (away: boolean) => { hidden = away; if (away) locks.forEach((l) => { l.released = true; }); document.dispatchEvent(new Event("visibilitychange")); await Promise.resolve(); await Promise.resolve(); };

beforeEach(() => {
  locks = []; hidden = false; request.mockClear();
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request } });
});
afterEach(async () => { await device.stayAwake(false); Reflect.deleteProperty(navigator, "wakeLock"); });

test("on during the trip, asked for only once, off afterwards", async () => {
  await device.stayAwake(true);
  await device.stayAwake(true);
  expect([held(), request.mock.calls.length]).toEqual([1, 1]);
  await device.stayAwake(false);
  expect(held()).toBe(0);
});

test("comes back after the screen was off, but not once the trip is over", async () => {
  await device.stayAwake(true);
  await turn(true);
  expect(held()).toBe(0);
  await turn(false);
  expect(held()).toBe(1);
  await device.stayAwake(false);
  await turn(true); await turn(false);
  expect(held()).toBe(0);
});

test("the trip ended while the phone was still thinking: let go at once", async () => {
  let answer = (_: Lock) => {};
  request.mockImplementationOnce(() => new Promise<Lock>((done) => { answer = done; }));
  const on = device.stayAwake(true);
  await device.stayAwake(false);
  const late = new Lock();
  answer(late);
  await on;
  expect(late.released).toBe(true);
});

test("battery saver says no, or the browser can't: nothing breaks, and it tries again later", async () => {
  request.mockRejectedValueOnce(new Error("low battery"));
  await device.stayAwake(true);
  expect(held()).toBe(0);
  await turn(true); await turn(false);
  expect(held()).toBe(1);
  Reflect.deleteProperty(navigator, "wakeLock");
  await device.stayAwake(false);
  await expect(device.stayAwake(true)).resolves.toBeUndefined();
});
