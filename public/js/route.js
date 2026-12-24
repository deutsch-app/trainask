// "My route": the way you go every day, with its next connections on the first screen. One route, kept on this phone.
// It is loaded when the first screen comes into view, never by a timer; every 15 s only the countdowns are written again.

import { $, esc, hm, metersBetween, minutesFromNow, short, storage } from "./util.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { now } from "./clock.js";
import { state } from "./state.js";
import { refreshServer } from "./api.js";
import { isWalk, lineBadge, trackMoved, trackText, stopWord } from "./transport.js";
import { clock, countdown, firstRide, isCancelled, leaveText } from "./results.js";
import { getView, onView } from "./views.js";
import { onFix } from "./location.js";
import { toast } from "./dialog.js";

const FRESH = 90_000, TICK = 15_000, ROWS = 3, SWAPPED = 2 * 60 * 60_000, HOUR = 60 * 60_000;

const read = () => { try { const r = JSON.parse(storage.get("route")); return r?.a?.place && r?.b?.place ? r : null; } catch { return null; } };
const save = (r) => { if (r) storage.set("route", JSON.stringify(r)); else storage.remove("route"); };
const point = (place) => { const p = String(place).split(",").map(Number); return p.length === 2 && p.every(Number.isFinite) ? p : null; };

let open = () => {};
let route = read();
let kept = null;                 // the last answer: { key, at (when asked), data | null, failed }
let asking = 0, loading = "", timer = null, drawn = "", placed = null; // placed: the wait for your position, once

// ---- plain sums (tested) ----
/** Which way now? A swap by hand counts for two hours, then the end you are clearly closer to, else the way you looked at last. */
export function direction(r, pos, time) {
  const last = r.dir === "ba" ? "ba" : "ab", a = point(r.a.place), b = point(r.b.place);
  if (r.at && time - r.at < SWAPPED) return last;
  if (!pos || !a || !b) return last;
  const toA = metersBetween([pos.lat, pos.lon], a), toB = metersBetween([pos.lat, pos.lon], b);
  return toA < 0.6 * toB ? "ab" : toB < 0.6 * toA ? "ba" : last;
}
const samePlace = (p, q) => { const a = point(p.place), b = point(q.place); return short(p.name).toLowerCase() === short(q.name).toLowerCase() || (!!a && !!b && metersBetween(a, b) < 300); };
/** Is this the saved route, in one direction or the other? */
export const matches = (r, a, b) => !!r && !!a && !!b && ((samePlace(r.a, a) && samePlace(r.b, b)) || (samePlace(r.a, b) && samePlace(r.b, a)));
/** What the card shows: connections you can still catch, and the cancelled ones of the next hour in between (two at most), by time. */
export function upcoming(data, time) {
  const leaves = (x) => Date.parse(firstRide(x).dep), rows = [];
  (data?.trips || []).forEach((trip, i) => { if (!isCancelled(trip) && leaves(trip) >= time) rows.push({ at: leaves(trip), trip, i }); });
  const gone = [...(data?.cancelledDepartures || []), ...(data?.trips || []).filter(isCancelled).map((x) => x.legs.find((l) => l.cancelled && !isWalk(l))).filter(Boolean).map((l) => ({ ...l, planned: l.depPlanned || l.dep }))];
  const seen = new Set(), soon = gone.map((d) => ({ at: Date.parse(d.planned), gone: d })).filter((x) => x.at >= time && x.at <= time + HOUR && !seen.has(x.gone.line + x.at) && seen.add(x.gone.line + x.at));
  return [...rows.sort((a, b) => a.at - b.at).slice(0, ROWS), ...soon.sort((a, b) => a.at - b.at).slice(0, 2)].sort((a, b) => a.at - b.at);
}

// ---- the card ----
const way = () => direction(route, state.pos, now());
const ends = (dir) => (dir === "ab" ? [route.a, route.b] : [route.b, route.a]);
const keyOf = (dir) => `${dir}|${route.a.place}|${route.b.place}|${route.prefer}|${route.dticket}|${state.moreTime}`;
const visible = () => !!route && !state.live && !document.hidden && getView() === "home";

