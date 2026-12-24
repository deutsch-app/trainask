import { act, render, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { expect, test, vi } from "vitest";
import { ask } from "../../../shared/fixtures/answers.ts";
import { fakeServer } from "../../../shared/fixtures/fetch.ts";
import { App } from "./App.tsx";
import { search } from "./stores/search.ts";
import { show, startViews, useView } from "./stores/view.ts";

test("back from a trip the list is where it was, a new screen starts at the top and gets the focus", async () => {
  vi.stubGlobal("fetch", fakeServer().fetch);
  const stop = startViews();
  try {
    search.setAnswer(ask);
    const { container } = render(<StrictMode><App /></StrictMode>), main = container.querySelector("main")!;
    const focused = () => document.activeElement === main.querySelector("section");
    act(() => show("results"));
    expect(focused()).toBe(true);
    main.scrollTop = 420;
    main.dispatchEvent(new Event("scroll"));
    act(() => show("trip"));
    expect([main.scrollTop, focused()]).toEqual([0, true]);
    act(() => history.back());
    await waitFor(() => expect(useView.getState()).toMatchObject({ view: "results", dir: "back" }));
    expect([main.scrollTop, focused()]).toEqual([420, true]);
  } finally { stop(); }
});
