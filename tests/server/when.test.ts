// Days, times and wishes in the usual words are read without the AI; anything unclear is left to it.
import { test, vi } from "vitest";
import assert from "node:assert/strict";
import { config } from "../../server/config.ts";
import { repairAIAnswer } from "../../server/understand/repair.ts";
import { understand } from "../../server/understand/understand.ts";
import { readWhen } from "../../server/understand/when.ts";
import { fake } from "./help.ts";

vi.useFakeTimers({ toFake: ["Date"], now: Date.parse("2026-12-24T14:00:00Z") }); // a Thursday, 15:00 in Germany
const local = (t: string | null | undefined) => (t ? new Date(t).toLocaleString("sv-SE", { timeZone: "Europe/Berlin" }).slice(5, 16) : null);
const read = (text: string) => { const r = readWhen(text); return r && [local(r.time), r.arriveBy, r.text]; };

test("days and times, German and English", () => {
  for (const [text, time, rest] of [
    ["i want to go to Darmstadt Hbf at 8 am tomorrow", "12-25 08:00", "i want to go to Darmstadt Hbf"], ["nach Mainz morgen um 8", "12-25 08:00", "nach Mainz"], ["tomorow 9am to frankfurt", "12-25 09:00", "to frankfurt"],
    ["am Freitag um 14:30 nach Köln", "12-25 14:30", "nach Köln"], ["nach Ulm am 28.12. um 7:15", "12-28 07:15", "nach Ulm"], ["nach Ulm am 3. Januar", "01-03 08:00", "nach Ulm"], ["on Dec 28 at 5pm to Ulm", "12-28 17:00", "to Ulm"],
    ["Freitag, 25. Dezember um 9 nach Mainz", "12-25 09:00", "nach Mainz"], ["heute Abend nach Mainz", "12-24 18:00", "nach Mainz"], ["tonight to Mainz", "12-24 18:00", "to Mainz"], ["morgen früh nach Mainz", "12-25 08:00", "nach Mainz"],
    ["nach Mainz morgen um halb 9", "12-25 08:30", "nach Mainz"], ["tomorrow at quarter to 8 to Mainz", "12-25 07:45", "to Mainz"], ["nach Mainz um 8 Uhr abends", "12-24 20:00", "nach Mainz"], ["nach Mainz heute um 16 Uhr 20", "12-24 16:20", "nach Mainz"],
    ["übermorgen nach Bonn", "12-26 08:00", "nach Bonn"], ["um 20 am Montag nach Mainz", "12-28 20:00", "nach Mainz"], ["von Mainz nach Ulm ab 20 uhr", "12-24 20:00", "von Mainz nach Ulm"], ["nach 18 uhr nach Mainz", "12-24 18:00", "nach Mainz"],
    ["nach Mainz um 8", "12-25 08:00", "nach Mainz"], ["nach Mainz heute um 8", "12-24 20:00", "nach Mainz"], ["nach Mainz mittags", "12-25 12:00", "nach Mainz"], ["at 12 am tomorrow to Mainz", "12-25 00:00", "to Mainz"],
  ]) assert.deepEqual(read(text), [time, false, rest], text);
});

test("'by' and 'bis' mean the arrival", () => {
  for (const [text, time] of [["nach Köln bis 18 Uhr", "12-24 18:00"], ["to Köln by 6 pm", "12-24 18:00"], ["before 9 am to Köln", "12-25 09:00"], ["nach Köln, Ankunft um 19:30", "12-24 19:30"]]) assert.deepEqual(read(text)!.slice(0, 2), [time, true], text);
});

test("no time, or one that isn't clear: left alone", () => {
  for (const text of ["nach Mainz", "Neckarstr 8 darmstadt", "nach Maidorf", "Morgenstraße mannheim", "guten morgen, nach Mainz", "um 5 nach 8 nach Mainz", "zwischen 8 und 9 nach Mainz", "nach Mainz 8-9 uhr", "heute oder morgen nach Mainz", "nach Mainz am 31.2.", "nach Mainz um 24 uhr"]) assert.equal(readWhen(text), null, text);
});

