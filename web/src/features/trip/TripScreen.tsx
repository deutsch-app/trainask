import type { Trip } from "../../../../shared/contracts.ts";
import { Placeholder } from "../Placeholder.tsx";

export const TripScreen = () => <Placeholder name="trip" />;

/** The timeline of a trip. current: the leg you're at, everything before it is faded; -1: not under way. */
export interface TimelineProps { trip: Trip; current?: number }
export const Timeline = (_: TimelineProps) => <Placeholder name="timeline" />;
/** The round share button; on phones the shell puts it over the map. */
export const ShareTrip = () => null;
