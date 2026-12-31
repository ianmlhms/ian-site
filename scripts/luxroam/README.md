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

## Heights, water and names

These steps work on the shipped data, in this order, after regions.py and anchors.py:

```sh
"$C/env/bin/python" -B scripts/luxroam/aliases.py
"$C/env/bin/python" -B scripts/luxroam/turns.py
"$C/env/bin/python" -B scripts/luxroam/water.py
node scripts/luxroam/rails.mjs
node scripts/luxroam/railcheck.mjs
python3 -B scripts/luxroam/hashes.py
```

- `aliases.py` adds the Luxembourgish names of the places to world.json for the search and shortens doubled place names.
- `turns.py` adds the turn bans of the map for the route guidance. `node scripts/luxroam/turns.mjs` checks that routes keep to them.
- `underpasses.cjs` does the same for the roads under railway bridges. Run it after changes to platforms, tracks or the ground.
- `node scripts/luxroam/roads.mjs` compares the compact road store (road-store.js) with a plain reading of the map file. Run it after changes to world.js or the graph.
- `roundabouts.mjs` measures the height steps between overlapping lanes at every roundabout (roundabouts.js puts each one on a plane). After a change there run rails.mjs again as well.
- `water.py` levels lakes and wide rivers in the terrain, one water body at a time.
- `rails.mjs` solves the height of every track together with the roads it crosses and writes transit.bin. Run it again after any change to the terrain or the graph. The level crossings, bridges and tunnels come from the map. `railcheck.mjs` measures the headroom again on the shipped bytes and exits with 1 if a crossing is wrong.
- `furniture.py` reads bus shelters, crosses, bins, post boxes, fountains, town halls and car parks from the map. `streets.py` calls it.
- `villages.cjs` walks through 14 places and fails if a wall, a plant or a parked car stands on a road, or a car in a house. Run it after changes to gardens or streets.
- `tunnels.cjs` sends rays up from the lanes of every tunnel and fails if a hill, a wall or a house hangs into it. Run it after changes to the ground, the tubes or the street edges.
- `snow.cjs` checks the choice of season, time and weather, that switching them keeps no memory and that the tyre tracks stay at their fixed size. `season.cjs` checks when the funfair stands on the Glacis.
- `?test` alone means a clear summer morning, so pictures stay comparable. `&season= &time= &weather=` choose something else without storing it. `SKY='&season=winter&weather=snow'` runs `keyboard.cjs`, `performance.cjs`, `memory.cjs`, `tunnels.cjs`, `starts.cjs`, `steer.cjs` and `villages.cjs` in the snow.
- `cars.cjs` looks at the number plates of the three cars, front and back, in six towns and fails if the body swallows one. Run it after changes to car-body.js, car-designs.js or car-material.js.
- `node scripts/luxroam/landcover.mjs` checks the painted land cover (borders, forest roof, vines, hedges).

## Lane clearance and launches

Run regions.py after building or changing the graph. The setbacks pass applies the same affine transformation to each measured wall and its roof where road widths would put a façade in a through lane. A small number of constrained corners use the existing procedural roof. Run the independent footprint check on the shipping bytes with the cache environment.

```sh
"$C/env/bin/python" -B scripts/luxroam/audit.py --clearance
python3 ~/Library/Caches/browser-slot.py node scripts/luxroam/starts.cjs --bake
python3 -B scripts/luxroam/hashes.py
python3 ~/Library/Caches/browser-slot.py node scripts/luxroam/starts.cjs
```

Bake the starts last, with the local server running. The bake matches legal lanes against the streaming game, including buildings, traffic barriers and poles. It writes one edge index, a distance from the edge start in centimetres and two flags per place. Bit 0 reverses the direction. Bit 1 allows A* to choose the opposite lane as well. The original points remain the destinations. Regenerate hashes.py output after any data, JS or CSS change. It updates the data hashes, import map and stylesheet URLs for this game only.

