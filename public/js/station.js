// The live station: every platform is a track, its trains glide in and out in real time (rails.js moves them).
// Above it a row of figures and a ticker, like at a stock exchange: lines are the shares, delay is the price.
//
// The picture is never rebuilt: each lane and each train keeps its element, only what changed is written.

import { $, esc, hm, isPhone, metersBetween, storage, short, LATE, lateLook, towards } from "./util.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { now } from "./clock.js";
import { state } from "./state.js";
import { kindOf, isRoad, isWalk, lineBadge, trackText } from "./transport.js";
import { stationServer } from "./api.js";
import { railTrain, observeRail, onRailTick, startRails, phase, times, along, span } from "./rails.js";
import { flip } from "./flip.js";
import { openDialog, closeDialog } from "./dialog.js";
import { suggestions } from "./suggest.js";
import { openVehicle } from "./vehicle.js";
import { onFix } from "./location.js";
import { getView, onView } from "./views.js";

const FIRST = { stopId: "de-DELFI_de:06412:10" }; // Frankfurt (Main) Hbf, until you choose or we know where you are
const EVERY = 30_000, FEW = 6;
const MIN = 60_000;
const TAPE = { train: "train", "S-Bahn": "s", "U-Bahn": "u", tram: "tram", bus: "bus" };

const read = (key) => { try { return JSON.parse(storage.get(key)); } catch { return null; } };
let chosen = read("station");                       // { stopId }: what you picked
let kind = storage.get("stationKind") === "road" ? "road" : "rail";
let data = null, loadedAt = 0, failed = "", asking = 0, picking = false, showAll = false, timer = null, near = null, taped = "", freeNow = "";
let guest = null, left = null, wished = null;     // the station of your search (results on computers), the picture before it, the result you point at
const lanes = new Map();                            // key -> lane: its elements, its trains, what it shows now

const el = (id) => $(`s-${id}`);
const delay = (x) => Math.max(0, Math.round((Date.parse(x.dep) - Date.parse(x.planned)) / MIN));
const put = (node, text) => { if (node.textContent !== text) node.textContent = text; };
/** Where to. In a town's own station the town is left out: "Darmstadt Maulbeerallee" -> "Maulbeerallee". */
function whereTo(train) {
  let name = short(towards(train));
  if (train.ends && train.from) name = t("st.from", { place: short(train.from) });
  if (kind === "rail") return name.replace(/,? Bahnhof$/, "");
  const town = (data?.stop || "").match(/^((Bad|Groß|Klein|Neu|Alt|Sankt|St\.) )?[^ ,]+( \([^)]+\))?/)?.[0];
  if (town && name.startsWith(`${town} `) && !name.startsWith(`${town} (`)) name = name.slice(town.length + 1);
  return name;
}
const why = (e) => (e.offline || navigator.onLine === false ? t("err.offline") : e.message);
const active = () => !document.hidden && (getView() === "home" || (getView() === "results" && !isPhone()));

// ---- the frame (once, and after a language change) ----
function frame() {
  lanes.clear();
  taped = freeNow = "";
  $("station").innerHTML = `
    <header class="s-head">
      <button type="button" class="s-name" id="s-pick"><span id="s-stop"></span>${icon("down", 22)}<span class="sr">${esc(t("st.change"))}</span></button>
      <span class="s-clock" id="s-clock"></span>
    </header>
    <div class="s-row">
      <dl class="quotes">
        <div class="q-ok"><dd id="s-ok"></dd><dt>${esc(t("st.ontime"))}</dt></div>
        <div class="q-avg"><dd id="s-avg"></dd><dt>${esc(t("st.avg"))}</dt></div>
        <div><dd id="s-off"></dd><dt id="s-offt"></dt></div>
      </dl>
      <div class="seg" role="group" aria-label="${esc(t("st.kind"))}">${["rail", "road"].map((k) => `<button type="button" data-kind="${k}" aria-pressed="${k === kind}">${icon(k === "rail" ? "train" : "bus", 20)}${esc(t(`st.${k}`))}</button>`).join("")}</div>
      <div class="s-chart" id="s-chart" aria-hidden="true"><div class="bars"></div><span>${esc(t("st.chart"))}</span></div>
    </div>
    <div class="ticker" id="s-ticker" aria-hidden="true" hidden><div class="tape"></div></div>
    <div class="scale" aria-hidden="true"><span></span><div id="s-scale"></div></div>
    <p class="s-msg" id="s-msg" role="status" hidden></p>
    <ol class="lanes" id="s-known"></ol>
    <div class="s-free" id="s-free" hidden><b aria-hidden="true">${esc(t("st.freeTitle"))}</b><ul></ul></div>
    <div id="s-open" hidden><h2 class="s-sub"><span id="s-opent"></span><small>${esc(t("st.unknownSub"))}</small></h2><ol class="lanes" id="s-unknown"></ol>
      <button type="button" class="btn wide" id="s-all" hidden></button></div>
    <p class="s-foot">${esc(t("st.live"))}. ${esc(t("st.limit", { n: LATE }))}</p>`;
  scale();
}
function scale() {
  const all = span();
  el("scale").innerHTML = [0, 5, 10, 15].filter((m) => m < all).map((m) => `<span style="left:${along(m, all) * 100}%">${m || esc(t("st.nowMark"))}</span>`).join("")
    + `<span class="end">${all} ${esc(t("st.min"))}</span>`;
}

