// Talking to the AI (Groq or Claude). Used only to understand questions – never for live updates or summaries.

import { config } from "./config.js";

const { ai } = config;

/** Send one prompt, get the text reply. Prints the token count so you can watch usage. */
export async function askAI(prompt, { maxTokens = 300, json = false } = {}) {
  return ai.provider === "groq" ? askGroq(prompt, maxTokens, json) : askClaude(prompt, maxTokens);
}

// Used when the configured Groq model has been retired (Groq removes old models from time to time).
const GROQ_FALLBACK_MODEL = "openai/gpt-oss-120b";
// Groq counts questions per minute for each model: when one is busy, the other still answers.
const GROQ_SECOND_MODEL = "openai/gpt-oss-20b";

async function askGroq(prompt, maxTokens, json) {
  let res = await groqRequest(ai.model, prompt, maxTokens, json);
  if (res.status === 429 && ai.model !== GROQ_SECOND_MODEL) res = await groqRequest(GROQ_SECOND_MODEL, prompt, maxTokens, json);
  if (res.status === 404 && ai.model !== GROQ_FALLBACK_MODEL) {
    const body = await res.text();
    if (!body.includes("model_not_found")) throw new Error(`Groq API error 404: ${body}`);
    console.warn(`Groq model "${ai.model}" is not available – switching to "${GROQ_FALLBACK_MODEL}". Update MODEL in .env.`);
    ai.model = GROQ_FALLBACK_MODEL;
    return askGroq(prompt, maxTokens, json);
  }
  if (!res.ok) throw new Error(`Groq API error ${res.status}: ${await res.text()}`);
  const data = await res.json();
  console.log(`AI used ${data.usage?.total_tokens ?? "?"} tokens`);
  return data.choices?.[0]?.message?.content || "";
}

function groqRequest(model, prompt, maxTokens, json) {
  const thinks = model.includes("gpt-oss"); // these models "think" first: give room, keep thinking short
  return fetch(ai.groqUrl, {
    method: "POST",
    headers: { Authorization: `Bearer ${ai.groqKey}`, "content-type": "application/json" },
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
    headers: { "x-api-key": ai.anthropicKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: ai.model, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] }),
  });
  if (!res.ok) throw new Error(`Claude API error ${res.status}: ${await res.text()}`);
  const data = await res.json();
  console.log(`AI used ${(data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0)} tokens`);
  return data.content.map((c) => c.text || "").join("");
}

// Kept short on purpose: every word here costs tokens on every question.
const TRIP_PROMPT = `Extract a train trip from a message in any language or a mix of languages (German, English, Turkish, Hindi/Nepali in Latin letters ...), often with typos and no grammar. JSON only:
{"from":str|null,"to":str,"day":"today"|"tomorrow"|"dayaftertomorrow"|"monday".."sunday"|"YYYY-MM-DD"|null,"clock":"HH:MM"|null,"arriveBy":bool,"lateOk":int|null,"early":int|null,"prefer":"fastest"|"fewest_changes"|null,"dticket":bool}
"to" = destination. Keep general words general and in German ("the airport"->"Flughafen", "main station"->"Hbf", "hospital"->"Krankenhaus"), don't add a town nobody said, except for a famous place there is only once ("charité"->"Charité, Berlin"). A single shop, sight or place name is a trip to it. from=null if current location/none (also "my current location in Darmstadt"). Long text: find the trip in it, ignore the rest. Several different trips: {"trips":[one object per trip]}. No trip at all: {"to":null}. Fix typos ("darmsatd"->"Darmstadt"). Addresses/businesses: write "name, street, city" with commas, only the parts that were said, in German spelling; complete a shortened street if you are sure ("leopold" in München->"Leopoldstraße"). A place said first, before what they want ("X, i want Y", "X se Y jana hai", "X'ten Y'ye"), is the start; so is where they are now ("ich bin in X", "i am at X"). A place they need or look for is the destination ("i need a pharmacy"->"Apotheke", "je cherche un X"). City alone -> main station ("Hamburg Hbf"). day/prefer values always in English as listed (morgen->"tomorrow", übermorgen->"dayaftertomorrow", Montag->"monday"). clock is 24h ("8 pm"->"20:00", "halb 9"->"08:30", "9 Uhr abends"->"21:00"). arriveBy=true ONLY for reach/arrive/be there by/ankommen/Ankunft/da sein/bis; otherwise false. If a leave time and an arrive-by time are both given, use the arrive-by time. lateOk = minutes they may be late, early = minutes early they want to be. dticket=true for Deutschlandticket/D-Ticket. "wenig umsteigen"/"direkt" -> fewest_changes, "schnell" -> fastest. Ignore filler. Words like work/office/home/Arbeit/my location are labels, not places: if a place or business is named with them ("to work: X", "zur Arbeit, also X"), use that place. "to X from Y" means from=Y. Fix typos in street names too ("neckastra 15"->"Neckarstraße 15").
Examples: "to koln dom must reach friday 9am, can be 10 min late" -> {"from":null,"to":"Köln Dom","day":"friday","clock":"09:00","arriveBy":true,"lateOk":10,"early":null,"prefer":null,"dticket":false}
"von darmstadt nach frankfurt morgen um 8, möglichst schnell" -> {"from":"Darmstadt Hbf","to":"Frankfurt (Main) Hbf","day":"tomorrow","clock":"08:00","arriveBy":false,"lateOk":null,"early":null,"prefer":"fastest","dticket":false}
"ulm hbf i want blumenladen rosa in olga ulm" -> {"from":"Ulm Hbf","to":"Blumenladen Rosa, Olgastraße, Ulm","day":null,"clock":null,"arriveBy":false,"lateOk":null,"early":null,"prefer":null,"dticket":false}
Msg: `;

/** Ask the AI to read a trip question. Returns its raw JSON object (may be incomplete – see understand.js). */
export async function readTripWithAI(text) {
  const ask = () => askAI(TRIP_PROMPT + text, { json: true, maxTokens: 160 });
  const out = await ask().catch((e) => { if (/ 400:/.test(e.message)) return ask(); throw e; }); // now and then the AI writes broken JSON: once more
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
