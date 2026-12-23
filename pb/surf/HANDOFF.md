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
  chosen in the menu, T / G in game; shared uniforms + `SKY_GLSL` (skyColor, fog). `sky.js` the dome,
  `clouds.js` the clouds, `coast.js` the island (see "Look round 2"). `textures.js` noise atlas, ripple normals, seabed texture (generated at load).
- `surfer.js` (pure) the player's physics: paddle (catch assist when paddling down a face), duck dive, pop-up (early / caught / late =
  over the falls), ride (gravity on the face + a trim push towards a speed that grows with the steepness, fins align the velocity through
  the water with the board, pump, crouch stalls), lip launch (fast up and over the top) or ollie (Space), air (spins finish themselves to
  the next half turn; landing clean < 0.72 rad, wobble < 1.15, else a fall), wipeouts (lip lower than the headroom, whitewater, bad
  landing, pushed by whitewater while paddling), ride end (over the back, too slow, too shallow).
- `scoring.js` moves (Bottom Turn, Top Turn, Snap, Carve, Cutback, Roundhouse, Air [180/360/...] [Grab], Tube n s, Late Drop) go into a
  chain; the multiplier grows with different moves; a chain is banked after 2.4 s or at a clean ride end, lost in a wipeout; metres along
  the wave count too. `judgeOf()` maps points to a 0-10 "Wäertung".
- `surfer-model.js` a skinned body (`body.js`, `head.js`, `surfer-paint.js`) on joints from a small pose system (two-bone IK): lying + paddle strokes, pop-up blend, stance with the
  arms out, carve lean, crouch with a hand in the barrel face, grab, tumble; the board comes loose in a wipeout.
- `bots.js` the other surfers: each one is a createSurfer + createAutopilot, the same physics as the player. They take turns, pull back when
  the player wants the wave, kick out when he is deeper or near, fall, duck, and go back to the line-up unseen only.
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
  (Round "Human bug hunt" below closes most of these.)

## Human bug hunt (4 Dec 2026): "still really buggy"
Fernando (first time, laptop keyboard or school iPad) found it "still really buggy"; nobody knew which bugs. Earlier rounds tested with
the autopilot, which has perfect data. This round played like humans: `scripts/surf/human-hunt.mjs` drives the game with real keys or
real pointer events on the touch buttons, using only what a player sees (HUD status line, the arrow, the guide's card, lying or
standing, roughly where the curl is), reacting 200-450 ms late and making mistakes. Scenarios: `first` (the guide runs), `masher`
(random keys, both directions at once, Esc / P / H / R / Enter spam, keys during transitions), `clumsy` (into the whitewater, the wrong
way, over the back, sits still, paddles off the map and to the beach, duck spam), `lifecycle` (tab-out mid-ride and mid-air, resize /
rotate, Grafik switch, sound, LB/EN switch, blur, pause in the air), `long` (heats back to back), `heat` (to the result, reload, bests
saved signed out). An in-page monitor logs page / console errors, NaN, modes that never end, the camera under water or too far, the
rider off screen, HUD boxes overlapping or with broken text, the wave card's score vs the stats, the guide stuck on a step, keys without
an effect within 400 ms, three.js geometries / textures, frame time; it screenshots suspicious moments. Runs: Chromium and WebKit,
1440x900, iPad 1180x820 and 820x1180 (touch), 90-660 s each (work dirs: session scratchpad hunt*/).

### Bugs found (how found -> root cause -> fix)
1. **Space on flat water was a wipeout** ("Wipeout! Ze fréi!"). Masher: 29 wipeouts in 150 s, nearly all "early"; clumsy rider 3x.
   `pop()` wiped whenever the wave had not caught him, even with no wave under him. Now only a pop-up on a wave's face can be too
   early; elsewhere it does nothing. (Masher after: 6 wipeouts in 150 s and 3 waves ridden.)
