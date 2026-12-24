// The list of connections as a train graph: all rows share one time axis, so you see which one leaves first, takes
// longest and waits most before you read a number. Cancelled ones come last and crossed out.

import { $, esc, hm, dur, mins, dayLabel, changesText, short, lateLook, towards, notChecked } from "./util.js";
import { now } from "./clock.js";
import { isWalk, lineBadge, lateBy, sign, tripKey, colorOf, previousRide, stopWordInline, trackText } from "./transport.js";
import { t, locale } from "./i18n.js";
import { icon } from "./icons.js";
import { state } from "./state.js";
import { refreshServer } from "./api.js";
import { changePace } from "./pace.js";
import { getView, onView } from "./views.js";
import { toast } from "./dialog.js";

let onPick = () => {}, onAgain = () => {}, onHere = () => {};

export const firstRide = (trip) => trip.legs.find((l) => !isWalk(l)) || trip.legs[0];
export const isCancelled = (trip) => !!trip.cancelled || trip.legs.some((l) => l.cancelled && !isWalk(l));

/** When to go: { is: "in" (n minutes) | "now" | "tight" (you should have left already, n minutes' walk) | "departed" (by its live time) | "later" (over an hour away) } */
export function leaving(trip) {
  const left = (iso) => (Date.parse(iso) - now()) / 60000, first = firstRide(trip), dep = left(first.dep);
  if (dep < 0) return { is: isWalk(first) ? "now" : "departed" };
  const walk = trip.legs.slice(0, trip.legs.indexOf(first)).reduce((sum, l) => sum + l.minutes, 0);
  if (dep < walk) return { is: "tight", n: walk };
  const m = Math.floor(dep - walk);
  return m === 0 ? { is: "now" } : m < 60 ? { is: "in", n: m } : { is: "later" };
}
/** "go in 6 min" / "now" / "tight, 2 min walk" / "departed" / "" when it's hours away. */
export function countdown(trip) {
  const { is, n } = leaving(trip);
  return is === "later" ? "" : t(`cd.${is}`, { n });
}
/** The same, and the clock time when it's hours away. day: a time on the day that is already written above (otherwise today). */
export function leaveText(trip, day = now()) {
  const soonText = countdown(trip), label = dayLabel(trip.start);
  if (soonText) return soonText;
  return label && label !== dayLabel(day) ? t("cd.atDay", { day: label, time: hm(trip.start) }) : t("cd.at", { time: hm(trip.start) });
}
/** The longest wait between two rides, from 45 minutes on: { minutes, at }. */
export function longWait(trip) {
  let best = null;
  trip.legs.forEach((l, li) => {
    const before = previousRide(trip.legs, li);
    if (isWalk(l) || before < 0) return;
    const minutes = mins(trip.legs[before].arr, l.dep) - trip.legs.slice(before + 1, li).reduce((sum, w) => sum + w.minutes, 0);
    if (minutes >= 45 && minutes > (best?.minutes || 0)) best = { minutes, at: l.from };
  });
  return best;
}
const soon = (trip) => { const d = (Date.parse(trip.start) - now()) / 60000; return d <= 5 && Date.parse(firstRide(trip).dep) >= now(); };
/** A clock time (HTML): a minute or two late is a small "+1"; from 3 minutes on the time is red, the planned one struck through. */
export function clock(actual, planned) {
  const late = planned ? mins(planned, actual) : 0, look = lateLook(late);
  return look === "late" ? `<span class="late">${hm(actual)}</span> <s class="was">${hm(planned)}</s>` : look === "few" ? `${hm(actual)} <small class="few">+${late}</small>` : hm(actual);
}

const lost = (x) => x.legs.some((l, i) => changePace(x.legs, i)?.i === 4); // a change that fails now
function tagsOf(trip, trips) {
  if (lost(trip)) return "";
  if (trip.chance) return trip.chance.off ? "" : `<span class="tag lt">${esc(t("ah.tag", { line: trip.chance.line, time: hm(trip.chance.end) }))}</span>`; // tight: never "fastest"
  const ok = trips.filter((x) => !isCancelled(x) && !x.chance && !lost(x));
  const differ = (f) => new Set(ok.map(f)).size > 1;
  const best = (f) => ok.reduce((a, b) => (f(b) < f(a) ? b : a)); // the first of the best: one label, not four
  const tags = [];
  if (trip.vsTarget > 0) tags.push(`<span class="tag lt">${t("tag.late", { n: trip.vsTarget })}</span>`);
  else if (trip.vsTarget != null) tags.push(`<span class="tag ok">${trip.vsTarget < 0 ? t("tag.early", { n: -trip.vsTarget }) : t("tag.ontime")}</span>`);
  if (differ((x) => x.minutes) && trip === best((x) => x.minutes)) tags.push(`<span class="tag">${t("tag.fastest")}</span>`);
  if (differ((x) => x.transfers) && trip.transfers && trip === best((x) => x.transfers)) tags.push(`<span class="tag">${t("tag.fewest")}</span>`);
  return tags.join("");
}

