// npm run lint: oxlint, then our own rules about who may use whom (scripts/imports.ts).

import { finish } from "./run.ts";
import { checkImports } from "./imports.ts";

const [ox, own] = await Promise.all([finish("oxlint", ["--deny-warnings"]), checkImports()]);
if (!ox.ok) console.log(ox.text.trim());
if (own.length) console.log(own.join("\n"));
process.exitCode = ox.ok && !own.length ? 0 : 1;
