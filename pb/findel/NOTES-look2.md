# Findel look2 notes (world + env, 25 Dec 2026)

## New files (run `python3 scripts/game_importmap.py` on merge)
- `pb/findel/env/clouds.js` — painted cloud pack texture + sky-dome cumulus & cirrus GLSL
- `pb/findel/world/life.js` — instanced distant birds, articulated airport tram, viewing terrace people

No new player texts (Luxembourgish or English) were added.

## What changed

### 1. Soft painted clouds (`env/clouds.js`, `env/sky.js`, `env/index.js`)
- Replaced the low-resolution ray-marched stereographic cloud render target (`pb/surf/clouds.js`, which caused rectangular blurred blocks, horizontal pancake slices, and vertical horizon curtains from the cockpit) with a native-resolution painted cloud shader directly in the sky dome (`renderOrder = 4`, early-Z skipped behind terrain/buildings).
- One 256×256 tileable RGBA noise pack (`createCloudPack`, ~48 ms build, seamlessly tiled in both axes including anisotropic cirrus) drives rotated incommensurate octaves on curved Earth shells (`cloudShell`), eliminating grid tiling, slice stacks, and vertical horizon smears.
- Supports day cumulus (sunlit tops, cool shaded undersides, silver lining forward scatter), wispy high cirrus & altocumulus ripples, golden/coral dusk lighting, quiet dark slate-indigo night clouds with lunar rim glow, continuous textured overcast in rain/snow/storm with internal lightning glow, and a `CLOUDS_LOW` single-pass mode for low quality.
- Removed the two offscreen cloud render targets and 3D noise texture (~4.7 MB VRAM saved); `env.prepare()` and all `env.uniforms` keep their existing contracts.

### 2. Painted building fronts (`world/solid.js`, `world/town.js`, `world/heroes.js`)
- Added `PAT.workshop` (21) in `solid.js`: concrete dado plinth, panel joints, framed upper workshop window row (lit warmly at night), roller-shutter service bays, and pedestrian entrance door with awning. Applied to low maintenance-area annexes (`style === 3` with `h <= 6.5`, including the bare grey hall next to the red maintenance hall) and all `style === 4` utility buildings.
- Upgraded `PAT.house` (village houses: base plinth, framed windows, deterministic painted shutters on ~55% of houses, ground-floor front entrance door), `PAT.office` (offices behind the terminal: glazed ground-floor lobby/entrance with canopy shadow, spandrel bands, mullions, drawn blinds), `PAT.flats` (horizontal floor ledges, window frames), and `PAT.bays` (clerestory window strip + dado).
- Added roof parapets, subtle metal fascia coping bands, and richer muted Luxembourg wall/office/hall colours in `town.js` and `heroes.js` (maintenance hall annexes).
- Cost: **0 extra draw calls**, **+1.9k triangles** in `solid` main mesh (well under the 15k budget).

### 3. Horizon, distance, terrain & grass (`world/paint.js`, `world/terrain.js`, `env/atmosphere.js`, `env/sky.js`)
- **Grass (`paint.js`)**: replaced the full-airfield horizontal sine stripes (`sin(p.y * 0.42)`) and axis-aligned noise with multi-angle rotated incommensurate noise layers and natural damp/wild meadow patches; faint mowing verge appears only right beside the runway when zoomed in close (`< 260 m`).
- **Fields & forest edges (`terrain.js`)**: added rotated anti-tiling noise, field-boundary hedgerow detection & normal relief from neighbouring land-map samples, distance-faded per-patch arable furrows + soil micro-normals, and shaded forest-edge ambient occlusion skirts + stronger multi-scale crown bump so hills, fields and tree lines read with 3D depth from 200–600 m height.
- **Layered haze (`atmosphere.js`, `sky.js`)**: kept weather ground fog anchored at airfield `y = 0`, added a subtle permanent valley-mist layer pooling in hollows below the Findel plateau (`y < 0`, past 600 m), plus directional Rayleigh/Mie aerial haze and a smooth far-horizon dissolve (`5.5..14.2 km`) matched to the sky dome's directional `horizonHaze()`. Preserved `atmAmount(vec3)` and 1-arg `atmAir(vec3)` for `render/effects.js`.

### 4. Instanced world life (`world/life.js`, `world/nature.js`, `world/airfield.js`, `world/extras.js`, `world/lights.js`, `world/index.js`)
- **Distant birds (`life.js`)**: 1 `InstancedMesh` (10 / 18 / 26 birds on low / medium / high, 4 tris each, vertex-shader flapping + gliding) circling over three surrounding forests strictly `|z| >= 744 m` (never near the runway).
- **Airport tram (`life.js`, removed static tram in `extras.js`)**: 1 `InstancedMesh` of 7 articulated Luxtram-coloured cars riding the real chained `data.tram` rails (`x = 884..1278 m, z <= -650 m`), pulling smoothly up alongside the airport platform (`x = 884..924 m`), dwelling ~18 s, and departing.
- **Car-park cars (`airfield.js`, `nature.js`)**: reuses the existing `cars moving` `InstancedMesh` (0 extra draw calls) with 6 / 12 / 18 cars that cruise terminal car-park aisles, turn into empty bays, wait parked, and pull back out. Added an explicit runway-clearance filter on all moving road paths.
- **Viewing terrace people (`life.js`)**: 1 `InstancedMesh` (10 / 20 / 28 painted figures) on the `item:terrace` deck (`y = 11.15`), hidden when terrace is not owned (`0` draw calls); watchers look south over the apron while strollers walk between the parasols.
- **Moving windsocks (`nature.js`)**: 10-ring 5-stripe fabric tube with custom vertex shader driven by `env.windKt` — natural catenary droop in calm wind, horizontal inflation and travelling fabric wave flutter in breeze/storm, plus gust yaw on the mast.
- **Blinking obstacle lights (`lights.js`)**: upgraded `BLINK` to a crisp aviation pulse cadence (readable even at dusk/day) and expanded red beacons to 25 tall landmarks (both towers including `item:tower2`, both radar domes, maintenance hall & white hangar corners, Terminal A corners, Skypark ends, Cargo Center corners, fire station tower, Kirchberg towers) inside the existing `lights` Points draw call.
- Added `aInfo.z < 253.5` untinted-part support in `solid.js` so instanced tram roofs/lights and terrace people's faces/trousers keep natural colours while bodies/jackets vary per instance.

