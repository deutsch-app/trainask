# Map and device: status

`map/` = `web/src/features/map/`, `device/` = `web/src/features/device/`. Tests lie next to the files (78). S = station.md, P = plan.md, R = ride.md.

## Map
| Line | State |
|---|---|
| S132 P23 | changed because the libraries now come from npm and are loaded with `import()` when a map can be seen (`map/load.ts`); MapLibre 5.24.2 with the bridge 0.1.4 works, also in the minified build. Leaflet doesn't load: a sentence instead of the map (new texts `map.none`, `map.in`, `map.out`), tried again when the connection returns |
| S133 S134 | done `map/tripMap.ts`; the zoom buttons are now in the app's language and come and go when a phone is turned |
| S135 | done `map/style.ts` |
| S136 | done `map/tiles.ts`; bug fixed: the fallback without WebGL never worked, because MapLibre no longer has `supported()`. Grey OpenStreetMap now also comes when the vector map breaks, its style is missing or hangs (10 s), and a hanging `/config` counts as "no key" (4 s) |
| S137 | done `map/tiles.ts`; a fixed line, no HTML from the tile server is shown. Smaller on the big map: it covered the start on small phones |
| S138 | done by the foundation, `App.module.css`, `App.tsx` |
| S139 S141 S143 S145 P228 | done `map/route.ts`, `map/marks.ts` |
| S140 | done `map/connect.ts`, `map/route.ts`; a highlighted step now stays bright through live updates |
| S142 | done `map/route.ts`; bug fixed: cancelled rides stay at 50 %, tested |
| S146 P229 P230 | done `App.tsx` (foundation), `map/connect.ts` |
| S147 | done `map/connect.ts`; also if a step was tapped before the map was there |
| S148 P232 | done `map/look.ts` |
| S149 S150 | done `map/look.ts`, `map/tripMap.ts`; fitted again as well when a phone is turned past 860 px |
| S151 | done `map/marks.ts`, `map/tripMap.ts` |
| S152 P106 | changed because the map only exists with a trip, so there is nothing to centre |
| S153 S154 | done `map/connect.ts` (`goalOf`), `map/look.ts` (`follow`) |
| S155 P231 | done `map/tripMap.ts`; bug fixed: the zoom buttons didn't hold the map |
| S156 | done `map/focus.ts`, `map/connect.ts` |
| S157 | done `map/look.ts` |

There is one map for the whole page; `MapPanel` only moves it in and out. So there is always one WebGL context.

## Device
| Line | State |
|---|---|
| P100 R302 | done `device/location.ts`, but **nobody calls it at page start yet**: see below |
| P101 P102 P103 R303 | done as states in `stores/me`; the line itself is the search department's |
| P104 | with search |
| P105 R304 R305 R306 | done `device/location.ts` |
| P233 P234 | done `device/share.ts`; text and messages are with trip |
| R183 | done by the foundation, `stores/settings.ts` |
| R184 R188 R198 R199 | done `device/sound.ts` (tunes, voice, sound taken away and back); what rings when is in `ride/alarm.ts` |
| R185 R186 | `buzz` in `ui/toast.ts`; the patterns are in `ride/alarm.ts` |
| R187 R189 to R197 R200 | with ride and live: "wake me", loudness and switches moved there by agreement, so `device.ring()` is gone |
| R201 to R205 R207 R208 | done `device/notes.ts`. Changed: a notification the phone couldn't show may be tried again; old ones are also closed when the page is loaded anew |
| R206 | with server/PWA (`sw.ts`) |
| R310 to R314 | done `device/gait.ts` (old test cases ported unchanged), `device/motion.ts` |
| Wake lock | done `device/awake.ts`: comes back after the screen was off, let go if the trip ended meanwhile |

Also fixed: after a reload the first tap of a finger now allows sound (the old page listened only to `pointerdown`, which doesn't count as a tap for touch); motion samples no longer pile up in the practice mode.

## Interfaces added
- device: `locate`, `locationAllowed`, `onMovement`, `sleepSound`, `notesOn`, `fake.gps/fix/movement`; `chime(kind, volume)` says whether it sounded; `share` can say "cancelled". Refused without a tap = "failed" (offer it again), refused after a tap = "denied".
- map: `showLeg(li, "path" | "board")` for the engine (without it: a tap), `setMeIcon`, `showGuess`, `smallMap`, `travelIcon`.

## Needed from others
- **Main department, `main.tsx`: call `device.watchLocation()` once at the start.** Without it the position is only known after a tap or during a trip, and a question has no start.
- Foundation, `stores/me.ts`: `me.fix()` doesn't keep the newest point in the trail between two 10 s steps. `device` therefore writes the store itself; `me.fix()` should go, or use the rule of `longerTrail`.
- Server/PWA: `sw.ts` has to be registered, otherwise there are no notifications (`notify` answers false).

## Not checked
Never run on a real phone. The sound was only tried in headless Chrome; wake lock, share menu, notifications and motion sensor only with fakes. CARTO only with a made-up key. The small vehicle map shows no credit line, as before; the page footer has it.

**iPhone (Safari, and once installed on the home screen)**
1. "Start trip" asks for motion access; allow: walking and running show on the live screen; refuse: the trip goes on without it.
2. "Test the sound" with the silent switch on: it has to be heard. Then take a call during a trip: the next alarm sounds again.
3. Reload during a trip, tap anywhere once, wait for an alarm: it sounds. End a trip, tap "undo", test the sound again.
4. Voice on: the test speaks German or English like the app.
5. During a trip the screen stays on for 5 minutes; lock and unlock, then again.
6. Location: allow, refuse, allow again in the settings and tap the line.
7. Share opens the menu; closing it says nothing.
8. Map: pinch, drag (stays 20 s), big map with X and swipe back, notch and home bar cover nothing; leave the app for 10 minutes, come back: the map is still drawn.
9. Notifications: only in the installed app; platform change with the app in the background; a tap opens the app.

**Android (Chrome)**
1. The same as 2 to 8; plus vibration at get ready, get off and platform change.
2. Battery saver on: a trip starts although the screen can't be kept on.
3. Notifications: switch on, app in the background, get off: one notification, gone when you open the app. Refuse them: the sentence with the site settings appears.
4. An old or slow phone: does the map stay fluid? If the vector map can't run, it has to be the grey one.

The checker's second round (five faults fixed, tried in headless Chrome): nothing open except the first point of "Needed from others". A MapLibre file that hangs instead of failing has no time limit: the ground stays dark, the route is drawn.
