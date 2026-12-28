# farstone

A fast world map for the phone and desktop browser: search, routes, 3D navigation and nine themes. The look comes from highway kilometre stones.

## What it does
- World map with 3D buildings, satellite and terrain
- Search, nearby places, saved places, home and work
- Car, two-wheeler, cycle and walking routes, up to 10 stops, with weather and climb on the way
- Turn-by-turn driving with lanes, voice, rerouting, speed breaker and camera alerts, and a mirrored windscreen display
- Reach: everywhere you can get to in a set time
- Installs to the home screen; areas already seen open offline

- Its own search index of India, built monthly from OpenStreetMap, so search and nearby places work fast and offline
- Public transport from open timetables (Transitous), with next departures at stops
- Arrival times that learn from your own drives, kept on the device unless you choose to share
- Kannada and Hindi: the app, map labels, search and spoken directions. Corrections are welcome in `src/words.tsv`
- Namma Metro planned on the phone, offline, with fares, next trains and an auto for the last stretch
- Road reports (potholes, waterlogging, closures and more) that warn others on the same route, and a way round reported closures
- Filters for open now and pure veg, and places along your route
- Your own ratings, notes, lists and photos, with encrypted list links; photos stay on the device
- Leave-by times with a calendar reminder, fuel cost, FASTag tolls on national highways, and Bengaluru auto meter fares
- Book a ride: Namma Yatri or Rapido opens with the drop filled in
- Android Auto: the map, the next turn and your places on the car's screen
- Turns and arrival time on a Wear OS watch, with a buzz before each turn
- Music on drives: what Spotify, YouTube Music, Apple Music or any music app is playing, with its buttons; a drive playlist when you set off; quieter music as you arrive; and, with Spotify Premium and your own Spotify developer app, your playlists and one made to last the drive
- Light: sunrise, sunset, golden and blue hour, sun direction, and good spots nearby
- Listings can be marked closed or wrong, and go for everyone once two people agree
- Sync between devices with a private code, and live trip links. Both are encrypted on the device

- Live traffic from Ola Maps on your route, in arrival times and while driving, with a faster way offered when one opens up (India only; needs a free Ola Maps key)
- Traffic colours on main roads without a route, live buses on their way to a stop, and how long a drive usually takes at each hour, in Bengaluru, Chennai, Delhi, Mumbai, Hyderabad, Pune, Ahmedabad and Chandigarh. From city bus speeds by [reclaim.city](https://reclaim.city/), CC BY 4.0; other roads there stay plain
- Traffic lights on the map as clear coloured icons; tap one to see your usual wait and its likely cycle, worked out from where and how long you stop on your own drives and kept on the phone
- Arrival times that allow for the lights on each route, with the count and wait shown on each route choice
- Spoken directions as full, short, warnings only or off, in any voice on the phone
- The live map and next turn on the lock screen during a drive, without unlocking
- New directions within a few seconds of leaving the route
- Smooth roads: the app feels bumps on your rides, warns of rough patches and shows a smoother way when there is one. Kept on the phone
- Stay dry: the best time to leave to miss the rain, and the nearest cover
- "Take the flyover" or "stay below the flyover", and a warning before narrow lanes in a car
- DIGIPIN on every place in India, and in search
- SOS: call 112, or text people you trust where you are
- Trip history, kept only on the phone
- Ask: questions in everyday words, in English, Kannada and Hindi ("petrol, then an ATM, then home"). An AI only works out what is wanted; the places, routes and times come from farstone's own data on the phone

It has no reviews and no live signal countdowns; Bengaluru's signal timings aren't published openly.

## Icons
The icons are from Google's [Material Symbols](https://github.com/google/material-design-icons), under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). `tools/icons.py` writes them into `src/1a-icons.js`.

## Build
    python3 build.py    # writes site/
    python3 check.py    # needs Node

No packages to install. Source is in `src/`; `build.py` joins it into one page.

## Android app
`android/` is the same site inside a small Kotlin app, which adds the phone's own GPS, voice and sharing, directions that carry on with the screen off, and offline areas. It needs Android 8 or later and no Google services.

- `android/bundle.py` packs the built site, map engine and fonts into the app, so it opens without a signal
- The Android app workflow tests it on a virtual phone for each pull request, and publishes `farstone.apk` as a release on main when the repo has an `ANDROID_KEY` secret
- Android Auto only lists apps from the Play Store unless you allow others: in Android Auto's settings, tap the version number ten times to turn on developer settings, then turn on Unknown sources there. farstone draws its map on the car's screen with the same page as the phone
- The watch needs no app of its own: a second notification, which the phone passes to a paired Wear OS watch, carries the next turn
- `ANDROID_KEY` is the password, a full stop, then the base64 of a PKCS12 key store whose alias is `farstone`. Keep a copy: phones only accept updates signed with the same key
- The Build offline areas workflow cuts the map, roads and search files for each state and 12 cities every month, into the `offline-maps` release. The app downloads them from there. Directions on the phone use Valhalla through [valhalla-mobile](https://github.com/Rallista/valhalla-mobile) (MIT), with usual road speeds from [OpenStreetMapSpeeds](https://github.com/OpenStreetMapSpeeds/schema)

## Server
`server/` is a small Cloudflare Worker for sync, trip links and shared speeds. The deploy workflow publishes it when the repo has a `CLOUDFLARE_API_TOKEN` secret (Workers Scripts: Edit). Without it the app hides those features.

### Live traffic
Add a repository secret called `OLA_KEY` with an API key from a free [Ola Maps](https://maps.olakrutrim.com) account, then run the Deploy site workflow. For a drive in India, the phone sends its start, end and a few points between to farstone's server, which passes them to Ola Maps, stores and logs nothing, and stops at 90,000 requests a month, inside Ola's free 100,000. People can turn it off under Map. Without the key the app hides traffic.

### Ask
Questions go to Cloudflare Workers AI through the same server, with no key. It answers up to 850 a day between everyone, inside the free allowance of 10,000 units, and stops there. Only the question and the time of day are sent, and farstone stores and logs neither.

## Data and services
Map tiles: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors (ODbL). Search: Photon, Nominatim. Routing: FOSSGIS Valhalla and OSRM. Places: Overpass. Timetables: Transitous and its sources; open-source, non-commercial use only. Namma Metro: [bmrcl-gtfs](https://github.com/Vonter/bmrcl-gtfs) (ODbL), from BMRCL's published timings and OpenStreetMap; a few end-to-end trains it drops are restored from those timings. Weather: Open-Meteo, MET Norway. Imagery: Esri. Terrain: Mapzen on AWS. Descriptions: Wikipedia. Map engine: MapLibre GL JS.

These are free, shared services with fair-use limits. They suit personal use; a public launch needs paid or self-hosted ones.

## Toll fees
FASTag fees for a car at national highway toll plazas come from NHAI's Toll Information System (tis.nhai.gov.in), read once a month by `tools/tolls.py` in the Build search index workflow. These are NHAI's published fee rates; the site itself states no licence. State and private toll roads, such as Bengaluru's NICE road, aren't in it, so the app says their fees aren't known.

## Business listings
About half of the shops, restaurants and services come from Overture Maps Places (CDLA-Permissive-2.0, Apache-2.0 for Foursquare records, CC0 for AllThePlaces), where Overture is at least half sure the place exists. See https://docs.overturemaps.org/attribution/.

## Licence
MIT for the code. Map data and the search index are ODbL, from OpenStreetMap contributors.
