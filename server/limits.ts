// A limit per visitor: protects the AI key and the free timetable service when the app is public.

import type { IncomingMessage } from "node:http";
import type { Route } from "../shared/contracts.ts";
import { config, type Proxy } from "./config.ts";

const HOUR = 3600e3;
const hits = new Map<string, number[]>(); // "route|address" -> request times in the last hour; only here, never written down
export function allowed(route: Route, address: string, now = Date.now()): boolean {
  const key = `${route}|${address}`, recent = (hits.get(key) ?? []).filter((t) => now - t < HOUR);
  if (hits.size > 20_000) hits.clear();
  const ok = recent.length < config.limits[route];
  if (ok) recent.push(now);
  hits.set(key, recent);
  return ok;
}
/** For tests. */
export const forgetVisitors = (): void => hits.clear();

/** The visitor's address (see config.proxy). In x-forwarded-for only the LAST entry is the proxy's; the rest can be made up. */
export function visitorIp(req: Pick<IncomingMessage, "headers" | "socket">, proxy: Proxy = config.proxy): string {
  const told = proxy === "render" ? req.headers["cf-connecting-ip"]
    : proxy === "own" ? String(req.headers["x-forwarded-for"] ?? "").split(",").pop() : "";
  return String(told ?? "").trim() || req.socket.remoteAddress || "";
}
