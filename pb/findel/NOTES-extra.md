# Findel: Extra Activities (`pb/findel/extra/`)

## Shared Contract (all 6 modules)

Every activity exports `create` (default and named):

```js
create({ THREE, scene, camera, world, models, input, audio, t, seed, onDone, ...options })
  -> { update(dt), resize(w, h), pause(on), dispose() }
```

- `THREE`: global `THREE` r160.
- `scene`: `THREE.Scene`; each activity mounts one root `Group` and removes + disposes all geometry, materials, textures, and model rigs in `dispose()`.
- `camera`: `THREE.PerspectiveCamera` (updated in place each frame; if omitted, a fallback camera is created).
- `world`: Findel world (`{ groundY(x, z), ... }` or `null`).
- `models`: `pb/findel/models/index.js` (`createPlane`, `createVehicle`).
- `input`:
  - Browser: `{ host: HTMLElement }` (or an `HTMLElement` directly) — mounts the shared one-finger iPad touch + keyboard HUD (`extra/shared.js`) and cleans it up on `dispose()`.
  - Programmatic / tests: `{ read(dt) -> { x, y, action, up, down, hasTarget, targetX, targetZ, signal } }` or plain input object, or `null`.
- `audio`: Findel `audio/index.js` (`play`, `engine`, `listener`) or `null`.
- `t`: translator `(key, vars?) => string`; falls back to `extra/i18n/lb.js` (Luxembourgish default) if omitted or if a key is unknown.
- `seed`: integer seed (deterministic via `seeded()` from `fly/config.js`; zero `Math.random()` anywhere).
- `onDone`: called once with `{ stars: 0..3, points, facts }`.
- Safety & tone: no crashes, no fire, no injuries, no patients; failing an attempt always gives a gentle "try again" with `stars: 0, points: 0`. Weather and time of day never change points or money.

## Catalog & Wiring (`extra/index.js`)

Exports `ACTIVITIES`, `ACTIVITY_BY_ID`, `createActivity(id, opts)`, `EXTRA_TEXTS`, `makeExtraT`, `resolveT`, and `createLandingRecorder` (to record a live player landing in `main.js` and pass it into `replay`).

| id | unlockTier | icon (`ui/icons.js`) | icon idea | duration | reward (points / € for 0..3★) |
|---|---|---|---|---|---|
| `takeoff` | 2 | `takeoff` | Climbing plane with two small yellow gates ahead | 45–90 s | `0 / 90 / 160 / 240` pts · `0 / 250 / 450 / 700` € |
| `pushback` | 1 | `push` | Curved pushback arrow with yellow tug at nose wheel | 40–90 s | `0 / 80 / 145 / 210` pts · `0 / 220 / 400 / 620` € |
| `snow` | 3 | `snow` | Snowflake above an angled orange plough blade | 45–90 s | `0 / 85 / 150 / 220` pts · `0 / 220 / 420 / 640` € |
| `marshaller` | 1 | `staff` | Crew silhouette holding two glowing orange wands | 40–75 s | `0 / 80 / 145 / 210` pts · `0 / 200 / 380 / 580` € |
| `heli` | 4 | `ev_medPriority` | Rescue helicopter hovering over an `H` pad | 65–115 s | `0 / 90 / 165 / 240` pts · `0 / 240 / 440 / 680` € |
| `replay` | 1 | `camera` | Camera lens with circular replay arrow | 35–55 s | `0` pts · `0` € (no farming) |

Rewards stay well below a normal airport day (~600–4,000+ pts, 2,500–100,000+ €).

## Activities Implemented

1. **Take Off Yourself** (`takeoff-sim.js`, `takeoff.js`)
   - Reuses `fly/flight.js` (`createBody`, `stepBody`, `createWind`), `fly/config.js` (`flyType`), `fly/frame.js` (`createFrame`), `fly/helper.js` (`thetaFor`, `bankFor`), `fly/effects.js` (`createGates`, `createSmoke`), and `models.createCockpit` for live cockpit view.
   - 6 challenges (`TAKEOFF_CHALLENGES`): `propCalm` (Propeller RWY 24 calm), `regioBreeze` (Small jet RWY 06), `narrowCross` (Jet crosswind), `wideGust` (Wide jet gusts), `freighterDusk` (Cargo RWY 06 dusk), `jumboNight` (Jumbo night crosswind).
   - 1 star each: centre line kept on roll, clean rotation near `Vr` without tail scrape, climb gates hit. One-finger stick + Thrust/Rotate button + `V` chase/cockpit toggle.

