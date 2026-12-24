// Talking to the AI (Groq or Claude). Used only to understand questions, never for live updates or summaries.
//
// Visitors can bring their own Groq key. It is asked first and the app's own key is the reserve.
// A visitor's key is only passed on to Groq: it is never saved, remembered or printed here.

import { config } from "../config.ts";
import { log } from "../log.ts";

const { ai } = config;

const PATIENCE = 9000; // ms to wait for one answer: a silent AI must not hold up the search
// Used when the configured Groq model has been retired (Groq removes old models from time to time).
const GROQ_FALLBACK_MODEL = "openai/gpt-oss-120b";
// Groq counts questions per minute for each model: when one is busy, the other still answers.
const GROQ_SECOND_MODEL = "openai/gpt-oss-20b";
const ANSWER = 160, THINKING = 1500; // tokens at most; models that think first need room for that too

/** Who asks. report.keyRefused: Groq doesn't accept their key; report.noAI: the AI was needed but gave no answer. */
export interface Who { userKey?: string | null; report?: { keyRefused?: true; noAI?: true } }

/** What the AI answers with, as far as it keeps to the form: any field may be missing or of another kind. */
export interface AiTrip {
  from?: unknown; to?: unknown; day?: unknown; clock?: unknown; time?: unknown; arriveBy?: unknown; lateOk?: unknown; early?: unknown; prefer?: unknown; dticket?: unknown;
  destination?: unknown; dest?: unknown; origin?: unknown;
}
export interface AiAnswer extends AiTrip { trips?: AiTrip[] }

/** Only the status: the text of the answer may name an account or repeat the question. */
class AiError extends Error {
  readonly status: number;
  constructor(status: number) { super(`AI error ${status}`); this.name = "AiError"; this.status = status; }
}
const statusOf = (e: unknown) => (e instanceof AiError ? e.status : null);

/** Is there any AI to ask? */
export const hasAI = (userKey?: string | null): boolean => !!(userKey || ai.provider);

/** Now and then the AI writes broken JSON (error 400): once more. */
const twice = (ask: () => Promise<string>) => ask().catch((e: unknown) => { if (statusOf(e) === 400) return ask(); throw e; });

/** Send one prompt, get the text back. */
async function askAI(prompt: string, { userKey, report = {} }: Who): Promise<string> {
  if (userKey) {
    try { return await twice(() => askGroq(prompt, userKey, ai.provider === "groq" ? ai.model : GROQ_FALLBACK_MODEL)); } catch (e) {
      if (statusOf(e) === 401) report.keyRefused = true;
      log("a visitor's own AI key didn't work", { status: statusOf(e) });
      if (!ai.provider) throw e;
    }
  }
  return twice(() => (ai.provider === "groq" ? askGroq(prompt, ai.groqKey, ai.model) : askClaude(prompt)));
}

async function askGroq(prompt: string, key: string, model: string): Promise<string> {
  let res = await groqRequest(key, model, prompt);
  if (res.status === 429 && model !== GROQ_SECOND_MODEL) res = await groqRequest(key, GROQ_SECOND_MODEL, prompt);
  if (res.status === 404 && model !== GROQ_FALLBACK_MODEL) {
    if (!(await res.text()).includes("model_not_found")) throw new AiError(404);
    log("this AI model is gone, using the standard one: update MODEL");
    if (key === ai.groqKey) ai.model = GROQ_FALLBACK_MODEL;
    return askGroq(prompt, key, GROQ_FALLBACK_MODEL);
  }
  if (!res.ok) throw new AiError(res.status);
  const data = await res.json() as { usage?: { total_tokens?: number }; choices?: { message?: { content?: string } }[] };
  log("AI", { tokens: data.usage?.total_tokens ?? null });
  return data.choices?.[0]?.message?.content || "";
}

function groqRequest(key: string, model: string, prompt: string): Promise<Response> {
  return fetch(ai.groqUrl, {
    method: "POST",
    signal: AbortSignal.timeout(PATIENCE),
    headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [{ role: "user", content: prompt }],
      ...(model.includes("gpt-oss") ? { max_completion_tokens: ANSWER + THINKING, reasoning_effort: "low", include_reasoning: false } : { max_tokens: ANSWER }), // gpt-oss thinks first: keep it short
      response_format: { type: "json_object" },
    }),
  });
}

