# Findel, fly part: round 2 notes

## 1. Heavy aircraft tuning in Real mode
Files: `fly/config.js`, `fly/flight.js`, `fly/helper.js`.

What changed:
- **Pitch response & flare height (`config.js`)**: slightly crisper pitch response on heavy types (`freighter` `pitchW` 1.85 -> 1.92, `jumbo` `pitchW` 1.75 -> 1.88, `jumbo` `flareH` 16 -> 15.5) while keeping `rollW`, `rollMax`, `spool`, `drag`, `vref`, and `gust` heavy so they still feel weighty in roll and throttle.
- **Ground effect (`flight.js`)**: heavy wings (`span > 36 m`) get slightly less high-altitude ballooning (`0.13` down to `0.11` at 68 m span) so they settle cleanly instead of floating and triggering pilot-induced oscillations.
- **Flare help (`helper.js`, `helpReal` only)**: below `1.25 * flareH`, heavy types (`span > 36 m`) add gentle vertical-speed damping toward `-1.4 m/s` (capped at `±2.8°`) and raise the nose-down floor from `-10°` to `-1.5°` near the asphalt. Smaller planes (`prop`..`narrowL`) are untouched; Easy mode is untouched.

Before vs after (`learnerBot` 48 runs/type across 4 winds; `perfectBot` 24 runs/type across 4 winds, Real mode):

| type | learner >=1* (before -> after) | learner 3* (before -> after) | learner avg vs (before -> after) | perfect 3* (before -> after) |
|---|---|---|---|---|
| `prop` | 100% -> 100% | 69% -> 69% | 1.60 -> 1.60 m/s | 100% -> 100% |
| `regio` | 100% -> 100% | 79% -> 79% | 1.48 -> 1.48 m/s | 100% -> 100% |
| `narrow` | 100% -> 100% | 58% -> 58% | 1.81 -> 1.81 m/s | 96% -> 96% |
| `narrowL` | 98% -> 98% | 50% -> 50% | 1.90 -> 1.90 m/s | 92% -> 92% |
| `wide` | 90% -> 96% | 23% -> 19% | 2.47 -> 2.58 m/s | 100% -> 100% |
| `freighter` | 77% -> 98% | 17% -> 13% | 2.63 -> 2.62 m/s | 100% -> 100% |
| `jumbo` | 54% -> 88% | 8% -> 10% | 3.14 -> 2.34 m/s | 100% -> 100% |

Overall Real mode: `perfectBot` 3* = 98% (100% on `freighter` and `jumbo`), `learnerBot` >=1* = 97% (98% `freighter`, 88% `jumbo`), while heavy types still get far fewer 3* landings for the learner (10–19% vs 50–79% on smaller types) and `clumsy kid` in Easy stays at 97.7% >=1*.

## 2. Landing challenges (`fly/challenges.js`)
Pure, data-driven module exporting:
- `CHALLENGES` (frozen array of 12 challenges in rising difficulty & unlock order), `CHALLENGE_BY_ID`
- `challengeStart(idOrCh, runIndex = 0)` -> fresh options object for `createFly().start()` (varies `seed` deterministically for multi-run challenges)
- `isUnlocked(idOrCh, medalsById)` / `unlockedChallenges(medalsById)`
- `evaluateChallenge(idOrCh, result)` -> `{ id, passed, medals }` (`0..3`)
- `bestMedals(prev, id, medals)` -> pure immutable map `{ [id]: 1..3 }`

Optional backwards-compatible options added to `createSession()` / `createFly().start()` for challenges:
- `frames: boolean` (locks guiding frames off for `noGates` without overwriting `localStorage`)
- `idle: boolean` (keeps throttle at 0 during approach/rollout, starts clean at `+145 m`, hides throttle lever; go-around still has full thrust)
- `zone: [a, b]` (custom touchdown zone in metres; updates scoring, 3D runway yellow zone, and card SVG map)
- `offset: { c, y }` (initial approach offset)

