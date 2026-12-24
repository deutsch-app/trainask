// Talking to the AI (Groq or Claude). Used only to understand questions – never for live updates or summaries.
//
// Visitors can bring their own Groq key (page: js/about.js). It is asked first and the app's own key is the reserve.
// A visitor's key is only passed on to Groq: it is never saved, cached or printed here.

import { config } from "./config.js";

const { ai } = config;

const PATIENCE = 9000; // ms to wait for one answer: a silent AI must not hold up the search
// Used when the configured Groq model has been retired (Groq removes old models from time to time).
const GROQ_FALLBACK_MODEL = "openai/gpt-oss-120b";
// Groq counts questions per minute for each model: when one is busy, the other still answers.
const GROQ_SECOND_MODEL = "openai/gpt-oss-20b";

/** Is there any AI to ask? */
export const hasAI = (userKey) => !!(userKey || ai.provider);

/** Now and then the AI writes broken JSON (error 400): once more. */
const twice = (ask) => ask().catch((e) => { if (e.status === 400) return ask(); throw e; });

/**
 * Send one prompt, get the text reply. Prints the token count so you can watch usage.
 * @param {string|null} userKey  the visitor's own Groq key
 * @param {object} report        report.keyRefused = true when Groq doesn't accept that key
 */
export async function askAI(prompt, { maxTokens = 300, json = false, userKey = null, report = {} } = {}) {
  if (userKey) {
    try { return await twice(() => askGroq(prompt, maxTokens, json, { key: userKey, model: ai.provider === "groq" ? ai.model : GROQ_FALLBACK_MODEL })); } catch (e) {
      if (e.status === 401) report.keyRefused = true;
      console.warn(`A visitor's own key didn't work (${e.status || e.name})`); // the details would name their account
      if (!ai.provider) throw Object.assign(new Error("only a visitor's key, and it didn't work"), { status: e.status });
    }
  }
  return twice(() => (ai.provider === "groq" ? askGroq(prompt, maxTokens, json, { key: ai.groqKey, model: ai.model }) : askClaude(prompt, maxTokens)));
}

async function askGroq(prompt, maxTokens, json, { key, model }) {
  let res = await groqRequest(key, model, prompt, maxTokens, json);
  if (res.status === 429 && model !== GROQ_SECOND_MODEL) res = await groqRequest(key, GROQ_SECOND_MODEL, prompt, maxTokens, json);
  if (res.status === 404 && model !== GROQ_FALLBACK_MODEL) {
    const body = await res.text();
    if (!body.includes("model_not_found")) throw failed("Groq", 404, body);
    console.warn(`Groq model "${model}" is not available – switching to "${GROQ_FALLBACK_MODEL}". Update MODEL in .env.`);
    if (key === ai.groqKey) ai.model = GROQ_FALLBACK_MODEL;
    return askGroq(prompt, maxTokens, json, { key, model: GROQ_FALLBACK_MODEL });
  }
  if (!res.ok) throw failed("Groq", res.status, await res.text());
  const data = await res.json();
  console.log(`AI used ${data.usage?.total_tokens ?? "?"} tokens`);
  return data.choices?.[0]?.message?.content || "";
}

const failed = (who, status, body) => Object.assign(new Error(`${who} API error ${status}: ${body}`), { status });

function groqRequest(key, model, prompt, maxTokens, json) {
  const thinks = model.includes("gpt-oss"); // these models "think" first: give room, keep thinking short
  return fetch(ai.groqUrl, {
    method: "POST",
    signal: AbortSignal.timeout(PATIENCE),
    headers: { Authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [{ role: "user", content: prompt }],
      ...(thinks
        ? { max_completion_tokens: maxTokens + 1500, reasoning_effort: "low", include_reasoning: false }
        : { max_tokens: maxTokens }),
      ...(json ? { response_format: { type: "json_object" } } : {}),
    }),
  });
}

async function askClaude(prompt, maxTokens) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    signal: AbortSignal.timeout(PATIENCE),
    headers: { "x-api-key": ai.anthropicKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: ai.model, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw failed("Claude", res.status, await res.text());
  const data = await res.json();
  console.log(`AI used ${(data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0)} tokens`);
  return data.content.map((c) => c.text || "").join("");
}

/** Does Groq accept this key? "ok" | "refused" | "unknown" (Groq can't be reached). Asks for the list of models: costs no tokens. */
export async function checkKey(key) {
  try {
    const res = await fetch(ai.groqUrl.replace(/\/chat\/completions\/?$/, "/models"), { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(PATIENCE) });
    return res.ok || res.status === 429 ? "ok" : res.status === 401 ? "refused" : "unknown";
  } catch { return "unknown"; }
}

// Kept short on purpose: every word here costs tokens on every question.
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

/** Ask the AI to read a trip question. Returns its raw JSON object (may be incomplete – see understand.js). */
export async function readTripWithAI(text, { userKey = null, report = {} } = {}) {
  const out = await askAI(TRIP_PROMPT + text, { json: true, maxTokens: 160, userKey, report });
  console.log("AI understood:", out.replace(/\s+/g, " ").trim());
  try {
    const all = JSON.parse(out.trim().startsWith("[") ? out.trim() : out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
    const list = Array.isArray(all) ? all : Array.isArray(all?.trips) ? all.trips : null;
    if (!list) return all;
    return { ...(list[0] || {}), trips: list.filter((x) => x && typeof x === "object") }; // several trips: the user picks one
  } catch {
    try { return JSON.parse(out.slice(out.indexOf("{"), out.indexOf("}") + 1)); } catch { return {}; } // keep the first object
  }
}
