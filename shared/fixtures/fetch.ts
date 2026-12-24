// A server for tests: answers every route from answers.ts, remembers what was asked. Nothing leaves the computer.
//   const server = fakeServer({ "/api/ask": problems.needStart });
//   vi.stubGlobal("fetch", server.fetch);  …  server.calls[0].body

import type { Api, Route } from "../contracts.ts";
import * as good from "./answers.ts";

const GOOD: { [R in Route]: Api[R]["answer"] } = {
  "/api/ask": good.ask, "/api/key": good.key, "/api/refresh": good.refresh, "/api/departures": good.departures, "/api/switch": good.switched, "/api/status": good.status, "/api/detect": good.detect,
  "/api/station": good.station, "/api/suggest": good.suggest, "/api/spots": good.spots, "/api/split": good.splitNone, "/api/ahead": good.aheadNone, "/api/vehicle": good.vehicle,
};
/** no connection at all | an answer that is no JSON | never answers (until the request is given up) */
export type Trouble = "offline" | "garbage" | "silence";
type Reply<R extends Route> = Api[R]["answer"] | good.Failure | Trouble;
export type Replies = { [R in Route]?: Reply<R> | ((body: Api[R]["body"], nth: number) => Reply<R> | Promise<Reply<R>>) };
export interface Call { route: Route; body: Record<string, unknown> }

const isFailure = (x: object): x is good.Failure => "status" in x && "body" in x && typeof x.status === "number";

export function fakeServer(replies: Replies = {}) {
  const calls: Call[] = [];
  const answer = async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const path = new URL(url instanceof Request ? url.url : String(url), "http://localhost").pathname;
    if (path === "/config") return Response.json(good.config);
    if (!Object.hasOwn(GOOD, path)) throw new Error(`the fake server doesn't know ${path}`);
    const route = path as Route, body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ route, body });
    const mine = replies[route] as Reply<Route> | ((body: unknown, nth: number) => Reply<Route> | Promise<Reply<Route>>) | undefined;
    const reply = typeof mine === "function" ? await mine(body, calls.filter((c) => c.route === route).length) : mine ?? GOOD[route];
    if (reply === "offline") throw new TypeError("Failed to fetch");
    if (reply === "garbage") return new Response("<html>502 Bad Gateway</html>", { status: 502 });
    if (reply === "silence") return new Promise((_, stop) => { init?.signal?.addEventListener("abort", () => stop(init.signal?.reason)); });
    return isFailure(reply) ? Response.json(reply.body, { status: reply.status }) : Response.json(structuredClone(reply));
  };
  /** What was asked of one route. */
  const asked = (route: Route) => calls.filter((c) => c.route === route).map((c) => c.body);
  return { fetch: answer, calls, asked };
}
