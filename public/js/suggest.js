// Station suggestions while you type. The stops around you are loaded once and filtered here, so the list answers every
// letter at once; stations further away come from the server a moment later.

import { $, esc, short, metersBetween } from "./util.js";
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

/** The same station under two names ("Darmstadt Hbf", "Darmstadt Hauptbahnhof"): shown once. */
function sameStop(a, b) {
  const x = plain(a.name), y = plain(b.name);
  if (x === y) return true;
  if (!a.rail || !b.rail || a.lat == null || b.lat == null || metersBetween([a.lat, a.lon], [b.lat, b.lon]) > 300) return false;
  const [few, many] = [x, y].map((n) => n.replace(/\b(hbf|bahnhof|bhf)\b/g, " ").split(" ").filter(Boolean)).sort((m, n) => m.length - n.length);
  return few.every((w) => many.includes(w));
}

let around = { key: "", stops: null }; // the stops near one place: loaded once, for every box on the page
const stopsNear = (pos) => {
  const key = `${pos.lat.toFixed(2)},${pos.lon.toFixed(2)}`;
  if (around.key !== key) {
    const mine = around = { key, stops: suggestServer({ lat: pos.lat, lon: pos.lon }) };
    mine.stops.then((list) => { if (!list.length && around === mine) around.key = ""; }); // offline: try again next time
  }
  return around.stops;
};

/**
 * A list of stations under a box while you type in it.
 * @param {HTMLElement} input   the box
 * @param {HTMLElement} list    the <ul> under it
 * @param {object} o
 *   say        element that tells screen readers how many there are
 *   pick       (stop): one was chosen
 *   text       () the typed part that names a station, or null for "no list now" (default: the whole box)
 *   near       () {lat, lon} | null: where "near" is
 *   mine       () is that your own position? Then the distance is shown
 *   head       () title over the stops near you while the box is empty; without it an empty box has no list
 *   most       () how many to show
 *   none       say it when nothing fits
 *   drawn      (n) after every change
 */