/** A train that doesn't run today, in its place between the others. Nothing to tap. */
const goneRow = (d, cls) => `<li class="gonerow${cls}"><span class="con-time"><b>${hm(d.planned)}</b></span><span class="con-main"><span class="con-lines">${lineBadge(d)}<span class="g-to">${esc(short(towards(d)))}</span></span></span><strong class="gonetag">${icon("alert", 18)}${t("cancelled")}</strong></li>`;

/** Due now, or just gone by the timetable: you can see whether it's there, the app can't. */
const hereRow = (d) => `<li class="hererow"><span class="con-time"><b>${hm(d.dep)}</b></span><span class="con-main"><span class="con-lines">${lineBadge(d)}<span class="g-to">${esc(short(towards(d)))}</span></span><small>${t(d.realTime ? "ah.leaving" : "ah.here")}${d.track ? `, ${esc(stopWordInline(d))} ${esc(trackText(d.track))}` : ""}</small></span><button type="button" class="btn" data-here>${t("b.imOn")}</button></li>`;

let known = new Set(), knownFor = null;
/** The list: connections, with cancelled departures at their time in between. */
function rows() {
  const waiting = [...(state.cancelled || [])].sort((a, b) => Date.parse(a.planned) - Date.parse(b.planned));
  const out = [];
  if (knownFor !== state.lastUnderstood) { known = new Set(); knownFor = state.lastUnderstood; }
  let n = 0;
  const enter = (key) => { // only rows that are new slide in, one after another
    if (known.has(key)) return "";
    known.add(key);
    return ` in" style="--i:${Math.min(n++, 8)}`;
  };
  const gone = (d) => goneRow(d, enter(d.tripId || d.line + d.planned));
  state.trips.forEach((trip, i) => {
    const at = isCancelled(trip) ? Infinity : Date.parse(firstRide(trip).dep);
    while (waiting.length && Date.parse(waiting[0].planned) <= at) out.push(gone(waiting.shift()));
    out.push(row(trip, i, enter(tripKey(trip) || trip.start)));
  });
  return [state.here && now() - Date.parse(state.here.dep) < (state.here.realTime ? 1.5 : 6) * MIN ? hereRow(state.here) : "", ...out, ...waiting.map(gone)].join("");
}

