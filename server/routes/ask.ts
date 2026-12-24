// POST /api/ask: a question -> what was understood, connections, a sentence about the best one.

import type { AskAnswer, AskChoose, AskTrips, Here, Lang, Place, PlaceKind, Trip, Understood } from "../../shared/contracts.ts";
import * as check from "../check.ts";
import { msg, pickLang, telling, toldBy, UserError } from "../messages.ts";
import { cancelledSoon, EXTRAS_WAIT } from "../timetable/extras.ts";
import { km, posOf } from "../timetable/geo.ts";
import { clampLateOk, findTrips, orderTrips, walkFirst } from "../timetable/search.ts";
import { cancelledLast } from "../timetable/shape.ts";
import { verifyTrips } from "../timetable/status.ts";
import { summarize } from "../timetable/summary.ts";
import { hasAI } from "../understand/ai.ts";
import { findPlace, type Found } from "../understand/places.ts";
import { isLabel } from "../understand/quick.ts";
import { corrected, mentioned } from "../understand/spotsAround.ts";
import { readAgain, understand, type Asker, type Question } from "../understand/understand.ts";

type Body = check.Sent<"/api/ask">;

/**
 * Also tells the page about the AI, in the answer or on the error:
 * noAI = it was needed but gave no answer, keyRefused = the visitor's own key doesn't work.
 */
export async function ask(body: Body): Promise<AskAnswer> {
  const report: NonNullable<Asker["report"]> = {};
  try {
    return { ...(await answer(body, { userKey: check.userKey(body.aiKey), report, here: check.position(body) })), ...report };
  } catch (e) { throw telling(e, report); }
}

/** A place that was tapped: nothing to look up. */
const tapped = (v: unknown): Found | null => {
  const p = check.place(v);
  return p && { ...p, kind: p.kind as PlaceKind, searched: "", options: [] };
};
/** What the page gets of a place: "searched" only if there was a search. */
const shown = ({ searched, ...p }: Found): Understood["from"] => ({ ...p, ...(searched ? { searched } : {}) });

