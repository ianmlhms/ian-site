# Hands-on days, sim side

## Modules
- `sim/desk.js`: the airport does what has one sensible answer; asks only runway order, a near stand that matters, a scarce vehicle. Hired staff answers the asks. (`sim/staff.js` is gone.)
- `sim/hands.js`: jobs by hand and one-sentence lessons. `sim/days.js`: scripted days 1-4. `sim/mix.js`: guests, look-alikes, cities. `sim/guide.js`: first five evenings.

## Wiring
- `plane.hand`: null|'fly'|'marshal'|'push'|'takeoff' (`canFly` = hand is 'fly'). `plane.want` only when asked; `plane.ask` = {kind:'runway'|'stand'|'vehicle', against, vehicle}.
- `{type:'handStart', plane, job}` -> {ok}; `{type:'handEnd', plane, job, result:{stars:0..3, done}}`. `done:false` = the airport does it. Fly uses flyStart / flyEnd. `want`, `stand`, `fix` as before.
- `state.lesson` = null|{id, plane}: fly, marshal, runwayOrder, push, takeoff, chain, vehicle, standNear, event, airline. No new events.
- `report().hands` = {count, stars, money}; `report().lessons`. `career.lessons` must be kept by `save.js`.
- `plane.guest`, `row.guest`. `state.minPerS` = clock minutes per play second (clock runs 06:00 to 22:00-23:00).
- `introOf(career)`, `effectOf(career, itemId)` -> {id, main, before, after} with turnSeconds, stands, planes, euros, answerSeconds; `daysUntil(career, price)`.

## Numbers
- Hands pay 10 % of the flight's fee per star (design said 25 %, which gave +54 %; now about +20 % over the first days). A guest pays 70 %, gives no contract progress.
- A contract keeps at least a third of its flights against guests and always adds its own.
- The second fuel truck also makes every job 25 % quicker, else the first guided purchase changed nothing measurable.
- `effectOf` numbers are estimates; `euros` is a good-day figure.

## Known gaps
- Longest quiet stretch: day 2 25 s, day 3 27 s, day 4 38 s, day 5 28 s (goal 25 s).
- With many planes (day 6 on, high tiers) two of the same airline and type can stand side by side.
- Day 5 has many one-tap events; whether they are real choices was not reworked.
- A plane that stops dead may still move up to 25 cm in that step.

Test: `node pb/findel/harness-sim.mjs` (about 70 s; `--only=days --all-days` prints days 1-4).
