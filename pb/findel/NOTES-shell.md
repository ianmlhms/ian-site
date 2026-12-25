# Findel shell: page, env, camera, drawing, main.js

How it works, only what the code does not show at once:
- `env/atmosphere.js` patches three's shader chunks **globally**: every material with `fog: true` gets haze, cloud shadows, wet and snow. Planes, vehicles and people carry the define `ATM_ACTOR` (set in `render/planes.js`, `render/vehicles.js`) and skip wet and snow. Own ShaderMaterials spread `env.air` and use the fog chunks.
- Puddle mirror (`render/mirror.js`): only objects on layer 2 show in it (`mirror.add`). Off on "low".
- `/pb/findel.html?test=1` gives `window.__findel` (sim, rig, freeze(time, weather), rich()).
- Tests: `node scripts/flows/findel_day.mjs` (the whole first day with taps), `node scripts/flows/findel_look.mjs` (pictures and cost; FINDEL_SHOTS, FINDEL_QUALITY, FINDEL_SIZE, FINDEL_ONLY). Run them through browser-slot.py.

- Tests are three: `findel_day`, `findel_look`, `findel_arcade` (the arcade frame on a phone; it adds the tile itself until `arcade-catalogue.js` has one).
- `render/vehicles.js gangway()` calls `world.bridge`: at the door while passengers move, away once all are on board, so before push-back.
- The sim stops at `dayEnd` while the last plane still climbs; `flyOut()` in main.js lets it fly on in the picture.
- The shadow map is not redrawn when the light is too weak to see a shadow (night rain); the puddle picture is off below wet 0.4 (fog) and leaves out trees and parked vehicles.

## State (25 Dec 2026)
- Pass: `findel_day` in Chromium and WebKit (day 1, report, buying, saving, day 2), `findel_arcade` in Chromium, `findel_look` on medium 1180x820 and in part on low 390x844. By script also: landing by hand and back, the whole week day to its report, camera by mouse, wheel, two fingers and keys.
- Cost on the Mac Mini: medium 48 to 85 calls, 324k to 416k triangles, 60 fps, script 1 to 3 ms (week day at most 99 calls, 423k); low 27 to 48 calls, 158k to 194k.

## Open
- Never run on a real iPad or iPhone. Memory and a lost WebGL context were not measured or tried again.
- Triangles on medium are close to the limit of 450k. First thing to drop if an iPad is slow: tree shadows (`world/nature.js`, 48k).
- `findel_look` on high, and on low the looks dawn, noon, gold, snow, storm, were not run.
- Rain streaks are too big close up. A lamp mast can stand in front of the close-up camera.
- For sim: the first taxi to the stand takes about 70 s. For ui: on 390 px "39 596 €" breaks into two lines in the report.
- Changed by the shell in ui files: tutorial box higher (`ui.css`), signs avoid it (`ui/index.js`), no sign when nothing is asked (`ui/pins.js`).
- Import map: run `python3 scripts/game_importmap.py` after new modules, then commit `pb/findel.html`.
