import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as answers from "../../../../shared/fixtures/answers.ts";
import { fakeServer, type Replies } from "../../../../shared/fixtures/fetch.ts";
import type { AskAnswer } from "../../../../shared/contracts.ts";
import { me } from "../../app/stores/me.ts";
import { search, useSearch } from "../../app/stores/search.ts";
import { rereadSettings, setSetting } from "../../app/stores/settings.ts";
import { show, startViews, useView } from "../../app/stores/view.ts";
import { storage } from "../../core/storage.ts";
import { setMyPlace } from "../../ui/myPlaces.ts";
import { closePanel, usePanel } from "../../ui/panels.ts";
import { hideToast, useToast } from "../../ui/toast.ts";
import { ask, askBox, dropQuestion, goOnWith, repeat, useAsking } from "./ask.ts";
import { boxText, resetBox, takeStop, typeText } from "./box.ts";

const { problems } = answers;
let stop = () => {};
const serve = (replies: Replies = {}) => { const s = fakeServer(replies); vi.stubGlobal("fetch", s.fetch); return s; };
beforeEach(() => { stop = startViews(); show("home"); });
afterEach(() => { stop(); dropQuestion(); resetBox(); search.clear(); search.setText(""); search.setPrefer(null); me.reset(); closePanel(); hideToast(); setMyPlace("home", ""); localStorage.clear(); rereadSettings(); });

test("a question: everything the server needs, the list, and the trip is remembered", async () => {
  const server = serve();
  me.fix({ lat: 49.87, lon: 8.63, t: 0, speed: null, accuracy: 10 });
  search.setPrefer("fastest"); setSetting("dticket", true); setSetting("moreTime", true);
  const done = ask(" nach Frankfurt ");
  expect([useView.getState().view, useAsking.getState().busy, useSearch.getState().text]).toEqual(["results", true, "nach Frankfurt"]);
  await done;
  expect(server.asked("/api/ask")).toEqual([{ text: "nach Frankfurt", dticket: true, prefer: "fastest", lat: 49.87, lon: 8.63, lang: "de", moreTime: true }]);
  expect([useAsking.getState().busy, useSearch.getState().trips.length]).toEqual([false, 3]);
  expect(storage.get("recent")).toEqual([{ to: { name: "Frankfurt Dom/Römer", place: answers.query.to.place, kind: "station" }, from: { name: "Darmstadt Hauptbahnhof", place: answers.query.from.place, kind: "station" } }]);
});
test("recent: your own position is no start, each trip once, the last four", async () => {
  let n = 0;
  serve({ "/api/ask": () => ({ ...answers.ask, understood: { ...answers.understood, from: { name: "x", kind: "gps", place: "1,1" }, to: { name: `Z${n % 5}`, kind: "station", place: `${n++ % 5},1` } } }) });
  for (let i = 0; i < 6; i++) await ask("nach Z");
  expect(storage.get("recent").map((r) => [r.to.name, r.from])).toEqual([["Z0", null], ["Z4", null], ["Z3", null], ["Z2", null]]);
});

test("a late answer never replaces the newer one", async () => {
  const wait: ((x: AskAnswer) => void)[] = [];
  serve({ "/api/ask": () => new Promise<AskAnswer>((done) => { wait.push(done); }) });
  const first = ask("nach Ulm"), second = ask("nach Mainz");
  await vi.waitFor(() => expect(wait).toHaveLength(2));
  wait[1]!({ ...answers.ask, walk: 2 }); await second;
  wait[0]!({ ...answers.ask, walk: 1 }); await first;
  expect([useSearch.getState().walk, useSearch.getState().text, useAsking.getState().busy]).toEqual([2, "nach Mainz", false]);
});
test("a dropped question changes nothing any more, not even with an error", async () => {
  const wait: ((x: "offline") => void)[] = [];
  serve({ "/api/ask": () => new Promise<"offline">((done) => { wait.push(done); }) });
  const asked = ask("nach Ulm");
  await vi.waitFor(() => expect(wait).toHaveLength(1));
  dropQuestion(); search.setAnswer(answers.ask);
  wait[0]!("offline"); await asked;
  expect([useAsking.getState().problem, useAsking.getState().busy, useSearch.getState().trips.length]).toEqual([null, false, 3]);
});

