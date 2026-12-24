import { expect, test } from "vitest";
import { createSteps, type Entry, type Steps, type View } from "./steps.ts";

/** A browser history: go() arrives later, push and replace happen at once. `run()` lets time pass. */
function browser(state: Entry | null = null, entries: (Entry | null)[] = [state]) {
  let i = entries.length - 1, jobs: (() => void)[] = [];
  let steps: Steps;
  const seen: View[] = [], closed: string[] = [];
  const travel = (d: number) => { if (entries[i + d] !== undefined) { i += d; steps.popped(); } };
  const h = {
    get state() { return entries[i] ?? null; },
    pushState(s: Entry) { entries.splice(++i, Infinity, s); },
    replaceState(s: Entry) { entries[i] = s; },
    go(d: number) { jobs.push(() => travel(d)); },
  };
  steps = createSteps(h, (view) => seen.push(view), (fn, ms) => { if (ms < 1000) jobs.push(fn); });
  const run = () => { for (let k = 0; jobs.length && k < 100; k++) jobs.shift()!(); };
  return {
    steps, seen, closed, entries, run,
    one: () => jobs.shift()?.(),
    press: (d = -1) => jobs.push(() => travel(d)), // the phone's own back button
    open: (name: string) => steps.layer(() => closed.push(name)),
    get views() { return entries.map((e) => e?.view); }, get at() { return i; }, get view() { return seen.at(-1); },
  };
}
const begin = (...views: View[]) => { const b = browser(); b.steps.start(() => false); views.forEach((v) => b.steps.show(v)); return b; };

test("screens: forward, back, replaced", () => {
  const b = begin("results", "trip");
  expect(b.views).toEqual(["home", "results", "trip"]);
  b.press(); b.run();
  expect(b.view).toBe("results");
  expect(b.steps.back()).toBe(true); b.run();
  expect(b.view).toBe("home");
  expect(b.steps.back()).toBe(false);
  b.steps.show("results"); b.steps.show("live", true); b.run();
  expect(b.views).toEqual(["home", "live"]);
  b.steps.show("home", true); b.run(); // the first screen lies right below: no second one on top of it
  expect(b.at).toBe(0);
  expect(b.view).toBe("home");
});

test("back closes what lies on top and changes no screen", () => {
  const b = begin("results"), seen = b.seen.length;
  const done = b.open("dialog");
  expect(b.at).toBe(2);
  b.press(); b.run(); done(); b.run(); // done() comes too, from the close event: nothing left to do
  expect(b.closed).toEqual(["dialog"]);
  expect(b.seen.length).toBe(seen);
  expect(b.at).toBe(1);
  b.press(); b.run();
  expect(b.view).toBe("home");
});

test("closed by its own button: its step is gone too", () => {
  const b = begin("results"), done = b.open("dialog");
  done(); b.run();
  expect(b.at).toBe(1);
  expect(b.closed).toEqual([]);
  b.press(1); b.run(); // "forward" leads to the dead step: straight back
  expect(b.at).toBe(1);
  expect(b.view).toBe("results");
  b.press(); b.run();
  expect(b.view).toBe("home");
});

test("closed and another screen in the same tap, whichever comes first", () => {
  for (const early of [true, false]) {
    const b = begin(), done = b.open("dialog");
    if (early) done();
    b.steps.show("results");
    if (!early) done();
    b.run();
    expect(b.views).toEqual(["home", "results"]);
    expect(b.view).toBe("results");
    b.press(); b.run();
    expect(b.view).toBe("home");
  }
});

test("another screen while the closed one's step is still on its way out", () => {
  const b = begin("results"), done = b.open("map");
  done();
  b.one(); // the timer ran, history.go is under way
  b.steps.show("trip");
  b.run();
  expect(b.views).toEqual(["home", "results", "trip"]);
  expect(b.view).toBe("trip");
});

test("a dialog that stays open over a new screen, and over a replaced one", () => {
  const b = begin("results"), done = b.open("dialog");
  b.steps.show("trip"); b.run();
  expect(b.views).toEqual(["home", "results", "trip", "trip"]);
  b.steps.show("live", true); b.run();
  expect(b.views).toEqual(["home", "results", "live", "live"]);
  b.press(); b.run();
  expect(b.closed).toEqual(["dialog"]);
  expect(b.view).toBe("live");
  done(); b.press(); b.run();
  expect(b.view).toBe("results");
});

test("one dialog after the other, and two on top of each other", () => {
  const b = begin(), first = b.open("one");
  first(); const second = b.open("two"); b.run();
  expect(b.at).toBe(1);
  const third = b.open("three");
  second(); b.run(); // the lower one goes first
  expect(b.at).toBe(1);
  b.press(); b.run();
  expect(b.closed).toEqual(["three"]);
  third(); b.run();
  expect(b.at).toBe(0);
});

test("back twice quickly: the dialog, then the screen", () => {
  const b = begin("results", "trip");
  b.open("dialog");
  b.press(); b.press(); b.run();
  expect(b.closed).toEqual(["dialog"]);
  expect(b.view).toBe("results");
  // closed by its button and "back" right after it
  const c = begin("results", "trip"), done = c.open("dialog");
  done(); c.press(); c.run();
  expect(c.view).toBe("results");
  expect(c.at).toBe(1);
});

test("the page's own back button closes everything on top as well", () => {
  const b = begin("results", "trip");
  b.open("map"); b.open("dialog");
  b.steps.back(); b.steps.show("live"); b.run(); // and a screen asked for meanwhile comes after it
  expect(b.closed).toEqual(["dialog", "map"]);
  expect(b.views).toEqual(["home", "results", "live"]);
  expect(b.view).toBe("live");
});

test("reload: a screen that can be shown stays, its dialog's step goes, everything else starts at the first screen", () => {
  const before = () => { const b = begin("results", "trip"); b.open("dialog"); return [...b.entries]; };
  const b = browser(null, before());
  b.steps.start((v) => v === "trip"); b.run();
  expect(b.view).toBe("trip");
  expect(b.at).toBe(2);
  b.press(); b.run();
  expect(b.view).toBe("results");

  const c = browser(null, before());
  c.steps.start(() => false); c.steps.show("live"); c.run(); // a running trip goes on
  expect(c.views).toEqual(["home", "live"]);
  c.press(); c.run();
  expect(c.view).toBe("home");
});
