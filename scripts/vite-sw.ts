// Builds web/sw.ts to /sw.js and writes in the list of files to keep for offline use and the version.
// Both used to be kept by hand: one forgotten file broke the whole offline copy.

import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const ENTRY = fileURLToPath(new URL("../web/sw.ts", import.meta.url)), PUBLIC = fileURLToPath(new URL("../web/public/", import.meta.url)), HEADERS = fileURLToPath(new URL("../server/send.ts", import.meta.url));

export function serviceWorker(): Plugin {
  return {
    name: "trainask-sw",
    apply: "build",
    buildStart() {
      this.emitFile({ type: "chunk", id: ENTRY, fileName: "sw.js" });
    },
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const sw = bundle["sw.js"];
        if (sw?.type !== "chunk") return this.error("sw.js is missing in the build");
        const files = Object.keys(bundle).filter((f) => f !== "sw.js" && !f.startsWith(".vite/") && !f.endsWith(".map")).sort();
        const hash = createHash("sha256");
        for (const f of files) { const x = bundle[f]!; hash.update(f).update(x.type === "chunk" ? x.code : x.source); }
        const fixed = globSync("**/*.*", { cwd: PUBLIC }).map((f) => f.replaceAll("\\", "/")).sort(); // icons, manifest: copied as they are
        for (const f of fixed) hash.update(f).update(readFileSync(PUBLIC + f));
        hash.update(sw.code).update(readFileSync(HEADERS)); // the saved page keeps its headers: new ones are a new version, too
        const list = JSON.stringify(["/", ...[...files, ...fixed].filter((f) => f !== "index.html").map((f) => `/${f}`)]);
        // the version may have been folded into a longer text by now
        sw.code = sw.code.replace(/(["'`])__FILES__\1/, () => list).replaceAll("__VERSION__", hash.digest("hex").slice(0, 10));
        if (/__(FILES|VERSION)__/.test(sw.code) || !sw.code.includes(list)) this.error("sw.js: the list of files or the version wasn't written in");
      },
    },
  };
}