2. **Space twice in a ride = a crash.** A mashed Space chained 0.03-0.08 s hops (it re-launched on the landing frame, also under the
   tube's roof), and the second press was taken as a backflip that could not come round: "Schlecht gelant". Root cause: the air-time
   estimate assumed the water under him stays put, but the face rises under a rider in the pocket. `airTimeLeft()` now marches the
   board's fall against the moving wave (the surface at (x, z) in t s = the surface now at (x - peel speed t, z + wave speed t)), a
   started flip speeds up to finish before touch-down (`flipRush` 22 rad/s), an ollie needs 0.3 s on the board (`ollieCool`) and 2.3 m
   of air above him (`ollieRoom`).
3. **The guide sent beginners to the beach.** Step 2 said "Dréi dech Richtung Strand a paddel fest" wherever he was; the guide also sent
   a wave every 7 s and switched the line-up return off, so after one wipeout inside, a first-timer met whitewater every 7 s. WebKit
   first-timer run: 0 take-offs in 180 s, paddled from z -21 to z -201 doing what the card said. Now the card says "Paddel zréck bei de
   Peak" more than 14 m away, "Waart um Peak op déi nächst Well" until a wave is 4.5 s out, then "Eng Well kënnt!"; waves come sooner only
   near the peak; the line-up return runs in the guide too (from 12 m, `LINEUP.tutorialDist`) and also after a wipeout without a ride
   (whitewater that washed a paddler in). After: both first-timer runs (WebKit desktop, Chromium iPad) finish all nine steps.
4. **The guide could wall a player at one step for ever** (the barrel, an air): it moves on after three rides on a ride step.
5. **The foam ball was unplayable for humans.** "Méi séier!" came when the foam was 2.2 m behind him: 0.23-0.64 s before it took him.
   `scripts/surf/human-tube.mjs` (a rider who reacts only to the HUD, 300 ms late): with the old rules 60 of 61 tubes ended in the foam.
   Now the warning is by time (1.6 s at the current closing speed, or 3.2 m: `foamWarnT` / `foamWarnD`) and the foam touches him for
   0.35 s (or 1.2 m) before it takes him (`foamGrace` / `foamDeep`): 16 of 62, warned 2-6 s ahead (he pumps when warned). The HUD shows
   the banked seconds and the warning together; a lip that comes down while the foam is on him counts as the tube closing.
6. **He could paddle up the beach, under the sand, and away for ever.** The board grounds where the water is shallower than 0.45 m
   (`groundDepth`), `BOUNDS` in surfer.js keep him near the reef.
7. **R (or a new game) during a duck dive blocked duck dives for 99 s** (`place()` left `duckCool` at 99; code review, checked in
   =surf-human). `place()` now resets every transient (spin, flip, tube clock, foam, pump, cool-downs); a new game also clears the
   line-up return, queued events and a frozen pose.
8. **H opened the help over a running ride** (no pause, and H did not close it). H toggles; during play the help pauses like the menu.
9. **A tap shorter than a frame was lost** (input.js only read held keys once per frame: a fast tap, or a slow frame on an iPad, and
   Space / ↓ did nothing). Presses of Space / ↓ and of the ⤒ / ▼ buttons are latched until the next frame reads them.
10. **iPad portrait: the wave card covered "Dauchen"** for 6.5 s (z-index above the touch buttons). On touch the card fits between the
   pad and the buttons, or sits above them where there is no room.
11. **iPad portrait: the status line ran under the top-right buttons** (one long nowrap line). It wraps inside the free middle.
12. **The toast ("+9.113 (×3,8)", "Wieder: Niwwel") was drawn across the wave card.** It is placed above the card's real top.
13. **A language switch while the wave card showed kept the card for ever** (re-rendering it cleared its hide timer).
14. **Gamepad Start could not close the menu** (the pad was not read while the menu was open); R / Y no longer teleport the surfer
   behind an open menu.
15. **The headless tools were broken since the English release** (`lang.js` read `window` in Node: tube-test.mjs and sim.mjs crashed).
16. **Under water (every duck dive, every wipeout) there were pale "lit boxes" on the reef**, at night too (seen on the human contact
   sheet). Found by hiding scene parts one by one in a frozen frame (`scripts/surf/underwater-ab.mjs`; note effects.update re-shows the
   shafts every frame): they were the light shafts, 18-28 m tall quads (cutting into the reef with a hard edge), and over the reef in
   2-3 m of water short, wide, bright quads. Now a shaft reaches from the surface to 70-95 % of the local depth, is never wider than a
   third of its height, shows only in water deeper than ~5-9 m, and follows the sun (none at night, less under clouds).
17. **iPad: the bank toast covered the rider's board** for 1.8 s (centred low). On touch it sits at the left above the steering pad.
18. **Phone landscape (402 px high): the move pop-up and the banner touched** ("Carve +231" on "Kick-out"); spaced on short screens.

Contact sheets of human-like play (the driver above, no autopilot, no pose; WebKit, final code): /Users/Ian/work/surf-shots/human-sheet.jpg
(1440x900 Héich) and human-ipad-sheet.jpg (1180x820 touch Mëttel), 160 s each, 24 frames (every frame not lying on the board, the rest
paddling, in time order). Earlier versions of these sheets showed bugs 16-17.
Not bugs (checked): no NaN, no camera under water outside duck / wipe, no stuck modes, no score drift (wave card = stats in every run),
bests saved signed out and shown after a reload, heat -> result -> again / menu fine, three.js geometries flat (63 -> 71 and stays) over
11 min, heap ~37 MB, frame p95 16.7 ms (headless, 60 fps cap), key -> visible effect p50 49 ms / p95 96 ms (781 keys). The particle pool
is often full (1200 on Mëttel, 2600 on Héich): it is a ring buffer, the oldest drops are recycled (no visible gap in the shots).

### Weak points from the last round
- **Take-off wake** (`effects.js`): proved with the wake mesh hidden in the same frozen frame that the light sheet was the wake. Root
  cause: on a steep face the code pushed the trail's *age* up as a fade, which selected the old lace look (a translucent sheet with a
  straight edge). The steep fade is now its own channel (`aWake.w`, really transparent on the take-off face), and the young trail is two
  broken foam lines off the rails with bubbles and a thin seam (noise keyed to a per-point seed, so the pattern stays on the water),
  blending into the lace after ~1.5 s. Shots: session scratchpad moments-before/, moments-after/, moments-ab2/ (`scripts/surf/moments.mjs`
  grabs frames 0.25 / 0.6 / 1 s after each take-off and at hard turns; WAKE_AB=1 adds the same frame without the wake).
