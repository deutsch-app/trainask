// What the alarms do: chime, voice, vibration, and "Wake me" that repeats until you answer. alerts.ts decides when.
// Three moments only: get ready, get off, platform changed. A fourth, "trouble", only while the phone is in your pocket.

import { setSetting, useSettings } from "../../app/stores/settings.ts";
import { t } from "../../core/i18n/index.ts";
import { buzz } from "../../ui/toast.ts";
import { device, type Tune } from "../device/index.ts";

const BUZZ: Record<Tune, number[]> = { ready: [120, 90, 120], off: [200, 100, 200, 100, 400], track: [300, 120, 300], trouble: [300, 120, 300] };
const AGAIN = 3500, MOST = 200;                  // "Wake me": every 3.5 s; after 200 times nobody is there

let ringing = false, ringTimer: ReturnType<typeof setInterval> | undefined, talk: ReturnType<typeof setTimeout> | undefined;
const muted = new Set<string>();                 // it already buzzed for these, only the sound is still missing

const setting = () => useSettings.getState();
/** The voice comes after the chime. */
function speakSoon(text: string, wait = setting().sound ? 1200 : 0): void {
  clearTimeout(talk);
  if (text) talk = setTimeout(() => { if (setting().voice) device.say(text); }, wait);
}

export const isRinging = (): boolean => ringing;
/** Stop repeating and speaking. */
export function hush(): void {
  clearInterval(ringTimer);
  clearTimeout(talk);
  ringing = false;
  device.hush();
}
/** You tapped something: quiet, and what comes next buzzes again. */
export function answered(): void { hush(); muted.clear(); }
/** The trip is over. */
export function silence(): void { hush(); muted.clear(); device.sleepSound(); }

/**
 * One of the moments. With "Wake me", get ready and get off repeat until you tap.
 * id: what it is about, so each of two waiting alarms buzzes once. False: the chime should sound but can't yet (after a reload before the first tap, during a call): try again with the next look.
 */
export function ring(kind: Tune, text: string, id = ""): boolean {
  const heard = !setting().sound || device.chime(kind), stop = kind === "ready" || kind === "off";
  const key = `${kind}|${id}`;
  if (!heard && muted.has(key)) return false;
  if (heard) muted.delete(key); else muted.add(key);
  if (stop) hush();
  if (stop && setting().wake) {
    let n = 0, loud = 0;
    ringing = true;
    ringTimer = setInterval(() => {
      if (++n > MOST) return hush();
      loud = Math.min(0.8, loud + 0.08);         // a little louder each time
      device.chime(kind, 0.25 + loud);
      buzz(BUZZ[kind]);
      if (n % 3 === 0) speakSoon(text);
    }, AGAIN);
  }
  buzz(BUZZ[kind]);
  speakSoon(text);
  return heard;
}

/** The switches "sound", "voice", "wake me". Their state: useSettings. */
export interface Alarm {
  /** Switches one over, with what belongs to it. True: it is on now. */
  toggle: (what: "sound" | "voice" | "wake") => boolean;
  /** What "get off" sounds like. */
  test: () => void;
}
export const alarm: Alarm = {
  toggle(what) {
    const on = !setting()[what];
    setSetting(what, on);
    if (what === "wake" && on) setSetting("sound", true);                // waking you without a sound is no alarm
    if (what === "sound" && !on) setSetting("wake", false);
    if (what !== "voice" && !on) hush();
    device.unlockSound();
    if (on && what === "voice") device.say(t("al.voiceOn"));
    if (on && what !== "voice") setTimeout(() => device.chime("ready"), 60); // so you know what to listen for
    return on;
  },
  test() {
    device.unlockSound();
    setTimeout(() => { device.chime("off"); buzz(BUZZ.off); }, 80);
    speakSoon(t("al.voiceOn"), 1300);
  },
};
