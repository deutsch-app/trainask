// Texts that change by themselves. Only the small text is drawn again, never the component around it.

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { onTick } from "../app/ticker.ts";
import { onLangChange } from "../core/i18n/index.ts";
import { flip } from "./flip.ts";

const listen = (fn: () => void) => { const stops = [onTick(fn), onLangChange(fn)]; return () => stops.forEach((stop) => stop()); };

/** A value looked up every second; draws again only when it changed. Give back a text, a number or true/false, never a new object. */
export const useTick = <V extends string | number | boolean | null>(value: () => V): V => useSyncExternalStore(listen, value);

/** <Ticking text={() => countdown(trip)} /> */
export const Ticking = ({ text }: { text: () => string }) => <>{useTick(text)}</>;

/** A text whose changed characters flip, like an old station display. */
export function Flaps({ text, className }: { text: string; className?: string }) {
  const el = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { if (el.current) flip(el.current, text); }, [text]);
  return <span ref={el} className={className} />;
}
/** The same for a text that changes by itself: <TickingFlaps text={() => hm(now())} /> */
export const TickingFlaps = ({ text, className }: { text: () => string; className?: string }) => <Flaps text={useTick(text)} className={className} />;
