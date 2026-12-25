# Findel smooth2 — iPad performance, memory, state safety, ghost/seasonal math, camera

## What was done

1. **Adaptive iPad quality scaler (`render/scaler.js`, `render/stage.js`, `render/mirror.js`, `render/index.js`, `render/planes.js`, `render/vehicles.js`, `render/effects.js`, `render/shell-aux.js`, `fly/index.js`)**:
   - Pure decision module `render/scaler.js` (`createScaler`, `resolveProfile`, `STEPS`) with zero per-frame allocations and full node tests.
   - Measures real frame time only during active play (`mode === 'day'` unpaused or `fly.stage === 'fly'`); ignores the first 4.5 s warmup, hidden tabs, loading screen, fades, pauses, resume grace (1.5 s), and huge/invalid frame spikes (> 250 ms).
   - Steps down smoothly in 5 small increments (`0 -> 5`): shadow refresh rate (`1 -> 2 -> 3 -> off`), puddle reflection scale & refresh rate (`0.5 -> 0.35 -> 0.25 -> off`), pixel ratio (`1.0x -> 0.85x -> 0.75x -> 0.65x -> 0.55x`, floor `0.75`), shadow map size (full -> half -> off), world tree shadows (`worldQuality: 'low'`), crowd cap & draw distance (`100% -> 0%`), and particle/contrail effects.
   - Recovers at most **once** after 14 s of consistently fast frames (< 22 ms vs 38 ms step-down threshold, 16 ms hysteresis deadband), so it never flickers between levels.
   - The player's explicit quality choice in Settings (`low` / `medium` / `high`) always wins: locks the scaler at step 0 of that level and ignores `ArcadeGfx` auto overrides.

2. **Memory leaks, disposal & hot-loop allocations (`render/*.js`, `fly/index.js`, `fly/hud.js`, `save.js`, `render/shell-aux.js`)**:
   - Bounded LRU spare pools in `render/planes.js` (cap 2/key, 12 total) and `render/vehicles.js` (cap 4/kind, 20 total) with full `dispose()`.
   - Lazy allocation & immediate disposal of the puddle `WebGLRenderTarget` in `render/mirror.js` whenever puddles are off.
   - Added `dispose()` to `render/stage.js` (RAF, `visibilitychange`, WebGL context listeners, `ArcadeGfx` unsubscribe, renderer), `render/index.js`, `render/effects.js` (`blobs`, `glows`, `puffs`, `trails`), `render/planes.js`, `render/vehicles.js`, `render/ghost.js` (also frees mesh when disabled), `fly/hud.js` (removes DOM listeners), and `save.js` `createStore` (removes `message` listener).
   - Eliminated per-frame allocations in `render/effects.js` (`createPuffs.emit`), `render/planes.js` (`SIDES`, `hasService`), `render/vehicles.js` (`SIDES`), `fly/index.js` (`SIDES`, reused `lampState`/`engState`/`ambState`), and `render/shell-aux.js` (`createEngineAudio` reused `msg`, releases stale plane audio voices immediately on scene changes).
   - Proved with a counting THREE + DOM + audio mock (`fly/mock-three.mjs`, `fly/test-smooth2.mjs`) over **30 simulated days** and **30 landings/challenges**: live counts stay strictly bounded and return to **0** after `dispose()`.

3. **Strict `main.js` state audit & modular split (`main.js`, `fly/flow.js`, `render/shell-aux.js`, `save.js`)**:
   - Split `main.js` by topic into `main.js` (309 lines), `fly/flow.js` (182 lines), and `render/shell-aux.js` (142 lines), keeping `window.__findel` 100% unchanged.
   - Fixed state bugs:
     - **Pause during landing**: `act('pause')` ignored while `flyFlow.flying` is active; `tapWant`, `eventChoice`, `camera` also guarded while flying.
     - **Double taps**: guarded `tapFly`, `practice`, `challenge`, `play: new`, `play: day`, `startFly`, `startChallenge` against rapid double-taps; `fade()` supports `supersede: true` for system/back transitions so `fly.onDone` / `title` / `onRestart` are never silently dropped, while cancellation tokens prevent stale `startFly` fades from resurrecting after Back.
     - **Back in middle of ghost or challenge**: `flyFlow.endFly()` increments token, hides ghost, aborts `fly`, resets `challengeRun = null` and `frozen = false`, and clears cached sky key; retrying and failing an already-completed challenge preserves unlocked `nextChallenge`; `fly/controls.js` forwards `Escape`/`Enter` to `fly` during replay/card even after flight controls stop.
     - **Week mode after a challenge**: `prepare()` always runs `resetScene` (`endFly`, `clearTimers`, unfreeze sky); HUD receives `activeCareer()` (the week career during week mode, never `null`).
     - **Day end while returning from hand landing**: `onDayFlyDone` guards `!sim || mode !== 'day'` and checks `mode === 'day'` AFTER `heard(sim.events())` so the report camera is never hijacked.
     - **Save during landing**: landing progress & goals save immediately and once, while goal unlock toasts queue quietly until after `fly.hud` closes; `onCloud` never mutates `career` during a landing; `save.js` guards null `storage` and `win?.__pbTestMode`.
     - **Quality & language changed mid-day**: `stage.setQualityChoice` updates `env`, `world`, `actors`, `fly`, and active profile cleanly; `lang.onChange` updates WebGL lost text if shown; `fly` reads live language.
     - **Very long frames & hidden pages**: clamped `dt`/`real` across `stage`, `main`, `camera`, `planes`, `vehicles`, `effects`, `fly/index`, `fly/view`; tracked and cleared `tutTimer` + `goalTimers` on scene transitions.

