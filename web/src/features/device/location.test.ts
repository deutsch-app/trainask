import { afterEach, beforeEach, expect, test, vi } from "vitest";

type Ok = PositionCallback;
type No = (e: { code: number }) => void;
const geo = {
  watching: new Map<number, { ok: Ok; no: No }>(), asked: [] as { ok: Ok; no: No }[], n: 0,
  watchPosition(ok: Ok, no: No) { geo.watching.set(++geo.n, { ok, no }); return geo.n; },
  clearWatch(id: number) { geo.watching.delete(id); },
  getCurrentPosition(ok: Ok, no: No) { geo.asked.push({ ok, no }); },
};
const at = (lat: number, accuracy = 10, timestamp = Date.now()) => ({ timestamp, coords: { latitude: lat, longitude: 8, accuracy, speed: null } }) as unknown as GeolocationPosition;
const watcher = () => [...geo.watching.values()].at(-1)!;
const state = () => useMe.getState().location;
let stop = () => {}, device: typeof import("./index.ts").device, useMe: typeof import("../../app/stores/me.ts").useMe, me: typeof import("../../app/stores/me.ts").me;

beforeEach(async () => {
  geo.watching.clear(); geo.asked = [];
  vi.stubGlobal("navigator", { geolocation: geo });
  vi.resetModules();
  ({ device } = await import("./index.ts"));
  ({ me, useMe } = await import("../../app/stores/me.ts"));
});
afterEach(() => { stop(); stop = () => {}; });

test("page start: searching, then on; the stop function ends it", () => {
  stop = device.watchLocation();
  expect(state()).toBe("searching");
  watcher().ok(at(50));
  expect(useMe.getState()).toMatchObject({ location: "on", pos: { lat: 50, lon: 8 }, accuracy: 10 });
  stop();
  expect(geo.watching.size).toBe(0);
});

test("several may watch: it ends with the last one", () => {
  const one = device.watchLocation(), two = device.watchLocation();
  expect(geo.watching.size).toBe(1);
  one(); one();
  expect(geo.watching.size).toBe(1);
  two();
  expect(geo.watching.size).toBe(0);
});

test("refused at the start is only 'turn it on'; refused after a tap is 'blocked'; allowed later it goes on", async () => {
  stop = device.watchLocation();
  watcher().no({ code: 1 });
  expect([state(), geo.watching.size]).toEqual(["failed", 0]);
  const tap = device.locate();
  expect(state()).toBe("searching");
  geo.asked[0]!.no({ code: 1 });
  expect([await tap, state()]).toEqual(["blocked", "denied"]);
  const again = device.locate();
  geo.asked[1]!.ok(at(51));
  expect([await again, state(), geo.watching.size]).toEqual(["ok", "on", 1]);
});

test("a tap through watchLocation says 'searching' at once, also after a refusal", () => {
  stop = device.watchLocation();
  watcher().no({ code: 1 });
  me.setLocation("denied");
  const second = device.watchLocation({ ask: true });
  expect(state()).toBe("searching");
  geo.asked[0]!.no({ code: 3 });
  expect(state()).toBe("failed");
  second();
});

test("after a tap you are followed even if nobody else watches, also when the trip ends", async () => {
  const tap = device.locate();
  geo.asked[0]!.ok(at(51));
  await tap;
  watcher().ok(at(52));
  expect(useMe.getState().pos?.lat).toBe(52);
  device.watchLocation()();                      // a trip began and ended
  watcher().ok(at(53));
  expect(useMe.getState().pos?.lat).toBe(53);
});

test("a timeout keeps watching, and never takes away a known position", () => {
  stop = device.watchLocation();
  watcher().no({ code: 3 });
  expect([state(), geo.watching.size]).toEqual(["failed", 1]);
  watcher().ok(at(50));
  watcher().no({ code: 3 });
  expect(state()).toBe("on");
});

test("a browser without location says so", async () => {
  vi.stubGlobal("navigator", {});
  stop = device.watchLocation();
  expect([state(), await device.locate(), await device.locationAllowed()]).toEqual(["off", "blocked", false]);
});

test("allowed before? Then the first position comes by itself", async () => {
  const query = vi.fn(async () => ({ state: "granted" }));
  vi.stubGlobal("navigator", { geolocation: geo, permissions: { query } });
  expect(await device.locationAllowed()).toBe(true);
  query.mockResolvedValueOnce({ state: "prompt" });
  expect(await device.locationAllowed()).toBe(false);
});

const fix = (t: number, accuracy = 10, lat = 50) => ({ lat, lon: 8, t, speed: null, accuracy });
test("a phone mast in between doesn't replace a good point of the last 90 s", () => {
  device.fake.fix(fix(0));
  device.fake.fix(fix(60_000, 900, 51));
  expect(useMe.getState()).toMatchObject({ fixAt: 0, pos: { lat: 50 } });
  device.fake.fix(fix(95_000, 900, 51));
  expect(useMe.getState()).toMatchObject({ fixAt: 95_000, pos: { lat: 51 } });
});

test("the trail: a point every 10 s, 30 of them, and the newest always counts", () => {
  for (let s = 0; s <= 400; s += 4) device.fake.fix({ ...fix(s * 1000), speed: s });
  const { trail } = useMe.getState(), gaps = trail.slice(1, -1).map((f, i) => f.t - trail[i]!.t);
  expect(trail).toHaveLength(30);
  expect(Math.min(...gaps)).toBeGreaterThanOrEqual(10_000);
  expect(trail.at(-1)).toMatchObject({ t: 400_000, speed: 400 });
});

test("GPS time and the phone's clock differ: the smallest delay seen is the difference", async () => {
  vi.resetModules();
  const { takenAt } = await import("./location.ts");
  expect(takenAt(0, 5000)).toBe(5000);
  expect(takenAt(1000, 61_000)).toBe(61_000);    // a minute apart: that's the clock, not the age
  expect(takenAt(2000, 65_000)).toBe(62_000);    // three seconds old
});

test("the practice mode replaces the real GPS and leaves nothing behind", () => {
  stop = device.watchLocation();
  watcher().ok(at(50));
  device.fake.gps(true);
  expect(useMe.getState().pos).toBeNull();
  watcher().ok(at(50));
  expect(useMe.getState().pos).toBeNull();
  device.fake.fix(fix(0, 10, 48));
  device.fake.gps(false);
  expect([useMe.getState().pos, state()]).toEqual([null, "searching"]);
  watcher().ok(at(50));
  expect(useMe.getState().pos?.lat).toBe(50);
});
