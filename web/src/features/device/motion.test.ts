import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { device } from "./index.ts";

/** One reading of the phone, `ms` after the one before. */
function shake(m: number, ms = 20) {
  vi.advanceTimersByTime(ms);
  dispatchEvent(Object.assign(new Event("devicemotion"), { accelerationIncludingGravity: { x: 0, y: 0, z: 9.81 + m } }));
}
const walkFor = (ms: number) => { for (let t = 0; t < ms; t += 20) shake(2 * Math.sin((2 * Math.PI * 1.9 * (Date.now() % 100_000)) / 1000)); };
const standFor = (ms: number) => { for (let t = 0; t < ms; t += 20) shake(0); };

beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal("DeviceMotionEvent", class {}); });
afterEach(() => { device.fake.movement(undefined); device.stopMotion(); vi.useRealTimers(); });

test("listens after start, reports each change once, falls silent after 5 s", async () => {
  const seen: unknown[] = [], stop = device.onMovement((m) => seen.push(m));
  walkFor(3000);
  expect(device.movement()).toBeNull();          // not started
  expect(await device.startMotion()).toBe(true);
  walkFor(4000);
  expect(device.movement()).toBe("walk");
  standFor(5000);
  expect(device.movement()).toBe("still");
  expect(seen[0]).toBe("walk");
  expect(seen.at(-1)).toBe("still");
  vi.advanceTimersByTime(5001);
  expect(device.movement()).toBeNull();
  stop();
});

test("a single odd look changes nothing: it has to show up twice", async () => {
  await device.startMotion();
  walkFor(2000);
  const seen: unknown[] = [], stop = device.onMovement((m) => seen.push(m));
  expect(device.movement()).toBeNull();          // looked once at a full window
  walkFor(800);
  expect(seen).toEqual(["walk"]);
  stop();
});

test("iPhone: asks in the tap; refused, or without a sensor, it says no", async () => {
  const requestPermission = vi.fn(async () => "denied");
  vi.stubGlobal("DeviceMotionEvent", Object.assign(class {}, { requestPermission }));
  const started = device.startMotion();
  expect(requestPermission).toHaveBeenCalledOnce(); // before the first await: still inside the tap
  expect(await started).toBe(false);
  requestPermission.mockRejectedValueOnce(new Error("not in a tap"));
  expect(await device.startMotion()).toBe(false);
  vi.stubGlobal("DeviceMotionEvent", undefined);
  expect(await device.startMotion()).toBe(false);
});

test("the trip ended while the phone was asking: nobody listens", async () => {
  let answer = (_: string) => {};
  vi.stubGlobal("DeviceMotionEvent", Object.assign(class {}, { requestPermission: () => new Promise((done) => { answer = done; }) }));
  const started = device.startMotion();
  device.stopMotion();
  answer("granted");
  expect(await started).toBe(false);
  walkFor(3000);
  expect(device.movement()).toBeNull();
});

test("the practice mode's movement reaches listeners and silences the sensor", async () => {
  await device.startMotion();
  const seen: unknown[] = [], off = device.onMovement((x) => seen.push(x));
  device.fake.movement("run"); device.fake.movement("run"); device.fake.movement("still");
  walkFor(6000);
  expect(device.movement()).toBe("still");
  off();
  device.fake.movement(undefined);
  expect(seen).toEqual(["run", "still"]);
});
