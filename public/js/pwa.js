// "Install as app" on phones (and computers).
//   Android / Chrome / Edge: the small "+ App" button opens the browser's install dialog.
//   iPhone / iPad (no install dialog there): the button explains "Share -> Add to Home Screen" –
//   at the bottom in Safari, in the address bar at the top in Chrome / Edge / Firefox (iOS 16.4+).
// Already running as an installed app -> the button stays hidden.

import { $ } from "./util.js";
import { t } from "./i18n.js";
import { openDialog } from "./dialog.js";

const isInstalled = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
// Chrome, Edge and Firefox on iPhone call themselves CriOS / EdgiOS / FxiOS
const isOtherIOSBrowser = () => /CriOS|EdgiOS|FxiOS/.test(navigator.userAgent);
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function initPwa() {
  if ("serviceWorker" in navigator) {
    addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => { /* app still works without it */ }));
  }

  const btn = $("install");
  if (isInstalled()) return;

  let promptEvent = null;
  addEventListener("beforeinstallprompt", (e) => { // Android, Chrome, Edge: the browser can install it
    e.preventDefault();
    promptEvent = e;
    btn.hidden = false;
  });
  addEventListener("appinstalled", () => { btn.hidden = true; promptEvent = null; });

  if (isIOS()) btn.hidden = false;

  btn.addEventListener("click", async () => {
    if (promptEvent) {
      promptEvent.prompt();
      await promptEvent.userChoice.catch(() => null);
      promptEvent = null;
      btn.hidden = true;
    } else {
      openDialog(t("install.aria"), `<p>${t(isOtherIOSBrowser() ? "install.iosOther" : "install.ios")}</p>`);
    }
  });
}
