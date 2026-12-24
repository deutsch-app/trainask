// Keeps the trip you're on up to date: every 30 s it asks how your rides are doing (delays, platforms, cancellations).
// If one is cancelled or a change breaks, another way is loaded straight away. No AI is used here.

import { metersBetween, hm, mins } from "./util.js";
import { t } from "./i18n.js";
import { isWalk, lateBy, tripKey, previousRide, stopWordInline } from "./transport.js";
import { state, currentTrip, liveTrip } from "./state.js";
import { statusServer, refreshServer } from "./api.js";
import { changePace, walkSpeed } from "./pace.js";
import { cancelText } from "./journey.js";
import { isCancelled, firstRide } from "./results.js";
import { toast } from "./dialog.js";
import { notesOn } from "./notify.js";
import { now } from "./clock.js";
import { chanceRide, chanceChecked } from "./ahead.js";

const EVERY = 30_000;
let timer = null, lastCheck = 0, failed = false, noData = false;
let onChange = () => {};
let isLive = true;      // the last answer had live times, not only the timetable
const busy = new Set(); // lists being checked right now

/** "Checked just now" / "No connection, last checked 14:03". */
export function checkedText() {
  if (!lastCheck) return noData ? t("ms.noLiveYet") : "";
  const s = Math.round((Date.now() - lastCheck) / 1000);
  if (failed && s > 60) return t("live.offline", { time: hm(lastCheck) });
  if (noData && s > 60) return t("ms.noLive", { time: hm(lastCheck) });
  if (s < 60 && !isLive) return t("ms.planOnly");
  return s < 60 ? t("live.now") : t("live.min", { n: Math.round(s / 60) });
}

/** changed(): redraw what shows the trip. */
export function initLive(changed) {
  onChange = changed;
  document.addEventListener("visibilitychange", () => { if (!document.hidden && timer && Date.now() - lastCheck > 15000) check(); });
}
export function startLive() {
  stopLive();
  lastCheck = 0;          // nothing is "checked" before the first answer
  failed = noData = false;
  let looks = 0; // app in the background: nobody looks, unless you asked to be told about a new platform. Then every minute
  timer = setInterval(() => { if (!document.hidden || (notesOn() && ++looks % 2)) check(); }, EVERY);
  check();
  loadLast();
}
export function stopLive() { clearInterval(timer); timer = null; }

/** New times for walks and for the whole trip, after its rides moved. Returns a new trip. */
export function retime(trip, legs) {
  const out = legs.map((l) => ({ ...l }));
  out.forEach((leg, li) => { // a walk starts when the ride before it arrives
    if (isWalk(leg) && li > 0) { leg.dep = out[li - 1].arr; leg.arr = shift(leg.dep, leg.minutes); }
  });
  const first = out.findIndex((l) => !isWalk(l));
  for (let i = first - 1; i >= 0; i--) { out[i].arr = out[i + 1].dep; out[i].dep = shift(out[i].arr, -out[i].minutes); }
  const start = out[0].dep, end = out[out.length - 1].arr;
  return { ...trip, legs: out, start, end, minutes: mins(start, end), cancelled: out.some((l) => l.cancelled && !isWalk(l)) };
}

/** What a rider should know about the difference between two versions of the trip. */
function whatChanged(before, after, from) {
  const messages = [];
  after.legs.forEach((leg, li) => {
    const was = before.legs[li];
    if (isWalk(leg) || li < from) return;
    if (leg.cancelled) { if (!was.cancelled) messages.push(["bad", cancelText(leg), "board"]); return; }
    const late = lateBy(leg), old = lateBy(was);
    if (li > from || Date.parse(leg.dep) > now()) {
      if (late >= old + 2) messages.push(["warn", t("live.late", { line: leg.line, n: late, time: hm(leg.dep) })]);
      else if (old >= 2 && late === 0) messages.push(["good", t("live.ontime", { line: leg.line })]);
      if (leg.track && was.track && was.track !== leg.track) messages.push(["bad", t("live.track", { line: leg.line, word: stopWordInline(leg), track: leg.track, was: was.track })]);
    }
    const pace = changePace(after.legs, li), oldPace = changePace(before.legs, li);
    if (pace?.i === 4 && oldPace && oldPace.i < 4) messages.push(["bad", t("live.missed", { line: leg.line }), "board"]);
  });
  return messages.sort((a, b) => (b[0] === "bad") - (a[0] === "bad"));
}

const riding = () => ["onboard", "alight"].includes(state.where?.state) && !pastStop(state.where);
/** Carried past your stop: a new route has to start here, not at the stop. */
export const pastStop = (w) => w?.state === "onboard" && w.offRoute && w.stopsLeft === 0;

/** The ride the trip breaks at: cancelled, or a change that can't be made any more. -1 = all fine. */
export function brokenRide(trip) {
  const from = Math.max(0, state.where?.li ?? 0);
  return trip.legs.findIndex((l, li) => !isWalk(l) && li >= from && !(riding() && li === from)
    && (l.cancelled || (li > from && !l.risk && changePace(trip.legs, li)?.i === 4)));
}

