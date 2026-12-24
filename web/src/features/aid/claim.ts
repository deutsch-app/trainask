// "Money back?" after arriving an hour late or more: the data for the form. Whether it is worth a thought says the engine.
// Careful on purpose: the arrival is worked out by the app, and the railway company decides. Nothing is stored or sent.

import type { Iso, RideMode } from "../../../../shared/contracts.ts";
import { locale, t } from "../../core/i18n/index.ts";
import { short } from "../../core/format.ts";
import { hm, TZ } from "../../core/time.ts";
import { kindOf } from "../../core/transport.ts";
import type { Promised } from "../../core/where.ts";

/** The official site of the railways, checked 24 Dec 2026. */
export const FORM = "https://fahrgastrechte.info/";
const isRail = (ride: { mode: RideMode }) => ["train", "S-Bahn"].includes(kindOf(ride.mode));

/** The data for the form: [[label, value], …] */
export function claimData({ rides, planned, to }: Promised, end: Iso): [label: string, value: string][] {
  const first = rides[0]!;
  return [
    [t("mb.date"), new Date(first.dep).toLocaleDateString(locale(), { day: "numeric", month: "long", year: "numeric", timeZone: TZ })],
    [t("mb.way"), `${short(first.from)} → ${short(to || rides.at(-1)!.to)}`],
    [t("mb.plan"), hm(planned)],
    [t("mb.real"), hm(end)],
    [t("mb.trains"), rides.filter(isRail).map((r) => `${r.line}: ${short(r.from)} ${hm(r.dep)} → ${short(r.to)} ${hm(r.arr)}`).join("\n")],
  ];
}
/** The same as text to paste. */
export const claimText = (data: [string, string][]): string => data.map(([k, v]) => `${k}: ${v.includes("\n") ? `\n${v}` : v}`).join("\n");
