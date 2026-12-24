// Whole rides through the engine: what rings, what stops, what the screen is told. The old tests of the live screen come first.
import { afterEach, assert, beforeEach, expect, test, vi } from "vitest";
import { useMe } from "../../app/stores/me.ts";
import { useRide } from "../../app/stores/ride.ts";
import { setSetting, useSettings, rereadSettings } from "../../app/stores/settings.ts";
import { useView } from "../../app/stores/view.ts";
import { useToast } from "../../ui/toast.ts";
import { useSaid } from "../../ui/say.ts";
import { device } from "../device/index.ts";
import { alarm } from "./alarm.ts";
import { rideEngine } from "./engine.ts";
import { board, boardOf, drive, km, newPhone, onScreen, onward, phone, query, rang, reload, settle, train, travel, tripOf } from "../../test/rehearse.ts";
import { iso } from "./track/testing.ts";
import { useRideInfo } from "./info.ts";

const realTimeout = globalThis.setTimeout;
beforeEach(() => { localStorage.clear(); rereadSettings(); newPhone(); });
afterEach(async () => { if (useRide.getState().run) rideEngine.end(); await settle(); vi.useRealTimers(); });

const near = (list: number[], want: number[], off = 0.8) => { assert.strictEqual(list.length, want.length, list.join()); list.forEach((x, i) => assert.ok(Math.abs(x - want[i]!) <= off, `${list.join()} instead of ${want.join()}`)); };
const start = (...trips: ReturnType<typeof tripOf>[]) => { onScreen(...(trips.length ? trips : [tripOf(train())])); rideEngine.start(); };
const where = () => useRide.getState().where!;
/** Out of the train and away on foot, 80 m a minute. */
const andWalk = (m: number) => (m < 20.5 ? drive()(m) : 20 + (m - 20.5) * 0.08);

