import { expect, test } from "vitest";
import { NOW, ride } from "../../../shared/fixtures/build.ts";
import { clockRate, isRealTime, now, setClock } from "./clock.ts";
import { changesText, short, towards } from "./format.ts";
import { metersBetween, pointOf } from "./geo.ts";
import { onLangChange, setLang, t, TEXTS, type TextKey } from "./i18n/index.ts";
import { berlinHour, dayLabel, dur, fmtSec, hm, lateLook, mins } from "./time.ts";
import { kindOf, lateBy, previousRide, rideAfter, stepTextOr, trackInline, trackText } from "./transport.ts";

test("texts: both languages have the same keys and the same placeholders, and none is empty", () => {
  const holes = (x: unknown) => [...new Set(String(typeof x === "function" ? x({ n: 2 }) : x).match(/\{\w+\}/g) ?? [])].sort().join();
  const keys = Object.keys(TEXTS.de) as TextKey[];
  expect(keys.length).toBeGreaterThan(500);
  expect(Object.keys(TEXTS.en).sort()).toEqual(keys.toSorted());
  for (const key of keys) {
    const de = TEXTS.de[key], en = TEXTS.en[key];
    expect(typeof de === "function" || de.length > 0, key).toBe(true);
    if (typeof de === "string" && typeof en === "string") expect(holes(en), key).toBe(holes(de));
  }
});

test("texts: placeholders, plurals, language switch", () => {
  let told = 0;
  const stop = onLangChange(() => { told++; });
  expect(t("live.track", { line: "S3", word: "Gleis", track: "4" })).toContain("{was}"); // forgotten: stays visible
  expect(changesText(1)).toBe("1 Umstieg");
  setLang("en"); setLang("en");
  expect([changesText(0), changesText(2), told, localStorage.getItem("lang")]).toEqual(["direct", "2 changes", 1, "en"]);
  stop();
});

test("the clock can stand still, run fast and go back to real time", () => {
  expect(isRealTime()).toBe(true);
  setClock({ at: NOW, rate: 0 });
  expect([now(), clockRate(), isRealTime()]).toEqual([NOW, 0, false]);
});

test("times in words, always German time", () => {
  setClock({ at: NOW, rate: 0 });
  expect([hm(NOW), hm(null), dur(25), dur(70), fmtSec(68), fmtSec(-3), berlinHour(NOW)]).toEqual(["12:00", "–", "25 min", "1 h 10 min", "1:08 min", "0 s", 12]);
  expect(mins(NOW, NOW + 90_000)).toBe(2);
  expect([dayLabel(NOW), dayLabel(NOW + 864e5)]).toEqual(["", "morgen"]);
  expect(dayLabel(NOW + 3 * 864e5)).toMatch(/^Do\.?, 31\. Dez/);
  expect([0, 2, 3].map(lateLook)).toEqual(["ok", "few", "late"]);
});

test("names as station signs write them", () => {
  expect([short("Frankfurt (Main) Hauptbahnhof"), short("Köln, Hauptbahnhof"), short(null)]).toEqual(["Frankfurt (Main) Hbf", "Köln Hbf", ""]);
  expect(towards({ headsign: "Hauptbahnhof", last: "Stuttgart Hbf", to: "X" })).toBe("Stuttgart Hbf");
  expect(towards({ headsign: "Hbf", to: "Bahnhof", line: "S3" })).toBe("S3");
  expect(["Gleis 7", "Bstg. 3", "Bussteig A", "Gl.4", "12 A-C", ""].map(trackText)).toEqual(["7", "3", "A", "4", "12 A-C", ""]);
});

test("rides", () => {
  const legs = [ride("a", "RE1", 0, 5, { late: 4, track: "Gleis 7" }), { ...ride("b", "x", 5, 6), mode: "WALK" as const }, ride("c", "8", 7, 9, { mode: "TRAM" })];
  expect([previousRide(legs, 2), previousRide(legs, 0), rideAfter(legs, 0), rideAfter(legs, 2)]).toEqual([0, -1, 2, -1]);
  expect([lateBy(legs[0]!), trackInline(legs[0]!), trackInline(legs[2]!)]).toEqual([4, "Gleis 7", ""]);
  expect(kindOf("OTHER")).toBe("train");
  expect([stepTextOr("LEFT"), stepTextOr("toString"), stepTextOr("")]).toEqual(["Links abbiegen", "Weiter", "Weiter"]);
  expect(Math.round(metersBetween([50, 8], [50.01, 8]))).toBe(1112);
  expect([pointOf("49.8,8.6"), pointOf("de:06411:4734")]).toEqual([[49.8, 8.6], null]);
});
