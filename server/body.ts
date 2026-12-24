// Reading what the page sends.

import type { IncomingMessage } from "node:http";
import { StringDecoder } from "node:string_decoder";
import type { Lang } from "../shared/contracts.ts";
import { msg, UserError } from "./messages.ts";

const MAX = 20_000; // letters

/** The language of a request we couldn't read: from what came through, else the browser's, else German. */
function langOf(req: IncomingMessage, raw: string): Lang {
  const said = raw.match(/"lang"\s*:\s*"(de|en)"/)?.[1] ?? String(req.headers["accept-language"] ?? "de").trim().slice(0, 2).toLowerCase();
  return said === "en" ? "en" : "de";
}

/** The request as an object; what is in it is checked later. */
export function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const decoder = new StringDecoder("utf8"); // an umlaut can be split between two pieces
    let raw = "", refused = false;
    const add = (piece: string) => {
      if (refused) return;
      raw += piece;
      if (raw.length > MAX) { refused = true; reject(new UserError(msg(langOf(req, raw), "tooLarge"))); }
    };
    req.on("data", (chunk: Buffer) => add(decoder.write(chunk)));
    req.on("error", reject);
    req.on("end", () => {
      add(decoder.end());
      try {
        const body: unknown = JSON.parse(raw || "{}");
        resolve(typeof body === "object" && body !== null ? body as Record<string, unknown> : {});
      } catch { reject(new UserError(msg(langOf(req, raw), "badRequest"))); }
    });
  });
}
