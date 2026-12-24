import { setBigMap } from "../../app/stores/view.ts";
import { isPhone } from "../../ui/useMedia.ts";
import { showLeg } from "../map/index.ts";

/** Phones: the big map, at this step. Computers: the map beside it goes there; a second tap (or Escape) goes back to the whole route, see features/map. */
export function showStep(li: number): void {
  if (isPhone()) setBigMap(true);
  showLeg(li);
}
