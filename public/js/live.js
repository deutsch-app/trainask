// Live updates: re-check the chosen connection every minute and warn about delays, platform changes,
// cancellations and missed changes. No AI is used here.

import { $, esc, hm, buzz } from "./util.js";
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

// ---- the "● Live · checked 20 s ago" label ----
function updateLabel() {
  if (!state.lastQuery || $("journey").hidden) { $("live").innerHTML = ""; return; }
  const s = Math.round((Date.now() - lastCheck) / 1000);
  $("live").innerHTML = `<i></i>Live · checked ${s < 10 ? "just now" : s < 60 ? `${s} s ago` : `${Math.round(s / 60)} min ago`}`;
}

export function startLive() {
  clearInterval(timer);
  lastCheck = Date.now();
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

    if (leg.cancelled && !was.cancelled) messages.push({ li, level: "bad", urgent: true, text: `${leg.line} is cancelled.` });
    else if (lateBy(leg) !== lateBy(was)) messages.push({
      li, level: lateBy(leg) > lateBy(was) ? "warn" : "good",
      text: lateBy(leg) > 0 ? `${leg.line} is now ${lateBy(leg)} min late – leaves ${hm(leg.dep)}.` : `${leg.line} is back on time.`,
    });

    if (leg.track && (was.track || "") !== leg.track) {
      messages.push({ li, level: "warn", text: `${leg.line}: platform changed to ${leg.track}${was.track ? ` (was ${was.track})` : ""}.` });
    }

    // does the change before this ride now need you to jog / run – or is it impossible?
    const pace = changePace(after.legs, li), oldPace = changePace(before.legs, before.legs.indexOf(was));
    if (pace && pace.i >= 2 && (!oldPace || pace.i > oldPace.i)) messages.push(pace.i === 4
      ? { li, level: "bad", urgent: true, text: `You can't make your change to ${leg.line} now, even running.` }
      : { li, level: "warn", urgent: pace.i === 3, text: `To catch the ${leg.line} you now need to ${pace.label.toLowerCase()} (about ${pace.kmh} km/h).` });
  });
  return messages;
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
  if (Date.now() > new Date(trip.end).getTime() + 10 * 60000) { stopLive(); $("live").innerHTML = "Trip finished"; return; }

  busy = true;
  $("live").classList.add("busy");
  try {
    const time = new Date(new Date(trip.start).getTime() - 5 * 60000).toISOString(); // a bit before, so it's surely included
    const { trips } = await refreshServer({ ...state.lastQuery, time, arriveBy: false });
    lastCheck = Date.now();

    const fresh = trips.find((t) => tripKey(t) === tripKey(trip));
    if (!fresh) return showAlert([{ level: "bad", text: "Your connection has changed or was cancelled." }], { offerNewRoute: true });

    if (trip.vsTarget != null) fresh.vsTarget = trip.vsTarget + Math.round((new Date(fresh.end) - new Date(trip.end)) / 60000);
    const messages = whatChanged(trip, fresh);
    state.trips[state.sel] = fresh;
    if (messages.length) {
      renderOptions();
      renderJourney({ flash: messages.map((m) => m.li) });
      drawTrip(fresh, { keep: true, activeLeg: state.activeLeg });
      $("answer").innerHTML = `<span>Updated ${hm(new Date().toISOString())}: ${esc(messages.map((m) => m.text).join(" "))}</span>`;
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
async function findAnotherWay() {
  hideAlert();
  const from = state.pos ? { name: "Your location", place: `${state.pos.lat},${state.pos.lon}` } : state.lastQuery.from;
  try {
    const { trips } = await refreshServer({ ...state.lastQuery, from, time: new Date().toISOString(), arriveBy: false });
    if (!trips.length) throw new Error("No other connection found right now.");
    Object.assign(state, { trips, sel: 0, activeLeg: null, lastQuery: { ...state.lastQuery, from } });
    $("answer").innerHTML = `<span>New route: ${trips.length} option${trips.length === 1 ? "" : "s"} leaving now.</span>`;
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
