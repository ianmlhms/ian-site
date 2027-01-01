# Dagesstreck (working title), stage 1, started 1 Jan 2027

One new 3D track a day, the same for everybody. 30 to 70 seconds, start again at once, as often as you like. Page `pb/dagesstreck.html`, code here, `noindex`, linked nowhere until Ian decides.

## What the player does
Menu: today's track turns slowly behind one big button. Press it, the car stands at the line; **the clock starts with the first gas**, so there is no countdown. Gates must be passed in order; between two gates every way counts. At each gate the gap to the ghost shows. Fall = back at the last gate, the clock runs on. Finish: time, medal, and one bar per section that shows where time was lost. `R` starts again at once.
Every track has the safe road and 2 or 3 short cuts straight on where the road bends away: a jump over water, a narrow lane between houses, a way over the roofs, a broken plank bridge. They save 0.5 to 3.5 s each and the gold ghost uses them.

## The one rule: same numbers everywhere
Everything under **Core** uses only `+ - * /`, `Math.sqrt/floor/round/abs/min/max/imul` and `dmath.js`. Never `Math.sin`, `hypot`, `pow`, `exp`, `random`, `Date` there: engines round those differently. So a day has one track, one set of medal times and **a run is only its key presses**: a ghost is re-driven, not recorded, and a time can be checked later by driving the log again. `GEN` in `day.js` names the generation. A change of any core file changes tracks and old runs: raise `GEN` (old ghosts are dropped, times stay) and put it live at midnight only.

## Modules
Core (no DOM, no THREE, run in Node):
| file | gives |
|---|---|
| `dmath.js` | `dsin dcos datan2 clamp lerp smooth wrap seedOf` |
| `worlds.js` | `WORLDS[id]` = landscape numbers, piece weights, light; `worldOf(dayNumber)`: six days, six worlds, never the same twice in a row |
| `plan.js` | `plan(seed, world)` -> pieces to ribbons: `{ main, alts, gates, ponds, ... }` or null |
| `track.js` | `build(plan)` -> `track` = plan + `surface` (terrain grid, triangles, solids) + `props` |
| `surface.js` | `query(x, z, top)` highest ground under `top` -> `.h .nx .ny .nz .mat`; `solidsAt`, `waterAt` |
| `car.js` | `createCar(track)`, `step(car, input)`, 120 steps a second; `input = { steer -16..16, gas, brake, hop }` |
| `bot.js` | `SKILLS`, `drive(track, skill)` -> `{ ms, splits, log, falls }` |
| `race.js` | `createRace(track)`: `.step(input)`, clock, gates, falls, log; `replay`, `createFollower` (a ghost), `packLog / unpackLog` |
| `day.js` | `dayOf`, `trackOf(day)`: 30 candidates, scored, the best one that all bots finish; medals |

Frame: x east, z south, y up, metres. Heading h: forward (cos h, sin h), right (-sin h, cos h). A ribbon is arrays every 2 m: `x y z tx tz bank hw mat gap deck`. What is drawn is what is driven: the view builds its meshes from the same triangles and the same terrain grid. Everything that looks solid and can be reached is a solid; bushes, vines and reeds are soft.

`../lux-roam/noise.js` (`createRng`, `fbm`, `hash2`) is core as well: a change there changes the tracks.

View (THREE, may use anything), `view/`: `stage.js` = `createStage(canvas, level)` -> `{ load(track, light, car), draw(dt, view), pace(ms), quality, snap, cam }`; `look.js` the colours of the worlds; `materials.js` land, road, things, water; `land.js` their meshes, bridges, rails, far hills; `soup.js` + `things.js` houses, rocks, works, landmarks; `signs.js` gates, arrows, posts; `plants.js`; `cars.js` the player's six looks and the ghosts; `effects.js`; `camera.js`. Imported from `lux-roam/`, not copied: `env.js` `light-glsl.js` `sun-shadow.js` `foliage.js` `tree-models.js` `paint-textures.js` `car-model.js` `sound.js` `input.js` `touch.css`. `env.setTime / setWeather / setSeason` are never called: they write the settings of Lux Roam. A new light builds the stage again.
Screen: `main.js` (loop: fixed steps, drawn in between), `ui.js`, `i18n.js`, `save.js` (localStorage `pb_dagesstreck`), `chime.js`, `board.js`, `style.css`. After any change: `python3 scripts/game_importmap.py`.
`?test` opens `window.dagesstreck` and `&day=2027-01-05`.

## Driving
Rigid body on four springs, so it leans, lands and tips like a heavy car. In the ground plane it is arcade: steering asks for a turn rate that the tyres can hold, grip has a limit, grass and ice have less. One button: tap = a small hop, hold with steering = slide (turns tighter, costs speed). In the air the wheel turns the car and shifts it a little. No boost: speed comes from the line.
Light and weather only change the picture, never the grip, so the day stays fair.

## Medals, cars, days
Bronze, silver, gold = the bot at three skills; gold takes the short cuts that pay. Six looks of car, all drive the same, opened by medals. Yesterday and the last 7 days can be driven for fun; only today counts for the streak. The result card is plain text.

## Board of the day (prepared, off)
`board.js` has `BOARD_ON = false`; while it is false nothing on the screen mentions a board. To switch on: run `scripts/dagesstreck-v1.sql`, add `dagesstreck_submit`, `dagesstreck_board` to the three lists in `pixelbreak-records.js` (like `ski_daily_*`), set `BOARD_ON`, bump hashes. The server knows the floor time of every day (table filled by `scripts/dagesstreck/days.mjs`), takes only today, keeps the best time and the log; `scripts/dagesstreck/verify.mjs` drives a log again and says if the time is true.

## Tests
`node scripts/dagesstreck/check.mjs [from] [days]` generator; `scripts/dagesstreck/same.cjs` Chromium = WebKit = Node; `scripts/dagesstreck/performance.cjs`; flow `scripts/flows/dagesstreck.mjs`.
Stage 2: race live together, tag, hide and seek.
