// Languages: German (default) and English. Every text the page shows comes from here.
//
//   t("key", { n: 3 })     -> text in the current language
//   data-i18n="key"        -> in index.html: the element's text is set from here (also -html, -ph, -aria)
//
// A value can be a string with {placeholders} or a function (for plurals).

const LANGS = ["de", "en"];
const plural = (one, many) => ({ n }) => (n === 1 ? one : many).replace("{n}", n);

const TEXT = {
  de: {
    // page
    "q.ph": "Wohin möchtest du?",
    "q.mic": "Frage sprechen",
    "q.clear": "Text löschen",
    "q.go": "Verbindungen suchen",
    "tg.fastest": "⚡ Schnellste",
    "tg.fewest": "Wenigste Umstiege",
    "empty.title": "Sag einfach, wohin.<br>Wir bringen dich hin.",
    "empty.text": "Schreib oder sprich so, wie du es einem Freund sagen würdest. Tippfehler sind egal. Du bekommst jeden Zug, jedes Gleis, die richtige Straßenseite und jeden Umstieg – Schritt für Schritt.",
    "opts.aria": "Verbindungen",
    "guide.btn": "Führ mich",
    "footer": "Alle Zeiten in deutscher Zeit. Karte © OpenStreetMap-Mitwirkende.",
    "map.aria": "Karte",
    "map.whole": "Ganze Route",
    "toast.ok": "OK",
    "toast.new": "Andere Verbindung finden",
    "guide.aria": "Schritt-für-Schritt-Anleitung",
    "guide.close": "Anleitung schließen",
    "guide.back": "Zurück",
    "guide.next": "Weiter",
    "guide.done": "Fertig",
    "lang.aria": "Sprache",
    "install.btn": "+ App",
    "install.aria": "Als App installieren",
    "switch.btn": "🔀 Anderes Fahrzeug genommen?",
    "veh.btn": "📍 Wo ist es gerade?",
    "veh.loading": "Suche Live-Position …",
    "veh.before": "Fährt noch nicht – Abfahrt ab {stop} um {time}",
    "veh.at": "Steht gerade in <b>{stop}</b> (Abfahrt {time})",
    "veh.between": "Zwischen {a} und <b>{b}</b> (an {time})",
    "veh.done": "Angekommen in {stop} um {time}",
    "veh.late": "+{n} min",
    "veh.onTime": "pünktlich",
    "veh.updated": "Live · Verspätungen vor {s} s geprüft",
    "veh.planned": "Keine Live-Daten – Position nach Fahrplan.",
    "veh.note": "Position berechnet aus den Live-Fahrzeiten, kein GPS.",
    "veh.close": "Schließen",
    "switch.title": "In welches Fahrzeug bist du eingestiegen?",
    "switch.close": "Abbrechen",
    "switch.loading": "Abfahrten werden geladen…",
    "switch.hint": "tippe auf das, in dem du sitzt",
    "switch.ago": "vor {n} min",
    "switch.in": "in {n} min",
    "switch.planning": "Plane deine Route ab {line}…",
    "install.ios": "So installierst du TrainAsk als App: Tippe in Safari unten auf „Teilen“ (□↑) und dann auf „Zum Home-Bildschirm“.",
    "install.iosOther": "So installierst du TrainAsk als App: Tippe oben in der Adressleiste auf „Teilen“ (□↑) und dann auf „Zum Home-Bildschirm“. (Braucht iOS 16.4 oder neuer – sonst in Safari öffnen.)",

    // examples
    "ex.1": "nach München morgen um 9",
    "ex.1h": "Ganz normal fragen, jede Uhrzeit",
    "ex.2": "von Berlin Hbf nach Hamburg, wenig umsteigen",
    "ex.2h": "Sag, was dir wichtig ist",
    "ex.3": "zum Frankfurter Flughafen, Ankunft bis 18:00",
    "ex.3h": "Planen mit Ankunftszeit",

    // location
    "loc.finding": "Standort wird ermittelt…",
    "loc.off": "Standort aus: beginne mit „von …“",
    "loc.on": "Start an deinem aktuellen Standort",
    "loc.current": "Dein aktueller Standort",
    "loc.yours": "Dein Standort",

    // general
    "err.server": "Der Server hat nicht richtig geantwortet.",
    "err.refresh": "Aktualisierung fehlgeschlagen.",
    "err.generic": "Etwas ist schiefgelaufen.",
    "direct": "direkt",
    "changes": plural("{n} Umstieg", "{n} Umstiege"),
    "tomorrow": "morgen",

    // kinds of transport
    "kind.train": "Zug", "kind.S-Bahn": "S-Bahn", "kind.U-Bahn": "U-Bahn", "kind.tram": "Tram",
    "kind.bus": "Bus", "kind.ferry": "Fähre", "kind.walk": "Fußweg",
    "stop.platform": "Gleis", "stop.stop": "Steig",
    "vehicles.bus": "Busse", "vehicles.tram": "Trams",
    "level.under": "Ebene {n} (unterirdisch)", "level.street": "Straßenebene", "level.up": "Ebene {n} (oben)",
    "ontime": "pünktlich",

    // walking directions
    "dir.DEPART": "Los geht’s", "dir.CONTINUE": "Geradeaus", "dir.LEFT": "Links abbiegen", "dir.RIGHT": "Rechts abbiegen",
    "dir.SLIGHTLY_LEFT": "Links halten", "dir.SLIGHTLY_RIGHT": "Rechts halten", "dir.HARD_LEFT": "Scharf links abbiegen",
    "dir.HARD_RIGHT": "Scharf rechts abbiegen", "dir.UTURN_LEFT": "Umdrehen", "dir.UTURN_RIGHT": "Umdrehen",
    "dir.CIRCLE_CLOCKWISE": "Im Kreisverkehr weiter", "dir.CIRCLE_COUNTERCLOCKWISE": "Im Kreisverkehr weiter",
    "dir.ELEVATOR": "Aufzug nehmen", "dir.STAIRS": "Treppe nehmen", "dir.ESCALATOR": "Rolltreppe nehmen",
    "dir.FOLLOW_SIGNS": "Den Schildern folgen", "dir.other": "Weiter",

    // journey
    "walk.sub": "{n} min zu Fuß",
    "walk.subTo": "{n} min zu Fuß zu {to}",
    "walk.down": "nach unten auf {level}",
    "walk.up": "nach oben auf {level}",
    "walk.change": "Umsteigen in {kind} {line}",
    "walk.to": "Zu Fuß zu {to}",
    "walk.dest": "Zu Fuß zum Ziel",
    "walk.headFor": "Geh zu",
    "walk.side": "die Seite für {vehicles} Richtung",
    "walk.osm": "Fußweg ↗",
    "walk.showMap": "Auf Karte zeigen",
    "walk.steps": plural("{n} Wegschritt", "{n} Wegschritte"),
    "change.tight": "⏱ Knapper Umstieg: nur {n} min Puffer. Geh zügig und folge den Schildern.",
    "change.spare": "☕ {n} min Puffer bei diesem Umstieg.",
    "ride.changed": "Geändert von {track}!",
    "ride.roadSide": "Stell dich auf die Seite für {vehicles} <b>Richtung {to}</b>.{changed} Die Haltestelle gegenüber fährt in die andere Richtung.",
    "ride.board": "Einsteigen: {kind} <b>Richtung {to}</b>",
    "ride.cancelled": "Fällt aus",
    "ride.getOff": "Aussteigen in <b style=\"color:var(--ink)\">{to}</b> um {time}",
    "ride.where": "📍 Wo einsteigen",
    "ride.stops": plural("{n} Halt ▾", "{n} Halte ▾"),
    "head.early": "{n} min früher",
    "head.late": "{n} min zu spät",
    "head.by": "🎯 Ankunft bis {time}",
    "head.leaveArrive": "Abfahrt <b>{dep}</b> · Ankunft <b>{arr}</b>",
    "head.tap": "tippe auf einen Schritt, um ihn auf der Karte zu sehen",
    "arrived": "Du bist angekommen",
    "hint.board": "<b>Hier {line} einsteigen</b> · Richtung {to}",

    // guide
    "g.level": "Ebene", "g.pace": "Tempo", "g.tooLate": "Zu spät", "g.leaves": "Abfahrt", "g.arrive": "Ankunft",
    "g.board": "{line} Richtung {to} einsteigen",
    "g.from": "{time} ab {from}",
    "g.roadSide": "stell dich auf die Seite für {vehicles} Richtung {to}",
    "g.getOff": "In {to} aussteigen",
    "g.ride": "Fahren",
    "g.rideStops": "{n} Stationen fahren",
    "g.beforeLast": "vorletzter Halt: {name}",

    // options
    "cd.departed": "abgefahren",
    "cd.now": "fährt jetzt",
    "cd.in": "fährt in {n} min",
    "cd.at": "fährt {day}um {time}",
    "tag.late": "{n} min zu spät",
    "tag.early": "{n} min früher",
    "tag.ontime": "pünktlich",
    "tag.fastest": "Schnellste",
    "tag.fewest": "Wenigste Umstiege",

    // live
    "live.now": "Live · gerade geprüft",
    "live.s": "Live · vor {n} s geprüft",
    "live.min": "Live · vor {n} min geprüft",
    "live.finished": "Fahrt beendet",
    "live.cancelled": "{line} fällt aus.",
    "live.late": "{line} hat jetzt {n} min Verspätung – Abfahrt {time}.",
    "live.ontime": "{line} ist wieder pünktlich.",
    "live.track": "{line}: Gleiswechsel auf {track}",
    "live.trackWas": " (vorher {track})",
    "live.missed": "Den Umstieg in {line} schaffst du jetzt nicht mehr, auch nicht rennend.",
    "live.pace": "Für {line} jetzt: {pace} (ca. {kmh} km/h).",
    "live.gone": "Deine Verbindung hat sich geändert oder fällt aus.",
    "live.updated": "Aktualisiert {time}: {text}",
    "live.noOther": "Gerade keine andere Verbindung gefunden.",
    "live.newRoute": plural("Neue Route: {n} Verbindung ab jetzt.", "Neue Route: {n} Verbindungen ab jetzt."),

    // pace
    "pace.easy": "Gemütlich gehen", "pace.fast": "Zügig gehen", "pace.jog": "Joggen", "pace.run": "Rennen", "pace.no": "Nicht machbar",
    "pace.cant": "{line} ist zu Fuß nicht zu schaffen. Tippe auf „Andere Verbindung finden“ oder frag das Personal.",
    "pace.for": "{time} für {m} m",
    "pace.floors": plural(" + {n} Etage", " + {n} Etagen"),
    "pace.kmh": "ca. {kmh} km/h",
    "coach.ok": "✓ In deinem Tempo ({kmh} km/h) bist du {time} früher da",
    "coach.late": "⚠ In deinem Tempo bist du {time} zu spät – schneller!",
    "coach.tooLate": "Zu spät für {line}",
    "coach.go": "{pace}: {line}",
    "ntf.catch": "{line} um {time} ab {from}",
    "ntf.in": "Abfahrt in {n} min · noch ca. {m} m",
    "ntf.inOnly": "Abfahrt in {n} min",
    "ntf.leaveBy": "Los spätestens:",
    "ntf.walk": "🚶 gehen", "ntf.jog": "🏃 joggen", "ntf.run": "💨 rennen",
    "ntf.tooLate": "zu knapp – nächste Verbindung prüfen",
    "ntf.atStop": "Du bist an der Haltestelle ✓ · Abfahrt in {n} min",
    "ntf.onboard": "{line} → aussteigen {to} um {time}",
    "ntf.exitIn": "Noch {n} min bis zum Aussteigen",
    "ntf.exitNow": "🔔 Jetzt aussteigen: {to}",
    "ntf.missed": "{line} verpasst",
    "ntf.missedTap": "Tippe für eine neue Verbindung",
    "coach.left": "{m} m · noch {time}",
    "coach.onboard": "Du bist in {line}",
    "coach.next": "Nächster Halt: {stop} · {time}",
    "coach.exitIn": "Aussteigen: {to} um {time} (in {n} min)",
    "coach.exitNow": "Nächster Halt: {to} – aussteigen!",
    "coach.atStop": "Du bist richtig für {line}",
    "coach.leavesIn": "fährt {time} · in {n} min",
    "coach.missed": "{line} verpasst",
    "coach.missedTap": "Tippe hier: neue Verbindung ab deinem Standort",
    "live.missedTrain": "Sieht so aus, als hättest du {line} verpasst. Neue Verbindung ab deinem Standort suchen?",

    // map
    "map.board": "{line} einsteigen",
    "map.start": "Start",
    "map.dest": "Ziel",
    "map.you": "Du bist hier",

    // understood
    "choose.title": "Welche Fahrt meinst du?",
    "choose.here": "Dein Standort",
    "choose.cancel": "Abbrechen",
    "und.label": "ICH HABE VERSTANDEN",
    "und.from": "Von", "und.to": "Nach",
    "und.soon": "Bald ankommen", "und.now": "Jetzt losfahren",
    "und.arriveBy": "Ankunft bis", "und.leaveAt": "Abfahrt ab",
    "und.fastest": "schnellste", "und.fewest": "wenigste Umstiege",
    "und.buffer": "{n} min Puffer",
    "und.lateOk": "auch bis zu {n} min später",
    "kindp.station": "Bahnhof", "kindp.address": "Adresse", "kindp.place": "Ort", "kindp.gps": "GPS",
  },

  en: {
    "q.ph": "Where do you want to go?",
    "q.mic": "Speak your question",
    "q.clear": "Clear text",
    "q.go": "Find trains",
    "tg.fastest": "⚡ Fastest",
    "tg.fewest": "Fewest changes",
    "empty.title": "Just say where.<br>We'll walk you there.",
    "empty.text": "Type or speak it like you'd tell a friend. Typos are fine. You get every train, platform, bus stop side and change, step by step.",
    "opts.aria": "Connections",
    "guide.btn": "Guide me",
    "footer": "Times shown in German time. Map © OpenStreetMap contributors.",
    "map.aria": "Map",
    "map.whole": "Whole route",
    "toast.ok": "OK",
    "toast.new": "Find another way",
    "guide.aria": "Step by step guide",
    "guide.close": "Close guide",
    "guide.back": "Back",
    "guide.next": "Next",
    "guide.done": "Done",
    "lang.aria": "Language",
    "install.btn": "+ App",
    "install.aria": "Install as an app",
    "switch.btn": "🔀 Took another {kind}?",
    "veh.btn": "📍 Where is it now?",
    "veh.loading": "Finding live position …",
    "veh.before": "Not running yet – leaves {stop} at {time}",
    "veh.at": "Standing at <b>{stop}</b> (leaves {time})",
    "veh.between": "Between {a} and <b>{b}</b> (arrives {time})",
    "veh.done": "Arrived at {stop} at {time}",
    "veh.late": "+{n} min",
    "veh.onTime": "on time",
    "veh.updated": "Live · delays checked {s} s ago",
    "veh.planned": "No live data – position from the timetable.",
    "veh.note": "Position worked out from live times, not GPS.",
    "veh.close": "Close",
    "switch.title": "Which one did you get on?",
    "switch.close": "Cancel",
    "switch.loading": "Loading departures…",
    "switch.hint": "tap the one you're on",
    "switch.ago": "{n} min ago",
    "switch.in": "in {n} min",
    "switch.planning": "Planning your route from the {line}…",
    "install.ios": "To install TrainAsk as an app: in Safari, tap “Share” (□↑) at the bottom, then “Add to Home Screen”.",
    "install.iosOther": "To install TrainAsk as an app: tap “Share” (□↑) in the address bar at the top, then “Add to Home Screen”. (Needs iOS 16.4 or newer – otherwise open it in Safari.)",

    "ex.1": "to Munich tomorrow at 9",
    "ex.1h": "Plain language, any time",
    "ex.2": "from Berlin Hbf to Hamburg, fewest changes",
    "ex.2h": "Tell it what you prefer",
    "ex.3": "to Frankfurt airport, arrive by 18:00",
    "ex.3h": "Arrive-by planning",

    "loc.finding": "Finding your location…",
    "loc.off": "Location off: start with \"from …\"",
    "loc.on": "Starting from your current location",
    "loc.current": "Your current location",
    "loc.yours": "Your location",

    "err.server": "The server didn't answer properly.",
    "err.refresh": "Couldn't refresh.",
    "err.generic": "Something went wrong.",
    "direct": "direct",
    "changes": plural("{n} change", "{n} changes"),
    "tomorrow": "tomorrow",

    "kind.train": "train", "kind.S-Bahn": "S-Bahn", "kind.U-Bahn": "U-Bahn", "kind.tram": "tram",
    "kind.bus": "bus", "kind.ferry": "ferry", "kind.walk": "walk",
    "stop.platform": "Platform", "stop.stop": "Stop",
    "vehicles.bus": "buses", "vehicles.tram": "trams",
    "level.under": "level {n} (underground)", "level.street": "street level", "level.up": "level {n} (upstairs)",
    "ontime": "on time",

    "dir.DEPART": "Start", "dir.CONTINUE": "Go straight", "dir.LEFT": "Turn left", "dir.RIGHT": "Turn right",
    "dir.SLIGHTLY_LEFT": "Keep left", "dir.SLIGHTLY_RIGHT": "Keep right", "dir.HARD_LEFT": "Turn sharp left",
    "dir.HARD_RIGHT": "Turn sharp right", "dir.UTURN_LEFT": "Turn around", "dir.UTURN_RIGHT": "Turn around",
    "dir.CIRCLE_CLOCKWISE": "Go around", "dir.CIRCLE_COUNTERCLOCKWISE": "Go around",
    "dir.ELEVATOR": "Take the lift", "dir.STAIRS": "Take the stairs", "dir.ESCALATOR": "Take the escalator",
    "dir.FOLLOW_SIGNS": "Follow the signs", "dir.other": "Continue",

    "walk.sub": "Walk {n} min",
    "walk.subTo": "Walk {n} min to {to}",
    "walk.down": "go down to {level}",
    "walk.up": "go up to {level}",
    "walk.change": "Change to {kind} {line}",
    "walk.to": "Walk to {to}",
    "walk.dest": "Walk to your destination",
    "walk.headFor": "Head for",
    "walk.side": "the side for {vehicles} towards",
    "walk.osm": "Walking route ↗",
    "walk.showMap": "Show on map",
    "walk.steps": plural("{n} direction", "{n} directions"),
    "change.tight": "⏱ Tight change: only {n} min spare. Walk fast and follow the signs.",
    "change.spare": "☕ {n} min to spare at this change.",
    "ride.changed": "Changed from {track}!",
    "ride.roadSide": "Stand on the side for {vehicles} going <b>towards {to}</b>.{changed} The stop across the street goes the other way.",
    "ride.board": "Board the {kind} <b>towards {to}</b>",
    "ride.cancelled": "Cancelled",
    "ride.getOff": "Get off at <b style=\"color:var(--ink)\">{to}</b> at {time}",
    "ride.where": "📍 Where to board",
    "ride.stops": plural("{n} stop ▾", "{n} stops ▾"),
    "head.early": "{n} min early",
    "head.late": "{n} min late",
    "head.by": "🎯 Be there by {time}",
    "head.leaveArrive": "Leave <b>{dep}</b> · arrive <b>{arr}</b>",
    "head.tap": "tap any step to see it on the map",
    "arrived": "You've arrived",
    "hint.board": "<b>Board {line} here</b> · towards {to}",

    "g.level": "Level", "g.pace": "Pace", "g.tooLate": "Too late", "g.leaves": "Leaves", "g.arrive": "Arrive",
    "g.board": "Board {line} towards {to}",
    "g.from": "{time} from {from}",
    "g.roadSide": "stand on the side for {vehicles} towards {to}",
    "g.getOff": "Get off at {to}",
    "g.ride": "Ride",
    "g.rideStops": "Ride {n} stops",
    "g.beforeLast": "next to last: {name}",

    "cd.departed": "departed",
    "cd.now": "leaves now",
    "cd.in": "leaves in {n} min",
    "cd.at": "leaves {day}at {time}",
    "tag.late": "{n} min late",
    "tag.early": "{n} min early",
    "tag.ontime": "on time",
    "tag.fastest": "Fastest",
    "tag.fewest": "Fewest changes",

    "live.now": "Live · checked just now",
    "live.s": "Live · checked {n} s ago",
    "live.min": "Live · checked {n} min ago",
    "live.finished": "Trip finished",
    "live.cancelled": "{line} is cancelled.",
    "live.late": "{line} is now {n} min late – leaves {time}.",
    "live.ontime": "{line} is back on time.",
    "live.track": "{line}: platform changed to {track}",
    "live.trackWas": " (was {track})",
    "live.missed": "You can't make your change to {line} now, even running.",
    "live.pace": "To catch the {line} you now need to: {pace} (about {kmh} km/h).",
    "live.gone": "Your connection has changed or was cancelled.",
    "live.updated": "Updated {time}: {text}",
    "live.noOther": "No other connection found right now.",
    "live.newRoute": plural("New route: {n} option leaving now.", "New route: {n} options leaving now."),

    "pace.easy": "Easy walk", "pace.fast": "Walk fast", "pace.jog": "Jog", "pace.run": "Run", "pace.no": "Not possible",
    "pace.cant": "You can't make the {line} on foot. Tap \"Find another way\" or ask staff.",
    "pace.for": "{time} for {m} m",
    "pace.floors": plural(" + {n} floor", " + {n} floors"),
    "pace.kmh": "about {kmh} km/h",
    "coach.ok": "✓ At your pace ({kmh} km/h) you arrive {time} early",
    "coach.late": "⚠ At your pace you're {time} late – speed up!",
    "coach.tooLate": "Too late for {line}",
    "coach.go": "{pace} to {line}",
    "ntf.catch": "{line} at {time} from {from}",
    "ntf.in": "Leaves in {n} min · about {m} m to go",
    "ntf.inOnly": "Leaves in {n} min",
    "ntf.leaveBy": "Leave by:",
    "ntf.walk": "🚶 walk", "ntf.jog": "🏃 jog", "ntf.run": "💨 run",
    "ntf.tooLate": "too tight – check the next connection",
    "ntf.atStop": "You're at the stop ✓ · leaves in {n} min",
    "ntf.onboard": "{line} → get off at {to} at {time}",
    "ntf.exitIn": "{n} min until you get off",
    "ntf.exitNow": "🔔 Get off now: {to}",
    "ntf.missed": "Missed the {line}",
    "ntf.missedTap": "Tap for a new connection",
    "coach.left": "{m} m · {time} left",
    "coach.onboard": "You're on the {line}",
    "coach.next": "Next stop: {stop} · {time}",
    "coach.exitIn": "Get off at {to} at {time} (in {n} min)",
    "coach.exitNow": "Next stop: {to} – get off!",
    "coach.atStop": "You're in the right place for {line}",
    "coach.leavesIn": "leaves {time} · in {n} min",
    "coach.missed": "You missed the {line}",
    "coach.missedTap": "Tap here for a new connection from where you are",
    "live.missedTrain": "Looks like you missed the {line}. Find a new connection from where you are?",

    "map.board": "Board {line}",
    "map.start": "Start",
    "map.dest": "Destination",
    "map.you": "You are here",

    "choose.title": "Which trip do you mean?",
    "choose.here": "Your location",
    "choose.cancel": "Cancel",
    "und.label": "I UNDERSTOOD",
    "und.from": "From", "und.to": "To",
    "und.soon": "Arrive soon", "und.now": "Leaving now",
    "und.arriveBy": "Arrive by", "und.leaveAt": "Leave at",
    "und.fastest": "fastest", "und.fewest": "fewest changes",
    "und.buffer": "{n} min buffer",
    "und.lateOk": "also showing up to {n} min late",
    "kindp.station": "station", "kindp.address": "address", "kindp.place": "place", "kindp.gps": "GPS",
  },
};

