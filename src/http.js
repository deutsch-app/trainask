// The web server: API routes, the page's files, and a limit per visitor.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { config, ROOT } from "./config.js";
import { handleAsk, handleRefresh, handleKey } from "./handlers.js";
import { handleDepartures, handleSwitch } from "./switch.js";
import { handleVehicle } from "./vehicle.js";
import { handleStatus } from "./status.js";
import { handleDetect } from "./detect.js";
import { handleStation } from "./station.js";
import { handleSuggest } from "./suggest.js";
import { handleSpots } from "./spots.js";
import { handleSplit } from "./split.js";
import { handleAhead } from "./ahead.js";
import { msg, pickLang, UserError } from "./i18n.js";

const PUBLIC = path.join(ROOT, "public");
const API = { "/api/ask": handleAsk, "/api/key": handleKey, "/api/refresh": handleRefresh, "/api/departures": handleDepartures, "/api/switch": handleSwitch, "/api/vehicle": handleVehicle,
  "/api/status": handleStatus, "/api/detect": handleDetect, "/api/station": handleStation, "/api/suggest": handleSuggest, "/api/spots": handleSpots, "/api/split": handleSplit, "/api/ahead": handleAhead };
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json",
  ".webmanifest": "application/manifest+json" };
const MAX_BODY = 20_000; // bytes

const sendJson = (res, status, data) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));

// ---- limit per visitor (protects your AI key and the free route planner when the app is public) ----
const hits = new Map(); // "route|ip" -> request times in the last hour
function allowed(route, ip) {
  const now = Date.now();
  const key = `${route}|${ip}`;
  const recent = (hits.get(key) || []).filter((t) => now - t < 3600e3);
  if (hits.size > 20_000) hits.clear();
  const ok = recent.length < config.limits[route];
  if (ok) recent.push(now);
  hits.set(key, recent);
  return ok;
}
/** The visitor's address (see config.proxy). In x-forwarded-for only the LAST entry is the proxy's; the rest can be made up. */
export function visitorIp(req, proxy = config.proxy) {
  const told = proxy === "render" ? req.headers["cf-connecting-ip"]
    : proxy === "own" ? String(req.headers["x-forwarded-for"] || "").split(",").pop() : "";
  return String(told || "").trim() || req.socket.remoteAddress || "";
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      if (raw.length > MAX_BODY) return; // already refused
      raw += chunk;
      if (raw.length > MAX_BODY) reject(new UserError("Request too large."));
    });
    req.on("error", reject);
    req.on("end", () => { try { resolve(JSON.parse(raw || "{}") || {}); } catch { reject(new UserError("Bad request.")); } });
  });
}

/** What the page should know about the AI, see handleAsk. */
const about = (e) => ({ ...(e.noAI ? { noAI: true } : {}), ...(e.keyRefused ? { keyRefused: true } : {}), ...(e.needStart ? { needStart: true } : {}), ...(e.needTo ? { needTo: true } : {}), ...(e.justWalk ? { justWalk: e.justWalk } : {}) });

async function handleApi(req, res, route) {
  const visitor = visitorIp(req);
  const ok = allowed(route, visitor);
  let lang;
  try {
    const body = await readJson(req);
    lang = pickLang(body.lang);
    if (!ok) return sendJson(res, 429, { error: msg(lang, "tooMany") });
    sendJson(res, 200, await API[route](body, visitor));
  } catch (e) {
    if (!req.complete) { res.setHeader("connection", "close"); res.on("finish", () => req.destroy()); } // too large: stop the upload
    if (e instanceof UserError) return sendJson(res, 400, { error: e.message, understood: e.understood || null, ...about(e) });
    console.error(`${route}: ${e.message}`); // planner or AI down, or a bug: details stay on the server
    sendJson(res, 502, { error: msg(lang, "trouble"), understood: e.understood || null, ...about(e) });
  }
}

/** The path of a request, decoded – or null if the address is broken (like "/%"). */
function readPath(req) {
  try { return decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { return null; }
}

/** Serve a file from public/ (never anything outside it). */
function serveFile(res, urlPath) {
  const file = path.normalize(path.join(PUBLIC, urlPath === "/" ? "index.html" : urlPath));
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return res.writeHead(404).end("Not found");
  }
  const headers = { "content-type": TYPES[path.extname(file)] || "application/octet-stream" };
  if (urlPath === "/sw.js") headers["cache-control"] = "no-cache"; // so app updates are picked up right away
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

export const createServer = () => http.createServer((req, res) => {
    const route = readPath(req);
    if (route == null) return res.writeHead(400).end("Bad request");
    if (req.method === "POST" && API[route]) return handleApi(req, res, route);
    if (req.method === "GET" && route === "/config") return sendJson(res, 200, { cartoKey: config.map.cartoKey });
    if (req.method === "GET") return serveFile(res, route);
    res.writeHead(405).end();
  });

export function startServer(port) {
  createServer().listen(port, () => {
    console.log(`TrainAsk running on http://localhost:${port}`);
    console.log(config.ai.provider
      ? `AI on: ${config.ai.provider} (${config.ai.model})`
      : "AI off – add GROQ_API_KEY to .env for full plain-language questions");
  });
}
