// The live checks, the last connection, other ways and the catch-up offer, asked through the engine. The old tests of live.js first.
import { afterEach, assert, beforeEach, test, vi } from "vitest";
import type { Chance, Trip } from "../../../../shared/contracts.ts";
import { useRide } from "../../app/stores/ride.ts";
import { rereadSettings, setSetting } from "../../app/stores/settings.ts";
import { setLang } from "../../core/i18n/index.ts";
import { useToast } from "../../ui/toast.ts";
import { rideEngine } from "./engine.ts";
import { useRideInfo } from "./info.ts";
import { merge, whatChanged } from "./look/checks.ts";
import { board, boardOf, drive, km, newPhone, onScreen, onward, settle, T, train, travel, tripOf } from "../../test/rehearse.ts";
import { aWalk, iso } from "./track/testing.ts";

beforeEach(() => { localStorage.clear(); rereadSettings(); });
afterEach(async () => { if (useRide.getState().run) rideEngine.end(); Object.defineProperty(document, "hidden", { configurable: true, value: false }); await settle(); vi.useRealTimers(); });

const answer = (trips: Trip[]) => ({ trips, cancelledDepartures: [], checked: iso(0) });
const found = (o = {}) => { const { cancelled, realTime, dep, depPlanned, arr, arrPlanned, track, trackPlanned, toTrack, stops } = train(o); return { tripId: "T1", found: true as const, cancelReason: null, cancelled, realTime, dep, depPlanned, arr, arrPlanned, track, trackPlanned, toTrack, stops }; };
const checked = () => useRideInfo.getState().view!.sense!.checked;
const start = (...trips: Trip[]) => { onScreen(...trips); rideEngine.start(); };

test("the server didn't find the ride: never 'checked just now'", async () => {
  let there = false;
  newPhone({ "/api/status": () => ({ rides: [there ? found() : { tripId: "T1", found: false }], checked: iso(0) }) });
  start(tripOf(train()));
  assert.strictEqual(checked(), "");
  await settle();
  assert.strictEqual(checked(), "No live data, times from the timetable");
  there = true;
  await rideEngine.check();
  assert.strictEqual(checked(), "Live, checked just now");
  there = false;
  await travel(4, drive());
  assert.match(checked(), /^No live data, last checked \d\d:\d\d$/);
});
test("the app is in the background: it goes on looking, half as often, only with notifications on", async () => {
  vi.stubGlobal("Notification", { permission: "granted" });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => undefined } });
  for (const [on, want] of [[true, 5], [false, 0]] as const) {
    const server = newPhone();
    setSetting("note", on);
    start(tripOf(train({ dep: iso(20), arr: iso(40) })));
    await settle();
    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    const before = server.asked("/api/status").length;
    await travel(4, () => null);
    assert.strictEqual(server.asked("/api/status").length - before, want);
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
    rideEngine.end();
  }
  Reflect.deleteProperty(navigator, "serviceWorker");
});
/** Start in the evening; the next connections leave `gaps` minutes after ours. */
async function evening(id: string, gaps: number[], { hour = 22, fail = false } = {}) {
  const base = (Date.parse(`2026-12-15T${hour}:10:00Z`) - T) / 60_000, at = (g: number, tripId: string) => tripOf(train({ tripId, dep: iso(base + g), arr: iso(base + g + 20) }));
  const server = newPhone({ "/api/refresh": () => (fail ? "offline" : answer(gaps.map((g) => at(g, `n${g}`)))) });
  vi.setSystemTime(T + (base - 10) * 60_000);
  start(at(0, id));
  await settle();
  const last = useRideInfo.getState().view!.last;
  rideEngine.end();
  return [last && Math.round((Date.parse(last) - T) / 60_000 - base), server.asked("/api/refresh").length];
}
test("the next connection leaves hours later: warn, also over midnight. Another one soon, no answer, an error, daytime: say nothing", async () => {
  assert.deepEqual(await evening("e1", [240, 300]), [240, 1]);
  assert.deepEqual(await evening("e2", [30, 240], { hour: 21 }), [null, 1]);
  assert.deepEqual(await evening("e3", [], { hour: 20 }), [null, 1]);
  assert.deepEqual(await evening("e4", [240], { hour: 19, fail: true }), [null, 1]);
  assert.deepEqual(await evening("e5", [240], { hour: 12 }), [null, 0]);
});