- **Spray over the rider in a bottom turn**: the thinning only touched spray more than 0.6 m in front of his chest, so the rail spray at
  his own depth sat on his legs. Now spray in front of or level with him is thinned over his whole body on screen (a feet-to-head
  segment), the fan beside and behind him stays: 10 of 10 hard-turn frames show him clearly (was a white blob on his legs).
- **The reef's end closing out**: not reproduced. `scripts/surf/reef-end.mjs` (the autopilot with `ap.toEnd`, no kick-out): 0 wipeouts
  near endX in 59 rides (turns) and 94 rides (tricks + barrels, 900 s x 5 seeds); rides end "over" / "shallow" 40-85 m past endX.
- **The autopilot sitting high while it stalls for the barrel**: it stalls only below 55 % of the wave's height (`SETUP_STALL_REL`).
  `scripts/surf/setup-probe.mjs` (ap.tube, 3 x 300 s): height while setting up p90 1.11 -> 0.67 wave heights, time above 0.7: 20 % ->
  10 %; tubes 51 -> 52, median 6.4 -> 5.8 s.
- **Re-entries scored as separate tubes**: out of the barrel for less than 1 s (`SCORE.tubeMerge`) and back in = the same tube (scoring
  and the surfer's foam clock); out into the air closes it. tube-test.mjs checks both cases.
- **Foam ball for human reaction times**: see bug 5.
- **iPad touch comfort**: on tablets (>= 760 x 600) the pad is 210 x 100 and the buttons 78 / 104 px; the thumb can also steer anywhere
  on the left 42 % of the picture (from where it lands, like the pad), not only on the pad.

### Tests
- Final code (79473b66): =surf, =surf-tutorial, =surf-human and =surf-en all pass in Chromium and in WebKit (power mode, through
  browser-slot.py); deployed and the live files on ian.lu match the repo.
- `node scripts/surf/tube-test.mjs`: all ok (15 checks, incl. the two re-entry cases).
- New flow **=surf-human** (`scripts/flows/surf_human.mjs`): Space on flat water, R during a duck dive, Space mashed in a ride, H pauses,
  the beach line, the guide far from the peak, iPad portrait card / buttons / status, the language switch with the card open, thumb
  steering on the picture, 60 s of human-like free surf with real keys (no NaN, no endless mode, rider on screen 602/602, no errors).
- =surf: the foam step accepts the tube closing by the lip too (the foam now touches him 0.35 s first; stalling on, the roof can come
  first); the barrel step expects the banked seconds next to the warning.
- Tools: human-hunt.mjs, human-tube.mjs (foam-ball playability), moments.mjs (take-off / turn frames), reef-end.mjs, setup-probe.mjs,
  underwater-ab.mjs (what is what under water). All in scripts/surf/, run browsers through browser-slot.py.

### Still weak / NOT tested (honest)
- **No real iPad, iPhone or gamepad**: everything ran in Playwright (Chromium, WebKit) with synthetic touches; real thumbs on glass, Safari
  on the school iPads (MDM, Jamf), audio and a physical pad were not tried. The gamepad fix is code review only.
- The human driver is a script: it follows the HUD faithfully. Real beginners may do things it never does (e.g. hold W while riding,
  play with the mouse only, rotate the iPad during the loading screen).
- The foam ball still takes about a quarter of the tubes of a rider who waits for the warning and stalls deep (it is meant to be a
  skill); whether that feels fair needs a real player.
- The paddling pose's feet look like long flat blocks behind the tail when the camera is low (stylised model, not changed).

## The top of the wave (22 Dec 2026): real surfing at the crest, and the bugs around it
What Ian saw: riders get on and off the top of the wave far too easily. Measured with a new headless probe
(`scripts/surf/crest-probe.mjs`, 60 rides per scripted rider, `--root <old pb/surf>` for another version, `--check` = regression test):

| rider | old (0ee9d5dc) | new |
|---|---|---|
| turner (turns at the top): time on top / got back in from the top per ride | 48 % / 3.7 | 0 % / 0 |
| cheater (over the back, steers back in): back in per ride | 1.4 | 0 |
| masher (random keys): longest stay on top | 3.7 s | 0.4 s |
| topper (rides along the crest): time at the edge | 85 % | 0 % (slides back down the face) |
| slow climber: over the top within 1.5 s | 56 of 60 | 1 of 60 |
| kicker (fast, straight up): over the back | 60 of 60 | 60 of 60 |

**The rule now** (`atTheTop` in surfer.js, constants in config.js SURF): climbing costs height energy, so without speed the board stalls and
slides back. At the edge of the face (`ocean.edgeIndex`): enough climb speed (`launchVy`, more when he already steers down: `launchTurn`)
= an air; steering back down = a re-entry (new event `reentry`: spray + sound); straight on = over the back, a kick-out, and the wave is
gone; where the lip pitches = over the falls. Nobody stands on the crest or comes back in from behind.

### Other bugs found by playing (cause -> fix)
1. **The physics depended on the frame rate**: the wave moved once per frame, the rider 120 times a second. At 20 fps there were 11 "airs"
   of 0.07 s in 20 rides. The ocean now steps with the rider (main.js): 0.
2. An ollie near the top landed behind the wave: he is thrown back onto the face.
3. Lying on the board facing the sea, a wave swept him 35 m to the beach and he could stand up: he rises over it now.
4. Bots jumped between lip and trough (up to 217 m/s) and floated over the swell: they follow the wall under the lip (`ocean.faceAt`),
   with speed caps; they also rode through the player: they pull back or kick out within 16 m of him.
5. The rider lay flat on the air when the face went vertical: the upper body stays over the feet; the board levels out in the air.
6. After the reef the ride went on for up to 17 s on a flat swell: it ends about 2 s after the wave backs off ("end").
7. A wipeout while lying down showed the last ride's lost chain again.
8. The camera could sit behind the lip for up to 0.5 s in turns: it swings and moves out faster.
9. Phone in landscape: the wipeout banner lay on the wave card, the last move's pop-up on the clock.

**Points**: the same simple scripted human scores more than before when he turns well (medium zigzag mean 8,300 -> 10,100, wide turns
12,100 -> 14,300, single best 15,100 -> 24,100 in 24 rides; a random masher is equal: 1,950 -> 1,930), because a turn at the top now is one clean
move and the ride goes on. With ollies in every turn the best is lower (33,800 -> 26,000). The scoring table and the server are untouched.

## The look (22 Dec 2026): water, light, surfer
Before / after pairs (same pose, old left, new right): `~/Library/Caches/surflook-work/after/`, one sheet `after/overview.jpg`. Style unchanged:
painted 3D, no photo textures, nothing new to download.

- **Whitewater** (`ocean.js` last KEYS, `water-view.js`): the broken wave was a long flat white ramp; it is a steep rolling front with lumps
  now (pushed out in the vertex shader by the noise atlas, moving along with the bore), foam with dark hollows, and old foam thins out into a
  net of white threads.
- **Water**: fine wind ripples near the camera; the sun's glitter gets softer and wider with distance; the thin lip and the upper face
  glow golden green against a low sun (`lowSun`); a dark patch and a broken white line where the board sits in the water (`setBoard`).
- **Light**: a warm band along the horizon at a low sun, a smaller sun disc (it was a white hole), under water it is brighter and bluer
  towards the surface (`waterHaze` in env.js), a little moonlight on the surfers.
- **Spray** (`effects.js`): droplets were all alike (tacks, "white brush strokes"): now mostly fine dust and a few big drops, drawn as thin
  streaks, out of drifting mist that goes along with the wave and is not cut off by the face behind it. The roof of the barrel is a
  curtain with thick and thin places. The wake tapers off at its ends.
- **Surfer** (`surfer-model.js`): lower stance on bent knees, sinks into turns, the shoulders open towards the nose and lead the turn,
  the head looks down the line; wet sheen (`wet()`), a teal yoke that reads from the chase camera, hair with locks, real feet.
- **Bugs found on the way**: dark or bright patches where the water grid folds over (the normal followed the triangle's side, not the
  camera's); a dashed dark line on the sea beside the wave; cracks in the hills; a wipeout stood in the air above the foam and the same
  wave rolled him twice; the other surfers paddled head first down a vertical wall; motion blur drew spray five times over (barcode);
  a gap between chest and arm in hard turns; the points pop-up covered the rider.
- **Later the same night**: before a late take-off the wave hid the rider (`takeoffcam`: 41 % of the last 1.5 s at 0.8 s late, now 0 %: the
  camera rises, `lift` in camera.js); jumping after the wave had faded gave a string of 0-point rides (306 of 326 rides in 20 tries, now 0;
  check at the end of `scripts/surf/reef-end.mjs`); one wave rolls a surfer once (`rolledBy`; before: 40 of 178 waves twice); nights were
  too dark to see the wave (moonlight up); fog now veils the whole sky, not only the horizon; the arrows of the touch steering pad were cut
  off by the screen's edge and sit in the pad now.
- **Seams and sky, found by an idle paddler**: the sea switched to "wave" in one step at a wave's outer rows (a straight dark line, foam cut off
  or wiped away along it): `waveK` fades it in, `laceAt` carries the old foam onto the next wave's front. Where two waves run close together the
  grid folds and its normals pointed down (a bright blue wedge): `isFlat` rows always face up, so the shader no longer flips normals. The
  foam lumps are calm right at the camera (they showed their triangles). The sun has a soft rim, does not shine through rain clouds, no
  rain under water, and the view changes to under water in the same frame as the camera (it was up to 0.1 s late).
- **Barrel camera**: a rider who just went straight drifted a little sideways, and the camera turned round in front of him (37 % of those
  frames, now 0; `lineSign` in camera.js).
- **Cost** (`__surf.bench`, iPad profile 1180x820 @2, best of 3-5 rounds, CPU water + spray + GPU, ms per frame, on the Mac Mini; the numbers
  move by 5 % between runs): low 3.83 -> 3.97 (+4 %), medium 6.62 -> 6.90 (+4 %, another run +9 %), high 11.54 -> 12.11 (+5 %).
  The live game held 60 fps on high on the Mini. Explicit texture gradients (`textureGrad`) are the expensive part of the foam: keep them few.
- **Points** (headless riders, before part 1 -> now): normal zigzag mean 8,300 -> 10,100, wide zigzag 12,100 -> 14,300 (best 15,100 ->
  24,100), button masher 1,950 -> 1,870, an ollie on every turn best 33,800 -> 29,600. Floors and board untouched.
- **Still weak**: mist puffs can read as soft balls close to the camera; the autopilot (test rider only) rides stiffly.
- **Not tested**: a real iPad or iPhone (only the profiles on the Mini, Chromium and WebKit), a real gamepad.

## Look round 2 (22 Dec 2026): one skin, a painted sky, an island
Before / after pairs (same pose, live build 917385d0 left, new right): `~/Library/Caches/surflook-work/after2/`, sheet `after2/overview.jpg`.
Still painted 3D: no photo textures, no data files, everything is built at load. Physics, scoring and floors untouched.

- **Surfer** (`body.js`, `head.js`, `surfer-paint.js`): one continuous body. A signed distance field (cones and ellipsoids blended smoothly) is
  turned into a mesh once at load and skinned to 20 bones; `pose(J, O)` in body.js gets the joints from `surfer-model.js` as before. Wetsuit yoke,
  seams, folds, cuffs, knee pads, face, hair strands and the board's artwork are painted in the fragment shader from the rest position, so they stay
  crisp at any mesh size. `coarse` (config.js) = mesh step: 1 for the player, 1.5 x that for the others.
- **Sky** (`clouds.js`, `env.js`): cumulus with flat bases (ray-marched, lit and shaded by the sun) and high streaks / ripples, painted into ONE round
  map of the whole sky (`uSkyMap`); the dome and the water's reflections read it with a single fetch. A few rows are repainted every frame
  (`skyStrips`), eight times as many while the light changes (T / G). The first picture is painted in 12 slices while loading. Each
  time of day has its own cloud mix (`TIMES.clouds`), a glow under the sun (`uGlow`) and a cool side opposite (`uAnti`). In the evening the sun
  stands ahead right of a rider who goes right.
- **Coast** (`coast.js`, replaces the hills in sky.js): one height function `landAt(x, z)` = beach, jungle hills, a headland with cliffs that runs
  into the sea ahead of the rider, mountains in the haze behind it; palms, shrubs and four huts (instanced).
- **Cost** of these three (iPad profile 1180x820 @2, measured under load so the GPU keeps its clock, CPU water + spray + GPU): low 2.77 -> 2.95 ms
  (+6 %), medium 6.31 -> 6.89 (+9 %), high 11.63 -> 13.28 (+14 %).
- **Water** (`water-view.js`): ripples, bands and foam are laid out by `w = (x, z + y)`, so they run from the sea onto the wave without a seam and are
  drawn up the face as the wave comes through (before: by the profile index, which gave the vertical comb left of the rider). `drawn` = how steep the
  face is: long bands (`bands` also decides how much light shines through), finer threads, fine chop with sun glints near the camera. The trough is
  darker, the lip whitens from its edge and its edge is torn in the vertex shader (noise read at a coarse mip: finer noise makes a zigzag along
  the grid columns). Inside the barrel: rings of water round the tube that screw towards the mouth, light from the mouth. Clouds throw shadows on
  the sea more than 50 m away (Mëttel, Héich).
- **Track and spray** (`wake.js`): the board's track (two foam lines, the cut of the fins) is painted from above into a small map (`uTrail`, `uTrailRect`)
  that the water shader reads; it lies still on the water, so it climbs the face behind him. The fan off the rail is a ribbon of slices on their own
  arcs (`fan.feed`), torn into threads by noise; round drops fly off it. `pose({ steer })` lays both for screenshots.
- **Whitewater and under water** (`water-view.js`, `env.js`): the broken wave's foam is laid out by z and y added (`boreUv`: both fall down its front, so it no
  longer hangs in curtain folds) with heads and shade; the seabed has reef patches, rippled sand and fine caustics, the surface overhead dances, `waterHaze` has sun rays.
