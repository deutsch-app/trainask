// The first screen: search, Home / Work, the places you went to lately, and the live station (station.js).

import { $, esc, storage } from "./util.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { state } from "./state.js";
import { openDialog, closeDialog } from "./dialog.js";
import { findMyRide } from "./onboard.js";
import { initStation, renderStation } from "./station.js";
import { renderRoute, hasRoute } from "./route.js";
import { onView } from "./views.js";

const read = (key, empty) => { try { return JSON.parse(storage.get(key)) ?? empty; } catch { return empty; } };
let go = () => {};   // go({ text, picks }): search

function renderPlaces() {
  const saved = read("places", {}), recent = read("recent", []);
  $("h-places").innerHTML = ["home", "work"].map((k) => saved[k]
    ? `<span class="place"><button type="button" class="placego" data-place="${k}">${icon(k, 26)}<span><b>${t(`place.${k}`)}</b><small>${esc(saved[k])}</small></span></button><button type="button" class="round" data-set="${k}" aria-label="${esc(t("place.change", { place: t(`place.${k}`) }))}">${icon("edit", 18)}</button></span>`
    : `<span class="place empty"><button type="button" class="placego" data-set="${k}">${icon(k, 26)}<span><b>${t(`place.${k}`)}</b><small>${t("place.add")}</small></span></button></span>`).join("");
  $("h-recent").innerHTML = recent.map((r, i) => `<li><button type="button" class="rec" data-recent="${i}">${icon("clock", 22)}<span><b>${esc(r.to.name)}</b>${r.from ? `<small>${t("und.from")} ${esc(r.from.name)}</small>` : ""}</span>${icon("right", 20)}</button></li>`).join("");
  $("h-recentbox").hidden = !recent.length;
  $("ex").hidden = recent.length > 0 || hasRoute(); // you know how it works
}

/** Remember where you went (the last 4 places). */
export function rememberTrip(understood) {
  if (!understood?.to?.place) return;
  const plain = (p) => ({ name: p.name, place: p.place, kind: p.kind });
  const item = { to: plain(understood.to), from: !understood.from || understood.from.kind === "gps" ? null : plain(understood.from) };
  const key = (r) => `${r.from?.place}|${r.to.place}`;
  storage.set("recent", JSON.stringify([item, ...read("recent", []).filter((r) => key(r) !== key(item))].slice(0, 4)));
  renderPlaces();
}

export const savedPlaces = () => read("places", {});
/** The address of "home" or "work". then(): the question that needed it can go on. */
export function setPlace(k, then = null) {
  const saved = read("places", {});
  openDialog(t("place.title", { place: t(`place.${k}`) }), `${then ? `<p class="lead">${esc(t("place.missing", { place: t(`place.${k}`) }))}</p>` : ""}<form class="ask1"><input id="placein" autocomplete="street-address" value="${esc(saved[k] || "")}" placeholder="${esc(t("place.ph"))}" aria-label="${esc(t("place.ph"))}"><button class="btn main">${t("save")}</button></form>`, (form) => {
    const v = form.querySelector?.("#placein")?.value.trim();
    storage.set("places", JSON.stringify({ ...read("places", {}), [k]: v || undefined }));
    closeDialog();
    renderPlaces();
    if (v) then?.();
  });
  $("placein").focus();
}

function showWishes() {
  const on = [...document.querySelectorAll("#finder .tg[aria-pressed=true]")].map((b) => b.textContent).join(" · ");
  $("h-wished").textContent = on;
  $("h-wished").hidden = !on;
}
function renderScreen() {
  renderPlaces();
  showWishes();
  $("h-resume").hidden = !state.live;
  renderRoute();
}

/** Redraw after a language change. */
export function renderHome() {
  renderScreen();
  renderStation();
}

/** search({ text, picks }) */
export function initHome(search) {
  go = search;
  renderScreen();
  $("v-home").addEventListener("click", (e) => {
    const b = e.target.closest("[data-place],[data-set],[data-recent]");
    if (!b) return;
    if (b.dataset.set) return setPlace(b.dataset.set);
    if (b.dataset.place) return go({ text: t("q.to", { to: read("places", {})[b.dataset.place] }) });
    if (b.dataset.recent) {
      const r = read("recent", [])[+b.dataset.recent];
      return go({ text: r.from ? t("q.fromTo", { from: r.from.name, to: r.to.name }) : t("q.to", { to: r.to.name }), picks: { toPick: r.to, ...(r.from ? { fromPick: r.from } : {}) } });
    }
  });
  $("h-aboard").addEventListener("click", () => findMyRide());
  // wishes and examples show while you search, so the station stays in view
  const finder = $("finder"), open = () => finder.classList.add("open");
  // closed on phones: the wishes that are on stay readable beside the location
  const close = () => { finder.classList.remove("open"); showWishes(); };
  for (const type of ["focus", "click", "input"]) $("q").addEventListener(type, open);
  $("h-wished").addEventListener("click", () => { open(); finder.querySelector(".tg[aria-pressed=true]")?.focus(); });
  finder.addEventListener("focusout", (e) => { if (e.relatedTarget && !finder.contains(e.relatedTarget)) close(); });
  document.addEventListener("pointerdown", (e) => { if (finder.classList.contains("open") && !finder.contains(e.target)) close(); });
  finder.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !finder.classList.contains("open")) return;
    if (e.target.closest(".more")) $("q").focus();
    close();
  });
  onView((v) => { if (v === "home") renderScreen(); else close(); });
  initStation();
}
