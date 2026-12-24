// "Which one am I in?" – the vehicles that fit your movement (GPS trail against everything running near you) and the
// departures at your stop, in one list you can tap right away. While it's open the list keeps getting better.
// After you confirm, the rest of the trip is planned from that vehicle.

import { esc, hm, minutesFromNow, metersBetween, storage } from "./util.js";
import { t } from "./i18n.js";
import { isWalk, trackText, lineBadge, stopWord } from "./transport.js";
import { state, liveTrip } from "./state.js";
import { departuresServer, detectServer, switchServer, askServer } from "./api.js";
import { openDialog, updateDialog, closeDialog, toast } from "./dialog.js";
import { startRide, answerRide } from "./ride.js";
import { icon } from "./icons.js";
import { inPocket, afterPocket } from "./pocket.js";

const AGAIN = 10_000, LONGEST = 5 * 60_000; // look again every 10 s, for 5 minutes at most

let found = [];      // what's in the list, in order
let search = null;   // the search that's running: { likely, near, stop, sure, all, … }
let changedAt = 0;   // when rows last moved, so a tap doesn't hit the wrong one
const loading = (text) => `<p class="wait">${esc(text)}</p>`;
const myRide = () => (state.live && state.where?.li >= 0 ? liveTrip().legs[state.where.li] : null);

/** One departure or vehicle to tap (HTML). */
export function vehicleRow(d, i, pick = "ride") {
  const m = d.dep ? minutesFromNow(d.dep) : null;
  const late = d.dep && d.planned ? Math.max(0, Math.round((Date.parse(d.dep) - Date.parse(d.planned)) / 60000)) : 0;
  const when = d.cancelled ? `<strong class="gonetag">${t("cancelled")}</strong>`
    : d.dep ? `<b>${m < 0 ? t("ago", { n: -m }) : m === 0 ? t("cd.now") : t("inMin", { n: m })}</b><small>${late ? `<s class="was">${hm(d.planned)}</s> <span class="late">${hm(d.dep)}</span>` : hm(d.dep)}</small>` : "";
  return `<button type="button" class="dep${d.cancelled ? " off" : ""}" data-pick="${pick}" data-i="${i}" data-key="${esc(d.tripId || i)}"${d.cancelled && pick === "ride" ? " disabled" : ""}>
    ${lineBadge(d)}<span class="dep-to">${esc(d.headsign)}${d.track && !d.cancelled ? `<small>${stopWord(d)} ${esc(trackText(d.track))}</small>` : ""}${!d.dep && d.next ? `<small>${t("b.next")}: ${esc(d.next.name)}</small>` : ""}</span><span class="dep-when">${when}</span></button>`;
}

function askWhere(d) {
  openDialog(t("on.whereTo", { line: d.line }), `<form class="ask1"><input id="on-to" autocomplete="off" value="${esc(state.lastQuery?.to?.name || "")}" placeholder="${esc(t("q.ph"))}" aria-label="${esc(t("q.ph"))}" required><button class="btn main">${t("on.plan")}</button></form><p id="on-err" class="late" role="alert"></p>`, async (form) => {
    const to = form.querySelector?.("#on-to")?.value.trim();
    if (!to) return;
    const b = form.querySelector("button");
    b.disabled = true;
    // the search finds the place; the route itself is planned from the vehicle
    const { ok, data } = await askServer({ text: state.pos ? t("q.to", { to }) : t("q.fromTo", { from: d.stop, to }), dticket: state.dticket, ...(state.pos || {}) })
      .catch((e) => ({ ok: false, data: { error: e.message } })); // no internet: what you typed stays, and you can try again
    b.disabled = false;
    if (!b.isConnected || !document.getElementById("dialog").open) return; // closed meanwhile
    const place = data.query?.to || (data.understood?.to && { name: data.understood.to.name, place: data.understood.to.place });
    if (!place?.place) { const el = document.getElementById("on-err"); if (el) el.textContent = data.error || t("err.generic"); return; }
    if (!ok || place) go(d, place);
  });
  document.getElementById("on-to")?.focus();
  document.getElementById("on-to")?.select(); // the last place you asked for, typed over at once
}

