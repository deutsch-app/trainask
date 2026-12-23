// Station suggestions while you type. The stops around you are loaded once and filtered here, so the list answers every
// letter at once; stations further away come from the server a moment later.

import { $, esc, short } from "./util.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { suggestServer } from "./api.js";

const SHOWN = 6, WAIT = 220;
const plain = (x) => String(x).toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/strasse/g, "str").replace(/([aou])e/g, "$1").replace(/hauptbahnhof/g, "hbf").replace(/[^a-z0-9]+/g, " ").trim();

/** Does the typed word start this one? From four letters on with one mistake ("luisnplatz"). */
function begins(typed, word) {
  if (word.startsWith(typed)) return true;
  if (typed.length < 4) return false;
  let i = 0;
  while (i < typed.length && typed[i] === word[i]) i++;
  if (!i) return false;
  const rest = (a, b) => word.slice(b).startsWith(typed.slice(a));
  return rest(i + 1, i) || rest(i, i + 1) || rest(i + 1, i + 1) || (typed[i] === word[i + 1] && typed[i + 1] === word[i] && rest(i + 2, i + 2));
}

/** Is every typed word a whole word of the name? "Mainz" is not "Mainzer Straße". */
const whole = (text, s) => { const words = plain(s.name).split(" "); return plain(text).split(" ").every((w) => words.includes(w)); };

/** The stops that fit, best first (all = false: without the misspelled ones): every typed word starts a word of the name; exact before misspelled, close before far. */
export function matching(stops, text, all = true) {
  const want = plain(text).split(" ").filter(Boolean);
  if (!want.length) return [];
  return stops.map((s) => {
    const words = plain(s.name).split(" ");
    if (!want.every((w) => words.some((x) => begins(w, x)))) return null;
    const exact = want.every((w) => words.some((x) => x.startsWith(w)));
    return { s, exact, score: (exact ? 0 : 50) + (s.km ?? 20) - (s.rail ? 0.5 : 0) };
  }).filter((x) => x && (all || x.exact)).sort((a, b) => a.score - b.score).map((x) => x.s);
}

/**
 * Turns #st-name into a search box with a list (#st-list) under it.
 * @param {{lat, lon}|null} around  where "near" is
 * @param {Function} pick           (stop) – called when one is chosen
 */
export function suggestions(around, pick) {
  const input = $("st-name"), list = $("st-list"), say = $("st-say"), others = $("st-others");
  let near = [], far = [], shown = [], active = -1, wait = null, newest = 0;
  const open = () => input.isConnected;

  function draw() {
    const text = input.value.trim(), seen = new Set();
    const close = matching(near, text, false), hits = text ? [...close.slice(0, 4), ...matching(far, text, false), ...close.slice(4), ...matching(near, text), ...far] : near.slice(0, 4); // always room for a big station further away; guesses last
    shown = hits.filter((s) => !seen.has(plain(s.name)) && seen.add(plain(s.name))).slice(0, SHOWN);
    active = Math.min(active, shown.length - 1);
    others.hidden = !!text;                          // while you type only the answers count
    const label = !text && shown.length ? `<li class="sg-head" role="presentation">${esc(t("sg.near"))}</li>` : "";
    const none = text.length > 2 && !shown.length && !wait ? `<li class="sg-none" role="presentation">${esc(t("sg.none"))}</li>` : "";
    list.innerHTML = label + none + shown.map((s, i) => `<li role="option" id="sg-${i}" class="sg" data-pick="hit" data-i="${i}" aria-selected="${i === active}">${icon(s.rail ? "train" : "bus", 22)}<span>${mark(short(s.name), text)}</span>${s.km != null ? `<small>${s.km < 1 ? `${Math.max(50, Math.round(s.km * 10) * 100)} m` : `${s.km.toLocaleString(document.documentElement.lang, { maximumFractionDigits: 1 })} km`}</small>` : ""}</li>`).join("");
    input.setAttribute("aria-expanded", shown.length > 0);
    if (active >= 0) input.setAttribute("aria-activedescendant", `sg-${active}`); else input.removeAttribute("aria-activedescendant");
    if (text) say.textContent = shown.length ? t("sg.count", { n: shown.length }) : "";
  }
  /** The typed letters in bold. */
  function mark(name, text) {
    const first = text.split(/\s+/).filter(Boolean).at(-1)?.toLowerCase(), at = first ? name.toLowerCase().search(new RegExp(`(^|[^\\p{L}])${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u")) : -1;
    if (at < 0) return esc(name);
    const from = name.toLowerCase().indexOf(first, at);
    return `${esc(name.slice(0, from))}<b>${esc(name.slice(from, from + first.length))}</b>${esc(name.slice(from + first.length))}`;
  }

  input.addEventListener("input", () => {
    const text = input.value.trim(), mine = ++newest;
    clearTimeout(wait); wait = null;
    active = -1;
    far = matching(far, text);                       // what still fits stays, so the list doesn't blink
    if (text.length > 1) {
      wait = setTimeout(async () => {
        const stops = await suggestServer({ text, ...(around || {}) });
        if (mine !== newest || !open()) return;
        wait = null; far = stops; draw();
      }, WAIT);
    }
    draw();
  });
  input.addEventListener("keydown", (e) => {
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && shown.length) {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : active < 0 ? 0 : -1) + shown.length) % shown.length;
      draw();
      $(`sg-${active}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(shown[active]); }
  });
  if (around) suggestServer(around).then((stops) => { if (open()) { near = stops; draw(); } });
  return { at: (i) => shown[i], /** "Show" without choosing: the first one that is exactly what was typed, else the top of a finished list. */
    best: () => { const text = input.value.trim(); return (text && (shown.find((s) => whole(text, s)) || (!wait && text.length > 1 && shown[0]))) || null; } };
}