2. **Pushback** (`pushback-sim.js`, `pushback.js`)
   - Articulated tug + towbar (`6.5 m` hitch matching `models/vehicles.js`) + nose-wheel bicycle model on real Findel stands from `airport.js`.
   - 4 plane lengths (`PUSHBACK_PLANES`): `prop` (`29.6 m`, V10), `narrow` (`37.6 m`, A8), `wide` (`62.6 m`, G05), `jumbo` (`72 m`, Z4).
   - Forgiving `±56°` anti-jackknife steer limit, soft apron corridor guard (no crash), live glowing green predicted trajectory arc showing where the plane will go, and yellow target box on the taxiway.

3. **Snow Plough** (`snow-sim.js`, `snow.js`)
   - 1 to 3 orange Findel snow ploughs (`models.createVehicle({ kind: 'snow' })`) in diagonal echelon formation following the player's finger on the ground (raycast to `y = 0`) or keyboard/stick.
   - 3 presets (`SNOW_AREAS`): `apron1` (1 plough), `runway2` (2 ploughs), `runway3` (3 ploughs).
   - ONE cheap `96 × 32` RGBA `DataTexture` updated in place (zero per-frame allocations) revealing clean asphalt underneath; stars for percentage cleared before the next landing (`>= 65%` 1★, `>= 80%` 2★, `>= 92%` 3★; early finish at `96%`).

4. **Marshaller** (`marshaller-sim.js`, `marshaller.js`)
   - First-person view at the head of stands V10, A8, G05, or Z4 (`MARSHALLER_PRESETS`) with two glowing 3D wands animating straight/beckon, left, right, slow, and crossed-X STOP.
   - One-finger touch buttons (`Left`, `Slow`, `Right`, `STOP`) + drag + keyboard (`A/D/S/Space`). Safe auto-brake before the marshaller if overshot. Stars for exact stop distance, lateral alignment, and heading.

5. **Rescue Helicopter** (`heli-sim.js`, `heli.js`)
   - Uses Findel's existing rescue helicopter (`models.createPlane(THREE, { type: 'heli', airline: 'gutland' })`).
   - 3 gentle missions (`HELI_MISSIONS`): `meadow`, `hospital` (22 m rooftop helipad), and `hill` — outbound landing, calm 2.4 s stop, and return landing on Findel's `H` pad. No patients or injuries shown; auto-hover stabilisation and gentle touchdown cushion.

6. **Landing Replay** (`replay-sim.js`, `replay.js`)
   - Compact typed-array ring buffer (`createLandingRecorder`, 900 samples × 13 floats ≈ 47 KB) capturing position, attitude, speed, vertical speed, gear, flaps, and spoilers; includes deterministic `generateDemoLanding()` using `fly/session.js` + `fly/bots.js` when opened standalone.
   - Three automatic cameras (`tower` from Findel tower `-217, 46, -345`, `runway` low beside touchdown, `behind` chase) with automatic `0.30×` slow motion and tyre smoke at touchdown, plus manual camera buttons (`1/2/3/C`) and replay (`R`).

## Standalone Preview (`extra/preview.html`)

- Mirrors `fly/preview.html` (same `lock.js` tag, same three.js r160 CDN + integrity, same `world` + `env` + `models` + `audio` wiring with `createStubWorld` fallback).
- Query params: `?activity=takeoff|pushback|snow|marshaller|heli|replay&preset=0&lang=lb|en&time=10&weather=sun&q=medium&world=stub&seed=5`.

## Tests Run (Node, no browser)

- `node --check` on every `.js` and `.mjs` file in `pb/findel/extra/` and `pb/findel/extra/i18n/`: **all pass**.
- `node pb/findel/extra/harness-extra.mjs`: **17/17 tests pass**:
  - i18n key parity (`lb.js` vs `en.js`)
  - All 6 takeoff challenges complete in 60.9–81.6 s with 3★; determinism; off-runway gentle retry; 3D lifecycle
  - All 4 pushback plane lengths (29.6–72 m) hit 3★ with towbar hitch verified `< 0.05 m` every frame; determinism; 3D lifecycle
  - Snow plough 1, 2, and 3 ploughs clear 96% in 35.3–48.4 s with verified truck separation; idle timeout retry; 3D lifecycle
  - All 4 marshaller presets hit 3★ (`0.05–0.09 m` stop accuracy); overshoot safe auto-brake; 3D lifecycle
  - All 3 rescue helicopter missions (meadow, hospital roof, hill) complete round-trip in 77.5–102.2 s with 3★; 3D lifecycle
  - Landing replay buffer, automatic slow-motion (`<= 0.35×`), all 3 automatic cameras (`tower`, `runway`, `behind`), custom recorder cap, 3D lifecycle
  - Catalog schema, unlock tiers, reward caps, 10-arg contract check, zero `Math.random()`, all files `< 600` lines, `preview.html` has `lock.js`