/** Plan on from the vehicle you're in, or from one that comes in a few minutes. inside: you said you're in it. */
export async function go(d, to = state.run?.lastQuery?.to || null, { inside = false } = {}) {
  if (!to) return askWhere(d);
  openDialog(`${d.line} → ${d.headsign}`, loading(t("on.planning")));
  try {
    const data = await switchServer({ tripId: d.tripId, stopId: d.stopId, dep: d.planned || d.dep, to, prefer: state.lastQuery?.prefer, dticket: state.lastQuery?.dticket ?? state.dticket });
    closeDialog();
    const same = !!liveTrip() && to === state.run.lastQuery?.to; // another train on the same journey: "later than planned" still means your first plan
    Object.assign(state, { trips: data.trips, sel: 0, lastQuery: data.query, lastUnderstood: null });
    // found by its movement (no departure time): you're in it. From the departures: only if it's due, a late one is still to come
    startRide({ aboard: inside || !d.dep || Date.parse(d.dep) < Date.now() + 90_000, same });
  } catch (e) {
    openDialog(`${d.line} → ${d.headsign}`, `<p role="alert">${esc(e.message)}</p><div class="stack"><button type="button" class="btn main" data-pick="again">${esc(t("err.again"))}</button></div>`, () => go(d, to, { inside }));
  }
}

const pick = (b) => {
  if (Date.now() - changedAt < 400) return; // the list moved under your finger
  const field = b.querySelector?.("#on-stop");
  if (field) { const v = field.value.trim(); return v ? useStop(null, v) : undefined; }
  const what = b.dataset.pick, d = found[+b.dataset.i], ride = myRide();
  if (what === "all") { search.all = true; return draw(); }
  if (what === "stop") { const x = knownStops()[+b.dataset.i]; return useStop(x.place, x.name); }
  search = null;
  if (what === "ride" && d.tripId !== ride?.tripId) return go(d);
  closeDialog();
  answerRide(what === "ride" ? "aboard" : what);
};

/** On a trip: "I'm on it after all" / "I'm not on board". */
function answers(ride) {
  if (!ride) return "";
  const riding = ["onboard", "alight"].includes(state.where.state);
  return `<div class="stack">${riding ? `<button type="button" class="btn" data-pick="off">${icon("exit")}${t("on.gotOff")}</button><button type="button" class="btn" data-pick="missed">${icon("still")}${t("on.notAboard", { line: esc(ride.line) })}</button>`
    : `<button type="button" class="btn" data-pick="aboard">${icon("check")}${t("on.iAm", { line: esc(ride.line) })}</button>`}</div>`;
}

const list = (rows, from) => `<div class="deps">${rows.map((d, i) => vehicleRow(d, from + i)).join("")}</div>`;

/** Show what's known so far. */
function draw() {
  const s = search, only = s.sure && !s.all;
  const likely = only ? s.likely.slice(0, 1) : s.likely;
  const near = only ? [] : s.near.filter((d) => !likely.some((x) => x.tripId === d.tripId));
  const before = found.map((d) => d.tripId).join();
  found = [...likely, ...near];
  if (before !== found.map((d) => d.tripId).join()) changedAt = Date.now();
  const body = [
    !only && s.looking && found.length ? `<p class="hint">${t("on.improving")}</p>` : "",
    likely.length ? (near.length ? `<h3>${t("on.likely")}</h3>` : "") + list(likely, 0) : "",
    near.length ? `<h3>${esc(t("on.fromStop", { stop: s.stop }))}</h3>` + list(near, likely.length) : "",
    !state.pos && !s.waiting ? stopForm(s) : !found.length ? (s.waiting ? loading(t("on.detecting")) : `<p>${esc(s.error || t("on.noneNear"))}</p>`) : "",
    only ? `<div class="stack"><button type="button" class="btn" data-pick="all" data-key="all">${icon("clock")}${t("on.showList")}</button></div>` : "",
    answers(myRide()),
  ].join("");
  const title = t(only ? "on.thisOne" : "on.which");
  if (s.title === title && s.body === body) return;
  const same = s.title === title;
  Object.assign(s, { title, body });
  if (same) return updateDialog(body);
  openDialog(title, body, pick);
}

