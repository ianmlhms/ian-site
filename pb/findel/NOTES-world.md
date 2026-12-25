# World: what is there, how to use it, what is open (25 Dec 2026)

**Files:** `index.js` assembly · `data.js` + `inflate.js` loader (no import from `pb/fouer`; noise comes from `pb/surf`) · `core.js` slots, noise · `terrain.js` · `paint.js` + `airfield.js` everything flat · `solid.js` building material and builder · `heroes.js` known buildings · `skypark.js` the office house · `town.js` generic buildings, Kirchberg · `bridges.js` · `lights.js` + `pools.js` lamps and the light they throw · `nature.js` trees, cars, windsocks · `extras.js` signs, fence, building sites, tram stop, bought items · `marks.js` free stands · `stage.js` what is shown when.

## For the shell
- `await world.ready` before using `groundY` (0 until then). `update(dt, env, camera?)`: the camera is not needed.
- `world.standMarks.show(ids, best)` / `hide()`: works, day and night the same brightness.
- **`world.bridge(standId, t, door?)` must be called by the shell**, nothing moves by itself. `t` 1 = to the door, 0 = parked; the world drives there in 5 s, so passing just 1 or 0 is fine. `door` = the plane's `userData.anchors.bridge` as it is (`{x, y, z}` in plane space); without it a usual door for the stand size is used. Send 0 before push-back.
- `setStage(career)`: stands, zones and all of `lights`, `floodlights`, `gardens`, `terrace`, `tower2`, `terminal:1-4`, `shops:1-3` appear when owned; null shows everything. `ils`, `snow`, vehicles and staff show nothing.
- `quality(q)` thins trees and parked cars and turns tree shadows off; terrain detail is fixed when the world is made.
- The PAPI is not drawn here (fly part). Approach, runway edge and threshold lights are always there; centre line, touchdown zone and taxi lights belong to the item `lights`.
- New modules: run `python3 scripts/game_importmap.py`. Credits must say "Map data © OpenStreetMap contributors".

## Numbers (medium)
World alone 248k triangles in all; a picture with sky and shadow has 29 to 46 calls and 150k to 345k triangles. Low 154k, high 418k (terminal view). Geometry about 8.6 MB, 8 textures, files 0.97 MB, built in about 0.27 s, `update` 0.012 ms (Mac Mini).

## Open
- Compared with photos: Terminal A (land and apron side), Terminal B pier, walkway, Skypark (architects' drawings, apron panorama, three corners), tower, red maintenance hall (two sides), radar domes; the cargo centre only from far away. No usable photo of the second hangar, the turboprop hangar front and the fire station (sizes from LiDAR and OSM). The tram stop has photos but was not compared.
- **Real jet bridges exist only at A2, A4, A6, A8, A10** (OSM + photo). B gates have a glass staircase with the number, A12/A14 an outside stair. `world.bridge()` does nothing for them, although `airport.js` still says `bridge: true` there (sim owner: change the flag, let people walk).
- Guesses: west face of the pier (mirrored from the east face), pier roof, the exact stairs at A12/A14, planting on the Skypark roofs, its land side between the corners. Gate numbers follow our stand numbers; in reality gate and stand numbers differ (the photo shows 09 and 05 on the east face, where our stands B8 and B6 are). The name on Terminal A is real, but larger and paler than the real dark letters behind the glass, so it can be read from above.
- Pictures with much forest edge go over 260k triangles because trees and houses are drawn again into the shadow.
- Never run on a real iPad. Moving cars stay on one road and jump back to its start.
- Bake again: `~/Library/Caches/findel-work/venv/bin/python scripts/findel/bake_world.py ~/Library/Caches/findel-work` (60 s).

## Test
`world/preview.html?view=term&time=10&weather=sun&q=medium&stage={"tier":3,"owned":[]}`; views in `preview.js`. Shots: `~/Library/Caches/findel-work/tools/s.sh "term:22:sun"` into `findel-work/shots/world/`.
