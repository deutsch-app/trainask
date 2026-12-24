# The live ride (R)

Files: `*.js` = `public/js/`, `*.css` = `public/css/`, `*.test.js` = `tests/`, `index.html` = `public/`. m/s = metres per second. "Clock" = the app's own clock (`clock.js`), "real" = `Date.now()`.

## 1. Starting, stopping, coming back
- [ ] **R1** "Start trip" on the trip screen starts the ride; if this trip is already running the button opens the live screen, if it is cancelled it goes back to the list. main.js:249
- [ ] **R2** Starting another trip while one runs replaces the running one without asking. ride.js:309
- [ ] **R3** Start resets tracker, alerts, `reached`, `doubted`, `arrived`, `spot`, `norun`, `tryRun`, and keeps a promise `{ start, planned, to, rides }`: the plan every later "later than planned" is measured against. ride.js:311-321
- [ ] **R4** The promise survives switching to a backup, a way round or the undo (`same: true`); only a new journey makes a new one. ride.js:315, ride.js:344, ride.js:364
- [ ] **R5** The running trip is kept apart from the search (`state.run = { trips, sel, lastQuery }`): searching for something else doesn't touch it. ride.js:321, state.js:31
- [ ] **R6** "Start trip" is the tap that unlocks sound and asks iPhones for the motion sensor. ride.js:320, ride.js:330
- [ ] **R7** `startRide({ aboard })`: begins as "you're on it" (from "which one am I in?"). ride.js:327
- [ ] **R8** Looks again every 1 s; every 250 ms when the clock runs faster (demo); also after every GPS fix and every change of movement. ride.js:333, ride.js:406-407
- [ ] **R9** Going back from the live screen keeps the trip running; the first screen then shows "Your trip is running / Open trip". home.js:58, main.js:274
- [ ] **R10** Back on the trip screen during a trip you see the running plan as it is now, not the one you started with. main.js:250-255
- [ ] **R11** Returning to the live screen draws the running trip on the map again and reads the situation out again. ride.js:424-429
- [ ] **R12** "End trip" ends it at once and shows "Trip ended" with "Undo"; undo restores trips, tracker, alarms, other way, promise and "can't run". ride.js:347-365
- [ ] **R13** No undo when you had already arrived. ride.js:423
- [ ] **R14** Ending: sound silent, all notifications closed, pocket mode left, timers, live checks and sensors stopped, screen lock released, map symbol reset, saved trip emptied. ride.js:350-362
- [ ] **R15** Ending while you look at another screen leaves you on that screen. ride.js:363
- [ ] **R16** 10 real minutes after arriving the trip ends by itself, without a message. ride.js:233
- [ ] **R17** Storage `liveTrip` = JSON `{ trip, backup, alt, query, tracker, alarms, promise, norun }`; `""` when no trip runs. ride.js:52-54, ride.js:362
- [ ] **R18** `liveTrip.backup` = the best later connection, `alt` = the other way with only its first trip (null if none). ride.js:53-54
- [ ] **R19** `liveTrip.tracker` = `{ m, prev, everGps, finished }`; the GPS trail is not saved; unknown/missing fields are filled from the defaults. tracker.js:671-679
- [ ] **R20** `liveTrip.alarms` = `{ tracks, fired, moved, blind }`, so nothing rings twice after a reload. alerts.js:77-78
- [ ] **R21** Saved: at start, whenever the situation changes, when backup or other way change, on "Not there", and when the page goes to the background. ride.js:54, ride.js:286, ride.js:290, ride.js:303, ride.js:335, ride.js:382, ride.js:430
- [ ] **R22** After a reload the ride continues on the live screen by itself, with its backup as second connection, unless its end is more than 30 min ago or the data is broken. ride.js:395-403
- [ ] **R23** A running trip comes before restored search results after a reload. main.js:281
- [ ] **R24** After a reload the first touch anywhere on the live screen allows sound again. alarm.js:155-156
- [ ] **R25** `startRide` after a reload doesn't try to unlock sound if there was no tap (`userActivation.isActive === false`). ride.js:320
- [ ] **R26** A practice ride (`?demo`) is never saved and `?demo` never continues a saved ride. ride.js:52, main.js:281
- [ ] **R27** The screen stays on (wake lock) while a trip runs, you haven't arrived and the page is visible; asked again when the page comes back. ride.js:41-49, ride.js:430
- [ ] **R28** A wake lock that arrives after the trip ended is released at once; refusal (battery saver) is ignored. ride.js:47-48
- [ ] **R29** At the start each train ride (rail, long distance, S-Bahn; at most 3) is asked once whether it is divided on the way; also for a trip you switched to. ride.js:329, split.js:8-9, split.js:22-32
- [ ] **R30** Names "START"/"END" from the planner become the place you asked for; missing walk times are filled in. ride.js:310, journey.js:135-148

