import { useMedia } from "../../ui/useMedia.ts";

/** Suggestions to show: on a low window (keyboard open) three, otherwise four. */
export const useRows = (): number => (useMedia("(max-height:699px)") ? 3 : 4);
