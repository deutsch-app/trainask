// What the browser has to load before the first screen works. Over the budget: something heavy slipped into the start.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { ROOT } from "./run.ts";

const BUDGET = { js: 125, css: 25 }; // KB, gzip. React alone is 66, all texts in both languages 16; the old app needed about 400 with its map
interface Chunk { file: string; isEntry?: boolean; imports?: string[]; css?: string[] }

const dist = join(ROOT, "dist");
const manifest: Record<string, Chunk> = JSON.parse(readFileSync(join(dist, ".vite/manifest.json"), "utf8"));
const seen = new Set<string>(), js = new Set<string>(), css = new Set<string>();
const visit = (key: string) => {
  const chunk = manifest[key];
  if (!chunk || seen.has(key)) return;
  seen.add(key);
  js.add(chunk.file);
  chunk.css?.forEach((f) => css.add(f));
  chunk.imports?.forEach(visit);
};
visit("index.html");
if (!js.size) throw new Error("index.html is not in the build manifest");
const size = (files: Iterable<string>) => [...files].reduce((sum, f) => sum + gzipSync(readFileSync(join(dist, f))).length, 0) / 1024;
const got = { js: size(js), css: size(css) };
console.log(`start: ${got.js.toFixed(1)} of ${BUDGET.js} KB script, ${got.css.toFixed(1)} of ${BUDGET.css} KB styles (gzip)`);
if (got.js > BUDGET.js || got.css > BUDGET.css) {
  console.log(`Too big. Loaded at the start:\n${[...js, ...css].map((f) => `  ${size([f]).toFixed(1)} KB ${f}`).join("\n")}`);
  process.exitCode = 1;
}
