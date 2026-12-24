// All settings in one place. They come from the .env file or from the host's environment variables.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Route } from "../shared/contracts.ts";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
type Env = Record<string, string | undefined>;

/** KEY=value lines; spaces around the value and quotes don't belong to it. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=(.*)$/);
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

const GROQ_MODEL = "openai/gpt-oss-120b", CLAUDE_MODEL = "claude-haiku-5-5";

/** Whose address header may be believed: "render", "own" (your proxy) or null (nobody's). */
export type Proxy = "render" | "own" | null;
export const proxyFrom = (e: Env): Proxy => (e.RENDER ? "render" : e.TRUST_PROXY === "1" ? "own" : null);

export interface AiConfig { provider: "groq" | "claude" | null; groqKey: string; anthropicKey: string; model: string; groqUrl: string }
export interface Config {
  port: number; ai: AiConfig; routing: { url: string; userAgent: string }; map: { cartoKey: string };
  proxy: Proxy; statusLookups: number; limits: Record<Route, number>;
}

export function readConfig(env: Env): Config {
  const provider = env.GROQ_API_KEY ? "groq" : env.ANTHROPIC_API_KEY ? "claude" : null;
  const claudes = /^claude/i.test(env.MODEL ?? ""); // MODEL may belong to the other one: .env.example names a Groq model
  const model = env.MODEL && claudes === (provider === "claude") ? env.MODEL : provider === "groq" ? GROQ_MODEL : CLAUDE_MODEL;
  const ask = Number(env.ASK_LIMIT || 30), refresh = Number(env.REFRESH_LIMIT || 150), suggest = Number(env.SUGGEST_LIMIT || 400);
  return {
    port: Number(env.PORT || 3000),

    // Groq if GROQ_API_KEY is set, otherwise Claude if ANTHROPIC_API_KEY is set, otherwise none
    ai: {
      provider, model,
      groqKey: env.GROQ_API_KEY || "",
      anthropicKey: env.ANTHROPIC_API_KEY || "",
      groqUrl: env.GROQ_URL || "https://api.groq.com/openai/v1/chat/completions",
    },

    routing: {
      // Transitous (free, community-run) or your own MOTIS server
      url: (env.TRANSITOUS_URL || "https://api.transitous.org").replace(/\/$/, ""),
      // Transitous asks every app to identify itself with name, version and a contact
      userAgent: env.USER_AGENT || "TrainAsk/2.0 (contact: change-me@example.com)",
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

    // Requests per visitor and hour: protects the AI key and the free timetable service
    limits: {
      "/api/ask": ask,
      "/api/key": ask,             // checking a visitor's own AI key
      "/api/switch": ask,
      "/api/departures": ask * 2,
      "/api/refresh": refresh,
      "/api/detect": refresh,
      "/api/ahead": refresh,       // can you overtake the one you missed?
      "/api/split": refresh,       // is this train divided on the way?
      "/api/status": refresh * 2,  // checked every 30 s during a trip
      "/api/vehicle": refresh * 2, // the live-position popup asks every 15 s
      "/api/station": Number(env.STATION_LIMIT || 400), // the live station asks every 30 s
      "/api/spots": suggest,       // places in the question while typing
      "/api/suggest": suggest,     // station suggestions while typing
    },
  };
}

/** The .env file; what the host has set wins. Tests never see it: no real key in there. */
function withEnvFile(env: Env): Env {
  const file = path.join(ROOT, ".env");
  if (env.VITEST || !fs.existsSync(file)) return env;
  const set = Object.entries(env).filter(([, v]) => v);
  return { ...parseEnv(fs.readFileSync(file, "utf8")), ...Object.fromEntries(set) };
}

export const config: Config = readConfig(withEnvFile(process.env));
