# farstone

A fast world map for the phone and desktop browser: search, routes, 3D navigation and nine themes. The look comes from highway kilometre stones.

## What it does
- World map with 3D buildings, satellite and terrain
- Search, nearby places, saved places, home and work
- Car, two-wheeler, cycle and walking routes, up to 10 stops, with weather and climb on the way
- Turn-by-turn driving with lanes, voice, rerouting, speed breaker and camera alerts, and a mirrored windscreen display
- Reach: everywhere you can get to in a set time
- Installs to the home screen; areas already seen open offline

It has no live traffic, public transport or reviews.

## Build
    python3 build.py    # writes site/
    python3 check.py    # needs Node

No packages to install. Source is in `src/`; `build.py` joins it into one page.

## Data and services
Map tiles: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors (ODbL). Search: Photon, Nominatim. Routing: FOSSGIS Valhalla and OSRM. Places: Overpass. Weather: Open-Meteo, MET Norway. Imagery: Esri. Terrain: Mapzen on AWS. Descriptions: Wikipedia. Map engine: MapLibre GL JS.

These are free, shared services with fair-use limits. They suit personal use; a public launch needs paid or self-hosted ones.
