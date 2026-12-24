// The station with its platforms and trains coming in. On computers the shell puts it to the right of the home screen.
export { StationBoard, type StationProps } from "./StationBoard.tsx";
// the rails (they live in features/vehicle, which the station uses too)
export { Rail, railSpan, StopStrip, type RailRide, type StripStop } from "../vehicle/index.ts";
