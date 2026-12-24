// Starts programs from node_modules or our own scripts, without a shell, on every system.

import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
const BIN: Record<string, string> = { tsc: "typescript/bin/tsc", vite: "vite/bin/vite.js", vitest: "vitest/vitest.mjs", oxlint: "oxlint/bin/oxlint" };

/** "tsc", "vite" …, or a path of our own. */
export const command = (name: string) => (BIN[name] ? `node_modules/${BIN[name]}` : name);

export const start = (name: string, args: string[] = [], quiet = false): ChildProcess =>
  spawn(process.execPath, [command(name), ...args], { cwd: ROOT, stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit" });

/** Runs it to the end and collects what it says. */
export const finish = (name: string, args: string[] = []) => new Promise<{ ok: boolean; text: string }>((done) => {
  const child = start(name, args, true);
  let text = "";
  child.stdout?.on("data", (x) => { text += x; });
  child.stderr?.on("data", (x) => { text += x; });
  child.on("close", (code) => done({ ok: code === 0, text }));
});
