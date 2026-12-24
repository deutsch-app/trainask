// A text whose {placeholders} are filled with elements: a line sign in the middle of a sentence. Only texts to fill in: use <T>.
//   <Fill k="hc.ride" v={{ line: <LineBadge …/>, way: "Mainz" }} />

import { Fragment, type ReactNode } from "react";
import type { TextKey } from "../core/i18n/index.ts";
import { useT } from "./T.tsx";

export function Fill({ k, v }: { k: TextKey; v: Record<string, ReactNode> }) {
  const t = useT(), marks = Object.fromEntries(Object.keys(v).map((name) => [name, `\u0001${name}\u0001`]));
  const fill = (part: string) => part.split("\u0001").map((x, i) => <Fragment key={i}>{i % 2 ? v[x] : x}</Fragment>); // every second piece is a name
  const chosen = t(k, { ...marks, ...(typeof v.n === "number" ? { n: v.n } : {}) });
  return <>{[...chosen.matchAll(/<(b|strong)>(.*?)<\/\1>|[^<]+|</g)].map((m, i) => (m[1] === "strong" ? <strong key={i}>{fill(m[2]!)}</strong> : m[1] ? <b key={i}>{fill(m[2]!)}</b> : <Fragment key={i}>{fill(m[0])}</Fragment>))}</>;
}
