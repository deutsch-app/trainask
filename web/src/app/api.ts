// Talking to our own server. Every request says which language answers should be in, and gives up after a while.

import type { Api, AskAnswer, AskBody, AheadAnswer, AheadBody, ConfigAnswer, Problem, Route, SplitAnswer, SplitBody, SpotsAnswer, SpotsBody, StationBody, StatusRide, StopHint, SuggestBody } from "../../../shared/contracts.ts";
import { getLang, t, type TextKey } from "../core/i18n/index.ts";
import { useSettings } from "./stores/settings.ts";

/** Seconds until a request is given up. The server itself waits 12 s for the timetable, sometimes twice, and for the AI. */
const LIMIT: Record<Route, number> = {
  "/api/ask": 45, "/api/key": 20, "/api/refresh": 30, "/api/departures": 30, "/api/switch": 40, "/api/status": 25, "/api/detect": 30,
  "/api/station": 30, "/api/suggest": 8, "/api/spots": 8, "/api/split": 30, "/api/ahead": 30, "/api/vehicle": 25,
};

/** offline: never reached the server | slow: given up | server: it said no (status) or answered nonsense */
export class ApiError extends Error {
  readonly why: "offline" | "slow" | "server";
  readonly status: number | null;
  constructor(message: string, why: "offline" | "slow" | "server", status: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.why = why;
    this.status = status;
  }
  get offline(): boolean { return this.why === "offline"; }
}
/** What to show for anything that was thrown. */
export const errorText = (e: unknown): string => (e instanceof ApiError ? e.message : t("err.generic"));

export type Reply<T> = { ok: true; status: number; data: T } | { ok: false; status: number; data: Problem };

/** signal: give up earlier (the screen is gone); then the browser's AbortError comes through. */
async function post<R extends Route>(route: R, body: Api[R]["body"], signal?: AbortSignal): Promise<Reply<Api[R]["answer"]>> {
  const limit = new AbortController(), timer = setTimeout(() => limit.abort(), LIMIT[route] * 1000), give = () => limit.abort();
  signal?.addEventListener("abort", give); // by hand: joining two signals is missing on phones from before 2024
  if (signal?.aborted) give();
  const always = { lang: getLang(), ...(useSettings.getState().moreTime ? { moreTime: true } : {}) };
  try {
    const res = await fetch(route, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, ...always }),
      signal: limit.signal,
    });
    const data = await res.json().catch((e: unknown) => { if (limit.signal.aborted) throw e; return null; }) as unknown;
    if (data === null || typeof data !== "object") return { ok: false, status: res.status, data: { error: t("err.server") } };
    return res.ok ? { ok: true, status: res.status, data: data as Api[R]["answer"] } : { ok: false, status: res.status, data: data as Problem };
  } catch (e) {
    if (signal?.aborted) throw e;
    if (limit.signal.aborted) throw new ApiError(t("err.slow"), "slow");
    throw new ApiError(t("err.offline"), "offline"); // never the browser's own "Failed to fetch"
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", give); }
}
/** The answer, or an ApiError with a text to show. */
async function need<R extends Route>(route: R, body: Api[R]["body"], fallback: TextKey, signal?: AbortSignal): Promise<Api[R]["answer"]> {
  const { ok, status, data } = await post(route, body, signal);
  if (!ok) throw new ApiError(data.error || t(fallback), "server", status);
  return data;
}
/** The answer, or `none`: for extras that may be missing. */
async function maybe<R extends Route, T>(route: R, body: Api[R]["body"], none: T, signal?: AbortSignal): Promise<Api[R]["answer"] | T> {
  try { const { ok, data } = await post(route, body, signal); return ok ? data : none; } catch { return none; }
}

export const api = {
  /** Ask a question. Not ok: data.understood may still be there. Throws only without a connection or when it takes too long. */
  ask: (body: Omit<AskBody, "aiKey">, signal?: AbortSignal): Promise<Reply<AskAnswer>> => {
    const { aiKey } = useSettings.getState();
    return post("/api/ask", { ...body, ...(aiKey ? { aiKey } : {}) }, signal);
  },
  /** Is this AI key a working one? unknown: couldn't be checked. */
  async key(aiKey: string): Promise<"ok" | "refused" | "unknown" | "offline"> {
    try {
      const { ok, data } = await post("/api/key", { aiKey });
      return ok && (data.key === "ok" || data.key === "refused") ? data.key : "unknown";
    } catch (e) { return e instanceof ApiError && e.offline ? "offline" : "unknown"; }
  },
  /** Plan the same trip again with fresh live data (no AI). */
  refresh: (body: Api["/api/refresh"]["body"], signal?: AbortSignal) => need("/api/refresh", body, "err.refresh", signal),
  /** "I took another one": departures at a stop … */
  departures: (body: Api["/api/departures"]["body"], signal?: AbortSignal) => need("/api/departures", body, "err.generic", signal),
  /** … then the rest of the trip from the vehicle you picked. */
  switchTo: (body: Api["/api/switch"]["body"], signal?: AbortSignal) => need("/api/switch", body, "err.generic", signal),
  /** Fresh live data for rides you already know: delays, platforms, cancellations. */
  status: (rides: StatusRide[], signal?: AbortSignal) => need("/api/status", { rides }, "err.refresh", signal),
  /** Which bus / tram / train are you in? From your last GPS fixes. */
  detect: (body: Api["/api/detect"]["body"], signal?: AbortSignal) => need("/api/detect", body, "err.generic", signal),
  /** Live position of one bus / tram / train. */
  vehicle: (tripId: string, signal?: AbortSignal) => need("/api/vehicle", { tripId }, "err.generic", signal),
  /** A station's platforms and the trains coming in. ApiError.status 400: the server doesn't know this station. */
  station: (body: StationBody, signal?: AbortSignal) => need("/api/station", body, "err.generic", signal),

  // ---- extras: these never throw ----
  /** Which words of a question are places. */
  spots: (body: SpotsBody, signal?: AbortSignal): Promise<SpotsAnswer | null> => maybe("/api/spots", body, null, signal),
  /** Station suggestions: { text } anywhere, or { lat, lon } for the stops around there. */
  suggest: async (body: SuggestBody, signal?: AbortSignal): Promise<StopHint[]> => (await maybe("/api/suggest", body, null, signal))?.stops ?? [],
  /** Can you overtake the ride you missed? */
  ahead: (body: AheadBody, signal?: AbortSignal): Promise<AheadAnswer> => maybe("/api/ahead", body, { way: null, here: [] }, signal),
  /** Is this train divided on the way? */
  split: async (body: SplitBody, signal?: AbortSignal): Promise<SplitAnswer["split"]> => (await maybe("/api/split", body, null, signal))?.split ?? null,
  /** Page settings from the server (map style key). */
  config: (): Promise<Partial<ConfigAnswer>> => fetch("/config").then((r) => r.json() as Promise<ConfigAnswer>).catch(() => ({})),
};
