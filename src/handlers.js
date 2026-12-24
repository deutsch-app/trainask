// What happens for each request from the page.
//   POST /api/ask      a question  -> understood trip + connections + summary
//   POST /api/refresh  live update -> the same trip planned again with fresh data (no AI)

import { understand, readAgain, isLabel } from "./understand.js";
import { findPlace, km } from "./places.js";
import { corrected, mentioned } from "./spots.js";
import { plan, routerGet, tripKey, cancelledLast, isCancelled } from "./routing.js";
import { verifyTrips } from "./status.js";
import { summarize } from "./summary.js";
import { minutesBetween } from "./dates.js";
import { msg, pickLang, UserError } from "./i18n.js";
import { cancelledFor } from "./cancelled.js";
import * as check from "./check.js";
import { checkKey, hasAI } from "./ai.js";

const DEFAULT_LATE_OK = 30; // for "arrive by": also show connections up to 30 min late
const clampLateOk = (q) => Math.max(0, Math.min(120, q.lateOk ?? DEFAULT_LATE_OK));

const EXTRAS_WAIT = 1500; // ms a search waits at most for the cancellation checks

/** An error that still carries what we understood, so the page can show it. */
const failWith = (understood) => (e) => Object.assign(typeof e === "string" ? new UserError(e) : e, { understood });

/** Cancelled departures, or an empty list if something goes wrong. Never breaks or holds up the search. */
const cancelledSoon = (trips, options) => cancelledFor(trips, { ...options, wait: EXTRAS_WAIT }).catch(() => []);

/** The middle of an airport or a town can be too far from any stop: then from and to the nearest one. */
async function fromStops(from, to, q) {
  const stop = async (p) => {
    if (p.kind === "station") return p.place;
    const list = await routerGet(`/api/v1/reverse-geocode?place=${p.place}&type=STOP`).catch(() => []);
    const best = (Array.isArray(list) ? list : []).slice(0, 5).sort((a, b) => (b.importance || 0) - (a.importance || 0))[0];
    return best ? `${best.lat},${best.lon}` : p.place;
  };
  const [a, b] = await Promise.all([stop(from), stop(to)]);
  return a === from.place && b === to.place ? [] : plan(a, b, q);
}

/** /api/key: is the AI key a visitor typed in a working one? */
export async function handleKey(body) {
  const key = check.userKey(body.aiKey);
  return { key: key ? await checkKey(key) : "refused" };
}

/**
 * /api/ask. Also tells the page about the AI, in the answer or on the error:
 * noAI = it was needed but gave no answer, keyRefused = the visitor's own key doesn't work.
 */
export async function handleAsk(body) {
  const report = {};
  try {
    return { ...(await answer(body, { userKey: check.userKey(body.aiKey), report })), ...report };
  } catch (e) { throw Object.assign(e, report); }
}

