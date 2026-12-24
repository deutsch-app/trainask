// The bugs of the old server, one test each, so they don't come back.

import net from "node:net";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { AskTrips } from "../../shared/contracts.ts";
import { config, parseEnv, readConfig } from "../../server/config.ts";
import { createServer } from "../../server/http.ts";
import { toldBy } from "../../server/messages.ts";
import { ask } from "../../server/routes/ask.ts";
import { plan } from "../../server/timetable/routing.ts";
import { findTrips } from "../../server/timetable/search.ts";
import { ahead } from "../../server/routes/ahead.ts";
import { refresh } from "../../server/routes/refresh.ts";
import { readTripWithAI } from "../../server/understand/ai.ts";
import { repairAIAnswer } from "../../server/understand/repair.ts";
import { berlinMoment } from "../../server/understand/dates.ts";
import { fake, forget } from "./help.ts";
import { world } from "./world.ts";

const real = globalThis.fetch, was = { ...config.ai };
let lines: string[] = [];
beforeEach(() => { forget(); lines = []; for (const k of ["log", "warn", "error"] as const) vi.spyOn(console, k).mockImplementation((...x: unknown[]) => { lines.push(x.join(" ")); }); });
afterEach(() => { globalThis.fetch = real; Object.assign(config.ai, was); vi.useRealTimers(); vi.restoreAllMocks(); });
const withAI = () => Object.assign(config.ai, { provider: "groq", groqKey: "k", model: "openai/gpt-oss-120b", groqUrl: "http://ai.test" });
const useWorld = (asked: string[] = []) => { const w = world(asked); globalThis.fetch = ((url: string, o?: { body?: string }) => w(String(url), o)) as unknown as typeof fetch; };

test("V232: a remembered AI answer is worked out anew: asked again after nine it means tomorrow", async () => {
  withAI();
  let ai = 0;
  const w = world();
  globalThis.fetch = fake((url, o) => { if (url.startsWith("http://ai.test")) ai++; return w(url, o); });
  const body = { text: "zwischen 8 und 9 nach Mainz", fromPick: { name: "A", place: "49.87,8.63", kind: "station" } };
  const at = async (now: string) => { vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(now) }); return (await ask(body) as AskTrips).understood.time; };
  expect(await at("2026-12-28T05:00:00Z")).toBe("2026-12-28T07:00:00.000Z");
  expect(await at("2026-12-28T13:00:00Z")).toBe("2026-12-29T07:00:00.000Z");
  expect(ai).toBe(1);
});

test("V233: the days the clocks change", () => {
  expect(berlinMoment("2026-03-29", "01:30")).toBe("2026-03-29T00:30:00.000Z");
  expect(berlinMoment("2026-03-29", "03:30")).toBe("2026-03-29T01:30:00.000Z");
  expect(berlinMoment("2026-10-25", "01:30")).toBe("2026-10-24T23:30:00.000Z");
  expect(berlinMoment("2026-10-25", "03:30")).toBe("2026-10-25T02:30:00.000Z");
  expect(berlinMoment("2026-12-24", "09:00")).toBe("2026-12-24T08:00:00.000Z");
});

test("V216: MODEL belongs to one AI and isn't used for the other", () => {
  expect(readConfig({ ANTHROPIC_API_KEY: "a", MODEL: "openai/gpt-oss-120b" }).ai).toMatchObject({ provider: "claude", model: "claude-haiku-5-5" });
  expect(readConfig({ GROQ_API_KEY: "g", MODEL: "claude-haiku-5-5" }).ai).toMatchObject({ provider: "groq", model: "openai/gpt-oss-120b" });
  expect(readConfig({ ANTHROPIC_API_KEY: "a", MODEL: "claude-sonnet-5-6" }).ai.model).toBe("claude-sonnet-5-6");
  expect(readConfig({ GROQ_API_KEY: "g", MODEL: "other/model" }).ai.model).toBe("other/model");
});

test("V237: spaces, quotes and Windows line ends in .env aren't part of the value", () => {
  expect(parseEnv('A_B = x \r\nC="y z"  \n# no\nD=\'q\'\t\nE=a=b')).toEqual({ A_B: "x", C: "y z", D: "q", E: "a=b" });
});

async function withServer(run: (port: number, url: string) => Promise<void>): Promise<void> {
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  try { await run(port, `http://127.0.0.1:${port}`); } finally { server.close(); server.closeAllConnections(); }
}

test("V234: an umlaut that is split between two packets stays an umlaut", () => withServer(async (port) => {
  useWorld();
  const body = Buffer.from(JSON.stringify({ text: "nach Köln", lat: 49.87, lon: 8.63 })), cut = body.indexOf(0xc3) + 1;
  const said = await new Promise<string>((done, fail) => {
    let all = "";
    const s = net.connect(port, "127.0.0.1", () => {
      s.setNoDelay(true);
      s.write(`POST /api/ask HTTP/1.1\r\nHost: x\r\nConnection: close\r\nContent-Length: ${body.length}\r\n\r\n`);
      s.write(body.subarray(0, cut));
      setTimeout(() => s.write(body.subarray(cut)), 60);
    });
    s.on("data", (d) => { all += d.toString("utf8"); }).on("end", () => done(all)).on("error", fail);
  });
  expect(said).toContain("200 OK");
  expect(said).toContain('"to":"Köln');
}));

