import { create } from "zustand";
import type { AskChoose, Picks, Problem } from "../../../../shared/contracts.ts";

/** What the results screen shows instead of a list. */
export interface Asking {
  busy: boolean;
  /** the answer was no: a text, and maybe a question back (needStart, needTo, justWalk, noAI, keyRefused, understood) */
  problem: Problem | null;
  /** no connection or it took too long: "try again" helps */
  retry: boolean;
  /** the question names several trips */
  choose: AskChoose | null;
}
export const useAsking = create<Asking>()(() => ({ busy: false, problem: null, retry: false, choose: null }));

/** picks: places tapped or typed for a missing one. replace: no extra step for the back button (asking again from the results). */
export interface AskOptions { picks?: Picks; replace?: boolean }
/** Ask, show the results screen, fill app/stores/search.ts, remember the destination ("recent"). A newer question drops the older one. */
export async function ask(_text: string, _options: AskOptions = {}): Promise<void> { /* search department */ }
