// "Run now": the part of the live board you see when you're late. A runner moves at the pace you need, beside the speed
// to aim for; below, you race a marker that shows where you'd have to be. Built once, then only numbers and transforms change.

import { $, esc, buzz, fmtSec } from "./util.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { flip } from "./flip.js";

const NAMES = ["easy", "fast", "jog", "run"];

/** A runner made of bones: hip and shoulder turn, knee and elbow bend. The strides are pure CSS (transform only). */
const limb = (kind, side) => (kind === "leg"
  ? `<g class="leg ${side}"><path d="M30 44V60"/><g class="shin"><path d="M30 60V75H36"/></g></g>`
  : `<g class="arm ${side}"><path d="M34 25V37"/><g class="fore"><path d="M34 37V48"/></g></g>`);
const FIGURE = `<svg class="runner" viewBox="0 0 72 80" aria-hidden="true"><g class="bob">${limb("arm", "far")}${limb("leg", "far")}<path class="body" d="M30 44L34 24"/><circle cx="38" cy="12" r="7"/>${limb("leg", "near")}${limb("arm", "near")}</g></svg>`;

let box = null, ride = "", mood = "", buzzed = 0;

function build() {
  box.innerHTML = `<div class="r-hero"><div class="r-stage"><i class="wind"></i><i class="wind"></i><i class="wind"></i>${FIGURE}<i class="ground"></i></div>
      <div class="r-aim"><p class="r-word"></p><p class="r-num"><b class="r-kmh"></b><span>km/h</span></p></div></div>
    <p class="r-verdict"></p>
    <div class="r-race" aria-hidden="true"><i class="due"><b></b></i><i class="you"><b></b></i><span class="r-end"></span></div>
    <dl class="r-facts"><div><dd class="r-left"></dd><dt>${esc(t("run.left"))}</dt></div><div><dd class="r-m"></dd><dt class="r-to"></dt></div><div><dd class="r-you"></dd><dt>${esc(t("run.you"))}</dt></div></dl>
    <div class="r-foot"><small>${esc(t("run.care"))}</small><button type="button" class="r-no" data-do="run-no">${esc(t("run.cant"))}</button></div>`;
}
const put = (sel, text) => { const el = box.querySelector(sel); if (el.textContent !== text) el.textContent = text; };

/** Show the dash, or take it away (null). c: from chase.js, with { key, place, sign }. */
export function drawRun(c) {
  box ||= $("b-run");
  if (!c) { if (!box.hidden) { box.hidden = true; box.replaceChildren(); } ride = mood = ""; return; }
  const lang = document.documentElement.lang;
  if (ride !== c.key + lang) { ride = c.key + lang; box.hidden = false; build(); mood = ""; }
  const name = NAMES[c.i] || "run";
  if (box.dataset.pace !== name) box.dataset.pace = name;
  if (box.dataset.verdict !== c.verdict) box.dataset.verdict = c.verdict;
  if (box.dataset.norun !== String(!!c.norun)) box.dataset.norun = String(!!c.norun);
  const vague = c.vague ? "1" : "";
  if (box.dataset.vague !== vague) box.dataset.vague = vague;   // no speed to aim for when GPS can't measure one (live.css)
  put(".r-word", t(`run.${name}`));
  flip(box.querySelector(".r-kmh"), String(c.kmh));
  const text = { ok: t("run.ok"), slow: c.gap == null ? t("run.slowOnly") : c.gap >= 90 ? t("run.slowMin", { n: Math.round(c.gap / 60) }) : t("run.slow", { n: c.gap }), go: t("run.go"), away: t("run.away", { place: c.place }) }[c.verdict] || t(c.vague ? "run.vague" : "run.measuring");
  const line = `${icon({ ok: "check", away: "alert" }[c.verdict] || "run", 22)}<span>${esc(text)}</span>`, v = box.querySelector(".r-verdict");
  if (v.dataset.t !== text) { v.dataset.t = text; v.innerHTML = line; }
  put(".r-left", fmtSec(c.secs).replace(" min", ""));
  put(".r-m", `~${c.meters} m`);                                // a straight line and a guess for the corners
  put(".r-to", t("run.to", { place: c.place }));
  put(".r-you", c.you == null ? "–" : `${c.you} km/h`);
  put(".r-end", c.sign);
  box.querySelector(".you").style.transform = `translate3d(${(c.done * 100).toFixed(1)}%,0,0)`;
  box.querySelector(".due").style.transform = `translate3d(${(c.due * 100).toFixed(1)}%,0,0)`;
  // you can feel it in your pocket: long-short-long = faster, one short = this will do
  const now = `${name}|${c.verdict}`;
  if (now !== mood) {
    mood = now;
    if (c.verdict === "ok") buzz(40);
    else if (["slow", "go", "away"].includes(c.verdict) && Date.now() - buzzed > 20_000) { buzz([180, 70, 60, 70, 180]); buzzed = Date.now(); } // a nudge, not a nag
  }
}

/** What screen readers hear when the pace or the verdict changes. */
export const spokenRun = (c) => [`${t(`run.${NAMES[c.i] || "run"}`)}`, t(c.vague ? "run.sayVague" : "run.say", { m: c.meters, place: c.place, time: fmtSec(c.secs), kmh: c.kmh }), { ok: t("run.ok"), away: t("run.away", { place: c.place }) }[c.verdict]].filter(Boolean).join(" ");
