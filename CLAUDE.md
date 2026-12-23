# farstone
Name is always lowercase. Plain JavaScript in `src/`, joined by `build.py`; no framework, no packages.

- `0-themes.js` palettes; add a theme by adding one entry to `LOOKS`, then run `check.py`
- `1-style.js` map layers and icons; `2-core.js` routing, search and other services with fallbacks
- `3-ui.js` views and bottom sheet; `4-map.js` map, places, directions, navigation, actions
- `search.js` worker over the files made by `tools/index.py`; `3a-local.js` talks to it; `3b-transit.js`, `3c-learn.js`, `3d-sync.js`, `3e-near.js` (road reports, listing fixes), `3f-mine.js` (ratings, notes, lists, photos), `3g-light.js`, `3h-trip.js` (costs, leave-by) one feature each. They add views to `V` and actions to `MORE`
- `server/worker.js` Cloudflare Worker; test with `server/test.mjs`. It must never receive readable saved places, notes, lists or trips. The only readable places it holds are road reports and listing fixes that someone chose to make public, and readers ask by 25 km square
- Must stay open source and non-commercial while it uses Transitous
- Original design only: no other map product's artwork, names or layout
- Escape all service text with `esc()` before it goes into HTML

## Ship
target: github-pages
merge: on-"Merge"
checks: python3 build.py && python3 check.py
