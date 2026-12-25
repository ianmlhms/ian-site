# Findel sim (state 2026-12-25, round 2)
Test: `node pb/findel/harness-sim.mjs [--long] [--only=geometry,safety,poor,determinism,cost,save,balance,modes,pacing,rhythm]`, about 53 s, all green. `--long`: more seeds, and pacing for both bots.

## Numbers
- 132 watched days, 1654 planes: no overlap, never two planes on the runway, every day ends. 0.007 ms per step. Save with everything bought: 1360 bytes.
- Greedy bot (taps after 0.6 s): 2.3 to 3.0 stars, 68 to 94 % on time, day ends after 590 to 698 s. Clumsy (6 to 10 s, 12 % careless): 2.0 to 2.5 stars. Idle: 1 star, still earns.
- Career, greedy / clumsy: tier 2 day 3 / 4, tier 4 after 3.1 h / 4.0 h, tier 6 after 10.6 h / 12.7 h (a minute on the airport screen per day included).
- Something new to tap every 11 to 13 s (day 1: 18 s, longest pause 38 s). Two urgent things at once: 0 % on day 1, about 3 % on tiers 5 and 6.
- Motion: touchdown nose up 5.5 degrees, sinking 1.0 to 1.2 m/s, bank in the climb 22 to 28 degrees. Runway after touchdown 21 to 27 s (one freighter 33 s), take-off with line-up 20 to 26 s.

## Decisions
- Day 1 and tutorial: one plane slept here and leaves while three arrivals come in, so there is always something to do. Wants first appear in teaching order: land, stand, service, push, takeoff (a child who needs 12 s per tap may see push before service).
- A job nobody has a vehicle for is left out (no catering in tier 1). That was the cause of the days that never ended; section `poor` guards it.
- The schedule books at most two arrivals per stand, so a queue for stands comes from slow play, not from the plan.
- The day ends about 700 m after the last lift-off, with that plane still in the picture. A plane that would leave too late stays over night.
- A 1-star day gives a little reputation (0.03), never takes any.
- After a go-around the plane asks again after 17 s and is back at the decision point after 47 s. At the third try the tower clears it by itself.
- Early exit near C is only for size S with a stand chosen, and it reserves its whole way: planes for take-off come the other way there.

## Beyond the contract in DESIGN 4
- `sim.standOptions(id)` best first; `state.focus {plane,want,left}`, `state.guided`; planes have `risky`, `cleared`, `flown`; `runway.blocked`; `createSim` also takes `dir`, `weather`.
- Service kinds include `bridge` and `pax` (no vehicle). Phase stays `approach` in a go-around; waiting at the hold is `taxiOut` + want `takeoff`. A tap on a busy runway queues the take-off, a second tap forces it. Bird events have `plane: null`.
- At `dayEnd` a plane may still be in `state.planes` (phase `climb`).
- Career: `applyReport`, `blockedBy`, `kitOf`, `contracts(career)`, `weekSeed(ms)`. To paint: `leadLine(standId)` (airport.js), `ROAD_LINES` (sim/roads.js).
- Not in the game: stands B1, B2, B10, Z1, Z8, Z9, P (no room to push back).

## Open
- Pauses of 50 to 80 s still happen in quiet waves on tiers 2 to 6 (speed 2x or 3x helps).
- Greedy still has about 2 go-arounds a day on tiers 5 and 6.
- Vehicles against parked planes and against each other are not checked by the harness. Motion was measured, not looked at in the rendered game.
