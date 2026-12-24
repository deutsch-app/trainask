import { test } from "vitest";
import assert from "node:assert/strict";
import type { Trip } from "../../shared/contracts.ts";
import { msg, pickLang } from "../../server/messages.ts";
import { summarize } from "../../server/timetable/summary.ts";

const trip = {
  start: "2026-12-14T07:00:00Z", end: "2026-12-14T08:10:00Z", minutes: 70, transfers: 1,
  legs: [
    { mode: "SUBURBAN", line: "S3", from: "Darmstadt Hbf", track: "9", dep: "2026-12-14T07:00:00Z", depPlanned: "2026-12-14T07:00:00Z" },
    { mode: "WALK" },
    { mode: "REGIONAL_RAIL", line: "RE 2", from: "Frankfurt Hbf", track: "12", dep: "2026-12-14T07:40:00Z", depPlanned: "2026-12-14T07:35:00Z" },
  ],
} as unknown as Trip;

test("summary in German (default) and English", () => {
  const de = summarize([trip])!;
  assert.match(de, /^Nimm S3 um 08:00 ab Darmstadt Hbf, Gleis 9, dann in Frankfurt Hbf umsteigen in RE 2 \(Gleis 12\) \(5 min Verspätung\)/);
  assert.match(de, /1 Umstieg\.$/);
  const en = summarize([trip], { lang: "en" })!;
  assert.match(en, /^Take the S3 at 08:00 from Darmstadt Hbf, platform 9/);
  assert.match(en, /1 change\.$/);
  assert.match(en, /change to the RE 2 at Frankfurt Hbf \(platform 12\)/);
  const bus = summarize([{ ...trip, legs: [trip.legs[0], { ...trip.legs[2], mode: "BUS", track: "3" }] }], { lang: "en" })!;
  assert.match(bus, /\(stop 3\)/);
});

test("server messages: German unless English is asked for", () => {
  assert.equal(pickLang(undefined), "de");
  assert.equal(pickLang("fr"), "de");
  assert.equal(pickLang("en"), "en");
  assert.match(msg("de", "notFound", { name: "Xyz" }), /„Xyz“ wurde in Deutschland nicht gefunden/);
  assert.match(msg("en", "notFound", { name: "Xyz" }), /couldn't find "Xyz"/);
});
