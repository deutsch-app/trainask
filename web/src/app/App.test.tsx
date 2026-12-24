import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { expect, test, vi } from "vitest";
import { ask } from "../../../shared/fixtures/answers.ts";
import { App } from "./App.tsx";
import { search } from "./stores/search.ts";
import { setBigMap, show, startViews, type View } from "./stores/view.ts";

test("every screen draws, the board and the map only where they belong", async () => {
  const stop = startViews();
  try {
    search.setAnswer(ask);
    const { container } = render(<StrictMode><App /></StrictMode>), has = (sel: string) => container.querySelector(sel) !== null;
    for (const view of ["home", "results", "trip", "live"] as View[]) {
      act(() => show(view));
      expect(document.body.dataset.view).toBe(view);
      await waitFor(() => expect(has("main section")).toBe(true));
      expect([has("#board"), has("[class*=mapcol]"), has("aside")], view).toEqual([view === "live", view === "trip" || view === "live", view === "home" || view === "results"]);
    }
  } finally { stop(); }
});

test("the big map on phones: only its close button can be reached, Escape closes it, the focus goes back", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const stop = startViews();
  try {
    const { container } = render(<StrictMode><App /></StrictMode>), main = () => container.querySelector("main")!;
    act(() => show("trip"));
    const open = await waitFor(() => container.querySelector<HTMLElement>("[class*=mapopen]")!);
    open.focus(); fireEvent.click(open);
    expect([main().hasAttribute("inert"), document.activeElement?.className.includes("mapclose")]).toEqual([true, true]);
    fireEvent.keyDown(window, { key: "Escape" });
    expect([main().hasAttribute("inert"), document.activeElement?.className.includes("mapopen")]).toEqual([false, true]);
  } finally { act(() => setBigMap(false)); stop(); }
});
