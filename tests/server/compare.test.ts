// The old server (src/) and the new one get the same questions and the same faked world: every answer has to be the same,
// letter by letter, except where a bug was fixed. This file goes away together with src/.

import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { createServer } from "../../server/http.ts";
import { forget } from "./help.ts";
import { world } from "./world.ts";

vi.hoisted(() => { // before src/config.js looks for the real settings: it must never see the real keys
  Object.assign(process.env, { GROQ_API_KEY: "test", ANTHROPIC_API_KEY: "test", CARTO_KEY: "test", MODEL: "openai/gpt-oss-120b", USER_AGENT: "test", PORT: "1", GROQ_URL: "http://ai.test/v1/chat/completions", TRANSITOUS_URL: "http://timetable.test",
    ASK_LIMIT: "9999", REFRESH_LIMIT: "9999", STATION_LIMIT: "9999", SUGGEST_LIMIT: "9999", STATUS_LOOKUPS: "9999" });
});

const real = globalThis.fetch, NOW = Date.parse("2026-12-24T14:03:00Z");
const servers: Server[] = [];
let oldUrl = "", newUrl = "";
const start = (s: Server) => new Promise<string>((done) => { servers.push(s); s.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)); });
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  for (const k of ["log", "warn", "error"] as const) vi.spyOn(console, k).mockImplementation(() => {});
  const old = await import("../../src/http.js") as { createServer: () => Server };
  [oldUrl, newUrl] = await Promise.all([start(old.createServer()), start(createServer())]);
});
afterAll(() => { globalThis.fetch = real; vi.useRealTimers(); vi.restoreAllMocks(); for (const s of servers) { s.close(); s.closeAllConnections(); } });

