import { IconButton } from "../../ui/Button.tsx";
import { useT } from "../../ui/T.tsx";
import { shareArrival } from "./share.ts";
import { useShown } from "./shown.ts";

/** The round share button; on phones the shell puts it over the map. */
export function ShareTrip() {
  const t = useT(), { trip, query } = useShown();
  return trip ? <IconButton icon="share" label={t("share")} onClick={() => void shareArrival(trip, query?.to.name)} /> : null;
}
