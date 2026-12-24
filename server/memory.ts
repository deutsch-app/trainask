/** A small memory that forgets its oldest entry. Running requests are shared; failed ones are not kept. */
export function memory<T>(keep: number, size: number) {
  const saved = new Map<string, { at: number; value: Promise<T> }>();
  const get = (key: string, load: () => Promise<T>): Promise<T> => {
    const hit = saved.get(key);
    if (hit && Date.now() - hit.at < keep) return hit.value;
    const entry = { at: Date.now(), value: load() };
    saved.delete(key);
    saved.set(key, entry);
    if (saved.size > size) saved.delete(saved.keys().next().value!);
    entry.value.catch(() => { if (saved.get(key) === entry) saved.delete(key); });
    return entry.value;
  };
  all.push(() => saved.clear());
  return get;
}
const all: (() => void)[] = [];
/** For tests: every memory is empty again. */
export const forgetAll = (): void => all.forEach((clear) => clear());