- **Rider in the wave**: a steep face cut his legs off; board and feet are drawn 0.25 m nearer than they are, the rest of him 0.5 m (`surfer-paint.js`).
- **Lying down his left is -z** (`surfer-model.js`): it was +z, so the body lay on its back under a head that looked forward, legs twisted.
- **Mist** close to the camera fades by its size on screen (`PARTICLE_VS`): a puff wider than a third of the screen is only a pale ball.
- **Low sun**: behind a cloud it is one wide glow (`skyColor`); on a clear day no small clouds stand in front of it (`sunGap` in clouds.js).
- **The track's map is laid out by z + y** (`feedWater` in main.js, `w` in the water shader): by z alone one dot of the map covers the whole height of a steep face and the
  foam smears up it as a pale sheet. Its lines are never thinner than a dot of the map (`fwidth`), or they fall apart into crumbs.
- **Level knobs** (`config.js` QUALITY): skyMap, skySteps, skyStrips, coarse, plants, trackEvery, trackMap, fanN.
- **Cost against 917385d0, everything together** (as above): low 2.71 -> 2.92 ms (+8 %), medium 6.48 -> 7.35 (+13 %), high 11.68 -> 14.18 (+21 %). Paid for on low and medium
  with a few columns of the water mesh (91 -> 87, 141 -> 133).
  Loading on the Mini takes about 0.35 s (low), 0.45 s (medium), 0.7 s (high) longer: the body's mesh and the first sky.
  Measure under load (many frames, one readback at the end): with a readback per frame the GPU clocks down and cheap scenes look dear.
