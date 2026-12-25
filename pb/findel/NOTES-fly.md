# Findel, fly part: notes

The player lands the plane by hand: 4.6 to 6.2 km out to the stop in 68 to 75 s (above 200 ft the world runs up to 2.25 times faster, real time returns near the ground).

## Files
| file | what |
|---|---|
| `config.js` | numbers per type, approach geometry, star limits |
| `flight.js` | flight model (pure): lift with soft stall, drag, ground effect, slip, spool, gusts, tyres, brakes |
| `helper.js` | stick to attitude: Easy (hidden helper) and Real |
| `session.js` | one landing (pure): phases, touchdown, bounce, callouts, gates, hints, automatic go-around |
| `scoring.js` | three questions, one star each |
| `bots.js`, `harness-fly.mjs` | test pilots |
| `frame.js` | runway frame (s, y, c) to airport frame |
| `view.js` | plane, cockpit, chase and replay camera |
| `effects.js` | frames in the sky, landing zone, PAPI, smoke / spray / wisps, drops on the window |
| `controls.js`, `hud.js`, `text.js` | input, overlay and card, words lb + en |
| `index.js` | contract 4.6 |
| `preview.html`, `shoot.mjs`, `touchtest.mjs`, `perf.mjs`, `stubs.js` | play it alone, pictures, real fingers and keys, frame time |

## Test
```
node pb/findel/fly/harness-fly.mjs [-v]
BROWSER_POOL=ski python3 ~/Library/Caches/browser-slot.py node pb/findel/fly/touchtest.mjs [webkit]
BROWSER_POOL=ski python3 ~/Library/Caches/browser-slot.py node pb/findel/fly/shoot.mjs "a:ipad:type=jumbo&airline=kueb&time=22&bot=perfect:start,short,flare,replay25,card"
```
Play: `pb/findel/fly/preview.html?type=prop&difficulty=real&view=chase&weather=rain&time=21` (`bot=perfect|kid`, `world=stub`, `dir=06`, `lang=en`).

## Stars
Soft (<= 1.9 m/s), in the middle (<= 5 m), in the yellow zone (250 to 650 m past the threshold): one star each. Harder than 3.4 m/s: none. Same limits in Easy and Real.

## Clarifications of contract 4.6
- `start()` also takes `practice: true` (card gets "try again"), `seed`, and `wind = { dir, kt, gust 0..1 }`; `dir` = radians the wind blows TOWARDS, like `env.windDir`. No wind given: the one of env. Easy caps the crosswind at 7 m/s, Real at 13.
- `fly.hud` must fill the game area, above the canvas; it brings its own CSS on top of `ui.css` (`.fi` variables).
- Fly shows its **own score card**; `onDone` fires when it is closed. The `landing` screen of the UI is not needed after it.
- After `onDone` the last picture stays 0.9 s for the shell's fade, then the plane is removed. When the shell leaves in another way (restart, title), call `fly.abort()`.
- `update(dt, input)`: `input` is optional and only for tests; fly reads touch, mouse, keys and gamepad itself.
- While flying nobody else should call `audio.ambience()` or `audio.listener()`: fly uses the ambience wind as the sound of the air.
- `fly.stage`: `off | fly | replay | card`.
- The cockpit model is drawn last on a cleared depth buffer, 10 times larger around the eye. Its materials are switched to `transparent = true`, so they must not be shared with the world.
- Fly draws the PAPI and the yellow zone. World: please no PAPI of its own at 320 to 360 m past the threshold on the left.

- `goAround` in the result: the plane did not land; no stars, no penalty intended.

## Bot numbers
Printed by `harness-fly.mjs` (about 21 s). It fails when the kid in Easy or the learner in Real gets a star in fewer than 80 % of the tries.

## Known limits
- Real: the two heaviest types (freighter, jumbo) are clearly harder; the learner bot often lands them too hard.
- Bots are not children: the feel still needs a real child on a real iPad.
- The cockpit screens redraw every 50 ms of real time, so they are stale after fast-forwarding in tests (`shoot.mjs` waits for them).

## Wishes for the neighbours
- world: runway edge, threshold, centre and approach lights at night and in fog. Without them the night landing has only the PAPI, the yellow zone and the gates.
- audio: `gear`, `flaps`, `gate`, `flare`, `spoilers`, `callout {value: 100|50|30|20|10}` are called but do not exist yet (silent until then).
- shell: `endFly()` should call `fly.abort()`; today a restart or a return to the title in the middle of a landing leaves the fly part running.
- models: `anim.spoilers(0..1)` is called when it exists.

## State and next steps (25 Dec 2026, paused)
- Done and committed: all of `pb/findel/fly`, with the real world, planes and cockpit. Harness, touch test (Chromium and WebKit) passed on the last code.
- Frame time on the Mac Mini GPU, 820x1180, medium: 6 to 9 ms, worst 14 ms. Not measured on a real iPad.
- Next 1: soften Real for freighter and jumbo (`pitchW` and `flareH` in `config.js`), then run the harness.
- Next 2: look at a night and a fog landing again once the world has runway lights.
- Next 3: listen to a landing once the missing sounds exist.
- Next 4: play one landing through the shell (`main.js`), including restart in mid-air; so far only `preview.html` was tested.
- Next 5: a real child on a real iPad, Easy, first try.
