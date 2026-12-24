// The sound of the app: a few soft notes and a voice. What rings when, how loud and how often: features/ride.

import { useSettings } from "../../app/stores/settings.ts";
import { getLang } from "../../core/i18n/index.ts";

export type Tune = "ready" | "off" | "track" | "trouble";
/** [note in Hz, start in s, length in s] */
const TUNES: Record<Tune, [number, number, number][]> = {
  ready: [[659, 0, 0.5], [523, 0.22, 0.9]],                                    // falls gently
  off: [[523, 0, 0.35], [659, 0.18, 0.35], [784, 0.36, 1.1]],                  // rises
  track: [[587, 0, 0.18], [587, 0.26, 0.18], [440, 0.52, 0.7]],                // knock, knock, look
  trouble: [[440, 0, 0.4], [349, 0.3, 0.9]],                                   // in your pocket only: something went wrong
};
const BELL = [[1, 1], [2, 0.18]] as const;       // a little overtone sounds like a bell

type Old = { webkitAudioContext?: typeof AudioContext; AudioContext?: typeof AudioContext };
type Phone = Navigator & { audioSession?: { type: string } };
const Audio = (): typeof AudioContext | undefined => (globalThis as Old).AudioContext ?? (globalThis as Old).webkitAudioContext;
const voice = (): SpeechSynthesis | undefined => (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;

let ctx: AudioContext | null = null, waiting = false, asleep = false;
const TAPS = ["pointerdown", "pointerup", "keydown"] as const; // a finger counts as a tap only when it leaves the screen

/** iPhones stop the sound for a call or another app ("interrupted"): always try to get it back. */
const wake = (): void => { if (ctx && (asleep || ctx.state !== "running")) ctx.resume().catch(() => {}); };

function unlockNow(): void {
  if (navigator.userActivation?.isActive === false || (ctx?.state === "running" && !asleep)) return;
  const AC = Audio();
  try {
    const session = (navigator as Phone).audioSession;
    if (session) session.type = "playback";      // iPhone: also with the silent switch on, like an alarm clock
    if (AC) { ctx ??= new AC(); wake(); asleep = false; }
    if (useSettings.getState().voice) voice()?.speak(new SpeechSynthesisUtterance("")); // the voice needs a first word inside the tap
  } catch { /* no sound on this device */ }
}

export function unlockSound(): void {
  unlockNow();
  if (waiting) return;
  waiting = true;                                // after a reload, or when a call took the sound away: the next tap brings it back
  for (const type of TAPS) addEventListener(type, unlockNow, { capture: true, passive: true });
}

export function sleepSound(): void {
  hush();
  for (const type of TAPS) removeEventListener(type, unlockNow, { capture: true });
  waiting = false;
  asleep = true;                                 // the phone needs a moment for it: an "undo" right now must still wake it
  ctx?.suspend().catch(() => {});
}

export function chime(kind: Tune, volume = 0.22): boolean {
  if (!Audio()) return true;
  if (ctx?.state !== "running") { if (!asleep) wake(); return false; }
  const t0 = ctx.currentTime + 0.03;
  for (const [hz, at, len] of TUNES[kind]) for (const [factor, part] of BELL) {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.frequency.value = hz * factor;
    gain.gain.setValueAtTime(0.0001, t0 + at);
    gain.gain.exponentialRampToValueAtTime(volume * part, t0 + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0 + at);
    osc.stop(t0 + at + len + 0.05);
  }
  return true;
}

export function say(text: string): void {
  if (!text) return;
  try {
    voice()?.cancel();
    const words = new SpeechSynthesisUtterance(text);
    words.lang = getLang() === "de" ? "de-DE" : "en-GB";
    words.rate = 0.95;
    voice()?.speak(words);
  } catch { /* no voice on this device */ }
}

export function hush(): void { try { voice()?.cancel(); } catch { /* none */ } }
