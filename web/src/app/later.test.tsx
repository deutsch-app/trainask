import { render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { expect, test, vi } from "vitest";
import { later } from "./later.tsx";

const Page = () => <p>page</p>;

test("loaded before it is needed: drawn at once, no loading panel", async () => {
  const load = vi.fn(async () => Page), { Screen, preload } = later(load);
  await preload();
  render(<Suspense fallback={<p>loading</p>}><Screen /></Suspense>);
  expect(screen.queryByText("loading")).toBeNull();
  expect(screen.getByText("page")).toBeTruthy();
});

test("not loaded yet: the loading panel, then the page", async () => {
  const { Screen } = later(async () => Page);
  render(<Suspense fallback={<p>loading</p>}><Screen /></Suspense>);
  expect(screen.getByText("loading")).toBeTruthy();
  expect(await screen.findByText("page")).toBeTruthy();
});
