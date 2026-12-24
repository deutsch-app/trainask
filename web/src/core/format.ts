// Names and counts in words.

import { t } from "./i18n/index.ts";

/** "direkt" / "1 Umstieg" / "2 Umstiege" (or English). */
export const changesText = (n: number): string => (n === 0 ? t("direct") : t("changes", { n }));

/** Names as station signs write them: "Frankfurt (Main) Hauptbahnhof" -> "Frankfurt (Main) Hbf". */
export const short = (name: string | null | undefined): string => String(name || "").replace(/,? ?Hauptbahnhof/g, " Hbf").trim();

/** Only "Hauptbahnhof", without the town? */
export const bare = (name: string | null | undefined): boolean => !String(name || "").trim() || /^(Hauptbahnhof|Hbf\.?|Bahnhof)$/i.test(String(name).trim());

/** Where a train goes, for display. Some data only says "Hauptbahnhof", without the city: then its last stop, your own stop or the line name. */
export const towards = (ride: { headsign?: string; last?: string; to?: string; line?: string }): string =>
  [ride.headsign, ride.last, ride.to].find((name) => !bare(name)) || ride.line || "";

/** First letter large. */
export const capital = (text: string): string => (text ? text[0]!.toUpperCase() + text.slice(1) : "");
