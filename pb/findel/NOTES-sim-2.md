# Findel sim — round 2 extensions (2026-12-25)

Test: `node pb/findel/harness-sim.mjs` (all green, ~55 s; `--long` for more seeds).
Sections: `geometry, safety, poor, determinism, cost, save, balance, modes, pacing, rhythm, runway, events, specials, goals`.

## Summary of changes

### 1. Quiet stretches (tiers 2–6 and days 1–3)
- **Before**: typical/longest pauses on tiers 2–6 were 55–79 s (tier 2: 79 s, tier 3: 75 s, tier 4: 66 s, tier 5: 55 s, tier 6: 70 s); days 2–3 had ~0.7% two-urgent-at-once overlap.
- **After**:
  - `sim/schedule.js`: interleaved morning `night` departures (`nightGap = 44`) with arrivals instead of blocking `t = 60..200`, flattened `WAVES`, switched slot search to bidirectional ±2 s steps so arrivals are not dropped, and spread days 2–3 evenly (`even: true, minGap: 44`, `patience * 1.35`).
  - `sim/events.js`: tracks time since the last new player action and offers a non-urgent optional event after a natural 24–30 s lull (never during an urgent landing, and guarded on days 2–3).
  - `sim/plane.js`: hides `want: "fix"` once an event is already in its `solving` phase.
  - **Measured**: tiers 2–6 longest typical pause **29–30 s** (worst 30–31 s), something new every ~10 s; **0.0%** two-urgent overlap on days 1, 2, and 3 (and 0.0% across tiers 1–6).

### 2. Go-arounds on tiers 5–6
- **Cause**: `night` departures formed a solid runway wall from `t = 60` to `200`, shoving arrivals into tight 24–28 s trains; `busySeconds` underestimated rollout clearing time (`Math.max(35, ...)` even on 18 m/s exits); `freeForLanding` rejected landings when the preceding plane had already turned off and was 0.2–1.5 s from `clearPose`; and premature rollout braking delayed exits.
- **Fix**: cleaner runway slot spacing (`MIN_GAP = 29`), `KEEP_GAP = 3900`, gentle approach speed adjustment down to `750 m`, realistic `busySeconds` (`Math.max(15, ...)`), and safe rollout-clearance prediction in `freeForLanding` when `!o.rolling && o.mover.res >= o.clearPose`.
- **Measured**: greedy go-arounds dropped from **2.3/day** on tiers 5 and 6 to **0.0/day** across all 6 tiers (and 0/80 days across both runways `24` and `06`).

### 3. Landing runway occupancy (target 18–22 s)
- **Cause**: `rollStep` applied taxi deceleration (`2.4 m/s²`) to the reservation distance `left` even while rolling on the runway, slamming brakes right after touchdown (`127 -> 93 m/s` in 3 s). Also `standOptions` could pick a stand on dir `06` (`G05`) that forced far exit `Cw_6` (29–34 s).
- **Fix**: `flight.js` `rollStep` uses runway deceleration (`7.5 m/s²`) up to `turnS` and gentle initial coasting (`-0.35 m/s²`) while guaranteeing safe stopping after `turnS` (`3.0 m/s²`); `plane.js` `commit` optimistically reserves up to `holdPose` and `wayLength` prefers earlier runway exits (`+i * 1500`).
- **Measured** (both runways `24` & `06`): `regio` 19.3 s, `narrowL` 19.3 s, `narrow` 19.4 s, `prop` 19.5 s, `freighter` 19.8 s, `wide` 19.8 s, `jumbo` 20.2 s (was 21–27 s, freighter/wide up to 33–35 s).

### 4. Data-driven events (`sim/events.js`)
- Exported `EVENTS` (10 definitions) and `EVENT_BY_ID` plus `resolveWeather(id, weather)`:
  `latePax`, `deice`, `bird`, `bagCart`, `vip`, `sportsTeam`, `medPriority`, `schoolTerrace`, `teddyBear`, `bagJam`.
- Each entry defines `id`, `place` (`plane | runway | terrace | terminal | apron`), `limit`, `work`, `optional`, `effect`, `choices`, and `reward` (`{ points, money, happy }`).
- One-tap (`{ type: "fix", event }` or `{ type: "want", plane }`) uses `choices[0]`; optional short choice via `{ type: "fix", event, choice }` (index or choice id).
- Weather selects variants (`latePax` <-> `deice` in `snow`; `schoolTerrace` in `sun/clouds` <-> `teddyBear` otherwise) with identical `limit`, `work`, `effect`, `reward`, and RNG draws — verified bit-for-bit identical points and money across `sun`, `snow`, and `rain`.
- Optional events never punish mood or chain if ignored; all events expire cleanly and never block a day. `report()` now also includes `eventsSolved`, `eventsMissed`, and `specials`.

### 5. Special visitors (`sim/types.js`, `sim/schedule.js`, `sim/index.js`)
- Added `heli`, `bizjet`, `oldie` (`size: "S"`, `special: true`) to `TYPES`, exported `SPECIAL_TYPES` and `isSpecial`, and added `FEE` entries in `sim/score.js`.
- Gated behind `createSim({ ..., specials: false })` (default `false`): when `false`, schedule, RNG, and state are unchanged. When `true` on tier 2+, rare arrivals (`LX 11..98`, `row.special = true`, `plane.special = true`) replace 1 (occasionally 2 at tier 4+) passenger arrival slots.

### 6. Goals (`sim/goals.js`)
- New pure module exporting `GOALS` (31 data-driven achievements), `GOAL_BY_ID`, `checkGoals(career, report, unlocked?)`, and `applyGoals(career, report)`.
- IDs only — no player-facing texts inside `sim/goals.js`. Full save with all 91 purchases + all 31 goals is 1718 bytes (well under 8 KB).

## Luxembourgish player texts added
- None in `sim/` (all new event kinds, choices, special visitor types, and goal IDs are pure IDs; UI/i18n owns display strings).

## Needs a look on screen
- Visual feel of the 19–20 s landing rollouts (braking cadence and high-speed exit onto D1/D2, especially `wide`, `freighter`, `jumbo`, and `heli`/`bizjet`/`oldie` once models are wired).
- Pin positions of standalone optional events (`schoolTerrace` at `(720, -565)`, `teddyBear` at `(745, -555)`, `bagJam` at `(640, -535)`) against Terminal A and the viewing terrace.
- UI wiring when the lead enables `specials: true`, multi-choice event popups, and `goals.js` reward/toast display.
