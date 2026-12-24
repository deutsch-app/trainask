// Which station is shown, and its times: asks the server, keeps the picture up to date, remembers your choice.
// It runs while a station is on screen. Drawing is StationBoard.tsx, working out the picture is picture.ts.

import type { AtStop, Pos, StationAnswer, StationAsk, StationKind } from "../../../../shared/contracts.ts";
import { api, ApiError, errorText } from "../../app/api.ts";
import { useMe } from "../../app/stores/me.ts";
import { useSearch } from "../../app/stores/search.ts";
import { useView } from "../../app/stores/view.ts";
import { onTick } from "../../app/ticker.ts";
import { now } from "../../core/clock.ts";
import { metersBetween, posOf } from "../../core/geo.ts";
import { storage } from "../../core/storage.ts";
import { isPhone } from "../../ui/useMedia.ts";
import { covered } from "../vehicle/index.ts";
import { firstOf, guestOf } from "./guest.ts";
import { paint, stillLeaving, type Pointed } from "./picture.ts";
import { remember, storedName } from "./recent.ts";
import { useStation, type StationState } from "./store.ts";

const { getState: get, setState: set } = useStation;
/** Frankfurt (Main) Hbf, until you choose or we know where you are */
const FIRST: AtStop = { stopId: "de-DELFI_de:06412:10" };
const EVERY = 30_000, MOVED = 500, MOVED_EVERY = 60_000;

/** fresh: another station | kind: the same one, trains or buses | again: newer times | moved: you are somewhere else, maybe at another station */
type Why = "fresh" | "kind" | "again" | "moved";
type Source = "shown" | "guest" | "chosen" | "name" | "near" | "last" | "first";
type Own = Pick<StationState, "data" | "leaving" | "kind" | "name"> & { loadedAt: number };

let chosen = storage.get("station");                       // what you picked
let loadedAt = 0, request: AbortController | null = null, picking = false;
let reason: "fresh" | "kind" = "fresh", owed = false;       // why the picture is fading; a load that had to wait for your choice
let near: Pos | null = null, nearTry = { at: 0 };          // where the station around you was last found, and when we last asked
let own: Own | null = null;                                // your station while a guest is shown: coming home needs no request
let fixed: AtStop | null = null;                           // StationBoard({ at })

// ---- the picture ----
function repaint(): void {
  const s = get();
  if (!s.data) { if (s.picture) set({ picture: null }); return; }
  const picture = paint(s.data, s.leaving, now(), { showAll: s.showAll, wished: s.guest && s.wished, yours: s.guest ? firstOf(useSearch.getState().trips) : [] }, s.picture);
  if (picture !== s.picture) set({ picture });
}
const clear = () => { set((s) => ({ data: null, leaving: [], picture: null, showAll: false, round: s.round + 1 })); };

// ---- loading ----
/** Only the newest request counts; the one before is given up. */
function begin(): AbortSignal {
  request?.abort();
  request = new AbortController();
  loadedAt = Date.now();
  return request.signal;
}
const end = (signal: AbortSignal) => { if (request?.signal === signal) request = null; };

function where(why: Why, name: string | null): [StationAsk, Source] {
  const { data, guest } = get(), pos = useMe.getState().pos, last = storage.get("stationLast");
  if (data?.id && why === "again") return [{ stopId: data.id }, "shown"];
  if (guest?.ask) return [guest.ask, "guest"];
  if (name) return [{ name }, "name"];
  if (chosen) return [chosen, "chosen"];
  if (pos) return [{ lat: pos.lat, lon: pos.lon }, "near"];
  return last ? [last, "last"] : [FIRST, "first"];
}

/** name: the station you picked has a new id, look for it by its name. */
async function load(why: Why, name: string | null = null): Promise<void> {
  if (picking) { owed ||= why === "fresh" || why === "kind"; return; } // a station you just chose is on its way
  if (why === "fresh" || why === "kind") reason = why;
  else if (get().loading) why = reason;                    // it takes the place of a load for another station or kind: then it is that load
  const [ask, source] = where(why, name), signal = begin(), { kind } = get(), pos = source === "near" ? posOf(useMe.getState().pos!) : null, mine = { at: Date.now() };
  const givenUp = () => { if (pos && nearTry === mine) nearTry = { at: 0 }; };
  owed = false;
  if (pos) nearTry = mine;
  if (why === "fresh" || why === "kind") set({ loading: true });
  try {
    const answer = await api.station({ ...ask, kind }, signal);
    if (signal.aborted) return givenUp();
    end(signal);
    if (pos) near = pos;
    if (source === "name") choose(answer);
    take(answer, why === "again" || (why === "moved" && answer.id === get().data?.id) ? "again" : "fresh");
  } catch (e) {
    if (signal.aborted) return givenUp();
    end(signal);
    const gone = e instanceof ApiError && e.status === 400;
    if (pos && gone) near = pos;
    if (gone && source === "chosen") { const known = storedName(chosen!.stopId); if (!known) unchoose(); return load(why, known); }
    if (gone && source === "name") { unchoose(); return load(why); }
    if (gone && source === "last") { storage.set("stationLast", null); return load(why); }
    if (gone && why === "moved" && get().data) return;     // no station around here: the one on screen stays
    if (why === "fresh" || why === "kind") { clear(); if (why === "fresh") set({ name: "" }); } // never the old trains under a new choice
    set({ loading: false, failure: { offline: (e instanceof ApiError && e.offline) || navigator.onLine === false, text: errorText(e) } });
  }
}
function take(answer: StationAnswer, why: "fresh" | "again"): void {
  if (why === "fresh") clear();
  const { data, leaving, kind, guest } = get();
  set({ data: answer, leaving: data ? stillLeaving([...leaving, ...data.trains], answer.trains, now()) : [], name: answer.stop, loading: false, failure: null });
  loadedAt = Date.now();
  if (guest?.mine) own = snapshot();
  if (answer.id && answer.trains.length && kind === "rail" && !guest) storage.set("stationLast", { stopId: answer.id });
  repaint();
}
const retry = () => load(get().data ? "again" : get().name ? "kind" : "fresh");
function tick(): void {
  if (!covered(null)) repaint();                           // under a dialog the station stands still
  if (!request) moved();
  if (!request && Date.now() - loadedAt >= EVERY) void retry();
}