All 12 challenges (bot-verified in `harness-fly.mjs` via `tests-fly.mjs`: `perfectBot` earns 3 medals on every challenge, `sleepyBot` earns 0 on every challenge across 3 seeds, mid bots earn a realistic spread):

| # | id | diff | plane | dir | env | special | perf | mid (4 seeds) | sleepy |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `calm` | easy | `prop` | 24 | sun, 10:00 | calm 3 kt | 3M | 2,2,2,2 | 0M |
| 2 | `otherEnd` | easy | `regio` | 06 | clouds, 15:00 | runway 06 | 3M | 2,2,2,2 | 0M |
| 3 | `crosswind` | easy | `narrow` | 24 | clouds, 14:00 | 14 kt crosswind | 3M | 2,2,2,1 | 0M |
| 4 | `night` | easy | `narrow` | 24 | clouds, 22:00 | night | 3M | 2,2,0,2 | 0M |
| 5 | `fog` | easy | `narrowL` | 24 | fog, 07:30 | fog | 3M | 2,2,2,2 | 0M |
| 6 | `noGates` | easy | `narrow` | 24 | sun, 17:30 | `frames: false` | 3M | 0,1,1,0 | 0M |
| 7 | `shortZone` | real | `narrow` | 24 | sun, 11:00 | `zone: [250, 460]` | 3M | 1,3,3,3 | 0M |
| 8 | `precision` | real | `narrow` | 24 | clouds, 16:00 | centre line <= 0.8 m gold | 3M | 3,3,0,3 | 0M |
| 9 | `jumbo` | real | `jumbo` | 24 | clouds, 13:00 | heavy jumbo | 3M | 1,2,1,1 | 0M |
| 10 | `idle` | real | `narrow` | 24 | sun, 09:30 | `idle: true`, glide | 3M | 3,3,2,2 | 0M |
| 11 | `storm` | real | `wide` | 24 | storm, 18:30 | 22 kt gusts 1.0 | 3M | 0,0,1,1 | 0M |
| 12 | `streak` | real | `freighter` | 24 | clouds, 19:00 | `runs: 3` in a row | 3M | 2,2,2,0 | 0M |

### New i18n texts for UI builder (please review Luxembourgish with a human / LOD)
All challenge texts are referenced only by key (`challenge.<id>.title` / `challenge.<id>.text`). Note: sandbox has no network, so LOD spellcheck was not run on these strings.

| key | lb (needs human check) | en |
|---|---|---|
| `challenge.calm.title` | Éischt Landung | First landing |
| `challenge.calm.text` | Rouege Wand a Sonn. Land de Propeller mëll op der Pist. | Calm wind and sun. Land the propeller plane softly on the runway. |
| `challenge.otherEnd.title` | Vun där anerer Säit | From the other end |
| `challenge.otherEnd.text` | Dës Kéier flitts du op d'Pist 06. Hal d'Mëtt. | This time you approach runway 06. Stay on the centre line. |
| `challenge.crosswind.title` | Säitewand | Crosswind |
| `challenge.crosswind.text` | De Wand dréckt vun der Säit. Hal de Fliger iwwer der Linn. | The wind pushes from the side. Keep the plane over the line. |
| `challenge.night.title` | An der Nuecht | At night |
| `challenge.night.text` | Et ass däischter. Folleg de Luuchten op d'Pist. | It is dark. Follow the lights down to the runway. |
| `challenge.fog.title` | Am Niwwel | In the fog |
| `challenge.fog.text` | Décken Niwwel um Findel. Bleif roueg op der Linn. | Thick fog at Findel. Stay calm and hold the line. |
| `challenge.noGates.title` | Ouni Rummen | No frames |
| `challenge.noGates.text` | Keng giel Rummen am Himmel. Kuck op d'Pist an d'Luuchten. | No yellow frames in the sky. Watch the runway and the lights. |
| `challenge.shortZone.title` | Kuerz Zon | Short zone |
| `challenge.shortZone.text` | Déi giel Zon ass nëmmen hallef sou laang. Setz fréi a mëll op. | The yellow zone is half as long. Touch down early and softly. |
| `challenge.precision.title` | Op der Linn | On the line |
| `challenge.precision.text` | Setz sou no wéi méiglech op der wäisser Mëttellinn op. | Touch down as close to the white centre line as you can. |
| `challenge.jumbo.title` | Grousse Jumbo | Heavy jumbo |
| `challenge.jumbo.text` | De schwéiere Jumbo reagéiert lues. Zéi fréi genuch erop. | The heavy jumbo turns slowly. Start your flare early enough. |
| `challenge.idle.title` | Ouni Gas | Engine at idle |
| `challenge.idle.text` | De Motor gëtt kee Gas. Segel roueg bis op d'Pist. | The engine is at idle. Glide smoothly all the way to the runway. |
| `challenge.storm.title` | Am Stuerm | In the storm |
| `challenge.storm.text` | Staarke Wand a Wandstéiss. Hal de grousse Jet roueg bis um Buedem. | Strong wind and gusts. Keep the big jet steady to the ground. |
| `challenge.streak.title` | Dräi Mol hannerteneen | Three in a row |
| `challenge.streak.text` | Land dräi Flich hannerteneen sécher mam Cargo-Jet. | Land three flights in a row safely in the cargo jet. |