// ---- lanes ----
/** Which lanes there are: every known platform, then one per line and direction for trains without a platform. */
function plan() {
  const known = data.platforms.map((p) => ({ key: `p${p}`, platform: p, list: [] }));
  const byPlatform = new Map(known.map((l) => [l.platform, l])), open = new Map();
  for (const train of data.trains) {
    const home = byPlatform.get(train.track);
    if (home) { home.list.push(train); continue; }
    const key = `l${train.line}|${train.headsign}`;
    if (!open.has(key)) open.set(key, { key, list: [] });
    open.get(key).list.push(train);
  }
  return [known, [...open.values()]];
}

function makeLane(want) {
  const li = document.createElement("li");
  li.className = "lane";
  const word = t(kind === "rail" ? "st.track" : "st.stop"), name = want.platform ? trackText(want.platform) : "";
  li.innerHTML = `<button type="button" class="lane-go" data-lane="${esc(want.key)}">
    <span class="tile${name.length > 3 ? " small" : ""}" aria-hidden="true">${want.platform ? `<small>${esc(word)}</small><b>${esc(name)}</b>` : lineBadge(want.list[0])}</span>
    <span class="lane-main" aria-hidden="true"><span class="lane-txt"><b class="l-to"></b><small class="l-state"></small><span class="l-when"><span class="l-time"></span></span></span><span class="rail"></span></span>
    <span class="sr l-say"></span></button>`;
  const q = (s) => li.querySelector(s);
  return { li, name, word, platform: want.platform, rail: q(".rail"), tile: q(".tile"), to: q(".l-to"), status: q(".l-state"), when: q(".l-when"), time: q(".l-time"), say: q(".l-say"), trains: new Map(), list: [] };
}

function fillRail(lane) {
  const keep = new Set();
  const soon = now() + (span() + 1) * MIN;           // trains further away get their element when they come into the picture
  for (const train of lane.list.filter((x) => times(x).arr < soon)) {
    const key = `${train.tripId}|${train.planned}|${train.cancelled ? 1 : 0}`, at = times(train), old = lane.trains.get(key);
    keep.add(key);
    if (old) { old.dataset.arr = at.arr; old.dataset.dep = at.dep; continue; }
    lane.rail.insertAdjacentHTML("beforeend", railTrain(train));
    lane.trains.set(key, lane.rail.lastElementChild);
  }
  for (const [key, node] of lane.trains) if (!keep.has(key)) { node.remove(); lane.trains.delete(key); }
}

function drawLanes(root, wanted) {
  wanted.forEach((w, i) => {
    let lane = lanes.get(w.key);
    if (!lane) {
      lane = makeLane(w);
      lanes.set(w.key, lane);
      if (i < 8) { lane.li.classList.add("new"); lane.li.style.animationDelay = `${i * 25}ms`; }
    }
    // a train on its way out stays until it has left the picture, also when the answer no longer has it
    const leaving = lane.list.filter((x) => phase(times(x)) === "out" && !w.list.some((y) => y.tripId === x.tripId));
    lane.list = [...leaving, ...w.list];
    if (root.children[i] !== lane.li) root.insertBefore(lane.li, root.children[i] || null);
    fillRail(lane);
    observeRail(lane.rail);
    write(lane, now());
  });
}

