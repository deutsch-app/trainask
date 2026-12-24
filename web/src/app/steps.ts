// The steps of the back button. history.back() only happens a moment later and can't be taken back, so nothing here counts
// steps: `screens` and `open` say what the history should look like, sync() makes it so, and every entry knows its number.

export const VIEWS = ["home", "results", "trip", "live"] as const;
export type View = (typeof VIEWS)[number];
const isView = (x: unknown): x is View => VIEWS.includes(x as View);

export interface Entry { view: View | ""; n: number; base: number }
/** What we need of the browser's history. */
export interface HistoryLike {
  readonly state: Entry | null;
  pushState(entry: Entry, title: string): void;
  replaceState(entry: Entry, title: string): void;
  go(steps: number): void;
}
export interface Steps {
  /** Another screen. A layer that is just being closed gives its step to it. */
  show(view: View, replace?: boolean): void;
  /** One screen back. False: there is none. */
  back(): boolean;
  /** Something opened on top: one more step. Returns done(), for when it was closed by its own button. */
  layer(close: () => void): () => void;
  /** The browser arrived at another entry. */
  popped(): void;
  /** After a reload the steps are still there. keep(view): may that screen be shown again? If not, back to the first one. */
  start(keep: (view: View) => boolean): void;
}

/** paint(view, back): show this screen. later: setTimeout, or a test's own. */
export function createSteps(h: HistoryLike, paint: (view: View, back: boolean) => void, later: (fn: () => void, ms: number) => unknown = setTimeout): Steps {
  const screens: (View | "")[] = ["home"], open: { close: () => void }[] = [];
  let wrong = Infinity;                                       // the first entry that doesn't say what it should
  let moving: { to: number; leave: boolean } | null = null;   // on the way to an entry; leave: the screen changes on arrival
  let then: (() => void) | null = null;                       // what was asked for meanwhile
  const top = () => screens.length - 1;
  const at = () => h.state?.n ?? 0;
  const entry = (n: number): Entry => ({ view: screens[Math.min(n, top())]!, n, base: Math.min(n, top()) }); // above the screens: the open layers

  function go(to: number, leave = false) {
    const trip = moving = { to, leave };
    h.go(to - at());
    later(() => { if (moving === trip) { moving = null; sync(); } }, 1000); // never came: go on without
  }
  function sync() {
    if (moving) return;
    const end = top() + open.length, n = at(), aim = Math.min(wrong, end);
    if (n > aim) return go(aim);
    if (wrong === n) h.replaceState(entry(n), "");
    for (let i = n + 1; i <= end; i++) h.pushState(entry(i), "");
    wrong = Infinity;
  }
  const soon = () => later(sync, 0); // a dialog says it's closed only after the tap is over: then its step is already used

  const steps: Steps = {
    show(view, replace = false) {
      if (moving?.leave) { then = () => steps.show(view, replace); return; }
      if (view !== screens[top()]) {
        if (replace) screens.pop();
        if (view !== screens[top()]) { screens.push(view); wrong = Math.min(wrong, top()); } // else it lies right below: just one step less
        if (open.length && !moving && at() === top()) { h.replaceState(entry(at()), ""); wrong = Infinity; soon(); } else if (open.length) soon(); else sync();
      }
      paint(view, false);
    },
    back() {
      if (!top()) return false;
      if (moving) then = () => { steps.back(); }; else go(top() - 1, true);
      return true;
    },
    layer(close) {
      const me = { close };
      open.push(me);
      sync();
      return () => { const i = open.indexOf(me); if (i >= 0) { open.splice(i, 1); soon(); } };
    },
    popped() {
      const n = at(), base = h.state?.base ?? n, view = h.state?.view || "home", trip = moving, next = then;
      moving = then = null;
      if (trip && !trip.leave && n === trip.to) { sync(); return next?.(); }
      if (base === top() && view === screens[base]) while (open.length > Math.max(0, n - base)) open.pop()!.close();
      else {
        while (open.length) open.pop()!.close();
        while (screens.length <= base) screens.push(view);
        screens.length = base + 1;
        screens[base] = view;
        wrong = Infinity;
        paint(view, true);
      }
      sync();
      next?.();
    },
    start(keep) {
      const n = at(), base = h.state?.base ?? n, view = h.state?.view;
      if (n && isView(view) && keep(view)) {
        screens.length = 0;
        while (screens.length < base) screens.push("");
        screens.push(view);
      } else wrong = 0;
      sync();
      paint(screens[top()] as View, false);
    },
  };
  return steps;
}
