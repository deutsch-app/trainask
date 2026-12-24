import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createServer } from "./index.ts";

const server = createServer();
let base = "";
beforeAll(() => new Promise<void>((done) => { server.listen(0, "127.0.0.1", () => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; done(); }); }));
afterAll(() => { server.close(); });

test("the API answers behind the new front, without asking the timetable", async () => {
  const post = (route: string, body: object) => fetch(base + route, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  expect(await (await fetch(`${base}/config`)).json()).toHaveProperty("cartoKey");
  expect((await post("/api/ask", { text: "", lang: "de" })).status).toBe(400);
  expect((await post("/api/nothing", {})).ok).toBe(false);
});
test("nothing outside dist/ is handed out", async () => {
  for (const path of ["/package.json", "/..%2fpackage.json", "/%2e%2e/.env", "/.vite/manifest.json", "/server/index.ts", "/%"]) expect((await fetch(base + path)).status, path).toBe(404);
});
