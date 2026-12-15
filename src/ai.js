// Talking to the AI (Groq or Claude). Used only to understand questions – never for live updates or summaries.

import { config } from "./config.js";

const { ai } = config;

/** Send one prompt, get the text reply. Prints the token count so you can watch usage. */
export async function askAI(prompt, { maxTokens = 300, json = false } = {}) {
  return ai.provider === "groq" ? askGroq(prompt, maxTokens, json) : askClaude(prompt, maxTokens);
}

// Used when the configured Groq model has been retired (Groq removes old models from time to time).
const GROQ_FALLBACK_MODEL = "openai/gpt-oss-120b";

async function askGroq(prompt, maxTokens, json) {
  const res = await groqRequest(ai.model, prompt, maxTokens, json);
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
const TRIP_PROMPT = `Extract a train trip from a German or English message. JSON only:
{"from":str|null,"to":str,"day":"today"|"tomorrow"|"dayaftertomorrow"|"monday".."sunday"|"YYYY-MM-DD"|null,"clock":"HH:MM"|null,"arriveBy":bool,"lateOk":int|null,"early":int|null,"prefer":"fastest"|"fewest_changes"|null,"dticket":bool}
"to" = destination, required. from=null if current location/none (also "my current location in Darmstadt"). Long text: find the trip in it, ignore the rest. Several different trips: a JSON array of objects, one per trip. Fix typos ("darmsatd"->"Darmstadt"). Keep addresses/businesses as given, in their German spelling. City alone -> main station ("Hamburg Hbf"). day/prefer values always in English as listed (morgen->"tomorrow", übermorgen->"dayaftertomorrow", Montag->"monday"). clock is 24h ("8 pm"->"20:00", "halb 9"->"08:30", "9 Uhr abends"->"21:00"). arriveBy=true ONLY for reach/arrive/be there by/ankommen/Ankunft/da sein/bis; otherwise false. If a leave time and an arrive-by time are both given, use the arrive-by time. lateOk = minutes they may be late, early = minutes early they want to be. dticket=true for Deutschlandticket/D-Ticket. "wenig umsteigen"/"direkt" -> fewest_changes, "schnell" -> fastest. Ignore filler. Words like work/office/home/Arbeit/my location are labels, not places: if a place or business is named with them ("to work: X", "zur Arbeit, also X"), use that place. "to X from Y" means from=Y. Fix typos in street names too ("neckastra 15"->"Neckarstraße 15").
Examples: "to koln dom must reach friday 9am, can be 10 min late" -> {"from":null,"to":"Köln Dom","day":"friday","clock":"09:00","arriveBy":true,"lateOk":10,"early":null,"prefer":null,"dticket":false}
"von darmstadt nach frankfurt morgen um 8, möglichst schnell" -> {"from":"Darmstadt Hbf","to":"Frankfurt (Main) Hbf","day":"tomorrow","clock":"08:00","arriveBy":false,"lateOk":null,"early":null,"prefer":"fastest","dticket":false}
Msg: `;

/** Ask the AI to read a trip question. Returns its raw JSON object (may be incomplete – see understand.js). */
export async function readTripWithAI(text) {
  const out = await askAI(TRIP_PROMPT + text, { json: true, maxTokens: 120 });
  console.log("AI understood:", out.replace(/\s+/g, " ").trim());
  try {
    const all = JSON.parse(out.trim().startsWith("[") ? out.trim() : out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1));
    if (!Array.isArray(all)) return all;
    return { ...(all[0] || {}), trips: all.filter((x) => x && typeof x === "object") }; // several trips: the user picks one
  } catch {
    try { return JSON.parse(out.slice(out.indexOf("{"), out.indexOf("}") + 1)); } catch { return {}; } // keep the first object
  }
}