// ---- the time axis all rows share ----
const MIN = 60000, STEPS = [5, 10, 15, 30, 60, 120, 180, 360, 720];
let axis = { from: 0, to: 1, live: false };
const at = (time) => ((time - axis.from) / (axis.to - axis.from)) * 100;
/** From now (or from the first departure, if that is over an hour away) to the last arrival shown. */
function setAxis() {
  const runs = state.trips.filter((x) => !isCancelled(x)), list = runs.length ? runs : state.trips;
  if (!list.length) return;
  const first = Math.min(...list.map((x) => Date.parse(x.start))), last = Math.max(...list.map((x) => Date.parse(x.end)));
  const live = first - now() < 60 * MIN && last > now(), from = live ? Math.min(first, now()) : first;
  const all = Math.max(5 * MIN, last - from);
  axis = { from: from - all * 0.035, to: last, live };
}
/** The clock times above the list. Every ribbon has fine lines at the same times (--ticks). */
function scale() {
  const minutes = (axis.to - axis.from) / MIN, step = STEPS.find((x) => minutes / x <= 4.5) || 1440;
  const [h, m] = hm(new Date(axis.from).toISOString()).split(":").map(Number); // round times on a German clock, not in UTC
  const ticks = [];
  for (let t0 = Math.floor(axis.from / MIN) * MIN + (step - ((h * 60 + m) % step)) * MIN; t0 < axis.to; t0 += step * MIN) {
    if (at(t0) > 5 && at(t0) < 93 && !(axis.live && Math.abs(at(t0) - at(now())) < 13)) ticks.push(t0);
  }
  $("r-list").style.setProperty("--ticks", `linear-gradient(90deg,transparent 0${ticks.map((x) => { const p = `${at(x).toFixed(2)}%`; return `,transparent calc(${p} - .5px),rgb(255 255 255/.22) calc(${p} - .5px) calc(${p} + .5px),transparent calc(${p} + .5px)`; }).join("")},transparent 100%)`);
  $("r-axis").innerHTML = ticks.map((x) => `<i style="transform:translateX(${at(x).toFixed(2)}%)"><span>${hm(new Date(x).toISOString())}</span></i>`).join("")
    + (axis.live ? `<i class="now" style="transform:translateX(${at(now()).toFixed(2)}%)"><span>${esc(t("rs.now"))}</span></i>` : "");
  mark();
}
/** Where "now" is, on the scale and in every ribbon. */
function mark() {
  const x = `${Math.min(100, at(now())).toFixed(2)}%`, line = $("r-axis").querySelector(".now");
  if (line) line.style.transform = `translateX(${x})`;
  $("r-list").classList.toggle("live", axis.live);
  $("r-list").style.setProperty("--now", x);
}
/** One connection as a ribbon: a piece per ride in its line's colour, dots where you walk or wait. */
function ribbon(trip) {
  const piece = (from, to, cls, color) => {
    const a = Math.max(0, at(from)), b = Math.min(100, at(to));
    return b > a ? `<i class="${cls}" style="left:${a.toFixed(2)}%;width:${(b - a).toFixed(2)}%${color ? `;--c:${color}` : ""}"></i>` : "";
  };
  const rides = trip.legs.filter((l) => !isWalk(l));
  // the gap between two rides turns red when hardly any time is left after the walk
  const tight = trip.legs.map((l, i) => {
    const before = trip.legs.slice(0, i).findLastIndex((x) => !isWalk(x));
    if (isWalk(l) || before < 0 || l.cancelled || trip.legs[before].cancelled) return "";
    const from = Date.parse(trip.legs[before].arr), to = Date.parse(l.dep), walk = trip.legs.slice(before + 1, i).reduce((sum, w) => sum + w.minutes, 0);
    return (to - from) / MIN - walk <= 2 ? piece(from, to, "way tight") : "";
  }).join("");
  return `<span class="rib" aria-hidden="true"><span>${piece(Date.parse(trip.start), Date.parse(trip.end), "way")}${tight}${rides.map((l) => piece(Date.parse(l.dep), Date.parse(l.arr), l.cancelled ? "ride out" : "ride", colorOf(l.mode))).join("")}</span></span>`;
}

const cd = (trip) => { const { is } = leaving(trip); return `cd${is === "later" ? " later" : soon(trip) ? " soon" : ""}`; };
const cdText = (trip) => leaveText(trip, firstRide(state.trips[0]).dep);
/** The first one you can still take. */
const firstOpen = () => state.trips.findIndex((x) => !isCancelled(x) && !x.chance && leaving(x).is !== "departed");

