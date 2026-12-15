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

  // Requests per visitor per hour – protects your AI key and the free route planner
  limits: {
    "/api/ask": Number(env.ASK_LIMIT || 30),
    "/api/refresh": Number(env.REFRESH_LIMIT || 150),
    "/api/departures": Number(env.ASK_LIMIT || 30) * 2,
    "/api/switch": Number(env.ASK_LIMIT || 30),
    "/api/vehicle": Number(env.REFRESH_LIMIT || 150) * 2, // the live-position popup updates every 20 s
  },
};