## Needs a Look on Screen

Because no browser or server was started here, please visually check in `pb/findel/extra/preview.html` (desktop + iPad portrait/landscape):
1. **Takeoff**: chase & cockpit framing on rotation, climb gate visibility against bright sky and at night (`jumboNight`), touch stick + Thrust button reachability with one thumb.
2. **Pushback**: camera height & angle at stands `V10`, `A8`, `G05`, `Z4` against the real Findel terminal/bridges (`world` loaded, not stub), towbar contact on all 4 plane sizes, green predicted arc visibility over apron asphalt.
3. **Snow Plough**: `DataTexture` snow layer z-offset (`y = 0.16`) against Findel's painted runway markings (no z-fighting), finger-drag raycast feel on iPad touch, snow spray readability.
4. **Marshaller**: 3D wand positioning & scale at the bottom of portrait vs landscape viewports, readability of the nose-wheel stop T-bar as a Jumbo vs Propeller rolls close, button layout with one thumb.
5. **Rescue Helicopter**: Findel home pad (`x = -150, z = -345`) and hospital building (`x = -1120, z = -660`) clearance against real world buildings/trees (`world/town.js` and `world/nature.js`), hover readability over the roof pad.
6. **Landing Replay**: telephoto framing from tower (`-217, 46, -345`) and runway side camera (`runway`) on both `24` and `06`, slow-mo timing with tyre smoke, and HUD button spacing.

## New Luxembourgish Texts for Human Review (`extra/i18n/lb.js`)

