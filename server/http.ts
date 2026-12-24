// The web server: which request goes where, and what an error looks like.

import http, { type IncomingMessage, type ServerResponse } from "node:http";
import type { Api, Lang, Problem, Route, Understood } from "../shared/contracts.ts";
import { readJson } from "./body.ts";
import type { Sent } from "./check.ts";
import { config } from "./config.ts";
import { DIST, serveFile } from "./files.ts";
import { allowed, visitorIp } from "./limits.ts";
import { logError } from "./log.ts";
import { msg, pickLang, toldBy, Trouble, UserError } from "./messages.ts";
import { ahead } from "./routes/ahead.ts";
import { ask } from "./routes/ask.ts";
import { departures } from "./routes/departures.ts";
import { detect } from "./routes/detect.ts";
import { key } from "./routes/key.ts";
import { refresh } from "./routes/refresh.ts";
import { split } from "./routes/split.ts";
import { spots } from "./routes/spots.ts";
import { station } from "./routes/station.ts";
import { status } from "./routes/status.ts";
import { suggest } from "./routes/suggest.ts";
import { switchTo } from "./routes/switch.ts";
import { vehicle } from "./routes/vehicle.ts";
import { sendJson, sendText } from "./send.ts";

type Handlers = { [R in Route]: (body: Sent<R>, visitor: string) => Promise<Api[R]["answer"]> };
export const HANDLERS: Handlers = {
  "/api/ask": ask, "/api/key": key, "/api/refresh": refresh, "/api/departures": departures, "/api/switch": switchTo, "/api/status": status, "/api/detect": detect,
  "/api/station": station, "/api/suggest": suggest, "/api/spots": spots, "/api/split": split, "/api/ahead": ahead, "/api/vehicle": vehicle,
};
const isRoute = (path: string): path is Route => Object.hasOwn(HANDLERS, path);

/** What the page gets instead of an answer. */
function problem(e: unknown, lang: Lang): Problem {
  const { understood, noAI, keyRefused, needStart, needTo, justWalk } = toldBy(e);
  return {
    error: e instanceof UserError ? e.message : msg(lang, "trouble"), understood: (understood as Understood | undefined) ?? null,
    ...(noAI ? { noAI } : {}), ...(keyRefused ? { keyRefused } : {}), ...(needStart ? { needStart } : {}), ...(needTo ? { needTo } : {}), ...(justWalk ? { justWalk } : {}),
  };
}

async function answer(req: IncomingMessage, res: ServerResponse, route: Route): Promise<void> {
  const visitor = visitorIp(req), ok = allowed(route, visitor);
  let lang: Lang = "de";
  try {
    const body = await readJson(req);
    lang = pickLang(body.lang);
    if (!ok) return await sendJson(req, res, 429, { error: msg(lang, "tooMany") } satisfies Problem);
    await sendJson(req, res, 200, await HANDLERS[route](body, visitor));
  } catch (e) {
    if (!req.complete) { res.setHeader("connection", "close"); res.on("finish", () => req.destroy()); } // too long: stop the upload
    if (!(e instanceof UserError)) logError(route, e instanceof Trouble ? e.cause : e); // timetable or AI down, or a bug
    await sendJson(req, res, e instanceof UserError ? 400 : 502, problem(e, lang));
  }
}

/** The path of a request, decoded, or null if the address is broken (like "/%"). */
function readPath(req: IncomingMessage): string | null {
  try { return decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname); } catch { return null; }
}

function handle(req: IncomingMessage, res: ServerResponse, dir: string): Promise<void> | void {
  const path = readPath(req), look = req.method === "GET" || req.method === "HEAD";
  if (path == null) return sendText(req, res, 400, "Bad request");
  if (req.method === "POST" && isRoute(path)) return answer(req, res, path);
  if (!look) return sendText(req, res, 405, "Method not allowed");
  if (path === "/config") return sendJson(req, res, 200, { cartoKey: config.map.cartoKey });
  if (path.startsWith("/api/")) return sendText(req, res, 404, "Not found");
  return serveFile(req, res, path, dir);
}

/** dir: the built page. */
export const createServer = (dir = DIST): http.Server => http.createServer((req, res) => {
  Promise.resolve(handle(req, res, dir)).catch((e: unknown) => {
    logError("request", e);
    if (res.headersSent) res.destroy(); else sendText(req, res, 500, "Error");
  });
});