/** The words of one lane at this moment. Called every second, so it only touches what changed. */
/** Beside the time: the planned one crossed out, or a small "+1". Drawn by CSS, so a lane needs no element for it. */
function aside(lane, text, few = false) {
  if ((lane.when.dataset.was || "") !== text) lane.when.dataset.was = text;
  lane.when.classList.toggle("bit", few);
}
function write(lane, at) {
  const here = lane.list.filter((x) => phase(times(x), at) !== "gone"), runs = here.filter((x) => !x.cancelled);
  // the train at the platform counts first; a cancelled one is news while it is close, but never "the next train"
  let first = runs.find((x) => phase(times(x), at) === "in") || here[0];
  if (first?.cancelled && times(first).arr - at > span() * MIN) first = runs[0] || first;
  // while one pulls out, the words already belong to it; the next train takes over once it is gone
  const what = first ? phase(times(first), at) : "gone", left = first ? (times(first).arr - at) / MIN : 0;
  const far = !first || (what === "coming" && left > span());
  if (!lane.platform && lane.li.hidden !== !first) lane.li.hidden = !first;  // a line without a train is no empty platform
  const look = far ? (lane.platform || !first ? "free" : "far") : first.cancelled ? "off" : what === "coming" && left < 1 ? "near" : what;
  lane.next = first?.cancelled ? runs[0] : first;    // tapping a cancelled one opens the next that runs
  const sig = `${first?.tripId}|${first?.dep}|${first?.headsign}|${first?.section}|${first?.cancelled}|${look}`;
  if (lane.sig === sig) return;
  const late = first ? delay(first) : 0;
  if (lane.shown && lane.shown === first?.tripId && lane.late !== late && !far) {
    const fx = document.createElement("i");
    fx.className = `fx ${late > lane.late ? "up" : "down"}`;
    lane.time.after(fx);
    setTimeout(() => fx.remove(), 1500);
    fx.animate([{ opacity: 0 }, { opacity: 0.55, offset: 0.2 }, { opacity: 0 }], { duration: 1400, easing: "ease-out" });
  }
  Object.assign(lane, { sig, late, shown: first?.tripId });
  lane.li.dataset.look = look;
  if (lane.platform) {
    const part = far ? "" : first.section || "", had = lane.tile.querySelector(".l-sec");
    if (part) put(had || lane.tile.appendChild(Object.assign(document.createElement("small"), { className: "l-sec" })), part); else had?.remove();
  }
  const next = look !== "free" || !first ? "" : first.cancelled ? `${hm(first.planned)} ${t("st.tickOff")}` : t("st.next", { time: hm(first.dep) });
  if (look === "free") {
    put(lane.to, t("st.free"));
    aside(lane, "");
  } else {
    put(lane.to, whereTo(first));
    // a minute or two is no trouble: only the small number tells it. Red starts at LATE minutes
    const few = !first.cancelled && lateLook(late) === "few";
    aside(lane, few ? `+${late}` : late || first.cancelled ? hm(first.planned) : "", few);
  }
  put(lane.status, look !== "free" && first.cancelled ? t("st.tickOff") : { in: t(first?.ends ? "st.ends" : "st.here"), out: t("st.leaving"), near: t("st.arriving") }[look] || "");
  lane.time.className = `l-time${late >= LATE && look !== "free" ? " late" : ""}`;
  if (look === "free" || first.cancelled) { delete lane.time.dataset.v; put(lane.time, next); }
  else if (lane.time.dataset.v) flip(lane.time, hm(first.dep)); // flaps only once a time really changes: a plain text costs nothing
  else put(lane.time, (lane.time.dataset.v = hm(first.dep)));
  lane.say.textContent = [
    lane.platform && `${lane.word} ${lane.name}`,
    look === "free" ? [t("st.free"), next].filter(Boolean).join(", ") : t(first.ends ? "st.sayEnds" : "st.say", { line: first.line, to: whereTo(first), time: hm(first.dep) }),
    look !== "free" && late && !first.cancelled && t("st.sayLate", { n: late }),
    look === "in" && first.ends ? "" : lane.status.textContent,
    look === "off" && lane.next && t("st.next", { time: hm(lane.next.dep) }),
  ].filter(Boolean).join(", ");
}

