// Which words of a question are places? "macfi darmsatd" -> McFit, Darmstadt. Knows towns, the stops around you and around
// the towns named, shops with many branches and words like "Hbf" or "Flughafen", and forgives spelling mistakes. No AI.
//   POST /api/spots  { text, lat, lon }  -> { marks: [[start, end]], read: "McFit, Darmstadt" | null }: shown while you type
// understand.js uses the same to read questions without "nach", with typos or with two places.

import { geocode, findPlace, typos } from "./places.js";
import { stopsAround } from "./suggest.js";
import { memory } from "./memory.js";
import { UserError } from "./i18n.js";
import * as check from "./check.js";

const list = (x) => x.split(";").map((n) => n.trim()).filter(Boolean);
const TOWNS = list(`Aachen;Aalen;Ahlen;Alsfeld;Altenburg;Alzey;Amberg;Andernach;Ansbach;Apolda;Arnsberg;Arnstadt;Aschaffenburg;Aschersleben;Augsburg;Aurich;Babenhausen;Backnang;Bad Homburg;Bad Kreuznach;Bad Nauheim;Bad Vilbel;Baden-Baden;Bamberg;Bautzen;Bayreuth;Bensheim;Bergisch Gladbach;Berlin;Bernburg;Biberach;Bielefeld;Bingen;Bitburg;Böblingen;Bocholt;Bochum;Bonn;Bottrop;Brandenburg;Braunschweig;Bremen;Bremerhaven;Bruchsal;Buxtehude;Butzbach;Büttelborn;Castrop-Rauxel;Celle;Chemnitz;Coburg;Coesfeld;Cottbus;Crailsheim;Cuxhaven;Dachau;Darmstadt;Deggendorf;Delmenhorst;Dessau;Detmold;Dieburg;Dietzenbach;Dillenburg;Donaueschingen;Dormagen;Dorsten;Dortmund;Dreieich;Dresden;Duisburg;Düren;Düsseldorf;Eberswalde;Eisenach;Elmshorn;Emden;Erding;Erfurt;Erlangen;Eschborn;Eschweiler;Essen;Esslingen;Euskirchen;Flensburg;Flörsheim;Forchheim;Frankenthal;Frankfurt;Frechen;Freiberg;Freiburg;Freising;Freudenstadt;Friedberg;Friedrichshafen;Fulda;Fürth;Garmisch-Partenkirchen;Gelnhausen;Gelsenkirchen;Gera;Germersheim;Gießen;Gladbeck;Goslar;Gotha;Göppingen;Görlitz;Göttingen;Greifswald;Greven;Griesheim;Groß-Gerau;Groß-Umstadt;Gummersbach;Gütersloh;Hagen;Halberstadt;Halle;Hamburg;Hameln;Hamm;Hanau;Hannover;Heidelberg;Heidenheim;Heilbronn;Heppenheim;Herford;Herne;Herten;Hilden;Hildesheim;Hof;Hofheim;Höchst;Homburg;Hürth;Husum;Idar-Oberstein;Ingolstadt;Iserlohn;Itzehoe;Jena;Kaiserslautern;Karlsruhe;Karlstadt;Kassel;Kaufbeuren;Kelsterbach;Kempten;Kerpen;Kiel;Kleve;Koblenz;Köln;Königstein;Konstanz;Krefeld;Kronberg;Kulmbach;Lahr;Lampertheim;Landau;Landshut;Langen;Leipzig;Leer;Leverkusen;Limburg;Lindau;Lingen;Lippstadt;Lörrach;Lübeck;Lüdenscheid;Ludwigsburg;Ludwigshafen;Lüneburg;Lünen;Magdeburg;Mainz;Mannheim;Marburg;Marl;Meerbusch;Meißen;Memmingen;Menden;Merseburg;Michelstadt;Minden;Moers;Mönchengladbach;Mörfelden;Mörfelden-Walldorf;Mühlacker;Mühlhausen;Mülheim;München;Münster;Nauheim;Naumburg;Neubrandenburg;Neumünster;Neunkirchen;Neuss;Neustadt;Neu-Isenburg;Neuwied;Nordhausen;Nordhorn;Nürnberg;Nürtingen;Oberhausen;Oberursel;Offenbach;Offenburg;Oldenburg;Oranienburg;Osnabrück;Paderborn;Passau;Peine;Pforzheim;Pfungstadt;Pinneberg;Pirmasens;Pirna;Plauen;Potsdam;Radebeul;Rastatt;Ratingen;Ravensburg;Recklinghausen;Regensburg;Reinheim;Remscheid;Rendsburg;Reutlingen;Rheine;Riedstadt;Rodgau;Rosenheim;Rostock;Rödermark;Rüdesheim;Rüsselsheim;Saalfeld;Saarbrücken;Saarlouis;Salzgitter;Schwabach;Schwäbisch Gmünd;Schwäbisch Hall;Schwedt;Schweinfurt;Schwerin;Schwetzingen;Seligenstadt;Siegburg;Siegen;Sindelfingen;Singen;Sinsheim;Soest;Solingen;Speyer;Stade;Stendal;Stralsund;Straubing;Stuttgart;Suhl;Trebur;Trier;Troisdorf;Tübingen;Tuttlingen;Ulm;Unna;Velbert;Viernheim;Viersen;Villingen;Villingen-Schwenningen;Waiblingen;Weimar;Weinheim;Weiterstadt;Wesel;Wetzlar;Wiesbaden;Wiesloch;Wilhelmshaven;Witten;Wittenberg;Wolfenbüttel;Wolfsburg;Worms;Wuppertal;Würzburg;Zweibrücken;Zwickau`);
const SHOPS = list(`Action;Alnatura;Apollo Optik;Backwerk;Bauhaus;Burger King;C&A;CinemaxX;Cineplex;Clever Fit;Commerzbank;Decathlon;Deichmann;Denns;Depot;Deutsche Bank;Domino's;Douglas;Easy Fitness;Edeka;Ernsting's Family;Expert;Euronics;Fielmann;Fitness First;FitX;Fressnapf;Galeria;Globus;H&M;Hagebaumarkt;Hornbach;Hugendubel;IKEA;Jack & Jones;Jobcenter;JYSK;KFC;Kaufland;Kinopolis;Lidl;Aldi;McDonald's;McFit;MediaMarkt;Müller;Netto;New Yorker;Norma;Obi;Penny;Pizza Hut;Postbank;Primark;Real;Rewe;Rossmann;Roller;Saturn;Sparkasse;Starbucks;Subway;Tegut;Tedi;Thalia;TK Maxx;Toom;Vapiano;Volksbank;Woolworth;XXXLutz;Zara;Zeeman`);
const KINDS = list(`Hbf;Hauptbahnhof;Bahnhof;Flughafen;Airport;Krankenhaus;Klinikum;Uniklinik;Universität;Hochschule;Apotheke;Rathaus;Schloss;Schwimmbad;Hallenbad;Supermarkt;Bibliothek;Stadion;Friedhof;Marktplatz;Messe;Museum;Theater;Ausländerbehörde;Bürgeramt;Finanzamt;Arbeitsamt;Einkaufszentrum;Baumarkt;Friseur;Moschee;Kirche;Tierpark`);
const HBF = /^(hbf|hauptbahnhof)$/i;

