import { test } from "vitest";
import assert from "node:assert/strict";
import { berlinMoment, whenFrom, berlinNow } from "../../server/understand/dates.ts";

const berlin = (iso: string) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Europe/Berlin" }).slice(0, 16);
const weekday = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { weekday: "long", timeZone: "Europe/Berlin" }).toLowerCase();

test("German winter and summer time are both right", () => {
  assert.equal(berlinMoment("2026-12-14", "08:00"), "2026-12-14T07:00:00.000Z"); // UTC+1
  assert.equal(berlinMoment("2027-07-01", "08:00"), "2027-07-01T06:00:00.000Z"); // UTC+2
});

test("a weekday means the next such day, at that time", () => {
  for (const day of ["monday", "wednesday", "saturday"]) {
    const t = whenFrom(day, "08:00")!;
    assert.equal(weekday(t), day);
    assert.ok(Date.parse(t) > Date.now() - 864e5 * 0.5, "not in the past");
    assert.ok(Date.parse(t) - Date.now() <= 7 * 864e5, "within a week");
    assert.equal(berlin(t).slice(11), "08:00");
  }
});

test("tomorrow and exact dates", () => {
  const today = berlinNow().slice(0, 10);
  const tomorrow = whenFrom("tomorrow", "09:30")!;
  assert.notEqual(berlin(tomorrow).slice(0, 10), today);
  assert.equal(berlin(tomorrow).slice(11), "09:30");
  assert.equal(berlin(whenFrom("2027-03-02", "14:15")!), "2027-03-02 14:15");
});

test("no day and no time means now", () => {
  assert.equal(whenFrom(null, null)!, null);
});

test("German day words work too", () => {
  assert.equal(weekday(whenFrom("montag", "08:00")!), "monday");
  assert.equal(weekday(whenFrom("Donnerstag", "08:00")!), "thursday");
  assert.equal(berlin(whenFrom("morgen", "09:30")!), berlin(whenFrom("tomorrow", "09:30")!));
  assert.equal(whenFrom("heute", null)!, null);
});

test("a date with a past year (the AI guessed it): the next time that day comes", () => {
  const today = berlinNow().slice(0, 10), year = Number(today.slice(0, 4));
  const day = (d: string) => berlin(whenFrom(d, "09:30")!).slice(0, 10);
  assert.equal(day(`2024-${today.slice(5)}`), today);
  assert.equal(day("2024-12-31"), `${year}-12-31`);
  assert.equal(day("2020-01-01"), today.endsWith("01-01") ? today : `${year + 1}-01-01`);
  assert.match(day("2024-02-29"), /-02-29$/);
});
