// The four screens: home -> results -> trip -> live. The phone's back button moves between them, and first closes
// whatever lies on top of a screen (a dialog, the big map, the vehicle popup).

import { $ } from "./util.js";
import { state } from "./state.js";
import { showWholeRoute } from "./map.js";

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

/**
 * The steps of the back button. history.back() only happens a moment later and can't be taken back, so nothing here counts
 * steps: `screens` and `open` say what the history should look like, sync() makes it so, and every entry knows its number.
 * @param {History} h
 * @param {Function} paint   (view) - show this screen
 * @param {Function} [later] setTimeout, or a test's own
 */
export function createSteps(h, paint, later = setTimeout) {
  const screens = ["home"], open = [];
  let wrong = Infinity;  // the first entry that doesn't say what it should
  let moving = null;     // on the way to entry { to }; leave: the screen changes on arrival
  let then = null;       // what was asked for meanwhile
  const top = () => screens.length - 1;
  const at = () => h.state?.n ?? 0;
  const entry = (n) => ({ view: screens[Math.min(n, top())], n, base: Math.min(n, top()) }); // above the screens: the open layers

  function go(to, leave = false) {
    const trip = moving = { to, leave };
    h.go(to - at());
    later(() => { if (moving === trip) { moving = null; sync(); } }, 1000); // never came: go on without
  }
  function sync() {
    if (moving) return;
    const end = top() + open.length, n = at(), aim = Math.min(wrong, end);
    if (n > aim) return go(aim);
    if (wrong === n) h.replaceState(entry(n), "");
    for (let i = n + 1; i <= end; i++) h.pushState(entry(i), "");
    wrong = Infinity;
  }
  const soon = () => later(sync, 0); // a dialog says it's closed only after the tap is over: then its step is already used

  return {
    /** Another screen. A layer that is just being closed gives its step to it. */
    show(view, replace = false) {
      if (moving?.leave) { then = () => this.show(view, replace); return; }
      if (view !== screens[top()]) {
        if (replace) screens.pop();
        if (view !== screens[top()]) { screens.push(view); wrong = Math.min(wrong, top()); } // else it lies right below: just one step less
        if (open.length && !moving && at() === top()) { h.replaceState(entry(at()), ""); wrong = Infinity; soon(); } else if (open.length) soon(); else sync();
      }
      paint(view);
    },
    /** One screen back. False: there is none. */
    back() {
      if (!top()) return false;
      if (moving) then = () => this.back(); else go(top() - 1, true);
      return true;
    },
    /** Something opened on top: one more step. Returns done(), for when it was closed by its own button. */
    layer(close) {
      const me = { close };
      open.push(me);
      sync();
      return () => { const i = open.indexOf(me); if (i >= 0) { open.splice(i, 1); soon(); } };
    },
    /** The browser arrived at another entry. */
    popped() {
      const n = at(), base = h.state?.base ?? n, view = h.state?.view || "home", trip = moving, next = then;
      moving = then = null;
      if (trip && !trip.leave && n === trip.to) { sync(); return next?.(); }
      if (base === top() && view === screens[base]) while (open.length > Math.max(0, n - base)) open.pop().close();
      else {
        while (open.length) open.pop().close();
        while (screens.length <= base) screens.push(view);
        screens.length = base + 1;
        screens[base] = view;
        wrong = Infinity;
        paint(view, true);
      }
      sync();
      next?.();
    },
    /** After a reload the steps are still there. keep(view): may that screen be shown again? If not, back to the first one. */
    start(keep) {
      const n = at(), base = h.state?.base ?? n, view = h.state?.view;
      if (n && VIEWS.includes(view) && keep(view)) {
        screens.length = 0;
        while (screens.length < base) screens.push("");
        screens.push(view);
      } else wrong = 0;
      sync();
      paint(screens[top()]);
    },
  };
}
let steps = null;
/** Something lies over the screen now: "back" calls close() and changes no screen. Closed by its own button: call the done() you get. */
export const layer = (close) => (steps ? steps.layer(close) : () => {});

let mapDone = null;
/** Full-screen map on phones: only its close button can be reached, and closing goes back to where you were. */
export function bigMap(on) {
  const was = document.body.classList.contains("mapbig"), big = on && matchMedia("(max-width:860px)").matches;
  if (big === was) return;
  if (big) opener = document.activeElement;
  document.body.classList.toggle("mapbig", big);
  for (const id of ["board", "panel", "l-thumb"]) $(id).inert = big;
  if (big) $("mapclose").focus();
  else if (opener?.isConnected) opener.focus({ preventScroll: true });
  if (big) mapDone = layer(() => { bigMap(false); showWholeRoute(); });
  else { mapDone?.(); mapDone = null; }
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
export const show = (view, { replace = false } = {}) => steps.show(view, replace);

export const goBack = () => { if (!steps.back()) show(current === "live" ? "trip" : current === "trip" ? "results" : "home", { replace: true }); };

/** The screen can't be shown any more: that trip is over, or the page was loaded anew and knows no results. */
const empty = (view) => (view === "live" ? !state.live : view !== "home" && !state.trips.length);

/** restore(): after a reload on the results or a trip, bring their data back. True: they are there again. */
export function initViews({ restore } = {}) {
  steps = createSteps(history, (view, back) => (back && empty(view) ? show("home", { replace: true }) : render(view)));
  addEventListener("popstate", () => steps.popped());
  steps.start((view) => (view === "results" || view === "trip") && !!restore?.());
  matchMedia("(max-width:860px)").addEventListener("change", () => bigMap(false));
  // the second tap of a double tap would hit whatever the new screen has in that place
  document.addEventListener("click", (e) => { if (e.isTrusted && performance.now() - changedAt < 350) { e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener("click", (e) => { if (e.target.closest("[data-back]")) goBack(); });
}
