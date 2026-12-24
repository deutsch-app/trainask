import type { AtStop } from "../../../../shared/contracts.ts";
import { Placeholder } from "../Placeholder.tsx";

/** at: show this station (a guest on the results screen), without touching the one you chose. Left out: yours, or the nearest. */
export interface StationProps { at?: AtStop & { name?: string } }
export const StationBoard = (_: StationProps) => <Placeholder name="station" />;