test("V235: broken and too long requests are answered in both languages", () => withServer(async (_port, url) => {
  const post = async (body: string, headers = {}) => (await (await real(`${url}/api/ask`, { method: "POST", body, headers })).json() as { error: string }).error;
  expect(await post('{"lang":"en",')).toBe("This request couldn't be read.");
  expect(await post("{")).toBe("Diese Anfrage konnte nicht gelesen werden.");
  expect(await post("{", { "accept-language": "en-GB,en" })).toBe("This request couldn't be read.");
  expect(await post(JSON.stringify({ lang: "en", text: "x".repeat(30_000) }))).toBe("This request is too long.");
  expect(await post(JSON.stringify({ text: "ü".repeat(30_000) }))).toBe("Diese Anfrage ist zu lang.");
}));

test("V236: HEAD is answered like GET, without content", () => withServer(async (_port, url) => {
  const r = await real(`${url}/config`, { method: "HEAD" });
  expect([r.status, r.headers.get("content-type"), await r.text()]).toEqual([200, "application/json", ""]);
  expect((await real(`${url}/api/ask`, { method: "HEAD" })).status).toBe(404);
}));

test("arrive by: 'only 9 minutes on foot' isn't lost when the later connections are looked up", async () => {
  globalThis.fetch = fake(() => Response.json({ itineraries: [], direct: [{ startTime: "2026-12-24T10:00:00Z", endTime: "2026-12-24T10:09:00Z", duration: 540, legs: [{ mode: "WALK", from: {}, to: {} }] }] }));
  const at = (name: string, place: string) => ({ name, place, kind: "station" as const, searched: "", options: [] });
  const found = await findTrips(at("A", "50,8"), at("B", "50,8.01"), { arriveBy: true, time: "2026-12-24T12:00:00Z" }, { lateOk: 30, another: true });
  expect([found.trips, found.walk]).toEqual([[], 9]);
});

test("Claude: no long thinking, and only its text is read", async () => {
  Object.assign(config.ai, { provider: "claude", groqKey: "", anthropicKey: "a", model: "claude-haiku-5-5" });
  let sent: Record<string, unknown> = {};
  const w = world();
  globalThis.fetch = fake((url, o) => {
    if (!url.startsWith("https://api.anthropic.com")) return w(url, o);
    sent = JSON.parse(o.body) as typeof sent;
    return Response.json({ content: [{ type: "thinking", thinking: "{hm}" }, { type: "text", text: '{"to":"Köln Hbf"}' }], usage: { input_tokens: 700, output_tokens: 20 } });
  });
  const a = await ask({ text: "etwas ganz anderes wo der große Dom steht", lat: 49.87, lon: 8.63 }) as AskTrips;
  expect(a.understood.to?.name).toMatch(/Köln/);
  expect(sent).toMatchObject({ thinking: { type: "disabled" } });
});

test("one person's error never carries what another one asked", async () => {
  globalThis.fetch = fake((url) => (url.includes("/plan") ? new Response("", { status: 503 }) : world()(url)));
  const errors = await Promise.all(["Mainz", "Mainz"].map((to, i) => ask({ text: `nach ${to}`, lat: 49.87, lon: 8.63, lang: i ? "en" : "de" }).catch((e: unknown) => e)));
  expect(errors.map((e) => toldBy(e).understood?.from?.name)).toEqual(["Dein aktueller Standort", "Your current location"]);
  expect(errors[0]).not.toBe(errors[1]);
});

