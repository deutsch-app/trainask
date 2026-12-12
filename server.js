// TrainAsk – ask in plain language, get real train connections.
// Needs Node 18+. No packages to install.
//
//   node server.js   ->  open http://localhost:3000
//
// The code lives in src/ (backend) and public/ (what the browser shows).
// Start reading at src/http.js (requests) and src/handlers.js (what each request does).

import { config } from "./src/config.js";
import { startServer } from "./src/http.js";

startServer(config.port);
