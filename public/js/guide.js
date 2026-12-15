// "Guide me": one big step at a time, with the map following along. Swipe or use arrow keys.

import { $, esc, hm, dur, isPhone, buzz } from "./util.js";
import { startNotify, stopNotify } from "./notify.js";
import { colorOf, isWalk, isRoad, stopWord, vehiclesWord, stepText, sign } from "./transport.js";
import { t } from "./i18n.js";
import { state, currentTrip } from "./state.js";
import { changePace } from "./pace.js";
import { walkTitle, renderJourney } from "./journey.js";
import { focusLeg, flyTo, highlight, setHint, showWholeRoute } from "./map.js";
import { setSnap, setCover } from "./sheet.js";

let steps = [];
let index = 0;
let direction = "next";

/** Turn a connection into steps: walk → board → get off → … → arrived. */
function buildSteps(trip) {
  const legs = trip.legs, out = [];
  legs.forEach((leg, li) => {
    if (isWalk(leg)) {
      const [title, sub] = walkTitle(legs, li), next = legs[li + 1];
      const firstTurn = leg.steps.find((s) => s.dir && s.dir !== "DEPART");
      const pace = changePace(legs, li + 1);
      out.push({
        li, focus: "walk", icon: "🚶", color: "#8a847d", title,
        text: sub + (firstTurn ? ` · ${stepText(firstTurn.dir)}${firstTurn.street ? " – " + firstTurn.street : ""}` : ""),
        signs: [
          next?.track ? [stopWord(next), next.track] : null,
          next?.track && next.fromLevel ? [t("g.level"), String(next.fromLevel)] : null,
          pace ? [t("g.pace"), pace.i === 4 ? t("g.tooLate") : pace.label] : null,
        ].filter(Boolean),
      });
    } else {
      const towards = leg.headsign || leg.to;
      out.push({
        li, focus: "board", icon: esc(leg.line), color: colorOf(leg.mode), title: t("g.board", { line: leg.line, to: towards }),
        text: t("g.from", { time: hm(leg.dep), from: leg.from }) + (isRoad(leg) ? ` · ${t("g.roadSide", { vehicles: vehiclesWord(leg), to: towards })}` : ""),
        signs: [leg.track ? [stopWord(leg), leg.track] : null, [t("g.leaves"), hm(leg.dep)]].filter(Boolean),
      });
      const lastStop = leg.stops[leg.stops.length - 1];
      out.push({
        li, focus: "path", icon: esc(leg.line), color: colorOf(leg.mode), title: t("g.getOff", { to: leg.to }),
        text: `${leg.stops.length ? t("g.rideStops", { n: leg.stops.length + 1 }) : t("g.ride")} · ${dur(leg.minutes)}${lastStop ? ` · ${t("g.beforeLast", { name: lastStop.name })}` : ""}`,
        signs: [[t("g.arrive"), hm(leg.arr)], leg.toTrack ? [stopWord(leg), leg.toTrack] : null].filter(Boolean),
      });
    }
  });
  out.push({ li: null, focus: "end", icon: "🏁", color: "#1a1817", title: t("arrived"), text: `${legs[legs.length - 1].to} · ${hm(trip.end)}`, signs: [] });
  return out;
}

function showStep() {
  const step = steps[index];
  const slide = $("gslide");
  slide.className = "";
  void slide.offsetWidth;            // restart the slide-in animation
  slide.className = `gin-${direction}`;

  $("gdots").innerHTML = steps.map((_, i) => `<i class="${i < index ? "done" : i === index ? "now" : ""}"></i>`).join("");
  $("gicon").style.background = step.color;
  $("gicon").innerHTML = step.icon;
  $("gicon").classList.toggle("emo", /^\p{Extended_Pictographic}/u.test(step.icon));
  $("gtitle").textContent = step.title;
  $("gtext").textContent = step.text;
  $("gsign").innerHTML = step.signs.map(([label, value]) => sign(label, value)).join("");
  $("gprev").disabled = index === 0;
  $("gnext").textContent = t(index === steps.length - 1 ? "guide.done" : "guide.next");

  if (isPhone()) setCover(document.querySelector(".gcard").offsetHeight + 20); // keep the map point above the card
  if (step.li != null) {
    state.activeLeg = step.li;
    focusLeg(currentTrip().legs[step.li], step.li, step.focus);
    setHint(esc(step.title));
  } else {
    const legs = currentTrip().legs;
    if (legs[legs.length - 1].toPos) flyTo(legs[legs.length - 1].toPos, 17);
    highlight(null);
  }
}

function go(delta) {
  const next = index + delta;
  if (next >= steps.length) return closeGuide();
  if (next < 0) return;
  index = next;
  direction = delta > 0 ? "next" : "prev";
  buzz();
  showStep();
}

function openGuide() {
  startNotify(); // trip in the notification bar (asks permission the first time)
  steps = buildSteps(currentTrip());
  index = 0;
  direction = "next";
  $("guide").hidden = false;
  document.body.classList.add("guiding");
  setSnap("hidden");
  requestAnimationFrame(() => { showStep(); $("gnext").focus(); });
}

/** You moved on (tracker): show the step for ride `li` – "board" or "path" (riding) – if the guide is open. */
export function followGuide(li, focus) {
  if ($("guide").hidden) return;
  const i = steps.findIndex((s) => s.li === li && s.focus === focus);
  if (i < 0 || i === index) return;
  direction = i > index ? "next" : "prev";
  index = i;
  buzz();
  showStep();
}

/** Language changed while the guide is open: rebuild the steps in the new language. */
export function refreshGuide() {
  if ($("guide").hidden || !currentTrip()) return;
  steps = buildSteps(currentTrip());
  index = Math.min(index, steps.length - 1);
  showStep();
}

export function closeGuide() {
  if ($("guide").hidden) return;
  $("guide").hidden = true;
  stopNotify();
  document.body.classList.remove("guiding");
  state.activeLeg = null;
  setSnap("half");
  renderJourney();
  showWholeRoute();
}

export function initGuide() {
  $("guideBtn").addEventListener("click", openGuide);
  $("gnext").addEventListener("click", () => go(+1));
  $("gprev").addEventListener("click", () => go(-1));
  $("gclose").addEventListener("click", closeGuide);

  document.addEventListener("keydown", (e) => {
    if ($("guide").hidden) return;
    if (e.key === "ArrowRight") go(+1);
    if (e.key === "ArrowLeft") go(-1);
    if (e.key === "Escape") closeGuide();
  });

  // swipe the card left / right on phones
  let x0 = null;
  $("guide").addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  $("guide").addEventListener("touchend", (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (dx < -50) go(+1);
    else if (dx > 50) go(-1);
  });
}