// ---- figures and ticker ----
function quotes() {
  const live = data.trains.filter((x) => x.realTime && !x.cancelled), off = data.trains.filter((x) => x.cancelled).length;
  const average = live.reduce((sum, x) => sum + delay(x), 0) / live.length;
  flip(el("ok"), live.length ? `${Math.round((live.filter((x) => delay(x) < LATE).length / live.length) * 100)}%` : "–");
  flip(el("avg"), live.length ? `+${average.toLocaleString(document.documentElement.lang || "de", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}` : "–");
  flip(el("off"), String(off));
  put(el("offt"), t("st.cancelled", { n: off }));
  el("off").parentElement.className = off ? "bad" : "zero";
}

function ticker() {
  const seen = new Set();
  const html = data.trains.filter((x) => (x.realTime || x.cancelled) && !seen.has(x.line) && seen.add(x.line)).slice(0, 12).map((x) => {
    const n = delay(x);
    const price = x.cancelled ? `<em class="dn">✕ ${esc(t("st.tickOff"))}</em>` : n >= LATE ? `<em class="dn">▲ +${n}</em>` : `<em class="ok">● ${n ? `+${n}` : esc(t("st.tickOk"))}</em>`;
    return `<span><b class="k-${TAPE[kindOf(x.mode)] || "train"}">${esc(x.line)}</b>${price}</span>`;
  }).join("");
  if (html === taped) return;
  taped = html;
  const box = el("ticker"), tape = box.firstElementChild, count = Math.min(12, seen.size);
  box.hidden = count < 3;                              // two prices are no market
  if (box.hidden) return tape.replaceChildren();
  // each half is wider than the screen, so the loop never shows a hole; new prices don't start it again
  const half = `<div>${html.repeat(Math.ceil(11 / count))}</div>`;
  tape.innerHTML = half + half;
  tape.style.animationDuration = `${count * Math.ceil(11 / count) * 3.2}s`;
}

/** The next half hour as a market chart: one bar per train in time order, as high as its delay. */
function chart() {
  const box = el("chart"), list = data.trains.filter((x) => x.realTime || x.cancelled).slice(0, 40);
  box.hidden = list.length < 4;
  const wide = isPhone() ? Math.min(110, box.parentElement.clientWidth - $("station").querySelector(".seg").offsetWidth - 14) : 240;
  const pitch = Math.min(isPhone() ? 9 : 16, Math.max(1.6, wide / list.length)), bar = Math.min(4, pitch * 0.66); // few trains: wider apart, never a tiny corner chart
  const bars = { ok: "", late: "", off: "" };
  list.forEach((x, i) => {
    const n = delay(x), h = x.cancelled ? 34 : n < LATE ? 4 + n * 2 : Math.round(6 + (Math.min(15, n) / 15) * 28);
    bars[x.cancelled ? "off" : n < LATE ? "ok" : "late"] += `M${(i * pitch + bar / 2).toFixed(1)} 36v-${h}`;
  });
  const html = `<svg width="${Math.max(0, Math.ceil((list.length - 1) * pitch + bar))}" height="36" stroke-width="${bar.toFixed(1)}">${Object.entries(bars).map(([k, d]) => (d ? `<path class="${k}" d="${d}"/>` : "")).join("")}</svg>`;
  if (box.dataset.v !== html) { box.dataset.v = html; box.firstElementChild.innerHTML = html; }
}

// ---- free platforms: one strip instead of a row each ----
const busy = (w, at) => [...w.list, ...(lanes.get(w.key)?.list || [])].some((x) => { const p = phase(times(x), at); return p === "out" || (p !== "gone" && times(x).arr - at <= span() * MIN); });
/** Which platforms are free at this moment ("1,2,9"). */
const freeOf = (known, at) => known.filter((w) => !busy(w, at));
function drawFree(free) {
  const word = t(kind === "rail" ? "st.track" : "st.stop"), at = now();
  const html = free.map((w) => {
    const next = w.list.find((x) => !x.cancelled && phase(times(x), at) === "coming"), name = esc(trackText(w.platform)), time = next && hm(next.dep);
    const said = `<span class="sr">${esc(word)} ${name}, ${esc(t("st.free"))}${next ? `, ${esc(t("st.next", { time }))}` : ""}</span>`;
    return `<li>${next ? `<button type="button" data-free="${esc(w.platform)}">${said}<b aria-hidden="true">${name}</b><small aria-hidden="true">${time}</small></button>` : `<span>${said}<b aria-hidden="true">${name}</b></span>`}</li>`;
  }).join("");
  const box = el("free"), list = box.lastElementChild;
  box.hidden = !free.length;
  if (box.dataset.v === html) return;
  const had = list.contains(document.activeElement) && document.activeElement.dataset.free;
  box.dataset.v = html;
  list.innerHTML = html;
  if (had) (list.querySelector(`[data-free="${CSS.escape(had)}"]`) || el("pick")).focus({ preventScroll: true });
}

