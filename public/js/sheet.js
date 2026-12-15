// Phone layout: the panel is a bottom sheet you drag between "peek", "half" and "full" (or "hidden" in guide mode).
// On a computer none of this does anything.

import { $, isPhone, buzz } from "./util.js";

const ORDER = ["full", "half", "peek"];
let sheet, scroller, head;
let snap = "half";
let sheetY = 0;   // how far the sheet is pushed down (px)
let cover = 0;    // how many px of the map the sheet (or guide card) covers – the map keeps the route above it

export const getSnap = () => snap;
export const getCover = () => cover;
/** Guide mode covers the map with its card instead of the sheet. */
export const setCover = (px) => { cover = px; };

function peekHeight() {
  const loc = $("loc");
  return head.offsetHeight + loc.offsetTop + loc.offsetHeight + 18; // handle + search + buttons + location line
}

function snapY(name) {
  const H = sheet.offsetHeight;
  if (name === "full") return 0;
  if (name === "half") return Math.max(0, H - innerHeight * 0.5);
  if (name === "peek") return H - peekHeight();
  return H + 30; // hidden
}

function moveTo(y) {
  sheetY = y;
  sheet.style.setProperty("--y", `${y}px`);
  scroller.style.setProperty("--hidden", `${Math.max(0, y)}px`); // so the bottom of the content can still be scrolled to
}

/** Move the sheet to a snap point: "full" | "half" | "peek" | "hidden". */
export function setSnap(name, { quiet = false } = {}) {
  if (!isPhone()) { cover = 0; return; }
  if (name !== snap && !quiet) buzz();
  snap = name;
  moveTo(snapY(name));
  cover = Math.max(0, sheet.offsetHeight - sheetY);
}

// iOS doesn't shrink the page when the keyboard opens � it slides the page up and hides the search box.
// While the keyboard is open, pin the sheet to the part of the screen you can actually see.
let kbOpen = false;
function fitKeyboard() {
  const vv = visualViewport;
  kbOpen = isPhone() && innerHeight - vv.height > 120;
  sheet.classList.toggle("kb", kbOpen);
  sheet.style.top = kbOpen ? `${vv.offsetTop}px` : "";
  sheet.style.height = kbOpen ? `${vv.height}px` : "";
  if (kbOpen) moveTo(0); else setSnap(snap, { quiet: true });
}

export function initSheet() {
  sheet = $("side");
  scroller = $("scroller");
  head = $("sheethead");
  let drag = null;

  head.addEventListener("pointerdown", (e) => {
    if (!isPhone() || e.target.closest("button,input,textarea,a")) return;
    drag = { y0: e.clientY, s0: sheetY, t0: performance.now(), moved: false };
    sheet.classList.add("dragging");
    head.setPointerCapture(e.pointerId);
  });

  head.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dy = e.clientY - drag.y0;
    if (Math.abs(dy) > 4) drag.moved = true;
    const max = sheet.offsetHeight - 80;
    let y = drag.s0 + dy;
    if (y < 0) y /= 4;                       // rubber band at the top …
    if (y > max) y = max + (y - max) / 4;    // … and at the bottom
    moveTo(y);
  });

  const release = (e) => {
    if (!drag) return;
    sheet.classList.remove("dragging");
    const velocity = (e.clientY - drag.y0) / Math.max(1, performance.now() - drag.t0); // px per ms
    let target;
    if (!drag.moved) target = snap === "full" ? "half" : "full"; // a tap on the handle
    else if (Math.abs(velocity) > 0.45) {                         // a flick
      const i = Math.max(0, ORDER.indexOf(snap));
      target = ORDER[Math.max(0, Math.min(2, i + (velocity > 0 ? 1 : -1)))];
    } else {                                                      // let go: nearest snap point
      target = ORDER.reduce((a, b) => (Math.abs(snapY(b) - sheetY) < Math.abs(snapY(a) - sheetY) ? b : a));
    }
    drag = null;
    setSnap(target);
  };
  head.addEventListener("pointerup", release);
  head.addEventListener("pointercancel", release);

  // Open the sheet fully *before* the keyboard comes up, so iOS doesn't scroll the page to an input that is still moving.
  const toFull = () => {
    if (!isPhone() || snap === "full") return;
    sheet.classList.add("dragging"); setSnap("full");
    requestAnimationFrame(() => sheet.classList.remove("dragging"));
  };
  $("q").addEventListener("pointerdown", toFull);
  $("q").addEventListener("focus", () => { toFull(); setTimeout(() => scrollTo(0, 0), 50); });
  addEventListener("resize", () => { if (!kbOpen) setSnap(snap, { quiet: true }); });
  visualViewport?.addEventListener("resize", fitKeyboard);
  visualViewport?.addEventListener("scroll", fitKeyboard);
  requestAnimationFrame(() => setSnap("half", { quiet: true }));
}