const flat = (x) => x.toLowerCase().replace(/['’`´]/g, "").replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/str\.?(?![a-z])/g, "strasse").replace(/&/g, " ");
const parts = (x) => flat(x).split(/[^a-z0-9]+/).filter(Boolean);
/** Something to compare with. "Köln" is there twice: as "koln" and as "koeln". called: its shorter name. */
function entry(name, kind, { called = name, ...more } = {}) {
  const spelled = called.replace(/[äöü]/gi, (c) => ({ ä: "ae", ö: "oe", ü: "ue" })[c.toLowerCase()]);
  return [...new Set([called, spelled])].map((n) => { const words = parts(n); return { ...more, name, kind, words, key: words.join("") }; });
}
const FIXED = [...TOWNS.flatMap((n) => entry(n, "town")), ...SHOPS.flatMap((n) => entry(n, "shop")), ...KINDS.flatMap((n) => entry(n, "kind"))];

/** Mistakes allowed in a word of this length. */
const allowed = (n) => (n < 4 ? 0 : n < 7 ? 1 : n < 12 ? 2 : 3);
const sorted = (x) => [...x].sort().join("");
/** How many mistakes turn the typed word into this one? null: it's another word. */
let seen = new Map(); // of this text: "darmstadt" is in the names of 300 stops
function mistakes(typed, word) {
  if (typed === word) return 0;
  const key = `${typed} ${word}`;
  if (!seen.has(key)) seen.set(key, count(typed, word));
  return seen.get(key);
}
function count(typed, word) {
  const most = allowed(Math.max(typed.length, word.length));
  if (!most || /\d/.test(typed + word) || Math.abs(typed.length - word.length) > most) return null;
  if (word.length === 4 || typed.length === 4) { if (typed.length === 4 && word.length === 4 ? sorted(typed) !== sorted(word) || typed[0] !== word[0] : Math.min(typed.length, word.length) < 4 || typed[0] !== word[0]) return null; } // "ikae", but "mainz" is not "main"
  const n = typos(typed, word);
  return n > most || (typed[0] !== word[0] && n > 1) ? null : n;
}
/** The typed words against a place: word by word, or written apart or together ("luisen plaz"). */
function compare(words, e) {
  const key = words.join("");
  if (key === e.key) return 0;
  if (words.length === e.words.length) {
    let sum = 0;
    for (let i = 0; i < words.length; i++) { const n = mistakes(words[i], e.words[i]); if (n == null) return null; sum += n; }
    return sum;
  }
  if (Math.min(key.length, e.key.length) < 7 || Math.abs(words.length - e.words.length) > 1) return null;
  const n = mistakes(key, e.key);
  return n != null && n <= 2 ? n : null;
}

const TO = /^(to|nach|zum|zur|zu|nahc|ncah|nch|nac|ins?)$/i, FROM = /^(from|von|vom|ab|form|vno|fom)$/i;
const FILL = /^(ich|wir|i|we|im|will|wollen|möchte|moechte|muss|must|want|wanna|need|have|go|going|get|fahren|gehen|kommen|komme|bring|take|show|find|suche|brauche|mich|mir|me|us|uns|wie|how|do|can|bitte|please|jetzt|now|the|a|an|der|die|das|den|dem|and|und|in|bei|at|near|am|im|ok|hey|hi|hallo|hello|route|weg|way)$/i;

/** Only names, up to six words: no "to", no "from", no "I want". */
export const isBare = (text) => { const all = tokens(text); return all.length <= 6 && !/[,;:\n]/.test(text) && !all.some((x) => TO.test(x.raw) || FROM.test(x.raw) || FILL.test(x.raw)); };

/** Words of a short question that the AI left out without a trace: "xyzzy darmstadt" -> Darmstadt Hbf. A translated one left a new word. */
export function leftOut(text, names) {
  const typed = tokens(text).filter((x) => !FILL.test(x.raw)), got = names.filter(Boolean).flatMap(parts), like = (a, b) => a.startsWith(b) || b.startsWith(a) || typos(a, b) <= Math.max(1, Math.round(Math.max(a.length, b.length) * 0.4));
  if (!isBare(text) || got.some((w) => !/^(hbf|hauptbahnhof|bahnhof|main)$/.test(w) && !typed.some((x) => x.words.some((y) => like(w, y))))) return null;
  const lost = typed.filter((x) => x.words.join("").length > 3 && !x.words.some((y) => got.some((w) => like(w, y)))).map((x) => x.raw);
  return lost.length ? lost.join(" ") : null;
}

/** The words with their places in the text. */
const tokens = (text) => [...text.matchAll(/[\p{L}\d][\p{L}\d'’&.]*/gu)].map((m) => ({ raw: m[0], start: m.index, end: m.index + m[0].replace(/[.'’]+$/, "").length, words: parts(m[0]) }));

