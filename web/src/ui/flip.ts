// Numbers that flip like the old station displays, but only the characters that really changed.
// Works on the page itself, not through React: a flip must not redraw anything.

const isCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Show `text` in `el`; characters that differ flip once. Screen readers read it as one word. */
export function flip(el: HTMLElement, text: string): void {
  const was = el.dataset.v;
  if (was === text) return;
  el.dataset.v = text;
  const word = document.createElement("span"), flaps = document.createElement("span");
  word.className = "sr";
  word.textContent = text;
  flaps.setAttribute("aria-hidden", "true");
  const cells = [...text].map((c) => { const cell = document.createElement("span"); cell.className = "fl"; cell.textContent = c === " " ? "\u00a0" : c; return cell; });
  flaps.append(...cells);
  el.replaceChildren(word, flaps);
  if (was != null && !document.hidden && !isCalm()) turn(cells, [...was], [...text]);
}

function turn(cells: HTMLElement[], was: string[], text: string[]): void {
  const shift = text.length - was.length; // compare from the right: 9 -> 10 turns both
  cells.forEach((cell, i) => {
    if (was[i - shift] === text[i]) return;
    // the old character slides out while the new one slides in, so the number is never blank
    const old = document.createElement("span"), fresh = document.createElement("span"), delay = i * 30;
    fresh.append(...cell.childNodes);
    fresh.className = "fl-n";
    old.className = "fl-o";
    old.textContent = was[i - shift] ?? "";
    cell.replaceChildren(fresh, old);
    fresh.animate([{ transform: "translateY(-35%)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 220, delay, easing: "ease-out", fill: "backwards" });
    old.animate([{ transform: "none", opacity: 1 }, { transform: "translateY(35%)", opacity: 0 }], { duration: 160, delay, easing: "ease-in", fill: "both" }).onfinish = () => old.remove();
  });
}