## 3. Best-landing ghost recorder (`fly/ghost.js`)
Pure module exporting `GHOST_VERSION`, `GHOST_MAX_BYTES` (3072), `createGhostRecorder`, `loadGhost`, `isBetterGhost`.
- Delta-encodes `(t, s, y, c)` and quantized `(psi, theta, phi)` into an 11-byte binary stride + Base64 inside a small JSON envelope.
- Typical 73 s jumbo landing packs to ~2.7 KB (178 keyframes); longer flights auto-decimate (weighting low-altitude flare higher) so serialized UTF-8 size never exceeds 3072 bytes.
- `loadGhost(raw)` strictly checks byte size, JSON, version, known aircraft type, runway dir (`24`/`06`), finite bounds, base64 syntax/padding, payload byte length, and decoded coordinate bounds; returns `null` on any malformed input.
- `track.sample(t, out)` uses cached forward index + binary search, shortest-angle interpolation for `psi`, clamps cleanly before `t0` / after `tEnd`, and writes into caller's `out` object (zero per-frame allocations).

## 4. Edge-case bugs found and fixed
Tested in `fly/tests-fly.mjs` (run by `harness-fly.mjs`):
1. **Abort in replay / card (`fly/index.js`, `fly/view.js`)**: `abort()` previously left `.ff-bars`, `.ff-skip`, open score card DOM, pending star-sound `setTimeout`s, and `smoking`/`replayT` state behind. Fixed: `abort()` clears timers, calls `hud.movie(false)` & `hud.closeCard()`, resets `ss`, `result`, `smoking`, `replayT`; `view.replay()` guards null `plane`; `sample()` handles `recN < 2`.
2. **Start twice (`fly/index.js`, `fly/controls.js`)**: calling `start()` while already flying, replaying, or on the score card now cancels pending `leaving`/star timers, closes movie/card UI, resets smoke/wisp/spray/replay counters, and resets throttle `lever` pointer state.
3. **Hidden page & long/invalid `dt` (`fly/session.js`, `fly/index.js`, `fly/controls.js`)**:
   - `session.step(dt)` previously added unclamped `dt` to `ss.time` even though physics clamped to `0.1 s`, and ran negative/zero/NaN `dt` into `inner()`. Fixed: guards `!Number.isFinite(dt) || dt <= 0` and advances `ss.time` and `afterStep` by clamped `stepDt = Math.min(0.1, dt)`.
   - `fly.update(dt)` pauses when `document.hidden === true` and ignores non-positive/NaN `dt`.
   - `controls.js` releases stick, brake, throttle, and keys on both `window blur` and `document visibilitychange` (`document.hidden`).
