import { test } from "node:test";
import assert from "node:assert/strict";
import { createSteps } from "../public/js/views.js";

/** A browser history: go() arrives later, push and replace happen at once. `run()` lets time pass. */
function browser(state = null, entries = [state]) {
  let i = entries.length - 1, jobs = [], steps = null;
  const seen = [], closed = [];
  const travel = (d) => { if (entries[i + d] !== undefined) { i += d; steps.popped(); } };
  const h = {
    get state() { return entries[i]; },
    pushState(s) { entries.splice(++i, Infinity, s); },
    replaceState(s) { entries[i] = s; },
    go(d) { jobs.push(() => travel(d)); },
  };
  steps = createSteps(h, (view) => seen.push(view), (fn, ms) => { if (ms < 1000) jobs.push(fn); });
  const run = () => { for (let k = 0; jobs.length && k < 100; k++) jobs.shift()(); };
  return {
    steps, seen, closed, entries, run,
    one: () => jobs.shift()?.(),
    press: (d = -1) => jobs.push(() => travel(d)), // the phone's own back button
    open: (name) => steps.layer(() => closed.push(name)),
    get views() { return entries.map((e) => e.view); }, get at() { return i; }, get view() { return seen.at(-1); },
  };
}
const begin = (...views) => { const b = browser(); b.steps.start(() => false); views.forEach((v) => b.steps.show(v)); return b; };

test("screens: forward, back, replaced", () => {
  const b = begin("results", "trip");
  assert.deepEqual(b.views, ["home", "results", "trip"]);
  b.press(); b.run();
  assert.equal(b.view, "results");
  assert.equal(b.steps.back(), true); b.run();
  assert.equal(b.view, "home");
  assert.equal(b.steps.back(), false);
  b.steps.show("results"); b.steps.show("live", true); b.run();
  assert.deepEqual(b.views, ["home", "live"]);
  b.steps.show("home", true); b.run(); // the first screen lies right below: no second one on top of it
  assert.equal(b.at, 0);
  assert.equal(b.view, "home");
});

test("back closes what lies on top and changes no screen", () => {
  const b = begin("results"), seen = b.seen.length;
  const done = b.open("dialog");
  assert.equal(b.at, 2);
  b.press(); b.run(); done(); b.run(); // done() comes too, from the close event: nothing left to do
  assert.deepEqual(b.closed, ["dialog"]);
  assert.equal(b.seen.length, seen);
  assert.equal(b.at, 1);
  b.press(); b.run();
  assert.equal(b.view, "home");
});

test("closed by its own button: its step is gone too", () => {
  const b = begin("results"), done = b.open("dialog");
  done(); b.run();
  assert.equal(b.at, 1);
  assert.deepEqual(b.closed, []);
  b.press(1); b.run(); // "forward" leads to the dead step: straight back
  assert.equal(b.at, 1);
  assert.equal(b.view, "results");
  b.press(); b.run();
  assert.equal(b.view, "home");
});

test("closed and another screen in the same tap, whichever comes first", () => {
  for (const early of [true, false]) {
    const b = begin(), done = b.open("dialog");
    if (early) done();
    b.steps.show("results");
    if (!early) done();
    b.run();
    assert.deepEqual(b.views, ["home", "results"]);
    assert.equal(b.view, "results");
    b.press(); b.run();
    assert.equal(b.view, "home");
  }
});

test("another screen while the closed one's step is still on its way out", () => {
  const b = begin("results"), done = b.open("map");
  done();
  b.one(); // the timer ran, history.go is under way
  b.steps.show("trip");
  b.run();
  assert.deepEqual(b.views, ["home", "results", "trip"]);
  assert.equal(b.view, "trip");
});

test("a dialog that stays open over a new screen, and over a replaced one", () => {
  const b = begin("results"), done = b.open("dialog");
  b.steps.show("trip"); b.run();
  assert.deepEqual(b.views, ["home", "results", "trip", "trip"]);
  b.steps.show("live", true); b.run();
  assert.deepEqual(b.views, ["home", "results", "live", "live"]);
  b.press(); b.run();
  assert.deepEqual(b.closed, ["dialog"]);
  assert.equal(b.view, "live");
  done(); b.press(); b.run();
  assert.equal(b.view, "results");
});

test("one dialog after the other, and two on top of each other", () => {
  const b = begin(), first = b.open("one");
  first(); const second = b.open("two"); b.run();
  assert.equal(b.at, 1);
  const third = b.open("three");
  second(); b.run(); // the lower one goes first
  assert.equal(b.at, 1);
  b.press(); b.run();
  assert.deepEqual(b.closed, ["three"]);
  third(); b.run();
  assert.equal(b.at, 0);
});

test("back twice quickly: the dialog, then the screen", () => {
  const b = begin("results", "trip");
  b.open("dialog");
  b.press(); b.press(); b.run();
  assert.deepEqual(b.closed, ["dialog"]);
  assert.equal(b.view, "results");
  // closed by its button and "back" right after it
  const c = begin("results", "trip"), done = c.open("dialog");
  done(); c.press(); c.run();
  assert.equal(c.view, "results");
  assert.equal(c.at, 1);
});

test("the page's own back button closes everything on top as well", () => {
  const b = begin("results", "trip");
  b.open("map"); b.open("dialog");
  b.steps.back(); b.steps.show("live"); b.run(); // and a screen asked for meanwhile comes after it
  assert.deepEqual(b.closed, ["dialog", "map"]);
  assert.deepEqual(b.views, ["home", "results", "live"]);
  assert.equal(b.view, "live");
});

test("reload: a screen that can be shown stays, its dialog's step goes, everything else starts at the first screen", () => {
  const before = () => { const b = begin("results", "trip"); b.open("dialog"); return [...b.entries]; };
  const b = browser(null, before());
  b.steps.start((v) => v === "trip"); b.run();
  assert.equal(b.view, "trip");
  assert.equal(b.at, 2);
  b.press(); b.run();
  assert.equal(b.view, "results");

  const c = browser(null, before());
  c.steps.start(() => false); c.steps.show("live"); c.run(); // a running trip goes on
  assert.deepEqual(c.views, ["home", "live"]);
  c.press(); c.run();
  assert.equal(c.view, "home");
});
