// A screen that comes as its own file. Already loaded: drawn at once, without the short empty panel lazy() shows even then.

import { lazy, useState, type ComponentType } from "react";

export function later(load: () => Promise<ComponentType>) {
  let ready: ComponentType | null = null;
  const get = () => load().then((C) => (ready = C));
  const Lazy = lazy(() => get().then((C) => ({ default: C })));
  function Later() {
    const [C] = useState<ComponentType>(() => ready ?? Lazy); // chosen once: a swap while it is shown would start it anew
    return <C />;
  }
  return { Screen: Later, preload: get };
}
