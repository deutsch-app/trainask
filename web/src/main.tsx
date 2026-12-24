import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app/App.tsx";
import { keepResults } from "./app/stores/search.ts";
import { startViews } from "./app/stores/view.ts";
import { getLang, onLangChange } from "./core/i18n/index.ts";
import { storage } from "./core/storage.ts";
import "./ui/base.css";

const sayLang = () => { document.documentElement.lang = getLang(); };
sayLang();
onLangChange(sayLang);
startViews();
keepResults();
// iPhone: closing the keyboard leaves the page pushed up
document.addEventListener("focusout", () => setTimeout(() => { if (!document.activeElement?.matches("input,textarea")) scrollTo(0, 0); }, 80));
// a running trip goes on after a reload; without one the engine isn't even loaded
if (storage.get("liveTrip")) import("./features/ride/index.ts").then(({ rideEngine }) => rideEngine.resume()).catch(() => { /* no connection: the trip stays saved */ });

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
