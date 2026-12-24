import { expect, test } from "vitest";
import type { Place, StopHint } from "../../../../shared/contracts.ts";
import { setLang } from "../../core/i18n/index.ts";
import { lightsIn, piecesOf } from "./box.ts";
import { isWhole, listFor, matching, typedPart } from "./match.ts";
import { partOf, putStop, typedStop, validPicks } from "./phrase.ts";
import { withPlaces } from "./places.ts";

const place = (name: string): Place => ({ name, place: "49.87,8.63", kind: "station" });

test("the part of the question you are typing", () => {
  const cases: Record<string, [string, string]> = {
    "mai": ["mai", "to"], "von dar": ["dar", "from"], "from dar": ["dar", "from"], "ab dar": ["dar", "from"], "nach Mainz von dar": ["dar", "from"],
    "von Darmstadt nach mai": ["mai", "to"], "to frank": ["frank", "to"], "morgen um 9 nach mai": ["mai", "to"], "how do i get to ber": ["ber", "to"], "zum fl": ["fl", "to"],
    "Neckarstraße 15": ["Neckarstraße 15", "to"], "Frankfurt am Main": ["Frankfurt am Main", "to"], "nach Rust in Baden": ["Rust in Baden", "to"],
  };
  for (const [text, [part, role]] of Object.entries(cases)) { const p = partOf(text); expect([p?.part, p?.role], text).toEqual([part, role]); expect(p!.before + p!.part).toBe(text); }
  for (const text of ["", "m", "ich will", "nach Mainz morgen", "nach Mainz um 9", "to Mainz at 9", "nach Mainz 9 Uhr", "nach Mainz 9:30", "nach Köln direkt", "nach Köln mit D-Ticket", "von Darmstadt nach", "nach Hause", "to work", "nach Mainz in 20 min", "nach Mainz\nund", `nach ${"x".repeat(41)}`]) expect(partOf(text), text).toBeNull();
});

test("a tapped station goes where you were typing", () => {
  expect(putStop("mai", "Mainz Hbf")).toEqual({ text: "nach Mainz Hbf", role: "to", ready: true });
  expect(putStop("morgen um 9 nach mai", "Mainz Hbf")?.text).toBe("morgen um 9 nach Mainz Hbf");
  expect(putStop("von dar", "Darmstadt Hbf")).toEqual({ text: "von Darmstadt Hbf nach ", role: "from", ready: false });
  expect(putStop("from dar", "Darmstadt Hbf")).toEqual({ text: "from Darmstadt Hbf to ", role: "from", ready: false });
  expect(putStop("nach Mainz von dar", "Darmstadt Hbf")).toEqual({ text: "von Darmstadt Hbf nach Mainz", role: "from", ready: true }); // the order that needs no AI
  setLang("en");
  expect(putStop("mai", "Mainz Hbf")?.text).toBe("to Mainz Hbf");
});

test("a tapped station only counts while the question still names it", () => {
  const picks = { fromPick: place("Darmstadt Hbf"), toPick: place("Frankfurt (Main) Hbf") }, sent = (text: string) => Object.keys(validPicks(picks, text)).join();
  expect(sent("von Darmstadt Hbf nach Frankfurt (Main) Hbf")).toBe("fromPick,toPick");
  expect(sent("von Darmstadt nach Frankfurt (Main) Hbf morgen um 9")).toBe("toPick");
  expect(sent("von Frankfurt (Main) Hbf nach Darmstadt Hbf")).toBe(""); // turned round
  expect(sent("nach Frankfurt (Main) Hbfs")).toBe("");
  expect(sent("nach Frankfurt (Main) Hbf und dann nach Köln")).toBe(""); // which one?
  expect(validPicks({ toPick: null }, "nach Mainz")).toEqual({});
});

test("no list for what follows a station you tapped", () => {
  expect(typedStop("nach Darmstadt Hbf tomor", { toPick: place("Darmstadt Hbf") })).toBeNull();
  expect(typedStop("nach Darmstadt Hbf tomor", {})).toBe("Darmstadt Hbf tomor");
});

