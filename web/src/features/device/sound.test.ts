import { afterEach, beforeEach, expect, test, vi } from "vitest";

class FakeAudio {
  static all: FakeAudio[] = [];
  static allowed = true;
  state = "suspended"; currentTime = 0; destination = {}; notes: number[] = []; loudest = 0;
  constructor() { FakeAudio.all.push(this); }
  resume() { if (FakeAudio.allowed) this.state = "running"; return FakeAudio.allowed ? Promise.resolve() : Promise.reject(new Error("no tap")); }
  suspend() { this.state = "suspended"; return Promise.resolve(); }
  createOscillator() { const o = { frequency: { value: 0 }, connect: (x: unknown) => x, start: () => { this.notes.push(o.frequency.value); }, stop() {} }; return o; }
  createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime: (v: number) => { this.loudest = Math.max(this.loudest, v); } }, connect: (x: unknown) => x }; }
}
const spoken: { text: string; lang: string; rate: number }[] = [];
const speech = { speak: (u: (typeof spoken)[number]) => spoken.push(u), cancel: vi.fn() };
class Words { lang = ""; rate = 1; text: string; constructor(text: string) { this.text = text; } }
const tap = { isActive: true, hasBeenActive: true };
let device: typeof import("./index.ts").device;

beforeEach(async () => {
  FakeAudio.all = []; FakeAudio.allowed = true; spoken.length = 0; tap.isActive = true;
  vi.stubGlobal("AudioContext", FakeAudio);
  vi.stubGlobal("speechSynthesis", speech);
  vi.stubGlobal("SpeechSynthesisUtterance", Words);
  Object.defineProperty(navigator, "userActivation", { configurable: true, value: tap });
  vi.resetModules();
  ({ device } = await import("./index.ts"));
});
afterEach(() => { device.sleepSound(); Reflect.deleteProperty(navigator, "userActivation"); Reflect.deleteProperty(navigator, "audioSession"); });

test("silent until the trip starts, then the tune sounds", () => {
  expect(device.chime("off")).toBe(false);
  expect(FakeAudio.all).toHaveLength(0);
  device.unlockSound();
  expect(device.chime("off")).toBe(true);
  expect(FakeAudio.all[0]!.notes).toEqual([523, 1046, 659, 1318, 784, 1568]);
  expect(FakeAudio.all[0]!.loudest).toBeCloseTo(0.22);
  device.chime("ready", 1.05);
  expect(FakeAudio.all[0]!.loudest).toBeCloseTo(1.05);
});

test("after a reload without a tap: waits for the next one, also a key", () => {
  tap.isActive = false;
  device.unlockSound();
  dispatchEvent(new Event("pointerdown"));        // a finger on the glass isn't a tap yet
  expect(FakeAudio.all).toHaveLength(0);
  tap.isActive = true;
  dispatchEvent(new Event("pointerup"));
  expect(device.chime("track")).toBe(true);
  expect(FakeAudio.all).toHaveLength(1);
});

test("a call takes the sound away: it says so, and takes it back", () => {
  device.unlockSound();
  FakeAudio.all[0]!.state = "interrupted";
  expect(device.chime("off")).toBe(false);
  expect(device.chime("off")).toBe(true);
});

test("the trip is over: silent, and taps don't wake it", () => {
  device.unlockSound();
  device.sleepSound();
  dispatchEvent(new Event("pointerup"));
  expect(FakeAudio.all[0]!.state).toBe("suspended");
  device.unlockSound();
  expect(FakeAudio.all).toHaveLength(1);
  expect(device.chime("off")).toBe(true);
});

test("trip ended and taken back at once: the phone is still falling asleep, and wakes again", async () => {
  device.unlockSound();
  const ctx = FakeAudio.all[0]!;
  ctx.suspend = () => Promise.resolve().then(() => { if (!woken) ctx.state = "suspended"; });
  let woken = false;
  const resume = ctx.resume.bind(ctx);
  ctx.resume = () => { woken = true; return resume(); };
  device.sleepSound();
  device.unlockSound();
  await Promise.resolve();
  expect(device.chime("off")).toBe(true);
});

test("iPhone: plays also with the silent switch on", () => {
  const audioSession = { type: "auto" };
  Object.defineProperty(navigator, "audioSession", { configurable: true, value: audioSession });
  device.unlockSound();
  expect(audioSession.type).toBe("playback");
});

test("the voice speaks the app's language", async () => {
  const { setLang } = await import("../../core/i18n/index.ts");
  device.say("Steig aus");
  setLang("en");
  device.say("Get off");
  device.say("");
  expect(spoken).toMatchObject([{ text: "Steig aus", lang: "de-DE", rate: 0.95 }, { text: "Get off", lang: "en-GB" }]);
  device.hush();
  expect(speech.cancel).toHaveBeenCalled();
});

test("a device without any sound: nothing breaks and nobody waits for it", () => {
  vi.stubGlobal("AudioContext", undefined);
  vi.stubGlobal("speechSynthesis", undefined);
  vi.stubGlobal("SpeechSynthesisUtterance", undefined);
  device.unlockSound();
  device.say("x");
  device.hush();
  expect(device.chime("off")).toBe(true);
});
