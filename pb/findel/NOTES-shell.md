# Findel shell: page, env, camera, drawing, main.js

How it works, only what the code does not show at once:
- `env/atmosphere.js` patches three's shader chunks **globally**: every material with `fog: true` gets haze, cloud shadows, wet and snow. Planes, vehicles and people carry the define `ATM_ACTOR` (set in `render/planes.js`, `render/vehicles.js`) and skip wet and snow. Own ShaderMaterials spread `env.air` and use the fog chunks.
- Puddle mirror (`render/mirror.js`): only objects on layer 2 show in it (`mirror.add`). Off on "low".
- `/pb/findel.html?test=1` gives `window.__findel` (sim, rig, freeze(time, weather), rich()).
- Tests: `node scripts/flows/findel_day.mjs` (the whole first day with taps), `node scripts/flows/findel_look.mjs` (pictures and cost; FINDEL_SHOTS, FINDEL_QUALITY, FINDEL_SIZE, FINDEL_ONLY). Run them through browser-slot.py.

## State and next steps (paused 25 Dec 2026)
- Works with the real modules: title, day 1 from the first landing to the report, landing by hand and back.
- `findel_day` has never passed: it stopped at "buy", because `ui/shop.js` gave no items then. Run it again; buying and day 2 are not proven.
- main.js should pass `week: true` to `ui.screen('daystart')` in week mode (not done yet).
- Not checked: the camera after a hand-flown landing (fixed, not run again), 390x844, desktop, WebKit, low and high quality, the arcade frame, the full week day, camera gestures.
- `findel_look` passed on medium before the last world, vehicle and people commits: measure again.
- Open here: jet bridges (`world.bridge` is still empty), stand highlight (`world.standMarks` is still empty), lamps on the apron at night, rain streaks too big close up.
- For sim: the last plane climbs about 40 s before the day ends; the first taxi to the stand took about 70 s. For ui: the toast covers the tutorial box.
- Import map: run `python3 scripts/game_importmap.py` after new modules, then commit `pb/findel.html`.
