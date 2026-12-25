# Evenings: report, shop, guide (branch findel-shop)

- `ui/report.js`: days 1-3 show three big things, one "went well", one "try tomorrow", the jobs done by hand.
- `ui/airport.js` + `ui/shop.js`: evenings 1-5 are guided by `introOf`; every card has a line from `effectOf`; the moment after a purchase is `d.reveal` (camera: `render/showcase.js`).
- "Skip" is kept in `localStorage.findel_guide_skip`, cleared by the report of day 1.
- `ui/guide.js` (also for the running day): `ui.guide.say({ id, text, target, onSkip })`, `ui.guide.clear(id)`; text already translated.
- The old tip bubbles "shop" and "staff" are no longer shown.

## Open
- Day 2 with the autopilot does not always pay the first new stand (6000): balance, sim side.
- bags, stairs, bus, catering, tug do not change `effectOf`; their card shows the count instead.
- `career.lessons` in `save.js` is fixed on findel-day, not here.

## New Luxembourgish
All under "the guided evenings" at the end of `i18n/lb.js` (spell-checked with lod.lu). To read over: `guide.*`, `report.hands*`, `well.*`, `does.*`, `why.*`.

## Round 2
- Money: report lists each source, the sum, then the till before → after (`moneyParts` in ui/report.js). "Best day" in the logbook is that same sum.
- Day card: one row per landing and take-off; back button and Escape.
- findel_arcade still waits for the old day-1 landing sign (the airport now lands by itself).
- New Luxembourgish to proofread: `sum.*`, `airport.paid/gained`, `day.arr/dep`, `theme.bonusLine/reward`, `tip.*`, `does.staff.*`, `extra.lockedTier`, `title.best` in i18n/lb.js.

## Round 4
- The arcade catalogue entry for Findel (not in the repo yet) needs `format:"findel"`, so the header record reads "… Punkten".
- Goal money is only paid with the report; the one exception is an endless goal bought at level 6 (sim/endless.js applyEndlessGoals), which the wallet names.
