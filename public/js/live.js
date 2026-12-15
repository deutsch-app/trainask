// Live updates: re-check the chosen connection every minute and warn about delays, platform changes,
// cancellations and missed changes. No AI is used here.

import { $, esc, hm, buzz } from "./util.js";
import { t } from "./i18n.js";
import { isWalk, lateBy, legKey, tripKey } from "./transport.js";
import { state, currentTrip } from "./state.js";
import { refreshServer } from "./api.js";
import { changePace } from "./pace.js";
import { renderOptions } from "./options.js";
import { renderJourney } from "./journey.js";
import { drawTrip } from "./map.js";

const EVERY = 60_000; // ms between checks
let timer = null;
let lastCheck = 0;
let busy = false;
let finished = false;

// ---- the "● Live · checked 20 s ago" label ----
export function updateLabel() {
  if (!state.lastQuery || $("journey").hidden) { $("live").innerHTML = ""; return; }
  const s = Math.round((Date.now() - lastCheck) / 1000);
  if (finished) { $("live").textContent = t("live.finished"); return; }
  const text = s < 10 ? t("live.now") : s < 60 ? t("live.s", { n: s }) : t("live.min", { n: Math.round(s / 60) });
  $("live").innerHTML = `<i></i>${esc(text)}`;
}

export function startLive() {
  clearInterval(timer);
  lastCheck = Date.now();
  finished = false;
  updateLabel();
  timer = setInterval(() => { if (!document.hidden) refresh(); }, EVERY);
}
export function stopLive() { clearInterval(timer); }

// ---- what changed between two versions of the same connection ----
function whatChanged(before, after) {
  const messages = [];
  const old = new Map(before.legs.map((l) => [legKey(l), l]));
  after.legs.forEach((leg, li) => {
    if (isWalk(leg)) return;
    const was = old.get(legKey(leg));
    if (!was) return;

    if (leg.cancelled && !was.cancelled) messages.push({ li, level: "bad", urgent: true, text: t("live.cancelled", { line: leg.line }) });
    else if (lateBy(leg) !== lateBy(was)) messages.push({
      li, level: lateBy(leg) > lateBy(was) ? "warn" : "good",
      text: lateBy(leg) > 0 ? t("live.late", { line: leg.line, n: lateBy(leg), time: hm(leg.dep) }) : t("live.ontime", { line: leg.line }),
    });

    if (leg.track && (was.track || "") !== leg.track) {
      messages.push({ li, level: "warn", text: `${t("live.track", { line: leg.line, track: leg.track })}${was.track ? t("live.trackWas", { track: was.track }) : ""}.` });
    }

    // does the change before this ride now need you to jog / run – or is it impossible?
    const pace = changePace(after.legs, li), oldPace = changePace(before.legs, before.legs.indexOf(was));
    if (pace && pace.i >= 2 && (!oldPace || pace.i > oldPace.i)) messages.push(pace.i === 4
      ? { li, level: "bad", urgent: true, text: t("live.missed", { line: leg.line }) }
      : { li, level: "warn", urgent: pace.i === 3, text: t("live.pace", { line: leg.line, pace: pace.label, kmh: pace.kmh }) });
  });
  return messages;
}

/** The ride you're on + a freshly planned rest = one trip. */
function withHead(head, t) {
  const legs = [...head, ...t.legs];
  return { ...t, legs, start: head[0].dep, minutes: Math.round((new Date(t.end) - new Date(head[0].dep)) / 60000),
    transfers: Math.max(0, legs.filter((l) => !isWalk(l)).length - 1) };
}

// ---- the alert at the top ----
let hideTimer = null;
export function showAlert(messages, { offerNewRoute = false } = {}) {
  $("tmsg").innerHTML = messages.map((m) => `<li class="t-${m.level}"><b>${m.level === "good" ? "✓" : "!"}</b><span>${esc(m.text)}</span></li>`).join("");
  $("tnew").hidden = !offerNewRoute;
  $("toast").hidden = false;
  buzz(offerNewRoute ? [60, 80, 60] : 30);
  clearTimeout(hideTimer);
  if (!offerNewRoute) hideTimer = setTimeout(hideAlert, 12000);
}
export const hideAlert = () => { $("toast").hidden = true; };

// ---- one check ----
async function refresh() {
  if (!state.lastQuery || busy || !state.trips.length) return;
  const trip = currentTrip();
  if (Date.now() > new Date(trip.end).getTime() + 10 * 60000) { stopLive(); finished = true; updateLabel(); return; }

  busy = true;
  $("live").classList.add("busy");
  try {
    // After "I took another one" the ride you're on (head) stays in front; only the rest is planned again.
    const { head = [], ...query } = state.lastQuery;
    const restStart = trip.legs[head.length]?.dep || trip.start;
    const time = new Date(new Date(restStart).getTime() - 5 * 60000).toISOString(); // a bit before, so it's surely included
    const { trips: planned } = await refreshServer({ ...query, time, arriveBy: false });
    const trips = head.length ? planned.map((t) => withHead(head, t)) : planned;
    lastCheck = Date.now();

    const fresh = trips.find((t) => tripKey(t) === tripKey(trip));
    if (!fresh) return showAlert([{ level: "bad", text: t("live.gone") }], { offerNewRoute: true });

    if (trip.vsTarget != null) fresh.vsTarget = trip.vsTarget + Math.round((new Date(fresh.end) - new Date(trip.end)) / 60000);
    const messages = whatChanged(trip, fresh);
    state.trips[state.sel] = fresh;
    if (messages.length) {
      renderOptions();
      renderJourney({ flash: messages.map((m) => m.li) });
      drawTrip(fresh, { keep: true, activeLeg: state.activeLeg });
      $("answer").innerHTML = `<span>${esc(t("live.updated", { time: hm(new Date().toISOString()), text: messages.map((m) => m.text).join(" ") }))}</span>`;
      showAlert(messages, { offerNewRoute: messages.some((m) => m.urgent) });
    }
  } catch {
    // network hiccup – try again next minute
  } finally {
    busy = false;
    $("live").classList.remove("busy");
    updateLabel();
  }
}

/** "Find another way": plan again from where you are now (or the original start), leaving now. */
export async function findAnotherWay() {
  hideAlert();
  const from = state.pos ? { name: t("loc.yours"), place: `${state.pos.lat},${state.pos.lon}` } : state.lastQuery.from;
  const { head, ...query } = state.lastQuery; // a new plan from here: forget the ride from "I took another one"
  try {
    const { trips } = await refreshServer({ ...query, from, time: new Date().toISOString(), arriveBy: false });
    if (!trips.length) throw new Error(t("live.noOther"));
    Object.assign(state, { trips, sel: 0, activeLeg: null, lastQuery: { ...query, from } });
    state.answers = null;
    $("answer").innerHTML = `<span>${esc(t("live.newRoute", { n: trips.length }))}</span>`;
    renderOptions();
    renderJourney({ fresh: true });
    drawTrip(currentTrip());
    startLive();
  } catch (e) {
    showAlert([{ level: "bad", text: e.message }]);
  }
}

export function initLive() {
  setInterval(updateLabel, 10000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.lastQuery && Date.now() - lastCheck > 30000) refresh(); // back in the app
  });
  $("tclose").addEventListener("click", hideAlert);
  $("tnew").addEventListener("click", findAnotherWay);
}
