import type { AtStop, StationKind, Trip } from "../../../../shared/contracts.ts";
import { isRide, isRoad } from "../../core/transport.ts";
import type { Pointed } from "./picture.ts";

export interface Guest {
  /** what it was opened for: the same again changes nothing */
  from: string;
  /** null: "near me" was tapped */
  ask: AtStop | null;
  /** you chose this one yourself: it stays when you go back home */
  mine?: boolean;
}
const firstRides = (trips: Trip[]) => trips.map((x) => x.legs.find(isRide)).filter((l) => !!l);
export const firstOf = (trips: Trip[]): Pointed[] => firstRides(trips).map(({ tripId, line, dep }) => ({ tripId, line, dep }));

/** The station where these trips start; one with a train is preferred to a bus or tram stop. */
export function guestOf(trips: Trip[]): { stopId: string; kind: StationKind } | null {
  const rides = firstRides(trips).filter((l) => l.fromStopId), first = rides.find((l) => !isRoad(l)) ?? rides[0];
  return first ? { stopId: first.fromStopId, kind: isRoad(first) || first.mode === "SUBWAY" ? "road" : "rail" } : null;
}