// ---- the old tests ----
test("location off, nobody answers: get ready and get off ring once each, and say what they assume", async () => {
  setSetting("voice", true);
  start();
  await travel(19.5, () => null);
  near(rang(), [13, 18]);
  assert.strictEqual(where().ask, "aboard");
  assert.match(phone.said[0]!, /^If you're on the RB75: Get ready/);
  assert.deepEqual(boardOf("alight").question, { is: "ask" });
});
test("the only stop is skipped, nobody answers: still once each", async () => {
  start();
  await travel(19.8, (m) => Math.max(0, Math.min(20, m)));
  near(rang(), [15, 18.6]);
  assert.strictEqual(where().doubt?.why, "skipped");
});
test("6 min late, then a tunnel until the end: rings for the real arrival", async () => {
  start();
  await travel(25.5, (m) => (m < 17 ? drive(6)(m) : null));
  near(rang(), [19, 24], 1.2);
});
test("no sound yet (after a reload, during a call): rings as soon as it can", async () => {
  phone.audible = false;
  start();
  await travel(17, drive(), (m) => { if (m >= 16) phone.audible = true; });
  near(rang(), [16], 0.1);
});
test("'Wake me' repeats, and stops when you got off", async () => {
  setSetting("wake", true);
  start(tripOf(train(), onward(50)));
  await travel(32, (m) => (m < 21 ? drive()(m)! : 20 + Math.min(0.5, (m - 21) * 0.08)));
  assert.ok(rang().filter((m) => m < 20).length > 40);
  assert.strictEqual(where().li, 1);
  assert.ok(rang().at(-1)! < 26, `last at ${rang().at(-1)}`);
});
test("5 min late on the way, on time in the end: the arrival screen doesn't claim a delay", async () => {
  const at11 = drive(5)(11), way = (m: number) => (m < 11 ? drive(5)(m) : m < 20.5 ? Math.min(20, at11 + ((m - 11) * (20 - at11)) / 9) : 20 + (m - 20.5) * 0.08);
  let seen = 0;
  start();
  await travel(24, way, () => { if (where().lag) seen++; });
  assert.strictEqual(where().state, "done");
  assert.ok(seen > 0, "a delay was measured on the way");
  assert.strictEqual(boardOf("arrived").later, 0);
});
test("after arriving: no lock, no more questions to the server, and the trip ends by itself after 10 minutes", async () => {
  const server = newPhone();
  start();
  await travel(24, andWalk);
  assert.deepEqual([where().state, phone.locks], ["done", 0]);
  const asked = server.calls.length;
  await travel(29, () => null);
  assert.strictEqual(server.calls.length, asked);
  assert.ok(useRide.getState().run);
  await travel(36, () => null);
  assert.deepEqual([useRide.getState().run, useView.getState().view, useToast.getState().message], [null, "home", null]);
});
test("underground, last fix a minute old: no race, just the platform", async () => {
  start(tripOf(train({ dep: iso(2), arr: iso(22), track: "3" })));
  await travel(0, (m) => -0.35 + (m + 1) * 0.08);
  assert.strictEqual(board().board, "run");
  device.fake.movement("walk");
  await travel(1.5, () => null);
  const b = boardOf("heading");
  assert.deepEqual([b.way, b.ride.track], [{ is: "noGps" }, "3"]);
});
test("'Wake me': switches the sound on with it, and off again stops the ringing but keeps the sound", () => {
  setSetting("sound", false); setSetting("wake", false);
  assert.deepEqual([alarm.toggle("wake"), useSettings.getState().sound], [true, true]);
  assert.deepEqual([alarm.toggle("wake"), useSettings.getState().sound], [false, true]);
  alarm.toggle("wake"); alarm.toggle("sound");
  assert.strictEqual(useSettings.getState().wake, false);
});

// ---- whole rides ----
test("a normal ride with a change: every board in its turn, each alarm once", async () => {
  const seen: string[] = [];
  start(tripOf(train(), onward(26, { track: "4" })));
  assert.strictEqual(useView.getState().view, "live");
  const way = (m: number) => (m < 20.5 ? drive()(m) : m < 21.5 ? 20 + (m - 20.5) * 0.04 : m < 26 ? 20.04 : m < 46 ? 20 + (m - 26) : 40 + Math.max(0, m - 46.5) * 0.08);
  await travel(50, way, () => { const b = board().board; if (seen.at(-1) !== b) seen.push(b); });
  assert.deepEqual(seen.filter((b) => ["waiting", "onboard", "ready", "alight", "arrived"].includes(b)), ["waiting", "onboard", "ready", "alight", "waiting", "onboard", "ready", "alight", "arrived"], seen.join());
  near(rang(), [15, 18.6, 41, 44.7], 1);
});
test("missed: you're still walking when it leaves. No false 'aboard'; the way on is loaded and can be taken", async () => {
  const later = tripOf(train({ tripId: "T9", line: "RB77", dep: iso(30), arr: iso(50) }));
  const server = newPhone({ "/api/refresh": { trips: [later], cancelledDepartures: [], checked: iso(0) } });
  start();
  await travel(6, (m) => -1.2 + (m + 1) * 0.07);
  assert.deepEqual(rang(), []);
  assert.include(["missed", "calm"], board().board);
  const b = board() as { cost: unknown; other: { is: string } };
  assert.deepEqual(b.cost, { is: "later", n: 30, much: true });
  assert.strictEqual(b.other.is, "way");
  assert.ok(server.asked("/api/refresh").length <= 3);
  const promise = useRide.getState().promise;
  rideEngine.send("take");
  assert.strictEqual(useRide.getState().run!.trips[0]!.legs[0]!.tripId, "T9");
  assert.strictEqual(useRide.getState().promise, promise);
});
test("the wrong vehicle: it goes east, the app looks which one it is and asks", async () => {
  const candidate = { tripId: "S9", line: "S9", mode: "SUBURBAN" as const, headsign: "East", score: 1, meters: 5, stopId: "x", stop: "A", planned: iso(0), next: { name: "E", time: iso(5) }, delay: 0 };
  newPhone({ "/api/detect": { sure: true, candidates: [candidate] } });
  start();
  await travel(12, (m) => km(0, Math.max(0, m)));
  assert.deepEqual(rang(), []);
  assert.strictEqual(useRideInfo.getState().other?.list[0]?.tripId, "S9");
  assert.notStrictEqual(board().board, "onboard");
});
test("GPS gone in the middle: it goes on by the timetable, with a guess on the map", async () => {
  start();
  await travel(19.5, (m) => (m < 5 ? drive()(m) : null));
  near(rang(), [13, 18], 1);
  assert.ok(useRideInfo.getState().view!.guess);
});
test("the phone slept through the stop and wakes far behind it: never 'get off now'", async () => {
  start();
  await travel(8, drive());
  vi.setSystemTime(Date.now() + 16 * 60_000);
  await travel(24.5, (m) => m - 0.5);
  assert.strictEqual(board().board, "past");
  assert.deepEqual(rang().filter((m) => m > 8), []);
});
test("a reload in the middle: the ride goes on, nothing rings twice", async () => {
  start(tripOf(train()), tripOf(train({ tripId: "T5", dep: iso(30), arr: iso(50) })));
  await travel(16, drive());
  near(rang(), [15]);
  const promise = useRide.getState().promise;
  assert.ok(reload());
  assert.deepEqual([useRide.getState().promise, useRide.getState().run!.trips.length, useView.getState().view], [promise, 2, "live"]);
  await travel(19.9, drive());
  near(rang(), [15, 18.6]);
});
test("offline all the way: it rings, and says that nothing was checked (R385)", async () => {
  newPhone({ "/api/status": "offline", "/api/refresh": "offline" });
  start();
  await travel(1, drive());
  assert.strictEqual(useRideInfo.getState().view!.sense!.checked, "No connection, times not checked yet");
  await travel(19.9, drive());
  near(rang(), [15, 18.6]);
});

// ---- platform, answers, end ----
test("the platform changes while you wait: one alarm, the board says it until you're there", async () => {
  start();
  await travel(-0.8, () => 0);
  const { run } = useRide.getState(), t = run!.trips[0]!;
  useRide.setState({ run: { ...run!, trips: [{ ...t, legs: [{ ...t.legs[0]!, track: "7" } as never] }] } });
  await travel(-0.5, () => 0);
  assert.strictEqual(rang().length, 1);
  const b = boardOf("moved");
  assert.deepEqual([b.from, b.to], ["1", "7"]);
  assert.match(useSaid.getState().text, /platform 7, not 1/);
  rideEngine.send("there");
  assert.strictEqual(board().board, "waiting");
});
test("'I'm awake' stops the ringing at once", async () => {
  setSetting("wake", true);
  start();
  await travel(15.5, drive());
  assert.ok(board().ringing);
  rideEngine.send("awake");
  const n = rang().length;
  assert.strictEqual(board().ringing, false);
  await travel(17, drive());
  assert.strictEqual(rang().length, n);
});
test("ended by mistake: undo brings everything back", async () => {
  start();
  await travel(12, drive());
  rideEngine.end({ undo: true });
  assert.deepEqual([useRide.getState().run, localStorage.getItem("liveTrip"), useRideInfo.getState().view, useView.getState().view], [null, null, null, "home"]);
  useToast.getState().message!.action!.run();
  assert.strictEqual(board().board, "onboard");
  await travel(19.9, drive());
  near(rang(), [15, 18.6]);
});
test("another connection: the plan you started with stays, and 'aboard' right after it counts", async () => {
  start();
  await travel(3, () => 0);
  const promise = useRide.getState().promise;
  rideEngine.change([tripOf(train({ tripId: "N1", dep: iso(2), arr: iso(22) }))], 0, query);
  rideEngine.send("aboard");
  assert.deepEqual([useRide.getState().promise, where().state], [promise, "onboard"]);
});
test("the pocket: trouble rings once, what was wrong before doesn't", async () => {
  start(tripOf(train(), onward(26)));
  await travel(5, drive());
  rideEngine.setPocket(true);
  assert.strictEqual(useRideInfo.getState().view!.pocket!.big, "15 min");
  const { run } = useRide.getState(), t = run!.trips[0]!;
  useRide.setState({ run: { ...run!, trips: [{ ...t, legs: [t.legs[0]!, { ...t.legs[1]!, cancelled: true } as never] }] } });
  await travel(6, drive());
  assert.strictEqual(rang().length, 1);
  assert.strictEqual(useRideInfo.getState().view!.pocket!.mood, "bad");
  rideEngine.setPocket(false);
  rideEngine.setPocket(true);
  await travel(7, drive());
  assert.strictEqual(rang().length, 1);
});

// ---- bugs of the old app ----
test("R380: a practice ride leaves the saved real trip alone", async () => {
  start();
  const kept = localStorage.getItem("liveTrip");
  assert.ok(kept);
  history.replaceState(null, "", "/?demo");
  rideEngine.end();
  assert.strictEqual(localStorage.getItem("liveTrip"), kept);
  start(tripOf(train({ tripId: "practice" })));
  assert.strictEqual(localStorage.getItem("liveTrip"), kept);
  rideEngine.end();
  assert.strictEqual(rideEngine.resume(), false);
  history.replaceState(null, "", "/");
  assert.strictEqual(rideEngine.resume(), true);
});
test("R386: another way that failed offline is looked for again when the connection is back", async () => {
  let up = false;
  const later = tripOf(train({ tripId: "T9", dep: iso(30), arr: iso(50) }));
  const server = newPhone({ "/api/refresh": () => (up ? { trips: [later], cancelledDepartures: [], checked: iso(0) } : "offline") });
  start(tripOf(train({ cancelled: true })));
  await travel(0, () => 0);
  assert.deepEqual(boardOf("broken").other, { is: "none", why: { k: "err.offline" } });
  const before = server.asked("/api/refresh").length;
  up = true;
  dispatchEvent(new Event("online"));
  await settle();
  assert.strictEqual(server.asked("/api/refresh").length, before + 1);
  assert.strictEqual(boardOf("broken").other.is, "way");
});
test("R387: a reload on the arrival screen keeps the arrival measured by GPS", async () => {
  start();
  await travel(29, (m) => (m < 25.5 ? drive(5)(m) : 20 + (m - 25.5) * 0.08));
  const { end, later } = boardOf("arrived");
  assert.ok(later >= 4, String(later));
  assert.ok(reload());
  await travel(29.1, () => null);
  assert.deepEqual([boardOf("arrived").end, boardOf("arrived").later], [end, later]);
});
test("R388: a ride far later than its times is still there after a reload; an old trip isn't", async () => {
  start(tripOf(train({ realTime: false })));
  await travel(4, drive());
  await travel(55, (m) => 4 + (m - 4) * 0.28);
  assert.strictEqual(reload(), true);
  assert.ok(localStorage.getItem("liveTrip"));
  rideEngine.end();
  start();
  const kept = localStorage.getItem("liveTrip")!;
  rideEngine.end();
  localStorage.setItem("liveTrip", kept);
  vi.setSystemTime(Date.now() + 60 * 60_000);
  expect(rideEngine.resume()).toBe(false);
  assert.strictEqual(localStorage.getItem("liveTrip"), null, "over: nothing takes it for a running trip any more");
  localStorage.setItem("liveTrip", '{"trip":{"legs":[{}]},"query":{"to":{}}}');
  expect(rideEngine.resume()).toBe(false);
  assert.strictEqual(localStorage.getItem("liveTrip"), null);
});
test("the position is only read, never kept, and no timer stays behind", async () => {
  start();
  await travel(-0.9, drive());
  assert.ok(useMe.getState().fixAt);
  assert.notMatch(localStorage.getItem("liveTrip")!, /"trail"|"fixes":\[/);
  rideEngine.end();
  await new Promise((done) => realTimeout(done, 100)); // the last answers are read to their end
  vi.advanceTimersByTime(5000); // the back button settles
  assert.strictEqual(vi.getTimerCount(), 0);
});