- **Not tested**: a real iPad or iPhone.

## How the riding feels (22 Dec 2026, evening)
Played as a person (keys, touch) situation by situation; every rule below has a check in `scripts/surf/crest-probe.mjs --check` or a flow.
Mean points of four probe riders against the build before (13f4565c): plain -0.5 %, mix +6.7 %, trick -1.6 %, tube +8.5 %. Keep it within 10 %.
- **Other surfers** jumped 4-27 m at the take-off, flickered, never fell, rode through a paddling player. Now real physics (above). A drop-in shows
  "Drop-in! Déi Well hat schonn een." and the other one leaves the wave.
- **Stalling**: crouching did nothing outside the barrel. `stallTrim` / `stallDrag` outside, `stallTube` / `stallDragTube` inside; the curl
  reaches him after ~4 s. `tubePerSec` 380 -> 335 pays for the tubes that are now easier to get.
- **Speed without cause**: on nearly flat water in front of the broken wave the current's direction came from a slope of ~0, so it pushed him
  about at up to 20 m/s per 0.5 s. It now runs straight out to sea there (`onFace` in stepRide); riding straight to the beach, the broken water
  catches him. `turnLoss` 0.11 -> 0.18: a hard turn at 11 m/s costs speed.
- **Falls** (`stepWipe`, `floatBoard`): the water rolls him, the board drags on its leash (2.1 m at most), he swims up and climbs back on. The wave
  card waits until he is up and never covers him; the fall message leaves when the card comes.
