# Findel: state and next round (lead's list, 25 Dec 2026, 12:20)
Round 1 ended at 96 % of the weekly limit. All six parts are committed on branch `findel`; nothing pushed. Details per part: `NOTES-*.md`.
Ian, 25 Dec 12:2x: "continue until 100%" (this week's limit). Round 2 runs: sim, world, models, shell. Later the same day: "just continue after the reset" = go on with the new week too.

**Ian, 25 Dec 2026: "dont put it in the arcade until i say so". No arcade tile, no public link, no leaderboard before his yes.** Later: "yes you can put it on ianlu but only for me to test" = live since 25 Dec 12:52 behind `/findel-test.html` (his account only; `lock.js` in every page, remove both at the launch). Updates of the test version may go to main when the tests pass.

Round 2, in this order:
1. sim: turnarounds that never finish (tier 1, clumsy bot, days hang); busier day 1; shorter first taxi (~70 s) and day end (~40 s); cheaper from tier 3; harness under 1 min.
2. world: standMarks, jet bridges, lights and night glow (runway, apron, windows; no own PAPI, fly draws it), hero buildings against photos, trees, cars, windsocks, signs; asphalt less blue; LUXEMBOURG sign letters.
3. models: jumbo span 66.4 -> 68 m, then `check.mjs` through to the end (vehicles, docking); trim jumbo triangles.
4. shell: `endFly()` calls `fly.abort()`; `week: true` for daystart; wait for `world.ready`; finish `findel_day` (buy, day 2); WebKit, phone, arcade frame, low/high; toasts must not cover the tutorial box; import map problems (`fly/perf.mjs`, `fly/touchtest.mjs`, `world/data.js` importing pb/fouer).
5. ui/audio: six missing sounds (gear, flaps, gate, flare, spoilers, callout); listen to the audio; empty lower half of the shop on iPad.
6. fly: freighter and jumbo softer in Real; night landings once the runway lights exist.
7. lead: play it myself, pictures to Ian, Ian reads the ten uncertain Luxembourgish texts (NOTES-ui.md). Arcade tile + leaderboards only after his yes.

## After round 2 (25 Dec, 12:32)
Done: sim (hang fixed, pacing near target, harness green), models (check.mjs green), world (marks, lights, bridges, hero buildings, trees, cars). Shell still running.
Lead's look at the pictures: very bright white-blue lamp reflection on the wet apron at night; clouds look like blurred blocks close up; roof letters LUXEMBOURG hard to read; small buildings by the red hall are bare boxes.
Still open: 50-80 s quiet stretches in tiers 2-6, full picture often above 260k triangles (shadow pass), six missing sounds, real iPad.

## agy (Gemini) builders, from 25 Dec 12:36, until their lists are finished (run.py, then run2.py)
Four full copies in `~/Library/Caches/findel-agy/{sim,ui,models,fly}`, branches `findel-agy-*`, briefs in `briefs/`, logs `<part>-N.log`. Everything lands there as "not reviewed" commits.
Lead: review each diff against `findel`, run the harnesses, then merge one by one (sim, models, fly, ui), connect in main.js as their `NOTES-*-2.md` say, look at it on screen.

### 25 Dec 13:02
All four agy lists finished after about 20 min (harnesses green) and merged into `findel` (a4b127ac + heart instead of the red cross on the helicopter). Models looked at on screen: very good. NOT yet online: the test version is still 461562ad.
Running: agy builder `wire` (`~/Library/Caches/findel-agy/wire`, brief `briefs/wire.md`): connects logbook, goals, challenges, ghost, events, special visitors. Then lead: merge, import map + data manifest, findel_day in Chromium and WebKit, look at every new screen, spell-check the new Luxembourgish texts (lod.lu), push findel to main (test version only).

### 25 Dec, test version 2
Online behind the lock: logbook, 31 goals, 12 challenges, ghost, 10 events with choices, heli/bizjet/oldie, special paints. Tests: `findel_day`, `findel_extras`, `findel_later` (Chromium + WebKit).
Open: Ian's own test (real iPad, sound, fun), clouds look blocky, Luxembourgish texts by a human, ghost plane and seasonal paint never seen on screen in the game.
