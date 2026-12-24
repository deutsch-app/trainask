import { beforeEach, expect, test } from "vitest";
import { cancelledDeparture, cancelledTrip, chanceTrip, directTrip, footTrip, normalTrip } from "../../../../shared/fixtures/answers.ts";
import { at, NOW, ride, trip, walk } from "../../../../shared/fixtures/build.ts";
import { setClock } from "../../core/clock.ts";
import { hm } from "../../core/time.ts";
import { axisOf, place, ribbonOf, ticksOf } from "./axis.ts";
import { firstOpen, inOrder, maybeHere, rowsOf, tagsOf, urgency } from "./list.ts";

beforeEach(() => setClock({ at: NOW, rate: 0 }));
const keys = (trips = [normalTrip], gone = [cancelledDeparture]) => rowsOf(inOrder(trips), gone).map((x) => x.key);
const tags = (x: ReturnType<typeof trip>, all: ReturnType<typeof trip>[], more = false) => tagsOf(x, all, more).map((y) => y.k);

test("cancelled departures stand at their planned time, cancelled connections last", () => {
  expect(keys([cancelledTrip, normalTrip, directTrip])).toEqual(["re60|u4", "gone rb75", "rb68", "s3"]);
  expect(keys([cancelledTrip])).toEqual(["gone rb75", "s3"]);
});
test("the same vehicles twice, or no vehicle at all: every row has its own key", () => {
  expect(keys([directTrip, { ...directTrip, start: at(20) }, footTrip], [])).toEqual(["rb68", "rb68#1", "on foot"]);
});

test("labels: only the first best one, only if there is a difference", () => {
  const slow = trip([ride("a", "RB1", 5, 50)]), quick = trip([ride("b", "RE2", 6, 20), ride("c", "U1", 30, 40)]), also = trip([ride("d", "RE3", 10, 25), ride("e", "U1", 34, 44)]);
  expect(tags(quick, [slow, quick, also])).toEqual(["tag.fastest"]);
  expect(tags(also, [slow, quick, also])).toEqual([]);
  expect(tags(slow, [slow, quick, also])).toEqual([]); // direct needs no "fewest changes"
  expect(tags(slow, [slow])).toEqual([]);
  const two = trip([ride("f", "A", 5, 10), ride("g", "B", 20, 25), ride("h", "C", 35, 70)]);
  expect(tags(quick, [two, quick])).toEqual(["tag.fastest", "tag.fewest"]);
});
test("labels: arrive by", () => {
  const by = (vsTarget: number) => tagsOf(trip([ride("a", "RB1", 5, 50)], { vsTarget }), [], false)[0];
  expect([by(4), by(0), by(-6)]).toEqual([{ k: "tag.late", v: { n: 4 }, look: "lt" }, { k: "tag.ontime", look: "ok" }, { k: "tag.early", v: { n: 6 }, look: "ok" }]);
});
test("labels: none when a change fails; a tight chance is never the fastest", () => {
  const fails = trip([ride("a", "RB1", 5, 20), ride("b", "U1", 20, 25)]), slow = trip([ride("c", "RB2", 5, 60)]);
  expect(tags(fails, [fails, slow])).toEqual([]);
  expect(tags(slow, [fails, slow])).toEqual([]);
  expect(tags(chanceTrip, [chanceTrip, slow])).toEqual(["ah.tag"]);
  expect(tags({ ...chanceTrip, chance: { ...chanceTrip.chance!, off: true } }, [slow])).toEqual([]);
  // "More time" makes a normal change impossible
  const short = trip([ride("a", "RB1", 5, 20), ride("b", "U1", 22, 25)]);
  expect([tags(short, [short, slow]), tags(short, [short, slow], true)]).toEqual([["tag.fastest"], []]);
});

test("the one to take: not a cancelled one, a chance or one that left", () => {
  const gone = trip([ride("x", "8", -1, 9)]);
  expect(firstOpen([gone, chanceTrip, cancelledTrip, normalTrip])).toBe(normalTrip);
  expect(firstOpen([gone])).toBeUndefined();
});
test("the countdown: yellow from five minutes before, grey when hours away", () => {
  const leaves = (min: number) => urgency(trip([walk(3, min), ride("a", "1", min + 3, min + 20)]));
  expect([leaves(5), leaves(6), leaves(-3), leaves(-4), leaves(70)]).toEqual(["soon", "", "soon", "", "later"]);
});
test("may still be there: 6 minutes, with live times one and a half (P273)", () => {
  const d = (min: number, realTime: boolean) => maybeHere({ tripId: "t", line: "8", number: "", mode: "TRAM", headsign: "", dep: at(-min), planned: at(-min), realTime, track: "", stopId: "", stop: "", end: null });
  expect([d(5.9, false), d(6, false), d(1.4, true), d(1.5, true), maybeHere(null)]).toEqual([true, false, true, false, false]);
});

test("the axis: from now to the last arrival; an hour ahead from the first departure; cancelled ones don't count", () => {
  const a = axisOf([normalTrip, trip([ride("z", "S3", 20, 300)], { cancelled: true })]);
  expect([a.live, a.to]).toEqual([true, Date.parse(normalTrip.end)]);
  expect(place(a, NOW)).toBeCloseTo(3.38, 1);
  const far = axisOf([trip([ride("a", "RB1", 60, 90)])]);
  expect([far.live, place(far, Date.parse(at(60))) > 3]).toEqual([false, true]);
  expect(axisOf([cancelledTrip]).to).toBe(Date.parse(cancelledTrip.end));
});
test("ticks: round German times, not at the edges or under 'now'", () => {
  expect(ticksOf(axisOf([normalTrip])).map((x) => hm(x))).toEqual(["12:15", "12:30", "12:45"]);
  expect(ticksOf(axisOf([trip([ride("a", "ICE", 90, 700)])])).map((x) => hm(x))).toEqual(["15:00", "18:00", "21:00"]);
});
test("the ribbon: rides in their colour, a change without time in red, a cancelled ride hollow", () => {
  const tight = trip([ride("a", "S3", 5, 20, { mode: "SUBURBAN" }), walk(4, 20), ride("b", "8", 26, 40, { mode: "TRAM" })]), axis = axisOf([tight]);
  expect(ribbonOf(tight, axis).map((x) => [x.is, x.color])).toEqual([["way", undefined], ["tight", undefined], ["ride", "#3fae66"], ["ride", "#f04a5f"]]);
  expect(ribbonOf(cancelledTrip, axisOf([cancelledTrip])).map((x) => x.is)).toEqual(["way", "out"]);
  for (const x of ribbonOf(tight, axis)) expect(x.left >= 0 && x.left + x.width <= 100.001).toBe(true);
});
