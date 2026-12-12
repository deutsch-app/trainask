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
  assert.equal(needsAI("ich will nach Köln"), true); // no "to" -> AI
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
});
