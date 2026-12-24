// The live trip without its screen. "Start trip" and every answer go to rideEngine; what to draw comes from useRideInfo.
export { alarm, type Alarm } from "./alarm.ts";
export { rideEngine, type RideCommand, type RideEngine } from "./engine.ts";
export { useRideInfo, type RideInfo } from "./info.ts";
export { SCENARIOS, startSim, stopSim, type Scenario } from "./sim.ts";
export type * from "./view.ts";