const shift = (iso, m) => new Date(Date.parse(iso) + m * 60000).toISOString();
let kept = { trip: null, key: "", out: null };
/**
 * The trip with the delay your phone measured (tracker.js: where.lag), for showing only: the ride you're in and everything after it
 * moves later, never earlier. That ride gets `measured` = minutes late in all. A change that only breaks because of it
 * gets `risk`: trains catch up, so it isn't called broken. Nothing measured: the same trip object comes back.
 */
export function measured(trip, where) {
  const lag = where?.lag, li = where?.li ?? -1, ride = trip?.legs[li];
  if (!(lag > 0) || !ride || isWalk(ride) || !riding()) return trip;
  const key = `${li}|${lag}|${where.next?.name}`;
  if (kept.trip === trip && kept.key === key) return kept.out;
  const first = where.next ? ride.stops.findIndex((s) => s.name === where.next.name) : ride.stops.length;
  const arr = shift(ride.arr, lag), legs = [...trip.legs];
  legs[li] = { ...ride, arr, measured: Math.max(lag, ride.arrPlanned ? mins(ride.arrPlanned, arr) : lag),
    stops: ride.stops.map((s, i) => (first >= 0 && i >= first && s.time ? { ...s, time: shift(s.time, lag) } : s)) };
  const out = retime(trip, legs);
  out.legs.forEach((l, i) => { if (i > li && !isWalk(l) && changePace(out.legs, i)?.i === 4 && changePace(trip.legs, i)?.i !== 4) l.risk = true; });
  kept = { trip, key, out };
  return out;
}

// ---- in the evening: is this the last sensible connection for a long time? ----
let later = { key: "", value: null };
const berlinHour = (at) => +new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Berlin" }).format(at);
/** { time, gap }: the next working connection only leaves at `time`, `gap` minutes (over 90) after yours. null = fine, or not known. */
export const lastConnection = () => {
  const trip = state.live ? liveTrip() : null, ride = trip && firstRide(trip);
  return later.value && ride && later.key === tripKey(trip) && Date.parse(ride.dep) > now() ? later.value : null;
};
/** One look-up per trip, after 20:00 (and in the small hours), while you haven't left yet. */
async function loadLast() {
  const trip = liveTrip(), ride = trip && firstRide(trip), h = berlinHour(now());
  if (!ride || isWalk(ride) || (h < 20 && h >= 4) || Date.parse(ride.dep) <= now()) return;
  const key = tripKey(trip), base = state.run.lastQuery, dep = Date.parse(ride.dep);
  if (later.key === key || !base?.to) return;
  const job = (later = { key, value: null });
  const works = (x) => !isCancelled(x) && tripKey(x) !== key && x.legs.some((l) => !isWalk(l)) && Date.parse(firstRide(x).dep) > dep;
  const gap = (x) => Math.round((Date.parse(firstRide(x).dep) - dep) / 60000);
  if (state.run.trips.some((x) => works(x) && gap(x) <= 90)) return;
  try {
    const { trips } = await refreshServer({ from: base.from, to: base.to, prefer: base.prefer, dticket: base.dticket, time: new Date(dep + 60000).toISOString(), arriveBy: false });
    const next = trips.filter(works).sort((a, b) => gap(a) - gap(b))[0];
    if (later === job && next && gap(next) > 90) { job.value = { time: firstRide(next).dep, gap: gap(next) }; onChange(); }
  } catch { if (later === job) later = { key: "", value: null }; } // not known: say nothing, try again at the next start
}

const FIELDS = ["cancelled", "cancelReason", "realTime", "dep", "depPlanned", "arr", "arrPlanned", "track", "trackPlanned", "toTrack"];