function row(trip, i, cls) {
  const first = firstRide(trip), off = isCancelled(trip), late = off ? 0 : lateBy(first), look = lateLook(late);
  const lines = trip.legs.filter((l) => !isWalk(l)).map((l) => `<span class="${l.cancelled ? "gone" : ""}">${lineBadge(l)}</span>`).join("");
  const why = off ? trip.legs.find((l) => l.cancelled && !isWalk(l)) : null;
  const note = off ? "" : look === "late" ? `<em><s class="was">${hm(first.depPlanned)}</s> <span class="late">+${late}</span></em>` : look === "few" ? `<em class="few">+${late}</em>`
    : first.realTime && trip.checked !== false ? `<em class="ontime">${t("ontime")}</em>` : "";
  const tags = off ? "" : tagsOf(trip, state.trips), wait = off ? null : longWait(trip);
  return `<li class="${cls}"><button type="button" class="con${off ? " off" : i === firstOpen() ? " first" : ""}" data-i="${i}" data-key="${esc(tripKey(trip) + firstRide(trip).depPlanned)}">
    <span class="c-top"><span class="c-dep"><span class="sr">${esc(t("rs.dep"))} </span><b${look === "late" ? ' class="late"' : ""}>${hm(off ? first.depPlanned || first.dep : first.dep)}</b>${note}</span><span class="c-arr"><span class="sr">${esc(t("arr"))} </span><b>${hm(trip.end)}</b></span></span>
    ${ribbon(trip)}
    <span class="c-low"><span class="con-lines">${lines || `${icon("walk", 20)} ${t("kind.walk")}`}</span>${off
      ? `<strong class="gonetag">${icon("alert", 18)}${esc(why ? t("live.cancelled", { line: why.line }) : t("cancelled"))}</strong>`
      : `<span class="c-facts"><span>${dur(trip.minutes)}</span> <span>${changesText(trip.transfers)}</span></span>${sign(first)}${tags}<span class="c-foot">${notChecked(trip) ? `<small>${t("unchecked")}</small>` : ""}<span class="${cd(trip)}" data-cd="${i}">${esc(cdText(trip))}</span></span>`}</span>
    ${wait ? `<small class="c-wait">${icon("clock", 18)}${esc(t("rs.wait", { time: dur(wait.minutes), stop: short(wait.at).replace(/,? (Bahnhof|Bf)$/, "") }))}</small>` : ""}
  </button></li>`;
}

/** "Darmstadt -> Frankfurt, leaving now", with "Did you mean…" when a place could be something else. */
function renderHead() {
  const u = state.lastUnderstood;
  $("r-head").innerHTML = u ? "" : `<button type="button" class="asked" id="r-edit" aria-label="${esc(`${state.lastText}. ${t("edit")}`)}"><span><b>${esc(state.lastText)}</b></span>${icon("edit", 20)}</button>`; // not understood: the question as you wrote it
  if (!u) return;
  const name = (p) => (!p ? "?" : p.kind === "gps" ? t("loc.yours") : short(p.name));
  const when = u.time
    ? `${t(u.arriveBy ? "und.arriveBy" : "und.leaveAt")} ${new Date(u.time).toLocaleString(locale(), { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" })}`
    : t("und.now");
  const wishes = [when, u.prefer === "fastest" && t("tg.fastest"), u.prefer === "fewest_changes" && t("tg.fewest"), u.prefer === "no_highspeed" && t("und.regional"), u.dticket && "Deutschlandticket"].filter(Boolean).join(" · ");
  const alts = [["fromPick", u.from], ["toPick", u.to]].filter(([, p]) => p?.options?.length && !state.picks[p === u.from ? "fromPick" : "toPick"]);
  $("r-head").innerHTML = `<button type="button" class="asked" id="r-edit" aria-label="${esc(`${name(u.from)} – ${name(u.to)}, ${wishes}. ${t("edit")}`)}">
      <span><span class="a-way"><b>${esc(name(u.from))}</b>${icon("go", 18)}<b>${esc(name(u.to))}</b></span><small>${esc(wishes)}</small></span>${icon("edit", 20)}</button>
    ${(u.ignored || []).filter((x) => ["via", "last", "back"].includes(x)).map((x) => `<p class="ignored">${esc(t(`ig.${x}`))}</p>`).join("")}
    ${u.leftOut ? `<p class="ignored">${t("und.leftOut", { word: esc(u.leftOut) })}</p>` : ""}
    ${alts.length ? `<details class="mean"${alts.some(([, p]) => p.unknown) ? " open" : ""}><summary>${t("und.wrong")}</summary>${alts.map(([key, p]) => `<p>${t("und.insteadOf", { name: esc(p.name) })}</p>
      <div class="chips">${p.options.map((o, i) => `<button type="button" class="chip" data-mean="${key}" data-n="${i}">${esc(o.name)}</button>`).join("")}</div>`).join("")}</details>` : ""}`;
}

