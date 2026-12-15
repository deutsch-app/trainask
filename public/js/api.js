// Talking to our own server (server.js). Every request says which language answers should be in.

import { t, getLang } from "./i18n.js";

async function post(url, body) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, lang: getLang() }) });
  const data = await res.json().catch(() => ({ error: t("err.server") }));
  return { ok: res.ok, data };
}

/** Ask a question. Returns { ok, data } – data.understood is there even when ok is false. */
export const askServer = (body) => post("/api/ask", body);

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

/** Live position of one bus / tram / train. */
export async function vehicleServer(body) {
  const { ok, data } = await post("/api/vehicle", body);
  if (!ok) throw new Error(data.error || t("err.generic"));
  return data;
}

/** Page settings from the server (e.g. map style key). */
export const getConfig = () => fetch("/config").then((r) => r.json()).catch(() => ({}));