/** The result under your pointer: its train's lane lights up, the others step back. */
const sameTrain = (ride) => (x) => x.tripId === ride.tripId || (x.line === ride.line && Math.abs(Date.parse(x.dep) - Date.parse(ride.dep)) < 3 * MIN);
function light() {
  const fits = wished && sameTrain(wished);
  let any = false;
  for (const lane of lanes.values()) { const on = !!wished && !!guest && lane.list.some(fits); any ||= on; lane.li.classList.toggle("wish", on); }
  for (const b of el("free").querySelectorAll("[data-free]")) b.classList.toggle("wish", !!wished && !!guest && data.trains.some((x) => x.track === b.dataset.free && fits(x)));
  $("station").classList.toggle("wishing", any);
}

function draw() {
  if (!data) return message();
  put(el("stop"), short(data.stop) || t("st.title"));
  const soon = now() + span() * MIN, [all, open] = plan(), free = freeOf(all, now()), known = all.filter((w) => !free.includes(w));
  freeNow = free.map((w) => w.platform).join();
  const alone = open.length > 0 && !data.trains.some((x) => x.track && times(x).arr < soon), limit = alone ? 2 * FEW : FEW;
  // beside your results the trains of your results are never hidden behind "show all"
  const yours = guest ? state.trips.map((x) => x.legs.find((l) => !isWalk(l))).filter(Boolean).map(sameTrain) : [];
  const few = showAll ? open : open.filter((l, i) => i < limit || l.list.some((x) => yours.some((is) => is(x)))), wanted = new Set([...known, ...few].map((l) => l.key));
  for (const [key, lane] of lanes) if (!wanted.has(key)) { lane.li.remove(); lanes.delete(key); }
  // no train on the rails tells its platform: those trains come first, the free platforms below them
  if ($("station").classList.toggle("untracked", alone)) {
    if (el("open").nextElementSibling !== el("free")) el("open").after(el("free"));
  } else if (el("known").nextElementSibling !== el("free")) el("known").after(el("free"));
  drawLanes(el("known"), known);
  drawLanes(el("unknown"), few);
  drawFree(free);
  chart();
  light();
  el("open").hidden = !open.length;
  put(el("opent"), t(kind === "rail" ? "st.unknown" : "st.unknownRoad"));
  el("all").hidden = open.length <= (showAll ? limit : few.length);
  put(el("all"), showAll ? t("st.less") : t("st.all", { n: open.length }));
  quotes();
  ticker();
  message();
  startRails();
}
function message() {
  const empty = data && !data.trains.length;
  const text = failed ? (data ? t("st.asOf", { time: hm(data.checked) }) : failed) : empty ? t(kind === "rail" && !data.platforms.length ? "st.noneRail" : "st.none") : "";
  el("msg").hidden = !text;
  el("msg").classList.toggle("quiet", !failed);
  put(el("msg"), text);
  $("station").classList.toggle("nothing", !data?.trains.length);
}

