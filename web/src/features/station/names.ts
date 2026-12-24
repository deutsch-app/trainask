// Where a train goes, in as few words as the lane has room for. Pure.

import type { StationKind, StationTrain } from "../../../../shared/contracts.ts";
import { short, towards } from "../../core/format.ts";

/** "Bad Homburg v.d.H. Bahnhof" -> "Bad Homburg" */
const townOf = (stop: string) => stop.match(/^((Bad|Groß|Klein|Neu|Alt|Sankt|St\.) )?[^ ,]+( \([^)]+\))?/)?.[0];

/** Trains: without "Bahnhof" at the end. Buses and trams: in the station's own town the town is left out, "Darmstadt Maulbeerallee" -> "Maulbeerallee". */
export function placeName(name: string, kind: StationKind, stop: string): string {
  if (kind === "rail") return name.replace(/,? Bahnhof$/, "");
  const town = townOf(stop);
  return town && name.startsWith(`${town} `) && !name.startsWith(`${town} (`) ? name.slice(town.length + 1) : name;
}
/** from: this train ends here, so the place is where it comes from. */
export function whereTo(x: StationTrain, kind: StationKind, stop: string): { name: string; from: boolean } {
  const from = x.ends && !!x.from;
  return { name: placeName(short(from ? x.from : towards(x)), kind, stop), from };
}
