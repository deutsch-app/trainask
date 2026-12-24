// What is in the question box: the text, the stations tapped for it, the places that light up, and the row under it.
// It stays when the first screen is left, and other parts (recent trips, voice, asking) put their text in here.

import { create } from "zustand";
import type { SpotsAnswer, StopHint } from "../../../../shared/contracts.ts";
import { api } from "../../app/api.ts";
import { useMe } from "../../app/stores/me.ts";
import { useSearch } from "../../app/stores/search.ts";
import { short } from "../../core/format.ts";
import { t } from "../../core/i18n/index.ts";
import { putStop, type Tapped } from "./phrase.ts";

/** read: "Did you mean NAME?"  go: the destination is there, search now or type on */
export type Row = { is: "read"; name: string } | { is: "go" };
export interface Box {
  /** null: the box was not on screen yet. Then it starts with the question a reload brought back. */
  text: string | null;
  tapped: Tapped;
  /** the server's last answer, and the text it was for */
  spots: (SpotsAnswer & { text: string }) | null;
  row: Row | null;
  /** put the cursor behind the text when the box appears */
  edit: boolean;
}
const EMPTY: Box = { text: null, tapped: {}, spots: null, row: null, edit: false };
export const useBox = create<Box>()(() => EMPTY);
const { setState: set, getState: get } = useBox;
export const resetBox = (): void => { clearTimeout(timer); set(EMPTY, true); };

export const boxText = (s: Box = get()): string => s.text ?? useSearch.getState().text;

// ---- the places light up, misspelled ones too ----
const WAIT = 300;
let timer: ReturnType<typeof setTimeout> | undefined, typing = true; // typing: "Did you mean …" is still of use, nothing was asked yet

/** What still stands at the same place keeps its light while you type on. */
export function lightsIn(text: string, spots: Box["spots"]): [number, number][] {
  return spots ? spots.marks.filter(([a, b]) => a < b && text.slice(0, b) === spots.text.slice(0, b) && !/^[\p{L}\d]/u.test(text.slice(b))) : [];
}
/** The text cut into pieces, lit or not. */
export function piecesOf(text: string, lights: [number, number][]): { text: string; lit: boolean }[] {
  const out: { text: string; lit: boolean }[] = [];
  let at = 0;
  for (const [a, b] of lights) { out.push({ text: text.slice(at, a), lit: false }, { text: text.slice(a, b), lit: true }); at = b; }
  return [...out, { text: text.slice(at), lit: false }].filter((x) => x.text);
}
/** Ask which words are places, a moment after the last letter. */
function findPlaces(): void {
  clearTimeout(timer);
  const text = boxText(), { spots } = get();
  if (spots?.text === text) { // a letter deleted and typed again: known already
    if (spots.read) set({ row: { is: "read", name: spots.read } });
    return;
  }
  if (text.trim().length < 3 || text.length > 200) return;
  typing = true;
  timer = setTimeout(async () => {
    const { pos } = useMe.getState(), found = await api.spots({ text, ...pos });
    if (!found || boxText().trimEnd() !== text.trimEnd()) return;
    set({ spots: { ...found, text }, ...(found.read && typing ? { row: { is: "read", name: found.read } } : {}) });
  }, WAIT);
}

// ---- changes ----
/** You typed. */
export function typeText(text: string): void {
  set({ text, row: null });
  findPlaces();
}
/** Put there by something else: an example, a recent trip, your voice. */
export function putText(text: string): void {
  if (text.trimEnd() !== boxText().trimEnd()) clearTimeout(timer); // the same question: its places may still light up
  if (text !== get().text) set({ text, row: null });
}
export function clearBox(): void {
  clearTimeout(timer);
  set({ text: "", tapped: {}, row: null });
}
/** The question is asked: no more row under it. */
export const hideRow = (): void => { typing = false; set({ row: null }); };
/** The box is on screen: from now on it has a text of its own. */
export const startBox = (): void => { if (get().text === null) set({ text: boxText() }); };

/** The question goes on: a space after the name, for "tomorrow at 8". */
function typeOn(text: string, ready: boolean): void {
  set({ text: `${text.trimEnd()} `, spots: null, row: null });
  findPlaces();
  if (ready) set({ row: { is: "go" } });
}
/** A station was tapped: its name goes where you were typing. Doesn't search: there may be a time to add. */
export function takeStop(stop: StopHint): void {
  const name = short(stop.name), done = putStop(boxText(), name);
  if (!done) return;
  const place = stop.lat == null || stop.lon == null ? null : { name, place: `${stop.lat},${stop.lon}`, kind: "station" as const }; // the built-in big stations are found by their name
  set({ tapped: { ...get().tapped, [`${done.role}Pick`]: place } });
  typeOn(done.text, done.ready);
}
/** "Did you mean NAME?" Yes. */
export const takeRead = (name: string): void => typeOn(t("q.to", { to: name }), true);
