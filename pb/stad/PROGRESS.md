# D'Stad: state of the work

Stage 1: on foot and by car. Not in the arcade, no link, `noindex`. Page: `/pb/stad.html`, with `?test` the game is `window.stad`.

## Files
- `main.js` loop, camera change between foot and car, menu, big map. `spots.js` start places. `area.js` border of the city and the tram line.
- `walk.js` walking and the camera over the shoulder. `floor.js` the floor and the walls as they are drawn (every triangle near the player), so that feet are on what you see. `houses.js` tells whether a point is inside a house.
- `person.js` the figure: skin, walk, run, sit; feet are planted in the world. `person.bin` comes from `node scripts/stad/person.mjs`, `skeleton.js` is shared. Two sizes: near (player) and light (drivers).
- `vehicles.js` the cars: own, parked, in the traffic, left ones. `door.js` cuts the door out of the car body. `driver.js` the driver who gets out and walks off.
- `controls.js` keys, mouse, thumb stick, gamepad on foot. In the car Lux Roam's `input.js` does it. `hud.js`, `stad.css`, `i18n.js`.

## Decisions
- The world is Lux Roam's, imported, not copied. Small additions there: standing obstacles and a pedestrian in `traffic.js`, `refresh()` in `things.js` and `collisions.js`, a design object in `car-model.js`, settings for more car types in `config.js`. In `capital.js` the tower on the Bock moves off the road.
- A car that is left stays in the traffic's list as a standing obstacle, so everybody drives round it. At most 5 borrowed ones.
- 45 m after the border nobody gets any further; the text says so from the border on.

## Tests
`. env.sh` of the Lux Roam tests first (CHROME, WEBKIT, NODE_PATH, HOST), one browser at a time.
- `node scripts/stad/walk.cjs [walks | cars | checks | part of a name]`
- `node scripts/stad/performance.cjs` WebKit at iPad size
- `python3 -B scripts/stad/hashes.py` after every change, for both games

## Known faults
