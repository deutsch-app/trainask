// Where a bus, tram or train is right now: popup with strip and small map (/api/vehicle, shared/vehpos.ts).
// And the rails trains move on, shared by the station, the live board and the popup.
export { VehicleDialog } from "./VehicleDialog.tsx";
export { closeVehicle, openVehicle, type VehicleOf } from "./open.ts";
export { Rail, StopStrip } from "./rails/Rail.tsx";
export { along, phase, railSpan, times, type Phase, type RailRide, type RailTimes } from "./rails/times.ts";
export { covered } from "./rails/loop.ts";
export type { StripStop } from "./rails/strip.ts";