/**
 * The places in a text, in their order: [{ name, kind, start, end, wrong, guess, …stop }]. wrong: mistakes in it.
 * guess: so many for such a short word that another place may be meant ("macfi").
 */
export function placesIn(text, stops = []) {
  const all = tokens(text), known = [...FIXED, ...stops], found = [];
  seen = new Map();
  for (let a = 0; a < all.length; a++) {
    if (TO.test(all[a].raw) || FROM.test(all[a].raw) || FILL.test(all[a].raw)) continue;
    for (let b = a; b < Math.min(all.length, a + 5); b++) {
      if (TO.test(all[b].raw) || FROM.test(all[b].raw)) break;
      if (b > a && /[,;:\n]/.test(text.slice(all[b - 1].end, all[b].start))) break;
      if (FILL.test(all[b].raw)) continue;
      const words = all.slice(a, b + 1).flatMap((x) => x.words), n = words.join("").length;
      for (const e of known) {
        let wrong = compare(words, e), guess = false;
        if (wrong == null && e.kind === "shop" && words.length === 1 && n >= 5 && n <= 6 && e.key.length >= 5 && words[0][0] === e.key[0] && typos(words[0], e.key) === 2) { wrong = 2; guess = true; }
        if (wrong != null) found.push({ a, b, e, wrong, guess, score: n - wrong * 2 - (guess ? 2 : 0) + (e.kind === "town" ? 0.3 : 0) });
      }
    }
  }
  const out = [];
  for (const f of found.sort((x, y) => y.score - x.score || x.wrong - y.wrong)) if (!out.some((o) => f.a <= o.b && f.b >= o.a)) out.push(f);
  return out.sort((x, y) => x.a - y.a).map(({ a, b, e, wrong, guess }) => ({ ...e, a, b, start: all[a].start, end: all[b].end, wrong, guess, typed: text.slice(all[a].start, all[b].end) }));
}

