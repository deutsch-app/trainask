import { act, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as answers from "../../../../shared/fixtures/answers.ts";
import { fakeServer, type Replies } from "../../../../shared/fixtures/fetch.ts";
import { me } from "../../app/stores/me.ts";
import { search } from "../../app/stores/search.ts";
import { rereadSettings } from "../../app/stores/settings.ts";
import { show, startViews, useView } from "../../app/stores/view.ts";
import { setLang } from "../../core/i18n/index.ts";
import { storage } from "../../core/storage.ts";
import { setMyPlace } from "../../ui/myPlaces.ts";
import { hideToast, useToast } from "../../ui/toast.ts";
import { ask, dropQuestion, goOnWith } from "./ask.ts";
import { resetBox } from "./box.ts";
import { forgetStops } from "./near.ts";
import { SearchBox } from "./SearchBox.tsx";
import { SearchState } from "./SearchState.tsx";

let stop = () => {};
const serve = (replies: Replies = {}) => { const s = fakeServer(replies); vi.stubGlobal("fetch", s.fetch); return s; };
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
beforeEach(() => { vi.useFakeTimers(); rereadSettings(); forgetStops(); stop = startViews(); show("home"); });
afterEach(async () => {
  await act(async () => { dropQuestion(); resetBox(); search.clear(); search.setText(""); search.setPrefer(null); me.reset(); hideToast(); setMyPlace("home", ""); setMyPlace("work", ""); });
  stop(); vi.useRealTimers();
});
const draw = () => render(<StrictMode><SearchBox /></StrictMode>);
const box = () => screen.getByLabelText<HTMLTextAreaElement>(/Wohin\?|Where to\?/);
const type = (text: string) => fireEvent.change(box(), { target: { value: text } });
const lit = (el: HTMLElement) => [...el.querySelectorAll("mark")].map((m) => m.textContent);

test("places light up after a moment; an unchanged text isn't asked for again", async () => {
  const server = serve({ "/api/spots": { marks: [[5, 10]], read: null } }), { container } = draw();
  type("na"); await wait(400);
  expect(server.asked("/api/spots")).toHaveLength(0);
  type("nach Mainz"); await wait(299);
  expect(server.asked("/api/spots")).toHaveLength(0);
  await wait(50);
  expect(lit(container)).toEqual(["Mainz"]);
  expect(container.querySelector("[aria-hidden] mark")?.closest("[aria-hidden]")?.textContent?.replace("\u200b", "")).toBe("nach Mainz");
  type("nach Mainz m"); expect(lit(container)).toEqual(["Mainz"]);
});
test("a letter deleted and typed again: light and question are back (old bug P272)", async () => {
  const server = serve({ "/api/spots": answers.spotsRead }), { container } = draw();
  type("Darmstat hbff"); await wait(350);
  expect([lit(container).length, !!screen.queryByText(/Meinst du/)]).toEqual([1, true]);
  type("Darmstat hbf"); expect(screen.queryByText(/Meinst du/)).toBeNull();
  type("Darmstat hbff");
  expect([lit(container).length, !!screen.queryByText(/Meinst du/), server.asked("/api/spots").length]).toEqual([1, true, 1]);
});
test("Did you mean: a tap takes the name, the box keeps the focus, then search now", async () => {
  const server = serve({ "/api/spots": (b) => (b.text === "damstadt" ? { marks: [[0, 8]], read: "Darmstadt Hauptbahnhof" } : { marks: [], read: null }) });
  draw(); box().focus(); type("damstadt"); await wait(350);
  fireEvent.click(screen.getByText(/Meinst du/));
  expect([box().value, document.activeElement === box(), box().selectionStart]).toEqual(["nach Darmstadt Hauptbahnhof ", true, 28]);
  fireEvent.click(screen.getByText("Jetzt suchen")); await wait(10);
  expect(server.asked("/api/ask")[0]?.text).toBe("nach Darmstadt Hauptbahnhof");
});

test("suggestions: the ones around at once, then the server's; a tap doesn't search and you type on", async () => {
  me.fix({ lat: 49.87, lon: 8.65, t: 0, speed: null, accuracy: 9 });
  const server = serve({ "/api/suggest": (b) => ({ stops: b.text ? [{ name: "Luisenthal", rail: true }] : [{ name: "Luisenplatz", lat: 49.8728, lon: 8.6512, rail: false, km: 0.42 }] }) });
  draw(); act(() => box().focus()); await wait(1);
  type("nach lu");
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Luisenplatz400 m"]);
  await wait(230);
  expect(screen.getAllByRole("option")).toHaveLength(2);
  expect(screen.queryByText("nach München morgen um 9")).toBeNull(); // the examples make room
  const row = screen.getAllByRole("option")[0]!;
  expect(fireEvent.pointerDown(row)).toBe(false); // the focus stays in the box
  expect(fireEvent.mouseDown(row)).toBe(false);
  fireEvent.click(row);
  expect([box().value, document.activeElement === box(), box().selectionStart, server.asked("/api/ask").length, screen.queryAllByRole("option").length]).toEqual(["nach Luisenplatz ", true, 17, 0, 0]);
  type("nach Luisenplatz tom"); await wait(500);
  expect(screen.queryAllByRole("option")).toHaveLength(0);
});
test("suggestions: an answer for older letters is dropped", async () => {
  const late: (() => void)[] = [];
  serve({ "/api/suggest": (b) => new Promise((done) => { late.push(() => done({ stops: [{ name: `Mainz ${b.text}`, rail: true }] })); }) });
  draw(); type("mai"); await wait(230); type("main"); await wait(230);
  late[1]!(); await wait(1); late[0]!(); await wait(1);
  expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Mainz main"]);
});
test("suggestions by keyboard: arrows wrap round, Enter takes the row, the first Escape closes only the list", async () => {
  const server = serve({ "/api/suggest": { stops: [{ name: "Mainz Hbf", rail: true }, { name: "Mainz Nord", rail: true }] } });
  draw(); act(() => box().focus()); type("mainz"); await wait(230);
  const marked = () => document.getElementById(box().getAttribute("aria-activedescendant") ?? "")?.textContent;
  fireEvent.keyDown(box(), { key: "ArrowDown" }); expect(marked()).toBe("Mainz Hbf");
  fireEvent.keyDown(box(), { key: "ArrowUp" }); expect(marked()).toBe("Mainz Nord");
  fireEvent.keyDown(box(), { key: "ArrowDown" }); expect(marked()).toBe("Mainz Hbf");
  expect(screen.getByText("2 Vorschläge")).toBeTruthy();
  fireEvent.keyDown(box(), { key: "Escape" });
  expect([screen.queryAllByRole("option").length, !!document.querySelector("[class*=open]")]).toEqual([0, true]);
  fireEvent.keyDown(box(), { key: "Escape" });
  expect(document.querySelector("[class*=open]")).toBeNull();
  type("mainz "); await wait(230);
  fireEvent.keyDown(box(), { key: "ArrowDown" }); fireEvent.keyDown(box(), { key: "Enter" });
  expect([box().value, server.asked("/api/ask").length]).toEqual(["nach Mainz Hbf ", 0]);
});

test("Enter searches; Shift+Enter, half a letter and an empty box don't", async () => {
  const server = serve(); draw();
  fireEvent.keyDown(box(), { key: "Enter" }); await wait(1);
  expect(document.activeElement).toBe(box());
  type("nach Ulm");
  fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
  fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
  fireEvent.keyDown(box(), { key: "Enter", keyCode: 229 }); await wait(1); // how Safari says it
  expect(server.asked("/api/ask")).toHaveLength(0);
  fireEvent.keyDown(box(), { key: "Enter" }); await wait(1);
  expect([server.asked("/api/ask").length, document.activeElement === box(), useView.getState().view]).toEqual([1, false, "results"]);
});
test("X empties the box and gives it the focus", () => {
  serve(); draw();
  expect(screen.queryByLabelText("Text löschen")).toBeNull();
  type("nach Ulm"); fireEvent.click(screen.getByLabelText("Text löschen"));
  expect([box().value, document.activeElement === box(), !!screen.queryByLabelText("Text löschen")]).toEqual(["", true, false]);
});

test("wishes: two exclude each other, two are remembered, none searches", async () => {
  const server = serve(); draw();
  const wish = (name: string | RegExp) => screen.getAllByRole("button", { name }).find((b) => b.hasAttribute("aria-pressed"))!, on = () => screen.getAllByRole("button", { pressed: true }).map((b) => b.textContent);
  fireEvent.click(wish("Schnellste")); fireEvent.click(wish("Wenig umsteigen"));
  expect(on()).toEqual(["Wenig umsteigen"]);
  fireEvent.click(wish("Wenig umsteigen")); fireEvent.click(wish("Deutschlandticket")); fireEvent.click(wish(/Mehr Zeit:/));
  expect([on(), storage.get("dticket"), storage.get("moretime"), server.calls.length]).toEqual([["D-Ticket", "Mehr Zeit"], true, true, 0]);
  expect(wish("Deutschlandticket").closest("[class*=below]")).toBeNull(); // on phones that part is folded away: nobody found them there
});
test("examples: in your language, a tap searches, gone once you have been somewhere", async () => {
  const server = serve(), { unmount } = draw();
  act(() => setLang("en"));
  fireEvent.click(screen.getByText("to Munich tomorrow at 9")); await wait(1);
  expect([box().value, server.asked("/api/ask")[0]?.lang]).toEqual(["to Munich tomorrow at 9", "en"]);
  unmount(); draw();
  expect(screen.queryByRole("button", { name: "to Munich tomorrow at 9" })).toBeNull();
});

class Speech {
  static last: Speech;
  lang = ""; interimResults = false; continuous = false; aborted = false;
  onresult: ((e: unknown) => void) | null = null; onend: (() => void) | null = null; onerror: ((e: { error: string }) => void) | null = null;
  constructor() { Speech.last = this; }
  start() {} stop() { this.onend?.(); } abort() { this.aborted = true; this.onend?.(); }
  hear(...parts: string[]) { act(() => this.onresult?.({ results: parts.map((transcript) => [{ transcript }]) })); }
}
test("voice: shows what it hears and searches after 2.5 s of silence; silence alone does nothing", async () => {
  const server = serve(); vi.stubGlobal("webkitSpeechRecognition", Speech); draw();
  const mic = screen.getByLabelText("Sprechen statt tippen");
  fireEvent.click(mic); expect([mic.getAttribute("aria-pressed"), Speech.last.lang]).toEqual(["true", "de-DE"]);
  fireEvent.click(mic); await wait(1); expect([mic.getAttribute("aria-pressed"), server.asked("/api/ask").length]).toEqual(["false", 0]);
  fireEvent.click(mic); Speech.last.hear("nach "); await wait(2000); Speech.last.hear("nach ", "Ulm");
  expect(box().value).toBe("nach Ulm");
  await wait(2400); expect(server.asked("/api/ask")).toHaveLength(0);
  await wait(200); expect(server.asked("/api/ask")[0]?.text).toBe("nach Ulm");
});
test("voice: blocked says so, no speech doesn't, leaving the screen stops it without a search", async () => {
  const server = serve(); vi.stubGlobal("SpeechRecognition", Speech); const { unmount } = draw();
  const mic = screen.getByLabelText("Sprechen statt tippen"), fail = (error: string) => { fireEvent.click(mic); act(() => { Speech.last.onerror?.({ error }); Speech.last.onend?.(); }); };
  fail("no-speech"); expect(useToast.getState().message).toBeNull();
  fail("service-not-allowed"); expect(useToast.getState().message?.text).toContain("gesperrt");
  fireEvent.click(mic); Speech.last.hear("nach Ulm"); unmount(); await wait(3000);
  expect([Speech.last.aborted, server.asked("/api/ask").length]).toEqual([true, 0]);
});

// ---- on the results screen ----
const drawState = () => render(<StrictMode><section tabIndex={-1} data-testid="screen"><SearchState /></section></StrictMode>);
test("searching: says so, and after 4 s that it takes longer", async () => {
  serve({ "/api/ask": "silence" }); drawState();
  act(() => void ask("nach Ulm"));
  expect(screen.getByRole("status").textContent).toBe("Suche Verbindungen …");
  await wait(4000); expect(screen.getByRole("status").textContent).toBe("Dauert etwas länger …");
  await wait(45_000); expect(screen.getByRole("alert").textContent).toContain("zu lange");
  act(() => setLang("en")); expect([screen.getByRole("alert").textContent, !!screen.getByText("Try again")]).toEqual(["This is taking too long. Try again in a moment.", true]);
});
test("where do you start: quick choices, typed text survives the language, an exact station counts", async () => {
  setMyPlace("home", "Weg 1, Ulm"); storage.set("recent", [{ to: { name: "Köln Hbf", place: "1,1", kind: "station" }, from: { name: "Mainz Hauptbahnhof", place: "2,2", kind: "station" } }]);
  const server = serve({ "/api/ask": answers.problems.needStart, "/api/suggest": { stops: [{ name: "Darmstadt Schloss", lat: 1, lon: 2, rail: false }] } });
  drawState(); await act(() => ask("nach Köln"));
  const input = screen.getByRole<HTMLInputElement>("combobox");
  expect([document.activeElement === input, screen.queryByRole("alert"), !!screen.getByText("Zuhause"), !!screen.getByText("Mainz Hbf")]).toEqual([true, null, true, true]);
  fireEvent.change(input, { target: { value: "schloss" } }); await wait(230);
  act(() => setLang("en")); expect([input.value, !!screen.getByText("Where do you start?")]).toEqual(["schloss", true]);
  fireEvent.click(screen.getByLabelText("Continue")); await wait(1);
  expect(server.asked("/api/ask").at(-1)).toMatchObject({ text: "von Darmstadt Schloss nach Köln", fromPick: { name: "Darmstadt Schloss", place: "1,2" } });
  expect(screen.getByRole<HTMLInputElement>("combobox").value).toBe(""); // asked again: a fresh question
});
test("where to: home, work and where you went; the focus goes to the screen when it closes", async () => {
  setMyPlace("home", "Weg 1, Ulm"); setMyPlace("work", "Merck");
  let first = true;
  const server = serve({ "/api/ask": () => { const reply = first ? answers.problems.needTo : answers.ask; first = false; return reply; } });
  drawState(); await act(() => ask("morgen um 8"));
  const work = screen.getByText("Arbeit"); act(() => work.focus()); fireEvent.click(work);
  expect(document.activeElement).toBe(screen.getByTestId("screen"));
  await wait(1); expect(server.asked("/api/ask")[1]).toMatchObject({ toText: "Merck" });
  expect(screen.getByTestId("screen").textContent).toBe(""); // there is a list now
});
test("several trips: one tap goes on with that one", async () => {
  const server = serve({ "/api/ask": (b) => (b.trip == null ? { choose: [{ from: null, to: "Ulm" }, { from: "Ulm", to: "Mainz Hauptbahnhof" }], two: false } : answers.ask) });
  drawState(); await act(() => ask("nach Ulm und dann nach Mainz"));
  expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Dein Standort → Ulm", "Ulm → Mainz Hbf"]);
  fireEvent.click(screen.getByText("Ulm → Mainz Hbf")); await wait(1);
  expect(server.asked("/api/ask")[1]).toMatchObject({ text: "nach Ulm und dann nach Mainz", trip: 1 });
});
test("trouble: the right way on for each", async () => {
  drawState();
  const buttons = async (reply: Replies["/api/ask"]) => { serve({ "/api/ask": reply }); await act(() => ask("nach Ulm")); return screen.queryAllByRole("button").map((b) => b.textContent); };
  expect(await buttons(answers.problems.down)).toEqual(["Nochmal versuchen"]);
  expect(await buttons(answers.problems.notFound)).toEqual(["Frage ändern"]);
  expect(await buttons(answers.problems.tooMany)).toEqual([]);
  expect(await buttons(answers.problems.justWalk)).toEqual([]);
  expect(await buttons(answers.problems.noAI)).toEqual(["Eigenen Schlüssel nutzen"]);
});

// ---- found by the checker ----
test("a route opened from its card doesn't fill the empty box, a reload does", async () => {
  serve(); search.setText("nach Ulm"); const { unmount } = draw();
  expect(box().value).toBe("nach Ulm");
  unmount(); await act(async () => resetBox()); search.setText(""); draw();
  act(() => search.setText("von A nach B"));
  expect(box().value).toBe("");
});
test("asked before the places are known: they light up later, but nothing is asked back", async () => {
  serve({ "/api/spots": { marks: [[5, 10]], read: "Mainz Hbf" } }); const { container } = draw();
  type("nach Mainz "); fireEvent.keyDown(box(), { key: "Enter" }); await wait(400);
  expect([lit(container), screen.queryByText(/Meinst du/)]).toEqual([["Mainz"], null]);
});
test("a refused location is still said after leaving the screen", () => {
  serve(); vi.stubGlobal("navigator", Object.assign(Object.create(navigator) as object, { geolocation: {} }));
  me.setLocation("denied"); const { unmount } = draw(); unmount(); draw();
  expect(screen.getByText(/im Browser gesperrt/)).toBeTruthy();
});
test("the same example again keeps the start you gave", async () => {
  const server = serve({ "/api/ask": answers.problems.needStart }), { unmount } = draw(), example = () => fireEvent.click(screen.getByRole("button", { name: "nach München morgen um 9" }));
  example(); await wait(1); await act(() => goOnWith({ fromText: "Kiel" }));
  search.setText("nach München morgen um 9"); unmount(); draw(); example(); await wait(1);
  expect(server.asked("/api/ask").at(-1)?.fromText).toBe("Kiel");
});
