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
  The cross-section is 18 control points interpolated between 9 key shapes by b (it folds over: lip + inside of the barrel), sampled with
  centripetal Catmull-Rom (see "Visuals round 2" below for the point roles). `sample(x, z, refY)` = the water under a point (highest up-facing layer below refY + 0.7) plus `gap` = air up to the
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
`start(mode)`, `ap` (autopilot, `autopilot.js`: `ap.on`, `ap.trick`, `ap.spin`, `ap.stall`, `ap.tube`, `ap.flip`, `ap.duck`), `setInput(override)`, `setupTakeoff(sec)`,
`camClear()` (clear view camera -> rider), `camSwing()`, `toPeak()`,
`pose({ off, frac | p, phi, speed, mode, crouch, lean, air, spin, grab, freeze })` (puts the player on the breaking wave and freezes time:
used for the screenshots), `debugView` (free camera relative to the peel point), `reportForTest(points)`, `stats` (events log), `perf`.
URL: `?debug=1&q=low|medium|high&time=<id>&weather=<id>&seed=<n>&autostart=heat|free` (seed = the same waves every time, for tests).

## Not done / ideas
- No real playtest on an iPad / iPhone yet (only Playwright WebKit and Chromium at those sizes). Grid sizes per level in `QUALITY`.
- Bots are scripted; they never wipe out and do not react to the player (no collisions, no drop-in rules).
- No ghost / replay, no online mode, no daily challenge. Sound is synthesised (no recorded surf).

## Visuals round 2 (2 Dec 2026): barrel, spray, surfer
Goal: look as good as the reference reel. Side-by-sides (reel left, ours right): /Users/Ian/work/surf-shots/compare2-{face,barrel,lip,air,
paddle,duck}.png (v1: compare-*.png). Work shots: ~/Library/Caches/ski-work/surf-visuals2/.
- **Wave shape** (`ocean.js`): 18 control points with fixed roles in every key (0-3 back, 4 back of the crest, 5 top, 6-7 outside of the
  lip, 8 lip tip, 9-10 inside of the lip, 11 roof, 12 overhanging back wall, 13 back wall, 14-15 floor of the tube, 16-17 flat water).
  Keys at b = 0, 0.6 (steep, near-vertical shoulder), 0.85 (lip leaves the crest), 1.0 (hook), 1.15 (falling curtain), 1.3 (round tube,
  inside ~1 h high and ~1 L wide = about 2x the surfer, lip landed in the trough), 1.6 (closing), 1.8 (collapsed), 2.0 (bore). The lip tip
  path over b traces the tube's outline, so from inside the mouth is round. `keyShape(b)` is exported; a profile plotter lives in the
  session scratchpad (surf2/plot.mjs: node plot.mjs out.png 0.6,1.0,1.3).
- **Physics follow-ups** (`surfer.js`, `config.js`): `lipPitchB` 0.86 (a crest that only feathers is no "lip" wipeout; the steeper keys
  made a small overhang at b 0.7); inside the barrel (`gap < 4.4`, b 0.95-1.6) the water carries the board at `pocketCarry` x wave speed and
  trim and pumping act as on a `pocketSlope` face (the new tube floor is almost flat; without this nobody could stay in the tube).
- **Water view** (`water-view.js`): columns `q.core` m apart within `q.coreW` m of the camera (0.3 m on Héich), then growing; hero rows
  scaled from `HERO_COUNTS` (most rows in the curl). Shader: inside-the-tube terms from the profile index (roof pale and streaky, back wall
  blue with a cyan glow near the top, aerated floor with whitewater streaks along the tube, a thin cyan rim on the lip's edge, softer greyer
  light inside); foam tables `foamOf` / `thinOf` rewritten for the 18 roles. LOW keeps only the cheap parts.
- **Tube camera** (`camera.js`): when riding in the tube the chase camera blends (`tubeK`, `__surf.tubeCam()`) to a point ~3 m behind the
  surfer in the middle of the air pocket (probes the pocket across the wave, a little towards the lip side), looking along the tube at
  the mouth, fov +8.