async function answer(body: Body, who: Asker & { report: NonNullable<Asker["report"]> }): Promise<AskTrips | AskChoose> {
  const lang = pickLang(body.lang);
  const text = check.text(body.text, 2000);
  if (!text) throw new UserError(msg(lang, "noText"));

  const here = who.here ?? null, gps = here && gpsPlace(here, lang);
  let q = await understand(text, lang, who);
  if (isLabel(q.to)) q.to = null; // "home" is no place on the map
  const toText = typedName(body.toText), fromText = typedName(body.fromText); // typed after "Where do you want to go?", "Where do you start?"
  const fromPick = tapped(body.fromPick), toPick = tapped(body.toPick);
  if (toText || (!q.to && body.toPick)) q = { ...q, to: toText || q.to || "?", trips: null, pair: null };
  if (!q.to) throw noDestination(q, body, gps, lang);

  if (q.pair?.at && body.trip == null) { // "mcfit luisenplatz": the McFit there, if there is one
    const at = posOf(q.pair.at), there = at && await findPlace(q.pair.name, { strict: true, near: gps?.place ?? null, lang }).catch(() => null);
    if (at && there && km(posOf(there.place)!, at) < 0.4) q = { ...q, from: null, to: q.pair.name, trips: null };
  }
  /** Several trips in one message: plan the one the user picked, or ask which one. */
  const which = (): AskChoose | null => {
    if (!q.trips) return null;
    const pick = q.trips[Number(body.trip)];
    if (!pick) return { choose: q.trips.filter((x) => !q.two || x.from || gps).map((x) => ({ from: x.from || null, to: x.to! })), two: !!q.two };
    q = { ...pick };
    return null;
  };
  const choose = which();
  if (choose) return choose;

  let understood: Understood = { from: null, to: null, time: null, arriveBy: false, prefer: null, dticket: false };
  /** An error that still carries what we understood, so the page can show it. */
  const fail = (e: unknown) => telling(typeof e === "string" ? new UserError(e) : e, { understood });

  // ---- 1. places ----
  /** Not found: the page shows what was searched and what is close to it. */
  async function look(end: "from" | "to", name: string, near: string | null): Promise<Found> {
    const right = await corrected(name, here).catch(() => null); // misspelled? Unless there is a place with exactly this name
    if (right) try {
      return await findPlace(name, { exact: true, near, lang }).catch((e: unknown) => { if (!(e instanceof UserError)) throw e; return findPlace(right, { near, lang }); });
    } catch (e) { if (!(e instanceof UserError)) throw e; } // not found either: the usual way
    try { return await findPlace(name, { strict: !!q.usedQuickReader && !(end === "from" && fromText), near, lang }); } catch (e) {
      const said = await Promise.all((await mentioned(name, here).catch(() => [])).map((n) => findPlace(n, { near: gps?.place ?? null, lang }).catch(() => null)));
      const known = said.filter((p) => !!p).map(({ name, kind, place }) => ({ name, kind, place })), close = toldBy(e).options;
      const options = known.length ? [...known, ...(close ?? []).filter((o) => !known.some((k) => k.name === o.name))].slice(0, 4) : close;
      if (options) understood[end] = { name, kind: "place", place: null, unknown: true, options };
      throw e;
    }
  }
  async function resolvePlaces(): Promise<[Found, Found]> {
    q.dticket = !!(body.dticket || q.dticket); // button on the page, or said in the question
    q.prefer = q.prefer === "no_highspeed" ? q.prefer : check.prefer(body.prefer) || q.prefer; // "Fastest" / "Fewest changes" buttons; "ohne ICE" was said just now
    if (fromText || isLabel(q.from)) q.from = fromText;
    understood = {
      ...understood, time: q.time, arriveBy: q.arriveBy, prefer: q.prefer || null, dticket: q.dticket,
      lateOk: q.arriveBy && q.time ? clampLateOk(q.lateOk) : null, early: q.early || null,
      ...(q.ignored ? { ignored: q.ignored } : {}), ...(q.leftOut ? { leftOut: q.leftOut } : {}),
    };
    if (!fromPick && !q.from && !gps) { // the page asks for the start and keeps the rest
      understood.to = toPick ? shown(toPick) : { name: q.to!, kind: "place", place: null };
      throw new UserError(msg(lang, "needStart"), { needStart: true });
    }
    const from = fromPick ?? (q.from ? await look("from", q.from, gps?.place ?? null) : gps!);
    understood.from = shown(from);
    const to = toPick ?? await look("to", q.to!, from.place);
    understood.to = shown(to);
    return [from, to];
  }

  let from: Found, to: Found;
  try {
    [from, to] = await resolvePlaces();
  } catch (e) {
    if (toldBy(e).needStart) throw fail(e); // the AI can't know where you are
    // The quick reader's places didn't work (maybe a typo) -> ask the AI once and try again
    if (q.noAI || !hasAI(who.userKey)) who.report.noAI = true;
    if (!q.usedQuickReader || q.noAI || toText || !(e instanceof UserError)) throw fail(e);
    try { q = await readAgain(text, who); } catch { who.report.noAI = true; throw fail(e); } // no AI right now: what we know already
    if (!q.to || isLabel(q.to)) throw fail(e);
    const several = which();
    if (several) return several;
    try { [from, to] = await resolvePlaces(); } catch (e2) { throw fail(e2); }
  }

  // ---- 2. connections ----
  const wishes = { time: q.time, arriveBy: q.arriveBy, prefer: q.prefer, dticket: q.dticket, moreTime: body.moreTime === true }; // moreTime: longer changes
  let trips: Trip[], direct: number | null;
  try {
    const found = await findTrips(from, to, wishes, { lateOk: clampLateOk(q.lateOk), another: !toPick });
    ({ trips, direct } = found);
    if (found.to !== to) { to = found.to; understood.to = shown(to); }
    if (!trips.length) throw found.walk ? new UserError(msg(lang, "justWalk", { n: found.walk }), { justWalk: found.walk }) : new UserError(msg(lang, q.dticket ? "noDticketTrips" : "noTrips"));
  } catch (e) { throw fail(e); }

  // ---- 3. order, summary, and what the page needs for live updates ----
  const [, cancelledDepartures] = await Promise.all([verifyTrips(trips, { wait: EXTRAS_WAIT }), cancelledSoon(trips, { time: q.arriveBy ? null : q.time, dticket: q.dticket })]);
  const ordered = cancelledLast(orderTrips(trips, wishes));
  const say = (l: Lang) => summarize(ordered, { dticket: q.dticket, arriveBy: q.arriveBy ? q.time : null, cancelledDepartures, lang: l });
  const answers = { de: say("de"), en: say("en") };
  return {
    understood,
    query: { from: { name: from.name, place: from.place }, to: { name: to.name, place: to.place }, time: q.time, arriveBy: q.arriveBy, prefer: q.prefer || null, dticket: q.dticket },
    from: from.name,
    to: to.name,
    trips: ordered,
    cancelledDepartures,
    walk: walkFirst(direct, ordered, wishes),
    answer: answers[lang],
    answers,
    ai: hasAI(who.userKey) && !q.usedQuickReader,
  };
}

const gpsPlace = (here: Here, lang: Lang): Found => ({ name: msg(lang, "currentLocation"), kind: "gps", place: `${here.lat},${here.lon}`, searched: "", options: [] });
/** A name typed into one of the page's two questions; "home" is none. */
const typedName = (v: unknown): string | null => { const name = check.text(v, 200); return isLabel(name) ? null : name; };

/** The page asks where to, and keeps the rest. */
function noDestination(q: Question, body: Body, gps: Place | null, lang: Lang): UserError {
  const from = body.fromPick ? check.place(body.fromPick) as Place | null : q.from && !isLabel(q.from) ? { name: q.from, kind: "place" as const, place: null } : gps ? { name: gps.name, kind: gps.kind, place: gps.place } : null;
  const understood: Understood = { from, to: null, time: q.time || null, arriveBy: q.arriveBy, prefer: check.prefer(body.prefer) || q.prefer || null, dticket: !!(body.dticket || q.dticket) };
  return new UserError(msg(lang, "noDestination"), { needTo: true, understood, ...(q.noAI ? { noAI: true } : {}) });
}
