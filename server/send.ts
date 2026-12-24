// Sending answers: compressed when the browser can, with the headers that keep the page safe.

import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from "node:http";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const TILES = "https://tile.openstreetmap.org https://*.basemaps.cartocdn.com https://tiles.openfreemap.org";
/** What the page may load, and from where: itself, the fonts, the map. */
const POLICY = [
  "default-src 'self'", "script-src 'self'", "worker-src 'self' blob:",
  "style-src 'self' https://fonts.googleapis.com", "style-src-attr 'unsafe-inline'", // positions and colours set by the map and the charts
  "font-src 'self' https://fonts.gstatic.com",
  `img-src 'self' data: blob: ${TILES}`, `connect-src 'self' ${TILES} https://fonts.googleapis.com https://fonts.gstatic.com`,
  "media-src 'self' data: blob:", "manifest-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");
export const SAFE: OutgoingHttpHeaders = {
  "content-security-policy": POLICY,
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin", // OpenStreetMap wants to see which site uses its tiles
  "permissions-policy": "geolocation=(self), microphone=(self), camera=(), payment=(), usb=()",
  "cross-origin-opener-policy": "same-origin",
  ...(process.env.RENDER ? { "strict-transport-security": "max-age=31536000" } : {}), // only where https is certain
};

export type Encoding = "br" | "gzip" | null;
export function encodingFor(req: IncomingMessage): Encoding {
  const wants = String(req.headers["accept-encoding"] ?? "").split(",").map((x) => x.trim().toLowerCase())
    .filter((x) => !/;\s*q=0(\.0*)?$/.test(x)).map((x) => x.split(";")[0]);
  return wants.includes("br") ? "br" : wants.includes("gzip") ? "gzip" : null;
}
const br = promisify(brotliCompress), gz = promisify(gzip);
/** thorough: for files, which are kept. Not more: the best brotli takes seconds on a small host and saves 7 %. */
export const compress = (data: Buffer, how: "br" | "gzip", thorough: boolean): Promise<Buffer> => (how === "br"
  ? br(data, { params: { [constants.BROTLI_PARAM_QUALITY]: thorough ? 9 : 4, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } })
  : gz(data, { level: thorough ? 9 : 6 }));

/** One answer. A HEAD request gets the same headers and no content. */
export function send(req: IncomingMessage, res: ServerResponse, status: number, headers: OutgoingHttpHeaders, body: Buffer | string = ""): void {
  if (res.headersSent || res.destroyed) return;
  res.writeHead(status, { ...SAFE, ...headers, "content-length": Buffer.byteLength(body) }).end(req.method === "HEAD" ? undefined : body);
}
export const sendText = (req: IncomingMessage, res: ServerResponse, status: number, text: string): void =>
  send(req, res, status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }, text);

export async function sendJson(req: IncomingMessage, res: ServerResponse, status: number, data: unknown): Promise<void> {
  const raw = Buffer.from(JSON.stringify(data)), how = raw.length > 1000 ? encodingFor(req) : null;
  const body = how ? await compress(raw, how, false) : raw;
  send(req, res, status, { "content-type": "application/json", "cache-control": "no-store", vary: "accept-encoding", ...(how ? { "content-encoding": how } : {}) }, body);
}