- **Spray** (`effects.js`): droplets are drawn as soft streaks along their screen motion (`aVel`), lit by the sun and glowing when backlit;
  mist puffs grow and fade. `plume()` = the big fan off the rail in a hard turn (main.js fires it while the carve is hard); the lip
  feathers spray as it pitches (blown back by the wind), explodes where it lands, and the barrel spits mist out along the tube (Mëttel /
  Héich). The wake is longer (2.8 / 3.6 / 4.4 s by level), travels with the wave (stays on the face) and has streaks.
- **Surfer** (`surfer-model.js`): lathe-shaped limbs and torso (oriented by the shoulder line), wet neoprene suit (sheen) with a thin
  accent panel, head with hair styles (`short`, `long`, `bun`), hands, feet; `sleeves: 'short'` = spring suit. Poses: arched paddling, hands
  on the rails in the pop-up, knees always bent, front arm down the line, crouch in the tube with the back hand dragging in the face.
- **Autopilot / tests**: `ap.tube` holds the pocket; flow step "the barrel" (pose into the tube, checks inTube, the tube camera, the HUD
  tube time, then pumps out down the line and checks the Tube move: it is only scored when he leaves the tube). `__surf.bench(n)` = per-view cost (CPU water rebuild, CPU spray update, GPU full render, GPU share of
  water + particles via a hidden-render difference; renders synced with a 1 px readback).
- **Costs** (Mac mini, headless Chromium, iPad-sized 1180x820 canvas at device ratio 2, tube view; v1 -> v2, ms per frame):
  Niddreg CPU water 1.7 -> 2.0, GPU water+spray 0.43 -> 0.92; Mëttel 2.4 -> 2.9 / 0.93 -> 1.3; Héich 2.9 -> 4.4 / 1.8 -> 2.8 (post pass extra).
  Every level ran at the 60 fps cap there. Not measured on a real iPad.
- **Not done / honest gaps**: the reel's barrel still reads better (its lip is a thin, crisp arc; ours is a thicker pale curtain near the
  camera, a little more saturated, the mouth's top-right corner is less round); spray droplets are soft ovals rather than fine feathery
  streaks up close; the surfer is stylised (no face, no fingers, no leash); the reel's inverted air pose does not exist (spins only).
  Tube time with `ap.tube` can run 10 s+ (the pocket carry makes the barrel easy to hold): tune `pocketCarry` if it feels too easy.
  (Round 3 below closes most of these.)

## Visuals round 3 + guide (2 Dec 2026): glassy lip, feathery spray, flips, a face, the first-time guide
Side-by-sides (reel left, ours right): /Users/Ian/work/surf-shots/compare3-{face,barrel,lip,air,paddle,duck}.png, overview compare3-all.png,
compare3-paddle-close.png (Ian's Safari shot left, ours in Playwright WebKit at 1720x1130 right), tutorial-*.png (the guide on desktop
and iPhone landscape). Work shots and scripts: session scratchpad surf3/ (shoot.sh + views.mjs, mkall.sh, bench.mjs, camprobe.mjs).
- **Lip** (`ocean.js` keys 1.0-1.6): the inside points 9-10 now run close to the outside (6-8), so the falling lip is a thin curtain
  (~0.06 L at the tip, ~0.12 L higher up) instead of a 0.25 L slab. **Tube colours** (`water-view.js`): regions by profile index:
  `lipInK` (8.1-10, the inside of the curtain: glassy dark teal with a little sky light where it is thin), `roofK` (10-12.5: grey-white
  streaky spray), `wallK` (deep teal, a little lighter near the top), `floorK` (aerated, whitewater streaks); the cyan SSS and the
  hN-glow are switched off inside the tube (cyan only where thin water is backlit); one crisp bright line on the lip's edge (si = 8).
  The open-face glow is a little weaker (deeper teal walls like the reel). Roof foam lines start at si 9.5 (the lip stays glassy).
