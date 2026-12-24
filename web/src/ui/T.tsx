// Texts in components. Everything drawn with these is drawn again when the language changes.

import { useSyncExternalStore, type ReactNode } from "react";
import type { Lang } from "../../../shared/contracts.ts";
import { getLang, onLangChange, t, type TextKey, type Vars } from "../core/i18n/index.ts";

export const useLang = (): Lang => useSyncExternalStore(onLangChange, getLang);
/** const t = useT(); … t("close"). Also needed by a component that only shows texts from core/ (countdown, changesText …). */
export const useT = (): typeof t => { useLang(); return t; };

/** A text with <b> or <strong> in it. Values are put in as plain text: a station called "<b>" stays harmless. */
export function T({ k, v = {} }: { k: TextKey; v?: Vars }) {
  const t = useT(), marks = Object.fromEntries(Object.keys(v).map((name) => [name, `\u0001${name}\u0001`]));
  // the text is chosen with the real values (plurals), then cut at its tags, and only then the values go in
  const chosen = t(k, { ...marks, ...(typeof v.n === "number" ? { n: v.n } : {}) });
  const fill = (part: string) => part.replace(/\u0001(\w+)\u0001/g, (_, name: string) => String(v[name] ?? `{${name}}`));
  const out: ReactNode[] = [];
  for (const [i, m] of [...chosen.matchAll(/<(b|strong)>(.*?)<\/\1>|[^<]+|</g)].entries()) {
    out.push(m[1] === "strong" ? <strong key={i}>{fill(m[2]!)}</strong> : m[1] ? <b key={i}>{fill(m[2]!)}</b> : fill(m[0]));
  }
  return <>{out}</>;
}