/** "McFit Darmstadt" and "McFit in Darmstadt" are one place. */
function joined(spots, text) {
  const next = (last, s) => /^[\s,]*((in|im|bei|at|near)\s+)?$/i.test(text.slice(last.end, s.start));
  const out = [];
  for (const s of spots) {
    const last = out.at(-1), town = last && !last.town && next(last, s) && (last.kind === "town") !== (s.kind === "town") && !/station/.test(last.kind + s.kind) ? (s.kind === "town" ? [last, s] : [s, last]) : null;
    if (!town) { out.push({ ...s, said: s.name }); continue; }
    const [thing, city] = town, stop = thing.kind === "stop";
    if (stop && !thing.name.includes(city.name)) { out.push({ ...s, said: s.name }); continue; } // Luisenplatz of your town and "Mainz" are two places
    out[out.length - 1] = { ...thing, a: last.a, b: s.b, start: last.start, end: s.end, town: city.name, wrong: last.wrong + s.wrong, guess: last.guess || s.guess, typed: `${last.typed} ${s.typed}`,
      said: stop ? thing.name : thing.kind === "shop" ? `${thing.name}, ${city.name}` : HBF.test(thing.name) ? `${city.name} Hbf` : `${thing.name} ${city.name}` };
  }
  return out;
}

/**
 * What the question says if every word of it is a place, "from", "to" or small talk; else null (the AI's turn).
 * { from, to }: names. wrong: something is misspelled. two: nothing says which of the two is the start.
 * pair: "McFit" next to a stop may also be the McFit there.
 */
export function readPlaces(text, stops = []) {
  const all = tokens(text), spots = joined(placesIn(text, stops), text);
  if (!spots.length || spots.length > 2) return null;
  const inside = (i) => spots.some((s) => i >= s.a && i <= s.b), free = all.filter((_, i) => !inside(i));
  if (!free.every((x) => TO.test(x.raw) || FROM.test(x.raw) || FILL.test(x.raw))) return null;
  const role = (s) => { for (let i = s.a - 1; i >= 0 && !inside(i); i--) { if (FROM.test(all[i].raw)) return "from"; if (TO.test(all[i].raw) && !/^ins?$/i.test(all[i].raw)) return "to"; } return null; };
  const [x, y] = spots, rx = role(x), ry = y && role(y), wrong = spots.some((s) => s.wrong);
  if (!y) return rx === "from" ? null : { from: null, to: x.said, wrong, plain: !rx };
  if ((rx === ry && rx) || (rx === "to" && !ry)) return null; // "to X to Y", "to X Y": the AI's turn
  if (rx === "from" || ry === "to") return { from: x.said, to: y.said, wrong, plain: !(rx && ry) };
  if (rx === "to" || ry === "from") return { from: y.said, to: x.said, wrong, plain: !(rx && ry) };
  const [thing, there] = [[x, y], [y, x]].find(([p, q]) => /shop|kind/.test(p.kind) && !p.town && /stop|station/.test(q.kind)) || [];
  return { from: x.said, to: y.said, wrong, plain: true, two: true, pair: thing ? { name: `${thing.said}, ${there.said}`, at: there.place || null } : null };
}