// ---- your choice ----
function choose(answer: StationAnswer): void {
  chosen = { stopId: answer.id };
  storage.set("station", chosen);
  remember(answer);
}
function unchoose(): void { chosen = null; storage.set("station", null); }
export function setKind(kind: StationKind): void {
  if (kind === get().kind) return;
  set({ kind });
  if (!get().guest) storage.set("stationKind", kind);
  void load("kind");
}
/** Shows this station and keeps it. Throws an ApiError for the dialog; false: you closed it meanwhile. */
export async function pick(ask: StationAsk, kind: StationKind): Promise<boolean> {
  const signal = begin();
  picking = true;
  let done = false;
  try {
    const answer = await api.station({ ...ask, kind }, signal);
    if (signal.aborted) return false;
    if (kind !== get().kind) { set({ kind }); storage.set("stationKind", kind); }
    choose(answer);
    keepHere({ stopId: answer.id });
    take(answer, "fresh");
    owed = false;
    return done = true;
  } catch (e) {
    if (signal.aborted) return false;
    throw e;
  } finally { if (!signal.aborted) { end(signal); picking = false; if (!done) makeUp(); } }
}
export function cancelPick(): void {
  if (!picking) return;
  request?.abort();
  request = null;
  picking = false;
  makeUp();
}
/** The load this choice had replaced. */
const makeUp = () => { if (!get().data || get().loading || owed) void load("fresh"); };
const snapshot = (): Own => { const { data, leaving, kind, name } = get(); return { data, leaving, kind, name, loadedAt }; };
/** Your own choice while a guest is shown: it also stays when you go back home. */
function keepHere(ask: AtStop | null): void {
  const { guest } = get();
  if (!guest) return;
  set({ guest: { ...guest, ask, mine: true } });
  own = { ...snapshot(), data: null };                     // take() fills it in
}
export function pickNear(): void { picking = false; unchoose(); keepHere(null); void load("fresh"); }
export function toggleAll(): void { set((s) => ({ showAll: !s.showAll })); repaint(); }

// ---- the station of your search (computers), and where you are ----
function visit(): void {
  const { guest, data, kind } = get(), { view } = useView.getState();
  const start = !fixed && view === "results" && !isPhone() ? guestOf(useSearch.getState().trips) : null;
  const want = fixed ? { from: JSON.stringify(fixed), ask: fixed, kind } : start && { from: start.stopId, ask: { stopId: start.stopId }, kind: start.kind };
  if (want) {
    if (guest?.from === want.from) return;
    if (!guest) own = snapshot();
    set({ guest: { from: want.from, ask: want.ask }, kind: want.kind });
    void load("fresh");
  } else if (guest && view === "home") {
    const was = own;
    own = null;
    set({ guest: null, wished: null });
    if (!was || (was.data && was.data === data)) return repaint(); // you chose it yourself meanwhile: it stays
    set({ kind: was.kind });
    if (!was.data) return void load("fresh");
    if (was.data.kind !== was.kind) { clear(); set({ name: was.name }); return void load("kind"); } // you had just switched to the other kind
    request?.abort();
    request = null;
    clear();
    set({ data: was.data, leaving: was.leaving, name: was.name, loading: false, failure: null });
    loadedAt = was.loadedAt;
    tick();
  }
}
/** The first position, or you moved to another station. In a train not at every village. */
function moved(): void {
  const { pos } = useMe.getState();
  if (!pos || chosen || picking || document.hidden || get().guest || Date.now() - nearTry.at < MOVED_EVERY) return;
  if (!near || metersBetween(near, posOf(pos)) > MOVED) void load(get().data ? "moved" : "fresh");
}

const isPointed = (x: unknown): x is Pointed => typeof x === "object" && x !== null && "tripId" in x && "line" in x && "dep" in x;
/** While a station is on screen. Returns a function that stops it. */
export function runStation(at: AtStop | null = null): () => void {
  fixed = at;
  const pointed = (e: Event) => { const what = e instanceof CustomEvent ? e.detail as unknown : null; set({ wished: isPointed(what) ? what : null }); repaint(); };
  const online = () => { if (get().failure && !document.hidden) void retry(); };
  document.addEventListener("result-focus", pointed);
  addEventListener("online", online);
  addEventListener("resize", repaint);
  const stops = [useMe.subscribe((s, was) => { if (s.pos !== was.pos) moved(); }), useView.subscribe(visit), useSearch.subscribe((s, was) => { if (s.trips !== was.trips) { visit(); repaint(); } }), onTick(tick)];
  visit();
  if (!get().data && !request) void load("fresh");
  else { moved(); tick(); }
  return () => {
    stops.forEach((stop) => stop());
    document.removeEventListener("result-focus", pointed);
    removeEventListener("online", online);
    removeEventListener("resize", repaint);
  };
}
/** For tests: as after loading the page. */
export function restartStation(): void {
  request?.abort();
  request = null; picking = owed = false; near = null; nearTry = { at: 0 }; loadedAt = 0; own = fixed = null;
  chosen = storage.get("station");
  set({ ...useStation.getInitialState(), kind: storage.get("stationKind") }, true);
}