export function suggestions(input, list, { say, pick, text = () => input.value.trim(), near = () => null, mine = () => true, head = null, most = () => SHOWN, none = false, drawn = () => {} }) {
  let close = [], far = [], shown = [], active = -1, wait = null, newest = 0, off = true, loaded = "";
  const id = `${list.id}-`, open = () => input.isConnected;

  function draw() {
    const typed = off ? null : text(), all = [];
    if (typed) {
      const here = matching(close, typed, false);
      all.push(...here.slice(0, 4), ...matching(far, typed, false), ...here.slice(4), ...matching(close, typed), ...far); // always room for a big station further away; guesses last
    } else if (typed === "" && head) all.push(...close.slice(0, 4));
    if (typed) { const main = (s) => s.rail && /hbf/.test(plain(s.name)) && plain(s.name).startsWith(plain(typed)); all.sort((a, b) => main(b) - main(a)); } // "darm": Darmstadt Hbf before the Darmstädter Straße round the corner
    shown = [];
    for (const s of all) if (shown.length < most() && !shown.some((x) => sameStop(x, s))) shown.push(s);
    active = Math.min(active, shown.length - 1);
    const title = typed === "" && shown.length ? `<li class="sg-head" role="presentation">${esc(head())}</li>` : "";
    const empty = none && typed?.length > 2 && !shown.length && !wait ? `<li class="sg-none" role="presentation">${esc(t("sg.none"))}</li>` : "";
    list.innerHTML = title + empty + shown.map((s, i) => `<li role="option" id="${id}${i}" class="sg" data-i="${i}" aria-selected="${i === active}">${icon(s.rail ? "train" : "bus", 22)}<span>${mark(short(s.name), typed || "")}</span>${s.km != null && mine() ? `<small>${s.km < 1 ? `${Math.max(50, Math.round(s.km * 10) * 100)} m` : `${s.km.toLocaleString(document.documentElement.lang, { maximumFractionDigits: 1 })} km`}</small>` : ""}</li>`).join("");
    list.hidden = !list.innerHTML;
    if (input.matches("[role=combobox]")) input.setAttribute("aria-expanded", shown.length > 0);
    if (active >= 0) input.setAttribute("aria-activedescendant", id + active); else input.removeAttribute("aria-activedescendant");
    if (say) say.textContent = typed && shown.length ? t("hs.count", { n: shown.length }) : "";
    drawn(shown.length);
  }
  /** The typed letters in bold. */
  function mark(name, typed) {
    const first = typed.split(/\s+/).filter(Boolean).at(-1)?.toLowerCase(), at = first ? name.toLowerCase().search(new RegExp(`(^|[^\\p{L}])${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u")) : -1;
    if (at < 0) return esc(name);
    const from = name.toLowerCase().indexOf(first, at);
    return `${esc(name.slice(0, from))}<b>${esc(name.slice(from, from + first.length))}</b>${esc(name.slice(from + first.length))}`;
  }
  /** The stops around there, asked for once. */
  function load() {
    const pos = near(), key = pos && `${pos.lat.toFixed(2)},${pos.lon.toFixed(2)}`;
    if (!pos || key === loaded) return;
    loaded = key;
    stopsNear(pos).then((stops) => { if (!open() || loaded !== key) return; if (!stops.length) loaded = ""; close = stops; draw(); });
  }
  function shut() { newest++; clearTimeout(wait); wait = null; off = true; active = -1; draw(); }

  input.addEventListener("focus", load);
  input.addEventListener("input", () => {
    off = false;
    const typed = text(), me = ++newest;
    clearTimeout(wait); wait = null;
    active = -1;
    load();
    far = typed ? matching(far, typed) : [];         // what still fits stays, so the list doesn't blink
    if (typed?.length > 1) {
      wait = setTimeout(async () => {
        const stops = await suggestServer({ text: typed, ...(near() || {}) });
        if (me !== newest || !open()) return;
        wait = null; far = stops; draw();
      }, WAIT);
    }
    draw();
  });
  input.addEventListener("keydown", (e) => {
    if (e.isComposing || !shown.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : active < 0 ? 0 : -1) + shown.length) % shown.length;
      draw();
      $(id + active)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && active >= 0) { e.preventDefault(); e.stopImmediatePropagation(); pick(shown[active]); }
    else if (e.key === "Escape" && !off) { e.preventDefault(); e.stopPropagation(); shut(); } // first the list, then what's around it
  });
  list.addEventListener("pointerdown", (e) => e.preventDefault()); // the box keeps the focus: the keyboard stays and nothing jumps
  list.addEventListener("mousedown", (e) => e.preventDefault());
  list.addEventListener("click", (e) => { const li = e.target.closest("[data-i]"); if (li) pick(shown[+li.dataset.i]); });
  if (head) { off = false; load(); }
  return { shut, /** "Show" without choosing: the first one that is exactly what was typed, else the top of a finished list. */
    best: (sure = false) => { const typed = text(); return (typed && (shown.find((s) => whole(typed, s)) || (!sure && !wait && typed.length > 1 && shown[0]))) || null; } };
}

// ---- which part of a question names a place ----
const EDGE = "(?<![\\p{L}\\d])", END = "(?![\\p{L}\\d])";
const WAY = new RegExp(`${EDGE}(nach|zum|zur|zu|to|von|ab|from)\\s+`, "giu");
const TO = new RegExp(`${EDGE}(?:nach|zum|zur|zu|to)\\s+(?=\\S)`, "giu");
// a time, a wish or a detour: no station name goes on like this
const NO_NAME = new RegExp(`\\d{1,2}[:.]\\d{2}|\\d\\s*(uhr|am|pm|h|min\\p{L}*|std|stunden?|hours?)${END}|${EDGE}(um|at|bis|by|gegen|in|before|vor)\\s+(etwa\\s+|about\\s+)?(\\d|einer|half|an?\\s)|${EDGE}(heute|morgen|übermorgen|today|tomorrow|tonight|jetzt|now|(mon|diens|donners|frei|sams|sonn)tags?|mittwochs?|(mon|tues|wednes|thurs|fri|satur|sun)day|d-?ticket|deutschlandticket|direkte?r?|direct|ohne|without|via|über|und|and|hause|home|zuhause|arbeit|work|büro|office)${END}`, "iu");
const OPENER = /^(ich|wir|i|i'm|we|how|wie|wo|wann|when|where|what|was|welche[rs]?|take|bring|get|show|zeig|please|bitte|letzte[rn]?|last|next|nächste[rn]?|der|die|das|the)\s/i;

/**
 * "von Darmstadt nach mai" -> { before: "von Darmstadt nach ", word: "nach", part: "mai", role: "to" }: the part you are typing
 * right now, and whether it is the start or the destination. null: no station name, so no suggestions.
 */
export function partOf(text) {
  text = String(text);
  if (/\n/.test(text)) return null;
  const last = [...text.matchAll(WAY)].at(-1), at = last ? last.index + last[0].length : text.length - text.trimStart().length;
  const part = text.slice(at).trim(), word = last ? last[1] : "";
  if (part.length < 2 || part.length > 40 || NO_NAME.test(part) || (!last && OPENER.test(part)) || /(^|\s)(nach|zu[mr]?|to|von|ab|from)$/i.test(part)) return null;
  return { before: text.slice(0, at), word, part, role: /^(von|ab|from)$/i.test(word) ? "from" : "to" };
}

/** The question with the chosen station in it. ready: it says where to go, so it can be asked. */
export function putStop(text, name) {
  const p = partOf(text);
  if (!p) return null;
  if (p.role === "to") return { text: p.word ? p.before + name : t("q.to", { to: name }), role: "to", ready: true };
  const english = /^from$/i.test(p.word), swap = p.before.match(/^\s*(?:nach|zu[mr]?|to)\s+(.+?)[,\s]+(?:von|ab|from)\s+$/i); // "nach Mainz von dar": the usual order needs no AI
  if (swap) return { text: english ? `from ${name} to ${swap[1]}` : `von ${name} nach ${swap[1]}`, role: "from", ready: true };
  const rest = p.before.slice(0, p.before.toLowerCase().lastIndexOf(p.word.toLowerCase())).trim();
  if (TO.test(rest) || (rest && !OPENER.test(`${rest} `))) { TO.lastIndex = 0; return { text: p.before + name, role: "from", ready: true }; }
  return { text: `${p.before}${name} ${english ? "to" : "nach"} `, role: "from", ready: false };
}

/** Stations tapped earlier count only while the question still names exactly them, as the start or as the destination. */
export function validPicks({ fromPick = null, toPick = null } = {}, text) {
  const said = (pick, words) => pick && new RegExp(`${EDGE}(?:${words})\\s+${pick.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "iu").test(text);
  const one = (text.match(TO) || []).length === 1;  // two destinations: which one was tapped?
  return { ...(said(fromPick, "von|ab|from") ? { fromPick } : {}), ...(one && said(toPick, "nach|zum|zur|zu|to") ? { toPick } : {}) };
}

// ---- "nach Hause", "to work": your own places ----
const NEXT = "(?=\\s*(?:$|[.!?;)]|,(?!\\s*also(?!\\p{L}))|\\s(?:um|at\\s+\\d|by|bis|gegen|before|vor|in|on|am|ab|von|from|nach|to|zu[mr]?|morgen|übermorgen|heute|jetzt|sofort|now|tomorrow|today|tonight|asap|mit|with|ohne|without|via|über|und|and|bitte|please|schnell|fast|spätestens|sein|fahren|kommen|gehen|reisen|muss|will|möchte|kommt|komme|(?:mon|diens|donners|frei|sams|sonn)tags?|mittwochs?|(?:mon|tues|wednes|thurs|fri|satur|sun)day)(?!\\p{L})))";
const MINE = [ // [place, start or destination, German, words]
  ["home", "from", 1, `(?:von|ab)\\s+(?:zu\\s*hause|daheim)`], ["home", "from", 0, `from\\s+(?:my\\s+)?home`],
  ["home", "to", 1, `(?:zurück\\s+)?(?:nach\\s*hause?|zu\\s*hause|daheim|(?<=(?:mich|uns|will|muss|möchte|jetzt|wieder)\\s+)heim|^\\s*heim\\s*$)`], ["home", "to", 0, `(?:back\\s+)?to\\s+(?:my\\s+)?home|(?<=^\\s*|\\b(?:me|us|go|get|going|getting|drive|back|way|be|come|train|bus|ride|return)\\s+)home`],
  ["work", "from", 1, `(?:von|ab)\\s+(?:der\\s+|meiner\\s+)?arbeit|(?:vom|aus\\s+dem|ab)\\s+büro`], ["work", "from", 0, `from\\s+(?:work|(?:my\\s+|the\\s+)?office)`],
  ["work", "to", 1, `(?:zur|in\\s+die|auf|zu\\s+meiner)\\s+arbeit|(?:ins|zum|in\\s+mein)\\s+büro`], ["work", "to", 0, `to\\s+(?:work|(?:my\\s+|the\\s+)?(?:office|job))`],
  ["work", "to", 1, `^\\s*(?:arbeit|büro)`], ["work", "to", 0, `^\\s*(?:work|office)`],
].map(([place, role, german, words]) => ({ place, role, german, re: new RegExp(`(?<![\\p{L}\\d-])(?:${words})${NEXT}`, "iu") }));

/**
 * "take me home" -> "take me to Neckarstraße 15, Darmstadt". missing: "home" or "work" if you haven't saved it yet.
 * @param {{home, work}} saved  the addresses
 */
export function withPlaces(text, saved) {
  let missing = null;
  for (const { place, role, german, re } of MINE) {
    if (!re.test(text)) continue;
    if (!saved[place]) { missing ||= place; continue; }
    text = text.replace(re, () => `${role === "from" ? (german ? "von" : "from") : german ? "nach" : "to"} ${saved[place]}`);
  }
  return { text, missing };
}