function row({ trip, i, gone }) {
  if (gone) return `<li class="rt-gone">${icon("alert", 18)}<span>${esc(t("rt.gone", { line: gone.line, time: hm(gone.planned) }))}</span></li>`;
  const first = firstRide(trip), rides = trip.legs.filter((l) => !isWalk(l)), lines = rides.length > 2 ? rides.slice(0, 1) : rides;
  const place = first.track && !isWalk(first) ? `<small class="rt-plat${trackMoved(first) ? " late" : ""}">${esc(stopWord(first))} ${esc(trackText(first.track))}</small>` : "";
  return `<li><button type="button" class="rt-row" data-trip="${i}">
    <span class="rt-lines">${lines.map(lineBadge).join("") || icon("walk", 20)}${rides.length > 2 ? `<small>+${rides.length - 1}</small>` : ""}</span>
    <span class="rt-dep"><b>${clock(first.dep, first.depPlanned)}</b>${place}</span>
    <span class="rt-in"><span data-leave="${i}">${leave(trip)}</span><small>${esc(t("rt.arr", { time: hm(trip.end) }))}</small></span></button></li>`;
}
const leave = (trip) => { const text = esc(leaveText(trip)); return countdown(trip) ? `<b>${text}</b>` : text; };

export const hasRoute = () => !!route;
/** Draw the card again. Nothing at all if there is no route. */
export function renderRoute() {
  const box = $("h-route");
  box.hidden = !route || !!state.live;
  if (box.hidden) { drawn = box.innerHTML = ""; return; }
  const dir = way(), [from, to] = ends(dir).map((p) => short(p.name)), mine = kept?.key === keyOf(dir) ? kept : null; // late data of the other way never shows here
  const rows = upcoming(mine?.data, now()), busy = loading === keyOf(dir);
  const again = `<button type="button" class="link" data-again>${esc(t("rt.again"))}</button>`;
  const body = rows.length ? `<ol class="rt-rows">${rows.map(row).join("")}</ol>${mine.failed ? `<p class="rt-note">${esc(t("rt.offline", { time: hm(mine.data.checked) }))}</p>` : ""}`
    : busy || !mine ? `<p class="rt-note rt-wait" role="status">${esc(t("rt.loading"))}</p>`
      : `<p class="rt-note">${esc(t(mine.failed ? "rt.failed" : "rt.none"))}</p>${again}`;
  const html = `<h2 class="sr" id="h-routet">${esc(t("rt.title"))}</h2>
    <div class="rt-head"><button type="button" class="rt-way" data-all aria-label="${esc(t("rt.all", { from, to }))}"><span>${esc(from)}</span>${icon("go", 18)}<span>${esc(to)}</span></button>
      <button type="button" class="round" data-swap aria-label="${esc(t("rt.swap"))}">${icon("swap", 22)}</button></div>${body}`;
  if (html === drawn) return;
  const had = box.contains(document.activeElement) ? Object.keys(document.activeElement.dataset)[0] : null; // the same button keeps the focus
  drawn = box.innerHTML = html;
  if (had) (box.querySelector(`[data-${had}]`) || box.querySelector("[data-all]")).focus({ preventScroll: true });
}

