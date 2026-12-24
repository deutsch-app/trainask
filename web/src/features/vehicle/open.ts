import { create } from "zustand";
import type { Named } from "../../../../shared/contracts.ts";

/** What the popup needs to know: a leg, a departure or a train of the station all fit. */
export type VehicleOf = Pick<Named, "tripId" | "line" | "mode" | "headsign">;
export const useVehicle = create<{ ride: VehicleOf | null }>()(() => ({ ride: null }));

/** "Where is it now?" */
export const openVehicle = (ride: VehicleOf): void => useVehicle.setState({ ride });
export const closeVehicle = (): void => useVehicle.setState({ ride: null });
