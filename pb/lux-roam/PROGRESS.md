# Lux Roam

These are chronological build notes. The [Round 2 results](#round-2) cover the current game. Earlier performance, delivery and gameplay notes describe the prototype.

## Country bake complete

OSM admin level 2, SRTM, 2,803 kilometre tiles, 262,167 nodes and 270,683 road segments. 721 place choices anchored to the main directed component. Extraction 30.17 s, bake 11.72 s (bake script timer). Data 13,799,150 bytes, largest 1,200,000 bytes.

## Runtime complete, validation in progress

The default trip goes via Kirchberg to the actual OSM school southwest of the centre. The shared graph drives A*, traffic and the map. Car and input adapted from Lux Drive. First Chromium keyboard test loaded 9 tiles, reached 75 km/h and triggered a fine. Initial headless 13.2 fps. Open work includes optimisation, six routes and release checks.

## Road and performance fixes

The first ray checks caught overlapping decks and sloped junctions. The bake now separates crossings by OSM layer, relaxes grades on approaches and flattens junctions. Bend caps follow the road slope. Smaller building batches and frustum culling reduced off-screen work. All 2,803 tile streams decoded. An independent directed-component check on the shipping binary found all 721 anchors mutually reachable. Traffic tests saw 1,201 signals, a €49 speeding fine and €145 each for red and wrong way. An AI vehicle stopped on red and moved on green.

## Browser evidence complete

Playwright Chromium, 1100 × 700, local boot to start 832 ms. Scripted centreline simulation at 50 km/h except A1 at 130 km/h. FPS measured in separate live throttle windows at each start. All six had 9 loaded tiles at peak, zero missing samples, zero falls, zero launches and zero holes. Longest low-motion interval under 8 ms. Seven PNGs in ~/Library/Caches/luxroam-work/shots/ and detailed results in routes.json in its parent.

| Trip | km | Ground rays | fps |
|---|---:|---:|---:|
| Niederanven to Kirchberg | 10.66 | 699 | 47.4 |
| Kirchberg to Gare via Pont Rouge and Pont Adolphe | 4.91 | 322 | 52.6 |
| A1 | 4.50 | 289 | 38.9 |
| Esch-sur-Alzette to Schifflange | 2.41 | 159 | 32.6 |
| Clervaux to Marnach | 4.28 | 281 | 25.3 |
| Vianden to Bettel | 3.26 | 214 | 31.4 |

Prototype limits include approximate stacked roads, open-cut tunnel portals, decorative buildings and traffic without collision response. The scripted test controls heading and speed. It does not evaluate manual steering over whole trips. Headless FPS misses the 60 fps target and dips below 30 in Clervaux. Physical iPad and MacBook Air performance remains unmeasured.

Open work is deployment and live verification.

## Release check pending

English touch emulation reached 11.09 m/s using the gas pedal. The default route visits Kirchberg and ends at the school. A simulated arrival displayed time, distance and fines. Clervaux to Esch-sur-Alzette routed 86.63 km through 1,736 nodes.

Fetch and rebase succeeded. No conflict markers. Generated the game-only cache manifest (70,291 bytes outside data/). The only remaining site error is the required GAMEDATA_GAMES registration in sw.js, which is outside the authorised scope. No push yet.

## Round 2

### 1 · Regional delivery

The authorised service worker registration passed the site check without a version bump. Round 1's first FTPS job exhausted retries. Replaced 2,803 standalone tiles with 57 independently addressable region bundles. All original compressed tiles compared byte for byte and decoded. Data now totals 13,849,422 bytes across 65 files, largest 1,200,000 bytes, largest region 558,908. The server advertised a valid 206 response. In Chromium nine tiles loaded from one local whole-file request or nine simulated 206 responses. Release verification in progress.

The original retry timed out. The bundled build a3febc1a then deployed successfully. Its SHA matched the live marker, HTML, index and 558,908-byte region matched the worktree and all nine tile responses were 206 during live keyboard acceleration. The earlier six scripted routes passed again with the packs. Images of the original game are in shots-r2/before/.

### 2 · Buildings and trees

ACT 2023 v2, CC0, all 100 communes. Reused the Zuch and Luxtram caches for 35, streamed only the GML members for 65 (697,144,481 compressed bytes) into the work cache. Adapted the Zuch reader and Lux Drive's building classification, wall mesh, quarter rules, palettes, painted shader, sky, tree models and measured avenue trees. Close meshes use the national roof polygons. Distant buildings use simpler roofs. The Oberanven-style spire fills in low church silhouettes. Original game sources are unchanged.

Readback of 2,796 in-country kilometre tiles verified 234,319 ACT buildings, 9,827 OSM fallbacks, 2,019,450 roof planes, 551 church or chapel tags, 3,344 shop fronts and 87,092 trees. Removed the seven tiles entirely outside the border. 45,698,500 bytes in 73 files including 64 regional packs, largest 1,469,701. ACT parsing 67.8 s. Browser checks of range and whole-resource loading passed. Eight close views in shots-r2/facades/ show 83–189 draw calls in initial checks. Ground, landmarks, gameplay and frame pacing are still in progress.

Release 58947804 was verified against the live SHA, page, index and region file. Nine live range responses and keyboard acceleration passed.

### 3 · Recognisable places and transit

All 27 [landmark and photo comparisons](REFERENCES.md) have matching views in the work cache under shots-r2/landmarks-before/ and shots-r2/landmarks/. Corrected overlapping ACT buildings at Gare and Mudam. Moved the Gëlle Fra to its OSM point. Fitted the Oberanven model to the mapped church at Hostert. Castle interiors, sculpture and the spa grounds are simplified. The distant terrain still shows square colour boundaries.

- Adapted Lux Drive's 15 landmark models, including deck profiles, wall shapes, the city height survey and all five Geesseknäppchen zones plus grounds, trees and props. The school model is at the OSM LAML site. Detailed geometry streams from a separate range pack.
- Reused Kart Lëtzebuerg's batching, frame, masonry and Belval furnaces, Lux Drive's façade kit for regional architecture, and MTB's stone bridge, cascade, moving water, spray and foam. Rows and trellises follow mapped vineyard parcels.
- Lux Drive's network, tram, stops, part geometry and simulation serve 24 stops in each direction between Findel and Stadion via Luxexpo, Kirchberg and Gare. Tracks measure 16,453 and 16,441 m. In 200 simulated seconds all five vehicles reached subsequent stops. Max measured longitudinal grade is 8.5%.
- Lokféierer supplied 115 surveyed platform outlines from 49 station layouts, shelters, benches, signs, crossing equipment and track profiles. The OSM extract includes 2,359 rail ways besides the tram and 450 level crossings. Omitted underground rail. Open crossing gates and railway furniture are scenery. Other stops use nearby track alignment. Rail elevations outside the capital are approximate.
- 47,600,041 bytes in 79 data files, largest 1,469,701. Local whole-file and simulated range tests passed. Seven additional views in shots-r2/transit/ include the airport, tram, rail stations and level crossing. Street fittings, collisions, keyboard journeys and final performance measurements remain.

Release cb947a67 matched the live SHA and byte comparisons for the HTML, world index and region. Chromium accelerated with nine HTTP 206 tile responses.

### 4 · Streets

The OSM overlay matched all 270,683 graph segments. It supplies 9,996 crossing locations, 4,328 give-way or stop nodes, 335 central islands, 9,447 bench points, 7,874 speed signs, 1,982 town entries, 1,894 exits and 111 motorway direction boards. Town names use local labels when available. Some are inferred from limits and nearby places. The renderer suppresses overlapping signs, obstructed benches and furniture in traffic lanes.

- Adapted Lux Drive's markings, deck rails, kerbs, street lights, benches, retaining walls, paved squares, shrubs, ground textures and tunnel shells. Reused the Lokféierer sign painter. There are 602 tunnel segments including 100 building passages. Street shadows and OSM footways, driveways, cycle tracks and paths share one local texture. Hedges and walls follow OSM lines.
- Schueberfouer Tycoon supplies 34 Glacis pitches including the wheel, coasters, stands and towers. This is a static seasonal view with an approximate 23 August through 14 September window in Luxembourg. The browser test saw no winter request and one summer request for the 336,548-byte model. Shots in shots-r2/streets/ include fouer and glacis, speed, town, exit, direction, give-way, tunnel, portal, bridge, crossing and island.
- 49,819,393 bytes in 82 data files, largest 1,469,701 bytes. Six original guided routes completed with nine tiles, 1,964 ground rays and zero falls, launches, holes or missing tiles. These are geometry checks. They do not measure steering. Chromium's software renderer is slow. An initial 1180 × 820 DPR 2 start on this M1 Mac mini measured 15.5 fps in SwiftShader, 60.0 with Chromium Metal and 59.9 in WebKit. Full driving measurements follow in item 6.
- Exposed portal sides, footway endings and walls near stacked roads can still look abrupt. Open work includes gameplay, keyboard journeys and final quality tuning.

Release 61ec1334 matched the live SHA, HTML, world index and region. Live Chromium driving loaded nine ranges successfully.

### 5 · Gameplay

- Lux Drive's hatchback, coupé, taxi, animated wheels, chase and bonnet cameras, engine, tyres and impact sounds are now in Lux Roam. The menu shows the real models. At two seconds of full throttle the cars reached 31, 41 and 28 km/h respectively. All three stopped under braking. Reverse engages on a second press or after a one-second hold at rest.
- Adapted Lux Drive's collision response and wall grid for streamed ACT buildings, landmark walls, barriers, roundabouts, tunnel walls, trees, street lamps, moving trams and other vehicles. Hits slide along the contact normal and cost damage and a fine. Damage is a trip score, with no mechanical failure. A controlled rear-end impact gave 20% damage and €150. An ACT wall gave 17% and €75. Red, wrong-way and speeding checks issued €145, €145 and €49 respectively. A drive to the finish showed elapsed time, length, fines and damage.
- Lokféierer's nine vehicle designs, paint and signals support 18 nearby vehicles. The queue test stopped two cars 6.24 m apart on red. Both restarted on green. In the roundabout and junction fixtures the priority vehicle crossed first, then the waiting driver proceeded. A second level 9 m higher registered no contact. This is local traffic with simplified priorities and signal phases. It does not simulate full traffic regulations.
- Added a free-drive choice, turn guidance, off-route recalculation, rotating map and cached country overview. Three slip-lane starts moved to nearby through roads including Niederanven (33 m). All 721 place choices verified in the main directed component. The default 16.4 km trip goes via Kirchberg to the actual school.
- Browser evidence in shots-r2/gameplay/ includes menu, hatch, coupe, taxi, overview, impact, wall, result and three English WebKit touch sizes. Data size unchanged. Full keyboard journeys, frame pacing and paired screenshots remain open.

Release 78c7952c matched the live SHA, HTML, world index and region. Chromium loaded nine HTTP 206 responses and accelerated on the live game.

### 6 · Keyboard journeys and frame pacing

Early keyboard runs found a guard rail across a slip road, opposing traffic meeting nose to nose where a dual carriageway splits, a blocking queue and a surface road dropping onto the Schuman underpass. The approach now keeps each lane separate, the road match considers direction and width, and the tunnel clearance pass uses the whole crossing. Long vehicles leave more room in traffic. The chase camera checks the vehicle behind. WebKit caught the 512 px sky image being uploaded into a 256 px canvas. The fallback now reserves the full size and both WebKit viewports passed the sky upload test.

#### Departure and street fixes

- Start choices now use lanes checked against roads, walls, trees, street furniture, camera clearance and the main directed component. The mapped points remain the destinations. Belval looks down Avenue des Hauts-Fourneaux at the furnaces, Echternach faces the basilica from Porte Saint-Willibrord and the school starts on Nouvelle route d'Esch at 50 km/h. Each view returns to the chase camera over the first 14 m. A three-second grace period follows a start or reset. Turning across the mouth of an incoming one-way street no longer issues an instant wrong-way fine.
- Verified all 721 choices and 502 permitted opposite lanes in Chromium. All 1,223 keyboard starts travelled 9.29–14.65 m in two seconds with no blocked cameras, impacts, fines or airborne frames. Checked connectivity in both directions and planned trips from each start. The three landmark starts are 213–238 m from their destination anchors. The last clearance audit moved the Binsfeld departure to avoid a lamp.
- A wall extended into Faubourg in Esch. Comparing the packed footprints with OSM through-road widths found 13,547 such intersections across Luxembourg. Fitted 10,003 frontages and their roofs together. A further 23 tight corners use the clipped outline with a simplified roof. The independent packed-file audit verified all 244,146 footprints clear of nominal through-road widths on the surface. This excludes service roads, bridges and tunnels. The updated regions bake took 10.25 s from cached inputs. Readback counted 2,019,201 roof planes.
- Traffic now leaves room at merging lanes and for the tail of a vehicle stopped across a junction. Roundabouts have lane guides, portals share their approach cross-section and forest positions use stable local variation. The painted paths, areas and markings of Lux Drive's campus now share a single texture projected onto the road-carved terrain. The game page uses the site's module hash generator so a returning driver gets matching scripts.
- The final photo comparison exposed a tree growing out of the Schiessentümpel pool. Cleared the forest mask between the mapped footbridge and the pool, leaving the trees on the two banks.
- 49,842,050 bytes in 82 data files. The largest is region-05bdf9a04417d7.bin at 1,469,866 bytes. There are 2,796 independently compressed kilometre tiles in 64 regions.

#### Interactive keyboard drives

I picked the turns, braking points and distances from the driving views and the harness's road and traffic notes. `steer.cjs` accepts held key combinations and translates hand-entered relative turns and speed targets to W/A/S/D/Space pulses at 60 Hz. The car always moves under its own physics. The practice session pauses between instructions. For the long default trip I replayed my earlier inputs through the motorway exit before continuing by hand. Times are in-game seconds. Each row is a completed exploratory drive during development, including mistakes and problems found along the way.

| Trip | Metres | Seconds | Contacts | Damage | Fines | Finish image under shots-r2/ |
|---|---:|---:|---:|---:|---:|---|
| Niederanven via Kirchberg to LAML | 16,417.4 | 1,421.35 | 6 | 46% | €815 | hand6/174-Niederanven.png |
| Kirchberg via Pont Rouge and Pont Adolphe to Gare | 4,872.8 | 589.95 | 3 | 30% | €1,025 | hand3/155-Kirchberg.png |
| A1, peak 131.4 km/h | 4,486.9 | 137.17 | 1 | 4% | €75 | hand2/023-A1.png |
| Esch-sur-Alzette to Schifflange | 2,965.7 | 386.30 | 1 | 9% | €150 | hand3/075-Esch-sur-Alzette.png |
| Clervaux to Marnach | 4,238.7 | 402.23 | 3 | 30% | €450 | hand3/034-Clervaux.png |
| Vianden to Bettel | 3,227.8 | 289.95 | 0 | 0% | €0 | hand2/077-Vianden.png |

The first Vianden drive had three contacts. Braking earlier and taking a wider turn cleared the second attempt. On the way to LAML I backed out of traffic and a lamp without resetting. The arrival view now shows the school and Forum from above the access lane.

- The Kirchberg exit guard rail used to jump into a through lane where three lanes split. Tapering the shoulder over up to 48 m let the same inputs clear the exit at 76.5 km/h. Lamps and signs follow the same changing verge as the road, including the narrowing on Boulevard Pierre Dupong. A regression test probes both locations.
- A three-second amber phase and an approach indicator make a signal visible behind a bus. The queue, painted line and fine share a stopping point. Paired posts on the same short crossing now show the same phase. Entering on amber and reversing out of a blockage both cost €0. Entering on red cost €145. Sustained wrong-way driving still cost €145.
- In the traffic fixtures, a car waited 5.29 m short of a junction with a blocked exit and moved when the exit cleared. Cars stopped 4.34–4.35 m before the signal on red and amber. The two cars in the red queue kept a 6.57 m gap between centres. Roundabout and merging traffic yielded in the priority tests.

#### Repeatable keyboard checks

After the fixes, the separate `keyboard.cjs` feedback driver used key events at 25 Hz to complete all six routes in Chromium and WebKit. Each engine covered 36.21 km with 73,893 simulation samples and 4,347 ground rays. Each loaded up to nine detail tiles. Both recorded zero collisions, damage, fines, missing tiles, holes, falls, launches and airborne frames. Longest low-motion spell while trying to move was 0.08 s. At Boulevard de la Foire on the Gare route the width check flagged 0.20 s outside the approach lane. Extra rays at all five samples hit the asphalt junction patch 4.9–5.0 cm above the physics surface. Both engines crossed the two specified bridges. The A1 run peaked at 130.4 km/h and spent 13.08 s at or above 129.5 km/h.

| Start | km | Ground rays per engine | Peak km/h |
|---|---:|---:|---:|
| Niederanven | 16.385 | 1,959 | 87.2 |
| Kirchberg | 4.885 | 590 | 46.8 |
| A1 | 4.488 | 539 | 130.4 |
| Esch-sur-Alzette | 2.982 | 361 | 46.9 |
| Clervaux | 4.239 | 507 | 82.5 |
| Vianden | 3.231 | 391 | 82.6 |

#### Frame pacing

The frame test uses real animation frames while driving for 12 seconds per location after streaming. The six full journeys above run on an accelerated simulation clock and are excluded from these numbers. Both Playwright engines ran on the same Apple M1 Mac mini with GPU acceleration. Tablet emulation used touch, 1180 × 820 CSS pixels and DPR 2. Desktop used 1440 × 900 and DPR 1. The game caps the 3D render scale at 1.25 and steps it down below 42 fps.

| Start | Chromium tablet fps | Chromium desktop fps | WebKit tablet fps | WebKit desktop fps |
|---|---:|---:|---:|---:|
| Niederanven | 60.00 | 60.00 | 60.04 | 59.98 |
| Kirchberg | 60.00 | 60.00 | 59.99 | 59.95 |
| A1 | 60.00 | 60.00 | 59.99 | 59.90 |
| Esch-sur-Alzette | 60.00 | 60.00 | 59.81 | 59.70 |
| Clervaux | 60.00 | 60.00 | 59.87 | 59.99 |
| Vianden | 60.00 | 60.00 | 59.75 | 59.78 |

All 24 windows had nine detail tiles, keyboard movement, zero contacts and the initial render scale. The 95th percentile frame time was at most 16.8 ms in Chromium and 18 ms in WebKit. Of 17,282 frames, 13 took more than 33.45 ms, with a 42 ms maximum. Peak load was 100 draw calls and 187,363 triangles in these windows. The local menu was ready in 1.27–1.39 seconds. An interrupted WebKit desktop pass lost the local server. The table uses a complete replacement run, and the harness now rejects timings with missing tiles.

#### Evidence

All images are local under `~/Library/Caches/luxroam-work/shots-r2/`. Each name below refers to a PNG unless specified.

- `landmarks-before/` and `landmarks/` contain 27 matching pairs using the IDs in [the photograph list](REFERENCES.md). The latter also has `sheet-0`, `sheet-9` and `sheet-18` for side-by-side inspection.
- `before/`, `after/` and `after-webkit/` include Niederanven, Kirchberg, A1, Esch-sur-Alzette, Clervaux, Vianden and minimap. After images include six `-end` results, A1-130, kirchberg-exit, Kirchberg-verge, serra, pont-rouge, pont-adolphe, schuman and laml.
- `moving/` has each of the six starts in motion for both engines and sizes. File names use the engine, tablet or desktop, then the start name.
- `starts/` includes Belval, Lycée-Aline-Mayrisch and Echternach. `hand/` through `hand6/` contain interactive practice, screenshots and `keys.json` logs, including interrupted attempts and the finishes listed above.
- `gameplay/` includes the menu, three cars, overview, wall, impact, result, amber, exit-shoulder, lamp-clearance and touch, menu and signal views at widths 390, 844 and 1180. Further examples are in `facades/`, `streets/` and `transit/` as described above.
- The parent work cache holds `starts-verify.json`, `keyboard-*.json`, `drive-*.json` and `fps-*.json`. The [bake and test guide](../../scripts/luxroam/README.md) explains how to reproduce them.

#### Remaining limitations

The hardware tests cover an M1 Mac mini. Physical iPad and MacBook Air performance and school network latency remain unmeasured. Distant buildings switch to simpler roofs. The coarse land mask, some abrupt kerbs or portal sides and simplified regional landmarks are visible in close views. Bridge and rail heights outside the surveyed city remain approximate. Traffic uses local rules and simple signal cycles. It can hesitate in tight traffic. The countrywide checks cover graph connectivity, lane departures and building setbacks. Only the six named journeys were driven in full.

#### Live verification

The [unlisted game](https://ian.lu/pb/lux-roam.html) deployed from 25449d64 after rebasing, scanning for conflict markers and checking the site. The live SHA matched. The HTML, index, module samples, sites, data manifest and 1,384,620-byte region matched the worktree byte for byte. Tile 3774 returned HTTP 206 and decoded to 457 trees and 885 buildings. A separate range check sampled one tile from every region. All 64 responses matched the local bytes and decompressed successfully.

The public menu showed all 721 choices and the 16.4 km default trip. It was ready in 1.87 s in Luxembourgish Chromium and 1.92 s in English WebKit on this connection. Both accelerated from Belval, LAML and Echternach with €0 fines, calculated Clervaux to Esch at 86.6 km and displayed the reverse trip on the country map. Each browser recorded 44 partial responses and no page errors. Two further Chromium reloads with the site service worker active used 15 cached data files matching the current manifest and loaded the driving tiles via HTTP 206.

The live views in `shots-r2/live-menu/` use the prefixes `lb-chromium-` and `en-webkit-` with menu, Belval, Lycée, Echternach and country. The regional readback is in `live-regions.json` in the work cache.

ALL DONE

## Round 3

Played in about 210 keyboard drives from Weiswampach to Rumelange and in one 15 minute touch drive, then fixed at the cause.

### Roads, rails and tunnels

- Railway heights are solved together with the roads (`rails.mjs`). `railcheck.mjs` measures 1,218 crossings, none out of tolerance.
- The ground was dug down to the carriageway above every tunnel, so hills, walls and houses hung into the tubes. The hill now stays, the tubes keep their driving space where two of them meet, and houses stand on the roof. `tunnels.cjs` sends 39,435 rays up from the lanes: 176 were blocked before, 9 slivers under the ceiling are left.
- Straight roads without a node in the map data (about 540 over 250 m, the longest 1.5 km) appeared only from their middle on. They are split when loading.
- A road that changes its width does so over a few car lengths (230 abrupt places before, 16 now, all at tunnel mouths).
- Lakes and wide rivers are level. The banks of the Alzette in the old town follow the shore.

### Traffic and guidance

- Turn bans of the map count for the guidance. Yards and car parks are no shortcut any more (12 of 59 sample trips before, 6 now, only at the ends).
- Cars pull aside on narrow roads, give up a turn they cannot use, and wait where their nose is clear of the main road at a sharp fork.
- One fine per crash and only for the driver who caused it.
- 44 starting places moved so that a trip does not begin towards a dead end.
- The search knows the Luxembourgish names. Villages with a namesake carry the nearest town.

### Look

- Forests have a closed roof with a soft rim, spruces in the north, rounder crowns and hedges. Fields end in soft lines instead of squares.
- Clean plaster with a plinth, slimmer street lamps in one row, lighter bushes.

### Walls in the road

A check with rays along the lanes found eleven walls inside nine tunnels: feet of houses above the tube, tested only every 6 m. They are tested every 1.2 m now. Station platforms took their height from the ground and dipped into five underpasses. They follow the track now. `tunnels.cjs` and `underpasses.cjs` cover both. Garden walls and trees of the map stood inside some tunnel mouths, one wall blocked the A7 near the Stafelter. `tunnels.cjs` now also asks the collision grid along every lane.

### Tablet

WebKit with iPad emulation, both orientations: 55 to 60 fps over three drives of 15 minutes. Measured on a Mac, not on a real iPad.

The page took about 800 MB, enough for a tablet to close it. The road network of the country (270,000 roads and as many nodes) now lives in typed arrays (`road-store.js`), the car previews and the ground no longer produce hundreds of megabytes of throwaway arrays. The same drive from Mersch on ian.lu: about 820 MB before, 430 to 450 MB now after half a minute and 610 MB after 16 minutes. That growth is garbage the browser has not collected yet: after a forced clean-up the page takes 285 MB at km 1 and 271 MB at km 16. Peak while loading, measured locally: 820 MB before, about 470 MB now. `roads.mjs` compares the store with the map file.

## Round 4

- Stand-off: a car that faces the player backs off or drives around. Cars only appear or go where the player cannot see them. Over 12 trips of 3 km, 125 cars appeared in view before, none now, and 8 vanished in view before, none now.
- Roundabouts on slopes: each ring lies on one plane and its arms climb to it. Of 337 roundabouts, 24 had a step of more than half a metre at a lane edge, none now. The Um Däich ring in Schifflange went from 1.59 m to 0.36 m. `roundabouts.mjs` measures them.
- Tight village corners: roads and kerbs are wide enough, the test driver took them too fast and too straight. It now searches a way for the whole car.
- Look: crowns with leaves and a frayed outline, spruces with needles, leaves on hedges and forest roofs, tufts of grass around the car, meadows in more than one green, a clearer sky. Far trees are simpler and the sky is painted last, to pay for it.
- Rivers and paved areas have clean outlines. They used to follow 5 m and 10 m squares like stairs.
- Railway tracks: about 5 % hung more than 40 cm above the ground, at 99 places more than 3 m, mostly beside bridges. They now stand on a wall, a bank or a deck. `tunnels.cjs` makes sure that none of it reaches into a tunnel.
- Traffic follows the car ahead along the road, also round a bend and up a hill. Before, a car behind the player hit them in 37 of 300 bends when they slowed down, now in none.
- Two-way lanes under 4.7 m wide are quiet, so no jams between two farms.
- Memory on the low level after 3 minutes of driving, live in WebKit: 447 to 507 MB in three runs (before round 4: 531 to 585 MB). Speed is the same: 59 to 60 fps in Chromium and WebKit.
- Meeting a car on a lane for one car: it pulled out onto the grass but swung back at every joint between two road pieces. In 400 staged meetings the cars touched 30 times, now never.

## Round 5

- Villages: houses that stand back from the street have a front garden with a hedge, a stone wall, a picket fence or a railing, a path to the door, a drive, often a parked car, shrubs, flower beds and bins. All of it is worked out in the browser from the real house and road (`yards.js`), only where nothing is mapped already. Everything is solid, nothing stands on a road.
- From the map: 2,062 bus shelters, 822 wayside crosses, 3,777 bins, 803 post boxes, 213 fountains, 115 town halls with their name and flags, and half-full car parks (4,805 of 5,651) (`furniture.py`, `things.js`).
- House fronts: about two thirds of the houses in the old village style with shutters and stone frames, the rest newer. Window frames, sills, blinds, flower boxes, doors with steps, garages, barn arches, plinths, corner stones, gutters and chimneys. Windows keep clear of corners and doors on every wall (`fronts.js`, `building-material.js`).
- Churches have a tower at the street end with louvres, clock, spire and cross, round-headed windows and a portal.
- Pavements run on across junctions. Before, they dipped at every joint and left a strip of grass at the outside of a bend.
- Roundabouts with a step of more than 0.3 m: 5 of 337 (16 before), the largest 0.36 m (0.48 before). `roundabouts.mjs` no longer measures past the end of a road, which made 8 of the old 16.
- Micheville tunnel: nothing hangs down any more. The strip of hill over the road in front of many portals is gone too.
- Traffic stays out of dead ends shorter than 60 m, where one parked car could block a main road.
- People on the pavement: left out. Standing figures look lifeless, walking ones need animation and a place in the traffic rules.
- Memory: WebKit's heap grows with every burst of small objects and practically never shrinks again, and it frees the numbers of old meshes only minutes later. So a long drive climbed over 600 MB (Iechternach to Rammerech, 6 min). What holds it at about 440 MB now: a near ground block makes 9 MB of throwaway objects instead of 24, the road heights and the route search use fixed lists, `discard.js` gives the arrays of a passed place back at once, and loading takes short breaks between its steps. A forced clean-up, an idle pause or large empty buffers do not help. To see it: run WebKit with `JSC_logGC=1` and compare the allocated MB (`ca`) per step.
- `villages.cjs` checks 14 places for walls, plants and cars on a road, in a house or in one another.
- Last check on ian.lu: 15 minutes from Iechternach to Rammerech at the low level in WebKit, 436 MB at most, 430 at the end, 60 fps. Twenty new trips of 4 km without a contact or an error.

Open, paused on 23 December 2026:

- Not tried on a real iPad. Safari before 17.4 has no `ArrayBuffer.transfer`, so it frees old arrays later and needs more memory.
- The water of the Upper Sûre looks tilted from the N 27.
- Tight hairpin near Marscherwald (48824, 57851): the test driver brushes the bridge rail at walking pace. The same in round 4.
- Ehnen, passage at 55795, 75911: a 20 cm lip in the road. Kaesfurt, 33205, 21312: hairpin close to a house.
- Small gaps or jags in the kerb where a side street or a wider road begins (for example 46346, 70348).
- People on the pavement.

## Round 6

- Season, time of day and weather are the player's choice, in the menu and on the road (sun button or T). Random is the default for all three, "like today" takes the season from the date. Before, every drive was a clear morning. The choice is stored and never changes fines or points.
- Spring: light green and blossom on some trees. Autumn: every broadleaf tree has its own yellow, orange or rust, leaves lie at the verges. Winter: bare trees with real branches (`buildBare` in `tree-models.js`), dull grass, bare vines, beech hedges with dry leaves. Conifers stay green.
- Snow is a weather and belongs to winter: choosing it sets winter, leaving winter ends it. It lies on whatever faces up (`light-glsl.js`). A main road has clear wheel lanes, a small one keeps more snow, a bank lies along the edge (`ground.js`).
- Tyre tracks (`snow.js`): the last 16,384 strokes are drawn into one texture around the car and the ground reads it. They follow every bump, cannot flicker and never grow. Grip on snow is 86 %.
- Every material follows the light now, also the ground, trees and traffic. At night street lamps throw pools of light on the ground.
- The summer fair stands on the Glacis on its real dates with "like today", otherwise all summer and in no other season.
- The material switches with uniforms. Only the bare trees change their shared geometry, so switching keeps no memory (`snow.cjs`).
- Trees: 2.5 million real ones from the national LiDAR 2024 tree survey (`tree-survey.py`), with height, crown and kind, most of them along roads and in villages. The forest roof takes its height and share of conifers from the same survey. Trees over 13 m have a crown that starts low (`buildRound(…, tall)`), so the edge of a wood is not a row of poles.
- Roofs: colours measured from the summer 2025 orthophoto (`roof-colours.py`), all 100 communes: 234,268 of 244,146 buildings (96 %). The rest, the landmarks and the church roofs keep the painted palette. A roof full of solar panels can come out dark. Walls cannot be measured from above: trial in three places failed, they keep the palette.
- `starts.cjs` stops at a road grade of 0.149 (limit 0.135). The same before round 6.
- In the arcade since 30 Dec 2026 (`pixelbreak.html?g=lux-roam`, flow `luxroam_arcade`). The arcade frame is a srcdoc document in a sandbox: only absolute paths, no form submission. The language comes from `/lang.js` and can change during a drive (`onLanguage` in `i18n.js`).

## Round 7 (merge with Lux Drive)

- The big map (`atlas.js`) replaces the old overview: drag, pinch, wheel or arrow keys, tap a street and start there. It opens from the menu, the small map and M, and the drive waits meanwhile. Woods, water and towns come from `data/atlas.png` (`atlas.mjs`, 50 m per pixel).
- Eight car colours in the menu; a second tap gives every car its own colour back. The picture can be set to automatic (as before), fast or sharp. All of it is remembered.
- City buses 18, 2, 21 and 14 on their real lines, taken over from Lux Drive (`buses.mjs` matches the lines to these roads). They are ordinary traffic that follows a route: lights, right of way, 9 s at each stop with open doors, line and destination on the boards. Far from the player they only move along the line, and join the traffic where nobody sees it.
- `buses.cjs` checks all 17 stops, `atlas.cjs` the map, the colours and the picture at three screen sizes.
- 31 Dec 2026: Lux Roam runs smoothly on a school iPad (Ian), so Lux Drive left the arcade. `pb/lux-drive.html` and `?g=lux-drive` lead to Lux Roam. The files in `pb/lux-drive/` stay: `buses.mjs`, `capital.mjs`, `church.mjs` and others read them.
- New look: sun shadows from houses, trees and moving vehicles (`sun-shadow.js`: one map for what stands still, one with the traffic added), asphalt with wear and patches, paving slabs, shops with an inside, windows with depth, looser tree crowns, a river that reflects the sky. Cars have smooth bodies, glass and a clear coat (`car-body.js`, `car-material.js`) and are placed relative to the camera, otherwise the plates sink into the body far from the origin (`cars.cjs`).
- Measured on the Mini in WebKit at tablet size: 60 fps, 463 MB at most in 3 minutes (447 to 507 before). A frame costs 1 to 2 ms more than before in most places. Not tried on a real iPad.