4. **Ghost plane & seasonal paint verification (`render/ghost.js`, `fly/test-smooth2.mjs`)**:
   - Fixed `render/ghost.js`: added `ATM_ACTOR: 1` define (prevents wet/snow shader corruption), clamped `y >= groundY(x, z)`, and added gentle near-camera fade (8..22 m) so the ghost never blocks the cockpit windscreen when overlapping at `t = 0` while remaining fully visible in chase view and ahead on glideslope.
   - Verified with exact 3D `YZX` rotation math across runways `24` and `06` (`prop`, `narrow`, `jumbo`) and verified all 7 normal aircraft types × 3 seasonal paints (`special-1..3`: `FUSSBALL`, `CHRËSCHTDAG`, `WELTRAUM`) in `paintLivery` and across 30 simulated days in `createPlanes`.

5. **Camera improvements (`render/buildings.js`, `render/camera.js`, `render/shots.js`, `fly/view.js`)**:
   - **Gentler automatic follow**: removed rigid `k = 1` hard-lock; uses smooth bounded exponential easing on x/z/y/dist.
   - **Never through ground or buildings**: new `render/buildings.js` builds a flat `Float32Array` AABB clearance map from `HERO_BOXES` (Terminal A, Skypark, Pier B, walkway, towers, hangars, radar, L-shaped Cargo Center halls split cleanly to keep Z1–Z4 stands clear, tram stop) + reachable `site.json` buildings, clamping camera eye and forward near-plane probes above terrain and roofs (verified zero overlap with all 38 stands and the runway).
   - **Reduced motion (`prefers-reduced-motion: reduce`)**: disables title/practice turntable orbit, makes `flyTo` / `shots.go` / `shots.opening` jump cleanly without swoops, disables pan inertia glide, frames followed planes once without chasing, and sets `fly/view.js` shake/jolt/nod/FOV-zoom to `0`.
   - **Immediate touch priority**: `pointerdown` cancels `flight`, `speed`, and `shots` timers at once, pauses `follow` while a finger rests on screen, and any drag / two-finger touch / wheel / key cancels `follow` immediately; `visibilitychange` clears stuck pointers/keys on iPad app switch.

## New files (for `scripts/game_importmap.py`)
- `pb/findel/render/scaler.js`
- `pb/findel/render/buildings.js`
- `pb/findel/render/shell-aux.js`
- `pb/findel/fly/flow.js`
- `pb/findel/fly/mock-three.mjs` (test helper only)
- `pb/findel/fly/test-smooth2.mjs` (node test suite only)

## New Luxembourgish player texts
None (no new player-facing strings were added).

## Tests run
- `node pb/findel/fly/test-smooth2.mjs`: **smooth2 tests OK** (scaler, 30-day & 30-landing counting THREE disposal proof, state/flow edge cases, ghost & seasonal paint 3D math, camera clearance/follow/reduced-motion/touch priority)
- `node pb/findel/fly/harness-fly.mjs`: **fly harness OK**
- `node pb/findel/ui/harness-ui.mjs`: **ui harness ok**
- `node pb/findel/harness-sim.mjs`: **ALL OK**
- `node pb/findel/models/check.mjs`: **models ok**
- `node --check` on every modified and created `.js` / `.mjs` file: **all syntax OK**

## Needs a look on screen (no browser or real iPad was run here)
1. **Real iPad test (iPad 9 / Safari)**: verify smooth frame pacing in `auto` quality during a busy tier 4–6 wet/night day, confirm automatic stepping down feels invisible (no visible shadow flicker or puddle pop) and switching Settings -> Quality manually immediately takes effect and stays locked.
2. **Ghost plane on screen**: enable Ghost in Practice, fly a landing twice in both cockpit and chase views on runways `24` and `06`, check readability of the cyan translucent hull and confirm the 8..22 m close-range cockpit fade feels natural.
3. **Seasonal paints on screen**: spot `special-1`, `special-2`, `special-3` on a normal day (or via a quick `?test=1` inspection) to verify liveries look crisp on the apron.
4. **Camera on iPad**: test low orbit/zoom around Terminal A, Skypark, Control Tower, Pier B, and Jumbo Hall to confirm smooth roof lift-over with no clipping, gentle plane follow, immediate touch takeover, and `prefers-reduced-motion: reduce` stillness.
5. Run `python3 scripts/game_importmap.py` after merging so `pb/findel.html` includes the 4 new runtime modules (`render/scaler.js`, `render/buildings.js`, `render/shell-aux.js`, `fly/flow.js`), then run `scripts/flows/findel_day.mjs`, `findel_extras.mjs`, and `findel_later.mjs` in Chromium + WebKit.
