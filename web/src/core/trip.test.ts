import { beforeEach, expect, test } from "vitest";
import type { Leg, Step, Trip } from "../../../shared/contracts.ts";
import { cancelledTrip, directTrip, footTrip, normalTrip } from "../../../shared/fixtures/answers.ts";
import { at, NOW, ride, trip, walk } from "../../../shared/fixtures/build.ts";
import { setClock } from "./clock.ts";
import { t } from "./i18n/index.ts";
import { cancelText, countdown, goalName, isCancelled, leaveText, leaving, longWait, notChecked, plannedEnd, sameTrip, spareMinutes, tidyTrip, tripKey } from "./trip.ts";
import { tidySteps, walkTitle } from "./walk.ts";

beforeEach(() => setClock({ at: NOW, rate: 0 })); // 12:00 in Germany

test("when to go: a countdown under an hour, the clock time above", () => {
  const one = (dep: number) => trip([walk(5, dep - 5), ride("1", "RE1", dep, 700)]);
  expect(leaveText(one(35))).toBe(t("cd.in", { n: 30 }));
  expect(leaveText(one(60))).toBe(t("cd.in", { n: 55 }));
  expect(countdown(one(90))).toBe("");
  expect(leaveText(one(90))).toBe(t("cd.at", { time: "13:25" }));
  const next = trip([ride("1", "RE1", 750, 770)]); // half past midnight in Germany: another day
  expect(leaveText(next)).toBe(t("cd.atDay", { day: t("tomorrow"), time: "00:30" }));
  expect(leaveText(next, at(740))).toBe(t("cd.at", { time: "00:30" })); // the day is written above already
});
test("when to go: now, tight, gone, and a walk never departs", () => {
  const one = (dep: number) => trip([walk(5, dep - 5), ride("1", "RE1", dep, 700)]);
  expect(leaving(one(5))).toEqual({ is: "now" });
  expect(leaving(one(3))).toEqual({ is: "tight", n: 5 });
  expect(leaving(one(-1))).toEqual({ is: "departed" });
  expect(leaving(trip([walk(9, -2)]))).toEqual({ is: "now" });
});

test("a long wait between two rides, without the walk", () => {
  const legs = (dep: number) => trip([ride("1", "RB81", 0, 20, { to: "X" }), walk(5, 20), ride("2", "RB82", dep, 240, { from: "Gießen" })]);
  expect(longWait(legs(70))).toEqual({ minutes: 45, at: "Gießen" });
  expect(longWait(legs(69))).toBeNull();
  expect(spareMinutes(legs(69).legs, 2)).toBe(44);
  expect(spareMinutes(legs(69).legs, 0)).toBeNull();
});

test("the same trip after a delay, not the next one", () => {
  const later: Trip = { ...normalTrip, end: at(99), legs: normalTrip.legs.map((l) => ({ ...l, arr: at(99) })) };
  expect(sameTrip(normalTrip, later)).toBe(true);
  expect(sameTrip(normalTrip, directTrip)).toBe(false);
  expect(sameTrip(footTrip, trip([walk(3, 0)]))).toBe(false); // two walks have no ids: only the very same object
  expect(sameTrip(footTrip, footTrip)).toBe(true);
  expect(sameTrip(null, null)).toBe(false);
  expect(tripKey(trip([{ ...ride("", "S3", 1, 2) }]))).toBe(`S3@${at(1)}`);
});

test("cancelled, and why", () => {
  expect([isCancelled(cancelledTrip), isCancelled(normalTrip)]).toEqual([true, false]);
  const s3 = cancelledTrip.legs[0]!;
  expect(cancelText(s3)).toBe(t("live.cancelled", { line: "S3" }));
  expect(cancelText({ ...s3, cancelReason: "to" })).toBe(t("cancel.to", { line: "S3", stop: s3.to }));
  expect(cancelText({ ...s3, cancelReason: "from" })).toBe(t("cancel.from", { line: "S3", stop: s3.from }));
});

