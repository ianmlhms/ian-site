# D'Stad: state of the work

Stage 1: on foot and by car. Stage 2: riding the tram and driving it. Not in the arcade, no link, `noindex`. Page: `/pb/stad.html`, with `?test` the game is `window.stad`.

## Files
- `main.js` loop, camera change between foot and car, menu, big map. `spots.js` start places. `area.js` border of the city and the tram line.
- `walk.js` walking and the camera over the shoulder. `floor.js` the floor and the walls as they are drawn (every triangle near the player), so that feet are on what you see. `houses.js` tells whether a point is inside a house.
- `person.js` the figure: skin, walk, run, sit; feet are planted in the world. `person.bin` comes from `node scripts/stad/person.mjs`, `skeleton.js` is shared. Two sizes: near (player) and light (drivers).
- `vehicles.js` the cars: own, parked, in the traffic, left ones. `door.js` cuts the door out of the car body. `driver.js` the driver who gets out and walks off.
- `controls.js` keys, mouse, thumb stick, gamepad on foot. In the car Lux Roam's `input.js` does it. `hud.js`, `stad.css`, `i18n.js`.
- `tram-ride.js` waiting, boarding, walking, sitting and looking round in the tram, getting off. `tram-cab.js` the lever: keys, touch, gamepad, signals, what to do next. `tram-line.js` turns the real line into what the rules need: limits, signals, timetable.
- `tram-kit.js` loads the rules, the cab and the sounds of the tram simulator (`pb/train-sim`, only imported) when somebody gets in.
- `street-sound.js` steps, passing cars, the hum of the city, birds.

## Decisions
- The trams belong to `pb/lux-drive/tram-sim.js`. While the player drives, `driven` is set and the rules of the simulator move that one tram; `release()` gives it back. Somebody who waits gets a tram sent (`summon`), the line only has five.
- The tram has one body for near and one for far; inside it is the same mesh, so a ride costs no more than a tram beside the road.
- The world is Lux Roam's, imported, not copied. Small additions there: standing obstacles and a pedestrian in `traffic.js`, `refresh()` in `things.js` and `collisions.js`, a design object in `car-model.js`, settings for more car types in `config.js`. In `capital.js` the tower on the Bock moves off the road.
- A car that is left stays in the traffic's list as a standing obstacle, so everybody drives round it. At most 5 borrowed ones.
- 45 m after the border nobody gets any further; the text says so from the border on.

## Tests
`. env.sh` of the Lux Roam tests first (CHROME, WEBKIT, NODE_PATH, HOST), one browser at a time.
- `node scripts/stad/walk.cjs [walks | cars | checks | part of a name]`
- `node scripts/stad/tram.mjs` the whole line in both directions without a browser: limits, signals, every stop
- `node scripts/stad/tram.cjs [ride | drive | touch]` the same as a player does it
- `node scripts/stad/performance.cjs` WebKit at iPad size
- `node scripts/luxroam/bridges.mjs` every bridge: open edges and steps between two carriageways
- `python3 -B scripts/stad/hashes.py` after every change, for both games

## Measured (Mac Mini, WebKit 1180x820, 1 January 2027)
- 59 to 60 fps on foot and in the car at full sharpness, up to 151 draw calls, up to 386k triangles. Under heavy load of the Mac one place fell to 43 fps once (rain at night).
- Memory 440 to 485 MB in the menu and while walking. After several jumps across the city up to 658 MB, over the limit of 520 (Lux Roam alone reaches 544 with the same jumps).
- 23 walks (bridges, platforms, two tunnels, valley, old town), about 10 km: no hole, no wall passed, not stuck, camera in no wall.
- Lux Roam: `transfer gameplay traffic touch cars atlas views transit tunnels underpasses streets` passed. `keyboard` (one tram contact, Niederanven) and `starts` (grade limit) fail in the same way without these changes.

## Known faults
- Memory after jumps across the city, see above: `performance.cjs` fails on it.
- A long drive has not been measured for memory.
- No sounds on foot yet (steps, city).
- Lux Roam has no stairs in its data, only steps at houses and monuments.
- Checked in WebKit and Chromium on the Mac, not on a real iPad.
