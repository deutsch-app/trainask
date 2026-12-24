# Server

## Start, files, headers
- [ ] V1. Node ≥ 18, ES modules, no packages, no build; start `node server.js`, tests `node --test` — package.json:5-11; server.js:9-12
- [ ] V2. Port `PORT` or 3000; at start prints the address and which AI and model is on, or "AI off" — src/http.js:107-113
- [ ] V3. `.env` in the project root is read at start: KEY=value, capitals and _ only, outer quotes removed, real environment variables win — src/config.js:10-17
- [ ] V4. Routes: 13 × POST /api/…, GET /config, every other GET is a file — src/http.js:20-21,98-105
- [ ] V5. GET /config → { cartoKey } ("" if none); deliberately public, the browser needs it — src/http.js:102
- [ ] V6. Any other method → 405 without text (also HEAD); GET on an /api/ path → 404 "Not found"; POST on an unknown path → 405 — src/http.js:101-104
- [ ] V7. Broken address ("/%", "//") → 400 "Bad request", the server keeps running — src/http.js:82-84,100
- [ ] V8. Files only from public/, never outside ("/..%2f.env" → 404); "/" is index.html; folders → 404 — src/http.js:87-91
- [ ] V9. Types: html, css, js, svg, png, ico, json, webmanifest; else application/octet-stream — src/http.js:22-24,92
- [ ] V10. /sw.js has cache-control: no-cache so updates are picked up at once — src/http.js:93
- [ ] V11. No other headers exist in the old app: no CSP, no caching/ETag, no compression, no nosniff; new ones must allow unpkg.com, Google Fonts, tiles.openfreemap.org, tile.openstreetmap.org, *.basemaps.cartocdn.com, geolocation, microphone, workers/blob for MapLibre — src/http.js:27,92-94; public/index.html:17-21,148-150; public/js/map.js:50,76,80
- [ ] V12. API answers are application/json, status 200, 400 (person's error), 429, 502 (planner/AI down or a bug) — src/http.js:71-77

## Requests, limits, errors
- [ ] V13. Body: JSON, at most 20,000 characters; larger → 400 "Request too large." and the connection is cut — src/http.js:25,48-59,74
- [ ] V14. Empty body or `null` counts as {}; broken JSON → 400 "Bad request." (both texts English only) — src/http.js:54,57
- [ ] V15. Every request carries `lang`: "en" is English, everything else German — src/i18n.js:9; src/http.js:70
- [ ] V16. `moreTime: true` may come with every request and counts in ask, refresh, switch, ahead (only exactly true) — public/js/api.js:7; src/handlers.js:95,230; src/switch.js:124; src/ahead.js:84
- [ ] V17. Error shape: { error, understood: object or null, and only when true: noAI, keyRefused, needStart, needTo, justWalk: minutes } — src/http.js:62,75-77
- [ ] V18. 502 text is always "That didn't work just now…"; details go to the server log only — src/http.js:76-77
- [ ] V19. 429 { error } "Too many requests. Please wait a few minutes." in the page's language — src/http.js:71
- [ ] V20. Limit per route and visitor in a sliding hour; refused requests don't count; memory cleared above 20,000 entries — src/http.js:30-40
- [ ] V21. Per hour: ask 30, key 30, switch 30, departures 60 — src/config.js:59-63
- [ ] V22. Per hour: refresh 150, detect 150, ahead 150, split 150, status 300, vehicle 300 — src/config.js:61-71
- [ ] V23. Per hour: station 400, spots 400, suggest 400 — src/config.js:66-68
- [ ] V24. Extra limit for status: 600 vehicles looked up per visitor and hour; reused data (under 20 s) is free; over it the ride is found: false, no error — src/status.js:64-80; src/config.js:55
- [ ] V25. Visitor's address: socket address; on Render only cf-connecting-ip; with TRUST_PROXY=1 only the LAST x-forwarded-for entry; headers are otherwise never believed — src/http.js:42-46; src/config.js:25,47-52
- [ ] V26. Checks: text non-empty and ≤ 200 characters (else null), positions as real numbers in ±90/±180, times must be readable, lists are cut — src/check.js:6-26
- [ ] V27. place = { place: "lat,lon" or stop id (≤ 200), name ≤ 300, kind ≤ 20 or "place" } — src/check.js:22-25
- [ ] V28. prefer only fastest | fewest_changes | no_highspeed — src/check.js:20
- [ ] V29. Visitor's AI key must match gsk_ + 20–200 letters/digits, else it is ignored and never leaves the server — src/check.js:19
- [ ] V30. Odd input never gives a program error text; unusable list entries are dropped — src/check.js:1; tests/server.test.js:212

## Route planner and shared memory
- [ ] V31. Transitous (MOTIS) at TRANSITOUS_URL; User-Agent with name, version, contact is required; time-out 12 s; not-ok → error "Route planner error {status}" — src/routing.js:5-15; src/config.js:38-43
- [ ] V32. No retries towards the planner; `memory` shares running requests and forgets failed ones at once — src/memory.js:1-13
- [ ] V33. Map search answers: 1 h, 1000 entries; position rounded to 2 decimals — src/places.js:168-173
- [ ] V34. Whole trips (/trip): 20 s, shared by status, detect, ahead, switch, cancelled — src/status.js:9,35-45
- [ ] V35. Station boards: 15 s, 200; stops near a position and station names: 10 min, 500; platforms seen: up to 500 stations until restart — src/station.js:22,29-31,116-121
- [ ] V36. Departure boards for "cancelled": 30 s; for "ahead": 20 s per stop — src/cancelled.js:13,22-31; src/ahead.js:10,63-73
- [ ] V37. Boards for "split": 30 min, 200; stops around a point: 6 h, 200; middle of a town: 24 h, 300; compare entries: 1 h, 60 — src/split.js:13; src/suggest.js:12; src/spots.js:138-140
- [ ] V38. Vehicles of an area (detect): 15 s, about 50; times rounded to 30 s, corners to 0.01° so repeats hit — src/detect.js:12,147-163
- [ ] V39. AI readings: 500 questions, key = German date + question in small letters; broken answers not kept — src/understand.js:230-241
- [ ] V40. Vehicle popup (/api/vehicle) has no memory: every call asks the planner — src/vehicle.js:16
- [ ] V41. Everything is in memory of one process: a restart empties limits and caches — src/http.js:30; src/memory.js:3

## POST /api/ask
- [ ] V42. Fields: text (≤ 2000), lat, lon, dticket, prefer, moreTime, fromPick, toPick, fromText, toText (≤ 200), trip (index), aiKey, lang — src/handlers.js:57-97
- [ ] V43. No text → 400 "Type where you want to go." — src/handlers.js:59-60
- [ ] V44. Answer: { understood, query, from, to, trips, cancelledDepartures, walk, answer, answers: { de, en }, ai } plus noAI / keyRefused — src/handlers.js:53,172-186
- [ ] V45. understood: from/to { name, kind station|address|place|gps, place, searched, options ≤ 3 }, time, arriveBy, prefer, dticket, lateOk, early, ignored [via|last|back], leftOut — src/handlers.js:87-102,128-131
- [ ] V46. query: from, to { name, place }, time, arriveBy, prefer, dticket: what /api/refresh needs — src/handlers.js:174-177
- [ ] V47. ai: true only if an AI is there and the quick reader wasn't enough — src/handlers.js:185
- [ ] V48. No destination: 400 needTo with what was understood (from, time, arriveBy, prefer, dticket); the page asks and sends the same question with toText or toPick — src/handlers.js:65-71
- [ ] V49. toText/toPick for a missing destination drops the several-trips and two-places reading — src/handlers.js:66
- [ ] V50. "home", "work", "office" … are never looked up on the map, also not as typed start or end — src/handlers.js:64-65,90,97; src/understand.js:115
- [ ] V51. Several trips or two places: 200 { choose: [{ from, to }], two }; the page answers with trip: index — src/handlers.js:73-85
- [ ] V52. Two places without a location: the two "from your location" choices are left out — src/handlers.js:76; src/understand.js:283-284
- [ ] V53. "mcfit luisenplatz": if there is a McFit within 400 m of that stop, it is one place, no question — src/handlers.js:80-83
- [ ] V54. No start and no location: 400 needStart, destination kept, nobody else is asked — src/handlers.js:123-127,139
- [ ] V55. Start order: tapped place, typed/said start, GPS; the start is searched near you, the destination near the start — src/handlers.js:120-132
- [ ] V56. Button and words: dticket from either; "ohne ICE" said now beats the prefer button, which beats other wishes said — src/handlers.js:94-96
- [ ] V57. Search per name: first without its spelling mistakes unless a place with exactly that name exists — src/handlers.js:106-112
- [ ] V58. Not found: 400 with the name, understood[which] = { unknown: true, options ≤ 4 }, places recognised in the words first — src/handlers.js:113-119
- [ ] V59. After the quick reader's places failed the AI is asked once with the whole question; not if the end was typed separately or the AI already failed — src/handlers.js:138-149
- [ ] V60. No AI available then: noAI: true so the page can offer an own key — src/handlers.js:141-144
- [ ] V61. Planner is asked for 5 connections — src/routing.js:46
- [ ] V62. Nothing found, step 1: from/to the most important of the 5 nearest stops (not for stations) — src/handlers.js:28-38,154
- [ ] V63. Step 2: the next place with the same name ("a shop no bus goes to"), the first one stays as option — src/handlers.js:155-159
- [ ] V64. Step 3: walks up to 45 min to and from the stop — src/handlers.js:160; src/routing.js:49
- [ ] V65. Only a walk ≤ 30 min and no ride: 400 justWalk: minutes, "It's only about n minutes on foot." — src/handlers.js:163-164; src/routing.js:56-59
- [ ] V66. Nothing at all: 400 with an own text for Deutschlandticket — src/handlers.js:165
- [ ] V67. walk: minutes if on foot ≤ 45 min and there no later than the first running connection; never for arrive-by — src/handlers.js:191-196
- [ ] V68. Arrive by: also connections up to lateOk minutes late (default 30, 0–120), vsTarget = minutes early (−) / late (+) — src/handlers.js:17-18,198-209
- [ ] V69. Order arrive-by: on time (latest first), then late (least late first), at most 7; fewest changes first if wished — src/handlers.js:214-219
- [ ] V70. Order otherwise: fastest by minutes, fewest changes by changes, else the planner's order; cancelled always last — src/handlers.js:170,211-221; src/routing.js:28
- [ ] V71. Cancellation checks hold up the search at most 1.5 s; failures never break it — src/handlers.js:20,25-26,169

## Connections (planner call and trip shape)
- [ ] V72. Fewest changes: at most 1 change first, if nothing then all sorted by changes (second request) — src/routing.js:62-68
- [ ] V73. More time: +10 min for each change — src/routing.js:50
- [ ] V74. Deutschlandticket and "no ICE": only regional trains, S-Bahn, U-Bahn, tram, bus are asked for — src/routing.js:19,51
- [ ] V75. Deutschlandticket is checked twice: ICE, IC, EC, ECE, RJ, RJX, TGV, FLX, NJ, EN, night, coach, plane dropped — src/routing.js:20-30,55
- [ ] V76. Buses with own fares (Lufthansa, FlixBus, BlaBlaCar, "nicht in … integriert") get noDticket; an ordinary airport bus stays — src/routing.js:31-33,158
- [ ] V77. Trip: start, end, minutes, transfers, legs, cancelled, after checking also checked — src/routing.js:174-183; src/status.js:108
- [ ] V78. Leg: mode, tripId, line, number, headsign, direction, from/to, stop ids, positions, levels, dep/arr with planned times, track, trackPlanned, toTrack, realTime, cancelled, cancelReason trip|from|to, alerts, minutes, meters, path, stops, steps — src/routing.js:134-172
- [ ] V79. "RB75 (24521)" → line RB75, number 24521 — src/routing.js:99-102
- [ ] V80. A ride counts as cancelled too if it skips only your boarding or leaving stop — src/routing.js:93-96
- [ ] V81. Notices: ≤ 5 per ride, text ≤ 500 characters, HTML turned into plain text, doubles removed — src/routing.js:115-131
- [ ] V82. Path decoded from the encoded polyline (default precision 6 for legs, 5 for map segments) — src/routing.js:74,162; src/detect.js:53
- [ ] V83. tripKey = trip ids of the rides (or line@planned time): the same trains are the same connection — src/routing.js:39

## Double check, cancelled departures
- [ ] V84. Up to 8 vehicles per search looked up: first rides of all trips first; only trains within 12 h — src/status.js:11-12,88-93
- [ ] V85. checked: true only if every ride still ahead was looked up; what comes after the deadline changes nothing — src/status.js:84-108
- [ ] V86. A look-up can mark a ride cancelled, but never turns one the planner calls cancelled back into a running one; not found: planner data stays — src/status.js:99-102
- [ ] V87. Cancelled departures the planner leaves out: same line and direction, or another line that goes your way — src/cancelled.js:1-5,104
- [ ] V88. Window: from 2 min ago (or the search time, or 30 min before the first ride) to at least 60 min later, never beyond 2 h ahead — src/cancelled.js:12,64-69
- [ ] V89. At most 3 stations, 10 departures each, 4 other lines looked up (soonest first), 5 shown — src/cancelled.js:14-15,81-82,101-104
- [ ] V90. "Goes your way" = calls after your stop at a stop of your trips (same station or within 300 m) — src/cancelled.js:48-55
- [ ] V91. With Deutschlandticket cancelled long-distance trains are not looked for — src/cancelled.js:78
- [ ] V92. One that runs in the results under another data source is not shown as cancelled — src/cancelled.js:90-91
- [ ] V93. Shape: tripId, line, number, mode, headsign, planned, stop, track, cancelled: true — src/cancelled.js:104-107

## Summary sentence (no AI)
- [ ] V94. Written in German and English at once, so switching language needs no request — src/summary.js:1-2; src/handlers.js:184
- [ ] V95. Never recommends a cancelled trip; all cancelled → own sentence; no trips → null — src/summary.js:70-73
- [ ] V96. "Take the X at … from …, platform n", changes, arrival, minutes, number of changes, delay "(n min late)" — src/summary.js:48-62
- [ ] V97. Stop word "Steig/stop" for bus, tram, coach, else "Gleis/platform" — src/summary.js:7-8
- [ ] V98. Adds a cancelled earlier departure (the last one before yours) and "All covered by the Deutschlandticket" — src/summary.js:60,74-77
- [ ] V99. Arrive by: "To be there by …", "n min early / right on time", the slightly late option, or "No connection gets you there by …" — src/summary.js:80-86

## Reading a question: order
- [ ] V100. 1 misspelled days are corrected, "from my location" removed, "ich bin in X und will nach Y" → "von X nach Y" — src/understand.js:177-189,249-250
- [ ] V101. 2 peel: "in 20 min", "ohne ICE / nur Regional", "und zurück", "letzter Zug", "über/via X" are taken out — src/understand.js:172-227
- [ ] V102. 3 free reading of wishes (D-Ticket, few changes, fastest), day and time, then places — src/understand.js:254-277
- [ ] V103. 4 only places (< 90 characters, no : ; or line break): place reader with town, shop and stop lists — src/understand.js:292-298
- [ ] V104. 5 quick reader for plain "from X to Y" — src/understand.js:64-103,299
- [ ] V105. 6 the AI, answers kept for the German day — src/understand.js:233-241,301-305
- [ ] V106. Free reading that isn't sure returns nothing and the original text (after peel) goes on to the AI — src/understand.js:252,262-277,300
- [ ] V107. The AI is asked when: no "to/nach/zum…" and no "I need/looking for…", a time or wish word is left over, ":" or ";", start said last, my location/home/work, two destinations, names over 6 words — src/understand.js:18-49
- [ ] V108. AI not reachable: with a time or wish word left, or more than 3 words without "to" → 400 "The AI is not answering right now" + noAI; else read simply with noAI — src/understand.js:306-310
- [ ] V109. usedQuickReader is only true if an AI exists: without one places are searched less strictly right away — src/understand.js:288,295
- [ ] V110. Only a label ("take me home") → no destination, without AI — src/understand.js:291
- [ ] V111. "from Mainz", "ich bin in Mainz", "i want to travel tomorrow": no destination, start and time kept, without AI — src/understand.js:190-200,289-290
- [ ] V112. "jetzt", "Zug", "next train", "can you bring me" before "nach" are no start; "von Zug nach …" is (a town) — src/understand.js:56-62,100
- [ ] V113. "i need a pharmacy", "wo ist das Rathaus": what follows is the destination (≤ 4 words) — src/understand.js:38-39
- [ ] V114. Two places without a word between: choice of 4 trips; same after an AI guess on bare names — src/understand.js:283-284,296,304-305
- [ ] V115. A word nobody knows is named (leftOut); if the AI dropped the known town instead, the whole question is looked up — src/understand.js:278-282; src/spots.js:65-71
- [ ] V116. ignored = "via", "last", "back": said to the person instead of planned — src/understand.js:203-227
- [ ] V117. "über" is a way only if a destination is named too; not "über Nacht / Weihnachten …" — src/understand.js:201,215-216
- [ ] V118. "in 20 min" beats every other time and is never cached — src/understand.js:218-225,231
- [ ] V119. Misspelled days: 5–12 letters, same first letter, 1 mistake (2 from 8 letters); Freital and Eveking are towns — src/understand.js:177-183

## Days and times
- [ ] V120. All in Europe/Berlin, summer/winter from the time zone data, never a fixed offset — src/dates.js:1-26
- [ ] V121. Time without a day that is over by 30 min → tomorrow; day without a time → 08:00; today without a time → now (null) — src/dates.js:72-76
- [ ] V122. A weekday is the next one; today's weekday with a time already past → next week — src/dates.js:61-69
- [ ] V123. Date without a year (or an AI's past year) → the next such date, 29 February included; a said past year is left to the AI — src/dates.js:34-39,58,131
- [ ] V124. "in …" up to 24 h: numbers, words, halbe Stunde, anderthalb, "2 h 15 min" — src/dates.js:79-96
- [ ] V125. Parts of the day: morning 08:00, vormittag 10:00, noon 12:00, afternoon 15:00, evening 18:00; they shift "8" to 20:00 — src/dates.js:107-109,151
- [ ] V126. "today at 8" said at 15:00 is 20:00; "this evening" said at 20:00 is now — src/dates.js:145,154-155
- [ ] V127. by, before, bis, vor, spätestens, Ankunft, arrive → arrival; um, at, ab, gegen → departure — src/dates.js:110,146
- [ ] V128. "ich muss um 9 in X sein", "be in X at 9", "reach X" with an hour → arrival — src/understand.js:260-271
- [ ] V129. Left to the AI: guten/good, jeden/every, zwischen/between, two days, two parts of the day, "um 5 nach 8", "8-9 Uhr", 24 Uhr, impossible dates — src/dates.js:111,124,131-134,144,149
- [ ] V130. "heute morgen" is this morning, "morgen früh" tomorrow; "tomorow", "tmrw" understood — src/dates.js:105,126

## AI
- [ ] V131. Used only to read questions, never for live data or summaries — src/ai.js:1
- [ ] V132. GROQ_API_KEY → Groq, else ANTHROPIC_API_KEY → Claude, else none; default models openai/gpt-oss-120b, claude-haiku-5-5 — src/config.js:21-36
- [ ] V133. A visitor's own Groq key is asked first, the app's key is the reserve; works also when the app has no AI — src/ai.js:27-36
- [ ] V134. 401 on the visitor's key → keyRefused: true, answer comes from the app's AI — src/ai.js:30; src/handlers.js:46-55
- [ ] V135. Time-out 9 s per call; error 400 (broken JSON) → once more; 429 → second model openai/gpt-oss-20b — src/ai.js:10-20,40
- [ ] V136. 404 model_not_found → openai/gpt-oss-120b, kept until restart for the app's key — src/ai.js:41-47
- [ ] V137. Settings: temperature 0.2, JSON mode, 160 tokens for the answer; gpt-oss models +1500, low effort, no reasoning in the answer — src/ai.js:56-71,110
- [ ] V138. Prompt is short on purpose (each word is paid for each question); the AI returns day and clock words, never dates it worked out — src/ai.js:95-106; src/dates.js:41-43
- [ ] V139. Broken or wrapped JSON: first object is used, else {} — src/ai.js:112-119
- [ ] V140. Repairs: destination in the wrong field, "current location" → GPS, labels replaced by the named place, start said last, same start and end, whole question given back as a place — src/understand.js:117-151
- [ ] V141. The AI may not add a street or a town from its own examples that nobody typed; other alphabets are not compared — src/places.js:153-164
- [ ] V142. arriveBy forced if early/late minutes or "be in / da sein" are said; "early 10" moves the target time forward — src/understand.js:154-160
- [ ] V143. "today" added by the AI to a past hour is dropped (means tomorrow) — src/understand.js:156
- [ ] V144. POST /api/key { aiKey } → { key: ok | refused | unknown }; asks Groq's model list (no tokens); 429 counts as ok; malformed → refused without asking — src/handlers.js:40-44; src/ai.js:87-93

## Finding places
- [ ] V145. Map search in German language, results only in lat 45–56.5, lon 3.5–18 — src/places.js:20-21,170-173
- [ ] V146. Best = fewest typed words unexplained; what you want counts 2.5/2, where 1; nothing fits → error with ≤ 4 near ones, never a random place — src/places.js:78-96,130-150,271-275
- [ ] V147. City alone → its main station (within 15 km); same name many times → city, near you, well-known, closest — src/places.js:131-149
- [ ] V148. A closer place with another name never wins; a hamlet with a big city's name neither — src/places.js:132-133,143-144
- [ ] V149. Hbf, Bahnhof, airport, hospital, Uniklinik, university without a town mean the one near you; without a position: "Many towns have …" — src/places.js:177-197,207-213,268
- [ ] V150. Big station within 8 km (airport 50 km) before the closest small one — src/places.js:180-181,195
- [ ] V151. Airport by name → its stations, biggest first, not the runway — src/places.js:218-221
- [ ] V152. Car park, pharmacy, kiosk … beside the place only if typed; places abroad get a penalty — src/places.js:89-96
- [ ] V153. strict (quick reader): every word explained, else "Not sure what … is"; exact: without any spelling mistake — src/places.js:276-277
- [ ] V154. Typos: swapped letters count once; from 5 letters 1 mistake, from 8 with same first letter 2 — src/places.js:41-51
- [ ] V155. English and other names (Munich, Cologne, cathedral, main station) are understood — src/places.js:34-38,152-153,199-201

## POST /api/spots and /api/suggest
- [ ] V156. /api/spots { text, lat, lon }: text cut to 200, not trimmed because marks count its letters; under 3 letters → nothing — src/spots.js:175-177
- [ ] V157. Answer { marks: [[start, end]], read: name without mistakes or null }; no AI — src/spots.js:3,184
- [ ] V158. Compares with 300+ towns, shop chains, kinds (Hbf, Flughafen …) and stops around you and up to 2 towns named — src/spots.js:13-16,151-156
- [ ] V159. Mistakes allowed: < 4 letters 0, < 7 one, < 12 two, else three; words with digits none; 4-letter words only swapped letters — src/spots.js:27-44
- [ ] V160. 5–6 letter shop names with 2 mistakes are a guess ("macfi"): marked only if the whole reading makes sense — src/spots.js:92,184
- [ ] V161. A real place keeps its name however close to another ("Alsbach" is not Ansbach); map silent → say nothing — src/spots.js:158-166
- [ ] V162. "McFit Darmstadt" is one place; "Luisenplatz Mainz" are two — src/spots.js:102-115
- [ ] V163. /api/suggest { lat, lon } → { stops: [{ name, lat, lon, rail, km }] } within about 6 km, closest first, ≤ 400; the page filters them — src/suggest.js:43-64
- [ ] V164. /api/suggest { text ≤ 60, lat, lon } → ≤ 8 stations anywhere; under 3 letters only the built-in big stations (≤ 6), no request — src/suggest.js:59-78
- [ ] V165. Search down → the big stations still come; neither text nor position → empty list — src/suggest.js:61,67
- [ ] V166. One station under several names once, with the nicest name; coach stops (Flix) dropped; small places abroad stay out — src/suggest.js:27-39,53,69-71

## POST /api/refresh
- [ ] V167. { from, to, time, arriveBy, prefer, dticket, moreTime, show 1–5, gone: false } → { trips, cancelledDepartures, checked }; no AI — src/handlers.js:223-237
- [ ] V168. show cuts the trips before vehicles are looked up; gone: false skips the cancelled search; other values ignored — src/handlers.js:229-235
- [ ] V169. No from or to → 400 "Nothing to refresh." — src/handlers.js:231
- [ ] V170. Plans only this query: no slightly-late options, no vsTarget, no summary — src/handlers.js:232-236

## POST /api/station
- [ ] V171. { stopId } or { lat, lon } or { name ≤ 100 }, kind "road" or else rail → { id, stop, place, kind, checked, platforms, trains } — src/station.js:125,157-172
- [ ] V172. Train: tripId, line, number, mode, headsign, arr, arrPlanned, dep, planned, realTime, cancelled, track, section, trackPlanned, starts, ends, from, last, stopId — src/station.js:42-52
- [ ] V173. rail = long-distance, night, regional, S-Bahn; road = U-Bahn, tram, bus — src/station.js:23-26
- [ ] V174. Next 30 min; departed up to 1 min ago, ended up to 4 min ago; at most 120 trains, sorted by live departure — src/station.js:22,87-88
- [ ] V175. Trains only: a second request for arrivals (n=60), so a platform with an ending train isn't shown free; if it fails the board still comes — src/station.js:109-112
- [ ] V176. A platform id is widened to the whole station (de-DELFI_de:…), then the id itself — src/station.js:151-155
- [ ] V177. Platform names: Bstg, Steig, Gleis, Pl … cut; "4 A-C" → 4 + section; bus bays "4 Ost" kept; a missing platform is never guessed — src/station.js:3,33-38
- [ ] V178. The same train from two timetables is merged: platform first, then live times; different number, platform or direction stay two — src/station.js:55-73
- [ ] V179. A running replacement is not hidden by the cancelled one — src/station.js:61
- [ ] V180. Platforms once seen stay in the list until restart, sorted naturally (2 before 10) — src/station.js:31,75,116-121
- [ ] V181. Bare "Hauptbahnhof" gets its town from the map (also origin and destination), once per place — src/station.js:99-104,113-114
- [ ] V182. By position: a useful station within reach; only bus stops around → nearest station with trains up to about 25 km — src/station.js:128-140; src/switch.js:18-29
- [ ] V183. By name: a city means its Hbf; "Koeln" is Köln but "Soest" stays Soest; an unclear name is an error, never another town — src/station.js:12-20,142-149
- [ ] V184. Ids are tried in order; nothing running is an answer (empty lists), unknown → 400 "No departures found here.", planner down → 502 — src/station.js:173-182

## POST /api/vehicle, /api/status, /api/detect
- [ ] V185. /api/vehicle { tripId } → { line, mode, headsign, realTime, status before|at|moving|done, pos, prev, next, delay, now, stops, path } — src/vehicle.js:13-36
- [ ] V186. No GPS feed exists: position worked out between stops from live times; not found, under 2 stops or planner down → 400 "No live data for this vehicle right now." — src/vehicle.js:2-3,15-17,25
- [ ] V187. /api/status { rides ≤ 8: tripId, fromStopId, toStopId, depPlanned } → { rides, checked } — src/status.js:10,75-81
- [ ] V188. Ride: found, cancelled, cancelReason, realTime, dep, depPlanned, arr, arrPlanned, track, trackPlanned, toTrack, stops; failed look-up → found: false, never an error — src/status.js:48-63
- [ ] V189. Stops match by exact platform, then same station; loop lines by the time you board — src/status.js:23-33
- [ ] V190. /api/detect { fixes ≤ 60: lat, lon, t, speed, accuracy; prefer ≤ 10 tripIds } → { sure, candidates ≤ 5 } — src/detect.js:165-190
- [ ] V191. Candidate: tripId, line, mode, headsign, score, meters, stopId, stop, planned, next { name, time }, delay — src/detect.js:182-187
- [ ] V192. Only fixes of the last 24 h, then 10 min and 15 km around the last one; none usable → empty answer, no error — src/detect.js:168-174
- [ ] V193. Vehicles may be 3 min off their timetable; score at least 0.12; your planned vehicle +0.1; planes ignored, twins once — src/detect.js:9,51,116-137
- [ ] V194. "sure" needs ≥ 3 points, over 150 m + GPS noise, over 3 m/s, score ≥ 0.6 and 0.2 ahead — src/detect.js:139-143
- [ ] V195. Bus, tram, coach are sure only if you stopped where and when it stops (≥ 2 stops, same delay within 45 s): a car drives the same street — src/detect.js:88-114

## POST /api/departures, /api/switch
- [ ] V196. /api/departures { stopId } or { lat, lon } → { stop, departures }: last 10 and next 20 min, two requests of 40, cancelled shown as cancelled; none → 400 — src/switch.js:39-69
- [ ] V197. Departure: tripId, line, number, mode, headsign, dep, planned, realTime, cancelled, track, stopId, stop — src/switch.js:63-68
- [ ] V198. /api/switch { tripId, stopId, dep, to { name, place "lat,lon" }, prefer, dticket, moreTime } → { trips ≤ 3, answer, answers, query with head [ride] } — src/switch.js:99-165
- [ ] V199. Tries getting off at the 3 stops closest to the goal, the next stop and the last one; skipped stops left out — src/switch.js:115-122
- [ ] V200. 10 min more walking must save 4 min ("More time": 8); a walk ≤ 30 min from a stop counts as a way on — src/switch.js:125-135; src/routing.js:58
- [ ] V201. Not possible → 400 "No way on to your destination was found from that vehicle." — src/switch.js:105-113,136

## POST /api/ahead, /api/split
- [ ] V202. /api/ahead { stopId, missed, goals ≤ 5 { stopId, rest ≤ 600 }, end, skip ≤ 20, walk ≤ 900 s, to, prefer, dticket, moreTime } → { way: trip with chance or null, here: ≤ 1 departure } — src/ahead.js:78-103
- [ ] V203. Never an error: anything wrong gives { way: null, here: [] } — src/ahead.js:82-83,102
- [ ] V204. The trip handed out is always safe; the late vehicle is only a chance on top, never planned — src/ahead.js:1-3,114-123
- [ ] V205. Overtaking vehicle leaves within 30 s–10 min after you are ready, must gain ≥ 3 min, safe way may cost ≤ 1 min more than waiting — src/ahead.js:11-12,36,48,115
- [ ] V206. Platforms at most 250 m apart; without live data only the vehicle you say you missed counts; at most 2 look-ups — src/ahead.js:13,45,53,95
- [ ] V207. Change needs 2 min plus walk (More time: 5) — src/ahead.js:114
- [ ] V208. here ("may still be there"): live −1 to +2 min, without live data up to 5 min ago, only if you are within 2 min — src/ahead.js:44
- [ ] V209. /api/split { tripId, fromStopId, toStopId, toName, depPlanned, mode } → { split: null or { at, to, others ≤ 2 } } — src/split.js:1,54-67
- [ ] V210. Seen from two trains at the same minute with the same first stops and then different ways; unsure → null, a wrong warning is worse than none — src/split.js:2-4,38-55
- [ ] V211. Not for bus, tram, U-Bahn; one shared stop is enough only with the same known platform — src/split.js:12,48

## Settings
- [ ] V212. GROQ_API_KEY, ANTHROPIC_API_KEY, MODEL, GROQ_URL, TRANSITOUS_URL, USER_AGENT, CARTO_KEY, PORT — src/config.js:19-45
- [ ] V213. ASK_LIMIT 30, REFRESH_LIMIT 150, STATION_LIMIT 400, SUGGEST_LIMIT 400, STATUS_LOOKUPS 600 (each per visitor and hour) — src/config.js:55-71
- [ ] V214. key and switch follow ASK_LIMIT, departures is 2 ×; detect, ahead, split follow REFRESH_LIMIT, status and vehicle are 2 ×; spots and suggest share SUGGEST_LIMIT — src/config.js:58-72
- [ ] V215. RENDER (set by the host) and TRUST_PROXY=1 decide whose address header counts — src/config.js:25,52
- [ ] V216. MODEL applies to Claude too: with only an Anthropic key, the MODEL line of the example file must go — src/config.js:34; .env.example:4-8
- [ ] V217. Render: free plan, node server.js, health check GET "/", GROQ_API_KEY and USER_AGENT asked for as secrets, limits 30 and 150 — render.yaml:2-20

## Logging
- [ ] V218. Logged: start lines, tokens used per AI call, what the AI understood, route + error message, "AI not available", replaced model — src/ai.js:44,50,83,111; src/http.js:76,109-112; src/understand.js:307
- [ ] V219. Never logged, stored or sent back: a visitor's AI key, or Groq's answer about it (it names their account); only the status — src/ai.js:3-4,31-32; tests/key.test.js:44,50
- [ ] V220. "AI understood" prints where people travel, home addresses included: better left out of the new app — src/ai.js:111
- [ ] V221. Person-facing errors (UserError) are not logged; all others are, and never shown — src/i18n.js:3-4; src/http.js:75-77

## Looks like a bug, is on purpose
- [ ] V222. On x-forwarded-for only the last entry counts, the others can be made up — src/http.js:41
- [ ] V223. Nothing in the next hours at a real station is 200 with empty lists, not an error — src/station.js:173
- [ ] V224. Unusable positions or rides in detect/status give 200 with nothing found — src/detect.js:170; src/status.js:78
- [ ] V225. An arrive-by search asks for cancelled departures without a time — src/handlers.js:169
- [ ] V226. The AI's answer is ignored if it repeats towns of its own examples — src/places.js:154
- [ ] V227. Quick-reader places are searched strictly, so a doubtful one goes to the AI instead of a wrong place — src/handlers.js:104,111
- [ ] V228. "Haus" alone and "Haus der Kunst" are places, "nach Hause" isn't — src/understand.js:115
- [ ] V229. "Train" and "Zug" are real towns: after "from/von" they stay a start — src/understand.js:56,100
- [ ] V230. Failed planner calls for departures count as "no departures found" (400), not as trouble — src/switch.js:54-55
- [ ] V231. Look-ups are limited on purpose everywhere (8, 4, 3, 2): the planner is free and run by volunteers — src/status.js:11; src/cancelled.js:14-15; src/ahead.js:95

## Bugs of the old app, do not copy
- [ ] V232. AI answers are kept for the day with a fixed moment: "zwischen 8 und 9 nach Mainz" asked at 06:00 and again at 14:00 gives 08:00 today, already past; keep day and clock words and work out the moment each time — src/understand.js:234-240
- [ ] V233. berlinMoment is one hour off for 01:00–01:59 on the two days the clocks change (01:30 becomes 00:30 or 02:30) — src/dates.js:23-26
- [ ] V234. The body is joined chunk by chunk as text, so an umlaut cut in two by the network becomes garbage; join the bytes first — src/http.js:53
- [ ] V235. "Request too large." and "Bad request." exist only in English — src/http.js:54,57
- [ ] V236. HEAD requests get 405 — src/http.js:101-104
- [ ] V237. Trailing spaces behind a value in .env stay part of it — src/config.js:13-14
