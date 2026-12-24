// Pocket mode: a black screen that ignores every touch except a long press. The page stays open, so GPS and the
// alarm keep working, nothing is tapped by accident, and black pixels save battery on OLED screens.

import { esc } from "./util.js";
import { t } from "./i18n.js";
import { layer } from "./views.js";

const HOLD = 1100; // ms
let box = null, timer = null, onOpen = () => {}, shown = "", before = null, step = null;

export const inPocket = () => !!box;
let waiting = null;
/** Something that would cover the dark screen: do it when you're back. Only the latest one is kept. */
export const afterPocket = (fn) => { waiting = fn; };

/** opened(): called when you're back, with a long press or because the trip ended. */
export function enterPocket(opened) {
  if (box) return;
  onOpen = opened || (() => {});
  before = document.activeElement;
  box = document.createElement("div");
  box.className = "pocket";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", t("pk.open"));
  box.innerHTML = `<div class="pk-in" aria-live="assertive"><p class="pk-big"></p><p class="pk-sub"></p></div>
    <button type="button" class="pk-hold"><i></i><span>${esc(t("pk.hold"))}</span></button>`;
  document.querySelector(".app").inert = true;
  document.body.append(box);
  document.body.classList.add("in-pocket");
  const down = (e) => { e.preventDefault(); box.classList.add("holding"); clearTimeout(timer); timer = setTimeout(leavePocket, HOLD); };
  const up = () => { clearTimeout(timer); box?.classList.remove("holding"); };
  box.addEventListener("pointerdown", down);
  for (const type of ["pointerup", "pointercancel", "pointerleave"]) box.addEventListener(type, up);
  box.addEventListener("contextmenu", (e) => e.preventDefault());
  // keyboard and screen readers: no pocket presses those, one press is enough
  box.querySelector(".pk-hold").addEventListener("click", (e) => { if (e.detail === 0) leavePocket(); });
  box.addEventListener("keydown", (e) => { if (e.key === "Escape") leavePocket(); });
  box.querySelector(".pk-hold").focus({ preventScroll: true });
  shown = "";
  document.documentElement.requestFullscreen?.().catch(() => {});
  step = layer(leavePocket); // "back" only leaves the dark screen
}

export function leavePocket() {
  if (!box) return;
  clearTimeout(timer);
  box.remove();
  box = null;
  step?.();
  step = null;
  document.querySelector(".app").inert = false;
  document.body.classList.remove("in-pocket");
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  before?.isConnected && before.focus({ preventScroll: true });
  onOpen();
  const next = waiting;
  waiting = null;
  next?.();
}

/** What the dark screen says. mood: "" (dim) | "ready" | "off" | "track" | "bad" (light up). */
export function drawPocket({ big, sub, mood = "" }) {
  if (!box || shown === big + sub + mood) return;
  shown = big + sub + mood;
  box.dataset.mood = mood;
  box.querySelector(".pk-big").textContent = big;
  box.querySelector(".pk-sub").textContent = sub;
}