test("news about your rides: later, on time again, another platform; a cancellation is on the board", () => {
  newPhone();
  const was = tripOf(train(), onward()), by = (o: object, x = {}) => tripOf({ ...was.legs[0]!, ...o } as never, { ...was.legs[1]!, ...x } as never);
  vi.setSystemTime(T - 60_000);
  assert.deepEqual(whatChanged(was, by({ dep: iso(4) }), 0).map((n) => n.level), ["warn"]);
  assert.deepEqual(whatChanged(by({ dep: iso(4) }), was, 0).map((n) => n.level), ["good"]);
  assert.match(whatChanged(was, by({ track: "7" }), 0)[0]!.text, /platform 7, not 1/);
  assert.deepEqual(whatChanged(was, by({}, { cancelled: true }), 0).map((n) => [n.level, n.board]), [["bad", true]]);
  assert.deepEqual(whatChanged(was, by({ arr: iso(30) }), 0).filter((n) => n.board).length, 1);
  assert.deepEqual(whatChanged(was, by({ dep: iso(4) }), 1), []);
});
test("empty fields of an answer never delete what is known; nothing new is the same object", () => {
  const ride = train();
  assert.strictEqual(merge(ride, { ...found(), track: "", stops: [] }), ride);
  assert.deepEqual([merge(ride, { ...found(), track: "", dep: iso(3) }).track, merge(ride, { ...found(), dep: iso(3) }).dep], ["1", iso(3)]);
  assert.strictEqual(merge(ride, { tripId: "T1", found: false }), ride);
});
test("a delay from the server moves the walk and the end, and is said once", async () => {
  newPhone({ "/api/status": { rides: [found({ dep: iso(5), depPlanned: iso(0), arr: iso(25), arrPlanned: iso(20) })], checked: iso(0) } });
  start(tripOf(train(), aWalk({ dep: iso(20), arr: iso(24), minutes: 4, to: "Home" })));
  await settle();
  const trip = useRideInfo.getState().view!.trip;
  assert.deepEqual([trip.end, trip.checked], [iso(29), true]);
  assert.match(useToast.getState().message!.text, /RB75 is 5 min late/);
});

test("a cancelled ride: red board, another way from here; an old answer never comes through", async () => {
  const way = tripOf(train({ tripId: "W", line: "RE9", dep: iso(12), arr: iso(28) }));
  const server = newPhone({ "/api/refresh": answer([way, tripOf(train({ cancelled: true, tripId: "X" })), tripOf(train())]) });
  start(tripOf(train({ cancelled: true })));
  assert.deepEqual(boardOf("broken").other, { is: "loading" });
  await settle();
  const b = boardOf("broken");
  assert.deepEqual([b.why.k, b.cost, b.other.is === "way" && b.other.ride.line, b.stay, b.first], ["live.cancelled", { is: "later", n: 8, much: false }, "RE9", null, null]);
  const [asked] = server.asked("/api/refresh") as { from: { name: string }; to: { name: string } }[];
  assert.strictEqual(asked!.to.name, "Goal");
  rideEngine.send("take");
  assert.strictEqual(useRide.getState().run!.trips[0]!.legs[0]!.tripId, "W");
});
test("the second train is cancelled while you ride: the way on starts at the last stop that still works", async () => {
  const way = tripOf(onward(40, { tripId: "W", line: "RE9" }));
  const server = newPhone({ "/api/refresh": answer([way]) });
  start(tripOf(train(), onward(26, { cancelled: true })));
  await travel(3, drive());
  const b = boardOf("broken"), [asked] = server.asked("/api/refresh") as { from: { name: string }; time: string }[];
  assert.deepEqual([b.stay?.line, asked!.from.name, asked!.time], ["RB75", "Goal", iso(20)]);
  rideEngine.send("take");
  assert.deepEqual([board().board, useRide.getState().run!.trips[0]!.legs.map((l) => l.tripId)], ["onboard", ["T1", "W"]]);
});
test("nothing found: it says so, in the language of the page", async () => {
  newPhone();
  start(tripOf(train({ cancelled: true })));
  await settle();
  assert.deepEqual(boardOf("broken").other, { is: "none", why: { k: "live.noOther" } });
  setLang("de");
  assert.match(useRideInfo.getState().view!.sense!.checked, /Live-Daten/);
});
test("a server that never answers doesn't stop the live checks for good (R384)", async () => {
  const server = newPhone({ "/api/status": "silence" });
  start(tripOf(train({ dep: iso(20), arr: iso(40) })));
  await travel(2, () => 0);
  assert.ok(server.asked("/api/status").length >= 4);
});

