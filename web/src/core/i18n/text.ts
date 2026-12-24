/** What goes into the {placeholders} of a text. */
export type Vars = Record<string, string | number | null | undefined>;
/** A text with {placeholders}, or a function that picks one (for plurals). */
export type Text = string | ((vars: Vars) => string);
export type Texts = Record<string, Text>;
/** The other language: exactly the same keys. A missing or surplus one fails the type check. */
export type Same<T> = Record<keyof T, Text>;

/** Picks the first text for 1, the second for any other number; {placeholders} work in both. */
export const plural = (one: string, many: string) => ({ n }: Vars): string => (Number(n) === 1 ? one : many);