// ---- the stops to compare with ----
const middle = memory(24 * 60 * 60_000, 300);
const townAt = (name) => middle(name, async () => { const p = (await geocode(`${name} Hbf`, { type: "STOP" }))[0] || (await geocode(name))[0]; return p ? [p.lat, p.lon] : null; });
const ready = memory(60 * 60_000, 60);
/** The stops around a point, also under their name without the town ("Darmstadt Luisenplatz" -> "Luisenplatz"). */
const entriesAround = (lat, lon) => ready(`${lat.toFixed(2)},${lon.toFixed(2)}`, async () => {
  const stops = await stopsAround(lat, lon), count = new Map();
  for (const s of stops) { const w = s.name.split(/[ ,]/)[0]; count.set(w, (count.get(w) || 0) + 1); }
  return stops.flatMap((s) => {
    const o = { place: `${s.lat},${s.lon}` }, first = s.name.split(/[ ,]/)[0], rest = s.name.slice(first.length).replace(/^[\s,-]+/, "");
    const short = count.get(first) >= 4 && flat(rest).replace(/[^a-z]/g, "").length >= 5 && !KINDS.some((k) => flat(k) === flat(rest)) ? entry(s.name, "stop", { ...o, called: rest }) : [];
    return [...entry(s.name, HBF.test(rest) ? "station" : "stop", o), ...short];
  });
});
/** Everything worth comparing this text with: around you, and around the towns in it. */
export async function stopsFor(text, here) {
  const towns = [...new Set(placesIn(text).filter((s) => s.kind === "town" && !s.guess).map((s) => s.name))].slice(0, 2);
  const at = [here && [here.lat, here.lon], ...(await Promise.all(towns.map((n) => townAt(n).catch(() => null))))].filter(Boolean);
  return (await Promise.all(at.map(([lat, lon]) => entriesAround(lat, lon).catch(() => [])))).flat();
}

/** "Alsbach" is no misspelled "Ansbach": there is a place with exactly this name. */
const exists = (name) => findPlace(name.trim(), { exact: true }).then(() => true, (e) => !(e instanceof UserError)); // no answer: better say nothing
/** readPlaces with the stops around, but a real place keeps its name, however close it is to another one. */
export async function readAround(text, here) {
  const stops = await stopsFor(text, here), wrong = joined(placesIn(text, stops), text).filter((s) => s.wrong);
  const real = (await Promise.all(wrong.map(async (s) => ((await exists(s.typed)) ? s : null)))).filter(Boolean), q = readPlaces(text, stops);
  if (q) for (const s of real) for (const end of ["from", "to"]) if (q[end] === s.said) q[end] = s.typed;
  return q;
}
/** The name of a place without its spelling mistakes, or null if there are none (or it isn't one we know). */
export async function corrected(name, here) {
  const q = readPlaces(name, await stopsFor(name, here));
  return q && q.wrong && !q.from ? q.to : null;
}
/** The places in a question nobody understood, to choose from: "engale darmsatd hbf" -> ["Darmstadt Hbf"]. */
export const mentioned = async (text, here) => [...new Set(joined(placesIn(text, await stopsFor(text, here)), text).filter((s) => !s.guess).map((s) => s.said))].slice(0, 3);

export async function handleSpots(body) {
  const text = String(body.text || "").slice(0, 200); // not trimmed: the marks count its letters
  if (text.trim().length < 3) return { marks: [], read: null };
  const stops = await stopsFor(text, check.position(body)), q = readPlaces(text, stops);
  let right = q && q.wrong && !q.two && !q.from && !(await exists(text)) ? q.to : null;
  if (!q && isBare(text)) { // "engale darmsatd hbf": one misspelled place among words nobody knows
    const [one, more] = joined(placesIn(text, stops), text);
    if (one?.wrong && !one.guess && !more && one.typed.length > 5 && !(await exists(one.typed))) right = one.said;
  }
  return { marks: joined(placesIn(text, stops), text).filter((s) => !s.guess || right).map((s) => [s.start, s.end]), read: right };
}