const chance: Chance = { tripId: "T1", line: "RB75", mode: "REGIONAL_RAIL", headsign: "North", with: "H", stop: "Mid", stopId: "m", goalId: "b", track: "2", dep: iso(14), depPlanned: iso(10), live: true, spare: 1, end: iso(24) };
const wayAround = (): Trip => ({ ...tripOf(train({ tripId: "H", line: "H", mode: "BUS", to: "Mid", toPos: km(10), dep: iso(7), arr: iso(13), stops: [] }), train({ tripId: "S", line: "S", from: "Mid", fromPos: km(10), dep: iso(25), arr: iso(35), stops: [] })), chance });
test("missed: the bus that overtakes it is offered, waiting for the next one stays plan B; then 'is it still there?'", async () => {
  const later = tripOf(train({ tripId: "T9", line: "RB77", dep: iso(30), arr: iso(50) }));
  const server = newPhone({ "/api/refresh": answer([later]), "/api/ahead": { way: wayAround(), here: [] } });
  start(tripOf(train()));
  await travel(1, () => 0);
  rideEngine.send("missed");
  rideEngine.send("gone");
  await settle();
  await travel(1.2, () => 0);
  const b = boardOf("catchUp");
  assert.deepEqual([b.bus.line, b.safe.line, b.wait?.line, b.chance.stop], ["H", "S", "RB77", "Mid"]);
  assert.strictEqual(server.asked("/api/ahead").length, 1);
  rideEngine.send("ahead");
  assert.deepEqual(useRide.getState().run!.trips.map((x) => x.legs[0]!.tripId), ["H", "T9"]);
  await travel(13, (m) => (m < 7 ? 0 : Math.min(10, ((m - 7) / 6) * 10)));
  assert.include(["ready", "alight", "onboard"], board().board);
  await travel(13.5, (m) => km(10, (m - 13) * 0.08));
  if (useRide.getState().where!.li === 0) rideEngine.send("off");
  await travel(13.6, () => km(10, 0.04));
  const look = boardOf("look");
  assert.deepEqual([look.ride.line, look.safe.line, look.other], ["RB75", "S", null]);
  rideEngine.send("notthere");
  assert.notStrictEqual(board().board, "look");
});
test("a train that is divided on the way: known at the start, gone from the board after that stop", async () => {
  newPhone({ "/api/split": { split: { at: "Mid", to: "Elsewhere", others: [] } } });
  start(tripOf(train({ tripId: "split", dep: iso(1), arr: iso(21) })));
  await travel(-0.5, () => 0);
  assert.deepEqual(boardOf("waiting").split, { at: "Mid", to: "Elsewhere", others: [] });
  await travel(14, (m) => drive()(m - 1));
  assert.strictEqual(boardOf("onboard").split, null);
});
test("money back is offered only for an hour and more, with a train in the plan", async () => {
  newPhone();
  const { mayClaim } = await import("./boards/index.ts");
  const promise = { start: iso(0), planned: iso(20), to: "Goal", rides: [{ mode: "REGIONAL_RAIL" as const, line: "", from: "", to: "", dep: iso(0), arr: iso(20) }] };
  assert.deepEqual([mayClaim(promise, iso(79)), mayClaim(promise, iso(80)), mayClaim({ ...promise, rides: [{ ...promise.rides[0]!, mode: "BUS" }] }, iso(120)), mayClaim(null, iso(120))], [false, true, false, false]);
});