/** Ask the planner, but only while the card is seen and not again within 90 s. */
async function load(force = false) {
  if (!visible()) return;
  await (placed ??= firstFix());                     // which end you are at decides the direction: one request, not two
  if (!visible()) return;
  const dir = way(), key = keyOf(dir);
  if (loading === key || (!force && kept?.key === key && Date.now() - kept.at < FRESH)) return;
  const mine = ++asking, [from, to] = ends(dir), at = Date.now();
  if (route.dir !== dir) save(route = { ...route, dir });
  loading = key;
  renderRoute();
  const old = kept?.key === key ? kept.data : null;
  let next;
  try { next = { key, at, data: await refreshServer({ from, to, time: null, prefer: route.prefer, dticket: route.dticket, show: ROWS }) }; } catch { next = { key, at, data: old, failed: true }; }
  if (mine !== asking) return;                       // another direction was asked for meanwhile
  loading = "";
  kept = next;
  renderRoute();
  if (key !== keyOf(way())) load();                  // your position came in meanwhile
}
/** If the location is allowed: wait a moment for it, but not longer. */
async function firstFix() {
  const asked = await navigator.permissions?.query({ name: "geolocation" }).catch(() => null);
  if (state.pos || asked?.state !== "granted") return;
  await new Promise((done) => { onFix(done); setTimeout(done, 1500); });
}
function look() {
  const on = visible();
  if (!on) { clearInterval(timer); timer = null; return; }
  timer ??= setInterval(tick, TICK);
  renderRoute();
  load();
}
/** Departed ones vanish, countdowns move on. Only when nothing is left the planner is asked again. */
function tick() {
  if (!visible()) return look();
  renderRoute();
  if (!upcoming(kept?.data, now()).length) load();
}

// ---- opening it as a list or as one trip ----
function show(i = null) {
  const dir = way(), [from, to] = ends(dir), data = kept?.key === keyOf(dir) ? kept.data : null;
  const query = { from, to, time: null, arriveBy: false, prefer: route.prefer, dticket: route.dticket };
  const place = (p) => ({ kind: "station", options: [], ...p });
  const text = t("q.fromTo", { from: from.name, to: to.name });
  if (!data?.trips?.length) return open({ text, picks: { fromPick: place(from), toPick: place(to) } }); // nothing here yet: an ordinary search
  open({ text, trips: data.trips, cancelled: data.cancelledDepartures || [], query, understood: { from: place(from), to: place(to), time: null, arriveBy: false, prefer: route.prefer, dticket: route.dticket }, trip: i });
}

// ---- the star above the results ----
/** The two ends of the search on screen. From your own position: the stop where the first ride starts. */
function searched() {
  const u = state.lastUnderstood, q = state.lastQuery, trip = state.trips.find((x) => !isCancelled(x) && x.legs.some((l) => !isWalk(l)));
  if (!u?.to?.place || !u.from || !q || !trip) return null;
  const ride = firstRide(trip), plain = (p) => ({ name: short(p.name), place: p.place });
  const a = u.from.kind === "gps" ? ride.fromPos && { name: short(ride.from), place: ride.fromPos.join(",") } : plain(u.from);
  return a && { a, b: plain(u.to), prefer: q.prefer || null, dticket: !!q.dticket };
}
export function renderPin() {
  const s = searched(), b = $("r-pin"), on = !!s && matches(route, s.a, s.b);
  b.hidden = !s;
  b.setAttribute("aria-pressed", on);
  b.innerHTML = `${icon("star", 20)}<span>${esc(t(on ? "rt.pinned" : "rt.pin"))}</span>`;
}
function pin() {
  const s = searched(), old = route;
  if (!s) return;
  if (matches(old, s.a, s.b)) {
    route = null;
    toast(t("rt.removed"), "good", { label: t("undo"), run: () => { save(route = old); renderPin(); look(); } });
  } else {
    route = { ...s, dir: "ab", at: null };
    toast(old ? t("rt.replaced", { from: short(old.a.name), to: short(old.b.name) }) : t("rt.saved"));
  }
  save(route);
  kept = null; loading = ""; asking++;
  renderPin();
  renderRoute();
}

/** openAnswer(what): show these connections as if they had been searched for. */
export function initRoute(openAnswer) {
  open = openAnswer;
  $("r-pin").addEventListener("click", pin);
  $("h-route").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.trip) return show(+b.dataset.trip);
    if ("all" in b.dataset) return show();
    if ("again" in b.dataset) return load(true);
    save(route = { ...route, dir: way() === "ab" ? "ba" : "ab", at: now() });
    asking++; loading = "";
    renderRoute();
    load();
  });
  onView(look);
  document.addEventListener("visibilitychange", look);
  onFix(() => { if (visible() && kept && !loading && kept.key !== keyOf(way())) look(); });
  addEventListener("online", () => { if (kept?.failed) load(true); });
  look();
}