4. **Touch lost (`fly/controls.js`)**: added `lostpointercapture` on throttle, tracked `brakeFinger` / `lever` pointer IDs, checked `active` on brake/throttle `pointerdown`, wrapped `setPointerCapture` in `try/catch`, and guarded zero-height throttle rect (`r.height > 44`) against `NaN`.
5. **Zero / null / NaN wind (`fly/frame.js`, `fly/flight.js`, `fly/session.js`, `fly/index.js`)**: guarded `wind: null` and non-finite inputs, eliminated `-0`, and defaulted `gust` to `0` when `wind.kt === 0` and `wind.gust` is omitted.
6. **Both runway ends (`24` and `06`)**: verified coordinates, headings, wind sign flips, PAPI/zone placement, and normalized `dials.heading` modulo `[0, 360)`.

## 5. How the lead connects challenges and ghost

### Connecting challenges (`main.js` + `ui/` + `i18n/` + `save.js`)
1. **i18n**: copy the 24 `challenge.<id>.title` / `.text` entries above into `pb/findel/i18n/lb.js` and `pb/findel/i18n/en.js`.
2. **Saved progress**: store challenge medals as a small map `challenges: { [id]: 1|2|3 }` (12 entries = ~180 bytes JSON, fits easily in `career` or in a separate `localStorage` key `findel_challenges_v1`). Use `bestMedals(saved, ch.id, medals)` from `./fly/challenges.js`.
3. **Practice menu (`ui/`)**: import `CHALLENGES, isUnlocked` from `../fly/challenges.js`. Render each challenge in `order`, locked if `!isUnlocked(ch, medals)`, showing `t(ch.titleKey)`, `t(ch.textKey)`, and `0..3` earned medals. Emit action `{ type: 'challenge', id: ch.id }` (or extend `practice` action with `challengeId`).
4. **Starting a challenge (`main.js`)**:
   ```js
   import { CHALLENGE_BY_ID, challengeStart, evaluateChallenge, bestMedals } from './fly/challenges.js';
   // when starting challenge `id`:
   const ch = CHALLENGE_BY_ID[id];
   challengeRun = { ch, leg: 0, results: [] };
   frozen = true; // pause day sky override during the challenge
   env.set({ ...ch.env, instant: true });
   startFly(challengeStart(ch, 0), null);
   ```
5. **Finishing a challenge (`main.js`, inside `fly.onDone`)**:
   ```js
   if (challengeRun) {
     const { ch, results } = challengeRun;
     results.push(result);
     // for multi-run challenges (`streak`, ch.runs === 3): continue to next leg if this leg landed with >= 1 star
     if (result.landed && result.stars >= 1 && results.length < ch.runs) {
       challengeRun.leg++;
       fly.start(challengeStart(ch, challengeRun.leg));
       return;
     }
     const ev = evaluateChallenge(ch, ch.runs > 1 ? results : result);
     if (ev.passed) medals = bestMedals(medals, ch.id, ev.medals);
     challengeRun = null; frozen = false;
     // save medals, return to practice/challenge menu showing ev.medals
   }
   ```
   Remember: weather/time in `ch.env` are purely for the landing challenge and must never alter career money or day score.

### Connecting the ghost plane (`main.js` + `fly/ghost.js`)
Important storage rule: do **not** put the 3 KB ghost string inside `findel_save_v1` (cloud career save is capped at 5500 chars in `save.js`). Store ghosts in their own `localStorage` key, e.g. `findel_ghost_v1:<key>` (where `<key>` is challenge id or `free:<type>:<dir>`).

