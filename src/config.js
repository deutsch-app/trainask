// All settings in one place. They come from the .env file or from the host's environment variables.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Read KEY=value lines from .env into process.env (without overwriting what's already set). */
function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
loadEnvFile(path.join(ROOT, ".env"));

const env = process.env;

// AI provider: Groq if GROQ_API_KEY is set, otherwise Claude if ANTHROPIC_API_KEY is set, otherwise none.
const provider = env.GROQ_API_KEY ? "groq" : env.ANTHROPIC_API_KEY ? "claude" : null;

/** Whose address header may be believed: "render", "own" (your proxy) or null (nobody's). */
export const proxyFrom = (e) => (e.RENDER ? "render" : e.TRUST_PROXY === "1" ? "own" : null);

export const config = {
  port: Number(env.PORT || 3000),

  ai: {
    provider,
    groqKey: env.GROQ_API_KEY || "",
    anthropicKey: env.ANTHROPIC_API_KEY || "",
    model: env.MODEL || (provider === "groq" ? "openai/gpt-oss-120b" : "claude-haiku-5-5"),
    groqUrl: env.GROQ_URL || "https://api.groq.com/openai/v1/chat/completions",
  },

  routing: {
    // Transitous (free, community-run) or your own MOTIS server
    url: (env.TRANSITOUS_URL || "https://api.transitous.org").replace(/\/$/, ""),
    // Transitous asks every app to identify itself with name, version and a contact
    userAgent: env.USER_AGENT || "TrainAsk/1.0 (contact: change-me@example.com)",
  },

  map: { cartoKey: env.CARTO_KEY || "" },

  // Where the visitor's address is when the app runs behind something else. Anyone can fake these headers,
  // so they are only read when we know who sets them:
  //   Render: Cloudflare sets cf-connecting-ip and refuses requests that bring their own
  //           (https://render.com/articles/host-pocketbase-on-render)
  //   TRUST_PROXY=1: your own proxy (nginx …) adds the address at the end of x-forwarded-for
  proxy: proxyFrom(env),

  // Vehicles one visitor may have looked up per hour through /api/status (a trip with 3 rides needs about 360)
  statusLookups: Number(env.STATUS_LOOKUPS || 600),

  // Requests per visitor per hour – protects your AI key and the free route planner
  limits: {
    "/api/ask": Number(env.ASK_LIMIT || 30),
    "/api/key": Number(env.ASK_LIMIT || 30),                 // checking a visitor's own AI key
    "/api/refresh": Number(env.REFRESH_LIMIT || 150),
    "/api/departures": Number(env.ASK_LIMIT || 30) * 2,
    "/api/switch": Number(env.ASK_LIMIT || 30),
    "/api/status": Number(env.REFRESH_LIMIT || 150) * 2,  // checked every 30 s during a trip
    "/api/detect": Number(env.REFRESH_LIMIT || 150),
    "/api/station": Number(env.STATION_LIMIT || 400),          // the live station refreshes every 30 s
    "/api/spots": Number(env.SUGGEST_LIMIT || 400),            // places in the question while typing
    "/api/suggest": Number(env.SUGGEST_LIMIT || 400),          // station suggestions while typing
    "/api/ahead": Number(env.REFRESH_LIMIT || 150),        // can you overtake the one you missed?
    "/api/split": Number(env.REFRESH_LIMIT || 150),        // is this train divided on the way?
    "/api/vehicle": Number(env.REFRESH_LIMIT || 150) * 2, // the live-position popup updates every 20 s
  },
};
