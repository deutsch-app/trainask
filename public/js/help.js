// The help sheet of the live screen: where you are, a German sentence to show someone, emergency numbers.
// Works without internet. It shows the moment you opened it and stays like that, so nothing moves while you point at it.

import { esc, hm, short, towards } from "./util.js";
import { t, getLang } from "./i18n.js";
import { icon } from "./icons.js";
import { kindOf, lineBadge, trackText, stopWord } from "./transport.js";
import { state, liveTrip } from "./state.js";
import { measured } from "./live.js";
import { goalName } from "./journey.js";
import { openDialog } from "./dialog.js";

const RIDING = ["onboard", "alight"], BEFORE = ["heading", "atStop", "boarding"];
const VEHICLE = { bus: "bus", tram: "tram", ferry: "ferry" };                       // everything else is "dieser Zug", also S-Bahn and U-Bahn
const LINE = { bus: "bus", tram: "tram", ferry: "ferry", "S-Bahn": "s", "U-Bahn": "s" }; // "der RE60", "die S3", "der Bus 23"
const PHONE = '<svg class="ic" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3H5a2 2 0 0 0-2 2.200A17 17 0 0 0 18.800 21a2 2 0 0 0 2.200-2v-2.500l-4.500-2-2 2.200a13 13 0 0 1-7.200-7.200l2.200-2z"/></svg>';
const ICONS = { right: "check", where: "pin", off: "exit", help: "help" };
/** "Bus 23" is already "der Bus {line}". */
const lineName = (ride) => String(ride.line || "").replace(/^(Bus|Tram|STR|Straßenbahn|Fähre)\s+(?=\S)/i, "");

/** The questions that make sense now: "right" | "where" | "off" | "help". */
export function questions(ride, now) {
  if (!ride) return ["help"];
  return [["atStop", "boarding", ...RIDING].includes(now) && "right", BEFORE.includes(now) && "where", "off", "help"].filter(Boolean);
}

/** The German sentence for one of them. Always German: it's for the people around you. */
export function sentence(what, ride) {
  if (!ride) return t("hc.say.help");
  const kind = kindOf(ride.mode);
  return t(`hc.say.${what}`, {
    vehicle: t(`hc.v.${VEHICLE[kind] || "train"}`), line: t(`hc.l.${LINE[kind] || "train"}`, { line: lineName(ride) }), to: short(ride.to), way: short(towards(ride)),
  });
}

/** Where you are, as facts from the timetable: which train and which stop next, or where you wait (HTML). */
export function whereYouAre(trip, where) {
  const now = where?.state, ride = now === "done" ? null : trip.legs[where?.li ?? -1];
  const line = (html, cls = "") => `<p class="${cls}">${html}</p>`, bold = (x) => `<b>${esc(short(x))}</b>`;
  const out = [];
  if (ride) {
    out.push(line(t("hc.ride", { line: lineBadge(ride), way: `<span>${esc(short(towards(ride)))}</span>` }), "hc-ride"));
    if (RIDING.includes(now)) out.push(line(where.next ? t("hc.next", { stop: bold(where.next.name), time: hm(where.next.time) }) : t("hc.next", { stop: bold(ride.to), time: hm(ride.arr) })));
    else if (BEFORE.includes(now)) {
      const track = ride.track ? `, ${esc(stopWord(ride))} ${esc(trackText(ride.track))}` : "";
      out.push(line(t(now === "heading" ? "hc.from" : "hc.at", { stop: bold(ride.from), time: hm(ride.dep) }) + track));
    }
  }
  out.push(line(t("hc.dest", { to: bold(goalName(trip.legs.at(-1))) })));
  return out.join("");
}

/** Can this device read German aloud? An empty list only means that the voices aren't loaded yet. */
function canSpeak() {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return false;
  const voices = speechSynthesis.getVoices?.() || [];
  return !voices.length || voices.some((v) => /^de/i.test(v.lang));
}
const quiet = () => { try { speechSynthesis.cancel(); } catch { /* no voice on this device */ } };
function speak(text) {
  try {
    quiet();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "de-DE";
    u.rate = 0.9;
    speechSynthesis.speak(u);
  } catch { /* no voice on this device */ }
}

/** Open the sheet for this moment of the trip. */
export function openHelp() {
  if (!liveTrip()) return;
  const where = state.where, trip = measured(liveTrip(), where), ride = where?.state === "done" ? null : trip.legs[where?.li ?? -1];
  const row = (what) => `<button type="button" class="hc-row" data-pick="${what}">${icon(ICONS[what], 22)}<span>${esc(t(`hc.mean.${what}`))}</span>${icon("right", 20)}</button>`;
  const call = (number) => `<a class="hc-row" href="tel:${number}">${PHONE}<span>${esc(t(`hc.${number}`))}</span></a>`;
  const sheet = `<section class="hc-where"><h3>${esc(t("hc.where"))}</h3>${whereYouAre(trip, where)}</section>
    <h3>${esc(t("hc.ask"))}</h3><p class="hc-sub">${esc(t("hc.askSub"))}</p><div class="hc-list">${questions(ride, where?.state).map(row).join("")}</div>
    <h3>${esc(t("hc.sos"))}</h3><div class="hc-list">${call(112)}${call(110)}</div>`;
  let text = "";
  const pick = (b) => {
    const what = b.dataset.pick;
    if (what === "speak") return speak(text);
    quiet();
    if (what === "back") return openDialog(t("hc.title"), sheet, pick, quiet);
    text = sentence(what, ride);
    openDialog(t("hc.ask"), `<div class="hc-card"><p lang="de">${esc(text)}</p>${getLang() === "de" ? "" : `<small>${esc(t(`hc.mean.${what}`))}</small>`}</div>
      <div class="hc-two"><button type="button" class="btn" data-pick="back">${icon("back", 20)}<span>${esc(t("hc.back"))}</span></button>${canSpeak() ? `<button type="button" class="btn" data-pick="speak">${icon("speak", 20)}<span>${esc(t("hc.speak"))}</span></button>` : ""}</div>`, pick, quiet);
  };
  openDialog(t("hc.title"), sheet, pick, quiet);
}