1. **Recording during a flight (`main.js`)**:
   Track `lastFlySession` and `ghostSaved` so clicking **"Try again"** on the practice card saves the finished landing immediately and starts recording fresh (with the newly saved best ghost loaded on the next try!):
   ```js
   import { createGhostRecorder, loadGhost, isBetterGhost } from './fly/ghost.js';
   import { createFrame } from './fly/frame.js';
   // on startFly(options):
   const ghostKey = `findel_ghost_v1:${challengeRun ? challengeRun.ch.id : `${options.type}:${options.dir}`}`;
   ghostRec = createGhostRecorder({ type: options.type, dir: options.dir, challenge: challengeRun?.ch.id || null });
   ghostFrame = createFrame(options.dir);
   lastFlySession = null; ghostSaved = false;
   // in stage.onFrame while flying && fly.session:
   if (fly.session !== lastFlySession) {
     lastFlySession = fly.session; ghostSaved = false;
     ghostRec.reset({ type: options.type, dir: options.dir, challenge: challengeRun?.ch.id || null });
     ghostTrack = loadGhost(localStorage.getItem(ghostKey));
   }
   if (fly.stage === 'fly') {
     ghostRec.push(fly.session.time, fly.session.body);
   } else if (!ghostSaved && fly.session.phase === 'stopped') {
     ghostSaved = true;
     const res = fly.session.result();
     ghostRec.push(fly.session.time, fly.session.body, true);
     const prev = loadGhost(localStorage.getItem(ghostKey));
     if (isBetterGhost(res, prev)) {
       const track = ghostRec.finish(res);
       if (track) try { localStorage.setItem(ghostKey, track.serialize()); } catch {}
     }
   }
   ```
2. **Showing the ghost plane (`main.js`)**:
   - On `startFly`, load `ghostTrack = loadGhost(localStorage.getItem(ghostKey))`.
   - If `ghostTrack && ghostTrack.dir === options.dir`, build a translucent ghost mesh once:
     ```js
     ghostMesh = models.createPlane(THREE, { type: ghostTrack.type, airline: options.airline, quality: 'low' });
     ghostMesh.rotation.order = 'YZX';
     ghostMesh.traverse((o) => {
       if (!o.material) return;
       o.castShadow = o.receiveShadow = false;
       const mats = Array.isArray(o.material) ? o.material : [o.material];
       o.material = Array.isArray(o.material) ? mats.map(cloneGhostMat) : cloneGhostMat(mats[0]);
     });
     stage.scene.add(ghostMesh);
     ```
     (`cloneGhostMat` clones the material so live fleet materials are never mutated, setting `transparent: true, opacity: 0.32, depthWrite: false`.)
   - Reuse one `const ghostPose = {};` object (zero per-frame allocations). Each frame while `flying && fly.stage === 'fly'`:
     ```js
     ghostTrack.sample(fly.session.time, ghostPose);
     ghostMesh.visible = !ghostPose.done;
     ghostMesh.position.set(ghostFrame.x(ghostPose.s), ghostPose.y, ghostFrame.z(ghostPose.c));
     ghostMesh.rotation.set(ghostPose.phi, -ghostFrame.h(ghostPose.psi), ghostPose.theta);
     ```
   - Hide `ghostMesh` during `fly.stage === 'replay'` / `'card'`, and remove + dispose cloned materials + `ghostMesh.userData.anim?.dispose?.()` inside `endFly()`.

## 6. What needs a look on screen
No browser or server was started in this round. Please check visually on desktop + iPad:
1. `freighter` and `jumbo` in Real mode by hand: confirm heavy roll/spool feel is intact and the flare feels natural without ballooning.
2. `shortZone` (`zone: [250, 460]`): verify the scaled yellow runway rectangle, chevrons, and score-card SVG map line up with the markings.
3. `noGates` (`frames: false`) and `idle` (`idle: true`, hidden throttle lever): check HUD layout in portrait phone and iPad landscape.
4. `night`, `fog`, and `storm` challenges together with the new runway lights from `world`.
5. Ghost plane opacity/readability once wired in `main.js`.
6. Human review of the 24 Luxembourgish challenge strings above.
