// TrainAsk: ask in plain language, get real train connections. Start: node server/index.ts (Node 24, no build for the server).
// Start reading at http.ts (requests) and routes/ (what each request does).

import { config } from "./config.ts";
import { createServer } from "./http.ts";
import { reportCalls } from "./timetable/planner.ts";

const server = createServer();
server.listen(config.port, () => {
  console.log(`TrainAsk running on http://localhost:${config.port}`);
  console.log(config.ai.provider ? `AI on: ${config.ai.provider} (${config.ai.model})` : "AI off: add GROQ_API_KEY to .env for full plain-language questions");
});
reportCalls();
// a new version on the host: finish what is running, then go
process.once("SIGTERM", () => { server.close(() => process.exit(0)); server.closeIdleConnections(); setTimeout(() => process.exit(0), 10_000).unref(); });
