// The server. For now a thin front: the API is still the old one in src/ (untouched), the page is the built one in dist/.
// The server department replaces the old part file by file (docs/rebuild/ARCHITECTURE.md, "Folders").

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as oldServer } from "../src/http.js";
import { config } from "../src/config.js";

const DIST = fileURLToPath(new URL("../dist", import.meta.url));
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2",
};

/** A file from dist/, never anything outside it. */
function fileFor(url: string): string | null {
  let name: string;
  try { name = decodeURIComponent(new URL(url, "http://x").pathname); } catch { return null; }
  const file = path.join(DIST, name === "/" ? "index.html" : name);
  return file.startsWith(DIST + path.sep) && !file.includes(`${path.sep}.vite${path.sep}`) && fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? file : null;
}

export function createServer(): http.Server {
  const api = oldServer();
  return http.createServer((req, res) => {
    const url = req.url ?? "/";
    if (url.startsWith("/api/") || url.startsWith("/config") || (req.method !== "GET" && req.method !== "HEAD")) return void api.emit("request", req, res);
    const file = fileFor(url);
    if (!file) return void res.writeHead(404).end("Not found");
    // files in assets/ have their content in the name: they never change
    const keep = file.startsWith(path.join(DIST, "assets") + path.sep) ? "public, max-age=31536000, immutable" : "no-cache";
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "cache-control": keep });
    if (req.method === "HEAD") return void res.end();
    fs.createReadStream(file).pipe(res);
  });
}

if (import.meta.main) createServer().listen(config.port, () => console.log(`TrainAsk running on http://localhost:${config.port}`));
