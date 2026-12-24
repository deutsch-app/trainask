// Every text the page shows, in German (default) and English.
//   t("inMin", { n: 3 })   the text in the current language; in components use useT() or <T> (ui/T.tsx) instead
// Placeholders without a value stay visible as "{n}", so they are noticed.

import type { Lang } from "../../../../shared/contracts.ts";
import { storage } from "../storage.ts";
import type { Text, Vars } from "./text.ts";
import * as page from "./texts/page.ts";
import * as home from "./texts/home.ts";
import * as trip from "./texts/trip.ts";
import * as board from "./texts/board.ts";
import * as ride from "./texts/ride.ts";
import * as words from "./texts/words.ts";

const DE = { ...page.de, ...home.de, ...trip.de, ...board.de, ...ride.de, ...words.de };
export type TextKey = keyof typeof DE;
const EN: Record<TextKey, Text> = { ...page.en, ...home.en, ...trip.en, ...board.en, ...ride.en, ...words.en };
export const TEXTS: Record<Lang, Record<TextKey, Text>> = { de: DE, en: EN };
export type { Vars };

export const LANGS: readonly Lang[] = ["de", "en"];
let current: Lang = storage.get("lang"); // German first; the browser's language is not used
const listeners = new Set<() => void>();

export const getLang = (): Lang => current;
/** Locale for dates: "de-DE" or "en-GB". */
export const locale = (): string => (current === "de" ? "de-DE" : "en-GB");

/** Is there a text for this key? For keys put together from data. */
export const hasText = (key: string): key is TextKey => Object.hasOwn(DE, key);

/** Text for `key` in the current language. */
export function t(key: TextKey, vars: Vars = {}): string {
  const value = TEXTS[current][key];
  const text = typeof value === "function" ? value(vars) : value;
  return text.replace(/\{(\w+)\}/g, (all, name: string) => String(vars[name] ?? all));
}

/** Run `fn` whenever the language changes. Returns a function that stops it. */
export function onLangChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function setLang(lang: Lang): void {
  if (!LANGS.includes(lang) || lang === current) return;
  current = lang;
  storage.set("lang", lang);
  listeners.forEach((fn) => fn());
}
