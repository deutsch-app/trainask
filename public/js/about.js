// "About TrainAsk" at the end of the first screen, and the visitor's own AI key: when the app's shared AI has
// used up its free questions, a visitor can go on with a free Groq key of their own.
// The key is kept in this browser only. api.js sends it along with a question, the server passes it on to Groq.

import { $, esc, storage } from "./util.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { state } from "./state.js";
import { keyServer } from "./api.js";
import { openDialog, closeDialog, toast } from "./dialog.js";

const GROQ_KEYS = "https://console.groq.com/keys";
const LOOKS_RIGHT = /^gsk_[A-Za-z0-9]{20,200}$/;

function setKey(key) {
  state.aiKey = key;
  if (key) storage.set("aikey", key); else storage.remove("aikey");
  renderAbout();
}

/** The line under "Your own AI key": in use, or what it's good for. */
export function renderAbout() {
  $("a-keystate").textContent = state.aiKey ? t("key.on", { end: state.aiKey.slice(-4) }) : t("key.off");
}

/** The guide with the box for the key. after(): runs once a key is saved. */
export function openKey(after = null) {
  const has = state.aiKey;
  openDialog(t("key.title"), `<p>${t("key.why")}</p>
    ${has ? `<p class="keyon">${icon("check", 20)}<span>${esc(t("key.on", { end: has.slice(-4) }))}</span></p>` : ""}
    <ol class="steps">
      <li><a href="${GROQ_KEYS}" target="_blank" rel="noopener">console.groq.com/keys</a> ${t("key.step1")}</li>
      <li>${t("key.step2")}</li><li>${t("key.step3")}</li><li>${t("key.step4")}</li>
    </ol>
    <form class="ask1" novalidate>
      <input id="keyin" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="gsk_…" aria-label="${esc(t("key.title"))}" aria-describedby="keyerr">
      <p id="keyerr" role="alert"></p>
      <button class="btn main">${t("key.save")}</button>
      ${has ? `<button type="button" class="btn quiet" data-pick="remove">${t("key.remove")}</button>` : ""}
    </form>
    <p class="fine">${t("key.privacy")}</p>`, (el) => {
    if (el.dataset.pick === "remove") { setKey(null); closeDialog(); toast(t("key.removed")); } else if (el.matches("form")) save(el, after);
  });
}

async function save(form, after) {
  const input = form.querySelector("input"), button = form.querySelector(".main");
  const key = input.value.replace(/\s/g, ""); // copied with a space or a line break
  const wrong = (text) => { form.querySelector("#keyerr").textContent = t(text); input.focus(); form.querySelector("#keyerr").scrollIntoView({ block: "nearest" }); };
  if (button.disabled) return;
  if (!LOOKS_RIGHT.test(key)) return wrong(key ? "key.form" : "key.empty");
  form.querySelector("#keyerr").textContent = "";
  button.disabled = true;
  button.textContent = t("key.checking");
  const answer = await keyServer(key);
  if (!form.isConnected || !$("dialog").open) return; // closed meanwhile: not wanted any more
  button.disabled = false;
  button.textContent = t("key.save");
  if (answer === "refused") return wrong("key.refused");
  if (answer === "offline") return wrong("err.offline");
  setKey(key);
  closeDialog();
  const kept = storage.get("aikey") === key; // some private windows save nothing
  toast(t(!kept ? "key.thisVisit" : answer === "ok" ? "key.saved" : "key.unchecked"), kept && answer === "ok" ? "good" : "warn");
  after?.();
}

/** Below an error: the AI gave no answer, here is what you can do. */
export function showAIHint(refused) {
  $("r-aitext").textContent = t(refused ? "ai.refused" : state.aiKey ? "ai.bothDown" : "ai.down");
  $("r-aikey").textContent = t(state.aiKey ? "key.change" : "key.use");
  $("r-aikey").classList.add("main"); // the way on from here
  $("r-ai").hidden = false;
  $("toast").hidden = true; // "key saved" would contradict it
}

/** retry(): ask the last question again, now with the new key. */
export function initAbout(retry) {
  const saved = storage.get("aikey");
  state.aiKey = LOOKS_RIGHT.test(saved || "") ? saved : null;
  renderAbout();
  $("a-key").addEventListener("click", () => openKey());
  $("r-aikey").addEventListener("click", () => openKey(() => { $("v-results").focus(); retry(); }));
}