async function answer(body, who) {
  const lang = pickLang(body.lang);
  const text = check.text(body.text, 2000);
  if (!text) throw new UserError(msg(lang, "noText"));

  const here = check.position(body), gps = here && `${here.lat},${here.lon}`;
  let q = await understand(text, lang, { ...who, here });
  if (isLabel(q.to)) q.to = null; // "home" is no place on the map
  const typedEnd = check.text(body.toText, 200), toText = isLabel(typedEnd) ? null : typedEnd; // typed after "Where do you want to go?"
  if (toText || (!q.to && body.toPick)) q = { ...q, to: toText || q.to || "?", trips: null, pair: null };
  if (!q.to) { // the page asks for it and keeps the rest
    const from = body.fromPick ? check.place(body.fromPick) : q.from && !isLabel(q.from) ? { name: q.from, kind: "place", place: null } : gps ? { name: msg(lang, "currentLocation"), kind: "gps", place: gps } : null;
    const understood = { from, to: null, time: q.time || null, arriveBy: !!q.arriveBy, prefer: check.prefer(body.prefer) || q.prefer || null, dticket: !!(body.dticket || q.dticket) };
    throw Object.assign(new UserError(msg(lang, "noDestination")), { needTo: true, understood, ...(q.noAI ? { noAI: true } : {}) });
  }
  /** Several trips in one message: plan the one the user picked, or ask which one. */
  const which = () => {
    if (!q.trips) return null;
    const pick = q.trips[Number(body.trip)];
    if (!pick) return { choose: q.trips.filter((x) => !q.two || x.from || gps).map((x) => ({ from: x.from || null, to: x.to })), two: !!q.two }; // two: only two places, without "from" and "to"
    q = { ...pick };
    return null;
  };
  if (q.pair && body.trip == null) { // "mcfit luisenplatz": the McFit there, if there is one
    const there = q.pair.at && await findPlace(q.pair.name, { strict: true, near: gps, lang }).catch(() => null);
    if (there && km(there.place.split(",").map(Number), q.pair.at.split(",").map(Number)) < 0.4) q = { ...q, from: null, to: q.pair.name, trips: null };
  }
  const choose = which();
  if (choose) return choose;

  const understood = { from: null, to: null, time: null, arriveBy: false, prefer: null, dticket: false };
  const fail = failWith(understood);
  const fromPick = check.place(body.fromPick), toPick = check.place(body.toPick);
  const typedStart = check.text(body.fromText, 200), fromText = isLabel(typedStart) ? null : typedStart; // typed after "Where do you start?"

  // ---- 1. places ----
  async function resolvePlaces() {
    q.dticket = !!(body.dticket || q.dticket); // button on the page, or said in the question
    q.moreTime = body.moreTime === true;               // "More time" button: longer changes
    q.prefer = q.prefer === "no_highspeed" ? q.prefer : check.prefer(body.prefer) || q.prefer; // "Fastest" / "Fewest changes" buttons; "ohne ICE" was said just now
    if (fromText || isLabel(q.from)) q.from = fromText;
    Object.assign(understood, {
      time: q.time, arriveBy: !!q.arriveBy, prefer: q.prefer || null, dticket: q.dticket,
      lateOk: q.arriveBy && q.time ? clampLateOk(q) : null, early: q.early || null,
      ...(q.ignored ? { ignored: q.ignored } : {}), ...(q.leftOut ? { leftOut: q.leftOut } : {}),
    });

    const strict = !!q.usedQuickReader;
    /** Not found: the page shows what was searched and what is close to it. */
    const look = async (which, name, near) => {
      const right = await corrected(name, here).catch(() => null); // misspelled? Unless there is a place with exactly this name
      if (right) try {
        return await findPlace(name, { exact: true, near, lang }).catch((e) => { if (!(e instanceof UserError)) throw e; return findPlace(right, { near, lang }); });
      } catch (e) { if (!(e instanceof UserError)) throw e; } // not found either: the usual way
      return findPlace(name, { strict: strict && !(which === "from" && fromText), near, lang }).catch((e) => miss(which, name, e));
    };
    const miss = async (which, name, e) => {
      const said = await Promise.all((await mentioned(name, here).catch(() => [])).map((n) => findPlace(n, { near: gps, lang }).catch(() => null)));
      const known = said.filter(Boolean).map(({ name, kind, place }) => ({ name, kind, place }));
      if (known.length) e.options = [...known, ...(e.options || []).filter((o) => !known.some((k) => k.name === o.name))].slice(0, 4);
      if (e.options) understood[which] = { name, kind: "place", place: null, unknown: true, options: e.options };
      throw e;
    };
    let from;
    if (fromPick) from = { ...fromPick, options: [] };              // tapped "Did you mean…"
    else if (q.from) from = await look("from", q.from, gps);
    else if (gps) from = { name: msg(lang, "currentLocation"), kind: "gps", place: gps, options: [] };
    else {
      understood.to = toPick ? { ...toPick, options: [] } : { name: q.to, kind: "place", place: null }; // the page asks for the start and keeps the rest
      throw Object.assign(new UserError(msg(lang, "needStart")), { needStart: true });
    }
    understood.from = from;

    const to = toPick ? { ...toPick, options: [] } : await look("to", q.to, from.place);
    understood.to = to;
    return [from, to];
  }

  let from, to;
  try {
    [from, to] = await resolvePlaces();
  } catch (e) {
    if (e.needStart) throw fail(e); // the AI can't know where you are
    // The quick reader's places didn't work (maybe a typo) -> ask the AI once and try again
    const silent = () => { who.report.noAI = true; };
    if (q.noAI || !hasAI(who.userKey)) silent();
    if (!q.usedQuickReader || q.noAI || toText || !(e instanceof UserError)) throw fail(e);
    try { q = await readAgain(text, who); } catch { silent(); throw fail(e); } // no AI right now: what we know already
    if (!q.to || isLabel(q.to)) throw fail(e);
    const several = which();
    if (several) return several;
    try { [from, to] = await resolvePlaces(); } catch (e2) { throw fail(e2); }
  }

  // ---- 2. connections ----
  let trips = await plan(from.place, to.place, q);
  const onFoot = trips.direct;
  if (!trips.length && !trips.walk) trips = await fromStops(from, to, q);
  if (!trips.length && !trips.walk && !toPick) { // a shop no bus goes to (a motorway stop): the next one with the same name
    const same = (o) => o.name.split(",")[0].toLowerCase() === to.name.split(",")[0].toLowerCase(), next = to.kind === "place" && to.options.find(same);
    const others = next ? await plan(from.place, next.place, q) : [];
    if (others.length) { trips = others; to = understood.to = { ...to, ...next, options: [{ name: to.name, kind: to.kind, place: to.place }, ...to.options.filter((o) => o !== next)] }; }
  }
  if (!trips.length && !trips.walk) trips = await plan(from.place, to.place, { ...q, farWalk: true }); // last try: a long walk is better than nothing
  if (q.arriveBy && q.time) trips = await addSlightlyLateOptions(trips, from, to, q);

  if (!trips.length) {
    if (trips.walk) throw fail(Object.assign(new UserError(msg(lang, "justWalk", { n: trips.walk })), { justWalk: trips.walk }));
    throw fail(msg(lang, q.dticket ? "noDticketTrips" : "noTrips"));
  }

  // ---- 3. order, summary, and what the page needs for live updates ----
  const [, cancelledDepartures] = await Promise.all([verifyTrips(trips, { wait: EXTRAS_WAIT }), cancelledSoon(trips, { time: q.arriveBy ? null : q.time, dticket: q.dticket })]);
  const ordered = cancelledLast(orderTrips(trips, q));
  const said = { ...summaryOptions(q), cancelledDepartures };
  return {
    understood,
    query: {
      from: { name: from.name, place: from.place }, to: { name: to.name, place: to.place },
      time: q.time || null, arriveBy: !!q.arriveBy, prefer: q.prefer || null, dticket: q.dticket,
    },
    from: from.name,
    to: to.name,
    trips: ordered,
    cancelledDepartures,
    walk: walkFirst(onFoot, ordered, q),
    answer: summarize(ordered, { ...said, lang }),
    answers: { de: summarize(ordered, { ...said, lang: "de" }), en: summarize(ordered, { ...said, lang: "en" }) },
    ai: hasAI(who.userKey) && !q.usedQuickReader,
  };
}