test("home and work become the saved addresses", () => {
  const saved = { home: "Weg 1, Ulm", work: "Merck" }, say = (text: string) => withPlaces(text, saved).text;
  expect(say("take me home")).toBe("take me to Weg 1, Ulm");
  expect(say("nach Hause")).toBe("nach Weg 1, Ulm");
  expect(say("von zu Hause nach Mainz")).toBe("von Weg 1, Ulm nach Mainz");
  expect(say("von der Arbeit nach Hause morgen um 5")).toBe("von Merck nach Weg 1, Ulm morgen um 5");
  expect(say("from home to work")).toBe("from Weg 1, Ulm to Merck");
  expect(say("to work at 9")).toBe("to Merck at 9");
  expect(say("ins Büro")).toBe("nach Merck");
  for (const text of ["nach Hausen", "nach Homburg", "Home Depot", "zum Haus der Kunst", "Büro Müller", "work: Merck Tor 3", "zur Arbeit, also Merck", "to work at Merck", "nursing home Mainz", "Mannheim"]) expect(say(text)).toBe(text);
  expect(withPlaces("zur Arbeit", { home: "x" }).missing).toBe("work");
  expect(withPlaces("nach Mainz", {}).missing).toBeNull();
});

const stop = (name: string, more: Partial<StopHint> = {}): StopHint => ({ name, rail: false, ...more });
test("the closest stop first, a misspelled one still found", () => {
  const stops = [stop("Darmstadt Schloss", { km: 1 }), stop("Darmstadt Luisenplatz", { km: 0.2 })];
  expect(matching(stops, "darm").map((s) => s.km)).toEqual([0.2, 1]);
  expect(matching(stops, "luisnplatz")[0]?.name).toBe("Darmstadt Luisenplatz");
  expect(matching(stops, "uisenplatz")).toEqual([]); // never in the first letter
  expect(matching(stops, "lxi")).toEqual([]);        // and only from four letters on
});
test("umlauts, ß, Straße and Hauptbahnhof are the same in every spelling", () => {
  for (const [typed, name] of [["muen", "München Hbf"], ["mün", "Muenchen"], ["rheinstrasse", "Rheinstr."], ["darmstadt hbf", "Darmstadt Hauptbahnhof"], ["giess", "Gießen"]] as const) expect(matching([stop(name)], typed), typed).toHaveLength(1);
});
test("the list: the main station on top, one station once, room for a big one further away", () => {
  const close = [stop("Darmstädter Straße", { km: 0.1 }), ...[1, 2, 3, 4, 5].map((n) => stop(`Darmbach ${n}`, { km: n }))];
  const far = [stop("Darmstadt Hbf", { rail: true, lat: 49.8726, lon: 8.6302 }), stop("Darmstadt Hauptbahnhof", { rail: true, lat: 49.873, lon: 8.631 })];
  expect(listFor("darm", close, far, 6).map((s) => s.name)).toEqual(["Darmstadt Hbf", "Darmstädter Straße", "Darmbach 1", "Darmbach 2", "Darmbach 3", "Darmbach 4"]);
  expect(listFor("", close, [], 6)).toEqual([]);
  expect(listFor("", close, [], 6, true)).toHaveLength(4);
  expect(listFor(null, close, far, 6, true)).toEqual([]);
});
test("exactly what was typed, and the typed letters", () => {
  expect([isWhole("mainz", stop("Mainz Hbf")), isWhole("mainz", stop("Mainzer Straße")), isWhole(" ", stop("Mainz"))]).toEqual([true, false, false]);
  expect(typedPart("Darmstadt Schloss", "darmstadt sch")).toEqual(["Darmstadt ", "Sch", "loss"]);
  expect(typedPart("Köln (Süd)", "(sü")).toEqual(["Köln ", "(Sü", "d)"]);
  expect(typedPart("Ulm", "xyz")).toEqual(["Ulm", "", ""]);
});

test("a light stays while what is before and in it is unchanged and the word doesn't go on", () => {
  const spots = { text: "von Ulm nach Mainz", marks: [[4, 7], [13, 18]] as [number, number][], read: null };
  const lit = (text: string) => piecesOf(text, lightsIn(text, spots)).filter((x) => x.lit).map((x) => x.text);
  expect(lit("von Ulm nach Mainz morgen")).toEqual(["Ulm", "Mainz"]);
  expect(lit("von Ulm nach Mainzer")).toEqual(["Ulm"]);
  expect(lit("ab Ulm nach Mainz")).toEqual([]);
  expect(piecesOf("von Ulm", lightsIn("von Ulm", spots)).map((x) => x.text).join("")).toBe("von Ulm");
});