async function ask(base: string, route: string, body: unknown) {
  const r = await real(base + route, { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
  return { status: r.status, answer: await r.json() as Record<string, unknown> };
}
/** Both answers to one question. */
async function both(route: string, body: unknown) {
  forget();
  globalThis.fetch = world() as unknown as typeof fetch;
  const was = await ask(oldUrl, route, body), is = await ask(newUrl, route, body);
  return { was, is };
}
const same = async (route: string, body: unknown) => {
  const { was, is } = await both(route, body);
  expect(is, `${route} ${JSON.stringify(body).slice(0, 200)}`).toEqual(was);
  return is;
};

const HERE = { lat: 49.873, lon: 8.64 }, MAINZ = { name: "Mainz Hauptbahnhof", place: "50.0013,8.2589", kind: "station" }, HOME = { name: "Darmstadt Hauptbahnhof", place: "49.8728,8.6303", kind: "station" };
const QUESTIONS = [
  "nach Mainz", "von Darmstadt nach Frankfurt", "from Berlin Hbf to Hamburg", "to Köln by 6 pm", "nach Köln bis 18 Uhr ohne Umstieg", "morgen um 8 nach München", "from Ulm to München tomorrow at 9", "mcfit luisenplatz", "mcfit", "McFit Frankfurt",
  "darmstadt frankfurt", "nach Hause", "zur Arbeit", "", "   ", "my location tomorrowe 9 am?", "von darmstadt morgen um 8", "nach Xyzzyland", "von Xyzzy nach Mainz", "in 20 min nach Mainz ohne ICE", "nach Mainz über Koblenz", "nach Mainz mit dem Deutschlandticket",
  "schnellste Verbindung nach Köln", "wenig umsteigen nach Hamburg", "be in Köln friday 9am, 10 min late ok", "ich habe zwei fragen", "etwas ganz kaputt es", "nach Frankfurt Dom", "zum Luisenplatz", "darmsatd hbf", "engale darmstadt hbf", "nach Schloss Neuschwanstein",
  "ich bin in Darmstadt und will nach Mainz", "letzte Verbindung nach Mainz", "nach Heidelberg am 28.12. um 7:15", "to munich", "koeln", "nach Mainz hin und zurück", "wie geht es dir", "von mainz", "Frankfurt Hbf nach Frankfurt Dom/Römer", "49.87,8.65", "nach Mainz <b>x</b>",
];

test("questions: German and English, with and without a position", async () => {
  let good = 0;
  for (const text of QUESTIONS) for (const more of [{ ...HERE }, { lang: "en" }, { ...HERE, lang: "en", dticket: true, prefer: "fewest_changes" }, { ...HERE, prefer: "fastest", moreTime: true }]) if ((await same("/api/ask", { text, ...more })).status === 200) good++;
  expect(good).toBeGreaterThan(80); // the comparison is worth something
}, 60_000);

test("questions with taps and second answers", async () => {
  for (const more of [{ fromPick: HOME }, { toPick: MAINZ }, { fromPick: HOME, toPick: MAINZ }, { fromText: "Ulm" }, { toText: "Köln" }, { toText: "nach Hause" }, { trip: 0 }, { trip: 1 }, { trip: 7 }, { fromPick: { place: 5 } }, { aiKey: "nonsense" }])
    for (const text of ["nach Mainz", "my location at 9", "darmstadt frankfurt", "ich habe zwei fragen", "von Hause nach Köln"]) for (const at of [{}, HERE]) await same("/api/ask", { text, ...at, ...more });
}, 60_000);

test("the station, departures, suggestions and marks", async () => {
  for (const kind of ["rail", "road", "nonsense"]) for (const x of [{ stopId: "de-DELFI_de:06411:4734:1:1" }, HERE, { name: "Frankfurt" }, { name: "Ulm Hauptbahnhof" }, { name: "Xyzzy" }, { stopId: 7 }, {}]) await same("/api/station", { ...x, kind, lang: "en" });
  for (const x of [HERE, { stopId: "de-DELFI_de:06412:10:1:1" }, {}, { lat: "x" }]) await same("/api/departures", x);
  for (const x of [HERE, { text: "da" }, { text: "frankf" }, { text: "Köln" }, { text: "mai", ...HERE }, { text: "xyzzy" }, {}, { text: 5 }]) await same("/api/suggest", x);
  for (const text of [...QUESTIONS, 7, "nach  Mainz , bitte"]) await same("/api/spots", { text, ...HERE });
}, 60_000);

test("a trip under way: refresh, status, vehicle, split, switch, ahead, detect", async () => {
  type Leg = { mode: string; tripId: string; fromStopId: string; toStopId: string; dep: string; depPlanned: string; to: string };
  const trips = (await same("/api/ask", { text: "nach Köln", ...HERE })).answer.trips as { legs: Leg[]; end: string }[];
  for (const more of [{}, { show: 1 }, { show: 2, gone: false }, { prefer: "fewest_changes" }, { arriveBy: true, time: "2026-12-24T18:00:00Z" }, { dticket: true, moreTime: true }, { time: "never" }]) await same("/api/refresh", { from: HOME, to: MAINZ, ...more });
  await same("/api/refresh", {});
  const legs = trips.flatMap((t) => t.legs).filter((l) => l.mode !== "WALK");
  expect(legs.length).toBeGreaterThan(5);
  await same("/api/status", { rides: legs.slice(0, 8) });
  await same("/api/status", { rides: [null, { tripId: 5 }, { ...legs[0], toStopId: "elsewhere" }] });
  for (const l of legs) {
    await same("/api/vehicle", { tripId: l.tripId });
    await same("/api/split", { ...l, toName: l.to });
    for (const lang of ["de", "en"]) await same("/api/switch", { tripId: l.tripId, stopId: l.fromStopId, dep: l.dep, to: MAINZ, lang, dticket: lang === "en" });
    await same("/api/ahead", { stopId: l.fromStopId, missed: l.tripId, goals: [{ stopId: l.toStopId, rest: 5 }], end: trips[4 % trips.length].end, to: MAINZ, walk: 60 });
  }
  for (const body of [{}, { tripId: "x", to: { place: 5 } }]) { await same("/api/switch", body); await same("/api/vehicle", {}); await same("/api/split", body); await same("/api/ahead", body); }
  const fixes = Array.from({ length: 12 }, (_, i) => ({ lat: 49.8728 + 0.0183 * (0.1 + i * 0.02), lon: 8.6303 + 0.025 * (0.1 + i * 0.02), t: NOW - (12 - i) * 10_000, speed: 12, accuracy: 15 }));
  const seen = await same("/api/detect", { fixes });
  expect((seen.answer.candidates as unknown[]).length).toBeGreaterThan(0);
  for (const body of [{}, { fixes: [null, { lat: 1 }] }, { fixes, prefer: [legs[0].tripId, 5] }]) await same("/api/detect", body);
  await same("/api/key", { aiKey: "nonsense" });
}, 60_000);

test("only different on purpose: broken and very long requests in both languages", async () => {
  const broken = await both("/api/ask", '{"text":"x","lang":"de"'), long = await both("/api/ask", { lang: "en", text: "x".repeat(30_000) });
  expect([broken.was.status, broken.is.status, long.was.status, long.is.status]).toEqual([400, 400, 400, 400]);
  expect([broken.was.answer.error, broken.is.answer.error]).toEqual(["Bad request.", "Diese Anfrage konnte nicht gelesen werden."]);
  expect(long.is.answer.error).toBe("This request is too long.");
});
