// The engine of a running trip: plain TypeScript, starts once, writes app/stores/ride.ts and useRideInfo. Draws nothing.
export { alarm, rideEngine, useRideInfo, type Alarm, type RideCommand, type RideEngine, type RideInfo } from "./engine.ts";
export type * from "./view.ts";