test("the log never says what was asked, where, or by whom: only counts and kinds of errors", () => withServer(async (_port, url) => {
  withAI();
  const w = world();
  let down = false;
  globalThis.fetch = fake((u, o) => (down ? Promise.reject(new TypeError(`fetch failed ${u}`)) : w(u, o)));
  const own = `gsk_${"a1B2".repeat(8)}`;
  const post = (route: string, body: object) => real(url + route, { method: "POST", body: JSON.stringify(body) });
  for (down of [false, true]) {
    for (const text of ["etwas ganz anderes bei Tante Erna in Mainz", "nach Köln", "zwischen 8 und 9 zu Tante Erna"]) await post("/api/ask", { text, lat: 49.8712, lon: 8.6398, aiKey: own });
    await post("/api/station", { name: "Mainz" });
    await post("/api/refresh", { from: { place: "49.8712,8.6398" }, to: { place: "50,8.2" } });
    await post("/api/switch", { tripId: "secret-trip", to: { place: "50,8.2" } });
  }
  expect(lines.length).toBeGreaterThan(3);
  for (const line of lines) expect(line).toMatch(/^(AI tokens=(\d+|\?)|(AI not available|\/api\/\w+|request): \w+( \d{3})?|the visitor's own AI key.*)$/);
  for (const line of lines) expect(line).not.toMatch(/Erna|Mainz|Köln|49\.|8\.6|gsk_|secret|127\.0/);
}));

test("connections far away in time don't share a plan by mistake", async () => {
  const asked: string[] = [];
  forget();
  useWorld(asked);
  await Promise.all([plan("50,8", "50,8.2", { time: "2026-12-24T10:00:00Z" }), plan("50,8", "50,8.2", { time: "2026-12-24T10:01:00Z" }), plan("50,8", "50,8.2", { time: "2026-12-24T10:00:00Z" })]);
  expect(asked.length).toBe(2);
});

test("odd answers from the AI: read as well as possible, never a crash or a time that is lost", async () => {
  const clock = (x: unknown) => repairAIAnswer({ to: "Mainz", clock: x }, "nach Mainz").clock;
  expect(["08:30", 9, "9", "9 am", "9 pm", "12 am", "8.15", "18 Uhr", "25:70", "24:00", "soon", null, {}, "18:00-19:00", "ca. 18:00", "T18:00", "9:30 p.m.", "2026-12-25T18:00", "ca. 9"].map(clock)).toEqual(["08:30", "09:00", "09:00", "09:00", "21:00", "00:00", "08:15", "18:00", null, "24:00", null, null, null, "18:00", "18:00", "18:00", "21:30", "18:00", "09:00"]);
  expect(repairAIAnswer({ to: "Mainz", arriveBy: "false", dticket: "false", early: 1e12, lateOk: -5 }, "nach Mainz")).toMatchObject({ arriveBy: false, dticket: false, early: 600, lateOk: 0 });
  withAI();
  for (const [said, read] of [['{"trips":{"to":"Mainz"}}', { to: "Mainz" }], ['{"trips":"x"}', {}], ['{"trips":5,"to":"Ulm"}', { to: "Ulm" }], ["[1,null]", { trips: [] }], ["no idea", {}], ['[{"to":5},{"to":"Ulm"}]', { to: "Ulm", trips: [{ to: 5 }, { to: "Ulm" }] }]] as const) {
    globalThis.fetch = fake(() => Response.json({ choices: [{ message: { content: said } }] }));
    expect(await readTripWithAI("x", {}), said).toEqual(read);
  }
  globalThis.fetch = fake((url, o) => (url.startsWith("http://ai.test") ? Response.json({ choices: [{ message: { content: '{"trips":{"to":"Mainz Hbf","trips":5}}' } }] }) : world()(url, o)));
  expect((await ask({ text: "wieder etwas ganz anderes bitte", lat: 49.87, lon: 8.63 }) as AskTrips).to).toMatch(/Mainz/);
  globalThis.fetch = fake((url, o) => (url.startsWith("http://ai.test") ? Response.json({ choices: [{ message: { content: '{"trips":[{"to":"Mainz Hbf"},{"to":{"a":1}},{"to":"Köln Hbf"}]}' } }] }) : world()(url, o)));
  expect(await ask({ text: "zwei ganz andere sachen bitte", lat: 49.87, lon: 8.63 })).toMatchObject({ choose: [{ to: "Mainz Hbf" }, { to: "Köln Hbf" }] });
});

test("empty entries in the timetable's lists are left out instead of costing the whole answer", async () => {
  const w = world();
  const holes = (x: unknown, key = ""): unknown => (Array.isArray(x) ? (key === "legs" ? x.map((v) => holes(v)) : [null, ...x.map((v) => holes(v)), null]) : typeof x === "object" && x !== null ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, holes(v, k)])) : x);
  globalThis.fetch = fake(async (url, o) => Response.json(holes(await (await w(url, o)).json())));
  const { trips } = await refresh({ from: { place: "49.8728,8.6303" }, to: { place: "50.0013,8.2589" }, time: "2026-12-24T14:00:00Z" });
  expect(trips.length).toBeGreaterThan(2);
  // but a trip with a missing piece isn't offered: it would end somewhere else
  globalThis.fetch = fake(async (url, o) => { const x = await (await w(url, o)).json() as { itineraries?: { legs: unknown[] }[] }; x.itineraries?.[0].legs.splice(-1, 1, null); return Response.json(x); });
  expect((await refresh({ from: { place: "49.8728,8.6303" }, to: { place: "50.0013,8.2589" }, time: "2026-12-24T14:00:00Z" })).trips.length).toBe(trips.length - 1);
});

test("/api/ahead is an extra: whatever is sent, it never fails", async () => {
  useWorld();
  expect(await ahead({ stopId: "a", to: { place: "50,8" }, goals: [{ stopId: "b", rest: 1 }], end: Date.now() + 1e6, skip: [Object.create(null), { toString: 1, valueOf: 1 }] })).toHaveProperty("here");
});
