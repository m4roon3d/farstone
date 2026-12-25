# farstone
Name is always lowercase. Plain JavaScript in `src/`, joined by `build.py`; no framework, no packages.

- `0-themes.js` palettes; add a theme by adding one entry to `LOOKS`, then run `check.py`
- `1a-icons.js` icons, written by `tools/icons.py` from Google's Material Symbols (Apache 2.0); never edit it by hand, and don't draw icons of our own unless the set has none
- Taps: a press must work the first time. Nothing may cancel a later click, and a finger may roll up to 18 px on a button before the sheet moves (`3-ui.js`)
- `1-style.js` map layers; `2-core.js` routing, search and other services with fallbacks
- `3-ui.js` views and bottom sheet; `4-map.js` map, places, directions, navigation, actions
- `search.js` worker over the files made by `tools/index.py`; `3a-local.js` talks to it; `3b-transit.js`, `3c-learn.js`, `3d-sync.js`, `3e-near.js` (road reports, listing fixes), `3f-mine.js` (ratings, notes, lists, photos), `3g-light.js`, `3h-trip.js` (costs, leave-by) one feature each. They add views to `V` and actions to `MORE`
- `2a-lang.js` and `words.tsv` (English, Kannada, Hindi). Write new text in English in the views, then add a line to `words.tsv`. Put names and people's text in `bdi()` or `who()` so they are never translated; use `T$('… {0}')` for sentences with values. Directions are written per language in `TURN`
- `3i-metro.js` plans Namma Metro on the phone from `metro.json`, packed by `tools/metro.py`
- `map-worker.mjs` starts the map engine's worker and keeps joined Kannada letters together. The engine version is `ML` in `build.py`
- `server/worker.js` Cloudflare Worker; test with `server/test.mjs`. It must never receive readable saved places, notes, lists or trips. The only readable places it holds are road reports and listing fixes that someone chose to make public, and readers ask by 25 km square. The one exception on trips is `/v1/traffic`: it sees a drive's start, end and a few points, hands them to Ola Maps, and must never store or log them
- `android/` is the Android app: a web view on the site's own address, answered from the app's files and offline areas by `Web.kt`. `0-app.js` maps its `FS` bridge onto the browser's own calls, so the rest of `src/` rarely needs `if (App)`; `3j-packs.js` is the offline screen. No Google libraries
- `3k-traffic.js`: `Flow` is live traffic along a route from Ola Maps, through the server's `/v1/traffic`; `Lights` is signals and learned waits. Ola's terms: credit "Ola Maps" and the ODbL wherever its data shows, and never feed it into `Learn`. A lost request is asked for again (`flowLater`, `signs`, `Flow.again`): `null` means it didn't arrive, `[]` means there is nothing there, and the two must never be mixed up
- `3l-eco.js`: `Eco` saves battery on drives. A real drive is drawn 30 times a second (15 when saving) and not at all while nothing on it moves; `Eco` holds back the map engine's own repaints, so anything new that must show at once during a drive should go through `map.triggerRepaint()`, not a loop. The app slows GPS when the phone sits still, counts satellites only while Settings asks, stops the page 10 s after it goes out of sight with no drive on, and ends a drive that hasn't moved for 40 minutes
- `3m-limit.js` speed limits, from roads with a `maxspeed` tag that `tools/index.py` keeps in each cell (`l`). Never guess one; where two roads side by side disagree, show nothing
- `3n-car.js` where I parked. It stays on the phone: never sync, share or send it
- `3o-hear.js`: `Hear` is voice search (`read()` turns a sentence into a wish), `Quick(k)` opens `#g=home`, `work`, `last`, `car` or `mic`, `Short` fills the icon's long-press menu. The app uses the phone's own speech prompt, so it never asks for the microphone
- `3p-update.js` and `Updater.kt` install a new release from inside the app. It must come from this repo's releases and match the sha256 GitHub gives for the file; Android asks before installing
- `3q-ways.js`: flyovers to take or stay below, and narrow lanes, from `b` and `u` in each cell (`shape()` and `flyovers()` in `tools/index.py`, `ways()` in `search.js`). A bridge is only a flyover when a road runs beside its start
- `3r-feel.js` and `Feel.kt`: how rough each road is, from the phone's motion sensor during a drive. Each ride is measured against itself or against roads it shares with earlier rides, because pockets and mounts shake differently. `3t-rides.js`: trip history. Both stay on the phone: never sync, share or send them
- `3s-dry.js`: when to leave to miss the rain, from Open-Meteo's 15-minute forecast (MET Norway by the hour as a backup)
- `3u-help.js`: DIGIPIN (India Post's grid; `Digi.of` must give `4T3-96F-42L7` for 13.11179621, 80.20264269) and SOS. SOS never sends anything by itself, and its numbers stay on the phone
- `3v-city.js` (`City`): live buses, traffic colours with no route (map layer `pace`) and "Leaving later", from reclaim.city, called by the phone directly. It is one person's small server: ask only for what is on screen, no faster than every 15 s, and always credit it. Bus speeds are CC BY 4.0; live bus positions belong to the operators, so show them and never store them. `tools/rush.py` packs the usual slowdown by the hour into `index/rush/{city}.json` in the monthly index run
- `3w-talk.js` (`Talk`, `say`): everything spoken on a drive. "Short" is the normal setting: one call a turn, about eight seconds ahead, and nothing for roads that only carry on or change name. A turn always cuts off what is being said; a warning waits behind one sentence at most (`Voice.kt` does the same). Keep it quiet: a new spoken warning needs a switch under Settings, Voice
- `Drive.kt` and `Track.java` follow a drive in the app without the page: the turn card, spoken turns, noticing a missed turn and finding a new way. `sendWay`/`sendMore` in `4-map.js` keep them up to date; the page only draws. `Track.java` has nothing from Android in it: `tests/track/Sim.java` rides thousands of made-up kilometres and fails if it gets slower or raises more false alarms. `Talk` and `Track` must say the same words at the same moments, and `navFix` uses the same rule for a missed turn
- `3x-lock.js` (`Lock`): the drive over the lock screen. `Lock.may` lists the only buttons that work while locked; never add one that shows saved places, search or settings. The turn card's notification channel is `turns`, of ordinary importance without a sound, because phones may hide silent ones on the lock screen
- `3y-ask.js` (`Ask`) and `server/ask.js`: a question goes to `/v1/ask`, where an AI on Cloudflare (Gemma 4, with Qwen 3.8 behind it) turns it into a strict wish; `clean()` lets nothing else through. The phone does the rest in `DO`. The AI must never be sent a location, a saved place or a result, and never writes what the person reads. Never log or store a question. `ASK.day` keeps it inside Cloudflare's free allowance. farstone has no ratings, so never call a result "best", and say "Hours not known" instead of guessing. After changing the prompt or the models, run `tests/ask/score.mjs` against a test server (pass mark 85%, and 80% in each language); that spends the owner's allowance, so ask first
- Map layer ids must be unique, or the whole map stays blank; `check.py` tests it
- Type: Google Sans in the interface (400 and 500 only) and Roboto on the map (medium for roads and areas, regular for places), both under the SIL Open Font License. `src/lettering` holds Roboto as map letters, made by `tools/lettering.py`; `lettering()` in `4-map.js` sends every other script to the map service's Noto letters
- Use `later()` or `pause()` instead of `setTimeout` for anything a locked drive depends on; they also run on GPS fixes
- `tools/offline.py` cuts the offline areas; `tests/phone.mjs` drives the app on an emulator in the pull request
- Must stay open source and non-commercial while it uses Transitous
- Street View is only a plain link out to Google Maps (a Maps URL, no key). Google's terms don't allow its imagery on or beside a map that isn't theirs, so never embed it
- Original design only: no other map product's artwork, names or layout
- Escape all service text with `esc()` before it goes into HTML

## Ship
target: github-pages
merge: on-"Merge"
checks: python3 build.py && python3 check.py
release: merging to main also publishes `farstone.apk` as an `android-v*` release when `android/` or `src/` changed; run Build offline areas by hand after changing `tools/offline.py`
