import { expect, test } from "vitest";
import type { StationAnswer, StationTrain } from "../../../../shared/contracts.ts";
import { at, NOW, ride, trip, walk } from "../../../../shared/fixtures/build.ts";
import { bars, figures, prices, repeats } from "./figures.ts";
import { guestOf } from "./guest.ts";
import { placeName, whereTo } from "./names.ts";
import { paint, sameTrain, stillLeaving, type Wants } from "./picture.ts";

const train = (tripId: string, min: number, o: Partial<StationTrain> & { late?: number } = {}): StationTrain => {
  const { late = 0, ...rest } = o;
  return { tripId, line: tripId, number: "", mode: "REGIONAL_RAIL", headsign: "Ziel", arr: at(min + late - 1), arrPlanned: at(min - 1), dep: at(min + late), planned: at(min), realTime: true, cancelled: false, track: "", section: "", trackPlanned: "", starts: false, ends: false, from: "", last: "", stopId: "x", ...rest };
};
const board = (trains: StationTrain[], platforms: string[] = []): StationAnswer => ({ id: "x", stop: "Darmstadt Hauptbahnhof", place: "", kind: "rail", checked: at(0), platforms, trains });
const show = (trains: StationTrain[], platforms: string[], min = 0, wants: Wants = {}) => paint(board(trains, platforms), [], NOW + min * 60_000, wants);

test("a lane for each platform with a train in view, the others are free with their next train", () => {
  const p = show([train("a", 5, { track: "1" }), train("b", 28, { track: "2" }), train("c", 6)], ["1", "2", "9"]);
  expect(p.known.map((l) => l.platform)).toEqual(["1"]);
  expect(p.free.map((f) => [f.platform, f.next?.tripId ?? null])).toEqual([["2", "b"], ["9", null]]);
  expect(p.open.map((l) => [l.platform, l.first?.tripId])).toEqual([["", "c"]]); // a platform is never guessed
  expect(p.untracked).toBe(false);
});
test("a platform gets its train, and is free again, without a new answer", () => {
  const list = [train("a", 24, { track: "1" })];
  expect(show(list, ["1"], 0).free).toHaveLength(1);
  expect(show(list, ["1"], 4).known).toHaveLength(1);
  expect(show(list, ["1"], 24.2).known).toHaveLength(1);
  expect(show(list, ["1"], 24.5).free).toHaveLength(1);
});
test("how a lane looks from far to gone", () => {
  const list = [train("a", 10, { track: "1" })], look = (min: number) => show(list, ["1"], min).known[0]?.look;
  expect([look(0), look(8.5), look(9.5), look(10.2)]).toEqual(["coming", "near", "in", "out"]);
});
test("which train speaks: the one standing there, then the one pulling out, then the next", () => {
  const list = [train("a", 5, { track: "1" }), train("b", 7, { track: "1" })], first = (min: number) => show(list, ["1"], min).known[0]?.first?.tripId;
  expect([first(4.5), first(5.2), first(5.6)]).toEqual(["a", "a", "b"]);
});
test("cancelled: news while it is close, never the next train", () => {
  const list = [train("off", 5, { track: "1", cancelled: true }), train("b", 9, { track: "1" })], lane = show(list, ["1"]).known[0]!;
  expect([lane.look, lane.first?.tripId, lane.next?.tripId]).toEqual(["off", "off", "b"]);
  expect(show([list[0]!], ["1"]).known[0]!.next).toBeNull();
});
test("lanes without a platform: 6, or 12 if no train tells one; those of your results always", () => {
  const many = Array.from({ length: 15 }, (_, i) => train(`L${i}`, 3 + i));
  const p = show(many, ["1"]);
  expect([p.untracked, p.open.length, p.openAll, p.more]).toEqual([true, 12, 15, true]);
  const mixed = [...many, train("z", 5, { track: "1" })];
  expect(show(mixed, ["1"]).open).toHaveLength(6);
  expect(show(mixed, ["1"], 0, { yours: [{ tripId: "L14", line: "L14", dep: at(17) }] }).open.map((l) => l.first?.tripId)).toContain("L14");
  expect(show(mixed, ["1"], 0, { showAll: true })).toMatchObject({ openAll: 15, more: true });
});
test("trains further away than the rail get no picture yet", () => {
  expect(show([train("a", 5, { track: "1" }), train("b", 25, { track: "1" })], ["1"]).known[0]!.trains.map((x) => x.tripId)).toEqual(["a"]);
});
test("a train pulling out stays although the answer no longer has it", () => {
  const a = train("a", 5, { track: "1" }), b = train("b", 9, { track: "1" });
  expect(stillLeaving([a, b], [b], NOW + 5.2 * 60_000)).toEqual([a]);
  expect(stillLeaving([a, b], [a, b], NOW + 5.2 * 60_000)).toEqual([]);
  expect(paint(board([b], ["1"]), [a], NOW + 5.2 * 60_000).known[0]).toMatchObject({ look: "out", first: { tripId: "a" } });
});
test("what looks the same stays the same object", () => {
  const list = () => [train("a", 5, { track: "1" }), train("b", 6, { track: "2" })], one = paint(board(list(), ["1", "2"]), [], NOW);
  expect(paint(board(list(), ["1", "2"]), [], NOW + 1000, {}, one)).toBe(one);
  const later = list();
  later[1]!.dep = at(8);
  const two = paint(board(later, ["1", "2"]), [], NOW, {}, one);
  expect(two.known[0]).toBe(one.known[0]);
  expect(two.known[1]).not.toBe(one.known[1]);
});
test("the result you point at: same trip, or the same line within 3 minutes", () => {
  const x = train("a", 5, { line: "RE60", track: "1" });
  expect([at(5), at(7.9), at(8), at(2)].map((dep) => sameTrain({ tripId: "q", line: "RE60", dep }, x))).toEqual([true, true, false, false]);
  expect(show([x], ["1"], 0, { wished: { tripId: "a", line: "", dep: at(99) } }).known[0]!.wish).toBe(true);
});