test("what goes wrong, and the way on", async () => {
  const state = async (reply: Replies["/api/ask"]) => { serve({ "/api/ask": reply }); await ask("nach Ulm"); const { problem, retry, tooMany, why } = useAsking.getState(); return [problem?.error, retry, tooMany, why]; };
  expect(await state("offline")).toEqual(["Keine Internetverbindung. Versuch es gleich noch einmal.", true, false, "offline"]);
  expect(await state("garbage")).toEqual(["Der Server hat nicht richtig geantwortet.", true, false, null]);
  vi.stubGlobal("fetch", async () => new Response("<html>Wi-Fi login</html>"));
  await ask("nach Ulm"); expect(useAsking.getState().retry).toBe(true);
  expect(await state(problems.down)).toEqual([problems.down.body.error, true, false, null]);
  expect(await state(problems.notFound)).toEqual([problems.notFound.body.error, false, false, null]);
  expect(useSearch.getState().understood?.to?.unknown).toBe(true);
  expect(await state(problems.tooMany)).toEqual([problems.tooMany.body.error, false, true, null]);
});
test("own key refused but answered: says so, with a way to change it", async () => {
  serve({ "/api/ask": answers.askKeyRefused });
  await ask("nach Ulm");
  expect(useToast.getState().message?.level).toBe("warn");
  useToast.getState().message?.action?.run();
  expect(usePanel.getState().panel?.is).toBe("key");
});

test("home isn't saved yet: its address is asked for, then the question goes on", async () => {
  const server = serve();
  await ask("nach Hause");
  const panel = usePanel.getState().panel;
  expect([server.calls.length, useView.getState().view, panel?.is === "place" && panel.place]).toEqual([0, "home", "home"]);
  setMyPlace("home", "Weg 1, Ulm");
  panel?.then?.();
  await vi.waitFor(() => expect(server.asked("/api/ask")[0]?.text).toBe("nach Weg 1, Ulm"));
  expect(useSearch.getState().text).toBe("nach Hause");
});

test("the missing start or destination becomes part of the question", async () => {
  const pick = { name: "Mainz Hbf", place: "50,8.2", kind: "station" as const };
  const server = serve({ "/api/ask": problems.needStart }), last = () => server.asked("/api/ask").at(-1);
  await ask("nach Ulm"); await goOnWith({ fromPick: pick });
  expect(last()).toMatchObject({ text: "von Mainz Hbf nach Ulm", fromPick: pick });
  await ask("Ulm morgen"); await goOnWith({ fromText: "Mainz" });
  expect(last()).toMatchObject({ text: "Ulm morgen", fromText: "Mainz" });
  const other = serve({ "/api/ask": problems.needTo });
  await ask("morgen um 8 von Darmstadt?"); await goOnWith({ toPick: pick });
  expect(other.asked("/api/ask").at(-1)).toMatchObject({ text: "morgen um 8 von Darmstadt nach Mainz Hbf", toPick: pick });
  const nothing = serve({ "/api/ask": { status: 400, body: { error: "?", needTo: true, understood: { ...answers.understood, from: null, to: null } } } });
  await ask("hallo"); await goOnWith({ toText: "Ulm" });
  expect(nothing.asked("/api/ask").at(-1)).toMatchObject({ text: "nach Ulm", toText: "Ulm" });
});

test("the same question again keeps its start, another one doesn't", async () => {
  const server = serve(), last = () => server.asked("/api/ask").at(-1), from = { name: "Mainz Hbf", place: "50,8.2", kind: "station" as const };
  await ask("nach Ulm", { picks: { fromPick: from, toPick: { ...from, name: "Ulm" } } });
  typeText("nach Ulm "); askBox();
  await vi.waitFor(() => expect(server.calls).toHaveLength(2));
  expect([last()?.fromPick, last()?.toPick]).toEqual([from, undefined]);
  typeText("nach Köln"); askBox();
  await vi.waitFor(() => expect(server.calls).toHaveLength(3));
  expect(last()?.fromPick).toBeUndefined();
});
test("a tapped station goes along, a big one without coordinates only by its name", async () => {
  const server = serve();
  typeText("nach lui"); takeStop({ name: "Luisenplatz", lat: 49.8, lon: 8.6, rail: false });
  askBox(); await vi.waitFor(() => expect(server.asked("/api/ask")).toHaveLength(1));
  expect(server.asked("/api/ask")[0]).toMatchObject({ text: "nach Luisenplatz", toPick: { name: "Luisenplatz", place: "49.8,8.6", kind: "station" } });
  typeText("nach dar"); takeStop({ name: "Darmstadt Hauptbahnhof", rail: true });
  expect(boxText()).toBe("nach Darmstadt Hbf ");
  askBox(); await vi.waitFor(() => expect(server.asked("/api/ask")).toHaveLength(2));
  expect(server.asked("/api/ask")[1]?.toPick).toBeUndefined();
});
test("try again repeats the question on screen, whatever is in the box", async () => {
  const server = serve({ "/api/ask": (_, nth) => (nth === 1 ? "offline" : answers.ask) });
  await ask("nach Ulm"); typeText("etwas anderes");
  await repeat();
  expect([server.asked("/api/ask")[1]?.text, boxText(), useSearch.getState().trips.length]).toEqual(["nach Ulm", "nach Ulm", 3]);
});
