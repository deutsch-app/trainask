// The sound of the app: a soft chime, a voice, and "Wake me" that repeats until you answer.
// Silent until you start a trip, and only for three moments: get ready, get off, platform changed (alerts.js decides when).

import { $, esc, buzz, storage } from "./util.js";
import { t, getLang } from "./i18n.js";
import { notesOn, switchNotes } from "./notify.js";

const SVG = (p) => `<svg class="ic" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
export const ICONS = {
  sound: SVG('<path d="M4 9.500v5h4l5 4v-13l-5 4zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>'),
  voice: SVG('<path d="M4 5h16v11H11l-4.500 4v-4H4zM8.500 9.500h7M8.500 12.500h4"/>'),
  wake: SVG('<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4M3 8a8 8 0 0 1 2.500-4M21 8a8 8 0 0 0-2.500-4"/>'),
  note: SVG('<path d="M5 5h14v10H11l-4 4v-4H5z"/><circle cx="19" cy="5" r="2.500" fill="currentColor"/>'),
  pocket: SVG('<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M10.500 17.500h3"/>'),
};

// what you chose, kept between trips: the chime is on, the voice and "Wake me" are off until you want them
const FIRST = { sound: "1", voice: "0", wake: "0" };
export const isOn = (k) => (storage.get(`al.${k}`) ?? FIRST[k]) === "1";

let ctx = null, ringing = null, ringTimer = null, talk = null, loud = 0, muted = "";
const Audio = () => window.AudioContext || window.webkitAudioContext;
/** iPhones stop the sound for a call or another app ("interrupted"): always try to get it back. */
const wakeSound = () => { if (ctx && ctx.state !== "running") ctx.resume()?.catch?.(() => {}); };

/** Browsers only allow sound after a tap: "Start trip" is that tap (after a reload, the next one). */
export function unlock() {
  const AC = Audio();
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback"; // iPhone: also with the silent switch on, like an alarm clock
    if (AC) { ctx ||= new AC(); wakeSound(); }
    if (window.speechSynthesis && isOn("voice")) speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  } catch { /* no sound on this device */ }
}

// [note in Hz, start in s, length in s]
const TUNES = {
  ready: [[659, 0, 0.5], [523, 0.22, 0.9]],                                    // falls gently
  off: [[523, 0, 0.35], [659, 0.18, 0.35], [784, 0.36, 1.1]],                  // rises
  track: [[587, 0, 0.18], [587, 0.26, 0.18], [440, 0.52, 0.7]],                // knock, knock, look
  trouble: [[440, 0, 0.4], [349, 0.3, 0.9]],                                   // in your pocket only: something went wrong
};
function chime(kind, volume = 0.22) {
  if (ctx?.state !== "running") return wakeSound();
  const t0 = ctx.currentTime + 0.03;
  for (const [hz, at, len] of TUNES[kind]) for (const [factor, share] of [[1, 1], [2, 0.18]]) { // a little overtone sounds like a bell
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = hz * factor;
    gain.gain.setValueAtTime(0.0001, t0 + at);
    gain.gain.exponentialRampToValueAtTime(volume * share, t0 + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0 + at);
    osc.stop(t0 + at + len + 0.05);
  }
}
function speak(text) {
  if (!isOn("voice") || !window.speechSynthesis || !text) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = getLang() === "de" ? "de-DE" : "en-GB";
    u.rate = 0.95;
    speechSynthesis.speak(u);
  } catch { /* no voice on this device */ }
}

const BUZZ = { ready: [120, 90, 120], off: [200, 100, 200, 100, 400], track: [300, 120, 300], trouble: [300, 120, 300] };
const play = (kind, text, volume) => { if (isOn("sound") || ringing) chime(kind, volume); buzz(BUZZ[kind]); clearTimeout(talk); if (text) talk = setTimeout(() => speak(text), isOn("sound") ? 1200 : 0); };

/**
 * One of the three moments. With "Wake me", get ready and get off repeat until you tap.
 * Returns false if the chime should sound but can't yet (after a reload, before the first tap): try again.
 */
export function alarm(kind, text) {
  const heard = !isOn("sound") || !Audio() || ctx?.state === "running", stop = kind === "ready" || kind === "off";
  if (!heard) {
    wakeSound();
    if (muted === kind) return false;                         // it already buzzed: only the sound is missing
  }
  muted = heard ? "" : kind;
  if (stop) hush();
  if (stop && isOn("wake")) {
    ringing = kind; loud = 0;
    let n = 0;
    ringTimer = setInterval(() => {
      loud = Math.min(0.8, loud + 0.08);                      // a little louder each time
      if (++n > 200) return hush();                           // nobody is there
      play(kind, n % 3 === 0 ? text : "", 0.25 + loud);
    }, 3500);
  }
  play(kind, text);
  return heard;
}
export const isRinging = () => !!ringing;
/** Stop repeating. Returns true if something was ringing. */
export function hush() {
  const was = !!ringing;
  clearInterval(ringTimer);
  clearTimeout(talk);
  ringing = ringTimer = talk = null;
  try { window.speechSynthesis?.cancel(); } catch { /* none */ }
  return was;
}
/** "Wake me" on or off: for its switch and for the bar at the bottom of the screen. Returns true if it's on now. */
export function toggleWake() { flick("wake"); return isOn("wake"); }
/** Flick one switch, with what belongs to it. */
function flick(k) {
  const on = !isOn(k);
  storage.set(`al.${k}`, on ? "1" : "0");
  if (k === "wake" && on) storage.set("al.sound", "1");      // waking you without a sound is no alarm
  if (k === "sound" && !on) { storage.set("al.wake", "0"); hush(); }
  if (k === "wake" && !on) hush();
  unlock();
  showSwitches();
  if (on && k !== "voice") setTimeout(() => chime("ready"), 60); // so you know what to listen for
  if (on && k === "voice") speak(t("al.voiceOn"));
}
function showSwitches() {
  $("l-alarm").querySelectorAll("[data-al]").forEach((b) => b.setAttribute("aria-pressed", isOn(b.dataset.al)));
  $("lt-wake").setAttribute("aria-pressed", isOn("wake"));
}
export function silence() { hush(); muted = ""; try { ctx?.suspend(); } catch { /* none */ } }

/** The switches on the live screen. onPocket: opens pocket mode. */
export function renderAlarm() {
  const sw = (k) => `<button type="button" class="al-sw" data-al="${k}" aria-pressed="${isOn(k)}">${ICONS[k]}<span>${esc(t(`al.${k}`))}</span></button>`;
  $("l-alarm").innerHTML = `<h2>${esc(t("al.title"))}</h2><div class="al-row">${sw("sound")}${sw("voice")}${sw("wake")}</div>
    <button type="button" class="al-sw al-wide" id="l-note" aria-pressed="${notesOn()}">${ICONS.note}<span><b>${esc(t("al.push"))}</b><small>${esc(t("al.pushSub"))}</small></span></button>
    <div class="al-two"><button type="button" class="btn" id="l-test">${ICONS.sound}<span>${esc(t("al.test"))}</span></button>
      <button type="button" class="btn" id="l-pocket">${ICONS.pocket}<span>${esc(t("pk.open"))}</span></button></div>
    <p class="al-note">${esc(t("al.note"))}</p>`;
  showSwitches();
}
export function initAlarm(onPocket) {
  $("l-alarm").addEventListener("click", (e) => {
    if (e.target.closest("#l-pocket")) return onPocket();
    if (e.target.closest("#l-test")) { // exactly what "get off" sounds like
      unlock();
      setTimeout(() => { chime("off"); buzz(BUZZ.off); }, 80);
      clearTimeout(talk);
      talk = setTimeout(() => speak(t("al.voiceOn")), 1300);
      return;
    }
    const push = e.target.closest("#l-note");
    if (push) {
      return switchNotes().then((now) => {
        push.setAttribute("aria-pressed", now === "on");
        push.querySelector("small").textContent = t(now === "blocked" ? "al.pushNo" : "al.pushSub");
      });
    }
    const k = e.target.closest("[data-al]")?.dataset.al;
    if (k) flick(k);
  });
  // after a reload nobody tapped "Start": the first touch anywhere allows sound again
  addEventListener("pointerdown", () => { if (ctx?.state !== "running" && document.body.dataset.view === "live") unlock(); });
}
