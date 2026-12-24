// The four screens: home -> results -> trip -> live. The phone's back button moves between them, and first closes
// whatever lies on top of a screen (a dialog, the big map, the vehicle popup). The steps themselves: app/steps.ts.

import { create } from "zustand";
import { createSteps, VIEWS, type HistoryLike, type Steps, type View } from "../steps.ts";
import { isLive } from "./ride.ts";
import { restoreResults, useSearch } from "./search.ts";

export type { View };
export interface ViewState {
  view: View;
  /** the screen before this one */
  before: View;
  /** which side the new screen comes from */
  dir: "on" | "back";
  /** full-screen map on phones */
  bigMap: boolean;
}
export const useView = create<ViewState>()(() => ({ view: "home", before: "home", dir: "on", bigMap: false }));
let steps: Steps | null = null, mapDone: (() => void) | null = null, opener: Element | null = null;
/** What the big map was opened with: it gets the focus back. */
export const mapOpener = (): HTMLElement | null => (opener instanceof HTMLElement && opener.isConnected ? opener : null);

/** Show a screen. replace: don't add a step to the back button. */
export const show = (view: View, { replace = false } = {}): void => steps?.show(view, replace);
export function goBack(): void {
  const { view } = useView.getState();
  if (steps && !steps.back()) show(view === "live" ? "trip" : view === "trip" ? "results" : "home", { replace: true });
}
/** Something lies over the screen now: "back" calls close() and changes no screen. Closed by its own button: call the done() you get. */
export const layer = (close: () => void): (() => void) => steps?.layer(close) ?? (() => {});

/** Full-screen map: closing goes back to where you were. Only means something on phones. */
export function setBigMap(on: boolean): void {
  if (on === useView.getState().bigMap) return;
  if (on) opener = document.activeElement;
  useView.setState({ bigMap: on });
  if (on) mapDone = layer(() => setBigMap(false));
  else { mapDone?.(); mapDone = null; }
}

/** The screen can't be shown any more: that trip is over, or the page was loaded anew and knows no results. */
const isEmpty = (view: View) => (view === "live" ? !isLive() : view !== "home" && !useSearch.getState().trips.length);

/** Once, before the first drawing. Returns a function that stops listening. */
export function startViews(history: HistoryLike = window.history): () => void {
  const paint = (view: View) => {
    const before = useView.getState().view;
    setBigMap(false);
    useView.setState({ view, before, dir: VIEWS.indexOf(view) < VIEWS.indexOf(before) ? "back" : "on" });
  };
  steps = createSteps(history, (view, back) => (back && isEmpty(view) ? show("home", { replace: true }) : paint(view)));
  const popped = () => steps?.popped();
  addEventListener("popstate", popped);
  steps.start((view) => (view === "results" || view === "trip") && restoreResults());
  return () => removeEventListener("popstate", popped);
}
