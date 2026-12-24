import { expect, test } from "vitest";
import { classify } from "./gait.ts";

let seed = 7;
const noise = (a: number) => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * a;
/** 2.4 s of samples at `hz` from a formula of time in seconds. */
const record = (fn: (s: number) => number, hz = 60) => Array.from({ length: Math.round(2.4 * hz) }, (_, i) => ({ t: (i * 1000) / hz, m: 9.81 + fn(i / hz) }));
const steps = (rate: number, strength: number) => (s: number) => strength * Math.sin(2 * Math.PI * rate * s) + strength * 0.3 * Math.sin(Math.PI * rate * s) + noise(strength * 0.15);

test("standing, walking, running and shaking along are told apart", () => {
  expect(classify(record(() => noise(0.05))).activity).toBe("still");
  expect(classify(record(steps(1.8, 1.8))).activity).toBe("walk");
  expect(classify(record(steps(2.8, 9))).activity).toBe("run");
  expect(classify(record(() => noise(0.7))).activity).toBe("vehicle");
});

/** A more lifelike gait: uneven rhythm, harder second beat, left and right foot not alike, sensor noise. */
const gait = ({ rate, strength, uneven = 0.3, noisy = 0.3 }: { rate: number; strength: number; uneven?: number; noisy?: number }) => {
  let phase = Math.abs(noise(3)), before = 0;
  return (s: number) => {
    phase += 2 * Math.PI * rate * (1 + noise(0.08)) * (s - before); before = s;
    return strength * (Math.sin(phase) + 0.4 * Math.sin(2 * phase + 1) + uneven * Math.sin(phase / 2)) + noise(noisy * 1.7);
  };
};

test("running with the phone in the hand or a bag is running, a firm walk isn't", () => {
  const share = (want: string, o: Parameters<typeof gait>[0]) => Array.from({ length: 100 }, () => classify(record(gait(o))).activity).filter((a) => a === want).length;
  expect(share("run", { rate: 2.7, strength: 3.5 }), "run in hand").toBeGreaterThanOrEqual(97);
  expect(share("run", { rate: 2.55, strength: 2.8 }), "jog in hand").toBeGreaterThanOrEqual(90);
  expect(share("run", { rate: 2.7, strength: 5, uneven: 0.8 }), "run, bag").toBeGreaterThanOrEqual(97);
  expect(share("walk", { rate: 1.9, strength: 2 }), "walk, pocket").toBeGreaterThanOrEqual(97);
  expect(share("walk", { rate: 2.1, strength: 3.6 }), "brisk walk").toBeGreaterThanOrEqual(97);
  expect(share("walk", { rate: 1.8, strength: 0.9 }), "walk, hand").toBeGreaterThanOrEqual(97);
});

test.each([20, 60, 100])("step rhythm is about right at %i readings a second", (hz) => {
  const r = classify(record(steps(1.9, 2), hz));
  expect(r.activity).toBe("walk");
  expect(Math.abs(r.cadence! - 1.9)).toBeLessThan(0.25);
});

test("too little data says nothing", () => {
  expect(classify([]).activity).toBeNull();
  expect(classify(record(steps(2, 2)).slice(0, 30)).activity).toBeNull();
});
