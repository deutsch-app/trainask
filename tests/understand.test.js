// Run all tests with:  npm test   (or: node --test tests/)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readSimple, needsAI, repairAIAnswer } from "../src/understand.js";

test("quick reader understands simple questions", () => {
  const cases = {
    "from Berlin Hbf to Hamburg": ["Berlin Hbf", "Hamburg"],
    "Darmstadt to Frankfurt am Main": ["Darmstadt", "Frankfurt am Main"],
    "to Munich": [null, "Munich"],
    "i want to go to Berlin": [null, "Berlin"],
    "how do i get to Frankfurt Hbf": [null, "Frankfurt Hbf"],
    "take me to Köln Dom": [null, "Köln Dom"],
    "to monkey drive printing facoty i have to reach on mondy 8 pm which connect": [null, "monkey drive printing facoty"],
  };
  for (const [text, [from, to]] of Object.entries(cases)) {
    const q = readSimple(text);
    assert.equal(q.from, from, `from of "${text}"`);
    assert.equal(q.to, to, `to of "${text}"`);
  }
});

test("Deutschlandticket is noticed and cut from the place name", () => {
  const q = readSimple("to Köln with Deutschlandticket");
  assert.equal(q.to, "Köln");
  assert.equal(q.dticket, true);
});

test("only questions with times or wishes need the AI", () => {
  assert.equal(needsAI("from Berlin Hbf to Hamburg"), false);
  assert.equal(needsAI("Darmstadt to Frankfurt"), false);
  assert.equal(needsAI("to Munich tomorrow at 9"), true);
  assert.equal(needsAI("from Berlin to Hamburg, fewest changes"), true);
  assert.equal(needsAI("ich will nach Köln"), false); // German "nach" works like "to"
  assert.equal(needsAI("von Darmstadt nach Köln"), false);
  assert.equal(needsAI("nach München morgen um 9"), true);
  assert.equal(needsAI("nach Köln, Ankunft bis 18 Uhr"), true);
  assert.equal(needsAI("zum Flughafen, wenig umsteigen"), true);
  assert.equal(needsAI("übermorgen nach Bonn"), true);
  // labels like "work" / "my location", start said last, typos the quick reader can't untangle -> AI
  assert.equal(needsAI("i want to fo to wokr my location : monkey drive primnting factory from neckastra 15 darmstad"), true);
  assert.equal(needsAI("to Frankfurt Hbf from Darmstadt"), true);
  assert.equal(needsAI("ich will zur Arbeit"), true);
});

test("quick reader understands simple German questions", () => {
  const cases = {
    "von Berlin Hbf nach Hamburg": ["Berlin Hbf", "Hamburg"],
    "Darmstadt nach Frankfurt am Main": ["Darmstadt", "Frankfurt am Main"],
    "nach München": [null, "München"],
    "ich will nach Berlin": [null, "Berlin"],
    "ich möchte gerne zum Hauptbahnhof Frankfurt": [null, "Hauptbahnhof Frankfurt"],
    "wie komme ich zur Uni Mannheim?": [null, "Uni Mannheim"],
    "bring mich nach Köln Dom": [null, "Köln Dom"],
    "ich muss nach Bonn fahren": [null, "Bonn"],
    "von hier nach Hamburg": [null, "Hamburg"],
  };
  for (const [text, [from, to]] of Object.entries(cases)) {
    const q = readSimple(text);
    assert.equal(q.from, from, `from of "${text}"`);
    assert.equal(q.to, to, `to of "${text}"`);
  }
  const d = readSimple("nach Köln mit dem Deutschlandticket");
  assert.equal(d.to, "Köln");
  assert.equal(d.dticket, true);
  assert.equal(readSimple("nach Köln, Ankunft bis 9 Uhr").arriveBy, true);
});

