# Surf Spot: handoff (2 Dec 2026)

Arcade id `surf`, page `pb/surf.html`, code `pb/surf/` (ES modules, no data files: everything is generated at load).
Boards: `surf` (a heat: the two best waves of four minutes, higher is better) and `surf-well` (the best single wave, free surf and heats).
Inspired by the genre of the indie game shown in a reel Ian sent (paddle to the peak, take-off, barrels, airs, duck dives); name, art, HUD
and texts are our own. UI is Luxembourgish only (checked with the lod.lu spellchecker; surf words kept as jargon: Peak, Tube, Wipeout,
Take-off names of the moves).

## After every change
`python3 scripts/game_importmap.py` (the page's import map hashes every module), then `python3 scripts/check_site.py`.
Flow: `node scripts/flows/run_all.mjs =surf` and `FLOW_BROWSER=webkit node scripts/flows/run_all.mjs =surf`
(every browser run through `BROWSER_POOL=ski python3 ~/Library/Caches/browser-slot.py ...` on the Mini).

## Modules
- `config.js` all tuning (wave speed/heights/reef sections, surfer physics, scores, graphics levels, camera).
- `ocean.js` (pure) the wave model. Straight swell lines travel towards the beach (-z); each has a peel distance P; how far a point is
  behind the break, d = P - distance, gives the break state b (0 swell, 0.6 steep, 1.0 pitching, 1.3 barrel, 1.6 lip lands, 2+ whitewater).
  The cross-section is 13 control points interpolated between 6 key shapes by b (it folds over: lip + inside of the barrel), sampled with
  centripetal Catmull-Rom. `sample(x, z, refY)` = the water under a point (highest up-facing layer below refY + 0.7) plus `gap` = air up to the
  next layer (the lip over your head). Also the seabed (reef, lagoon, beach) and `scheduleNext(sec)` (tests).
- `water-view.js` the water grid, rebuilt on the CPU every frame from ocean.js (exactly what physics rides on): x columns denser near the
  camera, rows = each nearby wave's profile (hero wave more rows) + sparse open-sea rows; far waves are soft lumps; a far ring to the
  horizon. The shader: depth colour with the reef seen through (seabed texture holds albedo + height), Fresnel sky + clouds, sun glints,
  light through the thin lip (SSS + a little transmission), flow lines inside the barrel, foam (lip line, face streaks, whitewater, lace,
  shore), the surfer's blob shadow, the underside (Snell's window) for under water. `LOW` define = cheaper path for "Niddreg".
- `env.js` time of day (Moien, Mëttes, Nomëttes, Owes, Nuecht) x weather (Klor, Wollekeg, Bedeckt, Reen, Niwwel), random by default,
  chosen in the menu, T / G in game; shared uniforms + `SKY_GLSL` (skyColor, fog). `sky.js` the dome (clouds from the noise atlas) and the
  coast (merged hills + palms, 3 draw calls). `textures.js` noise atlas, ripple normals, seabed texture (generated at load).
- `surfer.js` (pure) the player's physics: paddle (catch assist when paddling down a face), duck dive, pop-up (early / caught / late =
  over the falls), ride (gravity on the face + a trim push towards a speed that grows with the steepness, fins align the velocity through
  the water with the board, pump, crouch stalls), lip launch (fast up and over the top) or ollie (Space), air (spins finish themselves to
  the next half turn; landing clean < 0.72 rad, wobble < 1.15, else a fall), wipeouts (lip lower than the headroom, whitewater, bad
  landing, pushed by whitewater while paddling), ride end (over the back, too slow, too shallow).
- `scoring.js` moves (Bottom Turn, Top Turn, Snap, Carve, Cutback, Roundhouse, Air [180/360/...] [Grab], Tube n s, Late Drop) go into a
  chain; the multiplier grows with different moves; a chain is banked after 2.4 s or at a clean ride end, lost in a wipeout; metres along
  the wave count too. `judgeOf()` maps points to a 0-10 "Wäertung".
- `surfer-model.js` capsules between joints from a small pose system (two-bone IK): lying + paddle strokes, pop-up blend, stance with the
  arms out, carve lean, crouch with a hand in the barrel face, grab, tumble; the board comes loose in a wipeout.
- `bots.js` two scripted surfers (not simulated): line-up, paddle for every 2nd wave, ride ahead of the break with turns and the odd air.
- `effects.js` spray particles (carves, lip spray blown back, the lip's explosion, landings, wipeouts), bubbles, the wake strip, rain,
  light shafts under water. `camera.js` chase camera along the motion relative to the wave; never inside the water except the barrel's air
  pocket and on purpose under water (duck dive, wipeout). `post.js` "Héich" only: HDR target, depth of field around the surfer, a little
  radial motion blur at speed, vignette. `audio.js` all synthesised (sea, rumble, wind, board hiss, splashes, chimes), arcade mute honoured.
- `input.js` keyboard / touch (pad left, three buttons right; `body.touch` on touch devices) / gamepad. `ui.js` + `ui.css` HUD, menu,
  help, wave card, heat result (Gitter look). `save.js` local + hub cloud save (`__pbSave` / `__pbWantSave` / `__pbLoadSave`, tiny record)
  and the board reporter. `main.js` the loop (physics at 120 Hz fixed steps), game modes, Grafik controller (`pb/gfx-ctl/quality-ctl.js`).

## Test hooks (`window.__surf`)
`start(mode)`, `ap` (autopilot: `ap.on`, `ap.trick`, `ap.spin`, `ap.stall`), `setInput(override)`, `setupTakeoff(sec)`,
`pose({ off, frac | p, phi, speed, mode, crouch, lean, air, spin, grab, freeze })` (puts the player on the breaking wave and freezes time:
used for the screenshots), `debugView` (free camera relative to the peel point), `reportForTest(points)`, `stats` (events log), `perf`.
URL: `?debug=1&q=low|medium|high&time=<id>&weather=<id>&seed=<n>&autostart=heat|free` (seed = the same waves every time, for tests).

## Not done / ideas
- No real playtest on an iPad / iPhone yet (only Playwright WebKit and Chromium at those sizes). Grid sizes per level in `QUALITY`.
- The barrel is a single folded sheet: from some angles the lip edge is polygonal (column spacing) and the tube is less round than a real one.
- Bots are scripted; they never wipe out and do not react to the player (no collisions, no drop-in rules).
- No ghost / replay, no online mode, no daily challenge. Sound is synthesised (no recorded surf).