- **Duck dive** is safe only once he is under (`duckUnder`); at the last moment he gets rolled.
- **Waiting** he sits up on the board (`sitAfter`), pose only.
- **Camera** while paddling comes closer as it lifts over the wave; caught under the lip it looks down the tube at him.
- **Water**: two waves close together drew their flat outer rows over each other (up to 8 m); they now share that water half and half (`rowsEnd`).
  Under water the pale horizontal line is gone (haze on the coast).

### Not done / not checked
- Never played on a real iPad or iPhone, only touch emulation.
- Frame cost against 917385d0 (drawing, 23 Dec 2026, several runs of 3 to 8 rounds): Niddreg +6 to +13 % (0.3 ms), Mëttel +13 to +15 %, Héich +1 to +15 %, last +7 % (was +30 %): the blur of the distance takes 8 looks at
  the picture instead of 17 (`post.js`), Héich draws 1.85 dots per dot instead of 2. Side by side at full zoom there is no difference to see.
  The numbers swing by 1-2 ms between runs: compare variants inside one page when it is about less than that.
  The other surfers' physics: 0.02 ms a frame.
- **Automatic level**: a tablet that needs 33 ms for every picture from the first one on looked like a 30 fps display, so "Automatesch" never went
  down. `learnBeat` (main.js) now watches the empty frames of 0.4 s while the loading screen fades. A level the player picks himself is never changed.