/** Without GPS: name the stop where you got on (or the next one). The stops of your trip and recent places are one tap away. */
function knownStops() {
  const trip = liveTrip() || state.trips[state.sel], out = [];
  for (const l of trip?.legs || []) if (!isWalk(l) && l.fromStopId) out.push({ name: l.from, place: { stopId: l.fromStopId } });
  let recent = [];
  try { recent = JSON.parse(storage.get("recent")) || []; } catch { /* none */ }
  for (const p of recent.flatMap((r) => [r.from, r.to])) {
    if (p?.kind !== "station" || !p.place) continue;
    const [lat, lon] = p.place.split(",").map(Number);
    out.push({ name: p.name, place: { lat, lon } });
  }
  return out.filter((x, i) => out.findIndex((y) => y.name === x.name) === i).slice(0, 5);
}
const stopForm = (s) => `<form class="ask1"><label for="on-stop">${t("on.stopHint")}</label><input id="on-stop" data-key="stop" autocomplete="off" value="${esc(s.typed)}" placeholder="${esc(t("on.stopPh"))}" required><button class="btn main">${t("on.stopGo")}</button></form>
  ${s.error ? `<p class="late" role="alert">${esc(s.error)}</p>` : ""}<div class="chips">${knownStops().map((x, i) => `<button type="button" class="chip" data-pick="stop" data-i="${i}" data-key="stop${i}">${esc(x.name)}</button>`).join("")}</div>`;

async function useStop(place, typed) {
  const s = search;
  s.typed = typed;
  if (!place) { // the normal search knows every stop: ask it for this name (no AI needed for "from X to X")
    const { data } = await askServer({ text: t("q.fromTo", { from: typed, to: typed }) }).catch((e) => ({ data: { error: e.message } }));
    const found = data.understood?.from?.place;
    if (search !== s) return;
    if (!found) { s.error = data.error || t("err.generic"); s.body = null; return draw(); }
    const [lat, lon] = found.split(",").map(Number);
    place = { lat, lon };
  }
  Object.assign(s, { place, near: [] });
  await loadNear(s);
  if (search === s) { s.body = null; draw(); }
}

/** Departures at the stop you're at (or where this ride starts). */
async function loadNear(s) {
  const ride = myRide();
  s.error = "";
  const atStop = ride?.fromStopId && (!state.pos || !ride.fromPos || metersBetween([state.pos.lat, state.pos.lon], ride.fromPos) < 600);
  const body = s.place ? s.place : atStop ? { stopId: ride.fromStopId } : state.pos ? { ...state.pos } : null;
  if (!body) return;
  try {
    const data = await departuresServer(body);
    Object.assign(s, { near: data.departures, stop: data.stop });
  } catch (e) { s.error = e.message; }
}

/** Compare your trail with every vehicle around. The rows keep their place; new ones are added below. */
async function loadLikely(s) {
  if (!state.fixes.length) return;
  try {
    const prefer = state.live ? liveTrip().legs.filter((l) => !isWalk(l)).map((l) => l.tripId).filter(Boolean) : [];
    const r = await detectServer({ fixes: state.fixes, prefer });
    const now = r.candidates || [], has = (rows, d) => rows.some((x) => x.tripId === d.tripId);
    s.sure = r.sure && now.length > 0;
    s.likely = s.sure ? now : [...s.likely.filter((d) => has(now, d)).map((d) => now.find((x) => x.tripId === d.tripId)), ...now.filter((d) => !has(s.likely, d))];
  } catch { /* the departures still work */ }
}

/**
 * Find out which vehicle you're in.
 * quiet: the app noticed it by itself – only speak up when it's sure, and never switch without your OK
 */
export async function findMyRide({ quiet = false } = {}) {
  const dialog = document.getElementById("dialog");
  if (quiet && dialog.open) return;
  if (quiet && inPocket()) return afterPocket(() => findMyRide({ quiet }));
  const s = { likely: [], near: [], stop: "", sure: false, all: false, waiting: !quiet, looking: !quiet, error: "", title: "", body: "", typed: "", place: null };
  if (quiet) {
    await loadLikely(s);
    if (inPocket()) return afterPocket(() => findMyRide({ quiet }));   // put away meanwhile
    if (!s.sure || s.likely[0].tripId === myRide()?.tripId || dialog.open || !state.live) return;
    search = s; found = [];
    return draw();
  }
  search = s; found = [];
  const open = () => search === s && dialog.open;
  draw();
  const show = () => {
    if (!open()) return;
    const ride = myRide();
    if (s.sure && !s.all && s.likely[0].tripId === ride?.tripId) { search = null; closeDialog(); answerRide("aboard"); return toast(t("on.rightOne", { line: ride.line })); }
    draw();
  };
  // whatever comes first is shown first
  await Promise.all([loadNear(s).then(show), loadLikely(s).then(show)]);
  s.waiting = false;
  show();
  const until = Date.now() + LONGEST;
  while (open() && !s.sure && Date.now() < until) {
    await new Promise((r) => setTimeout(r, AGAIN));
    if (!open()) return;
    if (!s.near.length) await loadNear(s);
    await loadLikely(s);
    show();
  }
  s.looking = false;
  show();
}
