// Talking to our own server (server.js). Every request says which language answers should be in.

import { t, getLang } from "./i18n.js";
import { state } from "./state.js";

async function post(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, lang: getLang(), ...(state.moreTime ? { moreTime: true } : {}) }) }).catch(() => null);
  if (!res) throw Object.assign(new Error(t("err.offline")), { offline: true }); // never the browser's own "Failed to fetch"
  const data = await res.json().catch(() => ({ error: t("err.server") }));
  return { ok: res.ok, status: res.status, data };
}

/** Ask a question. Returns { ok, data } – data.understood is there even when ok is false. */
export const askServer = (body) => post("/api/ask", { ...body, ...(state.aiKey ? { aiKey: state.aiKey } : {}) });

/** Is this AI key a working one? "ok" | "refused" | "unknown" (couldn't be checked) | "offline". */
export async function keyServer(aiKey) {
  try {
    const { ok, data } = await post("/api/key", { aiKey });
    return ok && ["ok", "refused"].includes(data.key) ? data.key : "unknown";
  } catch { return "offline"; }
}

/** Plan the same trip again with fresh live data (no AI). */
export async function refreshServer(body) {
  const { ok, data } = await post("/api/refresh", body);
  if (!ok) throw new Error(data.error || t("err.refresh"));
  return data;
}

/** "I took another one": departures at a stop, then the rest of the trip from the vehicle you picked. */
export async function departuresServer(body) {
  const { ok, data } = await post("/api/departures", body);
  if (!ok) throw new Error(data.error || t("err.generic"));
  return data;
}
export async function switchServer(body) {
  const { ok, data } = await post("/api/switch", body);
  if (!ok) throw new Error(data.error || t("err.generic"));
  return data;
}

/** A station's platforms and the trains coming in. body: { stopId } | { lat, lon } | { name }, and kind "rail" | "road". */
export async function stationServer(body) {
  const { ok, status, data } = await post("/api/station", body);
  if (!ok) throw Object.assign(new Error(data.error || t("err.generic")), { status });
  return data;
}

/** Which words of a question are places: { marks: [[start, end]], read: the name without mistakes | null }. Never throws. */
export async function spotsServer(body) {
  try { const { ok, data } = await post("/api/spots", body); return ok ? data : null; } catch { return null; }
}

/** Station suggestions: { text } anywhere, or { lat, lon } for the stops around there. Never throws: no suggestions is fine. */
export async function suggestServer(body) {
  try { const { ok, data } = await post("/api/suggest", body); return ok ? data.stops || [] : []; } catch { return []; }
}

/** Fresh live data for rides you already know: delays, platforms, cancellations. */
export async function statusServer(rides) {
  const { ok, data } = await post("/api/status", { rides });
  if (!ok) throw new Error(data.error || t("err.refresh"));
  return data;
}

/** Can you overtake the ride you missed? { way: trip | null, here: [departure] }. Never throws. */
export async function aheadServer(body) {
  try { const { ok, data } = await post("/api/ahead", body); return ok ? data : { way: null, here: [] }; } catch { return { way: null, here: [] }; }
}

/** Is this train divided on the way? { at, to, others } or null. Never throws. */
export async function splitServer(ride) {
  try { const { ok, data } = await post("/api/split", ride); return ok ? data.split || null : null; } catch { return null; }
}

/** Which bus / tram / train are you in? From your last GPS fixes. */
export async function detectServer(body) {
  const { ok, data } = await post("/api/detect", body);
  if (!ok) throw new Error(data.error || t("err.generic"));
  return data;
}

/** Live position of one bus / tram / train. */
export async function vehicleServer(body) {
  const { ok, data } = await post("/api/vehicle", body);
  if (!ok) throw new Error(data.error || t("err.generic"));
  return data;
}

/** Page settings from the server (e.g. map style key). */
export const getConfig = () => fetch("/config").then((r) => r.json()).catch(() => ({}));
