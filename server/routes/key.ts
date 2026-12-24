// POST /api/key: is the AI key a visitor typed in a working one?

import type { KeyAnswer } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { checkKey } from "../understand/ai.ts";

export async function key(body: check.Sent<"/api/key">): Promise<KeyAnswer> {
  const own = check.userKey(body.aiKey);
  return { key: own ? await checkKey(own) : "refused" };
}
