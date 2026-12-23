// Short messages at the top, and a panel that slides up for a question or a list.

import { $, esc, buzz } from "./util.js";
import { icon } from "./icons.js";
import { t } from "./i18n.js";

let hideTimer = null;
let onToast = null;
/** level: "good" | "warn" | "bad". action: a button in the message, { label, run } */
export function toast(text, level = "good", action = null) {
  onToast = action?.run || null;
  $("toast").className = `toast t-${level}`;
  $("toast").innerHTML = `${icon(level === "good" ? "check" : "alert", 22)}<span>${esc(text)}</span>${action ? `<button type="button" class="undo">${esc(action.label)}</button>` : ""}`;
  $("toast").hidden = false;
  buzz(level === "bad" ? [60, 80, 60] : 20);
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => { $("toast").hidden = true; }, level === "bad" ? 9000 : 6000);
}

let onClick = null, onClosed = null;
/**
 * Open the panel (or replace what's in it).
 * @param {string} title
 * @param {string} body   HTML
 * @param {Function} click  (button, event) – called for taps on buttons with data-pick
 */
export function openDialog(title, body, click = null, closed = null) {
  const d = $("dialog");
  onClick = click; onClosed = closed;
  d.innerHTML = `<div class="dhead"><h2 id="dtitle" tabindex="-1">${esc(title)}</h2><button type="button" class="round" data-close aria-label="${esc(t("close"))}">${icon("x")}</button></div><div class="dbody">${body}</div>`;
  if (!d.open) d.showModal();
  else (d.querySelector(".dbody input") || $("dtitle")).focus(); // new content: read the new title
}
/** Newer content for the open panel, without moving what you're looking at: same scroll position, same focused button. */
export function updateDialog(body) {
  const box = $("dialog").querySelector(".dbody");
  if (!box) return;
  const top = box.scrollTop, key = box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  box.innerHTML = body;
  box.scrollTop = top;
  if (key != null) ([...box.querySelectorAll("[data-key]")].find((b) => b.dataset.key === key) || $("dtitle")).focus({ preventScroll: true });
}
export const closeDialog = () => { if ($("dialog").open) $("dialog").close(); };

export function initDialog() {
  const d = $("dialog");
  $("toast").addEventListener("click", (e) => { $("toast").hidden = true; if (e.target.closest(".undo")) onToast?.(); });
  d.addEventListener("click", (e) => {
    if (e.target === d || e.target.closest("[data-close]")) return closeDialog();
    const b = e.target.closest("[data-pick]");
    if (b) onClick?.(b, e);
  });
  d.addEventListener("submit", (e) => { e.preventDefault(); onClick?.(e.target, e); });
  d.addEventListener("close", () => { const fn = onClosed; onClosed = onClick = null; setTimeout(() => { if (!d.open) d.innerHTML = ""; }, 200); fn?.(); }); // it slides away with its content
}
