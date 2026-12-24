import { Placeholder } from "../Placeholder.tsx";
import { useVehicle } from "./open.ts";

/** Once in the app shell: shows itself when openVehicle() was called. */
export const VehicleDialog = () => (useVehicle((s) => s.ride) ? <Placeholder name="vehicle" /> : null);
