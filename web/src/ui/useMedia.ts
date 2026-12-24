import { useSyncExternalStore } from "react";

/** The same border as in the styles: up to here it's a phone. */
export const PHONE = "(max-width:860px)";
export const isPhone = (): boolean => matchMedia(PHONE).matches;
export const useMedia = (query: string): boolean => useSyncExternalStore((fn) => {
  const m = matchMedia(query);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
}, () => matchMedia(query).matches);
export const useIsPhone = (): boolean => useMedia(PHONE);
