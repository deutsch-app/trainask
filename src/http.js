// The web server: API routes, the page's files, and a limit per visitor.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { config, ROOT } from "./config.js";
import { handleAsk, handleRefresh } from "./handlers.js";
import { handleDepartures, handleSwitch } from "./switch.js";
import { handleVehicle } from "./vehicle.js";

const PUBLIC = path.join(ROOT, "public");
const API = { "/api/ask": handleAsk, "/api/refresh": handleRefresh, "/api/departures": handleDepartures, "/api/switch": handleSwitch, "/api/vehicle": handleVehicle };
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
const visitorIp = (req) => String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > MAX_BODY) { reject(new Error("Request too large.")); req.destroy(); }
    });
    req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch { reject(new Error("Bad request.")); } });
  });
}

async function handleApi(req, res, route) {
  if (!allowed(route, visitorIp(req))) {
    return sendJson(res, 429, { error: "Zu viele Anfragen – bitte warte ein paar Minuten. / Too many requests – please wait a few minutes." });
  }
  try {
    sendJson(res, 200, await API[route](await readJson(req)));
  } catch (e) {
    sendJson(res, 400, { error: e.message, understood: e.understood || null });
  }
}

/** Serve a file from public/ (never anything outside it). */
function serveFile(res, urlPath) {
  const file = path.normalize(path.join(PUBLIC, urlPath === "/" ? "index.html" : decodeURIComponent(urlPath)));
  if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return res.writeHead(404).end("Not found");
  }
  const headers = { "content-type": TYPES[path.extname(file)] || "application/octet-stream" };
  if (urlPath === "/sw.js") headers["cache-control"] = "no-cache"; // so app updates are picked up right away
  res.writeHead(200, headers);
  fs.createReadStream(file).pipe(res);
}

export function startServer(port) {
  http.createServer((req, res) => {
    const route = new URL(req.url, "http://x").pathname;
    if (req.method === "POST" && API[route]) return handleApi(req, res, route);
    if (req.method === "GET" && route === "/config") return sendJson(res, 200, { cartoKey: config.map.cartoKey });
    if (req.method === "GET") return serveFile(res, route);
    res.writeHead(405).end();
  }).listen(port, () => {
    console.log(`TrainAsk running on http://localhost:${port}`);
    console.log(config.ai.provider
      ? `AI on: ${config.ai.provider} (${config.ai.model})`
      : "AI off – add GROQ_API_KEY to .env for full plain-language questions");
  });
}
