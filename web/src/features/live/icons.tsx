// Symbols only the switches need.
import type { ReactNode } from "react";

const SHAPES = {
  sound: <path d="M4 9.500v5h4l5 4v-13l-5 4zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11" />,
  voice: <path d="M4 5h16v11H11l-4.500 4v-4H4zM8.500 9.500h7M8.500 12.500h4" />,
  wake: <path d="M6 16v-5a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4M3 8a8 8 0 0 1 2.500-4M21 8a8 8 0 0 0-2.500-4" />,
  note: <><path d="M5 5h14v10H11l-4 4v-4H5z" /><circle cx="19" cy="5" r="2.500" fill="currentColor" /></>,
  pocket: <><rect x="7" y="3" width="10" height="18" rx="2.500" /><path d="M10.500 17.500h3" /></>,
} satisfies Record<string, ReactNode>;

export const Sign = ({ name }: { name: keyof typeof SHAPES }) => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{SHAPES[name]}</svg>
);
