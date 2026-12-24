# Home, search, results, trip: feature checklist
Paths are below `public/` unless they start with `src/` or `tests/`. `[key]` = text key in `js/i18n.js`, `js/text-home.js`, `js/text-trip.js`, `js/text-live.js` (German and English both exist).

## App shell, language, screens
- P1 Four screens: home, results, trip, live; exactly one visible; `body[data-view]` names it `js/views.js:8`, `js/views.js:125`
- P2 Page starts in German; language is `localStorage.lang` = `"de"`/`"en"`, any other value or blocked storage = German; the browser's language is not used `js/i18n.js:865`
- P3 DE | EN switch in the home header (only there), group with a label, pressed state on the active one, each button has its own `lang` `index.html:54`, `js/i18n.js:894`
- P4 Switching language redraws everything at once without a new search: `<html lang>`, fixed texts, placeholders, aria labels, examples, home, about, results head/list/summary (both summaries came with the answer), trip, start question (typed text kept), live `js/main.js:195`, `js/i18n.js:888`, `js/start.js:75`
- P5 Unknown text key: falls back to English, then to the key itself `js/i18n.js:882`
- P6 Browser translation is off (`translate="no"`, notranslate meta): it mangles station names `index.html:2`
- P7 Dates use de-DE / en-GB; clock times are always written the German way ("08:15") in Europe/Berlin, whatever the phone's zone `js/util.js:16`, `js/i18n.js:878`
- P8 Durations: "25 min", "1 h 10 min" (also "3 h 0 min"); changes: "direct" / "1 change" / "n changes" `js/util.js:19`, `js/util.js:29`
- P9 Day label: nothing for today, "tomorrow", else "Mon 14 Dec", all by the German calendar day `js/util.js:32`
- P10 "Hauptbahnhof" is shown as "Hbf" in names `js/util.js:65`
- P11 Direction of a ride: the headsign; if that is only "Hauptbahnhof/Hbf/Bahnhof" without a town, the last stop, then your own stop, then the line name `js/util.js:68`
- P12 Two layouts, one breakpoint: up to 860 px phone (one column), from 861 px computer (panel left, min(27.5rem, 50vw), map or station right) `js/util.js:49`, `css/app.css:79`
- P13 Computers: right side shows the live station on home and results, the map on trip and live `css/station.css:190`
- P14 Phones: no map on home and results; the station is inside the home screen `css/app.css:67`, `css/station.css:161`
- P15 App-install button in the home header: hidden by default and when already installed; shown on `beforeinstallprompt` (opens the browser's dialog, then hides) or on iPhone/iPad (opens a panel with steps, different text for Chrome/Edge/Firefox on iOS); hides on `appinstalled` `js/pwa.js:21`
- P16 Service worker `/sw.js` is registered after load; failure is silent `js/pwa.js:17`
- P17 iPhone: after the keyboard closes the page scrolls back to the top (80 ms after focusout, unless another box has the focus) `js/main.js:212`
- P18 iPhone installed app: height 100vh instead of 100dvh, else an empty strip at the bottom `css/app.css:63`
- P19 Safe-area insets are respected in header, panel bottom, start bar, toast, dialog, map buttons `css/app.css:64`, `css/app.css:87`, `css/app.css:257`
- P20 Viewport: `viewport-fit=cover`, `interactive-widget=resizes-content` `index.html:6`
- P21 `?demo` in the URL loads the practice bar (scenario, speed); a restored live trip is skipped then `js/main.js:279`
- P22 On load a trip you were on comes first, then restored results/trip, else home `js/main.js:281`
- P23 The map library may fail to load: everything else still works `js/map.js:23`
- P24 Page clock is replaceable (demo): all "now" on these screens uses it `js/clock.js:6`
- P25 Dark theme only (`color-scheme: dark`, theme colour #07131f); fonts Barlow and Barlow Semi Condensed from Google Fonts, with system fallbacks `css/app.css:4`, `index.html:7`

## Back button, history, reload
- P26 One history entry per screen; the phone's back button goes home <- results <- trip <- live `js/views.js:29`, `tests/views.test.js:28`
- P27 History state shape: `{ view, n, base }` (n = entry number, base = number of the screen below open layers); the URL never changes `js/views.js:36`
- P28 Back first closes what lies on top (dialog, big map, vehicle popup) and changes no screen `js/views.js:71`, `tests/views.test.js:43`
- P29 Closed by its own button: its history step is removed too; browser "forward" onto that dead step returns at once `js/views.js:75`, `tests/views.test.js:55`
- P30 Close + new screen in one tap, two dialogs in a row or on top of each other, back twice quickly: the history stays right `tests/views.test.js:67`, `tests/views.test.js:91`, `tests/views.test.js:104`, `tests/views.test.js:117`
- P31 On-screen back button also closes all layers; a screen asked for meanwhile comes after it `js/views.js:65`, `tests/views.test.js:130`
- P32 Showing the screen that already lies directly below goes back a step instead of adding one `js/views.js:59`
- P33 `history.go` that never arrives: given up after 1000 ms `js/views.js:41`
- P34 Back button without history (fallback): live -> trip -> results -> home `js/views.js:146`
- P35 Going back/forward to a screen whose data is gone (live ended, no connections) shows home instead `js/views.js:149`, `js/views.js:153`
- P36 Reload on results or trip keeps that screen if its data can be restored; open dialogs are gone; otherwise home `js/views.js:95`, `tests/views.test.js:139`
- P37 `sessionStorage.results` = `{ at, answer: {de,en}, now: { lastText, picks, trips, cancelled, lastQuery, lastUnderstood, walk, sel } }` `js/main.js:141`
- P38 Restored only when younger than 10 minutes and complete; older or incomplete: only the question is put back in the box `js/main.js:145`
- P39 Written: when a search starts (so a reload brings this question, not the old results), after the answer, after live updates, on opening a trip, and on `pagehide` (not during a live trip) `js/main.js:69`, `js/main.js:119`, `js/main.js:184`, `js/main.js:282`
- P40 Storage full: the entry is removed rather than keeping something old `js/main.js:142`
- P41 Restored data that breaks while drawing: state is cleared and home is shown `js/main.js:164`
- P42 After a restored trip screen the live status is checked at once `js/main.js:163`
- P43 New screen: scrolled to the top; back to results: the old scroll position returns `js/views.js:134`, `js/views.js:137`
- P44 New screen gets the keyboard focus (section, tabindex -1, labelled), but not on the first load before anyone tapped `js/views.js:140`
- P45 For 350 ms after a screen change real taps are swallowed (second tap of a double tap) `js/views.js:158`
- P46 Screens slide in 16 px from the right, going back from the left, 0.22 s `js/views.js:129`, `css/app.css:50`
- P47 Results <-> trip: departure and arrival time fly from the tapped row to the trip head and back (260 ms); the rest only fades; not with reduced motion `js/main.js:259`, `css/app.css:56`
- P48 Back from a running trip to its plan: shows the plan as it is now (switched trains included), not the one you started with `js/main.js:250`

## Home: question box
- P49 Empty box placeholder "Where to?" (also its label); one line high, grows with the text to 150 px, then scrolls `index.html:61`, `js/search.js:56`, `css/app.css:129`
- P50 Height is measured again on window resize, when home is shown, and once web fonts are loaded; not while hidden `js/search.js:59`, `js/search.js:188`
- P51 Enter searches, Shift+Enter makes a new line, Enter during IME composition does nothing `js/search.js:194`
- P52 Search with an empty box only focuses it; no request `js/main.js:64`
- P53 Submitting takes the focus off the box (keyboard closes), hides the row and the suggestions `js/search.js:181`
- P54 X button: only while there is text; empties the box, forgets tapped stations, closes the list, focuses the box `js/search.js:58`, `js/search.js:192`
- P55 No spell check, no autocomplete, "search" key on phone keyboards `index.html:61`
- P56 The same question asked again keeps its chosen or typed start, unless a station was tapped for it now; the corrected destination is not kept `js/main.js:216`
- P57 "Resume" button at the top of home while a trip runs ([home.resume]); opens the live screen `js/home.js:58`, `js/main.js:274`

## Home: places light up, "did you mean"
- P58 Places in the question get a yellow marker behind the letters, misspelled ones too; asks `/api/spots` 300 ms after the last letter `js/search.js:77`
- P59 Not asked for under 3 letters, over 200 letters, or an unchanged text; sends `{ text, lat, lon }`; an answer for an older text is dropped; errors are silent `js/search.js:80`, `js/api.js:51`
- P60 Marks stay while you type on, as long as the text before and in them is unchanged and no letter/digit follows directly `js/search.js:70`
- P61 The light scrolls with the box and is hidden from screen readers `js/search.js:185`, `index.html:61`
- P62 iPhone Safari shifts text in the box by 3 px: marker layer has its own padding there `css/app.css:135`
- P63 Whole question is one misspelled place: row "Did you mean NAME?"; tap replaces the question with "to NAME " `js/search.js:86`, `js/search.js:186`
- P64 After choosing a destination: row "Search now / Or keep typing, e.g. tomorrow at 8 am"; tap searches `js/search.js:93`
- P65 That row disappears with the next letter, X or search; tapping it keeps the phone keyboard open `js/search.js:184`, `js/search.js:187`

## Station suggestions (home box and "Where do you start?")
- P66 Home list shows 4 stations, 3 when the window is under 700 px high (default elsewhere 6) `js/search.js:126`, `js/suggest.js:9`
- P67 Stops around you are loaded once per area (position rounded to 0.01°) and shared by all boxes on the page; empty answer (offline): tried again next time `js/suggest.js:47`
- P68 Local stops are filtered at every letter without a request; the server is asked from 2 letters on, 220 ms after the last one; older answers are dropped `js/suggest.js:112`
- P69 What still fits stays in the list while typing, so it does not blink `js/suggest.js:118`
- P70 Matching: every typed word starts a word of the name; ß/ss, umlauts and ae/oe/ue, strasse/str, Hauptbahnhof/Hbf are equal; from 4 letters on one mistake (missing, extra, wrong, swapped letter), never in the first letter `js/suggest.js:10`, `js/suggest.js:13`
- P71 Order: exact before misspelled, near before far (unknown distance counts as 20 km), rail has 0.5 km bonus `js/suggest.js:34`, `tests/home.test.js:57`
- P72 At most 4 local ones first, then far ones, then the rest, guesses last; a main station (Hbf) whose name begins with the letters goes to the top `js/suggest.js:80`
- P73 The same rail station under two names within 300 m is shown once `js/suggest.js:39`
- P74 Row: train or bus icon, name with the typed letters in bold, distance ("50 m" minimum, steps of 100 m, from 1 km "1.2 km" in the page's language) `js/suggest.js:88`
- P75 Which part of the question is being typed: after the last "nach/zum/zur/zu/to/von/ab/from", else the whole text `js/suggest.js:158`, `tests/home.test.js:14`
- P76 No list for: under 2 or over 40 letters, line breaks, times, days, wishes, "home/work" words, sentence openers ("I want", "how"), text ending in a preposition `js/suggest.js:151`
- P77 No list for what follows a station you already tapped `js/search.js:119`
- P78 Tapped destination: "to NAME" goes where you typed, cursor after it with a space, keyboard stays, no search yet (you may add a time) `js/search.js:112`, `js/search.js:100`
- P79 Tapped start only: "from NAME to " and you type on; "to X from ST" is turned into "from ST to X" (reads without the AI) `js/suggest.js:168`, `tests/home.test.js:24`
- P80 A bare word gets "nach"/"to" in the page's language `js/suggest.js:171`
- P81 A tapped station is sent as `fromPick`/`toPick` = `{ name, place: "lat,lon", kind: "station" }` only while the question still names exactly it in that role; with two destinations the destination pick is dropped `js/suggest.js:180`, `tests/home.test.js:32`
- P82 Built-in big stations come without coordinates and are sent by name only `js/search.js:115`
- P83 Arrow down/up move through the list and wrap around, Enter takes the marked row (instead of searching), first Escape closes only the list `js/suggest.js:128`
- P84 Screen readers: listbox/option, `aria-activedescendant`, `aria-selected`, "3 suggestions" announced politely; the start box is a combobox with `aria-expanded` `js/suggest.js:88`, `js/start.js:25`
- P85 Pressing a row never takes the focus from the box `js/suggest.js:138`
- P86 While the list is open: example chips are hidden; on phones it lies right under the box and covers the location row `css/home.css:15`
- P87 The list closes when home is left and when voice input starts `js/search.js:130`, `js/search.js:144`

## Home: voice input
- P88 Mic button only where the browser has speech recognition `js/search.js:134`
- P89 Listens in the page's language (de-DE / en-US), shows interim text in the box, pressed state while on `js/search.js:146`
- P90 Searches by itself after 2.5 s of silence or when tapped off, only if something was heard `js/search.js:151`, `js/search.js:161`
- P91 Blocked: toast [mic.blocked]; other error or failed start: toast [mic.none]; "no-speech" and "aborted" say nothing `js/search.js:167`

## Home: wishes and examples
- P92 "Fastest" and "Fewest changes" exclude each other, second tap switches off; not remembered `js/search.js:27`
- P93 "D-Ticket" (read out as "Deutschlandticket"): remembered in `localStorage.dticket` = `"1"`/`"0"` `js/search.js:35`
- P94 "More time": remembered in `localStorage.moretime` = `"1"`/`"0"`; sent as `moreTime: true` with every server call; longer changes, slower paces, never run `js/search.js:45`, `js/api.js:7`, `js/pace.js:19`
- P95 Changing a wish does not start a search `js/search.js:29`
- P96 Phones: wishes and examples open over the page on focus, tap or typing in the box; close on a tap outside, focus leaving, Escape (focus back to the box if it was inside), or another screen `js/home.js:84`
- P97 Phones, closed: wishes that are on stand beside the location as text ("Fastest · D-Ticket"); tap opens and focuses the first active one `js/home.js:50`, `js/home.js:88`
- P98 Computers: wishes and examples are always visible, no summary text `css/station.css:185`
- P99 Three example questions in the page's language; a tap fills the box and searches; hidden once there is a recent trip or a saved route `js/search.js:12`, `js/home.js:23`

## Home: location
- P100 Location is asked for on load (watchPosition, high accuracy, timeout 10 s, maximum age 5 s) `js/location.js:54`
- P101 Line under the box: "Finding your location" (page start and after a tap), "Starting from your current location" (green dot), "Turn on location" (underlined, tappable), "Your browser blocks the location. Type where you start.", "Location off: start with from …" (no geolocation) `js/location.js:21`, `js/location.js:61`
- P102 Tap asks again; once known or unsupported it is `aria-disabled` and does nothing `js/location.js:23`, `js/location.js:74`
- P103 The line follows a language switch `js/location.js:25`
- P104 Position goes along with a question as `lat`, `lon` and is the start if the question names none `js/main.js:75`
- P105 A reading worse than 300 m is ignored while one better than 150 m is under 90 s old `js/location.js:31`
- P106 First fix centres the map (zoom 14) only if no connections are shown `js/location.js:39`

## Home: Home / Work, recent, on board
- P107 Home and Work buttons: unsaved = dashed with "Add"; saved = address below, tap searches "to ADDRESS", pencil edits `js/home.js:16`, `js/home.js:72`
- P108 `localStorage.places` = `{ home?: string, work?: string }` (free text) `js/home.js:42`
- P109 Address panel: box prefilled and focused, street-address autofill; saving an empty box deletes it `js/home.js:38`
- P110 "take me home", "nach Hause", "zur Arbeit", "from work to home", "ins Büro" … become the saved addresses; names like "nach Hausen", "Home Depot", "nursing home Mainz" stay `js/suggest.js:186`, `tests/home.test.js:43`
- P111 Not saved yet: the address panel opens with an explanation and the question goes on after saving; an empty save stops there `js/main.js:66`, `js/home.js:40`
- P112 Recent: last 4 trips, newest first, each start+destination pair once; written after every successful search `js/home.js:26`
- P113 `localStorage.recent` = `[{ to: { name, place, kind }, from: { name, place, kind } | null }]`; from = null when it was your own position `js/home.js:29`
- P114 Tap on a recent one searches again with exactly those places, from your position if from was null `js/home.js:77`
- P115 Recent list is hidden when empty; broken stored JSON counts as empty `js/home.js:13`, `js/home.js:22`
- P116 "I'm already on board" opens "Which one are you on?" `js/home.js:82`
- P117 Phones: places, on board and recent are one row of pills that scrolls sideways; second lines are hidden, "on board" has a short text `css/station.css:167`

## Home: my route card
- P118 One route; `localStorage.route` = `{ a: {name, place}, b: {name, place}, prefer, dticket, dir: "ab"|"ba", at: ms|null }`; invalid = no route; removed by deleting the key `js/route.js:18`, `js/route.js:158`
- P119 Shows the next 3 connections you can still catch plus up to 2 cancelled departures of the next hour, sorted by time `js/route.js:40`, `tests/home.test.js:82`
- P120 Row: line signs (more than 2 rides: the first and "+n"), departure with delay, platform (red if changed), "leave in", arrival; opens that trip directly `js/route.js:54`
- P121 Tap on "A -> B" opens all of them as a results list without a new search; nothing loaded yet: an ordinary search `js/route.js:127`, `js/main.js:125`
- P122 From a card row, back leads to the results list, then home `js/main.js:131`
- P123 Direction: a swap by hand counts for 2 hours, then the end you are clearly closer to (under 0.6 of the other distance), else as last time `js/route.js:29`, `tests/home.test.js:64`
- P124 Swap button turns the direction and loads it `js/route.js:177`
- P125 Loaded only while home is visible, the app is in front and no trip runs; again after 90 s at the earliest; never by a timer `js/route.js:52`, `js/route.js:92`
- P126 If location is already allowed it waits up to 1.5 s for the first fix, so only one direction is asked for `js/route.js:107`
- P127 Every 15 s countdowns are rewritten and departed ones vanish; only when nothing is left it asks again `js/route.js:119`
- P128 Reloads when the app comes back to the front, when the internet returns after a failure, and when a new position turns the direction `js/route.js:182`
- P129 States: loading (keeps its height), none found, failed, each with "Reload" where useful; failed with old data: the old rows and "No connection, as of 14:03" `js/route.js:73`
- P130 An answer for the other direction or an older request is never shown `js/route.js:71`, `js/route.js:100`
- P131 Redraw keeps the focus on the same button; unchanged HTML is not touched `js/route.js:80`
- P132 Hidden while a trip runs `js/route.js:69`
- P133 Request: `/api/refresh` with `show: 3`, `time: null`, the route's own prefer and dticket `js/route.js:99`

## Home: about, own AI key
- P134 About text, links to GitHub and "report a bug or idea" (new tab), footer with map credit and "times in German time" `index.html:92`
- P135 "Your own AI key" line shows its state: what it is for, or "active (ends in 1234)" `js/about.js:22`
- P136 `localStorage.aikey`; valid only as `gsk_` + 20 to 200 letters/digits, anything else counts as none `js/about.js:13`, `js/about.js:79`
- P137 Panel: why, 4 steps with a link to console.groq.com/keys, box, privacy note; with a key also "Remove key" `js/about.js:27`
- P138 Spaces and line breaks in a pasted key are removed `js/about.js:48`
- P139 Errors under the box, focus back to it: empty, wrong form, refused by Groq, offline `js/about.js:49`, `js/about.js:59`
- P140 While checking the button is disabled with "Checking …"; closing the panel meanwhile discards the key `js/about.js:53`
- P141 Saved toast differs: saved, saved but not checked, only valid for this visit (storage blocked); removed toast `js/about.js:63`
- P142 The key goes only with `/api/ask` (and once to `/api/key`), never with other calls `js/api.js:14`, `js/api.js:17`

## Search: loading, errors, questions back
- P143 Results screen opens at once with the question as a button on top (tap = change it) `js/main.js:37`, `js/main.js:71`
- P144 Loading: "Looking for connections …" with a gliding train and two placeholder cards; after 4 s "Taking a little longer …" (status for screen readers) `js/main.js:46`
- P145 Only the newest search may show results `js/main.js:67`, `js/main.js:76`
- P146 `POST /api/ask` body: `{ text, dticket, prefer, fromPick?, toPick?, fromText?, toText?, trip?, lat?, lon?, lang, moreTime?, aiKey? }` `js/main.js:75`, `js/api.js:14`
- P147 Offline or no answer: own text [err.offline], never the browser's; button "Try again" `js/main.js:98`, `js/api.js:8`
- P148 Server error (500+): "Try again" repeats the question on screen whatever is in the box; other errors: "Change the question"; 429: no button `js/main.js:92`, `js/main.js:107`
- P149 Answer that is no JSON: [err.server] `js/api.js:9`
- P150 Only a short walk away: shown as good news, not as an error, without button `js/main.js:85`
- P151 AI gave no answer: extra box with text and button to enter/change the own key, replaces the retry button; after saving the question is asked again `js/main.js:90`, `js/about.js:69`, `js/about.js:83`
- P152 Own key refused but answered anyway: warning toast with "Change key" `js/main.js:79`
- P153 Place not found: error plus head with "Wrong place?" already open and its alternatives `js/results.js:187`
- P154 No start known: "Where do you start?" with station box, Home (unless the trip goes there), last 3 starts, "Use my location" `js/start.js:33`
- P155 No destination: "Where do you want to go?" with Home, Work and last 3 destinations; what was understood (start, time) stays `js/start.js:27`
- P156 The start box gets the focus only on computers: on phones the keyboard would cover the quick choices `js/start.js:58`
- P157 Submitting takes the station that is exactly what was typed, else sends the text; empty only focuses `js/start.js:99`
- P158 "Use my location": button disabled and "Finding your location …"; blocked: a note below; slow: button comes back; an answer after another choice is ignored `js/start.js:83`
- P159 The given start becomes part of the question ("from X to Y") so editing later does not ask again; same for a destination, which replaces the text if nothing else was understood `js/main.js:222`
- P160 Several trips in one question: a list of buttons "A -> B"; other headline when it only names two places; start missing = "Your location" `js/start.js:62`
- P161 Closing the question while its box has the focus moves the focus to the screen `js/start.js:69`
- P162 Edge: "Wrong place?" picks made by the server (another shop of the same name with a connection) show the first one as the alternative `src/handlers.js:158`

## Results: head
- P163 Head shows "From -> To" and "when · wishes" (leave now / leave at / arrive by with date, fastest, fewest changes, regional only, Deutschlandticket) as one button "change the search" `js/results.js:173`
- P164 Changing the question goes one step back to home with the question in the box, cursor at the end `js/main.js:174`, `js/main.js:235`
- P165 "Wrong place?" fold-out with up to the given alternatives for start and destination; a tap searches again with that place; not offered for a place you picked yourself `js/results.js:182`, `js/results.js:252`
- P166 Notes for what could not be planned: via, last connection, way back `js/results.js:185`
- P167 Note for a word that was not understood ([und.leftOut]) `js/results.js:186`
- P168 Summary sentence only for "arrive by" or when the first connection is cancelled; otherwise hidden `js/results.js:194`
- P169 Day heading of the first departure, nothing for today; the row vanishes if it has neither day nor star `js/results.js:193`, `css/app.css:185`
- P170 "Walking is faster: about n min" above the list `js/results.js:199`

## Results: the list
- P171 All rows share one time axis: from now (or from the first departure if over 60 min away) to the last arrival, plus 3.5 % on the left, at least 5 minutes long; cancelled ones don't count `js/results.js:105`
- P172 Axis ticks at round German clock times (5, 10, 15, 30, 60, 120, 180, 360, 720, 1440 min; at most about 4.5), none near the edges or within 13 % of "now" `js/results.js:101`, `js/results.js:114`
- P173 Yellow "now" line on the axis and in every ribbon, moves every 10 s; only if the first departure is under an hour away `js/results.js:127`, `js/results.js:260`
- P174 Ribbon per connection: a piece per ride in the line's colour, dots for walking/waiting, red dashes where 2 min or less are left at a change, dashed outline for a cancelled ride; hidden from screen readers `js/results.js:134`
- P175 Row: big departure and arrival times (with "departs"/"arrives" for screen readers), line signs, duration, changes, platform, tags, countdown; the whole row is one button `js/results.js:155`
- P176 Row times are the first ride's departure, not the start of the walk `js/results.js:163`
- P177 Delay: 1-2 min small "+1" in grey; from 3 min red with the planned time struck through; "on time" in green only with live data that was checked `js/results.js:53`, `js/results.js:159`, `js/util.js:75`
- P178 Line colours: S-Bahn green round, U-Bahn blue square, tram red, bus purple, ferry teal, trains silver `js/transport.js:11`, `css/app.css:106`
- P179 Platform sign: "Platform" for trains, "Stop" for bus/tram; prefix like "Bstg."/"Gleis" removed; moved platform red with "new" `js/transport.js:25`, `js/transport.js:47`
- P180 Countdown: "leave in n min" (under 60), "now", "tight, n min walk", "departed", else "leave at 14:05" with the day if it is not the day already written above `js/results.js:21`, `js/results.js:35`, `tests/trip.test.js:118`
- P181 Countdown is yellow from 5 minutes before until departure, grey when over an hour away `js/results.js:51`, `js/results.js:150`
- P182 The first one you can still take is highlighted; updated every 10 s `js/results.js:153`, `js/results.js:266`
- P183 Tags: "Fastest" and "Fewest changes" only on the first best one and only if the connections differ; "n min late/early/on time" for arrive-by `js/results.js:59`
- P184 No tags when a change can't be made any more; a tight chance never gets "fastest" `js/results.js:60`
- P185 Wait of 45 min or more between two rides: "1 h 5 min wait in Gießen" (longest one, without the walk) `js/results.js:41`, `tests/trip.test.js:133`
- P186 "Live status not checked" only if the trip starts within 12 hours `js/util.js:72`
- P187 Cancelled connections come last: planned time struck through, red tag "RE1 is cancelled"; still open on tap `js/results.js:155`
- P188 Cancelled departures stand between the others at their planned time, not tappable `js/results.js:74`, `js/results.js:94`
- P189 "May still be there / leaving right now" row on top with "I'm on it": shown for 6 min after its time, 1.5 min with live data `js/results.js:77`, `js/results.js:97`
- P190 Its button starts the "on board" flow with your destination already set `js/main.js:221`
- P191 "There by 14:20 with the 8?" tag and an extra connection when a tram you just missed may be caught further on; asked once per list, only for "leave now", within 10 min walk `js/ahead.js:84`, `js/ahead.js:98`, `js/results.js:61`
- P192 New rows slide in one after another (40 ms steps, at most 8), known rows never again until the next search `js/results.js:79`
- P193 "Later connections": plans from 1 min after the latest start shown, adds only new ones, cancelled go to the end; button disabled while loading `js/results.js:216`
- P194 It is hidden for arrive-by searches, without connections, and once nothing later is found; failure: warning toast `js/results.js:203`, `js/results.js:227`, `js/results.js:230`
- P195 Live times of the first 6 rides leaving within 60 min are refreshed every 45 s while the list is visible; the focused row keeps the focus `js/main.js:122`, `js/ahead.js:116`, `js/results.js:206`
- P196 Computers: pointing at or focusing a row highlights its train in the station view (`result-focus` event) `js/results.js:240`
- P197 Coming back from the trip redraws the list (a check may have found a cancellation) `js/main.js:256`
- P198 Star "Save as my route" / "My route" (pressed): only if a connection with a ride runs and both ends are known; from your position it saves the first ride's stop `js/route.js:138`, `js/route.js:145`
- P199 Star tap: saved toast, "saved instead of A -> B", or removed with "Undo" `js/route.js:151`
- P200 A saved route is recognised in both directions and under another name within 300 m `js/route.js:36`, `tests/home.test.js:74`
- P201 A connection on foot only shows the walking icon and "on foot" instead of line signs, also in the route card `js/results.js:165`, `js/route.js:59`

## Trip screen
- P202 Head: departure of the first ride -> arrival, day (not today), duration, changes, "live status not checked" `js/journey.js:162`
- P203 Opening a trip checks its live data at once; changes come as a toast (cancelled, n min late, on time again, new platform, change no longer possible) `js/main.js:185`, `js/live.js:62`, `js/live.js:172`
- P204 Phones: map strip on top (150 px) with back and share over it; the head has no buttons then `css/app.css:73`, `css/app.css:264`
- P205 Computers: map on the right with zoom buttons; back and share in the head `index.html:119`, `js/map.js:27`
- P206 Timeline: walks dotted, rides as cards in the line's colour, goal with a flag; destination is the place you asked for when the planner says "END" `js/journey.js:129`, `js/journey.js:135`
- P207 Ride card: departure and arrival with delay, stop, platform sign, line and direction, new platform in red ("today platform 5 instead of 3") `js/journey.js:103`
- P208 Bus/tram: "wait on the side for buses towards X"; trains: level of the platform if not street level `js/journey.js:113`
- P209 Up to 2 notices per ride as fold-outs (plain text, at most 500 characters) `js/journey.js:114`, `tests/trip.test.js:162`
- P210 Stops fold-out: "n stops · 25 min" or "non-stop"; cancelled stops struck through with "no stop" `js/journey.js:115`
- P211 "Where is my train/bus/ferry" button if the ride has a trip id `js/journey.js:117`
- P212 Cancelled ride: red card, "S3 is cancelled" or "S3 doesn't stop at Langen today" `js/journey.js:98`
- P213 Change bar: share of the gap you walk and "n min walk, n min to spare"; red at 2 min or less; "n min too short for this change" `js/journey.js:67`
- P214 Pace advice at a change only if you must walk briskly or faster ("Jog. 1:08 min for 90 m + 1 floor") or it can't be made `js/journey.js:80`, `js/pace.js:53`
- P215 Pace limits in m/s: easy 1.3, brisk 1.8, jog 2.8, run 4.2, above = impossible; "more time": 0.9 / 1.25, then impossible `js/pace.js:11`, `js/pace.js:19`
- P216 Change maths: 45 s to get out and 25 s per floor (more time: 75 s and 60 s); no distance known: 60 m `js/pace.js:21`, `js/pace.js:45`
- P217 Walk row: "Change to U-Bahn U4" / "Walk to X" / "Walk to your destination" with minutes, metres, stairs/lift/escalator, up/down to level n `js/journey.js:45`, `tests/trip.test.js:155`
- P218 Walk directions fold-out: the planner's many pieces are merged; inside stations only stairs, lifts, floors; hidden with one step or none; unnamed map marks like "5a" are dropped `js/journey.js:25`, `tests/trip.test.js:141`
- P219 Tap on a walk: phones open the big map at that step, computers zoom there; second tap or Escape on computers returns to the whole route `js/journey.js:195`, `js/journey.js:209`, `js/map.js:242`
- P220 "Missed it? Go on at 15:12 with RB81, 14 min later" at the 2 tightest changes with under 15 min to spare; bold from 60 min later, "Don't miss this one" if the next is over 3 h away `js/ifmissed.js:12`, `js/ifmissed.js:37`, `tests/trip.test.js:107`
- P221 "This train splits in X" note for up to 3 train/S-Bahn rides `js/split.js:8`, `js/journey.js:101`
- P222 Both are asked 1.2 s after opening, one after another, once per ride, only while the screen is visible, not for cancelled trips, not offline; failures are silent `js/journey.js:183`, `js/ifmissed.js:50`, `js/split.js:22`
- P223 "Tight: if you still catch the 8 in X …" row after the ride that overtakes it `js/journey.js:123`
- P224 Redraw only when something changed: opened details and the focus stay `js/journey.js:153`
- P225 Bottom bar (sticky): "Leave in n min / Leave now / tight / leave at …" updated every 15 s, red when tight, hidden once departed `js/journey.js:171`, `js/journey.js:208`
- P226 Main button: "Start trip"; "Back to trip" for the trip you are on; "Choose another connection" for a cancelled one (goes back to the list) `js/journey.js:166`, `js/main.js:249`
- P227 The trip you are on shows past steps faded and the current one framed `js/journey.js:164`

## Trip map
- P228 Route in line colours, walks dotted, stops as dots with name and time, A and B markers, boarding points with line and platform; cancelled trips dashed `js/map.js:99`
- P229 Tap on the strip or a line opens the full-screen map (phones); X, back button or Escape closes it and shows the whole route `js/main.js:215`, `js/main.js:275`, `js/main.js:278`
- P230 While it is open everything else is inert, focus goes to X and returns to where it was; turning the phone past 860 px closes it `js/views.js:113`, `js/views.js:156`
- P231 After you moved the map yourself it stays put for 20 s (live trip) `js/map.js:40`
- P232 The route keeps clear of the back/share buttons on phones `js/map.js:168`

## Sharing and money back
- P233 Share sends text only: "I'll arrive at X around 14:20 (currently 5 min late)", no link, no location `js/share.js:9`
- P234 System share sheet; cancelled: nothing; not available or failed: copied with a toast; copying fails: the text itself as a toast `js/share.js:15`
- P235 Money back only if you arrive 60 min or more after the plan you started with, that plan had a train or S-Bahn, and not in `?demo` `js/rights.js:22`
- P236 Panel: rules (single ticket / Deutschlandticket text by the trip's own setting), data of the planned trip, "please check", copy button, link to fahrgastrechte.info; nothing is stored or sent `js/rights.js:46`
- P237 Copy not allowed: the data is selected and a toast says so `js/rights.js:37`

## Dialogs and toasts
- P238 One dialog element: slides up from the bottom on phones, centred on computers; title, X, tap beside it, Escape and back all close it `js/dialog.js:30`, `js/dialog.js:56`, `css/app.css:389`
- P239 New content while open: focus on its box or else its title; updates keep scroll position and the focused button `js/dialog.js:35`, `js/dialog.js:38`
- P240 "Closed" runs exactly once per opening; content is cleared 200 ms later so it slides out whole `js/dialog.js:48`, `js/dialog.js:68`
- P241 Toast: good/warn 6 s, bad 9 s; tap closes it; may have one action; `role=alert`; vibrates (20 ms, bad 60-80-60) but only after the first tap on the page `js/dialog.js:11`, `js/util.js:52`
- P242 Toast sits at the top, on the live screen at the bottom `css/app.css:390`, `css/app.css:392`

## Small screens, large text, input, motion
- P243 Tap targets at least 44-48 px; hover styles only with a real pointer `css/app.css:89`, `css/app.css:103`
- P244 Under 380 px, 360 px and 620 px height: smaller paddings, icons in the switch and pictures go first `css/app.css:403`, `css/home.css:85`
- P245 Panel narrower than 17rem (large text): rows wrap, two-column parts become one, axis times disappear except "now" `css/app.css:405`
- P246 The page itself never scrolls sideways; chips and pills run to the screen edge `css/station.css:153`
- P247 Reduced motion: no animations or transitions at all, map jumps instead of flying, loading train stands still `css/app.css:411`, `js/map.js:165`, `css/home.css:88`
- P248 Blocked storage never breaks anything: read = null, write = ignored `js/util.js:58`

## Server limits these screens meet
- P249 Per visitor and hour: ask 30, key 30, refresh 150, status 300, spots 400, suggest 400, ahead 150, split 150 -> 429 with "Too many requests" `src/config.js:58`
- P250 Question at most 2000 characters, typed start/destination 200, body 20 kB `src/handlers.js:59`, `src/http.js:25`
- P251 Order: fastest by duration; fewest changes by changes then time; arrive-by: on time (latest first), then up to 30 min late, at most 7 `src/handlers.js:211`, `tests/order.test.js:7`
- P252 Broken own key: the app's AI answers and says so; own key is asked first; the key is never logged or sent back `tests/key.test.js:35`, `tests/key.test.js:47`

## Looks like a bug, is on purpose
- P253 Tapping a suggestion does not search: there may be a time to add `js/search.js:111`
- P254 Suggestion handlers are registered before the box's own Enter key, so a chosen row takes Enter first `js/search.js:193`
- P255 1-2 minutes late is not red: red for every minute would hide real trouble `js/util.js:74`
- P256 Departed connections stay in the results list as "departed" (only the route card drops them) `js/results.js:23`, `js/route.js:42`
- P257 The first departure's day is not repeated in the countdown `js/results.js:34`
- P258 No note about stairs does not mean "no stairs"; "Continue" loses its "straight on" because nobody knows `js/journey.js:17`, `js/journey.js:37`
- P259 The split note never says front or rear: the data doesn't `js/journey.js:100`
- P260 "Rules" on money back stay careful, the company decides `js/rights.js:2`
- P261 "Not checked" is not said for trips over 12 h ahead: nobody can know yet `js/util.js:71`
- P262 Closing a dialog ends its history step in code, not in the `close` event, which comes too late `js/dialog.js:47`
- P263 Nothing counts history steps, because `history.back()` arrives later and can't be taken back `js/views.js:23`
- P264 "Showing" an AI problem hides the toast: "key saved" would contradict it `js/about.js:74`
- P265 Taps in the first 350 ms of a screen are ignored `js/views.js:157`
- P266 The route is saved without a timer reload, to spare the free planner `js/route.js:2`
- P267 The live refresh of the list stops for the trip you are on: the 30 s check does it `js/ahead.js:135`
- P268 In demo mode (own clock) live look-ups for the list are skipped `js/ahead.js:16`
- P269 The destination's town is added for display only ("Hauptbahnhof" -> "Stuttgart Hbf"); the tracker compares the real names `js/journey.js:141`
- P270 Rail arrivals in the money-back data are the planned rides, not what you took in the end `js/rights.js:14`

## Bugs in the old app: do not copy
- P271 Toggling "More time" with a saved route (no position): the card says "Loading connections …" for good, because the tick only reloads when the old rows are used up; leaving and reopening home heals it `js/route.js:119`
- P272 A quickly deleted and retyped letter: the light and "Did you mean" don't come back, the text counts as already asked `js/search.js:80`
- P273 "It may still be there" row stays past its 6 min until something else redraws the list `js/results.js:97`