test("no destination: the start and the time are kept for the page to ask where to, without the AI", async () => {
  const was = { ...config.ai }, real = globalThis.fetch;
  Object.assign(config.ai, { provider: "groq", groqUrl: "http://ai.test" });
  globalThis.fetch = fake(async (url) => { assert.ok(!String(url).includes("ai.test")); return { ok: true, json: async () => [] }; });
  try {
    for (const [text, from, time] of [
      ["my location tomorrowe 9 am?", null, "12-25 09:00"], ["morgen um 8", null, "12-25 08:00"], ["i want to go tomorrow at 9", null, "12-25 09:00"], ["samstag", null, "12-26 08:00"], ["my location", null, null],
      ["von darmstadt morgen um 8", "Darmstadt", "12-25 08:00"], ["from darmsatdt hbf at 6 pm", "Darmstadt Hbf", "12-24 18:00"],
    ]) { const q = await understand(text!); assert.deepEqual([q.from, q.to, local(q.time)], [from, null, time], text!); }
    for (const [text, from, to, time] of [
      ["my location to mainz tomorow 9 am", null, "Mainz", "12-25 09:00"], ["to mainz from my location at 7 pm", null, "Mainz", "12-24 19:00"], ["mrogen um 8 nach mainz", null, "Mainz", "12-25 08:00"], ["firday 10 am to heidelberg", null, "Heidelberg", "12-25 10:00"],
      ["ich bin in darmstadt und will nach mainz", "Darmstadt", "Mainz", null], ["nach freital", null, "Freital", null],
    ]) { const q = await understand(text!); assert.deepEqual([q.from?.toLowerCase(), q.to?.toLowerCase(), local(q.time)], [from?.toLowerCase(), to?.toLowerCase(), time], text!); }
  } finally { globalThis.fetch = real; Object.assign(config.ai, was); }
});

test("the AI gives no destination, or the whole question back as one: nothing is looked up as a place", () => {
  assert.deepEqual([repairAIAnswer({ to: "my location tomorrow 9 am" }, "my location tomorrow 9 am?")].map((q) => [q.to, local(q.time)]), [[null, "12-25 09:00"]]);
  assert.equal(repairAIAnswer({ to: "my location" }, "my location 9 am").to, null);
  assert.equal(repairAIAnswer({ from: "Ulm Hbf", clock: "08:00" }, "ulm um 8").to, null);
  assert.equal(repairAIAnswer({ from: "Ulm Hbf", to: "Ulm" }, "be in ulm at 9").from, null);
  assert.equal(repairAIAnswer({ day: "tomorrow" }, "i want to go tomorrow").to, null);
});

test("such questions cost no AI; the unclear ones still go there", async () => {
  const was = { ...config.ai }, real = globalThis.fetch, log = console.log;
  let asked = 0;
  Object.assign(config.ai, { provider: "groq", groqUrl: "http://ai.test" });
  console.log = () => {};
  globalThis.fetch = fake(async (url) => (String(url).includes("ai.test") ? (asked++, { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"from":null,"to":"Mainz Hbf"}' } }] }) }) : { ok: true, json: async () => [] }));
  const ask = async (text: string) => { const q = await understand(text!); return [q.from, q.to, local(q.time), q.arriveBy, q.prefer, q.dticket]; };
  try {
    assert.deepEqual(await ask("i want to go to darmsatdt hbf at 8 am tomorrow"), [null, "Darmstadt Hbf", "12-25 08:00", false, null, false]);
    assert.deepEqual(await ask("von Darmstadt nach Köln morgen bis 18 Uhr mit wenig umsteigen"), ["Darmstadt", "Köln", "12-25 18:00", true, "fewest_changes", false]);
    assert.deepEqual(await ask("nach München mit dem Deutschlandticket am schnellsten"), [null, "München", null, false, "fastest", true]);
    for (const text of ["ich muss morgen um 9 in Mainz sein", "i must be in mainz tomorrow at 9 please", "must reach mainz tomorrow by 9 am"]) assert.deepEqual((await ask(text)).slice(2, 4), ["12-25 09:00", true], text);
    const two = await understand("darmstadt frankfurt morgen um 8");
    assert.deepEqual([two.two, ...two.trips!.map((x) => local(x.time))], [true, "12-25 08:00", "12-25 08:00", "12-25 08:00", "12-25 08:00"]);
    assert.equal(asked, 0);
    await ask("zwischen 8 und 9 nach Mainz");
    await ask("i must be in Ulm tomorrow at 9 for a meeting");
    await ask("nach Mainz morgen um 8, darf 10 min später sein");
    assert.equal(asked, 3);
  } finally { globalThis.fetch = real; console.log = log; Object.assign(config.ai, was); }
});