/** Ask how the rides are doing: of the trip you're on, or (shown) of the one on screen. */
export async function check({ shown = false } = {}) {
  const set = shown || !state.live ? state : state.run, sel = set.sel, trip = set.trips[sel], mine = !!trip && trip === liveTrip();
  if (!trip || busy.has(trip)) return;
  const from = mine ? Math.max(0, state.where?.li ?? 0) : 0;
  const wanted = trip.legs.map((l, li) => ({ l, li })).filter(({ l, li }) => !isWalk(l) && l.tripId && li >= from);
  if (!wanted.length) return;
  const extra = mine ? chanceRide(trip) : null; // the late one you may still catch
  busy.add(trip);
  try {
    const { rides } = await statusServer([...wanted.map(({ l }) => ({ tripId: l.tripId, fromStopId: l.fromStopId, toStopId: l.toStopId, depPlanned: l.depPlanned })), ...(extra ? [extra] : [])]);
    if (mine ? trip !== set.trips[set.sel] : !set.trips.includes(trip)) return; // the list changed meanwhile
    if (mine) { // "checked" means: the ride you're on or waiting for was really found
      failed = false;
      noData = !rides[0]?.found;
      if (!noData) { lastCheck = Date.now(); isLive = !!rides[0].realTime; }
    }
    if (extra) chanceChecked(trip, rides.splice(wanted.length, 1)[0]);
    const legs = [...trip.legs];
    let touched = false;
    rides.forEach((r, i) => {
      if (!r?.found) return;
      const { l, li } = wanted[i], next = { ...l };
      for (const k of FIELDS) if (r[k] != null && r[k] !== "") next[k] = r[k];
      if (r.stops?.length) next.stops = r.stops;
      if (JSON.stringify(next) !== JSON.stringify(l)) { legs[li] = next; touched = true; } // a new object, so the tracker measures it again
    });
    if (touched) {
      const fresh = { ...retime(trip, legs), checked: true };
      if (trip.vsTarget != null) fresh.vsTarget = trip.vsTarget + mins(trip.end, fresh.end);
      const messages = whatChanged(trip, fresh, from).filter((m) => !(mine && m[2])); // the board already says it, in red
      for (const s of new Set([state, state.run])) { const i = s?.trips.indexOf(trip) ?? -1; if (i >= 0) s.trips[i] = fresh; }
      if (messages.length && (mine || fresh === currentTrip())) toast(messages.map((m) => m[1]).join(" "), messages[0][0]);
    }
  } catch { if (mine) failed = true; } finally { busy.delete(trip); onChange(); }
}

/** The rides you keep + a freshly planned rest = one trip. */
function withHead(head, trip) {
  const legs = [...head, ...trip.legs];
  return { ...trip, legs, start: head[0].dep, minutes: mins(head[0].dep, trip.end), transfers: Math.max(0, legs.filter((l) => !isWalk(l)).length - 1) };
}

/** Load other ways to the destination: from where the trip breaks, or from where you are now. */
export async function loadAlternatives() {
  if (state.alt?.loading || !state.live) return;
  const trip = liveTrip(), legs = trip.legs;
  const job = (state.alt = { loading: true, trips: [] });
  onChange();
  const bad = brokenRide(trip), current = Math.max(0, state.where?.li ?? 0);
  const keep = bad > current ? previousRide(legs, bad) : riding() ? current : -1; // the last ride that still works
  const base = { ...state.run.lastQuery };
  let head = [], from, time = now();
  // nothing new found: a later connection you were already shown is still a way on
  const loaded = (error, errorKey) => { // the key: so it follows a language switch
    const b = head.length || state.where?.state === "onboard" ? null : backupTrip();
    return b && Date.parse(firstRide(b.trip).dep) > now() ? { trips: [b.trip], query, keep: 0 } : { error, errorKey, trips: [] };
  };
  if (keep >= 0) {
    head = legs.slice(0, keep + 1);
    from = { name: legs[keep].to, place: legs[keep].toPos.join(",") };
    time = Math.max(time, Date.parse(legs[keep].arr));
  } else if (state.pos && Date.parse(trip.start) < now() + 30 * 60000) from = { name: t("loc.yours"), place: `${state.pos.lat},${state.pos.lon}` };
  else { from = base.from; time = Math.max(time, Date.parse(trip.start) - 60000); }
  const query = { from, to: base.to, prefer: base.prefer, dticket: base.dticket, time: new Date(time).toISOString(), arriveBy: false };
  try {
    const { trips } = await refreshServer(query);
    if (state.alt !== job) return;
    const old = tripKey(trip);
    // a later train you already know may be better than what was just planned, if you can walk to it
    const b = head.length || state.where?.state === "onboard" ? null : backupTrip(), to = b && firstRide(b.trip);
    if (b && Date.parse(to.dep) - now() > (state.pos && to.fromPos ? metersBetween([state.pos.lat, state.pos.lon], to.fromPos) * 1.3 / walkSpeed() * 1000 : 0)) trips.push(b.trip);
    const found = trips.map((x) => (head.length ? withHead(head, x) : x))
      .filter((x) => !isCancelled(x) && tripKey(x) !== old && x.legs.slice(head.length).some((l) => !isWalk(l)))
      .sort((a, b) => Date.parse(a.end) - Date.parse(b.end));
    state.alt = found.length ? { trips: found, query, keep: head.length } : loaded("", "live.noOther");
  } catch (e) { if (state.alt === job) state.alt = loaded(e.message, e.offline && "err.offline"); }
  onChange();
}

/** The next working connection among those already loaded, for "If you miss it: …". */
export function backupTrip() {
  const trip = liveTrip(), dep = Date.parse(firstRide(trip).dep);
  let best = null;
  state.run.trips.forEach((x, i) => {
    if (i === state.run.sel || isCancelled(x) || !x.legs.some((l) => !isWalk(l))) return;
    if (Date.parse(firstRide(x).dep) > Math.max(dep, now()) && (!best || Date.parse(x.end) < Date.parse(best.trip.end))) best = { trip: x, i, later: mins(trip.end, x.end) };
  });
  return best;
}
