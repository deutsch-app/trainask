// For the server's tests: a faked outside world. No test asks the real timetable or an AI.

import { forgetVisitors } from "../../server/limits.ts";
import { forgetAll } from "../../server/memory.ts";
import { forgetPlanner } from "../../server/timetable/planner.ts";
import { forgetReadings } from "../../server/understand/understand.ts";

export interface Asked { body: string; headers: Record<string, string>; signal?: AbortSignal }
/** Forgets everything the server remembers. */
export function forget(): void { forgetAll(); forgetPlanner(); forgetReadings(); forgetVisitors(); }
/** A fetch that answers like this, with a server that remembers nothing yet: globalThis.fetch = fake((url) => …) */
export function fake(answer: (url: string, asked: Asked) => unknown): typeof fetch {
  forget();
  return (async (url: string | URL, asked: Asked) => answer(String(url), asked)) as unknown as typeof fetch;
}
