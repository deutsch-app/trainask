// npm run dev: our server (PORT, 3000) and the page (WEB_PORT, 5173) together. Ctrl+C stops both.

import { start } from "./run.ts";

const both = [start("--watch", ["server/index.ts"]), start("vite")];
const stop = () => both.forEach((p) => p.kill());
for (const p of both) p.on("exit", stop);
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