The verification run checks directed connectivity, road grade, camera and vehicle clearance and two seconds of W input at each place and each permitted alternate lane. Results go to starts-verify.json. A list of names on the command line checks just those choices and saves individual views. A partial bake never updates the world index.

## Driving evidence

Run the following scripts with the same Playwright environment, one at a time. Set C, CHROME and WEBKIT as above. The default origin is http://127.0.0.1:8743 and HOST may point to a deployed copy. Screenshots go in subfolders of `$C/shots-r2`. VIEWS can override the subfolder. An optional list of case names selects individual routes.

- `steer.cjs` opens an interactive keyboard session. Enter a place name and read the view after each input. Enter chords such as `w120 wd8 w40 -15 s20` to hold each combination for that many 60 Hz frames. A dash coasts and b operates the handbrake. For fine adjustments over distance, `v40 20 r18/14 5` requests 40 km/h, 20 m straight, 18 degrees right over 14 m and 5 m straight. These inputs also use only key presses. Speed and yaw feedback control the pulses. The operator chooses every direction and length. Read-only notes after each instruction show upcoming road distances, headings, lane offsets and limits, and nearby traffic. Enter q to close. The session saves the input log, pulse records and screenshots.
- `keyboard.cjs` repeats all six trips with driver.js. This separate feedback driver reads the route, signals, nearby cars and current motion to decide W/A/S/D/Space events at 25 Hz. It leaves the player transform, velocity and physics untouched. It runs simulation time faster than real time and samples ground meshes every eight metres, including tunnel floors. It records missing tiles, air time, stops, hits and fines. Set ENGINE=webkit to check the second engine.
- `memory.cjs` measures the real memory of the page in WebKit on a long drive (macOS only) and fails at 550 MB. Arguments: trip, minutes, host. Run it after changes to loading, ground, houses or gardens.
- `performance.cjs` measures wall-clock animation frames during driving at the six starts. The default run covers both engines at 1180 × 820 DPR 2 and 1440 × 900 DPR 1. SECONDS_PER_PLACE defaults to 12. ENGINE and DEVICE can limit runs to chromium or webkit and tablet or desktop. Each JSON includes the browser, viewport, GPU and frame intervals. DPR is the browser setting. The game's render scale starts at up to 1.25 and can decrease under load.

## Surveyed roof colours and vegetation

The orthophoto and tree inputs come from ACT (CC0). Keep the JP2s, GeoPackage,
per-commune results and bake logs in the work cache. Measure roofs after the
footprint and setback bake because each result refers to the building's ordinal
in its kilometre tile. A new footprint bake requires fresh colour measurements.

```sh
W="$C/lux-real"
nice "$C/env/bin/python" -B scripts/luxroam/roof-colours.py communes "$W/communes"
nice "$C/env/bin/python" -B scripts/luxroam/tree-survey.py "$W/ACT2024_LiDAR_Trees_points.gpkg"
"$C/env/bin/python" -B scripts/luxroam/roof-colours.py apply "$W/communes/"*.json
"$C/env/bin/python" -B scripts/luxroam/audit.py --clearance
python3 -B scripts/luxroam/hashes.py
```

Pass commune slugs after the work directory to limit the download and measurement
pass. It samples the 40 cm overview and stores raw median RGB, support and
channel spread. Applying the results calibrates the colours and quantizes them.
The download keeps one JP2 at a time and skips completed results. Install
OpenJPEG’s `opj_decompress` for the largest images. It decodes only the areas
with buildings and limits peak memory on the shared Mac. To stage the tree bake
while reviewing the current game, use `--stage path`, then `--apply path` in a
second invocation before changing the packed world.

A surveyed kilometre tile sets the high bit of the tree count. Each of its
trees uses two local eighth-metre coordinates, a half-metre height, a
half-metre crown width and a conifer bit in five bytes. Bit 14 of the header
identifies this encoding. The
following 200 bytes store height and conifer share for 100 m forest cells.
After the standard building records, a tile with roof measurements adds one
little-endian RGB565 value per building. Zero selects the existing roof paint.
