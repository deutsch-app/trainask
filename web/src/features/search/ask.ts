// Asking: from the question to the list of connections, or to what is missing. The results screen draws what is in here.

import { create } from "zustand";
import type { AskAnswer, AskChoose, Picks, Place, Problem, Understood } from "../../../../shared/contracts.ts";
import { api, ApiError, type Reply } from "../../app/api.ts";
import { useMe } from "../../app/stores/me.ts";
import { saveResults, search, useSearch } from "../../app/stores/search.ts";
import { useSettings } from "../../app/stores/settings.ts";
import { goBack, show } from "../../app/stores/view.ts";
import { getLang, t } from "../../core/i18n/index.ts";
import { storage, type Recent } from "../../core/storage.ts";
import { useMyPlaces } from "../../ui/myPlaces.ts";
import { openKey, openPlace } from "../../ui/panels.ts";
import { hideToast, toast } from "../../ui/toast.ts";
import { boxText, hideRow, putText, useBox } from "./box.ts";
import { validPicks } from "./phrase.ts";
import { withPlaces } from "./places.ts";

/** What the results screen shows instead of a list. */
export interface Asking {
  /** which question this is about: counts up */
  nr: number;
  busy: boolean;
  /** the answer was no: a text, and maybe a question back (needStart, needTo, justWalk, noAI, keyRefused, understood) */
  problem: Problem | null;
  /** it never got an answer: these texts are ours and follow the language */
  why: "offline" | "slow" | null;
  /** no connection, it took too long or the server has trouble: "try again" helps. Otherwise the question has to change */
  retry: boolean;
  /** too many questions: neither helps right now */
  tooMany: boolean;
  /** the question names several trips */
  choose: AskChoose | null;
}
const IDLE: Omit<Asking, "nr"> = { busy: false, problem: null, why: null, retry: false, tooMany: false, choose: null };
export const useAsking = create<Asking>()(() => ({ ...IDLE, nr: 0 }));
const { setState: set, getState: get } = useAsking;
let running: AbortController | null = null;

/** picks: places tapped or typed for a missing one. replace: no extra step for the back button (asking again from the results). */
export interface AskOptions { picks?: Picks; replace?: boolean }

/** Ask, show the results screen, fill app/stores/search.ts, remember the destination ("recent"). A newer question drops the older one. */
export async function ask(question: string, options: AskOptions = {}): Promise<void> {
  const typed = question.trim(), { picks = {}, replace = false } = options;
  if (!typed) return;
  putText(typed);
  const { text, missing } = withPlaces(typed, useMyPlaces.getState().places); // "take me home" -> your address
  if (missing) return openPlace(missing, () => void ask(question, options));
  const nr = dropQuestion(), mine = running = new AbortController();
  search.clear();
  search.setText(typed);
  search.setPicks(picks);
  saveResults(); // a reload from here on brings back this question, not the results before
  set({ busy: true });
  show("results", { replace });
  const { pos } = useMe.getState(), { dticket } = useSettings.getState(), { prefer } = useSearch.getState();
  try {
    const reply = await api.ask({ text, dticket, prefer, ...picks, ...pos }, mine.signal);
    if (get().nr === nr) take(reply);
  } catch (e) {
    if (get().nr !== nr) return;
    const known = e instanceof ApiError;
    set({ ...IDLE, problem: { error: known ? e.message : t("err.generic") }, why: known && e.why !== "server" ? e.why : null, retry: true });
  }
}

function take({ ok, status, data }: Reply<AskAnswer>): void {
  if (!ok) {
    if (data.noAI || data.keyRefused) hideToast(); // "key saved" would contradict it
    search.setUnderstood(data.understood ?? null);
    return set({ ...IDLE, problem: data.error ? data : { ...data, error: t("err.generic") }, retry: status < 400 || status >= 500, /* 200 with nonsense: the login page of a Wi-Fi */ tooMany: status === 429 });
  }
  if ("choose" in data) return set({ ...IDLE, choose: data });
  if (data.keyRefused) toast(t("ai.refusedOk"), "warn", { label: t("key.change"), run: () => openKey() }); // answered without it
  search.setAnswer(data);
  remember(data.understood);
  set(IDLE);
}

/** A question that is still running no longer counts, and nothing is left of the one before. Call it before showing a list from somewhere else. */
export function dropQuestion(): number {
  running?.abort();
  running = null;
  const nr = get().nr + 1;
  set({ ...IDLE, nr });
  return nr;
}

/** Remember where you went: the last 4 trips, each start and destination once. */
function remember({ from, to }: Understood): void {
  if (!to?.place) return;
  const plain = (p: Understood["to"]): Place | null => (p?.place ? { name: p.name, place: p.place, kind: p.kind } : null);
  const item: Recent = { to: plain(to)!, from: from?.kind === "gps" ? null : plain(from) }, key = (r: Recent) => `${r.from?.place}|${r.to.place}`;
  storage.set("recent", [item, ...storage.get("recent").filter((r) => key(r) !== key(item))].slice(0, 4));
}

// ---- the ways to ask ----
/** The search button, or an example. The same question again keeps its start, unless a station was tapped for it. */
export function askBox(text = boxText().trim()): void {
  const { text: before, picks } = useSearch.getState();
  hideRow();
  const start: Picks = text !== before ? {} : picks.fromPick ? { fromPick: picks.fromPick } : picks.fromText ? { fromText: picks.fromText } : {};
  void ask(text, { picks: { ...start, ...validPicks(useBox.getState().tapped, text) } });
}
/** The question on screen once more, whatever is in the box by now. */
export const repeat = (picks: Picks = useSearch.getState().picks): Promise<void> => ask(useSearch.getState().text, { picks, replace: true });

/** The question goes on with what was missing. The place becomes part of the question, so changing it later doesn't ask for it again. */
export function goOnWith(more: Picks): Promise<void> {
  const { text, picks, understood: u, prefer } = useSearch.getState(), end = more.toPick?.name || more.toText;
  if (end) { // after what was understood (a start, a time); if that is nothing, it is the whole question
    const { toPick: _, toText: __, ...rest } = picks;
    const said = u && (u.time || (u.from && u.from.kind !== "gps") || (u.dticket && !useSettings.getState().dticket) || (u.prefer && !prefer));
    return ask(`${said ? `${text.replace(/[\s,;.?!]+$/, "")} ` : ""}${getLang() === "de" ? "nach" : "to"} ${end}`, { picks: { ...rest, ...more }, replace: true });
  }
  const { fromPick: _, fromText: __, ...rest } = picks, start = more.fromPick?.name || more.fromText;
  const whole = start && /^(nach|zu[mr]?|to)\s/i.test(text) ? `${/^to\s/i.test(text) ? "from" : "von"} ${start} ${text}` : text;
  return ask(whole, { picks: { ...rest, ...more }, replace: true });
}

/** Change the question: one step back, to the box with it, the cursor behind the last letter. */
export function editQuestion(): void {
  useBox.setState({ text: useSearch.getState().text || boxText(), row: null, edit: true });
  goBack();
}