async function askClaude(prompt: string): Promise<string> {
  const plain = ai.model === "claude-haiku-5-5"; // would think first unless told not to, and that counts as part of the answer
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: AbortSignal.timeout(PATIENCE),
    headers: { "x-api-key": ai.anthropicKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: ai.model, max_tokens: ANSWER + THINKING, ...(plain ? { thinking: { type: "disabled" } } : {}), messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw new AiError(res.status);
  const data = await res.json() as { usage?: { input_tokens?: number; output_tokens?: number }; content?: { type: string; text?: string }[] };
  log("AI", { tokens: (data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0) });
  return (data.content ?? []).map((c) => (c.type === "text" ? c.text ?? "" : "")).join("");
}

/** Does Groq accept this key? unknown: Groq can't be reached. Asks for the list of models: costs no tokens. */
export async function checkKey(key: string): Promise<"ok" | "refused" | "unknown"> {
  try {
    const res = await fetch(ai.groqUrl.replace(/\/chat\/completions\/?$/, "/models"), { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(PATIENCE) });
    return res.ok || res.status === 429 ? "ok" : res.status === 401 ? "refused" : "unknown";
  } catch { return "unknown"; }
}

// Every word here is paid for with each question: keep it short.
const TRIP_PROMPT = `Read a trip question: any language or mix, typos, no grammar. Answer in JSON, leave out what wasn't said:
{"from":"","to":"","day":"today|tomorrow|dayaftertomorrow|monday..sunday|YYYY-MM-DD","clock":"HH:MM","arriveBy":true,"lateOk":minutes,"early":minutes,"prefer":"fastest|fewest_changes","dticket":true}
- to: where they want to go, or a place they need or look for. A message that is only a name, however odd, is "to". No destination said ("my location tomorrow 9 am", "from Ulm at 8") or no trip at all: leave out "to", never guess, keep the rest.
- from: a place said first ("X, i want Y", "X se Y jana hai", "X'ten Y'ye"), after "from", or where they say they are ("i am at X and need Y" -> from X). Only the words "my location" or "here": leave out.
- Places: fix typos ("darmsatd"->"Darmstadt", "macfi"->"McFit"), German spelling, "name, street, city" with only the parts said ("neckastra 15"->"Neckarstraße 15"). City alone -> "Ulm Hbf". General words in German without a town ("airport"->"Flughafen", "pharmacy"->"Apotheke"). A famous place gets its city. Never a day or time in a place. Work/office/home are labels: use the place named with them ("to work: X" -> X).
- clock 24h ("halb 9"->"08:30", evening->"18:00", between 8 and 9->"08:00"). day only if said. arriveBy only for arrive/reach/be in X at/by/bis/Ankunft/da sein; if both times are said, the arrival. lateOk: may be late. early: wants to be early. wenig umsteigen/direkt: fewest_changes. dticket: Deutschlandticket.
- Several trips: {"trips":[one each]}. Long text: only the trip.
"to koln dom must reach friday 9am, 10 min late ok" -> {"to":"Köln Dom","day":"friday","clock":"09:00","arriveBy":true,"lateOk":10}
"ulm hbf i want blumenladen rosa in olga ulm" -> {"from":"Ulm Hbf","to":"Blumenladen Rosa, Olgastraße, Ulm"}
Msg: `;

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

/** Ask the AI to read a trip question. Its raw answer, which may be incomplete: see repair.ts. */
export async function readTripWithAI(text: string, who: Who): Promise<AiAnswer> {
  const out = await askAI(TRIP_PROMPT + text, who);
  try {
    const all: unknown = JSON.parse(out.trim().startsWith("[") ? out.trim() : out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
    const list: unknown[] | null = Array.isArray(all) ? all : isObject(all) && Array.isArray(all.trips) ? all.trips : null;
    if (!list) { const { trips: only, ...one } = isObject(all) ? all : {}; return isObject(only) ? only : one; }
    const trips = list.filter(isObject);
    return { ...(trips.find((t) => typeof t.to === "string") ?? trips[0]), trips }; // several trips: you pick one
  } catch {
    try { return JSON.parse(out.slice(out.indexOf("{"), out.indexOf("}") + 1)) as AiAnswer; } catch { return {}; } // keep the first object
  }
}