// ---- loading ----
function where(fresh) {
  if (data?.id && !fresh) return { stopId: data.id };  // the same station again
  if (guest?.stopId) return { stopId: guest.stopId };
  if (chosen) return chosen;
  if (state.pos) { near = [state.pos.lat, state.pos.lon]; return { lat: near[0], lon: near[1] }; }
  return read("stationLast") || FIRST;
}
/** fresh: another station or another kind – the old picture fades until the new one is there. */
async function load(fresh = false, sameStation = false) {
  if (picking) return;                                 // a station you just typed in is on its way
  const mine = ++asking;
  loadedAt = Date.now();
  if (fresh) $("station").classList.add("loading");
  try {
    const answer = await stationServer({ ...where(fresh), kind });
    if (mine === asking) take(answer, fresh);
  } catch (e) {
    if (mine !== asking) return;
    const name = sameStation ? el("stop").textContent : t("st.title");
    if (fresh) { clear(); put(el("stop"), name); }     // never show the old trains under a new choice
    failed = why(e);
    if (fresh && !guest && e.status === 400) storage.set("stationLast", "null");  // an old id may be gone: start at Frankfurt next time
    message();
  } finally {
    if (mine === asking) $("station").classList.remove("loading");
  }
}
function take(answer, fresh) {
  if (fresh) clear();
  $("station").classList.remove("loading");
  data = answer;
  failed = "";
  loadedAt = Date.now();
  if (data.id && data.trains.length && kind === "rail" && !guest) storage.set("stationLast", JSON.stringify({ stopId: data.id }));
  draw();
}
function clear() {
  for (const lane of lanes.values()) lane.li.remove();
  lanes.clear();
  data = null; showAll = false; taped = "";
  el("open").hidden = el("ticker").hidden = el("chart").hidden = el("free").hidden = true;
  put(el("stop"), "");
}
function look() {
  if (!active()) { clearInterval(timer); timer = null; return; }
  timer ??= setInterval(look, 5000);
  startRails();
  if (Date.now() - loadedAt >= EVERY) load(!data);
}

