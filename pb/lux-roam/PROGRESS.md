# Lux Roam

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
