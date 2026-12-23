import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, getMotion, setFakeMotion, onMotion } from "../public/js/sensors.js";
import { now, setClock, resetClock } from "../public/js/clock.js";

let seed = 7;
const noise = (a) => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * a;
/** 2.4 s of samples at `hz` from a formula of time in seconds. */
const record = (fn, hz = 60) => Array.from({ length: Math.round(2.4 * hz) }, (_, i) => ({ t: (i * 1000) / hz, m: 9.81 + fn(i / hz) }));
const steps = (rate, strength) => (s) => strength * Math.sin(2 * Math.PI * rate * s) + strength * 0.3 * Math.sin(Math.PI * rate * s) + noise(strength * 0.15);

test("standing, walking, running and shaking along are told apart", () => {
  assert.equal(classify(record(() => noise(0.05))).activity, "still");
  assert.equal(classify(record(steps(1.8, 1.8))).activity, "walk");
  assert.equal(classify(record(steps(2.8, 9))).activity, "run");
  assert.equal(classify(record(() => noise(0.7))).activity, "vehicle");
});

/** A more lifelike gait: uneven rhythm, harder second beat, left and right foot not alike, sensor noise. */
const gait = ({ rate, strength, uneven = 0.3, noisy = 0.3 }) => {
  let phase = Math.abs(noise(3)), before = 0;
  return (s) => {
    phase += 2 * Math.PI * rate * (1 + noise(0.08)) * (s - before); before = s;
    return strength * (Math.sin(phase) + 0.4 * Math.sin(2 * phase + 1) + uneven * Math.sin(phase / 2)) + noise(noisy * 1.7);
  };
};

test("running with the phone in the hand or a bag is running, a firm walk isn't", () => {
  const share = (want, o) => Array.from({ length: 100 }, () => classify(record(gait(o))).activity).filter((a) => a === want).length;
  assert.ok(share("run", { rate: 2.7, strength: 3.5 }) >= 97, "run in hand");
  assert.ok(share("run", { rate: 2.55, strength: 2.8 }) >= 90, "jog in hand");
  assert.ok(share("run", { rate: 2.7, strength: 5, uneven: 0.8 }) >= 97, "run, bag");
  assert.ok(share("walk", { rate: 1.9, strength: 2 }) >= 97, "walk, pocket");
  assert.ok(share("walk", { rate: 2.1, strength: 3.6 }) >= 97, "brisk walk");
  assert.ok(share("walk", { rate: 1.8, strength: 0.9 }) >= 97, "walk, hand");
});

test("step rhythm is about right, also on slow sensors", () => {
  for (const hz of [20, 60, 100]) {
    const r = classify(record(steps(1.9, 2), hz));
    assert.equal(r.activity, "walk");
    assert.ok(Math.abs(r.cadence - 1.9) < 0.25, `${hz} Hz: ${r.cadence}`);
  }
});

test("too little data says nothing", () => {
  assert.equal(classify([]).activity, null);
  assert.equal(classify(record(steps(2, 2)).slice(0, 30)).activity, null);
});

test("fake motion for the demo reaches listeners", () => {
  const seen = [];
  const off = onMotion((x) => seen.push(x.activity));
  setFakeMotion("run"); setFakeMotion("run"); setFakeMotion("still");
  assert.equal(getMotion().activity, "still");
  off(); setFakeMotion(undefined);
  assert.deepEqual(seen, ["run", "still"]);
});

test("the clock can be moved and sped up", () => {
  setClock({ at: 1000, rate: 100 });
  assert.ok(now() >= 1000 && now() < 20000);
  resetClock();
  assert.ok(Math.abs(now() - Date.now()) < 50);
});
