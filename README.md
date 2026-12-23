# TrainAsk

**Say where you want to go. TrainAsk walks you there.**

**Try it live:** [trainask.de](https://trainask.de/) 

**Contact:** [info@trainask.de](mailto:info@trainask.de)

TrainAsk is a public transport assistant for Germany. Type or speak a trip the way you'd tell a friend, typos included:

> "to Merck KGaA monday 8 am i have to reach there"

You get every connection with platforms, which side of the street to stand on, changes inside stations, live delays, and a map.

## Features

### Ask

- **Your own words, in any language.** "darmsatd hbf i want mcfit in pallas" finds Darmstadt Hbf → McFit in Pallaswiesenstraße. Typos and mixed languages are fine; the page itself is in German or English (DE | EN button). You can also speak.
- **The exact place.** Shops, streets with house numbers, stations, universities. "The airport", "main station" or "hospital" mean the one near you. If a place can't be found, TrainAsk says so and offers similar ones instead of sending you somewhere else.
- **Times and wishes.** "Tomorrow at 9", "arrive by Monday 8 am", "fewest changes", Deutschlandticket (regional trains only).
- **Your words, checked.** The top of the results shows how your question was read; "Wrong place?" offers alternatives.
- **Home, Work and recent trips** with one tap.

### The live station

- **Every platform is a track.** Trains glide in, stand there and leave as they do in real life; a free platform stays empty. Trains or buses and trams, with delays shown like prices on a stock board.
- **Any station.** Type a few letters ("lu") and the matching stops near you appear at once, larger stations further away a moment later.

### During the trip

- **The board.** One big display answers one question at a time: when do I leave, which platform, how many stops, get off now, what's next.
- **Knows where you are.** GPS, the motion sensor and the timetable together tell walking, running, waiting and riding apart, also in the front car, in tunnels and in late trains. When it isn't sure it asks instead of guessing.
- **Late? Run.** Shows how fast you have to go and whether you'll make it, from your real position.
- **"I'm already on board".** Recognises your vehicle from your movement (or pick it from the departures) and plans on from there.
- **Cancellations you can't miss.** Struck through and red in the results, the departures and the trip, with another way already loaded.
- **Live updates** every 30 seconds: delays, cancellations, platform changes and changes that no longer work.
- **Where to stand.** Platform and stop signs, the side of the street for buses, floor levels for changes in big stations.
- **Sound, voice and "Wake me"** for getting off, and a pocket mode that ignores accidental taps. Keep the app open for these.
- **Quiet by default.** Notifications are off. If you switch them on, there are only two: platform changed, and get off.
- **Backup and sharing.** "If you miss it: …" and a plain-text message with your arrival time.

### Everywhere

- **Install it as an app** on Android, iPhone and computers – no app store needed (see below).
- **Phone-first design.** One-handed, light and dark, works with screen readers.
- **Low AI use.** Simple questions need no AI and answers are cached. If the AI is busy, a second model answers; without any AI, simple questions still work.
- **Demo.** Open `/?demo`, search a trip and press Play to ride it at your desk (normal ride, missed train, tunnel, running).

## Run it on your computer

Requires **Node.js 18 or newer**. There are no packages to install.

```bash
git clone https://github.com/deutsch-app/trainask.git
cd trainask
cp .env.example .env      # then put your key in .env
node server.js            # open http://localhost:3000
```

Get a free AI key at https://console.groq.com/keys and set `GROQ_API_KEY` in `.env`. A Claude key (`ANTHROPIC_API_KEY`) works too. Without any key, simple questions like "from Berlin Hbf to Hamburg" still work.

## Put it online (free)

**Render** (https://render.com): push this repository to GitHub, then go to *New → Blueprint* and pick the repository. `render.yaml` sets everything up. Render asks for your `GROQ_API_KEY` and stores it as a secret. You get an `https://…onrender.com` address, so GPS and the microphone work on phones.

Other hosts that run Node.js (Railway, Fly.io, Koyeb) also work: the start command is `node server.js`, and the settings are the variables in `.env.example`.

## Install as an app (Android, iPhone, computer)

TrainAsk is a Progressive Web App: open the website once and add it to your home screen. It then opens full-screen with its own icon, like any other app, and updates itself whenever the site changes.

- **Android (Chrome):** tap **Install app** at the top of the page (or menu ⋮ → *Install app*).
- **iPhone / iPad:** in Safari tap *Share* (□↑) at the bottom; in Chrome, Edge or Firefox tap *Share* (□↑) in the address bar at the top (iOS 16.4 or newer). Then **Add to Home Screen**. The **Install app** button shows the right steps for the browser.
- **Computer (Chrome / Edge):** click **Install app**, or the install icon in the address bar.

Installing needs **HTTPS** (trainask.de and Render both have it; `localhost` works for testing). The files: `public/manifest.webmanifest` (name, colours, icons), `public/icons/`, `public/sw.js` (lets the page open offline; questions and live data always come fresh from the network) and `public/js/pwa.js` (the + App button).

## Settings (`.env`)

| Setting | What it does |
|---|---|
| `GROQ_API_KEY` | AI for understanding questions (or `ANTHROPIC_API_KEY`) |
| `MODEL` | AI model, e.g. `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b` |
| `USER_AGENT` | App name and contact email (**info@trainask.de**), required by Transitous |
| `ASK_LIMIT` / `REFRESH_LIMIT` | Questions and live updates per visitor per hour (protects your AI key) |
| `STATION_LIMIT` / `SUGGEST_LIMIT` | Live station and station suggestions per visitor per hour |
| `TRANSITOUS_URL` | Route planner. Point it at your own MOTIS server for heavy or commercial use |
| `CARTO_KEY` | Optional. The map uses [OpenFreeMap](https://openfreemap.org) by default (free, no key). Set this to use CARTO instead |

**Never commit `.env`.** It's in `.gitignore`.

## How the code is organised

No frameworks and no build step: plain Node.js on the server, plain JavaScript modules in the browser. Each file has one job.

```text
server.js                 starts the app
src/                      backend
  config.js               all settings (.env)
  http.js                 web server, page files, limit per visitor
  handlers.js             /api/ask (a question) and /api/refresh (live update)
  check.js                checks everything the page sends
  understand.js           reading a question: quick reader first, AI only if needed, cache
  ai.js                   Groq / Claude calls, the (short) prompt, second model when busy
  dates.js                "monday 8 am" -> exact time, summer/winter time
  places.js               place search: typos, nearby places, Germany first, "Did you mean…"
  suggest.js              /api/suggest: station names while you type
  station.js              /api/station: platforms and trains of the next 30 minutes
  routing.js              route planner calls, trip shape, Deutschlandticket filter
  cancelled.js            finds cancelled trains the route planner leaves out
  status.js               /api/status: is my train still running?
  detect.js               /api/detect: which train am I in?
  switch.js               "I took another one": departures and a new way from there
  vehicle.js              /api/vehicle: where is it now?
  memory.js               small cache
  summary.js              the recommendation sentence (no AI), German and English
  i18n.js                 server messages in German / English
public/                   what the browser shows
  index.html              page layout
  css/app.css             general styles; live.css: the trip; station.css: the station
  js/main.js              starts the page, runs a search (read this first)
  js/state.js             everything the page remembers
  js/i18n.js              all page texts in German / English, DE | EN switch
  js/pwa.js               "install as app" button, starts the service worker
  sw.js                   service worker: offline copy of the page (never of timetables)
  manifest.webmanifest    app name, colours, icons for the home screen
  js/views.js             the four screens (home, results, trip, live) and the back button
  js/search.js            search box, buttons, voice
  js/home.js              Home / Work, recent trips
  js/station.js           the live station
  js/rails.js, flip.js    moving trains, flipping numbers
  js/results.js           list of connections, cancelled ones crossed out
  js/journey.js           timeline of one trip
  js/ride.js              the live screen: looks where you are every second
  js/board.js             what the big board says in each situation
  js/tracker.js           waiting, on board, get off …? (pure maths, tested)
  js/sensors.js           walking / running / riding from the motion sensor
  js/live.js              checks your trains every 30 s, finds another way
  js/onboard.js           "Which one are you on?"
  js/vehicle.js, vehpos.js  "Where is it now?"
  js/map.js               map, route drawing, zooming
  js/pace.js, chase.js    walk / jog / run, and will you make it?
  js/run.js               the "run now" screen
  js/alerts.js, alarm.js  when to speak up; chime, voice, "Wake me"
  js/pocket.js            pocket mode
  js/location.js          GPS
  js/share.js             "Share arrival"
  js/notify.js            two notifications (platform changed, get off), only if switched on
  js/suggest.js           station suggestions while you type
  js/dialog.js, icons.js  panels and messages, SVG symbols
  js/clock.js, sim.js, demo.js  the demo rides
  js/transport.js         words and colours for trains, buses, walking
  js/api.js, js/util.js   server calls, small helpers
tests/                    automatic checks: npm test
```

**How one question flows:**

```text
search box -> main.js ask() -> POST /api/ask -> handlers.js
   understand.js (quick reader / AI / cache) -> places.js -> routing.js (Transitous) -> summary.js
-> page: results.js -> journey.js -> ride.js + board.js; live.js re-checks every 30 s (/api/status, no AI)
```

**Checking your changes:** run `npm test` (no install needed). The tests cover question reading, dates, place names, suggestions, the live station, trip tracking, alarms, notifications and the server.

## Data and credits

- **Routing and live data:** [Transitous](https://transitous.org), a community-run service built on [MOTIS](https://github.com/motis-project/motis), using open timetable data. Transitous is meant for **open-source, non-commercial** apps with light use. For heavy or commercial use, run your own MOTIS server.
- **Maps:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, map style by [OpenFreeMap](https://openfreemap.org) © [OpenMapTiles](https://www.openmaptiles.org/). Free, no key, commercial use allowed.
- **Map library:** [Leaflet](https://leafletjs.com).
- **AI:** Groq or Anthropic Claude, for understanding questions only.

Live delays and platform changes appear only where the transport company publishes real-time data. TrainAsk is not affiliated with Deutsche Bahn or any transport company. Always check station displays.

## Contact

For questions, feedback, bug reports, suggestions or contributions:

**Email:** [info@trainask.de](mailto:info@trainask.de)

## Contributing

Issues and pull requests are welcome. Ideas: saved trips, more languages, accessibility (step-free routes), offline mode.

## License

[MIT](LICENSE)
