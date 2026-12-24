import { SHAPES } from "./icons.tsx";

export type IconName = keyof typeof SHAPES;

/** A symbol. Never the only sign of what a button does: give the button an aria-label. */
export function Icon({ name, size = 24, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg className={className} style={{ flex: "none", display: "block" }} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {SHAPES[name]}
    </svg>
  );
}