test("the planner's END, missing walk times and 'Hauptbahnhof' without a town are filled in, on a copy", () => {
  const raw = trip([ride("1", "RE1", 0, 20, { to: "Hauptbahnhof", headsign: "Hauptbahnhof" }), { ...walk(5, 20), dep: "", arr: "" }], { end: at(25) });
  const frozen = structuredClone(raw), tidy = tidyTrip(raw, "Stuttgart Hbf");
  expect(raw).toEqual(frozen);
  expect(tidy.legs[1]).toMatchObject({ to: "Stuttgart Hbf", dep: at(20), arr: at(25) });
  expect((tidy.legs[0] as { last?: string }).last).toBe("Stuttgart Hbf");
  expect(tidyTrip(tidy, "Stuttgart Hbf")).toBe(tidy); // nothing left to do: the same object, nothing is drawn again
  expect(goalName(raw.legs[1]!, "Gym")).toBe("Gym");
  expect(goalName(raw.legs[1]!)).toBe(t("map.dest"));
});

test("planned arrival, and what was never looked up", () => {
  expect(plannedEnd(normalTrip)).toBe(normalTrip.end);
  expect(plannedEnd(trip([ride("1", "RE1", 0, 20, { late: 4 })]))).toBe(at(20));
  expect(notChecked(directTrip)).toBe(true);
  expect(notChecked({ ...directTrip, start: at(13 * 60) })).toBe(false); // days ahead nobody knows anything
});

// ---- walks ----
const step = (dir: string, meters: number, street = "", fromLevel = 0, toLevel = fromLevel): Step => ({ dir, meters, street, fromLevel, toLevel });
test("walking directions: many small pieces become a few", () => {
  const outside = tidySteps([step("CONTINUE", 22), step("CONTINUE", 3, "1"), step("CONTINUE", 30), step("STAIRS", 9, "", 0, 1), step("CONTINUE", 3), step("STAIRS", 9, "", 1, 2),
    step("CONTINUE", 7, "Marktplatz", 2), step("CONTINUE", 4), step("CONTINUE", 60, "Marktplatz"), step("CONTINUE", 40, "Hauptstraße"), step("LEFT", 10, "Hauptstraße")]);
  expect(outside.map((s) => [s.dir, s.street, s.meters])).toEqual([["", "", 55], ["STAIRS", "", 18], ["", "Marktplatz", 71], ["CONTINUE", "Hauptstraße", 40], ["LEFT", "Hauptstraße", 10]]);
  expect([outside[1]!.fromLevel, outside[1]!.toLevel]).toEqual([0, 2]);
});
test("walking directions inside a station: only stairs, lifts and floors, or nothing at all", () => {
  const plain = Array.from({ length: 12 }, () => step("CONTINUE", 8));
  expect(tidySteps(plain)).toEqual([]);
  expect(tidySteps([...plain, step("STAIRS", 9, "", -1, -2), ...plain, step("STAIRS", 9, "", -2, -3)])).toEqual([]); // one way down
  expect(tidySteps([...plain, step("STAIRS", 9, "", -1, 0), ...plain, step("ELEVATOR", 0, "", 0, 1), ...plain]).map((s) => s.dir)).toEqual(["STAIRS", "ELEVATOR"]);
  expect(tidySteps([step("STAIRS", 9, "", 0, -1), step("CONTINUE", 5), step("STAIRS", 9, "", -1, 0)])).toHaveLength(2); // down and up again
  expect(tidySteps(undefined)).toEqual([]);
});
test("stairs and lifts in the small line of a walk, each once, and never a promise", () => {
  const legs = (steps: Step[]): Leg[] => [ride("1", "RE1", 0, 20), walk(3, 20, { meters: 209, steps }), ride("2", "RE2", 30, 40)];
  expect(walkTitle(legs([step("STAIRS", 9), step("CONTINUE", 9), step("STAIRS", 9), step("ELEVATOR", 0)]), 1)[1]).toBe(`3 min · 209 m · ${t("walk.stairs")} · ${t("walk.lift")}`);
  expect(walkTitle(legs([step("CONTINUE", 9)]), 1)[1]).toBe("3 min · 209 m");
});