## 2. Layout of the live screen
- [ ] **R31** Order: board (back arrow, big display, run part, rail), map, then panel: how you move, last-connection warning, backup, "After that", "On a different one?" + "Share", "Map" (small screens), "Let me know" switches, "Whole trip" (folded), "End trip"; bar at the bottom. index.html:33-37, index.html:126-140
- [ ] **R32** Board colours: blue = normal, yellow = get off (whole display lights up), red = cancelled / broken change / platform changed, white-green = arrived, run (dark, yellow light, green when you'll make it). board.js:281, app.css:302-303, app.css:346-352
- [ ] **R33** Board and panel parts are only redrawn when their text changed; the focused button keeps focus, opened details stay open; if the button is gone, focus goes to the board. ride.js:123-135
- [ ] **R34** Changed numbers flip like an old station display, only the characters that changed, compared from the right (9 to 10 turns both). flip.js:14-29
- [ ] **R35** Flip: new character 220 ms, old 160 ms, 30 ms later per position, never blank in between; not while hidden. flip.js:15-27
- [ ] **R36** A new departure time of the same ride lights up once: red when later, green when earlier (also over midnight). ride.js:137-145
- [ ] **R37** Late times: planned time small and crossed out above the real one; red only from 3 min, 1-2 min in normal colour. board.js:26, util.js:75-77, live.css:3-5
- [ ] **R38** Header of the board: line badge, direction ("Hauptbahnhof" shortened to "Hbf", at most 2 lines), time. board.js:24, util.js:65, app.css:281
- [ ] **R39** Directions that are only "Hauptbahnhof/Hbf/Bahnhof" are replaced by the last stop, your stop or the line name. util.js:68-69
- [ ] **R40** Numbers: minutes until; from 60 min on the clock time instead; under 60 s "Now". board.js:48-52
- [ ] **R41** Platform sign: word fits the vehicle ("platform" for rail/ferry, "stop" for bus/tram), "Bstg./Gleis/Steig …" stripped from the number, small "new" when it differs from the timetable. board.js:34, transport.js:25-28, transport.js:44
- [ ] **R42** The platform word inside sentences is lower case in English, capital in German. transport.js:30
- [ ] **R43** Long stop names (a word of 13+ letters) get smaller letters and German hyphenation, never a cut. board.js:32
- [ ] **R44** "How you move" line: icon + "You're walking / running / standing or sitting / riding / on the S3 / Probably on the S3", plus when it was last checked. ride.js:78-89
- [ ] **R45** "Probably on the X" while the app isn't sure or asks. ride.js:84
- [ ] **R46** No fix for 60 s: "no GPS, following the timetable" (had a location) or "Location off, following the timetable" (never had one). ride.js:83, ride.js:86
- [ ] **R47** Fresh location but movement unknown: "Location on"; nothing at all: "Finding your location …". ride.js:88
- [ ] **R48** After arriving the line is empty unless you walk or run; never "you're riding". ride.js:82
- [ ] **R49** "After that": before the ride "stops n, until X, arrival hh:mm"; on the ride the next change (walk with minutes, metres, stairs/lift, floors) or next line. ride.js:92-105
- [ ] **R50** "After that" is empty when missed, broken, or past your stop (the board shows the way on). ride.js:94
- [ ] **R51** "Whole trip": the whole timeline, past steps faded, current one marked; tap a step = big map at that step, "Where is it now?" on each ride. ride.js:301, journey.js:129-133, journey.js:195-202
- [ ] **R52** The timeline shows server times, not the delay measured by GPS. ride.js:301, journey.js:112
- [ ] **R53** "Share" shares plain text only: destination, arrival (with the measured delay), minutes late; no link, no location; falls back to clipboard, then to showing the text. ride.js:413, share.js:9-21
- [ ] **R54** Computers (861 px up): board across the whole window, panel below left, map right; bigger numbers; no bar at the bottom, so there "Wake me" and "Share" are only in the panel. live.css:174-182, app.css:94
- [ ] **R55** Phones: bar at the bottom with three buttons "Wake me", "Share", "Help"; "Share" then disappears from the panel, and is back there after arrival when the bar is gone. live.css:91-105, index.html:140
- [ ] **R56** Bar, "On a different one?" and the switches disappear after arrival; the panel's "End trip" too, because the board has "Done". ride.js:212, ride.js:297, ride.js:299
- [ ] **R57** "Map" button replaces the map strip: phone sideways (up to 860 x 500), or while riding on a screen up to 620 px high. ride.js:208-214, live.css:118
- [ ] **R58** Big map: rest of the page can't be reached, closing or "back" returns to the ride. ride.js:421, views.js:113-123

## 3. Before leaving
- [ ] **R59** Before the first ride, not moving, and more than a minute spare: big number "until you need to go" with "n min walk to Stop"; under a minute "Now / time to go". board.js:110-114
- [ ] **R60** Time to go = departure minus walking time minus 1 min. board.js:108-112
- [ ] **R61** Walking time: straight line x 1.3 at 1.25 m/s (0.9 with "More time") when the stop is under 5 km away; else the planned walk; else 0. board.js:105-108, pace.js:24
- [ ] **R62** From the first step on (walk, run, vehicle) this board gives way to the way-to-the-stop board. board.js:109-110
- [ ] **R63** "If you miss it: RE60 at 15:12, arrives n min later / just as early": the next working connection already loaded that arrives first; tap = switch to it. ride.js:110-121, live.js:221-229
- [ ] **R64** That line is there only while heading, at the stop or boarding the first ride, and not when something is broken or the board already says "no stress". ride.js:111-113, ride.js:294
- [ ] **R65** After 20:00 (and before 04:00) German time, one look-up per trip: "Don't miss this one: the next connection only leaves at hh:mm" when the next one is over 90 min later. live.js:116-136, ride.js:295-296
- [ ] **R66** No look-up if a connection within 90 min is already loaded, the ride has left, the trip starts with a walk only, or no destination is known; an error stays silent and is tried at the next start. live.js:124-135
- [ ] **R67** The warning disappears once the first ride has left. live.js:119

## 4. Walking to the stop
- [ ] **R68** State "heading": minutes until it leaves, platform, and one line below: how far and how fast. board.js:137
- [ ] **R69** Distance = straight line x 1.3, rounded to 10 m, shown only under 5 km. board.js:106-107
- [ ] **R70** Pace needed: easy to 1.3 m/s, fast to 1.8, jog to 2.8, run to 4.2, above that impossible. pace.js:11-17
- [ ] **R71** "More time" button: easy to 0.9, brisk to 1.25 m/s, above that impossible; never told to jog or run, never a race, just a line of text. pace.js:19, pace.js:32, board.js:131
- [ ] **R72** The pace is worked out against doors closing: 20 s before departure (a quarter of the time left if that is less). chase.js:34
- [ ] **R73** The advised pace only changes when the difference is clear (12 % to go down, 8 % to go up). chase.js:23-30
- [ ] **R74** Easy walk: line "Easy walk, n m to Stop"; from "walk fast" on the board becomes the run screen. board.js:131-135
- [ ] **R75** Run screen: running figure (stride fits the pace), word, km/h to aim for (1-20), verdict, race line (you against where you'd have to be), time left, metres (~), your speed, "Watch out for steps and traffic", "I can't run". run.js:19-26, run.js:41-52, chase.js:59
- [ ] **R76** Verdicts: "You'll make it like this", "Faster! You're n s short" (minutes from 90 s, rounded up to 5 s), "Go, now!" (standing), "Wrong way? X is behind you", "Measuring your speed …". run.js:43, chase.js:51-52
- [ ] **R77** "Faster!" without a number when you walk but hardly come closer, or the number would be more than the time left. chase.js:50-51, run.js:43
- [ ] **R78** Limits: away = getting further at over 0.5 m/s, standing = up to 0.6 m/s, too slow = more than 3 s short (8 s once it said "ok"). chase.js:52
- [ ] **R79** A verdict stays at least 3 s. chase.js:53
- [ ] **R80** Coming closer is measured over the last 15 s, from 6 s on; before that the phone's speed. chase.js:7, chase.js:47-48
- [ ] **R81** "Your speed": smoothed 60/40 from the phone's speed or two fixes over 1.5 s apart; speeds of 12 m/s and more don't count as yours, 90 and more never. pace.js:63-72
- [ ] **R82** Vibration: short (40 ms) when it will do; long-short-long when too slow / standing / wrong way, at most every 20 s. run.js:53-59
- [ ] **R83** Position vague (accuracy over 50 m or fix older than 15 s): no speed is claimed, "GPS is too rough for your speed right now", no km/h, no race. board.js:117, live.css:46
- [ ] **R84** Position useless (accuracy over 120 m and over 60 % of the distance): only the platform, no distance, never "hardly possible". board.js:116, board.js:121
- [ ] **R85** Between those: when you may be much closer than it looks, only the platform instead of "hardly possible". board.js:126-130
- [ ] **R86** No fix for 60 s (underground): "No GPS: go to platform 3", no race. board.js:118-119
- [ ] **R87** Still in a bus or car: only "n m to Stop", no race. board.js:120
- [ ] **R88** "Hardly possible now. No stress, this is the way on": at once if it is so from the first look, later only after 4 s in a row (one bad fix is not enough); with the next best connection, "It may still be there" and "I'll try anyway". board.js:93-97, chase.js:6, chase.js:35, chase.js:42-44
- [ ] **R89** The last 60 m are always worth a run. chase.js:43
- [ ] **R90** "I'll try anyway": runs for this ride even if it looks impossible, also after "I can't run". ride.js:386, chase.js:43
- [ ] **R91** "I can't run": for this trip only; a fast walk is still shown, anything faster becomes "You'd have to run for the X. Without running it works like this". ride.js:385, chase.js:44, board.js:94
- [ ] **R92** "I'll try anyway" isn't offered with "More time" or once the departure time has come. board.js:96
- [ ] **R93** Time has come and you're still over 300 m away, not in a vehicle: the advice stays, no "Are you on it?". board.js:99, board.js:103
- [ ] **R94** Trail and race start again when the ride changes or the clock jumps back. chase.js:35
- [ ] **R95** Already at the boarding spot: never "run", even if the state is still "heading". board.js:102

## 5. Waiting at the stop
- [ ] **R96** "At the stop" (tracker): within the zone and either near the boarding point (40 m + accuracy up to 60, or 100 m rail / 40 m road + accuracy beside the track) or standing still 20 s in the zone. tracker.js:465-475
- [ ] **R97** Zone sizes: bus 80 m, tram 120, ferry 200, U-Bahn 250, trains 450, along the track and also before the boarding point. tracker.js:58-64, tracker.js:80-86, tracker.js:460
- [ ] **R98** A pause on the way (traffic light, lift) doesn't keep saying you're there: walking on 15 s and over 25 m takes it back. tracker.js:472-473
- [ ] **R99** Lying phones send no new GPS: once near, 20 s of quiet count as being at the stop. tracker.js:475
- [ ] **R100** The board's own "right spot" test: under 60 m + accuracy (max 60) and not walking, or for rail under 250 m from the point and 25 m from the track. board.js:64-74
- [ ] **R101** Once there it stays "there" until you're 300 m away. board.js:68
- [ ] **R102** Waiting board: minutes, platform sign, and: not at the spot = "Platform 6, 250 m ahead"; last 60 s = "Get on now"; bus/tram = "You're at the stop. Use the side towards X"; rail = "You're at the station. Check: platform 6" (no platform known: "Check the display"). board.js:83-87
- [ ] **R103** Your platform drawn as a track with your train gliding in during the last 15 min (20 on wide screens); it pulls out until 0.4 min after departure. board.js:266-268, rails.js:20
- [ ] **R104** The track isn't drawn when something is broken, the app asks "are you on it?", or you're riding; when broken/missed/past it shows the train you should take instead, if that leaves within the span. board.js:260-268
- [ ] **R105** A train that is divided on the way: "This train splits in A. Take a carriage to B" while waiting and until that station is behind you. board.js:36-41
- [ ] **R106** Read out once when you start waiting. board.js:343, board.js:370
- [ ] **R107** When you reach the right place it is read out once. ride.js:279
- [ ] **R108** While not on board yet and the departure hasn't come, "missed" and "waiting on" are taken back (it is only late). tracker.js:503

## 6. Platform changed
- [ ] **R109** Only when the platform was known before and differs; "Bstg. 7" and "7" are the same. alerts.js:34-41
- [ ] **R110** Told for the ride you're about to take; while riding, for the next ride only after "Get ready" was said (before that it is just the platform). alerts.js:32, alerts.js:37
- [ ] **R111** Red board "Go to platform 3, not 7": old sign crossed out, new one, minutes, "I'm there"; when it should be leaving also "I'm on board". board.js:184-190
- [ ] **R112** It stays until you tap "I'm there", get on, the ride disappears from the plan, or the platform changes back to where you stand. alerts.js:36, alerts.js:44, alerts.js:75
- [ ] **R113** Changes twice: the sign says what you were told last; going back to where you originally stood cancels it. alerts.js:38
- [ ] **R114** The board shows it at the stop, when boarding, and when already at the spot, not while the app asks "are you on it?". board.js:312
- [ ] **R115** Sound (three notes), voice, vibration 300-120-300, optional notification; afterwards "the right place" is looked for anew. ride.js:163-164, alarm.js:40, alarm.js:68
- [ ] **R116** A changed platform of any later ride also comes as a red message at the top/bottom. live.js:72

## 7. Boarding
- [ ] **R117** "Boarding": it should have left and you're near, or it can't be told; board "Now, get on" with "I'm on board". tracker.js:634-635, board.js:325-326
- [ ] **R118** 45 s after departure it asks "Are you on the X?" with "Yes, I'm on" / "No", platform, and "n min late, leaves hh:mm" or "It may still be there". tracker.js:635, board.js:318-321
- [ ] **R119** In the station zone "missed" is never decided for you, however long it takes. tracker.js:8-9, tracker.js:628
- [ ] **R120** "No" at the stop: "The X may still come" with "I'm on board" / "It's gone"; no more question. tracker.js:645, board.js:313-316
- [ ] **R121** That waiting ends (missed) when live data exists for the ride, 15 min after departure, or when you leave the zone. tracker.js:504
- [ ] **R122** Getting on is noticed by itself: at least 2 fixes riding along the line forwards over 100 m at over 6.5 m/s and at a time that fits (from 90 s before departure, 4 min early to 30 min late). tracker.js:386, tracker.js:456, tracker.js:481, tracker.js:510-511
- [ ] **R123** Slow buses and trams: 30 s steady along the line, 200 m + accuracy, faster than 3 m/s (2.3 if the sensor says vehicle), with hardly any steps. tracker.js:266-276
- [ ] **R124** On the line = within 80 m (road 60) + accuracy, more on roughly drawn lines. tracker.js:453-454
- [ ] **R125** App opened in the middle of a ride: "probably on it" when your position fits (3 min early to 12 min late, beyond the zone). tracker.js:513-517
- [ ] **R126** No GPS since the station: "probably on it" at once if the sensor says vehicle, else 3 min after departure; asks "Are you on it?". tracker.js:518-523, tracker.js:607
- [ ] **R127** Location never known: follows the timetable from 2 min after departure and asks. tracker.js:522
- [ ] **R128** GPS comes back and you're still at the stop: "on board" is taken back. tracker.js:524
- [ ] **R129** App opened after a ride should be over but you're still out on its line (late train, up to 40 min): it takes that ride. tracker.js:367-372
- [ ] **R130** Riding the next ride already (changed unnoticed): it moves on. tracker.js:429-438
- [ ] **R131** Everything already over when opened: arrived. tracker.js:374, tracker.js:425

## 8. Riding
- [ ] **R132** Board: number of stops left until your stop, minutes, arrival, strip, then one line: next stop with time / "Next stop is yours, in n min" (over 5 min) / "Get off at the next stop". board.js:150-161
- [ ] **R133** Strip: your train stands still, the stations come towards it; five at most, yours in yellow, passed ones dimmed; one step a second, only when visible. board.js:141, rails.js:110-142
- [ ] **R134** Strip for screen readers: "a of b stops done". board.js:160
- [ ] **R135** Cancelled stops don't count and aren't shown on the strip. board.js:141, board.js:152
- [ ] **R136** On board stays through tunnels, stops, red signals and delays. tracker.js:6
- [ ] **R137** Tunnel: position goes on from the last known spot at timetable speed; the map symbol moves along the line dimmed (60 %) when the fix is older than 30 s. tracker.js:530-533, ride.js:67-74, map.js:265
- [ ] **R138** Vehicles are assumed to stand up to 30 s at each stop for that. tracker.js:164-172
- [ ] **R139** Rail joints in a tunnel feel like steps: ignored until the last minute before your arrival, then only after 20 s of steps. tracker.js:389-390
- [ ] **R140** Walking through a moving train is still riding. tracker.js:388
- [ ] **R141** Delay measured by GPS when the live times don't know it: from 5 good fixes over 2 min, only from 2 min on (kept down to 1.5), rounded to minutes, changes only by 45 s or more. tracker.js:287-315
- [ ] **R142** It only counts when you're surely on board and the fix is good (accuracy up to 100 m, on the line, not on foot). tracker.js:288, tracker.js:528
- [ ] **R143** Shown as "about n min late, measured by GPS"; arrival, later stops, walks, next rides and the end move later, never earlier. board.js:153, live.js:98-111
- [ ] **R144** When the live times catch up, the measured delay is reduced so it isn't counted twice; without GPS the last measured one stays. tracker.js:289-293
- [ ] **R145** Between two stops it allows 15 % blur, because times are only known at stops. tracker.js:279-284
- [ ] **R146** "Are you on the X? It should have stopped at Y": rail only, when it drove through a planned stop faster than 8 m/s with fixes no more than 12 s apart and accuracy up to 50 m. tracker.js:297-309
- [ ] **R147** "Are you on the X? This train is running earlier than planned": over 2 min early (plus blur), rail only. tracker.js:312
- [ ] **R148** That doubt comes once per ride, disappears if the train then stops where yours stops, or on "Yes". tracker.js:307-308, tracker.js:649
- [ ] **R149** With the doubt it quietly looks which train you're in (once per ride). ride.js:260-263
- [ ] **R150** Doubt buttons: "Yes, I'm on" and "No" (opens "Which one are you on?"). board.js:146, ride.js:384
- [ ] **R151** Off the line (250 m beyond the corridor, 3 fixes, 45 s): "You seem to be off this line", asks. tracker.js:580-583, board.js:145
- [ ] **R152** Off the line and in some vehicle: every 2 real minutes a quiet look which one it is; it only speaks up when it's sure. ride.js:255-258
- [ ] **R153** Staying put while the vehicle should be far away: asks after 12 min (2 min if you're clearly beside the track), decides "got off early" after 25 (6) min. tracker.js:592-602
- [ ] **R154** Outside the station or at the far end of the platform for 3 min and 4 min after arrival: asks. tracker.js:599
- [ ] **R155** Live data every 30 s: delays, platforms, cancellations, stops of the rides from here on. live.js:17, live.js:43, live.js:138-166
- [ ] **R156** In the background no checks, except with notifications on: then every 60 s. live.js:42-43
- [ ] **R157** Back to the page: a check at once if the last is over 15 s old. live.js:36
- [ ] **R158** Under the "how you move" line: "Live, checked just now" (under 60 s), "Checked just now, timetable only", "Checked n min ago", "No connection, last checked hh:mm", "No live data, last checked hh:mm", "No live data, times from the timetable". live.js:24-31
- [ ] **R159** "Checked" only counts if the ride you're on or waiting for was really found. live.js:152-156
- [ ] **R160** Messages on changes: late by 2+ min more ("X is n min late: leaves hh:mm"), back on time after 2+ min late, platform changed; worst first, all in one message. live.js:62-78, live.js:172
- [ ] **R161** No message for what the board already says in red (cancelled, broken change), nor for rides that have left. live.js:69, live.js:170
- [ ] **R162** Messages stay 6 s, bad ones 9 s, a tap closes them; during a ride they are at the bottom, above the bar. dialog.js:18, dialog.js:58, app.css:392, live.css:103
- [ ] **R163** No message at the bottom while "I'm awake" is shown: it moves to the top. live.css:102

## 9. Get ready, get off
- [ ] **R164** "Get ready" 5 min before arrival (bus, tram, U-Bahn 2 min); without GPS 2 min (1 min) earlier; never more than half of the ride. alerts.js:12-16
- [ ] **R165** "Get off" 75 s before (bus, tram, U-Bahn 40 s); without GPS 45 s earlier; never more than 30 % of the ride. alerts.js:14-15
- [ ] **R166** With GPS, no more stops in between and over 5 m/s, distance divided by speed decides instead of the timetable. alerts.js:51-52
- [ ] **R167** Or when the tracker says so: last stop and within 350 m (road) / 1500 m (rail), at most 40 % of the ride. tracker.js:613-616
- [ ] **R168** Never "get off" before the vehicle has really left the stop before yours (it stood and drove on, went through too fast to stop, or is far behind it). tracker.js:317-341, alerts.js:49
- [ ] **R169** Held at a signal just before that stop doesn't count as having stood there. tracker.js:335-337
- [ ] **R170** Each once per ride; one-stop rides: not at the moment you get on. alerts.js:21, alerts.js:15
- [ ] **R171** It rang on the timetable in a tunnel and GPS then shows the stop is still ahead: it may ring once more. alerts.js:53-54
- [ ] **R172** Rang "get off" too early (train waits outside): the board goes back to "get ready" unless the arrival is within 3 min. alerts.js:55-58
- [ ] **R173** Fresh GPS for this = a fix within 30 s. ride.js:241
- [ ] **R174** Not sure it's your train (question or doubt): it rings all the same and says "If you're on the X: …". ride.js:165
- [ ] **R175** "Get ready" board: breathing ring with the minutes, your stop, the change card. board.js:176-181, live.css:12-19
- [ ] **R176** Change card: next line, time, direction, platform ("?" if unknown, "new" if moved), minutes to change, ~metres to 10 m, floors, and the pace needed or "The change to X is at risk". board.js:164-173
- [ ] **R177** Change pace: time minus 45 s to get out minus 25 s per floor ("More time": 75 s and 60 s for the lift); no distance known: walk minutes x 75 m, or 60 m. pace.js:21-22, pace.js:37-50
- [ ] **R178** No next ride: "Then you're nearly there". board.js:166, board.js:197
- [ ] **R179** "Press STOP so the bus stops": only buses, last stop, once the stop before is behind you, not while in doubt or off the line. board.js:43
- [ ] **R180** "Get off" board: whole display yellow, "in n min / Now", stop name, next ride with time and platform (or what is wrong with it). board.js:192-198
- [ ] **R181** "Get off" is more urgent than anything else, also a cancelled next ride. board.js:304-305
- [ ] **R182** Before arrival the split train strip and question stay on the ready board too. board.js:180

## 10. Sound, voice, vibration, "Wake me"
- [ ] **R183** Storage `al.sound` "1" (default on), `al.voice` "0", `al.wake` "0", `al.note` (default off); kept between trips. alarm.js:17-19, notify.js:6
- [ ] **R184** Only three moments make a sound: get ready (two falling notes), get off (three rising), platform changed (knock, knock, low); a fourth, "trouble", only in pocket mode. alarm.js:37-42
- [ ] **R185** Vibration: ready 120-90-120, off 200-100-200-100-400, track and trouble 300-120-300 ms. alarm.js:68
- [ ] **R186** Vibration also without sound; browsers allow it only after a tap. alarm.js:69, util.js:52-55
- [ ] **R187** Other vibrations: 25 ms when the situation changes, 80-60-80 when something breaks or it asks, 8 ms on every answer. ride.js:287-288, ride.js:368
- [ ] **R188** The voice speaks 1.2 s after the chime (at once if sound is off), in the app's language (de-DE / en-GB), speed 0.95. alarm.js:57-69
- [ ] **R189** "Get ready" is spoken with stop, minutes, next line, time and platform. board.js:338-341
- [ ] **R190** "Wake me": get ready and get off repeat every 3.5 s, a little louder each time (0.25 to 1.05), the words with every third, at most 200 times. alarm.js:83-91
- [ ] **R191** It stops with "I'm awake" (added to every board while ringing), any other answer, the bell in the bar, when you got off, or past your stop. board.js:285, ride.js:367-370, ride.js:417, ride.js:240
- [ ] **R192** The bell in the bar while it rings means "I'm awake", not "never wake me again". ride.js:417
- [ ] **R193** "Wake me" on switches sound on with it; sound off switches "Wake me" off; "Wake me" off keeps the sound. alarm.js:108-113
- [ ] **R194** Switching sound or "Wake me" on plays the "ready" chime, the voice says "I'll let you know". alarm.js:116-117
- [ ] **R195** "Wake me" in the bar shows a message: "Wake me is on. Keep the app open and turn the volume up." / "is off". ride.js:418-419
- [ ] **R196** "Test the sound": exactly the "get off" chime, vibration and (if on) the voice. alarm.js:138-143
- [ ] **R197** Note below the switches: keep the app open, it can't ring when the phone is locked. alarm.js:132
- [ ] **R198** No sound possible yet (after a reload, during a call): it buzzes once and tries the sound again with every look until it works or you tap. alarm.js:71-81, ride.js:167, alerts.js:64-73
- [ ] **R199** iPhone: plays also with the silent switch on (`audioSession = playback`); sound taken away by a call is taken back. alarm.js:24, alarm.js:30
- [ ] **R200** Bar button and switch show the same state (`aria-pressed`). alarm.js:119-122

## 11. Notifications (only two, both opt-in)
- [ ] **R201** Off by default; one switch "Notifications: only for platform changes and when to get off"; permission is asked on that tap, never before. notify.js:1-2, notify.js:14-21, alarm.js:129
- [ ] **R202** Kinds: `track` and `off`; "get ready" and everything else is never sent. notify.js:7, notify.js:26
- [ ] **R203** Only while the app is in the background, each text once per ride. notify.js:26-27
- [ ] **R204** Refused or not possible: "Your browser doesn't allow this. You can change it in the site settings." alarm.js:149
- [ ] **R205** One per kind on the phone (tags `trainask-track`, `trainask-off`): a newer one replaces the older. notify.js:29
- [ ] **R206** Tap: brings the open app to the front, else opens it. sw.js:31-37
- [ ] **R207** Closed when you open the app, switch them off, or the trip ends. ride.js:352, ride.js:430, notify.js:15, notify.js:34-39
- [ ] **R208** Permission taken away in the browser = off, whatever is stored. notify.js:11

## 12. Changing
- [ ] **R209** The ride ends when you walked away from the train on foot, seen by GPS; steps alone never end it (you may walk to the door). tracker.js:343-358, tracker.js:545-550
- [ ] **R210** With steps: 10 s, 3 fixes, 0.4-2.4 m/s (running to 5) and 20-35 m; without steps: 15 s and 30 m sideways, or 75 s and 120 m. tracker.js:351-357
- [ ] **R211** Walking to the door while the train creeps in doesn't end it as long as it hasn't stood. tracker.js:546-547
- [ ] **R212** Or: off the line on foot 20 s with steps / 60 s without, 2 min after arrival; standing at the exit 90 s, 3 min after arrival; 40 s when the next ride leaves within 2 min. tracker.js:554-560
- [ ] **R213** Without GPS: 10 min after arrival (4 if there never was a fix, 30 s with 20 s of steps). tracker.js:562
- [ ] **R214** Ended too early: taken back when you roll on along the line (2 fixes, 80 m; after your own "I got off" 5 fixes, 500 m), up to 40 min later. tracker.js:399-415
- [ ] **R215** After the ride the next one starts as "heading"; there no "when do I have to go" but the run/walk advice. board.js:110
- [ ] **R216** At a change the line "If you miss it" only appears when the app asks or you wait, from what was just loaded. ride.js:112, ride.js:249
- [ ] **R217** A change that only breaks by the delay the phone measured is "at risk", not broken: trains catch up. live.js:94-108
- [ ] **R218** Driving off from the exit in another direction (a car) after steps = arrived there, not "past your stop". tracker.js:564-572
- [ ] **R219** Map during the ride: you and the place to get on, then you and the next stop; moves only when you reach the outer 20 % or the goal changes; your own view after tapping a step stays 20 s. map.js:196-209, map.js:228-238
- [ ] **R220** Your symbol on the map: walking, running, or the vehicle. ride.js:87

## 13. Missed
- [ ] **R221** By itself only when you're clearly away: out of the zone, on foot or standing, not riding along, 4 fixes over 90 s, vehicle over 1.5 km (or 60 % of the line) away, 1 min after departure, without live data 3 min. tracker.js:622-631
- [ ] **R222** By your answer: at once. tracker.js:652
- [ ] **R223** Board "The X seems to have left. Your next option:" with cost first ("Only n min later", over 20 min "n min later", or "Arrives hh:mm"), the train, "Take the X at hh:mm", and "Actually, I'm on it". board.js:331-333, board.js:201-206, board.js:231-238
- [ ] **R224** Got off early: "Got off early? Your next option:". board.js:332
- [ ] **R225** Taken back when you ride along its line after all (3 fixes, 10 s; after your own answer 5 fixes, 60 s; 200 m). tracker.js:505-508
- [ ] **R226** "Catch up with the 8?" (no AI): another vehicle that reaches a stop ahead before your missed one leaves there: which to take, where, "tight" or "may still be there, no live data", the safe ride if not, and "Rather wait: …". ride.js:252, board.js:241-248
- [ ] **R227** Asked at most 4 times per ride, 60 s apart, only within 400 s on foot of the stop, online, not in the demo; the offer ends 15 s before its first vehicle leaves. ahead.js:15-16, ahead.js:28, ahead.js:31-37
- [ ] **R228** The trip you get is always the safe one; the other is only its "chance". ahead.js:2
- [ ] **R229** "Catch up: H at hh:mm" also as the line below the board while you wait and nobody knows. ride.js:114-115
- [ ] **R230** Taking it keeps "wait for the next one" as plan B. ride.js:377-380
- [ ] **R231** On the way: "In Y maybe still the 8 at hh:mm". board.js:250
- [ ] **R232** At that stop: "Is the 8 still there?" / "The 8 leaves at hh:mm" (live and over 60 s away) with "Yes, I'm on" / "Not there" and the safe ride below. board.js:252-257
- [ ] **R233** Without location it asks 30 s after the arrival of the first vehicle and adds "First get off at Y". ahead.js:53-55, board.js:254
- [ ] **R234** The chance ends 1.5 min after its time (5 without live data), when cancelled, after two checks that say it's gone, or with "Not there". ahead.js:45, ahead.js:62-71, ride.js:382
- [ ] **R235** "Yes, I'm on": the trip is planned again from that vehicle. ride.js:381

## 14. Late, broken change, cancelled
- [ ] **R236** Broken = cancelled, or a change that can't be made even running; the ride you sit in never counts as broken. live.js:84-89
- [ ] **R237** Red board: line with its time crossed out, cost first, reason ("X is cancelled", "X doesn't stop at Y today", "The change to X probably won't work any more"). board.js:305-310, journey.js:98
- [ ] **R238** On board: "Stay on until Y, hh:mm"; before a first ride that still counts: "First the X at hh:mm, platform". board.js:309
- [ ] **R239** Another way is loaded by itself when broken, missed, past your stop, "hardly possible", or when a change may have been missed. ride.js:249-253
- [ ] **R240** It starts at the last ride that still works, else at your location (if the trip starts within 30 min), else at the original start; wishes (Deutschlandticket, fewer changes) are kept. live.js:184-204
- [ ] **R241** Sorted by arrival; the same trip and cancelled ones left out; a known later connection you can still walk to competes too. live.js:209-214
- [ ] **R242** Loaded again when something else is wrong or its train left 30 s ago, at most every 20 real seconds; thrown away when it was fine after all. ride.js:198-206, ride.js:254
- [ ] **R243** States: "Finding another way …", found, "No other connection found right now." / "No internet connection …" with "Find another way". board.js:231-238, live.js:194-216
- [ ] **R244** The error text follows a language switch. live.js:194
- [ ] **R245** Offline or nothing new: a later connection already loaded is still offered. live.js:195-196
- [ ] **R246** "Take the X at hh:mm" switches; if you stay in the same train the tracker keeps what it knows; the alarms are kept. ride.js:339-345, ride.js:374-376
- [ ] **R247** A change that fails by up to 2 min stays as a chance on the way round ("the 8 may still be there"). ahead.js:72-78, ride.js:375
- [ ] **R248** After an answer from the server the running trip, its walks, start and end are timed again. live.js:49-59, live.js:167-171

## 15. Carried past your stop
- [ ] **R249** "You seem to have passed X. Here's how to get there:" with a new way from here; "Get off" stops ringing. board.js:301, ride.js:240
- [ ] **R250** Noticed when you're over 300 m beyond the zone in a vehicle, straight on (within about 53 degrees of the line). tracker.js:564-576
- [ ] **R251** The phone slept through your stop and wakes over 2.5 km past it: said at once, never "get off now". tracker.js:587-590
- [ ] **R252** Never counted for a mere detour in the middle of the ride. tracker.js:588-590

## 16. Arrived
- [ ] **R253** After the last ride, if over 80 m (under 5 km) to walk: "Last bit on foot", minutes (75 m a minute, x 1.3) and metres. board.js:272-276, board.js:293-298
- [ ] **R254** "You're there" within 80 m, or 10 min after the planned end; stays, even if you walk on. ride.js:245-246, board.js:275
- [ ] **R255** Arrival board: train rolls to the buffer stop (once), destination, arrival time flips once from planned to real after 0.9 s, "Exactly as planned / n min earlier / later than planned", total time, stops, changes, "Done". ride.js:147-156, board.js:217-228
- [ ] **R256** Compared with the plan you started with, not with the last timetable. board.js:219
- [ ] **R257** Arrival measured by GPS counts if later than the live times, but never later than now; the last measurement counts, not the worst. ride.js:235-239, board.js:215
- [ ] **R258** "Over 1 hour late: money back?" from 60 min after the first plan, only if that plan had a train or S-Bahn, never in the demo. board.js:225, rights.js:22
- [ ] **R259** Money back sheet: the rules for your ticket (Deutschlandticket or single), your planned trip and real arrival, "Copy the details" (or marked to copy yourself), link to the official form; nothing is stored or sent. rights.js:24-52
- [ ] **R260** After the last ride no live checks and no sensors any more; screen lock ends once you're there; all back if you turn out to be still riding. ride.js:216-224
- [ ] **R261** At the very end no "Undo", "Done" ends the trip. board.js:227, ride.js:388

## 17. Pocket mode
- [ ] **R262** "Phone in my pocket": black full screen; ignores every touch except holding 1.1 s ("Hold to open", the button fills up). alarm.js:131, pocket.js:8, pocket.js:31-34, live.css:70-71
- [ ] **R263** Leaving also with "back", Escape, a keyboard or screen-reader press, and by itself when you arrive or the trip ends. pocket.js:36-42, ride.js:188, ride.js:353
- [ ] **R264** Shows one number: minutes until it leaves or arrives, with line, platform, time or your stop. ride.js:189-194
- [ ] **R265** Lights up: "Get ready: X", "Get off" yellow, platform changed and trouble red; else dim grey. ride.js:190-193, live.css:66-68
- [ ] **R266** Trouble (cancelled, broken change, missed, left, past your stop): "Take a look" with the reason, and its own sound and vibration once per reason. ride.js:173-186
- [ ] **R267** What was already wrong when you put it away doesn't ring. ride.js:184
- [ ] **R268** "Get ready" keeps the big number even if something is wrong, the reason goes below. ride.js:191
- [ ] **R269** Anything that would cover it (which vehicle?) waits until you're back, only the latest. pocket.js:12-14, onboard.js:179-183
- [ ] **R270** Messages and the demo bar are hidden meanwhile, the page behind can't be reached. live.css:73, pocket.js:28
- [ ] **R271** Full screen where possible; focus goes back to where it was. pocket.js:41, pocket.js:54-55
- [ ] **R272** Opening it again counts as an answer: stops the ringing. ride.js:408
- [ ] **R273** Screen readers: the text is announced at once. pocket.js:26

## 18. "On a different one?" / which one am I in
- [ ] **R274** "On a different one?" opens a list: "Most likely" (your last 5 min of GPS against everything nearby) and "Departures: Stop". onboard.js:176-211, location.js:11
- [ ] **R275** What comes first is shown first; looks again every 10 s for 5 min; rows keep their place, new ones below. onboard.js:15, onboard.js:160-168, onboard.js:197-208
- [ ] **R276** A tap within 0.4 s after the list moved is ignored. onboard.js:69
- [ ] **R277** Sure: "Is this the one you're on?" with one row and "No, show others". onboard.js:93-107
- [ ] **R278** Sure and it is your train: closes, "All good, you're on the right one: X". onboard.js:194
- [ ] **R279** During a trip at the end of the list: riding "I've already got off" / "I'm not on the X"; else "I'm on the X". onboard.js:82-87
- [ ] **R280** Departures are of the ride's stop if you're within 600 m of it (or without location), else around you. onboard.js:151-152
- [ ] **R281** Row: line, direction, platform, minutes ("now", "n min ago"), late with crossed-out time, cancelled ones can't be tapped, next stop for detected ones. onboard.js:24-31
- [ ] **R282** Tap: "Planning on from here …", the rest is planned from that vehicle to the same destination (no AI); on board at once if found by movement or due within 90 s. onboard.js:53-62
- [ ] **R283** Error: the message and "Try again". onboard.js:63-65
- [ ] **R284** No destination known: "X: where are you going?" with the last place filled in and selected; what you typed stays when offline. onboard.js:33-50
- [ ] **R285** Without location: "Where did you get on? Or name the next stop" with a field and up to 5 chips from this trip and recent places. onboard.js:115-129
- [ ] **R286** That name goes through the normal search "from X to X", without the AI. onboard.js:134-141
- [ ] **R287** Noticed by itself (quiet): only when sure, only if it isn't your train, never over an open panel, and never switches without your OK. onboard.js:172-187
- [ ] **R288** Nothing near: "I can't find a vehicle near you right now." onboard.js:103
- [ ] **R289** "It may still be there" from the results list starts the same way, as "I'm in it". main.js:221

## 19. The list of connections (part of `ahead.js`)
- [ ] **R290** For "now" and from a stop within 10 min on foot it looks once per list for a "tight" trip to catch a tram further on, and for one that may still stand at your stop. ahead.js:83-113
- [ ] **R291** The tight trip is sorted in by departure; your selection stays on the same trip. ahead.js:106-111
- [ ] **R292** Times of the first rides leaving within the hour (at most 6) are refreshed every 45 s while you look; not for the trip you're on. ahead.js:116-138, main.js:122
- [ ] **R293** Trains on the vehicle list and "here" row styles. live.css:211-215

## 20. Help
- [ ] **R294** "Help" in the bar: where you are, "Ask someone", emergency; works offline and stays as it was when opened. help.js:1-2, help.js:71-90
- [ ] **R295** Where you are: line and direction, next stop with time / where you wait / departure and platform, destination; with the measured delay. help.js:37-51, help.js:73
- [ ] **R296** Questions by situation: right vehicle? (at the stop, on board), where does it leave? (before boarding), tell me when to get off, I need help; after arrival only "I need help". help.js:22-25
- [ ] **R297** The sentence is always German, very large, fitting the vehicle ("dieser Bus / diese Straßenbahn / dieser Zug", "die S3 / der RE60"); English users see the meaning below. help.js:28-34, help.js:86, text-live.js:2-10
- [ ] **R298** "Bus 23" doesn't become "der Bus Bus 23". help.js:18-19
- [ ] **R299** "Read aloud" (de-DE, speed 0.9) only if the device has a German voice (an unloaded list counts as yes); stops on back and close. help.js:53-68, help.js:84-89
- [ ] **R300** Calls 112 and 110 as `tel:` links. help.js:75-78
- [ ] **R301** Names from outside are escaped everywhere. help.js:39, help.js:42

## 21. GPS, motion and clock
- [ ] **R302** Location is watched from the start of the page (high accuracy, 10 s timeout, 5 s old at most); refused = stops watching until you tap the location line. location.js:54-76
- [ ] **R303** Location line: on / asking / finding / blocked / off. location.js:21-27, location.js:61-73
- [ ] **R304** A rough reading (over 300 m) doesn't replace a good one (under 150 m) of the last 90 s. location.js:31
- [ ] **R305** The time of a reading is corrected by the phone's own clock error (smallest of the last 10 delays). location.js:44-51
- [ ] **R306** Trail: a point every 10 s, 30 points; the newest always counts. location.js:11, location.js:36-38
- [ ] **R307** The tracker ignores fixes over 300 m accuracy, older ones, and impossible jumps (over 100 m/s, or over 25 m/s while the phone says under 3) until three agree. tracker.js:224-243
- [ ] **R308** A fix counts as fresh for the tracker for 45 s; one minute of trail, one point about every 4 s. tracker.js:239-242, tracker.js:381
- [ ] **R309** Speed: the phone's, else from fixes 8-40 s apart; within 70 % of the accuracy = standing. tracker.js:247-254
- [ ] **R310** Motion sensor: 2.4 s window, looked at every 0.4 s, a new activity must show twice. sensors.js:5-7, sensors.js:74-86
- [ ] **R311** Still under 0.12 m/s² shaking; steps between 1.2 and 4 per second; running from 2.42 steps/s with 1.8, or 6 and more; walking from 0.5 (0.3 when very regular); else vehicle under 1.5. sensors.js:36-65
- [ ] **R312** Under 20 samples or 1.7 s: says nothing; quiet for 5 s: unknown. sensors.js:23, sensors.js:114-117
- [ ] **R313** Works without the sensor (refused, computer): GPS alone. sensors.js:90-102, tracker.js:388
- [ ] **R314** "vehicle" from the sensor is only a hint. sensors.js:3
- [ ] **R315** All ages of fixes are scaled when the demo clock runs faster than 10x. ride.js:64, board.js:117-118
- [ ] **R316** All times are shown in German time (Europe/Berlin). util.js:6, util.js:16

## 22. Demo (`?demo`)
- [ ] **R317** Bar at the bottom: scenario, speed (1, 10, 20, 60x; first 20x), "Play", "Stop"; without a chosen connection "Play" goes to the search box. demo.js:10-25
- [ ] **R318** Scenarios: normal ride in the front car, missed train, tunnel without GPS, running to the train, platform changes. sim.js:9, sim.js:18-22
- [ ] **R319** Feeds the same functions as real GPS (15 m accuracy) and sensor; a fix about every 4 s of pretend time (100-1000 ms real). sim.js:98-118
- [ ] **R320** "Platform changes" 80 s before departure: number + 3; none known: first 4, then 7. sim.js:99-104
- [ ] **R321** Walks on to the real destination. sim.js:63-71
- [ ] **R322** Real GPS is ignored while it plays; "Stop" returns real clock, GPS and sensor and ends the trip. location.js:14-18, demo.js:25, sim.js:123-128
- [ ] **R323** No "catch up" look-ups, no saving, no money back in the demo. ahead.js:16, ride.js:52, rights.js:22

## 23. Languages, screen readers, small screens, less motion
- [ ] **R324** Language switch redraws the live screen at once, also run screen, switches and help words; no new search. main.js:188-203, ride.js:234, run.js:33-34
- [ ] **R325** Screen readers: one hidden `aria-live="assertive"` line (`#say`) says the situation when it changes, not every second. index.html:39, ride.js:278-285
- [ ] **R326** It names in one text: where you are, the question asked, what went wrong with a later ride; "Your next option:" stays last. board.js:344-374
- [ ] **R327** What the alarm said replaces the normal text. ride.js:285
- [ ] **R328** Run screen: read when pace or verdict changes, with metres, place, time, km/h (without km/h when GPS is vague). run.js:62-63, ride.js:284
- [ ] **R329** When only the pace changes there is no extra vibration and the map doesn't move. ride.js:282-286
- [ ] **R330** The board has the name "Your trip" and gets the focus when the screen opens. index.html:33, views.js:140
- [ ] **R331** Flipping numbers are read as one word; rail, strip, runner and race are hidden from screen readers. flip.js:12, index.html:37, rails.js:39, rails.js:115, run.js:15, run.js:23
- [ ] **R332** Switches are buttons with `aria-pressed`; the bar is named "During the trip". alarm.js:127, index.html:140
- [ ] **R333** Reduced motion: no flips, no rolling trains, runner frozen in mid-stride, strip jumps in halves, map jumps instead of flying. flip.js:15, rails.js:79, rails.js:123, app.css:411-415, map.js:165
- [ ] **R334** Phone sideways (up to 500 px high): board left, everything else and the bar right, no map strip, smaller numbers, messages right. live.css:185-196
- [ ] **R335** Sideways the "catch up" and "is it still there" buttons fit without scrolling. live.css:199-207
- [ ] **R336** Up to 700 px high: board up to 80 % for ready/moved/doubt, picture hidden when there are buttons or a split line. live.css:134, live.css:164-169
- [ ] **R337** Up to 620 px high: no rail, race or "watch out" line; arrival without picture and map, "Done" always in view; while it rings only the stop and the button. app.css:404, live.css:123-130, live.css:171
- [ ] **R338** "I'm awake" stays in view at the bottom of the board. live.css:170
- [ ] **R339** Very large text (under 28 em high): no map, board and panel share the screen, sign goes below a long name. live.css:107-114
- [ ] **R340** Up to 350 px wide: smaller ring, facts in two columns. live.css:121, live.css:160
- [ ] **R341** Space for notch and home bar on board, bar, pocket and messages. live.css:64, live.css:92, live.css:187-188, app.css:273
- [ ] **R342** The page and all these files open without internet (service worker, network first; `/api/` is never kept). sw.js:7-16, sw.js:39-53

## 24. Looks like a bug, is on purpose
- [ ] **R343** `atStop` wins although GPS says you're 200 m past the stop: front car of a long train. tracker.js:17
- [ ] **R344** GPS can't tell two platforms apart, so rail is never told "right place", only "check: platform n". board.js:86
- [ ] **R345** "Get off" comes late or not at all while the vehicle rolls into the stop before yours. alerts.js:49, tracker.js:317-321
- [ ] **R346** The hop "passed" on the display isn't "left": `clear` = false / true / null (null = GPS can't tell, then it may ring). tracker.js:322-341
- [ ] **R347** A measured delay never makes a change "broken", only "at risk". live.js:94-97
- [ ] **R348** "No" at your own exit means "I got off there", not "missed". tracker.js:640-644
- [ ] **R349** An answer counts with the next look, not at once (`over`). tracker.js:653, tracker.js:659-663
- [ ] **R350** The alarm rings even while the app doubts you're in this train. ride.js:165
- [ ] **R351** `muted`: after a buzz without sound `alarm()` returns false again and again, so the same event comes back each second until it can sound. alarm.js:79, alerts.js:64-68
- [ ] **R352** `moved.at` (where you stood) and `moved.from` (what you were told) are two things. alerts.js:38
- [ ] **R353** Metres have a "~" and walking distances are x 1.3: a straight line and a guess for the corners. run.js:47, board.js:21
- [ ] **R354** The trip time of the demo and the 10 min after arrival / 20 s / 2 min limits use the real clock. ride.js:37, ride.js:233, ride.js:255
- [ ] **R355** "Checked just now" is not shown before the first answer; before that the line stays empty. live.js:25, live.js:40
- [ ] **R356** The direction shown can come from your question ("Stuttgart Hbf"), but the tracker compares the real names. journey.js:141-143
- [ ] **R357** A walk in the timeline starts when the ride before arrives; walks before the first ride end when it leaves. live.js:52-56
- [ ] **R358** A train that starts at your station stands there 5 min before it leaves on the drawn track. rails.js:24-28
- [ ] **R359** One line of text about a divided train never says front or rear: the data doesn't say. journey.js:100
- [ ] **R360** Money back is worded carefully: the railway company decides. rights.js:2

## 25. Requests and texts
- [ ] **R361** Live checks send `{ tripId, fromStopId, toStopId, depPlanned }` per ride to `/api/status`, only rides from the current step on; the chance ride is asked along. live.js:145-157
- [ ] **R362** Fields taken over from an answer: cancelled, cancelReason, realTime, dep, depPlanned, arr, arrPlanned, track, trackPlanned, toTrack, stops; empty ones never delete what is known. live.js:138, live.js:163-164
- [ ] **R363** Other requests during a ride: `/api/refresh` (another way, last connection), `/api/ahead`, `/api/split`, `/api/detect`, `/api/departures`, `/api/switch`, `/api/ask` (names typed without location); none of them needs the AI. api.js:14-82, live.js:2
- [ ] **R364** A list being checked isn't asked twice at the same time; an answer for a trip that changed meanwhile is dropped. live.js:21, live.js:143, live.js:151
- [ ] **R365** Offline is said in the app's own words, never the browser's "Failed to fetch". api.js:8
- [ ] **R366** Every text has a key in both languages (`b.` `run.` `say.` `sense.` `live.` `ms.` `al.` `pk.` `fin.` `on.` `pace.` `backup` `then` `demo.` in i18n.js; `lt.` `hc.` `ah.` `mb.` in text-live.js); times and names go in as `{placeholders}`. i18n.js:863-894, text-live.js:11-61

## 26. Promises the old tests check (keep them)
- [ ] **R367** "Get off" on 10 real lines, to every stop, front/middle/rear car, with and without speed and sensor: after the stop before yours, at least 30 s (city) / 60 s (trains) before arrival, or 45 % (25 % without speed) of a short hop. getoff.test.js:75-86
- [ ] **R368** Held at a signal 220 m before the stop before yours: still waits. getoff.test.js:88
- [ ] **R369** Creeping into your stop at 1, 2, 3 m/s: the ride isn't over, "Wake me" goes on. getoff.test.js:96
- [ ] **R370** 20 noisy replays each: held outside the station, creeping in, pacing the platform, late trains of 6 and 14 min, slow buses, walking beside the line. tracker.test.js:258-365
- [ ] **R371** Trains 200-380 m along a platform count as there; one wild GPS jump changes nothing. tracker.test.js:48, tracker.test.js:92, tracker.test.js:405
- [ ] **R372** Got off one stop early 100-300 m from the line: noticed. tracker.test.js:310
- [ ] **R373** Every demo scenario ends at the destination ("miss" at missed). tracker.test.js:424
- [ ] **R374** Location off: ready and off ring once each and say what they assume. ride.test.js:64
- [ ] **R375** No screen lock left after arriving; the trip ends after 10 min. ride.test.js:110
- [ ] **R376** "Just checked" is never claimed when the ride wasn't found. live.test.js:53
- [ ] **R377** In the background 5 checks in 5 min with notifications on, none without. live.test.js:98
- [ ] **R378** Notifications: none until switched on, each once, never while the app is open. notify.test.js:14, notify.test.js:20
- [ ] **R379** "n s short" is never more than the time left. chase.test.js:62

## 27. Suspected bugs in the old app (read in the code, not reproduced; don't copy)
- [ ] **R380** Ending a practice ride (`?demo`) empties `liveTrip` and so erases a real running trip that was saved. ride.js:362
- [ ] **R381** Phones wider than 860 px held sideways have no map strip and no "Map" button. ride.js:208, live.css:185-190
- [ ] **R382** The help sheet can't be opened on computers: its only button is in the phone bar. ride.js:415, app.css:94
- [ ] **R383** Closing "Planning on from here …" doesn't stop it: the ride is switched all the same. onboard.js:55-62
- [ ] **R384** Requests have no time limit: one that hangs blocks all further live checks of this trip. api.js:7, live.js:143
- [ ] **R385** No connection from the start on (or after a reload): nothing says that nothing was checked. live.js:25
- [ ] **R386** "Another way" that failed offline isn't tried again when the connection returns, only by tapping. ride.js:198-206
- [ ] **R387** A reload on the arrival screen loses the arrival time measured by GPS. ride.js:54, ride.js:316
- [ ] **R388** A ride more than 30 min later than its live times say is dropped by a reload. ride.js:398
