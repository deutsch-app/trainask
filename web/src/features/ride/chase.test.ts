// The old tests of the dash to the platform.
import { assert, test } from "vitest";
import { createChase, type Chased } from "./chase.ts";

/** Come closer at `v` m/s for `n` seconds, starting `meters` away with `secs` left. Returns the last answer. */
const dash = (c: ReturnType<typeof createChase>, { meters, secs, v, n }: { meters: number; secs: number; v: number; n: number }): Chased => {
  let r!: Chased;
  for (let s = 0; s <= n; s++) r = c.update({ key: "a", meters: Math.round(meters - v * s), secs: secs - s, speed: Math.max(0, v), at: s * 1000 });
  return r;
};

test("the speed you need: easy, fast walk, jog, run", () => {
  const pace = (meters: number, secs: number) => { const r = createChase().update({ key: "x", meters, secs, at: 0 }); return [r.i, r.kmh]; };
  assert.deepEqual(pace(100, 220), [0, 2]);
  assert.deepEqual(pace(300, 220), [1, 6]);
  assert.deepEqual(pace(450, 220), [2, 9]);
  assert.deepEqual(pace(700, 220), [3, 13]);
});

test("fast enough, too slow with the seconds you're short, standing, wrong way", () => {
  assert.strictEqual(dash(createChase(), { meters: 500, secs: 180, v: 3.5, n: 20 }).verdict, "ok");
  const slow = dash(createChase(), { meters: 500, secs: 180, v: 2, n: 20 }); // 460 m at 2 m/s = 230 s, 140 s left
  assert.deepEqual([slow.verdict, slow.gap, slow.you], ["slow", 90, 7]);
  assert.strictEqual(dash(createChase(), { meters: 500, secs: 180, v: 0, n: 20 }).verdict, "go");
  assert.strictEqual(dash(createChase(), { meters: 300, secs: 180, v: -1.5, n: 20 }).verdict, "away");
});

test("the race: ahead of the marker when you're fast, behind it when you're slow", () => {
  const fast = dash(createChase(), { meters: 500, secs: 180, v: 4, n: 60 }), slow = dash(createChase(), { meters: 500, secs: 180, v: 2, n: 60 });
  assert.ok(fast.done > fast.due && slow.done < slow.due);
});

test("impossible: no chase, unless you want to try; the last steps always count", () => {
  assert.strictEqual(createChase().update({ key: "x", meters: 1500, secs: 120, at: 0 }).calm, true);
  assert.strictEqual(createChase().update({ key: "x", meters: 1500, secs: 120, at: 0, force: true }).calm, false);
  assert.strictEqual(createChase().update({ key: "x", meters: 40, secs: 8, at: 0 }).calm, false);
});

test("can't run: a fast walk is shown, anything faster is not asked of you", () => {
  assert.strictEqual(createChase().update({ key: "x", meters: 300, secs: 220, at: 0, norun: true }).calm, false);
  assert.strictEqual(createChase().update({ key: "x", meters: 450, secs: 220, at: 0, norun: true }).calm, true);
});

test("rough GPS from the start, or two looks in one second: no crash", () => {
  const c = createChase();
  for (const [at, vague] of [[0, false], [1000, true], [1300, true], [1400, false]] as const) c.update({ key: "x", meters: 400, secs: 200, at, vague });
});

test("walking along the platform, hardly coming closer: no 'Go, now!'", () => {
  const c = createChase(), seen = new Set();
  for (let s = 0; s <= 30; s++) seen.add(c.update({ key: "x", meters: Math.round(180 - 0.55 * s), secs: 150 - s, speed: 1.4, at: s * 1000 }).verdict);
  assert.ok(!seen.has("go") && !seen.has("away"), [...seen].join());
  assert.strictEqual(dash(createChase(), { meters: 180, secs: 150, v: 0, n: 10 }).verdict, "go");
});

test("numbers around a limit don't make the pace jump", () => {
  const c = createChase(), seen = new Set();
  for (let s = 0; s < 40; s++) seen.add(c.update({ key: "a", meters: 360 + (s % 2 ? 6 : -6), secs: 220, at: s * 1000 }).i);
  assert.strictEqual(seen.size, 1);
});

test("never short by more than the time left; walking beside the platform there is no number at all", () => {
  for (const v of [0.1, 0.3, 0.55, 1, 2]) for (const meters of [120, 180, 400]) {
    const c = createChase();
    for (let s = 0; s <= 60; s++) {
      const r = c.update({ key: "x", meters: Math.round(meters - v * s), secs: 150 - s, speed: Math.max(1.3, v), at: s * 1000 });
      assert.ok(r.gap == null || r.gap <= 150 - s, `${r.gap} s short with ${150 - s} s left`);
      if (v < 0.5 && s > 15) assert.ok(r.gap == null, `${v} m/s closer: ${r.gap}`);
    }
  }
});
