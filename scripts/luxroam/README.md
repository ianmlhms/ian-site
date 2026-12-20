Run from the worktree root on Ian's Mac. Inputs are the Geofabrik OSM Luxembourg extract and SRTM GeoTIFFs in the sibling zuch-work cache. Output is derived OSM data under ODbL 1.0.

```sh
export C="$HOME/Library/Caches/luxroam-work"
mkdir -p "$C"
export UV_CACHE_DIR="$C/uv"
uv venv --python 3.13 "$C/env"
uv pip install --python "$C/env/bin/python" osmium numpy scipy rasterio shapely pyproj
"$C/env/bin/python" scripts/luxroam/extract.py
"$C/env/bin/python" scripts/luxroam/bake.py
```

The first pass caches features for repeat bakes. The manifest orders gzip stream fragments. The DEM stores signed quarter-metre row deltas. Graph indices refer to shared junctions. Place anchors use the largest strongly connected component so each selectable start can route to every destination. Kilometre files contain a 100 × 100 paint mask followed by building rings in local decimetres.

## Local evidence

Serve the worktree root on 127.0.0.1 port 8743 with Python's http.server. Set C as above, put Playwright on NODE_PATH, and optionally point CHROME to the local Chromium executable.

```sh
mkdir -p "$C/shots"
python3 ~/Library/Caches/browser-slot.py node scripts/luxroam/test.cjs > "$C/test.log" 2>&1
```

The test runner checks regional delivery, acceleration and braking with each design, traffic collisions, building contacts, signals, the trip result and simultaneous touch controls. Set WEBKIT to the Playwright WebKit executable for WebKit touch checks. Game controls use W/A/S/D or the arrow keys, Space for the handbrake, C to change cameras, R to reset, M to enlarge the map and Escape to pause. Brake to a stop, release, then brake again for reverse. Holding the brake at rest for one second also engages reverse.

Kilometre members are gzip-compressed independently in 8 × 8 km regions. The world index stores the bundle number, offset and compressed length. Content-addressed packs split before 1,500,000 bytes. After a bake run `python3 -B scripts/luxroam/bundles.py` to validate all slices, then `python3 -B scripts/luxroam/hashes.py` to update the game cache manifest.

## Round 2 building bake

Install lxml and requests in the cache environment as well. After extract.py, run act.py, roofs.py, landuse.py, buildings.py and bake.py in that order with `"$C/env/bin/python" -B`. For building-only updates use regions.py in place of bake.py. Then refresh hashes as above. ACT reads from the Zuch and Luxtram caches first. It uses byte ranges to retrieve only missing CityGML members of [the ACT national 3D building survey](https://data.public.lu/fr/datasets/base-de-donnees-nationale-des-batiments-3d-2023/) (CC0). Coordinates are EPSG:2169 with GML's northing-first axis order.

The 10,000-byte land mask precedes two uint16 counts, tree instances and buildings. Tree positions and heights are decimetres. Each building stores style flags, level count, eave and ridge heights, vertex and roof polygon counts, its footprint and each measured plane. The renderer keeps the expensive data compressed in local coordinates until its cell is close.

## Landmarks, public transport and streets

Use the graph and regions from the previous steps. Run `node scripts/luxroam/capital.mjs` to project the Lux Drive models and city survey. Run `sites.py`, `streets.py` and `verges.py` with the cache Python and `-B`. The latter two overlays keep the original graph order and compact half-metre paths. If changing the OSM input, clear the derived caches in the work cache first and repeat the graph bake.

Run the worktree server and set the browser environment as above. `node scripts/luxroam/fair.cjs` bakes the seasonal Glacis model from the original Schueberfouer pitch list. Refresh the hashes after all data changes. The test scripts `transfer.cjs`, `views.cjs`, `transit.cjs`, `streets.cjs` and `season.cjs` exercise transfer modes, landmarks, transit, street detail and the seasonal window respectively. Run each with the browser slot as for test.cjs. All derived photographs, logs and measurements stay in the work cache.

After streets.py run anchors.py to move place anchors off one-way slip lanes, then refresh hashes. The relocation is constrained to the largest strongly connected component and only considers through streets within 65 m.