- **Swell lines**: an approaching unbroken swell's front face is darker and reflects less sky (`swellK`), so the next set is visible on
  the horizon while waiting; the HUD says "D'Well kënnt · 46 m" (distance to the swell) from 14 s before it arrives.
- **Spray** (`effects.js`): droplets are hair-fine streaks (width a quarter of the size, at least 1 px, length = motion in 45 ms) drawn
  as a tuft of up to three strands with tapered tails (feathery), mist puffs have a wispy edge.
- **Flips** (`surfer.js`, `scoring.js`, `config.js` `flipMin/flipMax`, `SCORE.flip/cork`): Space (touch ⤒ "Salto", pad A) in the air =
  a backflip; each press adds a full turn if the air time left allows it (rate timed to the air time, 6.5-13 rad/s, else the press is
  ignored), so a started flip always comes round; landing uses the larger of spin / flip error (same forgiving limits). With a spin
  it is a "Corked 360/540...", two flips "Double Backflip". Moves kind `flip`. The model rolls rider + board over the board's long axis
  around the rider's middle (`update({ flip })`) and tucks. Autopilot `ap.flip`. Help texts updated.
- **Surfer** (`surfer-model.js`): one vertex-coloured head mesh (skull with a narrower jaw, eyes in a shaded socket, brows, nose, ears,
  a hint of a mouth, the hair merged in), hands with a palm, four curled fingers and a thumb, real feet, slimmer legs, a leash (dynamic
  tube, one draw call) from the back ankle to the tail plug (follows the loose board in a wipeout), board with a narrower tail, a coloured
  rail band and a dark tail pad. Lying: legs together on the tail, a crawl stroke (hand in ahead of the head, pull to the hip, recovery
  with the elbow up), arms resting forward when not paddling; the head's up vector is fixed while lying (the hair was underneath = the
  "bald dome" in Ian's Safari shot). Suit a little lighter and matter so the form reads.
- **Camera** (`camera.js`): the spring could lag into a fast rising wave (camera under water for ~0.5 s while the wave lifts a paddler,
  also before this round); the actual camera position is now clamped above the water too (the air pocket of the tube still allowed).
- **Pose hook**: `pose({ frac })` resamples the face under the lip (it sometimes put the surfer on top of an overhanging lip).
- **Guide** (`tutorial.js`, "Wéi spillen?" in the menu): runs on the first game (localStorage `pb_surf_tut` + save field `tut`), nine
  steps each waiting until done (peak, paddle into a wave, stand up, steer, pump, a turn, an air, the barrel, a duck dive), a card top
  centre with key caps (keyboard / touch buttons, the real touch button pulses / gamepad, by `input.device()`), skip button. While it
  runs: waves come within ~7 s, the take-off is forgiving (`s.assist`: catch at 52 % of the wave speed, no early / late wipeout), the heat
  clock stops, the wave card is not shown, move pop-ups and banners sit lower. `?tut=0` turns the automatic start off (the =surf flow).
- **Flows**: =surf has a flip step; new =surf-tutorial (`scripts/flows/surf_tutorial.mjs`) plays the whole guide with a driver
  (autopilot + inputs), checks caps per device, the pulsing button, layout at 874x402, skip, remembered; `SURF_TUT_SHOTS=dir` saves shots.
- **Costs** (`__surf.bench`, Mac mini headless Chromium, 1180x820 at ratio 2, tube view, ms per frame, before -> after):
  see the round-3 report; GPU full render Niddreg 2.29 -> 2.49, Mëttel 3.52 -> 3.70, Héich 7.06 -> 7.02 (noise); CPU water unchanged.
- **Honest gaps**: the reel's roof spray is softer and more volumetric; our streaks are texture lines. The face up close is deliberately
  simple (no texture). Not tested on a real iPad / iPhone. Bots never flip.