- **Take-off camera** (`round` in camera.js): when the wave is about to come between the camera and him, it goes round to his side (0.8 s ahead,
  as fast as the wave gains on him); under the lip it moves into the tube at once. Hidden at most 0.07 s (before 1.1 s) over 18 kinds of
  take-off with 8 waves each; =surf-human looks 150 times.
- **Hard straight lines in the water** had two causes. (1) The guide called the next wave in so early that it ran into the one before it
  (`scheduleNext` now keeps them apart; `true` = even then, for tests); the physics also read the wrong wave there and he sank (`waveAt` takes
  the nearest). (2) Left of the peak the break is only a metre wide, so the old foam ended there as if cut: `softTab` in water-view.js.
- **Under the water / behind a wave**: a dive or a fall hid him up to 1.4 s. If he is under, so is the camera; the lens never stays within 16 cm of
  the surface (`SKIN`); when he comes up behind a wave the view cuts straight to the open side. =surf-human checks a dive.
  After a fall the camera leaves the water as soon as his head is out (`rise` > `RISEN`), unless a wave is just going over him.
  Under water it goes round him too when a wave's wall (with air behind it) stands between them (`DIVES`), and he is kept inside the picture like when he rides (an upright screen is narrow).
  "Is the camera under water?" is `ocean.inWater` (`sample` also takes a lip up to 0.7 m above it: the picture went green in the air).
  Into the tube and out of it the camera never glides through the lip: with water in between it cuts to the other side (`isSeen`).
  Thrown off inside the tube he is in the air first, so the camera is too (`isInAir`): it looked at him out of the wave's wall for up to 0.42 s, now 0.17 s.
  crest-probe checks it (`lostInFalls`).
- **Turning late for a wave** the camera went behind him straight through the wave (up to 0.85 s hidden). `find` in camera.js now takes the open
  side at once: this side, then the other; clear for the next 0.8 s, else clear now. 192 kinds of late turn: hidden 1.0 % -> 0.15 %.
