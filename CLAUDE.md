# farstone
Name is always lowercase. Plain JavaScript in `src/`, joined by `build.py`; no framework, no packages.

- `0-themes.js` palettes; add a theme by adding one entry to `LOOKS`, then run `check.py`
- `1-style.js` map layers and icons; `2-core.js` routing, search and other services with fallbacks
- `3-ui.js` views and bottom sheet; `4-map.js` map, places, directions, navigation, actions
- Original design only: no other map product's artwork, names or layout
- Escape all service text with `esc()` before it goes into HTML

## Ship
target: github-pages
merge: on-"Merge"
checks: python3 build.py && python3 check.py
