// Numbers that flip like the old station displays, but only the characters that really changed.
//
//   flaps("17:04")                 HTML for a text that may flip later (screen readers read it as one word)
//   flip(el, "17:07")              change an element made with flaps()
//   flipAround(root, () => redraw) for screens that are redrawn as HTML: compares every [data-flip="name"] before and after

import { esc } from "./util.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");

const cells = (text) => [...text].map((c) => `<span class="fl">${c === " " ? "&nbsp;" : esc(c)}</span>`).join("");
export const flaps = (text) => `<span class="sr">${esc(text)}</span><span class="flaps" aria-hidden="true">${cells(String(text))}</span>`;

function turn(el, was, text) {
  if (calm.matches || was == null || document.hidden) return;
  const a = [...was], b = [...text], shift = b.length - a.length; // compare from the right: 9 -> 10 turns both
  el.querySelectorAll(".flaps>.fl").forEach((cell, i) => {
    if (a[i - shift] === b[i]) return;
    // the old character slides out while the new one slides in, so the number is never blank
    const old = document.createElement("span"), delay = i * 30, fresh = document.createElement("span");
    fresh.append(...cell.childNodes);
    old.className = "fl-o";
    old.textContent = a[i - shift] ?? "";
    cell.replaceChildren(fresh, old);
    fresh.className = "fl-n";
    fresh.animate([{ transform: "translateY(-35%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 220, delay, easing: "ease-out", fill: "backwards" });
    old.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(35%)", opacity: 0 }], { duration: 160, delay, easing: "ease-in", fill: "both" }).onfinish = () => old.remove();
  });
}

/** Show `text` in `el`; characters that differ flip once. */
export function flip(el, text) {
  text = String(text);
  const was = el.dataset.v;
  if (was === text) return;
  el.dataset.v = text;
  el.innerHTML = flaps(text);
  turn(el, was, text);
}

/** Redraw something and flip what changed in it. Mark the texts with data-flip="name" and fill them with flaps(). */
export function flipAround(root, redraw) {
  const read = () => new Map([...root.querySelectorAll("[data-flip]")].map((el) => [el.dataset.flip, [el, el.querySelector(".sr")?.textContent ?? ""]]));
  const before = read();
  redraw();
  for (const [name, [el, text]] of read()) { const was = before.get(name)?.[1]; if (was != null && was !== text) turn(el, was, text); }
}