| Key | Luxembourgish (`lb.js`) | English (`en.js`) |
|---|---|---|
| `extra.title` | Extra-Spiller | Extra Activities |
| `extra.stars` | `{n} vun 3 Stären` | `{n} of 3 stars` |
| `extra.points` | `{n} Punkten` | `{n} points` |
| `extra.retry` | Nach eng Kéier | Try again |
| `extra.done` | Weider | Continue |
| `extra.pause` | Paus | Pause |
| `extra.resume` | Weider | Resume |
| `extra.tryAgain` | Keng Suerg! Probéier et einfach nach eng Kéier. | No worries! Just give it another try. |
| `extra.good0` | Nach eng Kéier! | Try again! |
| `extra.good1` | Gutt gemaach! | Nice job! |
| `extra.good2` | Ganz staark! | Great work! |
| `extra.good3` | Perfekt! | Perfect! |
| `extra.view` | Siicht | View |
| `extra.time` | Zäit | Time |
| `extra.speed` | Vitess | Speed |
| `extra.alt` | Héicht | Altitude |
| `extra.level` | Stuf {n} | Level {n} |
| `extra.takeoff.title` | Selwer starten | Take off yourself |
| `extra.takeoff.intro` | Gëff Gas, hal d'Mëttellinn, zéi bei Vr erop a fléi duerch d'Rummen. | Apply thrust, hold the centre line, rotate at Vr and climb through the gates. |
| `extra.pushback.title` | Zréckdrécken | Pushback |
| `extra.pushback.intro` | Dréck de Fliger mam Trakter no hannen op déi giel Linn. | Drive the tug to push the plane backwards onto the yellow line. |
| `extra.snow.title` | Schnéiplou | Snow Plough |
| `extra.snow.intro` | Raum de Schnéi vun der Pist, ier de nächste Fliger lant. | Clear the snow from the runway before the next plane lands. |
| `extra.marshaller.title` | Awäiser | Marshaller |
| `extra.marshaller.intro` | Wénk de Fliger mat deenen zwee Liichtstief genau op de Stopp-Stréch. | Guide the plane onto the stop mark with your two glowing wands. |
| `extra.heli.title` | Rettungshelikopter | Rescue Helicopter |
| `extra.heli.intro` | Fléi mam Helikopter op d'Zil, land mëll a komm zréck op de Findel. | Fly the helicopter to the landing pad, touch down gently and return to Findel. |
| `extra.replay.title` | Landung nach emol | Landing Replay |
| `extra.replay.intro` | Kuck deng Landung aus dräi Kameraen a mat Lueslaf beim Opsetzen. | Watch your landing from three cameras with slow motion at touchdown. |
| `takeoff.ch.propCalm` | Propeller am Rouegen | Propeller in calm air |
| `takeoff.ch.regioBreeze` | Klenge Jet op Pist 06 | Small jet on runway 06 |
| `takeoff.ch.narrowCross` | Jet am Säitewand | Jet in crosswind |
| `takeoff.ch.wideGust` | Grousse Jet mat Wandstéiss | Wide jet in gusty wind |
| `takeoff.ch.freighterDusk` | Cargo owes op Pist 06 | Cargo jet at dusk on 06 |
| `takeoff.ch.jumboNight` | Jumbo nuets am Säitewand | Jumbo at night in crosswind |
| `takeoff.hint.thrust` | Zéi de Fanger no uewen oder dréck W fir voll Gas! | Push up or press W for full takeoff thrust! |
| `takeoff.hint.center` | Hal d'Mëttellinn a gëff weider Gas. | Keep the centre line as speed builds. |
| `takeoff.hint.rotate` | Elo! Zéi sanft erop fir ofzehiewen! | Rotate now! Pull gently up to lift off! |
| `takeoff.hint.climb` | Fléi roueg duerch déi giel Rummen. | Climb smoothly through the yellow gates. |
| `takeoff.hint.tail` | Net ze géi! Nues e bësse méi flaach. | Too steep! Lower the nose a little. |
| `takeoff.hint.retrySide` | Du bass vun der Pist gerullt. Probéier et nach eng Kéier! | You rolled off the runway. Try again! |
| `takeoff.hint.retryEnd` | Ze spéit ofgehuewen. Zéi bei Vr méi fréi erop! | Too late to rotate. Pull up earlier at Vr! |
| `takeoff.hint.retrySlow` | Ze lues ginn. Hal Gas a fléi méi flaach! | Airspeed got low. Keep a gentler climb! |
| `takeoff.fact.centre` | Mëttellinn | Centre line |
| `takeoff.fact.rotate` | Ofhiewen (Vr) | Rotation (Vr) |
| `takeoff.fact.gates` | Rummen | Gates |
| `takeoff.btn.thrust` | Gas | Thrust |
| `takeoff.btn.rotate` | Erop | Rotate |
| `pushback.plane.prop` | Propeller (Stand V10) | Propeller (Stand V10) |
| `pushback.plane.narrow` | Jet (Gate A8) | Jet (Gate A8) |
| `pushback.plane.wide` | Grousse Jet (Stand G05) | Wide Jet (Stand G05) |
| `pushback.plane.jumbo` | Jumbo (Cargo Z4) | Jumbo (Cargo Z4) |
| `pushback.hint.start` | Dréck no uewen fir zréckzedrécken, lénks/riets fir ze steieren. | Push up to back out of the stand, left/right to steer. |
| `pushback.hint.turn` | Folleg der gieler Hëllefslinn op d'Markéierung. | Follow the yellow guide line onto the taxiway. |
| `pushback.hint.align` | Bal do! Riicht de Fliger riicht op déi giel Linn aus. | Almost there! Line the plane up on the yellow mark. |
| `pushback.hint.stop` | Super Positioun! Looss lass fir ze stoppen. | Great spot! Release to hold position. |
| `pushback.hint.bump` | Opgepasst! Kuerz no vir zéien fir nei auszeriichten. | Watch the edge! Pull slightly forward to straighten out. |
| `pushback.hint.timeout` | D'Zäit ass ëm. Probéier et einfach nach eng Kéier! | Time is up. Just give it another try! |
| `pushback.fact.dist` | Ofstand op d'Linn | Line accuracy |
| `pushback.fact.angle` | Wénkel | Heading |
| `pushback.fact.time` | Zäit | Time |
| `pushback.btn.push` | Drécken | Push |
| `pushback.btn.pull` | No vir | Forward |
| `snow.area.apron1` | Virfeld (1 Plou) | Apron (1 plough) |
| `snow.area.runway2` | Pist 24 (2 Plouen) | Runway 24 (2 ploughs) |
| `snow.area.runway3` | Ganz Pist (3 Plouen) | Full Runway (3 ploughs) |
| `snow.hint.start` | Zéi mam Fanger iwwer de Schnéi — d'Ploue fueren dir no! | Drag your finger over the snow — the ploughs follow you! |
| `snow.hint.more` | Gutt! Raum nach méi Schnéi virun der Landung. | Nice work! Clear more snow before the next landing. |
| `snow.hint.almost` | Bal propper! Nach e puer wäiss Flecken. | Almost clean! Just a few snowy patches left. |
| `snow.hint.retry` | De Fliger dréit nach eng Ronn — probéier et nach eng Kéier! | The plane went around — give it another try! |
| `snow.fact.clean` | Propper | Cleared |
| `snow.fact.ploughs` | Schnéiplouen | Ploughs |
| `snow.fact.time` | Reschtzäit | Time left |
| `snow.dial.clean` | Propper | Clean |
| `snow.dial.left` | Bis Landung | Landing in |
| `marshaller.preset.prop` | Propeller (V10) | Propeller (V10) |
| `marshaller.preset.narrow` | Jet (Gate A8) | Jet (Gate A8) |
| `marshaller.preset.wide` | Grousse Jet (G05) | Wide Jet (G05) |
| `marshaller.preset.jumbo` | Jumbo (Z4) | Jumbo (Z4) |
| `marshaller.hint.guide` | Wénk de Fliger op déi giel Mëttellinn. | Wave the plane onto the yellow centre line. |
| `marshaller.hint.slow` | Elo gëtt et no! Wénk „Lues“ fir genee ze stoppen. | Getting close! Signal "Slow" for a precise stop. |
| `marshaller.hint.stop` | Kräiz d'Stief op „STOPP“, wann d'Nuesrad um Stréch ass! | Cross your wands for "STOP" right on the mark! |
| `marshaller.hint.braking` | De Fliger bremst of… | Braking to a stop… |
| `marshaller.hint.far` | En huet ze wäit ewech gestoppt. Probéier et nach eng Kéier! | Stopped a bit far from the mark. Try again! |
| `marshaller.hint.overshoot` | E bëssen ze wäit gerullt — de Pilot huet sécher gestoppt! | Rolled a bit past — the pilot braked safely! |
| `marshaller.btn.left` | Lénks | Left |
| `marshaller.btn.right` | Riets | Right |
| `marshaller.btn.slow` | Lues | Slow |
| `marshaller.btn.stop` | STOPP | STOP |
| `marshaller.dial.dist` | Bis Stréch | To mark |
| `marshaller.dial.off` | Säitlech | Sideways |
| `marshaller.fact.stop` | Stopp-Ofstand | Stop distance |
| `marshaller.fact.side` | Säitlech | Side offset |
| `marshaller.fact.angle` | Wénkel | Heading |
| `heli.mission.meadow` | Sonneg Wiss | Sunny Meadow |
| `heli.mission.hospital` | Spidolsdach | Hospital Roof |
| `heli.mission.hill` | Gréngen Hiwwel | Green Hilltop |
| `heli.hint.outbound` | Fléi bei dat gielt H-Zeechen a land mëll drop. | Fly to the yellow H pad and touch down gently. |
| `heli.hint.descend` | Super iwwer dem H! Dréck „Erof“ fir mëll ze landen. | Right over the H! Hold "Down" to land softly. |
| `heli.hint.visit` | Gutt gelant! Kuerz waarden, da fléi zréck op de Findel. | Nice landing! Ready to fly back to Findel. |
| `heli.hint.return` | Fléi elo zréck op d'H-Plaz um Findel! | Now fly back to the H pad at Findel! |
| `heli.hint.softer` | E bësse méi mëll opsetzen! | Touch down a little more gently! |
| `heli.hint.timeout` | D'Zäit ass ëm. Probéier et einfach nach eng Kéier! | Time is up. Just give it another try! |
| `heli.btn.up` | Erop | Climb |
| `heli.btn.down` | Erof | Descend |
| `heli.dial.dist` | Bis Zil | To pad |
| `heli.dial.alt` | Héicht | Height |
| `heli.fact.outbound` | Hifloch-Landung | Outbound pad |
| `heli.fact.return` | Zréck um Findel | Findel pad |
| `heli.fact.time` | Fluchzäit | Flight time |
| `replay.cam.auto` | Auto | Auto |
| `replay.cam.tower` | Tuerm | Tower |
| `replay.cam.runway` | Nieft der Pist | Runway Side |
| `replay.cam.behind` | Hannert dem Fliger | Behind Plane |
| `replay.badge.slomo` | LUESLAF | SLOW-MO |
| `replay.hint.watch` | Tipp op eng Kamera oder kuck de Lueslaf beim Opsetzen. | Tap a camera or enjoy slow motion at touchdown. |
| `replay.btn.again` | Nach emol kucken | Watch again |
| `replay.btn.play` | Weider | Play |
| `replay.btn.pause` | Paus | Pause |
| `replay.fact.vs` | Vitess no ënnen | Touchdown sink |
| `replay.fact.offset` | Niewent der Mëtt | Centre offset |
| `replay.fact.dist` | Hannert dem Ufank | Touchdown dist |