test("a broken AI answer is repaired from the sentence", () => {
  const text = "to monkey drive printing facoty i have to reach on mondy 8 pm";
  assert.equal(repairAIAnswer({ to: null }, text).to, "monkey drive printing facoty");
  assert.deepEqual(
    [repairAIAnswer({ from: "Merck KGaA", to: null }, text).from, repairAIAnswer({ from: "Merck KGaA", to: null }, text).to],
    [null, "Merck KGaA"], // put in the wrong field
  );
  assert.equal(repairAIAnswer({ destination: "Köln Hbf" }, "x").to, "Köln Hbf"); // other key name
  assert.equal(repairAIAnswer({ from: "current location", to: "Bonn" }, "x").from, null);
  assert.equal(repairAIAnswer({ from: "Köln Dom", to: null }, "nach Köln Dom morgen").to, "Köln Dom");
  assert.equal(repairAIAnswer({ from: "aktueller Standort", to: "Bonn" }, "x").from, null);
  // "work" is a label: use the place named after it
  const friend = "i want to to go work my location: monkey drive printing factoey from neckastrasse 15  darmstadt";
  assert.equal(repairAIAnswer({ from: "Neckarstraße 15, Darmstadt", to: "work" }, friend).to, "monkey drive printing factoey");
  assert.equal(repairAIAnswer({ to: "Arbeit" }, "ich muss zur Arbeit, also Merck KGaA").to, "Merck KGaA");
  assert.equal(repairAIAnswer({ to: "Bonn" }, "to work: Bonn").to, "Bonn"); // real places stay
  assert.equal(repairAIAnswer({ from: null, to: "work" }, friend).from, "neckastrasse 15 darmstadt"); // start said last, AI dropped it
  assert.equal(repairAIAnswer({ from: null, to: "Köln" }, "to Köln from here").from, null);
});

test("long story: 'from my childhood' is not the start, 'my current location in X' means here", () => {
  const text = "I found a photo that reminded me of memories from my childhood. I also wanted to visit Monkeydrive Printing Factory in Frankfurt from my current location in Darmstadt. Then I went home.";
  const q = repairAIAnswer({ from: "Darmstadt Hbf", to: "Monkeydrive Printing Factory, Frankfurt" }, text);
  assert.equal(q.from, null);
  assert.equal(q.to, "Monkeydrive Printing Factory, Frankfurt");
  assert.equal(repairAIAnswer({ from: null, to: "Monkeydrive Printing Factory" }, text).from, null);
});

test("the AI is busy: the second model answers, and without any AI a time is never silently lost", async () => {
  const { understand } = await import("../src/understand.js"), { config } = await import("../src/config.js");
  const real = globalThis.fetch, was = { ...config.ai }, models = [], log = console.error;
  Object.assign(config.ai, { provider: "groq", model: "openai/gpt-oss-120b", groqUrl: "http://ai.test" });
  console.error = () => {};
  let both = false;
  globalThis.fetch = async (_, o) => {
    const { model } = JSON.parse(o.body);
    models.push(model);
    if (both || model.includes("120b")) return { ok: false, status: 429, text: async () => "busy" };
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"from":null,"to":"Mainz Hbf","day":"tomorrow","clock":"09:00"}' } }] }) };
  };
  try {
    assert.equal((await understand("i must reach mainz tomorrow 9 am please")).to, "Mainz Hbf");
    assert.deepEqual(models, ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
    both = true;
    await assert.rejects(understand("be in Ulm tomorrow at 8", "en"), /minute/);
    assert.equal((await understand("rewe")).to, "rewe");
  } finally { globalThis.fetch = real; Object.assign(config.ai, was); console.error = log; }
});

test("needing or looking for a place makes it the destination, without AI", () => {
  for (const [text, to] of [["i need a pharmacy", "pharmacy"], ["looking for mcfit", "mcfit"], ["i'm looking for the Rathaus", "Rathaus"], ["ich brauche eine Apotheke", "Apotheke"], ["wo ist das Klinikum?", "Klinikum"]]) {
    assert.equal(readSimple(text).to, to);
    assert.equal(needsAI(text), false, text);
  }
  assert.equal(needsAI("i want to go home"), true);
  assert.equal(readSimple("ich will nach Berlin").to, "Berlin");
});
