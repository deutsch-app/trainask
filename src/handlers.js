// What happens for each request from the page.
//   POST /api/ask      a question  -> understood trip + connections + summary
//   POST /api/refresh  live update -> the same trip planned again with fresh data (no AI)

import { config } from "./config.js";
import { understand, readWithAICached } from "./understand.js";
import { findPlace } from "./places.js";
import { plan, tripKey } from "./routing.js";
import { summarize } from "./summary.js";
import { minutesBetween } from "./dates.js";
import { msg, pickLang } from "./i18n.js";

const DEFAULT_LATE_OK = 30; // for "arrive by": also show connections up to 30 min late
const clampLateOk = (q) => Math.max(0, Math.min(120, q.lateOk ?? DEFAULT_LATE_OK));

/** An error that still carries what we understood, so the page can show it. */
const failWith = (understood) => (message) => Object.assign(new Error(message), { understood });

export async function handleAsk(body) {
  const { text, lat, lon } = body;
  const lang = pickLang(body.lang);
  if (!text || !text.trim()) throw new Error(msg(lang, "noText"));

  let q = await understand(text);
  if (!q.to) throw new Error(msg(lang, "noDestination"));
  if (q.trips) { // several trips in one message: plan the one the user picked, or ask which one
    const pick = q.trips[Number(body.trip)];
    if (!pick) return { choose: q.trips.map((x) => ({ from: x.from || null, to: x.to })) };
    q = { ...pick };
  }

  const understood = { from: null, to: null, time: null, arriveBy: false, prefer: null, dticket: false };
  const fail = failWith(understood);
  const gps = lat != null && lon != null ? `${lat},${lon}` : null;

  // ---- 1. places ----
  async function resolvePlaces() {
    q.dticket = !!(body.dticket || q.dticket); // button on the page, or said in the question
    if (body.prefer) q.prefer = body.prefer;   // "Fastest" / "Fewest changes" buttons
    Object.assign(understood, {
      time: q.time, arriveBy: !!q.arriveBy, prefer: q.prefer || null, dticket: q.dticket,
      lateOk: q.arriveBy && q.time ? clampLateOk(q) : null, early: q.early || null,
    });

    const strict = !!q.usedQuickReader;
    let from;
    if (body.fromPick) from = { ...body.fromPick, options: [] };                // tapped "Did you mean…"
    else if (q.from) from = await findPlace(q.from, { strict, near: gps, lang });
    else if (gps) from = { name: msg(lang, "currentLocation"), kind: "gps", place: gps, options: [] };
    else throw new Error(msg(lang, "needStart"));
    understood.from = from;

    const to = body.toPick ? { ...body.toPick, options: [] } : await findPlace(q.to, { strict, near: from.place, lang });
    understood.to = to;
    return [from, to];
  }

  let from, to;
  try {
    [from, to] = await resolvePlaces();
  } catch (e) {
    // The quick reader's places didn't work (maybe a typo) -> ask the AI once and try again
    if (!q.usedQuickReader) throw fail(e.message);
    q = await readWithAICached(text);
    try { [from, to] = await resolvePlaces(); } catch (e2) { throw fail(e2.message); }
  }

  // ---- 2. connections ----
  let trips = await plan(from.place, to.place, q);
  if (q.arriveBy && q.time) trips = await addSlightlyLateOptions(trips, from, to, q);

  if (!trips.length) {
    throw fail(msg(lang, q.dticket ? "noDticketTrips" : "noTrips"));
  }

  // ---- 3. order, summary, and what the page needs for live updates ----
  const ordered = orderTrips(trips, q);
  return {
    understood,
    query: {
      from: { name: from.name, place: from.place }, to: { name: to.name, place: to.place },
      time: q.time || null, arriveBy: !!q.arriveBy, prefer: q.prefer || null, dticket: q.dticket,
    },
    from: from.name,
    to: to.name,
    trips: ordered,
    answer: summarize(ordered, { ...summaryOptions(q), lang }),
    answers: { de: summarize(ordered, { ...summaryOptions(q), lang: "de" }), en: summarize(ordered, { ...summaryOptions(q), lang: "en" }) },
    ai: q.usedQuickReader ? null : config.ai.provider,
  };
}

const summaryOptions = (q) => ({ dticket: q.dticket, arriveBy: q.arriveBy ? q.time : null });

/** "Arrive by 8:00": also look for connections arriving a bit later, and label each one early/late (vsTarget). */
async function addSlightlyLateOptions(trips, from, to, q) {
  const lateOk = clampLateOk(q);
  if (lateOk) {
    const laterTime = new Date(new Date(q.time).getTime() + lateOk * 60000).toISOString();
    const later = await plan(from.place, to.place, { ...q, time: laterTime }).catch(() => []);
    const seen = new Set(trips.map(tripKey));
    trips = trips.concat(later.filter((t) => !seen.has(tripKey(t))));
  }
  for (const t of trips) t.vsTarget = minutesBetween(q.time, t.end); // minus = early, plus = late
  return trips.filter((t) => t.vsTarget <= lateOk);
}

function orderTrips(trips, q) {
  if (q.prefer === "fastest") return [...trips].sort((a, b) => a.minutes - b.minutes);
  if (q.arriveBy && q.time) {
    // on time first (latest arrival first), then the late ones (least late first)
    const onTime = trips.filter((t) => t.vsTarget <= 0).sort((a, b) => b.vsTarget - a.vsTarget);
    const late = trips.filter((t) => t.vsTarget > 0).sort((a, b) => a.vsTarget - b.vsTarget);
    return [...onTime, ...late].slice(0, 7);
  }
  return trips;
}

/** Live updates: plan the same trip again with fresh real-time data. */
export async function handleRefresh(body) {
  const { from, to, time, arriveBy, prefer, dticket } = body;
  if (!from?.place || !to?.place) throw new Error(msg(body.lang, "nothingToRefresh"));
  const trips = await plan(from.place, to.place, { time, arriveBy, prefer, dticket });
  return { trips, checked: new Date().toISOString() };
}
