import { test } from "vitest";
import assert from "node:assert/strict";
import { config } from "../../server/config.ts";
import { createServer } from "../../server/http.ts";
import type { AddressInfo } from "node:net";
import type { AskTrips, KeyAnswer, Problem } from "../../shared/contracts.ts";
import { fake } from "./help.ts";

const GOOD = "gsk_good0000000000000000000000", BAD = "gsk_bad00000000000000000000000", FULL = "gsk_full0000000000000000000000", ODD = "gsk_odd00000000000000000000000";
const trip = { choices: [{ message: { content: '{"from":"Mainz Hbf","to":"Ulm Hbf","day":"tomorrow","clock":"09:00"}' } }] };
const reply = (status: number, data: unknown) => ({ ok: status < 400, status, json: async () => data, text: async () => JSON.stringify(data) });

/** An answer with its status. */
type Post = (path: string, body: object) => Promise<Partial<Problem & KeyAnswer & AskTrips> & { status: number }>;
/**
 * Ask our real server; Groq and the route planner are played here.
 * provider: the app's own AI: "groq" (always out of tokens unless ours = 200) or null
 */
async function withServer({ provider = "groq", ours = 429 }: { provider?: "groq" | null; ours?: number }, run: (post: Post, seen: { asked: string[][]; printed: string[] }) => Promise<void>) {
  const real = globalThis.fetch, was = { ...config.ai }, asked: string[][] = [], printed: string[] = [];
  const logs = (["log", "warn", "error"] as const).map((k) => [k, console[k]] as const);
  for (const [k] of logs) console[k] = (...x) => printed.push(x.join(" "));
  Object.assign(config.ai, { provider, groqKey: "ours", model: "openai/gpt-oss-120b", groqUrl: "http://ai.test/v1/chat/completions" });
  const server = createServer();
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  globalThis.fetch = fake(async (url, o) => {
    if (!String(url).startsWith("http://ai.test")) return reply(200, []); // no place is ever found: the search stops there
    const key = o.headers.Authorization.slice(7), model = o.body ? JSON.parse(o.body).model : "list";
    asked.push([key, model, String(url)]);
    const status = { [ODD]: asked.filter((a) => a[0] === ODD).length > 1 ? 200 : 400, [GOOD]: 200, [BAD]: 401, [FULL]: 429, ours }[key]!;
    return reply(status, status === 200 ? trip : { error: "org_secret" });
  });
  const post = async (path: string, body: object) => { const r = await real(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`, { method: "POST", body: JSON.stringify(body) }); return { status: r.status, ...(await r.json() as object) }; };
  try { return await run(post, { asked, printed }); } finally {
    globalThis.fetch = real; Object.assign(config.ai, was); for (const [k, fn] of logs) console[k] = fn;
    server.close(); server.closeAllConnections();
  }
}

test("a visitor's own key is asked first and answers when the app's AI is out of tokens", () => withServer({}, async (post: Post, { asked, printed }) => {
  const without = await post("/api/ask", { text: "be in Ulm tomorrow at 9 number one", lang: "en" });
  assert.deepEqual([without.status, without.noAI, without.keyRefused], [400, true, undefined]);
  assert.match(without.error!, /AI is not answering/);
  asked.length = 0;
  const mine = await post("/api/ask", { text: "be in Ulm tomorrow at 9 number one", lang: "en", aiKey: GOOD });
  assert.deepEqual(asked.map((a: string[]) => a[0]), [GOOD]);
  assert.equal(mine.noAI, undefined);
  assert.match(mine.error!, /Mainz Hbf/); // it was read; only our pretend map has no such place
  assert.ok(![...printed, JSON.stringify(mine)].some((x) => x.includes(GOOD)), "the key is never printed or sent back");
}));

test("a refused key: the app's own AI answers and the page is told", () => withServer({ ours: 200 }, async (post: Post, { asked, printed }) => {
  const r = await post("/api/ask", { text: "be in Ulm tomorrow at 9 number two", aiKey: BAD });
  assert.deepEqual([asked.map((a: string[]) => a[0]), r.keyRefused, r.noAI], [[BAD, "ours"], true, undefined]);
  assert.ok(!printed.some((x: string) => x.includes(BAD) || x.includes("org_secret")));
}));

test("both used up: an honest message", () => withServer({}, async (post: Post, { asked }) => {
  const r = await post("/api/ask", { text: "be in Ulm tomorrow at 9 number three", aiKey: FULL });
  assert.deepEqual([r.status, r.noAI, r.keyRefused, asked.length], [400, true, undefined, 4]); // two models with each key
}));

test("an app without any AI: a time is never silently lost, the visitor's key works", () => withServer({ provider: null }, async (post: Post, { asked }) => {
  assert.equal((await post("/api/ask", { text: "be in Ulm tomorrow at 9 number four" })).noAI, true);
  assert.equal((await post("/api/ask", { text: "from Blubberstadt to Blubberdorf" })).noAI, true);
  assert.equal((await post("/api/ask", { text: "nach Ulm" })).noAI, undefined); // only the start is missing
  assert.equal(asked.length, 0);
  assert.equal((await post("/api/ask", { text: "be in Ulm tomorrow at 9 number four", aiKey: GOOD })).noAI, undefined);
  assert.equal((await post("/api/ask", { text: "be in Ulm tomorrow at 9 number five", aiKey: BAD })).keyRefused, true);
}));

test("broken JSON with the visitor's key: asked once more before the app's own AI", () => withServer({}, async (post: Post, { asked }) => {
  const r = await post("/api/ask", { text: "be in Ulm tomorrow at 9 number six", aiKey: ODD });
  assert.deepEqual([asked.map((a: string[]) => a[0]), r.noAI], [[ODD, ODD], undefined]);
}));

test("AI down, but only the start is missing: not blamed on the AI", () => withServer({}, async (post: Post) => {
  const r = await post("/api/ask", { text: "Ulm Hbf" });
  assert.deepEqual([r.status, r.noAI], [400, undefined]);
}));

test("checking a key", () => withServer({}, async (post: Post, { asked }) => {
  assert.equal((await post("/api/key", { aiKey: GOOD })).key, "ok");
  assert.equal(asked[0][2], "http://ai.test/v1/models"); // costs no tokens
  assert.equal((await post("/api/key", { aiKey: BAD })).key, "refused");
  asked.length = 0;
  for (const aiKey of [undefined, 5, "sk-ant-123", `${GOOD}\r\nx: y`, `gsk_${"a".repeat(300)}`]) assert.equal((await post("/api/key", { aiKey })).key, "refused");
  assert.equal(asked.length, 0); // nonsense never leaves the server
}));
