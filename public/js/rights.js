// "Money back?" after arriving an hour late or more: what to know, and the data for the form, ready to copy.
// Careful on purpose: the arrival is worked out by the app, and the railway company decides. Nothing is stored or sent.

import { esc, hm, short } from "./util.js";
import { t, locale } from "./i18n.js";
import { kindOf, isWalk } from "./transport.js";
import { state } from "./state.js";
import { openDialog, toast } from "./dialog.js";

const HOUR = 60 * 60_000, FORM = "https://fahrgastrechte.info/"; // the official site of the railways, checked 24 Dec 2026
const isRail = (ride) => ["train", "S-Bahn"].includes(kindOf(ride.mode));
const practice = () => new URLSearchParams(location.search).has("demo");

/** The rides of a trip as they were planned, kept from the start: the claim is about these, not about what you took in the end. */
export const plannedRides = (trip) => trip.legs.filter((l) => !isWalk(l)).map((l) => ({ mode: l.mode, line: l.line, from: l.from, to: l.to, dep: l.depPlanned || l.dep, arr: l.arrPlanned || l.arr }));

/**
 * Is a claim worth a thought? Only an hour or more after the plan you started with, and only if that had a train or S-Bahn.
 * @param {object} promise  state.promise { planned, rides, to }
 * @param {string} end      when you arrived
 */
export const mayClaim = (promise, end, demo = practice()) => !demo && !!promise?.rides?.some(isRail) && Date.parse(end) - Date.parse(promise.planned) >= HOUR;

/** The data for the form: [[label, value], …] */
export function claimData(promise, end) {
  const { rides } = promise;
  return [
    [t("mb.date"), new Date(rides[0].dep).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Berlin" })],
    [t("mb.way"), `${short(rides[0].from)} → ${short(promise.to || rides.at(-1).to)}`],
    [t("mb.plan"), hm(promise.planned)],
    [t("mb.real"), hm(end)],
    [t("mb.trains"), rides.filter(isRail).map((r) => `${r.line}: ${short(r.from)} ${hm(r.dep)} → ${short(r.to)} ${hm(r.arr)}`).join("\n")],
  ];
}

/** Copy it, or mark it so you can copy it yourself. */
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return toast(t("mb.copied")); } catch { /* not allowed here */ }
  const range = document.createRange();
  range.selectNodeContents(document.getElementById("mb-data"));
  getSelection().removeAllRanges();
  getSelection().addRange(range);
  toast(t("mb.marked"), "warn");
}

export function openClaim(promise, end) {
  const data = claimData(promise, end), ticket = state.run?.lastQuery?.dticket ?? state.dticket;
  openDialog(t("mb.title"), `<p>${esc(t("mb.text"))}</p><p class="mb-sum">${esc(t(ticket ? "mb.dt" : "mb.single"))}</p><p class="hc-sub">${esc(t("mb.only"))}</p>
    <h3>${esc(t("mb.data"))}</h3><dl class="mb-data" id="mb-data">${data.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl><p class="hc-sub">${esc(t("mb.check"))}</p>
    <div class="stack"><button type="button" class="btn main" data-pick="copy">${esc(t("mb.copy"))}</button><a class="btn" href="${FORM}" target="_blank" rel="noopener">${esc(t("mb.link"))}</a></div>`,
  () => copy(data.map(([k, v]) => `${k}: ${v.includes("\n") ? `\n${v}` : v}`).join("\n")));
}