function load() {
  try {
    const saved = localStorage.getItem("lang");
    if (LANGS.includes(saved)) return saved;
  } catch { /* storage blocked */ }
  return "de"; // German first
}

let current = load();
const listeners = [];

export const getLang = () => current;
/** Locale for dates: "de-DE" or "en-GB". */
export const locale = () => (current === "de" ? "de-DE" : "en-GB");

/** Text for `key` in the current language. */
export function t(key, vars = {}) {
  const value = TEXT[current][key] ?? TEXT.en[key] ?? key;
  if (typeof value === "function") return value(vars);
  return value.replace(/\{(\w+)\}/g, (m, name) => (vars[name] ?? m));
}

/** Fill in the fixed texts of the page (elements with data-i18n…). */
export function applyStatic(root = document) {
  document.documentElement.lang = current;
  root.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll("[data-i18n-html]").forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  root.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  root.querySelectorAll("[data-i18n-aria]").forEach((el) => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
  root.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.lang === current));
}

/** Run `fn` whenever the language changes (to redraw what's on screen). */
export const onLangChange = (fn) => listeners.push(fn);

export function setLang(lang) {
  if (!LANGS.includes(lang) || lang === current) return;
  current = lang;
  try { localStorage.setItem("lang", lang); } catch { /* ignore */ }
  applyStatic();
  listeners.forEach((fn) => fn());
}

/** The DE | EN switch in the header. */
export function initLangSwitch() {
  applyStatic();
  document.querySelectorAll("[data-lang]").forEach((b) => b.addEventListener("click", () => setLang(b.dataset.lang)));
}
