// Your GPS position: the start of a question, the dot on the map, your speed, and the trail used to recognise your train.
// Everything goes into app/stores/me.ts. The practice mode feeds the same takeFix().

import type { Fix } from "../../../../shared/contracts.ts";
import { me, useMe } from "../../app/stores/me.ts";
import { now } from "../../core/clock.ts";
import { trackSpeed } from "../../core/pace.ts";

export type Located = "ok" | "blocked" | "slow";

const APART = 10_000, KEEP = 30;                 // the trail: a point every 10 s for 5 minutes, enough to tell a bus from a car
const HOW: PositionOptions = { timeout: 10_000, enableHighAccuracy: true, maximumAge: 5000 };
const REFUSED = 1;
let faked = false;

/** The newest point always counts; it stays once it is 10 s after the one before. */
export function longerTrail(trail: Fix[], fix: Fix): Fix[] {
  const last = trail.at(-1), before = trail.at(-2), stays = !last || !before || last.t - before.t >= APART;
  return [...(stays ? trail : trail.slice(0, -1)), fix].slice(-KEEP);
}

/** One reading, real or simulated. */
export function takeFix({ lat, lon, t, speed, accuracy }: Fix): void {
  useMe.setState((s) => {
    if (accuracy > 300 && s.accuracy !== null && s.accuracy < 150 && s.fixAt !== null && t - s.fixAt < 90_000) return s; // a phone mast in between: the good point from just now says more
    const fix: Fix = { lat, lon, t, speed, accuracy };
    return { pos: { lat, lon }, accuracy, location: "on", fixAt: t, speeds: trackSpeed(s.speeds, fix, speed), trail: longerTrail(s.trail, fix) };
  });
}

let delays: number[] = [];                       // how old the last readings were by the phone's clock
/** When was this reading taken, by the phone's own clock? GPS has its own time: on a phone that is a minute fast, everything would look a minute old. */
export function takenAt(stamp: number, at: number): number {
  if (!stamp) return at;
  delays = [...delays, at - stamp].slice(-10);
  return stamp + Math.min(...delays);
}

function reading(p: GeolocationPosition): void {
  if (faked) return;
  const { latitude: lat, longitude: lon, accuracy, speed } = p.coords;
  takeFix({ lat, lon, accuracy, speed: Number.isFinite(speed) ? speed : null, t: takenAt(p.timestamp, now()) });
}
const gps = (): Geolocation | undefined => navigator.geolocation as Geolocation | undefined;
/** Said only while there is no position: an old one is better than none. */
const say = (state: "searching" | "denied" | "failed") => { if (!useMe.getState().pos && !faked) me.setLocation(state); };

const users = new Set<object>();
let watchId: number | null = null;
function watch(): void {
  const geo = gps();
  if (!geo || watchId !== null || !users.size) return;
  watchId = geo.watchPosition(reading, (e) => {
    if (e.code === REFUSED) unwatch();           // the browser has stopped as well: the next tap asks again
    if (useMe.getState().location !== "denied") say("failed");
  }, HOW);
}
function unwatch(): void {
  if (watchId !== null) gps()?.clearWatch(watchId);
  watchId = null;
}

export function watchLocation({ ask = false } = {}): () => void {
  const user = {};
  users.add(user);
  if (!gps()) me.setLocation("off");
  else if (ask) void locate();
  else { if (watchId === null) say("searching"); watch(); }
  return () => { if (users.delete(user) && !users.size) unwatch(); };
}

export function locate(): Promise<Located> {
  const geo = gps();
  if (!geo) return Promise.resolve("blocked");
  if (useMe.getState().pos) { watch(); return Promise.resolve("ok"); }
  say("searching");
  return new Promise((done) => geo.getCurrentPosition(
    (p) => { reading(p); watch(); done(useMe.getState().pos ? "ok" : "slow"); },
    (e) => { const no = e.code === REFUSED; say(no ? "denied" : "failed"); done(no ? "blocked" : "slow"); },
    HOW,
  ));
}

export async function locationAllowed(): Promise<boolean> {
  try { return (await navigator.permissions.query({ name: "geolocation" })).state === "granted"; } catch { return false; } // an old browser can't say
}

export function fakeGps(on: boolean): void {
  faked = on;
  me.reset();                                    // the simulated person isn't you, and the other way round
  if (watchId !== null) say("searching");
}
