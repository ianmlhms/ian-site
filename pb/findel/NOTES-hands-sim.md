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

## Playing against watching (round 2)
- An offer stands 20 s (30 s while explained); `plane.handLeft` 1 to 0. Offered landings fly at 65 %. An offer left alone costs a little mood.
- 0 stars: no money, no streak; marshal: `plane.trouble = 'crooked'` (stairs +12 s), push: `'tugAgain'`, take-off: `'abort'` (8 s, then the airport does it). `done:false` = the player left.
- Pay: flight fee as before; per job 5.9 % of the fee per star at once; in the evening `bonusParts.yourWork` = 68 % of the flight money x (average quality)^2.4, `bonusParts.stars`, `bonusParts.topUp` (days 1-5: tonight's guided purchase is always affordable).
- Stars: the old grade, but 2 need 20 % of offers and questions taken, 3 need over half with average quality 0.45. `report.why` = perfect | yourWork | late | happy; `report.share` 0..1.
- `report.parts` = flights, hands, events, bonus, theme, endless; they add up to `report.money`. Goals and contract rewards come on top, as before.
- A streak only grows through answers, events solved and jobs with stars.
- Events: at most 6 a day, each with two choices; `event.options` = [{id, seconds, money, happy, points}].

## Known gaps
- "Nothing to do" for the player is still up to 33 s (day 2), 46 s (day 3), 67 s (day 4), 76 s (day 5), 89 s (day 6): only four kinds of job and one offer at a time.
- On day 1 a good player earns little more than one who watches (3475 against 3000): the guaranteed first purchase.
- With many planes two of the same airline and type can stand side by side.

Test: `node pb/findel/harness-sim.mjs` (about 50 s, three processes; `--only=worth` or `--only=days --all-days` for one part).

## Round 3: a job you can feel

- **Job money** (`score.js`): a 2 or 3 star job pays one round number, `jobValue` = 18.5 % of the day's fees + 70 per tier, to the next 50. One star pays a third, a botched job (0 stars, played) costs a quarter. From the 5th well done job of a day on it pays a quarter (shortcut, keeps progression in the old range).
- **Watching**: flights pay 55 % of their fee. The evening `yourWork` bonus is gone. `topUp` exists on day 1 only and covers the watching part, jobs come on top.
- **First job**: botched or ignored → at most two stars (`report.firstBad`). Day 1: somebody who tried gets at least two.
- **Goals**: money goals are only paid with a day's report (nothing lands silently after shopping).
- **Events**: from day 2; hand-written days get at most two small ones; no kind (or weather twin) twice a day.
- **Day 3**: `state.weatherHint = "snow"`. The screen has to show it.
- **Visitor**: helicopter or jet may come from day 5 at tier 1.
- **First departure** of a generated day: planned at second 75 or later.
- **Shop**: evenings 1–5 are vehicles, stand, airline, looks, bigger airport/stand. The dispatcher is advised after evening 5 from tier 2. `effectOf` counts the next day's real flight list and returns `nearStands` (+12 % pay next to the terminal).

## The fuel job inside the day

Offered on a parked plane whose fuel task no truck is working on yet; from day 2, at most twice a day, 8 s or more after the last offer. While it stands or is being done the airport's truck stays away. Done: the fuel task ends. Botched: costs like the others, the airport's truck may start 8 s later. Ignored or left: the truck comes. Lesson id `fuel` (screen text `lesson.fuel` needed).

## A day under six minutes

Generated days (day 5 on): at most 6 offers, 2 of a kind, the n-th not before n × 75 s. What is over is not offered at all and not counted. Days 1–4 are unchanged (5 to 7 offers). A job now counts double for points and the streak, so theme and endless targets stay reachable. An event no longer cancels a job already in hand. Harness `time`: about 30 s per job + 4 s per answer + the day with waits run at 8× (matches the screen measurements within about 15 %).