### 5. Triangle & draw-call counts (counted in Node with mock `THREE` across full world + sky + shadow)
Worst-case all-chunks-visible totals (before frustum culling; real wide view with planes/vehicles adds ~15–20k tris on low and ~45–60k tris / ~20–28 calls on medium):

| Quality | Baseline (calls / tris) | After look2 (calls / tris) | Main pass | Shadow pass | Breakdown (after) |
|---|---|---|---|---|---|
| **low** | 32 calls / **181.5k** | **27 calls / 104.0k** (-43%) | 27 calls / 104.0k | 0 / 0k | solid 38.8k, paint 24.6k, trees 16.1k, near 13.6k, cars 4.2k, far 3.4k, rest 3.3k |
| **medium** | 68 calls / **378.7k** | **54 calls / 312.3k** (-18%) | 41 calls / 243.3k | 13 calls / 68.9k | solid 78.2k (+68.2k sh), trees 51.1k, paint 48.9k, near 34.7k, cars 15.6k, far 10.9k, rest 4.0k (+0.7k sh) |
| **high** | 68 calls / **549.2k** | **70 calls / 549.6k** | 41 calls / 365.3k | 29 calls / 184.3k | trees 105.4k (+105.4k sh), solid 78.2k (+78.2k sh), near 69.4k, paint 48.3k, cars 33.6k, far 26.0k, rest 4.7k (+0.7k sh) |

Key savings:
- **Medium**: turned tree shadows off (`castShadow = quality === 'high'`, -52.7k tris & -8 calls) and limited building shadow casting to the core `|cx|<=1, |cz|<=1` airport/terminal/maintenance chunks (-10k tris & -10 calls), plus lighter road draping (-4.4k). Keeps wide view + shadows + full gameplay well under 420k tris and 100 calls.
- **Low**: adaptive RTIN `loose: 3.8` (-15.3k terrain), distance-sorted town trimming keeping 100% of near-airport buildings (`share: 0.34`, -21.6k solid), simpler far-road/tram painting (-27.6k paint), `520` nearest trees (-11.8k), `170` nearest parked cars (-3.1k). Total world + sky is **104.0k** (~120–125k with planes/vehicles, under the 130k target).

## Tests run (Node)
- `node --check` passed on all 26 files in `pb/findel/env/*.js` and `pb/findel/world/*.js`; no `Math.random` in any file.
- Full headless integration run: all 36 `weather x time` presets (`sun/clouds/rain/fog/snow/storm` × 6 hours), dynamic `quality()` transitions (`low`/`medium`/`high`), 200 s simulation verifying **0 runway violations**, birds min `|z| = 744 m`, tram travelling `x = 884..1278 m` and dwelling at the airport stop, 12 car-park cars moving cleanly in terminal car parks, `terracePeople` gated by `item:terrace`, `standMarks`/`bridge`/`dispose()` all clean.

## Needs a look on screen
1. **Clouds from cockpit (`fly` view) & wide view** at noon (`sun` and `clouds`), golden hour/dusk (`19:30`–`20:15`), night (`23:00` — verify clouds are quiet dark slate and stars/moon read cleanly), and rain/storm (`rain`/`storm` — verify smooth overcast & lightning glow, no horizon seam or banding).
2. **Painted facades**: close-up of the low maintenance annexes next to the red hall (`maint` view), offices behind Terminal A (`front` view), and village houses from approach (`fin24` / `fin06`) — day and night window glow, door/shutter proportions, roof coping lines.
3. **Terrain, grass & horizon haze**: airfield grass from `term` and `all` views (confirm zero repeating stripes), fields & forest edges from 200–600 m (`fin24`, `fin24far`), valley mist & dense `fog` weather on the runway.
4. **World life in motion**: tram stopping aligned with the airport shelter (`tram` view), car-park cars pulling into bays behind Terminal A, people on the viewing terrace once `terrace` is bought (`termlow`), windsock drooping in `fog` (3 kt) vs rippling in `clouds`/`storm` (11–27 kt), blinking red obstacle beacons at dusk/night, distant soaring birds.
5. **Real GPU shader compile & frame budget**: verify zero WebGL warnings in Safari/WebKit (iPad) and Chromium, and confirm live `renderer.info` calls/triangles in `findel_look` wide view on `medium` and `low`.
