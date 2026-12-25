# Findel models — round 2 notes
Test: `node pb/findel/models/check.mjs` (green). Preview: `/pb/findel/models/preview.html`.

## What was added
1. **Special visitor aircraft (`types.js`, `plane-heli.js`, `plane-engines.js`, `plane-body.js`, `foil.js`, `plane.js`, `livery.js`, `materials.js`)**:
   - `heli`: twin-turbine yellow-red rescue helicopter (16.4 m overall, 13.8 m main rotor span, 4.85 m high). Lofted cabin and tapered tail boom, twin-turbine top cowling with intakes and canted exhausts, aerodynamic side sponsons with retractable tricycle wheels (works cleanly with `gear(0..1)`, `steer()`, and `dockPose()`), tailplane with endplates, ventral fin, turning 4-blade main rotor + blur disc, turning 4-blade tail rotor + blur disc, sliding side doors, rescue hoist pod, nose searchlight, wire cutters.
   - `bizjet`: sleek business jet (23.4 m long, 22.0 m span, 6.6 m high) with pointed nose, wide cabin windows, swept low wing with tall blended winglets, rear-mounted twin turbofans, and swept T-tail.
   - `oldie`: generic 1940s–1950s polished-metal propliner (33.4 m long, 36.2 m span, 7.4 m high) with gently arched fuselage, circular porthole windows, four radial piston engines with 3-blade propellers and blur discs, triple vertical fins with linked rudders, polished aluminum canvas finish + metallic sheen and airline cheatline.
   - All three follow the exact `createPlane` API, anchors, `dockPose`, `createCockpit`, and animation hooks (`gear`, `flaps`, `engines`, `lights`, `doors`, `steer`, `rudder`, `elevator`, `aileron`, `dispose`).
2. **Seasonal liveries (`livery-special.js`, `livery-art.js`, `vehicles.js`, `index.js`)**:
   - Selectable on any plane type via airline id `special-1` (football, `LX-GOL`), `special-2` (Christmas, `LX-XMS`), and `special-3` (space, `LX-SPC`). Painted on canvas with the same side-view atlas pipeline. `SPECIAL_IDS` exported from `models/index.js`.
3. **Smoother big engines (`plane-engines.js`, `plane-gear.js`)**:
   - Increased circumferential segments on big turbofans from 24 to 32 (`wide`, `freighter`) and on `jumbo`'s four engines from 16 to 28 (28 on narrowbodies/regio/bizjet as well).
   - Replaced the 4-step linear intake lip with a smooth curved 6–7 ring rolled lip into the inlet duct.
   - Trimmed hidden inner exhaust/fan discs and multi-wheel bogie tyre inner steps so `jumbo` stays at 13,850 tris near (under the 14,000 budget).
4. **People (`crowd.js`, `index.js`)**:
   - Friendly faces (+x eyes, rosy cheeks, curved smile) and natural skin-tone variation.
   - Added baseball caps, knit beanies, backpacks, upgraded wheeled suitcases (with wheels + telescoping handle), children (shorter/wider proportions), a seated wheelchair user (rear push-rim wheels, casters, frame, seated pose), and flight crew uniforms (navy blazer, gold cuff/epaulette accents, white V-shirt, tie, peaked cap; also exported as `CREW`).
   - Still a single instanced draw call (1 call, 890 tris/person, zero per-frame allocations).
5. **Airport bus interior (`vehicles.js`, `vehicle-kit.js`)**:
   - Hollow upper body shell with floor deck, ceiling liner, corner/window pillars, 16 blue seats (perimeter + rear bench, clear of the doorways), 8 yellow vertical stanchion poles + twin overhead grab rails, dashboard, steering wheel, partition, and seated driver in dark cap and blue shirt.
   - Translucent tinted glass (`opacity: 0.34`) on fixed window bays and sliding doors so the interior is visible from outside and doorways open completely on `anim.lift(1)`.

## Measured triangles and draw calls (`node pb/findel/models/check.mjs`)

| Plane type | Near tris | Near calls | Far tris | Far calls |
|---|---:|---:|---:|---:|
| `prop` | 9,232 | 4 | 1,274 | 3 |
| `regio` | 11,024 | 3 | 1,526 | 2 |
| `narrow` | 11,108 | 3 | 1,486 | 2 |
| `narrowL` | 11,264 | 3 | 1,486 | 2 |
| `wide` | 11,660 | 3 | 1,556 | 2 |
| `freighter` | 12,216 | 3 | 1,782 | 2 |
| `jumbo` | 13,850 | 3 | 2,344 | 2 |
| `heli` | 8,048 | 4 | 1,270 | 3 |
| `bizjet` | 10,620 | 3 | 1,508 | 2 |
| `oldie` | 11,568 | 4 | 1,776 | 3 |

| Vehicle / Crowd | Tris | Draw calls |
|---|---:|---:|
| `bags` | 4,162 | 2 |
| `fuel` | 2,444 | 2 |
| `stairs` | 1,400 | 2 |
| `bus` | 2,444 | 3 |
| `catering` | 1,570 | 2 |
| `belt` | 1,420 | 2 |
| `tug` | 1,196 | 2 |
| `follow` | 1,068 | 2 |
| `snow` | 1,802 | 2 |
| `deice` | 1,534 | 2 |
| `fire` | 2,476 | 2 |
| `crowd` (instanced) | 890 / person | 1 |

## New Luxembourgish text (for human check)
Painted on seasonal liveries in `livery-special.js`:
- `FUSSBALL` (`special-1`, football livery title)
- `CHRËSCHTDAG` (`special-2`, Christmas livery title)
- `WELTRAUM` (`special-3`, space livery title)
(On `heli`, only universal `112` and registration `LX-H12` are painted.)

## Needs a look on screen
No browser or server was started during this run (tested with `node` only). Please inspect in `pb/findel/models/preview.html`:
- `heli` (near & far, rotors spinning `engines=1`, doors sliding `doors=1`, gear retracting `gear=0`, rescue livery + night lights/searchlight).
- `bizjet` and `oldie` (overall silhouette, triple fins & radial props on `oldie`, polished-metal specular look in day and night lighting).
- Seasonal liveries `special-1`, `special-2`, `special-3` on small, widebody, cargo, and `jumbo` planes (text placement, fin emblems, readability on both left and right sides).
- Close-up (< 35 m) of `wide`, `freighter`, and `jumbo` engine nacelles and rolled intake lips.
- `show=crowd` close-up: friendly faces (no z-fighting against the head), hats, backpacks, wheeled suitcases, children, wheelchair user seated alignment & shadow pass, crew uniform.
- `show=vehicle&kind=bus`: visibility of seats, yellow poles, and driver through the tinted glass and through open doors (`lift=1`), and WebGL depth-sorting of transparent bus windows from all camera angles (especially WebKit / iPad).