## Real gameplay round (2 Dec 2026): camera, spray, getting back out, honest score
Ian asked for unposed screenshots; live play (autopilot, no `pose`) showed: the ride camera in white foam with the rider hidden, an air's
spray covering a third of the screen, a paddle -> wipeout -> paddle loop that never got back to the peak in 2 minutes, and a HUD that said
2.540 during the wave while the card said 165. Before: /Users/Ian/work/surf-shots/gameplay-sheet.jpg; after: gameplay2-sheet.jpg (1440x900
WebKit High, 150 s) and gameplay2-phone-sheet.jpg (874x402 touch). Work shots + the recorder: ~/Library/Caches/ski-work/surf-gameplay/
(record.mjs = autopilot free surf, a shot every 1.2 s + a log line: mode, camera height over the water, line of sight, swing, HUD, card;
sheet.sh = ffmpeg contact sheet; pick.py = frames by category).
- **Camera** (`camera.js`). Root causes: (1) "behind" was the motion relative to the wave, which on the drop points at the beach, so the
  camera sat seaward of him on the back of the rising wave / in the lip, with the crest between camera and rider, clamped 0.4 m over the
  water (frames 11-12 = the lip's foam and spray at the lens); (2) a world-space spring trailed ~2 m behind a 10 m/s rider, i.e. back up
  the face into the foam. Now: "behind" is mostly along the line (never more than a little seaward), and it swings round towards the beach
  (more frontal, a bit higher, looking more at him) as far as needed for a clear view (`clearView`: no water within 0.35 m of the line to
  his chest, not low over young whitewater, 1.2 m of room around the lens); the spring works on the offset from the rider (no trailing),
  with a minimum distance of 2.6 m (a side switch in a top turn used to blend straight through his head); the side only flips above
  4 m/s along the line.
  The tube camera is unchanged. Motion blur max 0.07 (was 0.12).
- **Spray** (`effects.js`): particles fade out within ~2 m of the lens (mist within ~4.5 m), and spray between the camera and the rider is
  thinned to 25 % around him on screen (`uFocusPos`), so the air / landing bursts stay big but never hide him.
- **Getting back out**. Root causes: rides end 80-140 m down the reef; paddling back (2.6 m/s) through a set takes 1-2 minutes; the duck
  dive lasted 1.25 s but the broken zone (from 1.5 m behind the crest to 2.6 heights in front) takes ~1.7 s to pass, so a duck at the
  prompt came up inside the whitewater and got rolled anyway; the autopilot never ducked. Now: `lineup.js` takes you back to the peak
  2.6 s after you are back on the board when a ride ended > 30 m from the peak (HUD "Zréck op de Peak · 2 s"; R does it at once), to a
  safe spot just outside where it breaks there (`peakSpot`); the duck dive stays under while broken water or a pitching lip is over you or
  arriving (`dangerAhead`, up to `duckMax` 3.2 s), so a press up to ~1.4 s early works; an old bore far inside (`softBoreE`) only shoves
  you back; the duck prompt uses the same zone (`dangerZone` in surfer.js is the single definition). The autopilot (`autopilot.js`, also
  used by the headless `scripts/surf/sim.mjs`) duck dives with the same check. Sim, 150 s autopilot: 2 take-offs before, 5-6 after; a
  paddle-out from 25-90 m inside with ducks: 0 wipeouts (before: 2-6).
- **Score** (`scoring.js`, `ui.js`). Both numbers were "right": the HUD showed banked + metres + the OPEN chain, and a wipeout loses the
  open chain (the card showed what was kept). With the autopilot turning every second the chain never banked, so a whole ride (up to
  14.400 points in one test) sat in it. Now the big HUD number is only what is safe (= what the card will say), the chain line shows the
  open value apart ("+2.375 ×1,6 Air 180 Grab · Top Turn"), a chain banks itself at `chainMax` 6 moves, and a wipeout says "Kette verluer
  (−n)" in the banner and on the wave card.
- **Physics bug found on the way**: an ollie right after the board snapped onto a higher layer (the top of the lip) took that snap as
  12 m/s upward speed: 13 m airs lasting 3.4 s. The board's upward speed is now capped (`rideVyMax` 6, the ollie adds to at most 3).
- **Flow**: =surf has "real play, no pose": free surf with the autopilot until 3 take-offs (must happen within 3 minutes; ~50-60 s
  in the runs), clear view of the rider in >= 90 % of ride samples, rider in the middle of the screen >= 95 %, and the HUD's points
  during each wave never above its wave card's, the camera never closer than 1.8 m.
- **Still weak**: the autopilot's spinning airs often land badly ("Schlecht gelant") and it hops from air to air, so many rides end in
  a wipeout; at the take-off the pitching lip right beside him is seen edge-on as a thin bright white "sail" at the side of the frame;
  a wipeout inside a long tube loses the whole tube (the Tube move is only scored on the way out; consistent, but harsh after 13 s);
  `pocketCarry` still makes 10 s+ tubes easy; a little radial motion blur at the frame edges on Héich; no real iPhone / iPad test
  (Playwright WebKit only).

## Weak points round (3 Dec 2026): the white "sail", fair tubes, a decent autopilot, the framing
Ian: "fix the remaining weak points too". Sheets: /Users/Ian/work/surf-shots/gameplay3-sheet.jpg (WebKit 1440x900 Héich, 150 s,
autopilot, no pose) and gameplay3-phone-sheet.jpg (874x402 touch, 75 s); take-off close-up lip-before.png / lip-after.png (same
seed and moment). Work shots, the recorder (record.mjs: now with ap.mix and the tube / landing log) and scripts: ~/Library/Caches/ski-work/surf-weak/.
- **The white "sail" at the take-off was the wake, not the lip** (proved by hiding the wake mesh in a frozen frame). Root cause:
  every wake vertex was sampled from a fixed height (`ocean.sample(x, z, 6)` = the highest layer under 6.7 m), so on a breaking wave
  one side of the ribbon snapped onto the lip / the back of the wave and the ribbon stood up as a white wall beside him; on the drop
  the points (carried with the wave) piled up at the board and twisted the ribbon into white shards. Now (`effects.js`): each point
  follows the layer it was laid on (sampled just above its last height; a jump > 0.9 m kills it), a pair whose sides end up far apart
  is hidden, a new point only after 0.3 m of motion over the water, the trail fades where it has slid up a steep face and within
  1.6-4 m of the lens, and it is lacy / see-through (no solid white core). Plume mist is a quarter of before and droplets ~2/3 (a hard
  bottom turn filled the particle pool and hid him); spray between camera and rider is thinned to 12 %.
- **Tube points are banked every 2 s** (`scoring.js`, `SCORE.tubeBank`): inside the tube the value so far goes straight to the safe
  points (toast "Tube geséchert +n", HUD "Tube! 5,1 s · 4 s geséchert"); leaving it the rest goes into the chain as "Tube n s" (the
  pop-up shows the whole tube's value); a wipeout only loses the open part. A tube of t s is worth `tubePerSec x t^1.35` (was ^1.2:
  long tubes are rarer now, so they pay more per second).
- **Tubes take skill** (`ocean.js`, `surfer.js`, `config.js`): the curl surges and backs off (peel speed x (1 ± 0.13), ~5 s period, a
  phase per wave: `peelWobble`), and the foam ball (`foamDist`) catches you when you are more than foamD m behind the curl: 9 m at
  the start (x sqrt of the section's hollowness), shrinking 1.1 m/s, after 6 s 0.55 m/s (the mouth is ~2.5 m in front of the curl, so
  ~13 s is the most anyone can hold). Wipe reason `foam` ("D'Tube ass zougaangen!"). Pump in the pocket = +3 m/s trim speed (so a
  surging curl can be held), crouch alone stalls (−3 m/s), crouch + pump keeps the speed (low under a lip). The HUD warns
  "Méi séier!" when the foam is within 2.2 m. The guide (`s.assist`) never closes the tube. Help text has one new line.
  Past the reef's end (x > endX) the backing-off wave no longer throws a lip wipeout (it closed out there for no visible reason).
- **Airs are forgiving** (`surfer.js`, `SURF.spinStartT / spinMinAir / spinSettleMax / spinAutoT`; same clean / crash limits as Ski
  Alpen's park): a turn held into a small hop does not spin (only after 0.08 s in the air and with 0.28 s of air left), a released
  spin turns fast enough to finish before touch-down, and 0.12 s before touch-down a held spin finishes itself. Root cause of the
  "Schlecht gelant" crashes: the autopilot (and a player carving into an ollie) steered from the first frame of 0.2-0.35 s hops.
- **The autopilot rides like a decent player** (`autopilot.js`): bottom turn -> up the face -> top turn, a cutback when far out on the
  shoulder, an air off the top turn (heading back down the line: an ollie straight up the face flew over the back and ended the ride,
  one into a steep face was a 0.03 s hop) at most every 4.5-7.5 s (a spin on every second one, let go at ~150 degrees), races low when
  the curl is close, crouches under a low lip, kicks out before the reef ends; `ap.tube` sets up the barrel (stalls low until the curl catches up), holds the pocket with a 0.2 s reaction and a
  look-ahead of the curl's speed, and leaves after a planned 1.5-5 s (or when the pocket gets tight); `ap.mix` = the barrel on about
  every second wave; `ap.greedy` = never leaves on purpose (flows). Also used by `scripts/surf/sim.mjs` (`--mix`, `--tube`; now
  prints tube lengths and landings).
- **Framing** (`camera.js`): after the springs the look point is turned towards the rider until he is within 45 % of the half field of
  view (more in the tube view): he can no longer drift to the frame edge in a big air or a swing. =surf now needs >= 97 % (was 95 %).
- **Numbers** (headless sim, 4-6 seeds x 240-300 s). Tubes before: the old autopilot in trick mode drifted into 8-27 s tubes
  (8.0 26.7 10.3 8.2 6.0 9.8 8.6 25.7 10.5 21.8 24.4 24.6 8.0 27.6 23.8 10.1 9.2 14.0 19.9 10.3 5.1 1.7 s) and `ap.tube` from a real
  take-off never got in (all whitewater). After: `ap.mix` tubes median ~5 s, ~95 % between 2 and 7 s, longest ~8-10 s; a "perfect
  information" bot (`ap.greedy`) holds 8-9.7 s at most. Rides ending in a wipeout: ~85 % before (land / lip / whitewater), after 1 of 28
  (trick) and 0 of 27 (mix) in 4 x 300 s; landings: before 2-5 crashes + 2-8 sketchy per 300 s, after 0 / 0 of ~90, every air scored.
- **Tests**: `node scripts/surf/tube-test.mjs` (banking, foam ball, forgiving landings, autopilot tube distribution and clean airs).
  =surf: the barrel step checks the 2-s banking and the HUD, a new step stalls deep in the tube (the foam ball takes him, the banked
  points stay on the wave card); real play uses `ap.mix`.
- **Unposed runs** (WebKit): 150 s desktop Héich: 3 waves, 0 wipeouts, 7 airs all clean, tubes 5.3 5.8 5.3 5.0 2.6 s (one wave with
  re-entries), wave scores 19.5k / 17.5k / 10.1k; 75 s phone 874x402 Mëttel: 1 wave (6.5k), tube 4.8 s, 0 wipeouts, one duck dive.
  =surf real play (3 waves): rider in the middle of the screen 499/499 (Chromium) and 502/502 (WebKit) samples, clear view 98 %.
- **Still weak / not done**: the take-off wake right behind the board is still a light, fairly flat sheet for the first second (no
  longer a wall, but not real foam); the bottom-turn spray can still wash the rider out for a frame or two when the camera sits on the
  spray side; on a tube wave the autopilot sits high near the crest for a while as it stalls for the curl (unrealistic line, no
  wipeout); multiple short re-entries into the barrel on one wave (it scores each as its own Tube); the reef's end still closes out
  just before x = endX (rare now); the foam ball / drift have only been played by bots (the autopilot has perfect pocket data,
  humans read the curl and the "Méi séier!" hint): real-thumb tuning on an iPad / iPhone is still to do.
