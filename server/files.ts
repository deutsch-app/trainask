// The page's files from dist/, never anything outside it.

import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { ROOT } from "./config.ts";
import { compress, encodingFor, send, sendText, type Encoding } from "./send.ts";

export const DIST = path.join(ROOT, "dist");
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8",
  ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2",
};
const TEXT = new Set([".html", ".css", ".js", ".json", ".webmanifest", ".svg", ".txt"]);

interface Kept { changed: number; data: Buffer; etag: string; packed: Map<Encoding, Promise<Buffer>> }
const kept = new Map<string, Kept>(); // a few MB: the whole page, read and compressed once

/** The file behind an address, or null. No hidden files, nothing outside `dir`. */
export function fileFor(name: string, dir: string): string | null {
  if (name.includes("\0") || name.split(/[\\/]/).some((part) => part.startsWith("."))) return null;
  const file = path.join(dir, name === "/" ? "index.html" : name);
  return file.startsWith(dir + path.sep) ? file : null;
}

async function load(file: string): Promise<Kept | null> {
  const stat = await fs.stat(file).catch(() => null);
  if (!stat?.isFile()) return null;
  const known = kept.get(file);
  if (known?.changed === stat.mtimeMs) return known;
  const data = await fs.readFile(file), etag = `"${createHash("sha256").update(data).digest("base64url").slice(0, 22)}"`;
  const fresh: Kept = { changed: stat.mtimeMs, data, etag, packed: new Map() };
  kept.set(file, fresh);
  return fresh;
}

export async function serveFile(req: IncomingMessage, res: ServerResponse, name: string, dir: string): Promise<void> {
  const file = fileFor(name, dir), found = file && await load(file);
  if (!found) return sendText(req, res, 404, "Not found");
  const type = path.extname(file), how = TEXT.has(type) && found.data.length > 500 ? encodingFor(req) : null;
  const etag = how ? found.etag.replace(/"$/, `-${how}"`) : found.etag;
  const headers = {
    "content-type": TYPES[type] ?? "application/octet-stream", etag,
    // files in assets/ have their content in the name: they never change. The others are asked about each time, which costs nothing if they are the same
    "cache-control": file.startsWith(path.join(dir, "assets") + path.sep) ? "public, max-age=31536000, immutable" : "no-cache",
    ...(TEXT.has(type) ? { vary: "accept-encoding" } : {}),
  };
  const has = String(req.headers["if-none-match"] ?? "").split(",").map((x) => x.trim().replace(/^W\//, ""));
  if (has.includes(etag)) return void res.writeHead(304, headers).end();
  if (!how) return send(req, res, 200, headers, found.data);
  let packed = found.packed.get(how);
  if (!packed) found.packed.set(how, packed = compress(found.data, how, true));
  send(req, res, 200, { ...headers, "content-encoding": how }, await packed);
}
