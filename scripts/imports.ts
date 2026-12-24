// The rules of docs/rebuild/ARCHITECTURE.md that a machine can check:
//   shared <- core <- app (stores, api, screens) <- ui <- features <- app/App      a feature uses another one only through index.ts
//   components take their texts from useT()/<T>, features take their colours from ui/tokens.css

import { readFile, glob } from "node:fs/promises";
import { posix } from "node:path";
import { ROOT } from "./run.ts";

const TOP = /^web\/src\/(main\.tsx|app\/(App|Screens|Demo|parts\/).*)$/; // sees everything, nobody uses it
const LEVELS: [string, RegExp][] = [
  ["shared", /^shared\//],
  ["core", /^web\/src\/core\//],
  ["app", /^web\/src\/app\//],
  ["ui", /^web\/src\/ui\//],
  ["features", /^web\/src\/features\//],
];
const FREE = /\.test\.tsx?$|^web\/src\/test\/|^shared\/fixtures\//;

export function levelOf(file: string): number {
  return TOP.test(file) ? LEVELS.length : LEVELS.findIndex(([, re]) => re.test(file));
}
const featureOf = (file: string) => file.match(/^web\/src\/features\/([^/]+)\//)?.[1];

/** What is wrong with these imports and styles. Pure, so it can be tested. file: path from the root, with "/". */
export function problems(file: string, text: string): string[] {
  const out: string[] = [], test = FREE.test(file), say = (what: string) => out.push(`${file}: ${what}`);
  if (file.endsWith(".css")) {
    if (featureOf(file) && !file.endsWith("/tokens.css")) for (const [i, line] of text.replace(/\/\*[\s\S]*?\*\//g, (x) => x.replace(/[^\n]/g, " ")).split("\n").entries()) {
      if (/#[\da-f]{3,8}\b(?![^{]*\{)|\b(rgb|hsl)a?\(\s*\d/i.test(line)) out.push(`${file}:${i + 1}: a colour of its own: take one from web/src/ui/tokens.css or name it in the feature's own tokens.css`);
    }
    return out;
  }
  if (!test && /^(web|shared)\//.test(file)) for (const [, name] of text.matchAll(/(\.(?:toSorted|toReversed|toSpliced)\(|\bAbortSignal\.any\b)/g)) say(`${name} is missing on older phones (iPhones before iOS 16 or 17)`);
  for (const m of text.matchAll(/(?:^|\n)\s*(?:import|export)\s+([^"';]*?\sfrom\s+)?["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g)) {
    const clause = m[1] ?? "", name = m[2] ?? m[3] ?? "";
    if (!name.startsWith(".")) continue;
    if (!/\.(tsx?|css|json|js)(\?\w+)?$/.test(name)) say(`"${name}" needs its ending (.ts, .tsx)`);
    const target = posix.normalize(posix.join(posix.dirname(file), name));
    const from = levelOf(file), to = levelOf(target);
    if (file.startsWith("shared/") && to !== 0) { say(`shared must not use "${name}"`); continue; }
    if (file.startsWith("server/") && target.startsWith("web/")) say(`the server must not use the page ("${name}")`);
    if (file.startsWith("web/") && target.startsWith("server/")) say(`the page must not use the server ("${name}")`);
    if (test || from < 0 || to < 0) continue;
    if (to > from) say(`"${name}": ${LEVELS[from]?.[0]} must not use ${LEVELS[to]?.[0] ?? "the app shell"}`);
    if (target.startsWith("shared/fixtures/")) say(`"${name}": fixtures are for tests only`);
    const mine = featureOf(file), other = featureOf(target);
    if (other && other !== mine && !target.endsWith(`/${other}/index.ts`)) say(`"${name}": use features/${other}/index.ts`);
    if (file.endsWith(".tsx") && file !== "web/src/ui/T.tsx" && /\bt\b/.test(clause) && target === "web/src/core/i18n/index.ts") say(`components take texts from useT() or <T> (ui/T.tsx): plain t() is not redrawn after a language switch`);
  }
  return out;
}

export async function checkImports(): Promise<string[]> {
  const out: string[] = [];
  for await (const path of glob(["shared/**/*.ts", "server/**/*.ts", "web/**/*.{ts,tsx,css}"], { cwd: ROOT })) {
    const file = path.replaceAll("\\", "/");
    out.push(...problems(file, await readFile(`${ROOT}/${file}`, "utf8")));
  }
  return out;
}
