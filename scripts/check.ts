// npm run check: everything that has to be green before work counts as done. Independent parts run at the same time.

import { finish } from "./run.ts";

const since = Date.now();
const part = async (name: string, ...steps: [string, string[]?][]) => {
  for (const [program, args] of steps) {
    const { ok, text } = await finish(program, args);
    if (!ok) { console.log(`\n✗ ${name}\n${text.trim()}`); return false; }
    if (program.endsWith("check-size.ts")) console.log(text.trim());
  }
  console.log(`✓ ${name}`);
  return true;
};

const all = await Promise.all([
  part("types", ["tsc", ["-b"]]),
  part("lint", ["scripts/lint.ts"]),
  part("tests", ["vitest", ["run"]]),
  part("build and size", ["vite", ["build", "--logLevel", "warn"]], ["scripts/check-size.ts"]),
]);
console.log(`${all.every(Boolean) ? "All green" : "Not green"}, ${Math.round((Date.now() - since) / 1000)} s`);
process.exitCode = all.every(Boolean) ? 0 : 1;