export function renderResults(answer) {
  renderHead();
  const day = state.trips.length ? dayLabel(firstRide(state.trips[0]).dep) : "";
  const tricky = state.lastQuery?.arriveBy || isCancelled(state.trips[0] || { legs: [] }); // otherwise the list says it all
  $("r-answer").textContent = answer || "";
  $("r-answer").hidden = !answer || !tricky;
  $("r-day").textContent = day ? day[0].toUpperCase() + day.slice(1) : "";
  $("r-walk").hidden = !state.walk;
  if (state.walk) $("r-walk").innerHTML = `${icon("walk", 20)}<span>${esc(t("rs.walk", { n: state.walk }))}</span>`;
  setAxis();
  scale();
  $("r-list").innerHTML = rows();
  $("r-later").hidden = !state.trips.length || !!state.lastQuery?.arriveBy || state.lastQuery === lastPage;
}
/** The same list with new times. What had the focus keeps it. */
export function redrawList() {
  const el = document.activeElement, here = !!el?.closest?.("#r-list [data-here]"), at = el?.closest?.("#r-list [data-i]")?.dataset.key;
  setAxis();
  scale();
  $("r-list").innerHTML = rows();
  if (here || at) (here ? $("r-list").querySelector("[data-here]") : [...$("r-list").querySelectorAll("[data-key]")].find((x) => x.dataset.key === at))?.focus({ preventScroll: true });
}
let lastPage = null; // the search that has nothing later any more

/** "Later connections": the same trip, planned from after the last one shown. */
async function later() {
  const b = $("r-later"), last = state.trips.filter((x) => x.vsTarget == null).map((x) => x.start).sort().pop();
  const query = state.lastQuery;
  if (!last || !query) return;
  b.disabled = true;
  try {
    const { trips } = await refreshServer({ ...query, time: new Date(Date.parse(last) + 60000).toISOString(), arriveBy: false });
    if (state.lastQuery !== query) return; // you searched for something else meanwhile
    const key = (x) => x.start + x.end + x.legs.map((l) => l.line).join();
    const seen = new Set(state.trips.map(key));
    const more = trips.filter((x) => !seen.has(key(x))), all = [...state.trips, ...more];
    if (!more.length) { lastPage = query; b.hidden = true; return; }
    state.trips = [...all.filter((x) => !isCancelled(x)), ...all.filter(isCancelled)];
    renderResults($("r-answer").textContent);
  } catch (e) { if (state.lastQuery === query) toast(e.offline ? e.message : t("rs.laterFail"), "warn"); } finally { b.disabled = false; }
}

/** onPickTrip(i): a connection was tapped. askAgain(): search again with the corrected place. */
export function initResults(onPickTrip, askAgain, edit, onBoard = () => {}) {
  onPick = onPickTrip; onAgain = askAgain; onHere = onBoard;
  $("r-list").parentElement.insertAdjacentHTML("beforebegin", '<p class="walkline" id="r-walk" hidden></p>');
  $("r-list").addEventListener("click", (e) => { if (e.target.closest("[data-here]") && state.here) return onHere(state.here); const b = e.target.closest(".con"); if (b) onPick(+b.dataset.i); });
  $("r-list").addEventListener("animationend", (e) => { const li = e.target.closest("li"); if (e.animationName === "rib" || !li.querySelector(".rib")) li.classList.remove("in"); });
  // tell the station view which departure you're looking at
  let told = null;
  const tell = (b) => {
    const trip = b && state.trips[+b.dataset.i];
    if ((trip || null) === told) return;
    told = trip || null;
    const ride = told && firstRide(told);
    document.dispatchEvent(new CustomEvent("result-focus", { detail: ride ? { tripId: ride.tripId, line: ride.line, dep: ride.dep } : null }));
  };
  for (const type of ["pointerover", "focusin"]) $("r-list").addEventListener(type, (e) => tell(e.target.closest(".con")));
  for (const type of ["pointerleave", "focusout"]) $("r-list").addEventListener(type, () => tell(null));
  onView((v) => { if (v !== "results") tell(null); });
  $("r-later").addEventListener("click", later);
  $("r-head").addEventListener("click", (e) => {
    if (e.target.closest("#r-edit")) return edit();
    const b = e.target.closest("[data-mean]");
    if (!b) return;
    const place = b.dataset.mean === "fromPick" ? state.lastUnderstood.from : state.lastUnderstood.to;
    state.picks[b.dataset.mean] = place.options[+b.dataset.n];
    onAgain();
  });
  setInterval(() => { // keep "in 7 min" ticking
    if (getView() !== "results") return;
    document.querySelectorAll("[data-cd]").forEach((el) => {
      const trip = state.trips[+el.dataset.cd];
      if (trip) { el.textContent = cdText(trip); el.className = cd(trip); }
    });
    const first = firstOpen();
    document.querySelectorAll("#r-list .con").forEach((el) => el.classList.toggle("first", +el.dataset.i === first));
    mark();
  }, 10000);
}