const summaryOptions = (q) => ({ dticket: q.dticket, arriveBy: q.arriveBy ? q.time : null });

/** Minutes on foot if that gets you there before the first train or bus does, else null. */
export function walkFirst(minutes, trips, q, now = Date.now()) {
  if (!(minutes > 0 && minutes <= 45) || q.arriveBy) return null;
  const go = Math.max(now, q.time ? Date.parse(q.time) : 0), first = Math.min(...trips.filter((t) => !isCancelled(t)).map((t) => Date.parse(t.end)));
  return go + minutes * 60000 <= first ? minutes : null;
}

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

export function orderTrips(trips, q) {
  const fewest = q.prefer === "fewest_changes" ? (a, b) => a.transfers - b.transfers : () => 0;
  if (q.prefer === "fastest") return [...trips].sort((a, b) => a.minutes - b.minutes);
  if (q.arriveBy && q.time) {
    // on time first (latest arrival first), then the late ones (least late first)
    const onTime = trips.filter((t) => t.vsTarget <= 0).sort((a, b) => fewest(a, b) || b.vsTarget - a.vsTarget);
    const late = trips.filter((t) => t.vsTarget > 0).sort((a, b) => fewest(a, b) || a.vsTarget - b.vsTarget);
    return [...onTime, ...late].slice(0, 7);
  }
  return [...trips].sort(fewest); // same number of changes: keeps the planner's order (by time)
}

const SHOWS = [1, 2, 3, 4, 5];
/**
 * Live updates: plan the same trip again with fresh real-time data. Two wishes make it lighter for the free planner:
 * show: only the first n trips; gone: false = don't look for cancelled departures.
 */
export async function handleRefresh(body) {
  const from = check.place(body.from), to = check.place(body.to), time = check.time(body.time);
  const q = { time, arriveBy: !!body.arriveBy, prefer: check.prefer(body.prefer), dticket: !!body.dticket, moreTime: body.moreTime === true };
  if (!from || !to) throw new UserError(msg(body.lang, "nothingToRefresh"));
  const all = await plan(from.place, to.place, q);
  const trips = SHOWS.includes(body.show) ? cancelledLast(all).slice(0, body.show) : all; // fewer trips: fewer vehicles to look up
  const gone = body.gone === false ? [] : cancelledSoon(trips, { time: q.arriveBy ? null : time, dticket: q.dticket });
  const [, cancelledDepartures] = await Promise.all([verifyTrips(trips, { wait: EXTRAS_WAIT }), gone]);
  return { trips: cancelledLast(trips), cancelledDepartures, checked: new Date().toISOString() };
}
