import { expect, test, vi } from "vitest";
import { ask, problems, station } from "../../../shared/fixtures/answers.ts";
import { fakeServer, type Replies } from "../../../shared/fixtures/fetch.ts";
import { setLang, t } from "../core/i18n/index.ts";
import { api, ApiError, errorText } from "./api.ts";
import { rereadSettings, setSetting } from "./stores/settings.ts";

const serve = (replies: Replies = {}) => { rereadSettings(); const server = fakeServer(replies); vi.stubGlobal("fetch", server.fetch); return server; };
const failed = (p: Promise<unknown>) => p.then(() => null, (e: unknown) => e as ApiError);
const at = { name: "A", place: "50,8" };

test("every request says the language, and 'more time' only when it is on; the key goes only where it is needed", async () => {
  const server = serve();
  await api.refresh({ from: at, to: at });
  setLang("en"); setSetting("moreTime", true); setSetting("aiKey", "test-key");
  await api.ask({ text: "to Mainz" });
  await api.suggest({ text: "Mai" });
  expect(server.calls.map((c) => c.body)).toEqual([
    { from: at, to: at, lang: "de" }, { text: "to Mainz", aiKey: "test-key", lang: "en", moreTime: true }, { text: "Mai", lang: "en", moreTime: true },
  ]);
});

test("a question that can't be answered: no error, the reason is there", async () => {
  serve({ "/api/ask": problems.needStart });
  const reply = await api.ask({ text: "nach Mainz" });
  expect([reply.ok, reply.status, !reply.ok && reply.data.needStart]).toEqual([false, 400, true]);
});

test("no connection, nonsense, a refusal: each with a text people understand", async () => {
  serve({ "/api/status": "offline", "/api/refresh": "garbage", "/api/station": problems.tooMany, "/api/vehicle": { status: 502, body: { error: "" } } });
  expect(await failed(api.status([]))).toMatchObject({ offline: true, why: "offline", message: t("err.offline") });
  expect(await failed(api.refresh({ from: at, to: at }))).toMatchObject({ why: "server", status: 502, message: t("err.server") });
  expect(await failed(api.station({ stopId: "x", kind: "rail" }))).toMatchObject({ status: 429, message: problems.tooMany.body.error });
  expect(await failed(api.vehicle("x"))).toMatchObject({ message: t("err.generic") });
  expect(errorText(new TypeError("x is undefined"))).toBe(t("err.generic"));
});

test("a server that never answers: given up, and said so (old bug: it waited for ever)", async () => {
  vi.useFakeTimers();
  try {
    serve({ "/api/ask": "silence", "/api/suggest": "silence" });
    const waiting = failed(api.ask({ text: "x" })), extra = api.suggest({ text: "Mai" });
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await extra).toEqual([]);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(await waiting).toMatchObject({ why: "slow", offline: false, message: t("err.slow") });
  } finally { vi.useRealTimers(); }
});

test("given up by the screen itself: that isn't 'no connection'", async () => {
  serve({ "/api/station": "silence" });
  const stop = new AbortController(), waiting = failed(api.station({ stopId: "x", kind: "rail" }, stop.signal));
  stop.abort();
  expect((await waiting)?.name).toBe("AbortError");
});

test("extras never throw", async () => {
  serve({ "/api/spots": "offline", "/api/suggest": problems.down, "/api/ahead": "garbage", "/api/split": "offline" });
  const split = { tripId: "a", fromStopId: "b", toStopId: "c", toName: "d", depPlanned: "", mode: "RAIL" as const };
  expect([await api.spots({ text: "x" }), await api.suggest({}), await api.ahead({ stopId: "a", goals: [], end: "", to: at }), await api.split(split)]).toEqual([null, [], { way: null, here: [] }, null]);
});

test("the AI key: working, refused, not known, offline", async () => {
  const say = async (r: Replies["/api/key"]) => { serve({ "/api/key": r }); return api.key("test-key"); };
  expect([await say({ key: "ok" }), await say({ key: "refused" }), await say({ key: "unknown" }), await say(problems.tooMany), await say("garbage"), await say("offline")]).toEqual(["ok", "refused", "unknown", "unknown", "unknown", "offline"]);
});

test("good answers come through as they are", async () => {
  serve();
  expect(await api.station({ name: "Darmstadt", kind: "rail" })).toEqual(station);
  expect((await api.ask({ text: "x" })).data).toEqual(ask);
  expect(await api.config()).toEqual({ cartoKey: "" });
});
