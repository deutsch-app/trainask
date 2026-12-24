import { create } from "zustand";
import type { Named } from "../../../../shared/contracts.ts";
import { short, towards } from "../../core/format.ts";

/** What the popup needs to know: a leg, a departure or a train of the station all fit. */
export interface VehicleOf extends Pick<Named, "tripId" | "line" | "mode" | "headsign"> {
  /** your stops: marked yellow */
  from?: string; to?: string;
  /** last stop, if the headsign only says "Hauptbahnhof" */
  last?: string;
}
export const useVehicle = create<{ ride: VehicleOf | null }>()(() => ({ ride: null }));

/** "Where is it now?" */
export const openVehicle = (ride: VehicleOf): void => useVehicle.setState({ ride });
export const closeVehicle = (): void => useVehicle.setState({ ride: null });

/** "RE60 → Frankfurt (Main) Hbf", or only the line if nothing better is known. */
export function headingOf(ride: Pick<VehicleOf, "line" | "headsign" | "last" | "to">): string {
  const way = short(towards(ride));
  return way === ride.line ? way : `${ride.line} → ${way}`;
}
