import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { serviceWorker } from "./scripts/vite-sw.ts";

// Ports: PORT is our server, WEB_PORT the page while developing. Two people working side by side use different ones.
const api = `http://localhost:${process.env.PORT || 3000}`;

export default defineConfig({
  root: "web",
  plugins: [react(), serviceWorker()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    manifest: true,          // for scripts/check-size.ts
    target: "es2022",
    chunkSizeWarningLimit: 900, // MapLibre alone; the start size has its own, stricter check
  },
  server: {
    port: Number(process.env.WEB_PORT || 5173),
    strictPort: true,
    proxy: { "/api": api, "/config": api },
  },
  test: {
    root: ".",
    projects: [ // testTimeout: a busy computer is no mistake; 5 s was too short for the first drawing of a screen
      { extends: true, test: { name: "web", testTimeout: 20_000, root: ".", environment: "jsdom", include: ["web/src/**/*.test.{ts,tsx}"], setupFiles: ["web/src/test/setup.ts"], restoreMocks: true, unstubGlobals: true } },
      { test: { name: "node", testTimeout: 20_000, root: ".", environment: "node", include: ["shared/**/*.test.ts", "server/**/*.test.ts", "scripts/**/*.test.ts", "tests/**/*.test.ts"] } },
    ],
  },
});
