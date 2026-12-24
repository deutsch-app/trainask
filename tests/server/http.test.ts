// The page's files, their headers and compression.

import fs from "node:fs";
import net from "node:net";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import http from "node:http";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createServer } from "../../server/http.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trainask-files-")), dist = path.join(dir, "dist");
const PAGE = `<!DOCTYPE html>${"<p>Zug</p>".repeat(200)}`, SCRIPT = "export const a = 1;\n".repeat(100);
const write = (name: string, data: string | Buffer) => { fs.mkdirSync(path.dirname(path.join(dist, name)), { recursive: true }); fs.writeFileSync(path.join(dist, name), data); };
write("index.html", PAGE); write("assets/index-abc.js", SCRIPT); write("sw.js", SCRIPT); write("icons/icon.png", Buffer.alloc(3000, 7)); write("manifest.webmanifest", "{}"); write(".vite/manifest.json", "{}"); write(".env", "KEY=1");
fs.writeFileSync(path.join(dir, "secret.txt"), "secret");
fs.mkdirSync(path.join(dir, "dist-old")); fs.writeFileSync(path.join(dir, "dist-old", "x.txt"), "secret");

const server = createServer(dist);
let port = 0;
beforeAll(() => new Promise<void>((done) => { server.listen(0, "127.0.0.1", () => { port = (server.address() as AddressInfo).port; done(); }); }));
afterAll(() => { server.close(); server.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });

/** Without the help of fetch(): it unpacks and tidies addresses. */
const get = (address: string, headers: Record<string, string> = {}, method = "GET") => new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((done, fail) => {
  http.request({ port, host: "127.0.0.1", path: address, method, headers }, (res) => {
    const parts: Buffer[] = [];
    res.on("data", (d: Buffer) => parts.push(d)).on("end", () => done({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(parts) }));
  }).on("error", fail).end();
});

test("the page, compressed as the browser likes it", async () => {
  const br = await get("/", { "accept-encoding": "gzip, deflate, br" }), gz = await get("/?q=nach%20Mainz", { "accept-encoding": "gzip, br;q=0" }), no = await get("/");
  expect([br.headers["content-encoding"], gz.headers["content-encoding"], no.headers["content-encoding"]]).toEqual(["br", "gzip", undefined]);
  expect([brotliDecompressSync(br.body).toString(), gunzipSync(gz.body).toString(), no.body.toString()]).toEqual([PAGE, PAGE, PAGE]);
  expect(br.body.length).toBeLessThan(PAGE.length / 5);
  expect(br.headers).toMatchObject({ "content-type": "text/html; charset=utf-8", vary: "accept-encoding", "cache-control": "no-cache", "content-length": String(br.body.length) });
  expect((await get("/icons/icon.png", { "accept-encoding": "br" })).headers["content-encoding"]).toBeUndefined();
});

test("files that never change are kept for a year, the others are asked about, which costs nothing", async () => {
  expect((await get("/assets/index-abc.js")).headers["cache-control"]).toBe("public, max-age=31536000, immutable");
  for (const name of ["/", "/sw.js", "/manifest.webmanifest", "/icons/icon.png"]) {
    const first = await get(name, { "accept-encoding": "br" });
    expect(first.headers["cache-control"], name).toBe("no-cache");
    const again = await get(name, { "accept-encoding": "br", "if-none-match": `"x", W/${first.headers.etag}` });
    expect([again.status, again.body.length], name).toEqual([304, 0]);
  }
  const before = await get("/sw.js");
  write("sw.js", `${SCRIPT}// new`);
  fs.utimesSync(path.join(dist, "sw.js"), new Date(), new Date(Date.now() + 5000));
  const after = await get("/sw.js", { "if-none-match": before.headers.etag! });
  expect([after.status, after.body.toString().endsWith("// new")]).toEqual([200, true]);
});

test("nothing outside the page's folder, and nothing hidden", async () => {
  for (const name of ["/secret.txt", "/..%2fsecret.txt", "/%2e%2e/secret.txt", "/..%5csecret.txt", "/..%2fdist-old%2fx.txt", "/.env", "/.vite/manifest.json", "/assets", "/assets/", "/nothing.js", "/%00", "/index.html%00.png", "/server/index.ts", "/C:/Windows/win.ini", "/config/x"])
    expect((await get(name)).status, name).toBe(404);
  expect((await get("/api/ask")).status).toBe(404);
  expect((await get("/api/nothing", {}, "POST")).status).toBe(405);
  expect((await get("/", {}, "DELETE")).status).toBe(405);
  expect((await get("/__proto__", {}, "POST")).status).toBe(405);
  expect((await get("/")).status).toBe(200); // still running
});

test("HEAD: the headers of GET", async () => {
  const a = await get("/", { "accept-encoding": "br" }), b = await get("/", { "accept-encoding": "br" }, "HEAD");
  expect([b.status, b.body.length, b.headers["content-length"], b.headers.etag]).toEqual([200, 0, a.headers["content-length"], a.headers.etag]);
});

test("the security headers are on every answer", async () => {
  for (const r of [await get("/"), await get("/nothing"), await get("/config"), await get("/%"), await get("/api/ask", {}, "POST")]) {
    expect(r.headers).toMatchObject({ "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin" });
    const policy = String(r.headers["content-security-policy"]);
    expect(policy).toContain("script-src 'self';");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline|\*;| \* /);
  }
  expect((await get("/config")).headers["cache-control"]).toBe("no-store");
});

test("a visitor who hangs up in the middle doesn't hurt anybody", async () => {
  await new Promise<void>((done) => { const s = net.connect(port, "127.0.0.1", () => { s.write("POST /api/ask HTTP/1.1\r\nHost: x\r\nContent-Length: 500\r\n\r\n{\"te"); setTimeout(() => { s.destroy(); done(); }, 30); }); });
  await new Promise((r) => setTimeout(r, 50));
  expect((await get("/")).status).toBe(200);
});