- **A wave seen from under the water** was a black slab with splinters of blue sky (the refraction had the wrong sign). Now daylight comes through
  its wall (`uUnder` in water-view.js), and that costs less than before.
- **Upright screens**: lying down, nose and tail both stay in the picture (`EDGE_K`).
- **Guide card**: on a phone held sideways it stands on the left between the points and the pad; during a fall its place belongs to the message.
- **Pushed out by the water shader** (lumps of the whitewater, fingers of the lip) nothing goes below the still water (`WATER_VS`): from below it hung
  into the picture as splinters and wedges. Air bubbles are drawn only while the camera is under water.
- **The falling lip from close by** (`close` in water-view.js, 4 to 14 m) gets finer foam and less of the low sun's green; from further off nothing changed.
- **Diving when the wave has got him**: it no longer carries him down there (`stepDuck`), so it rolls over him in about 2 s; it took him along under it for up
  to 5 s, with "Opstoen!" on the screen. crest-probe checks it.
- **The sky while the weather changes** is painted into a second map and shown when it is complete (`spare` in clouds.js): strip by strip in the picture it
  had a hard edge between old and new weather.
- **Under water** the beach gets the blue haze too (it was a bright strip), and the blur of Héich is weak there (it made snowflakes of the bubbles).
- **Spray**: a puff of mist has a torn outline (round it was a ball of smoke), and the speed blur of Héich is at most 0.022 long: at 0.05 its five samples
  tore every drop into a hatched box. Play sessions with `human-hunt.mjs --q high` too: without `--q` it plays on Mëttel.
- **Cloud edges**: the sky dome reads the painted map smoothly (`SMOOTH_SKY`: four reads, no measurable cost) and the march takes even samples; plain reading and
  a random start per texel gave the clouds saw teeth. The water's reflections still read it plainly.
- **Camera at a fall and a duck dive**: a wave's wall between them = it cuts at once, in the air or in the water (at most 0.15 s hidden in 174 falls, `lostInFalls`), and at a
  duck dive it crosses the surface together with him.
- **Save**: goes out through the arcade's `window.__pbSaveNow` (also arrives while the page closes) and when the app is put away; flow `=saves-reload` (`SAVE_GAMES=surf`).

## The beginner (23 Dec 2026)
- **Measured with a clumsy newcomer** (`scripts/surf/newcomer.mjs`: empty save, reads only the screen, 0.6-1.5 s late, turns the wrong way
  first, taps instead of holding, hits wrong buttons, dreams; virtual clock without drawing, ~3 s per run; `--check` for a pass / fail,
  `--calm`, `--all`, `--never stand`, `--live <dir>` for real time with pictures). Before: 17 of 20 stood within two minutes (half after
  43-60 s) but only 6-7 of 20 rode for 4 s, and 22-23 % of the time two different instructions were on the screen. After: 20 of 20 on
  iPad, phone and desktop, half after 17-20 s, all ride for 4 s, never two instructions.
- **One instruction at a time**: while the guide runs its card is the only one. `updateHud` leaves the status line empty (only the time in
  the tube), the arrow points where the card says (`tutorial.nav`: peak / beach / along the wave), the wave card has no button.
- **The wave waits for him** (guide only): `ocean.holdBreak(z)` = an unbroken wave does not break while its crest is outside z, so
  nothing rolls over him and he can lie on it until he finds the button (9 s, then back to the peak); it breaks 5 s after he first
  stood up (1.5 s on later rides). The next wave is sent 6.5 s after he has turned to the beach, before that it stays far out.
- **Forgiving take-off** (`s.assist`): a stroke in the last 2.5 s is enough (`assistStroke`), "stand up" pressed up to 1.5 s early is
  remembered (`assistPop`), "duck" pressed on the wave does nothing. He starts 13 m from the peak instead of 22.
- **Every failure has one sentence** (`failText`, lb + en): fall reasons, the ways a ride ends, a missed wave (not turned / not paddled /
  not stood up), 3.6 s in the place of the card.
- Outside the guide nothing changed: 12 of 12 simulator runs (scripts/surf/sim.mjs with a seeded Math.random) are byte-identical to 5e00c77d.
- **Open** (paused 23 Dec 2026 at Ian's request, nothing half done): no real iPad / iPhone and no real beginner has tried the new guide;
  gamepad not tried; somebody who never turns to the beach only keeps seeing the same card (the wave waits, no extra help after a
  while); the long real-time bug hunt (`human-hunt.mjs`, scenarios first + clumsy) has not been repeated on this version.
