<div align="center">

<a href="https://trainask.de"><img src="docs/hero.webp" alt="TrainAsk: say where, we'll get you there" width="100%"></a>

<br>

[![Try it live](https://img.shields.io/badge/Try_it_live-trainask.de-ffcc33?style=for-the-badge&labelColor=0a1c2a)](https://trainask.de)

![Node 18 or newer](https://img.shields.io/badge/Node-18%2B-1d5a73?style=flat-square) ![No packages](https://img.shields.io/badge/packages-none-1d5a73?style=flat-square) ![German and English](https://img.shields.io/badge/languages-DE_%7C_EN-1d5a73?style=flat-square) [![MIT License](https://img.shields.io/badge/license-MIT-1d5a73?style=flat-square)](LICENSE)

[Features](#features) · [Run it](#run-it-on-your-computer) · [Install the app](#install-it-on-your-phone) · [How it works](#how-it-works) · [Contribute](#contribute) · [Contact](#contact)

</div>

---

**TrainAsk is a public transport guide for Germany.** Write or say where you want to go, the way you'd tell a friend. Typos and mixed languages are fine:

> 💬 &nbsp;*"darmsatd hbf i want mcfit in pallas"*
>
> 🚆 &nbsp;**Darmstadt Hbf → McFit, Darmstadt**, with every connection, platform and live delay

<table>
  <tr>
    <td align="center" width="25%"><img src="docs/station.webp" alt="Live station: trains moving on their platforms" width="210"></td>
    <td align="center" width="25%"><img src="docs/results.webp" alt="Results: connections on a time line" width="210"></td>
    <td align="center" width="25%"><img src="docs/run.webp" alt="Run screen: how fast you have to run" width="210"></td>
    <td align="center" width="25%"><img src="docs/trip.webp" alt="Trip screen: three stops until you get off" width="210"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><b>See the station live</b><br><sub>Trains glide in and out of their platforms</sub></td>
    <td align="center" valign="top"><b>Pick a connection</b><br><sub>Delays, changes and when to leave</sub></td>
    <td align="center" valign="top"><b>Late? Run</b><br><sub>How fast, and whether you'll make it</sub></td>
    <td align="center" valign="top"><b>Ride relaxed</b><br><sub>How many stops until you get off</sub></td>
  </tr>
</table>

## Features

| What it does | How that helps you |
|---|---|
| 🔎 **Finds the exact place** | Shops, addresses, stations, "the airport" or "a pharmacy" near you. If it can't find something, it says so and offers similar places. |
| 🕘 **Understands wishes** | "Tomorrow at 9", "be there by 8", "in 20 minutes", "without ICE", "fewest changes", Deutschlandticket. |
| ⭐ **Remembers your route** | Pin the way you travel most: its next three departures are on the first screen, in the right direction. |
| 🚉 **Live station** | Every platform with its trains, or buses and trams. Type "lu" and matching stops near you appear. |
| 📍 **Knows where you are** | GPS, motion and the timetable tell walking, running, waiting and riding apart, even in a tunnel. If it isn't sure, it asks. |
| ❌ **Shows cancellations clearly** | Crossed out in red, with another way already loaded. |
| 🔄 **Checks every 30 seconds** | Delays, platform changes, and changes that no longer work. |
| 🧭 **Tells you where to stand** | Platform, stop sign, side of the street, floor in big stations. |
| ⏭️ **Knows plan B** | For a tight change you see beforehand how you get on if you miss it. |
| 🔤 **Forgives mistakes** | "macfi darmsatd" finds McFit in Darmstadt. Places light up while you type, and with two places it asks which trip you mean. |
| 🏃 **Catches the one you missed** | Missed the 8? If a bus gets to a later stop before the late 8 leaves there, it shows you, with the safe way on if it doesn't work. |
| ✂️ **Warns when a train is divided** | Some trains split on the way. If yours seems to, it tells you before you sit in the wrong part. |
| 🔔 **Stays quiet** | Notifications are off. Switch them on and you get only two: platform changed, and get off. |
| 😴 **Wakes you up** | Sound, voice or "Wake me" before your stop, while the app is open. |
| 🆘 **Helps when something goes wrong** | Where you are, a German sentence to show someone, and emergency numbers, even without internet. An hour late? It explains how to ask for money back. |

> [!TIP]
> Want to see a trip without leaving your desk? Open [trainask.de/?demo](https://trainask.de/?demo), search a trip, choose a connection and press **Play**.

## Run it on your computer

You need [Node.js](https://nodejs.org) 18 or newer. There is nothing else to install.

```bash
git clone https://github.com/deutsch-app/trainask.git
cd trainask
cp .env.example .env
node server.js
```

Then open **http://localhost:3000**.

For full sentences, get a [free Groq key](https://console.groq.com/keys) and put it in `.env` as `GROQ_API_KEY`. Without a key, simple questions like "from Berlin Hbf to Hamburg" still work.

> [!WARNING]
> Never commit `.env`: it holds your secret key. It is already in `.gitignore`.

<details>
<summary><b>All settings</b></summary>

<br>

| Setting | What it does |
|---|---|
| `GROQ_API_KEY` | AI that reads the questions (or use `ANTHROPIC_API_KEY`) |
| `MODEL` | AI model, for example `openai/gpt-oss-120b` |
| `USER_AGENT` | App name and contact email, required by Transitous |
| `ASK_LIMIT`, `REFRESH_LIMIT` | Questions and live updates per visitor per hour |
| `STATION_LIMIT`, `SUGGEST_LIMIT` | Live station and suggestions per visitor per hour |
| `TRANSITOUS_URL` | Route planner; use your own MOTIS server for heavy use |
| `CARTO_KEY` | Optional: CARTO map instead of the free OpenFreeMap |

</details>

<details>
<summary><b>Put it online for free</b></summary>

<br>

1. Push this repository to your GitHub account.
2. On [Render](https://render.com), choose **New → Blueprint** and pick the repository. `render.yaml` sets up the rest.
3. Enter your `GROQ_API_KEY` when Render asks. It is stored as a secret.

Other hosts that run Node.js work too. The start command is `node server.js`.

</details>

## Use your own AI key

Everyone on trainask.de shares one free AI allowance. When it is used up, you can go on with your own free key:

1. Open [console.groq.com/keys](https://console.groq.com/keys) and sign in.
2. Click **Create API Key**, enter a name and copy the key. It starts with `gsk_` and is shown only once.
3. In TrainAsk, scroll down to **About TrainAsk**, tap **Your own AI key**, paste it and save.

The key is saved only in your browser. It is sent with each question through the TrainAsk server to Groq, and the server never stores or prints it. You can remove it in the same place at any time.

## Install it on your phone

No app store needed. Open [trainask.de](https://trainask.de), then:

| Device | How |
|---|---|
| **Android** | Tap **Install app** at the top of the page |
| **iPhone, iPad** | In Safari, tap **Share**, then **Add to Home Screen** |
| **Computer** | In Chrome or Edge, click **Install app** |

## How it works

```mermaid
flowchart LR
    A["💬 Your question"] --> B{"Simple?"}
    B -- yes --> D["📍 Find the exact places"]
    B -- "no (about 1,100 tokens)" --> C["🤖 AI reads it"] --> D
    D --> E["🚆 Plan the route"]
    E --> F["📱 Guide you live"]
    F -- "every 30 s" --> F
```

The AI only reads questions. Times, platforms and delays always come from real timetable data.

<details>
<summary><b>What each file does</b></summary>

<br>

No frameworks and no build step: plain Node.js on the server, plain JavaScript in the browser.

```text
server.js                 starts the app
src/                      backend
  config.js               all settings (.env)
  http.js                 web server, page files, limit per visitor
  handlers.js             /api/ask (a question), /api/key (check a visitor's AI key), /api/refresh (live update)
  check.js                checks everything the page sends
  understand.js           reading a question: quick reader first (also days, times, wishes), AI only if needed, cache
  ai.js                   Groq / Claude calls, visitors' own keys, the (short) prompt, second model when busy
  dates.js                "monday 8 am" -> exact time, summer/winter time
  places.js               place search: typos, nearby places, Germany first, "Did you mean…"
  suggest.js              /api/suggest: station names while you type
  station.js              /api/station: platforms and trains of the next 30 minutes
  routing.js              route planner calls, trip shape, Deutschlandticket filter
  spots.js                /api/spots: which words are places? Typos, no "to", two places
  ahead.js                /api/ahead: which bus overtakes the ride you missed?
  split.js                /api/split: is this train divided on the way?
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
  css/app.css             general styles; home.css: first screen and search;
                          live.css: the trip; station.css: the station
  js/main.js              starts the page, runs a search (read this first)
  js/state.js             everything the page remembers
  js/i18n.js              page texts in German / English, DE | EN switch
  js/text-*.js            more page texts: home (search, first screen), trip, live
  js/pwa.js               "install as app" button, starts the service worker
  sw.js                   service worker: offline copy of the page (never of timetables)
  manifest.webmanifest    app name, colours, icons for the home screen
  js/views.js             the four screens (home, results, trip, live) and the back button
  js/search.js            search box, buttons, voice
  js/about.js             "About TrainAsk", your own AI key
  js/home.js              Home / Work, recent trips
  js/route.js             "My route": its next departures on the first screen
  js/start.js             "Where do you start?" when there is no location
  js/station.js           the live station
  js/rails.js, flip.js    moving trains, flipping numbers
  js/results.js           list of connections, cancelled ones crossed out
  js/journey.js           timeline of one trip
  js/ifmissed.js          "Missed it? Go on at …" for tight changes
  js/ahead.js             catch the ride you missed further on, live times in the list
  js/split.js             warning when a train is divided
  js/ride.js              the live screen: looks where you are every second
  js/board.js             what the big board says in each situation
  js/tracker.js           waiting, on board, get off …? (pure maths, tested)
  js/sensors.js           walking / running / riding from the motion sensor
  js/live.js              checks your trains every 30 s, finds another way
  js/onboard.js           "Which one are you on?"
  js/help.js, rights.js   help sheet; money back after a long delay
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

</details>

Changed something? Run `npm test`.

## Data and credits

| What | Where it comes from |
|---|---|
| **Routes and live data** | [Transitous](https://transitous.org), a community service built on [MOTIS](https://github.com/motis-project/motis). For open-source, non-commercial apps with light use. |
| **Maps** | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, style by [OpenFreeMap](https://openfreemap.org) © [OpenMapTiles](https://www.openmaptiles.org/), shown with [Leaflet](https://leafletjs.com) |
| **AI** | Groq or Anthropic Claude, only for reading questions |

> [!NOTE]
> Live delays appear only where the transport company publishes them, so always check the station displays too. TrainAsk is not affiliated with Deutsche Bahn or any other transport company.

## Contribute

TrainAsk is open source, and every bit of help makes it better:

- **Found a bug or have an idea?** Open an [issue](https://github.com/deutsch-app/trainask/issues/new). For a wrong result, include the sentence you typed.
- **Want to write code?** Fork the repository, make your change on a branch, run `npm test` and open a pull request. [What each file does](#how-it-works) is listed above.
- **Speak German or English?** All page texts are in `public/js/i18n.js` and `public/js/text-*.js`. Better wording is welcome too.

## Contact

Questions? Write to **[info@trainask.de](mailto:info@trainask.de)**.

<div align="center"><br><sub>Free and open source under the <a href="LICENSE">MIT License</a></sub></div>