test("figures: on time is under 3 minutes, early counts as 0, only live and running trains", () => {
  expect(figures([train("a", 5), train("b", 5, { late: 2 }), train("c", 5, { late: 4 }), train("d", 5, { late: -2 }), train("e", 5, { late: 60, realTime: false }), train("f", 5, { cancelled: true })])).toEqual({ onTime: 75, average: 1.5, off: 1 });
  expect(figures([train("a", 5, { realTime: false })])).toEqual({ onTime: null, average: null, off: 0 });
});
test("ticker: one price per line, 12 at most, none below 3, and no hole in the loop", () => {
  expect(prices([train("a", 1), train("b", 2)])).toEqual([]);
  expect(prices([train("a", 1), train("2", 2, { line: "a", late: 9 }), train("b", 2), train("c", 3, { late: 3 }), train("d", 3, { realTime: false })]).map((p) => [p.line, p.late])).toEqual([["a", 0], ["b", 0], ["c", 3]]);
  expect(prices(Array.from({ length: 20 }, (_, i) => train(`${i}`, i)))).toHaveLength(12);
  expect([3, 4, 11, 12].map((n) => n * repeats(n) >= 11)).toEqual([true, true, true, true]);
});
test("chart: heights by delay, none below 4 trains, 40 at most", () => {
  expect(bars([train("a", 1), train("b", 1), train("c", 1)])).toBeNull();
  const c = bars([train("a", 1), train("b", 1, { late: 2 }), train("c", 1, { late: 15 }), train("d", 1, { cancelled: true })])!;
  expect([c.ok, c.late, c.off].map((d) => [...d.matchAll(/v-(\d+)/g)].map((m) => +m[1]!))).toEqual([[4, 8], [34], [34]]);
  expect(c.bar).toBe(4);
  expect(bars(Array.from({ length: 60 }, (_, i) => train(`${i}`, i)))!.ok.match(/M/g)).toHaveLength(40);
});

test("names: no 'Bahnhof' after a train's goal, no town in the station's own town", () => {
  expect(placeName("Bensheim Bahnhof", "rail", "")).toBe("Bensheim");
  expect(placeName("Darmstadt Maulbeerallee", "road", "Darmstadt Hauptbahnhof")).toBe("Maulbeerallee");
  expect(placeName("Bad Homburg Kurhaus", "road", "Bad Homburg Bahnhof")).toBe("Kurhaus");
  expect(placeName("Frankfurt (Main) Süd", "road", "Frankfurt Hbf")).toBe("Frankfurt (Main) Süd");
  expect(placeName("Langen Bahnhof", "road", "Darmstadt Hauptbahnhof")).toBe("Langen Bahnhof");
  expect(whereTo(train("a", 1, { headsign: "Hauptbahnhof", last: "Mainz Hauptbahnhof" }), "rail", "")).toEqual({ name: "Mainz Hbf", from: false });
  expect(whereTo(train("a", 1, { ends: true, from: "Bamberg" }), "rail", "")).toEqual({ name: "Bamberg", from: true });
});

test("guest station: where the trips start, a train before a bus, U-Bahn under Bus & tram", () => {
  const bus = trip([walk(3, 0), ride("b", "H", 3, 8, { mode: "BUS", fromStopId: "bus" })]), rail = trip([ride("r", "RE60", 14, 32, { fromStopId: "rail" })]), sub = trip([ride("u", "U4", 14, 32, { mode: "SUBWAY", fromStopId: "u" })]), none = trip([ride("n", "X", 1, 2, { fromStopId: "" })]);
  expect(guestOf([bus, rail])).toEqual({ stopId: "rail", kind: "rail" });
  expect(guestOf([none, bus])).toEqual({ stopId: "bus", kind: "road" });
  expect(guestOf([sub])).toEqual({ stopId: "u", kind: "road" });
  expect(guestOf([trip([walk(9, 0)])])).toBeNull();
});