// ---- the station of your search (computers: the big stage beside the results) ----
const press = () => $("station").querySelectorAll("[data-kind]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.kind === kind));
/** Beside the results the stage shows where these trips start; back home it is your own station again. */
function visit() {
  const legs = getView() === "results" && !isPhone() && !$("r-body").hidden ? state.trips.map((x) => x.legs.find((l) => !isWalk(l))).filter((l) => l?.fromStopId) : [];
  if (legs.length) {
    const first = legs.find((l) => !isRoad(l)) || legs[0], stopId = first.fromStopId, want = isRoad(first) || first.mode === "SUBWAY" ? "road" : "rail";
    if (guest?.from === stopId) return;
    left ??= { data, loadedAt, kind };
    guest = { from: stopId, stopId };
    kind = want;
  } else if (guest && getView() === "home") {
    const was = left;
    guest = left = wished = null;
    if (!was) return;                                  // you chose a station meanwhile: it stays
    kind = was.kind;
    press();
    if (was.data) { asking++; take(was.data, true); loadedAt = was.loadedAt; return look(); }
  } else return;
  press();
  load(true);
}

/** Stations you looked at or travelled from, one tap away. */
function recentStations() {
  const trips = (read("recent") || []).flatMap((r) => [r.from, r.to]).filter((p) => p?.kind === "station" && p.place)
    .map((p) => { const [lat, lon] = p.place.split(",").map(Number); return { name: p.name, ask: { lat, lon } }; });
  const seen = new Set([short(data?.stop)]);
  return [...(read("stations") || []), ...trips].filter((s) => s?.name && s.ask && !seen.has(short(s.name)) && seen.add(short(s.name))).slice(0, 5);
}
function remember(answer) {
  storage.set("stations", JSON.stringify([{ name: answer.stop, ask: { stopId: answer.id } }, ...(read("stations") || []).filter((s) => s.ask?.stopId !== answer.id)].slice(0, 5)));
}

function choose() {
  const recent = recentStations();
  const [lat, lon] = (data?.place || "").split(",").map(Number), around = state.pos || (data?.place ? { lat, lon } : null);
  let hints = null;                                    // the list under the box
  const pick = async (b, hit = null) => {
    if (b.dataset.pick === "near") {
      chosen = null;
      storage.set("station", "null");
      if (guest) { guest.stopId = null; left = null; }
      closeDialog();
      return load(true);
    }
    if (!hit && b.matches("form")) hit = hints.best();
    // a suggestion: exactly this stop; one without trains is shown with its buses and trams
    const known = hit ? { ask: hit.lat != null ? { lat: hit.lat, lon: hit.lon } : { name: hit.name } } : b.dataset.pick === "recent" && recent[+b.dataset.i];
    const name = $("st-name")?.value.trim(), go = b.matches("form") || hit ? $("st-go") : b, want = hit && !hit.rail ? "road" : kind;
    if (!name && !known) return;
    go.disabled = true;
    const mine = ++asking;                             // whatever is still loading no longer counts
    picking = true;
    try {
      const answer = await stationServer({ ...(known ? known.ask : { name }), kind: want });
      if (mine !== asking || !go.isConnected || !$("dialog").open) return; // closed meanwhile: you changed your mind
      if (want !== kind) { kind = want; storage.set("stationKind", kind); press(); }
      chosen = { stopId: answer.id };
      storage.set("station", JSON.stringify(chosen));
      remember(answer);
      if (guest) { guest.stopId = answer.id; left = null; } // your own choice also stays when you go back home
      closeDialog();
      take(answer, true);
    } catch (e) { if ($("st-err")) $("st-err").textContent = why(e); } finally {
      go.disabled = picking = false;
      if (!data || $("station").classList.contains("loading")) load(true); // the load this one had replaced
    }
  };
  openDialog(t("st.pick"), `<form class="ask1"><input id="st-name" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" role="combobox" aria-expanded="false" aria-controls="st-list" aria-autocomplete="list" placeholder="${esc(t("st.pickPh"))}" aria-label="${esc(t("st.pickPh"))}" required>
      <ul id="st-list" role="listbox" aria-label="${esc(t("st.pick"))}"></ul><p id="st-say" class="sr" role="status"></p><p id="st-err" class="late" role="alert"></p><button class="btn main" id="st-go">${esc(t("st.show"))}</button></form>
    <div id="st-others">${recent.length ? `<div class="chips">${recent.map((s, i) => `<button type="button" class="chip" data-pick="recent" data-i="${i}">${esc(short(s.name))}</button>`).join("")}</div>` : ""}
    ${state.pos ? `<div class="stack"><button type="button" class="btn" data-pick="near">${icon("pin", 20)}${esc(t("st.near"))}</button></div>` : ""}</div>`, (b) => pick(b));
  hints = suggestions($("st-name"), $("st-list"), {
    say: $("st-say"), pick: (hit) => pick($("st-go"), hit), near: () => around, none: true,
    // the distances are yours only if we know where you are; otherwise these are the stops around the station you look at
    mine: () => !!state.pos, head: () => (state.pos ? t("sg.near") : t("sg.around", { name: short(data?.stop) })),
    drawn: () => { if ($("st-others")) $("st-others").hidden = !!$("st-name").value.trim(); },
  });
  $("st-name").focus();
}

/** After a language change. */
export function renderStation() { frame(); draw(); }

/** On computers the station fills the big right side, on phones it sits in the home screen. */
function settle() {
  const home = isPhone() ? $("h-station") : $("stage");
  if ($("station").parentElement !== home) home.append($("station"));
  scale();
}

export function initStation() {
  frame();
  settle();
  matchMedia("(max-width:860px)").addEventListener("change", () => { settle(); draw(); look(); });
  $("station").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.id === "s-pick") return choose();
    if (b.id === "s-all") { showAll = !showAll; return draw(); }
    if (b.dataset.kind) {
      if (b.dataset.kind === kind) return;
      kind = b.dataset.kind;
      if (!guest) storage.set("stationKind", kind);
      press();
      return load(true, true);
    }
    const train = b.dataset.free ? data.trains.find((x) => x.track === b.dataset.free && !x.cancelled && phase(times(x)) === "coming") : lanes.get(b.dataset.lane)?.next;
    if (train && !train.cancelled) openVehicle({ ...train, from: data.stop, to: "" });
  });
  onRailTick((at) => {
    if (!active()) return;
    flip(el("clock"), hm(new Date(at).toISOString()));
    if (data && freeOf(plan()[0], at).map((w) => w.platform).join() !== freeNow) return draw(); // a platform got a train, or is free again
    for (const lane of lanes.values()) write(lane, at);
  });
  flip(el("clock"), hm(new Date(now()).toISOString()));
  onFix(() => { // the first position, or you moved to another station
    if (chosen || guest || !active() || (near && Date.now() - loadedAt < 60_000)) return; // in a train: not at every village
    if (!near || metersBetween(near, [state.pos.lat, state.pos.lon]) > 500) load(true);
  });
  onView(() => { visit(); look(); });
  new MutationObserver(visit).observe($("r-list"), { childList: true }); // new results: their station
  document.addEventListener("result-focus", (e) => { wished = e.detail; light(); });
  document.addEventListener("visibilitychange", look);
  addEventListener("online", () => { if (failed && active()) load(!data); });
  load(true);
  look();
}
