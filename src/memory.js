/** A small memory that forgets its oldest entry. Running requests are shared; failed ones are not kept. */
export function memory(keep, size) {
  const saved = new Map();
  return (key, load) => {
    const hit = saved.get(key);
    if (hit && Date.now() - hit.at < keep) return hit.value;
    const entry = { at: Date.now(), value: load() };
    saved.delete(key);
    saved.set(key, entry);
    if (saved.size > size) saved.delete(saved.keys().next().value);
    entry.value.catch(() => { if (saved.get(key) === entry) saved.delete(key); });
    return entry.value;
  };
}
