// The four screens: home -> results -> trip -> live. The phone's back button moves between them.

import { $ } from "./util.js";
import { state } from "./state.js";

const VIEWS = ["home", "results", "trip", "live"];
let current = "home", opener = null, changedAt = -1000;
const listeners = [], leaving = [], scrolled = {};

export const getView = () => current;
const arrived = [];
/** Run `fn(view, before)` when the new screen is complete and scrolled, to animate from the old one. */
export const onArrive = (fn) => arrived.push(fn);
/** Run `fn(view, before)` whenever another screen is shown. */
export const onView = (fn) => listeners.push(fn);

/** Run `fn(view, before)` just before the screen changes, while the old one can still be measured. */
export const onLeave = (fn) => leaving.push(fn);

/** Full-screen map on phones: only its close button can be reached, and closing goes back to where you were. */
export function bigMap(on) {
  const was = document.body.classList.contains("mapbig"), big = on && matchMedia("(max-width:860px)").matches;
  if (big === was) return;
  if (big) opener = document.activeElement;
  document.body.classList.toggle("mapbig", big);
  for (const id of ["board", "panel"]) $(id).inert = big;
  if (big) $("mapclose").focus();
  else if (opener?.isConnected) opener.focus({ preventScroll: true });
}

function render(view) {
  const was = current, changed = view !== was;
  if (changed) { leaving.forEach((fn) => fn(view, was)); scrolled[was] = $("panel").scrollTop; }
  current = view;
  document.body.dataset.dir = VIEWS.indexOf(view) < VIEWS.indexOf(was) ? "back" : "on"; // which side the new screen comes from
  document.body.dataset.view = view;
  bigMap(false);
  VIEWS.forEach((v) => { $(`v-${v}`).hidden = v !== view; });
  $("board").hidden = view !== "live";
  $("panel").scrollTop = 0;
  if (changed) changedAt = performance.now();
  listeners.forEach((fn) => fn(view, was));
  if (changed && document.body.dataset.dir === "back" && view === "results") $("panel").scrollTop = scrolled.results || 0; // back to the row you came from
  arrived.forEach((fn) => fn(view, was));
  // the new screen gets the focus, but not on the first load (nobody has tapped anything yet)
  if (changed && navigator.userActivation?.hasBeenActive !== false) $(view === "live" ? "board" : `v-${view}`).focus({ preventScroll: true });
}

/** Show a screen. replace: don't add a step to the back button. */
export function show(view, { replace = false } = {}) {
  if (replace || view === current) history.replaceState({ view, deep: history.state?.deep }, "");
  else history.pushState({ view, deep: true }, "");
  render(view);
}

export const goBack = () => { if (history.state?.deep) history.back(); else show(current === "live" ? "trip" : current === "trip" ? "results" : "home", { replace: true }); };

export function initViews() {
  history.replaceState({ view: "home" }, "");
  render("home");
  addEventListener("popstate", (e) => {
    const view = e.state?.view || "home";
    if (view === "live" ? !state.live : view !== "home" && !state.trips.length) return show("home", { replace: true });
    render(view);
  });
  matchMedia("(max-width:860px)").addEventListener("change", () => bigMap(false));
  // the second tap of a double tap would hit whatever the new screen has in that place
  document.addEventListener("click", (e) => { if (e.isTrusted && performance.now() - changedAt < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener("click", (e) => { if (e.target.closest("[data-back]")) goBack(); });
}
