# Findel — reasons to come back (`findel-agy-play2`)

Files touched: `pb/findel/sim/{career,endless,flight,index,plane,schedule,score,staff,themes,track,types,weeks}.js`, `pb/findel/harness-sim.mjs`, `pb/findel/NOTES-play2.md`.
Test: `node pb/findel/harness-sim.mjs` (green, under 1 min; `--long` for extended runs).

---

## 1. Career audit (critical game designer review)

Full 80-day career simulations with `greedy` (0.6 s) and `clumsy` (6–10 s, 12% careless) bots + isolated A/B tests exposed six structural issues:

### Findings (before fixes)
1. **Cargo (Tier 4) and widebody (Tier 5) aprons were never bought in an 80-day career.**
   - Both bots reached Tier 6 by days 52–56, yet owned **0 cargo stands (`Z*`) and 0 widebody stands (`A2`, `G05`, `G04`)** at day 80.
   - Cause: `Z4` cost `150k €` (more than `tier:5` at `130k`), `G05` cost `280k`, `A2` cost `320k` (more than `tier:6` at `260k`). Meanwhile `kueb` (`32k`), `grouss` (`60k`), `belt:1` (`60k`), and `cargoFuel:1` (`50k`) could be bought and sat idle with zero flights.
2. **Stands beyond the first 6 added nothing — and jet-bridge A-gates actively hurt income and on-time %!**
   - `VOLUME` barely grew (`10 -> 13` flights across 6 tiers) while 38 stands cost `7.23 M €` (60% of the `12.1 M €` catalog).
   - A/B test at Tier 3: buying `A8, A6, A10, A4` (`300k €`) dropped on-time `92.8% -> 80.7%` and money `21,906 -> 21,675 €`, because bridges gave no pay/mood bonus while increasing taxi/vehicle distance.
3. **Turnaround schedules were structurally late for cargo (`Z`), widebodies (`A2`), and `D2`-exiting small planes.**
   - `freighter@Z` averaged `142 s` taxi-in + `99 s` service = `242 s` against `CARGO_TAXI = 20 s` (`+31 s` late even for greedy).
   - `TURN.S = 106 s` assumed early exit `Cx_6`; when a departure occupied `C`, small planes took `D2` (`74 s` taxi-in) and finished `+14..31 s` late.
4. **Dead or inverted tech & look purchases:**
   - `snow` (`30k €`) had `{ snow: 1, events: -0.3 }`: `snow` was ignored in `kitOf`, and `events: -0.3` multiplied `EVERY` by `0.7` — making disruptions happen **43% more often**!
   - `ils` (`65k €`) only halved go-around mood loss: `0 € / 0 pts` change for a player with 0 go-arounds, `+82 €/day` for clumsy.
   - `gardens / floodlights / terrace / tower2` (`414.5k €`) only added `+0.02..0.03` happy, which clipped at `1.0` since clumsy already averaged `0.92–0.96` happy.
   - `kit.drive` existed in `kitOf` and `service.js` but nothing in `CATALOG` upgraded it.
5. **Hiring staff lowered score even for clumsy players (`-359 pts` at Tier 3).**
6. **Scores plateaued across tiers (Tier 1 `4,276` vs Tier 6 `4,336`), waiting safely at a hold short unfairly broke chains, and late-career money had no sink.**

### Fixes applied (small, data-driven, v1 save compatible)
- `sim/career.js`:
  - Re-priced gateway cargo/widebody/late stands via `STAND_PRICES` (`Z4: 52k`, `G05: 95k`, `A2: 125k`, trimmed Tier 5–6 B/G/Z stands) so cargo opens in Tier 4 and widebodies in Tier 5.
  - Fixed `snow` to `{ snow: 1, events: 0.35, drive: 0.1 }` and wired `drive` in `kitOf`.
  - Upgraded `ils` to `{ calm: 1, pay: 0.08, patience: 0.1 }`.
  - Added visitor/prestige `pay` bonuses to looks (`gardens +2%`, `floodlights +3%`, `terrace +5%`, `tower2 +8%`), `+1.5%` airport-scale `pay` per purchased stand, and `+5..7%` `drive` on `dispatch:1..3`.
- `sim/score.js`, `sim/staff.js`, `sim/plane.js`:
  - Jet-bridge stands (`stand.bridge`) grant `+12%` turnaround pay and `+0.04` mood; `standOptions` prefers bridges (`-300` way bias).
  - Staff-assisted wants grant `+6 pts` without breaking the player's chain (manual play still earns much more + chain).
  - Waiting safely at the hold short while `risky` slows patience drain by 75% so good airmanship does not break chains; re-clearing a plane after a go-around no longer awards free points/chain.
  - Updated `SIZE_POINTS` (`S: 1, M: 1.45, L: 2.3, XL: 3.0`), added overnight arrival points (`25 * SIZE_POINTS`), and scaled clean-ops bonus cleanly.
- `sim/schedule.js`:
  - Tuned `TURN` (`S: 122, M: 136, L: 185, XL: 215`) and `CARGO_TAXI` (`52 s`), scaled `VOLUME` `10 -> 15` across Tiers 1–6.
- Legacy v1 save compatibility verified in `harness-sim.mjs` (`save`).

---

## 2. Day themes (`sim/themes.js`)
- 12 data-driven seeded themes from Tier 2 onward (`THEMES`, `THEME_BY_ID`, `isThemeDay`, `pickTheme`, `buildTheme`, `calibrateTheme`, `evaluateThemeBonus`):
  `holidayRush`, `footballDay`, `cargoDay`, `smallPlanes`, `nightShift`, `vipDay`, `anniversary`, `morningRush`, `precisionDay`, `expressTurn`, `heavyGiants`, `openDay`.
- Cadence: strictly never on Tier 1 or Day 1, at most every second day (`day - prevDay >= 2`), never the same theme twice in a row.
- Each theme changes the schedule (wave shape, fleet/airline boost, extra flights/sleepers, or preferred special visitor when `specials: true`) AND adds one clear bonus goal calibrated to the actual schedule (`state.theme`, `report.theme`).
- Weather is **never** part of a theme (verified bit-for-bit identical across `sun` and `snow`).

---

## 3. Airline contracts with character (`sim/types.js`, `sim/career.js`, `sim/score.js`)
- Each of the 8 airlines now has a distinct `character` ID, **3 levels of wishes** (L1->2, L2->3, L3->Gold mastery), and a **visible reward** at every level (cash bonus + permanent per-airline fee multiplier `+5% .. +28%` + fleet upgrades):
  - `gutland` (`punctual`): `onTime: 5`, `firstTry: 12`, `cleanDay: 3` (+5% / +10% / +18%)
  - `eislek` (`reliable`): `firstTry: 6`, `onTime: 14`, `superHappy: 18` (+5% / +10% / +18%)
  - `minett` (`sprinter`): `flights: 8`, `early: 10`, `onTime: 20` (+6% / +12% / +20%)
  - `sonn` (`holiday`): `happy: 8`, `pax: 1500`, `superHappy: 16` (+6% / +12% / +20%)
  - `musel` (`comfort`): `superHappy: 6`, `cleanDay: 3`, `pax: 3000` (+7% / +14% / +22%)
  - `kueb` (`cargo`): `flights: 6`, `tons: 1000`, `onTime: 14` (+8% / +15% / +24%)
  - `nordpol` (`longHaul`): `firstTry: 8`, `pax: 2400`, `cleanDay: 4` (+8% / +16% / +25%)
  - `grouss` (`heavyCargo`): `tons: 600`, `early: 8`, `tons: 2000` (+10% / +18% / +28%)
- Impossibility guard:
  - `blockedBy` requires at least one owned cargo stand (`Z*`) before offering `airline:kueb` or `airline:grouss`.
  - `nordpol` retains `narrowL` alongside `wide` in L2/L3 so it never goes silent if an `L` stand is not yet owned.
  - Exported `wishPossible(kit, airlineId, wish, level)` and proved in `harness-sim.mjs` (`contracts`) that all 24 wishes are achievable and make real sim progress on each airline's minimum unlock airport.
- Save compatibility: Level 3 mastery stores `{ level: 3, n: wish3.n }`, preserving 100% compatibility with existing `save.js` (`level` clamped `1..3`).

---

## 4. Post-Tier-6 endless mode (`sim/endless.js`)
- Active automatically on Tier 6+ career days (`state.endless`, `report.endless`):
  - **Growing daily targets** (`pickEndlessTarget`, `calibrateEndlessTarget`, `evaluateEndlessTarget`) rotating across `points`, `onTimeCount`, `pax`, `chain`, `cleanOps`, `tons` (calibrated to the schedule). Beating a target grants bonus cash + points and increments `career.endless.level` & `cleared`; missing has **zero penalty and zero loss of progress**.
  - **6 prestige-free legacy airport projects** (`ENDLESS_PROJECTS`, 5 ranks each = 30 ranks, `23.7 M €` sink via `buyProject`): `solarRoof`, `greenPark`, `museum`, `railLink`, `cargoHub`, `academy`, each granting small permanent airport perks without ever resetting progress.
  - **12 prestige-free long goals** (`ENDLESS_GOALS`, `checkEndlessGoals`, `applyEndlessGoals`) spanning Day 60/100, 5/15/30 targets, 500/1000 flights, 50k passengers, all 8 mastered contracts, full catalog, and 10/30 project ranks.
- Full maxed save (91 items + 8 mastered contracts + 30 project ranks + 12 long goals) is `1,747 B` (well under `8 KB`).

---

## 5. Day of the week (`sim/weeks.js`)
- 12 clearly different seeded weekly templates (`WEEKS`, `WEEK_BY_ID`, `weekSpec`) on the fixed fair mid-size airport (`weekCareer()`, no staff auto-dispatch so skill rules):
  `sunriseWave`, `eastWindRunway`, `cargoConvoy`, `regionalHop`, `holidayPeak`, `twilightHub`, `matchDay`, `gutlandJubilee`, `vipSummit`, `airshowDay`, `middayCrunch`, `fullThrottle`.
- Alternates runway `24` and `06`, varies flight counts/waves/sleepers/fleet mixes/specials/themes, and covers all 12 templates across any 12 consecutive weeks.
- Same `weekSeed` gives every player the exact same day regardless of career save or weather (`state.week`, `report.week`).
- Proven with 4 bot skill tiers in `harness-sim.mjs` (`weeks`): `ace ~5859 > steady ~5328 > clumsy ~4529 > idle ~770`.

---

## 6. First day taxi time (`sim/track.js`, `sim/flight.js`, `sim/plane.js`)
- Smoothly increased ground corner grip/taxi pace (`SIDE_GRIP: 6 -> 9`, `TAXI_SPEED: 36 -> 42`, `APRON_SPEED: 20 -> 26`, `rollStep` accel `2.2 -> 3.5`) plus Day 1 (`guided`) touchdown at `GUIDED_TOUCHDOWN = 550 m` (mid-touchdown zone near exit `C`) and a calm `1.18x` guided taxi pace.
- Measured Day 1 first plane touchdown -> parked: **29.2 s** (was `43.9 s`), with `maxTurn/step = 0.022 rad` (smooth, unhurried turns) and identical teaching order `land,stand,service,push,takeoff` for fast and slow players.
- Full `harness-sim.mjs` (18 sections): **ALL OK in ~53 s** (under 1 min; `--long` for extended seeds).

---

## Wiring notes for the lead (`main.js`, `save.js`, `ui/`, `i18n/`)
1. `save.js` `repair()`: preserve optional `career.endless` (`{ level, cleared, projects, goals }`) validated against `ENDLESS_PROJECT_BY_ID` and `ENDLESS_GOAL_BY_ID`, plus optional `career.lastTheme` validated against `THEME_BY_ID`.
2. `main.js`:
   - Pass `state.theme`, `state.endless`, `state.week` to `daystart` / `hud`, and `report.theme`, `report.endless`, `report.week`, `contractRewards` to `report`.
   - Call `applyEndlessGoals(career, r)` alongside `applyGoals` on Tier 6+, and wire `buyProject(career, id)` on the Airport screen at Tier 6.
3. `i18n/lb.js` & `i18n/en.js`: add the new keys below (note: `ui/harness-ui.mjs` currently expects all `wish.*` keys in `i18n/*.js`).

---

## New Luxembourgish (`lb`) and English (`en`) texts for human review

All `sim/` files stay ID-only; below are the proposed short kid-friendly strings for `i18n/lb.js` and `i18n/en.js`.

### Airline contract wishes (`wish.*`) & characters (`airline.char.*`)
- `wish.firstTry`: lb `"{n} Landungen um éischte Versuch"` | en `"{n} first-try landings"`
- `wish.superHappy`: lb `"{n} begeeschtert Flich"` | en `"{n} thrilled flights"`
- `wish.early`: lb `"{n} Flich virun der Zäit"` | en `"{n} early departures"`
- `wish.cleanDay`: lb `"{n} perfekt Deeg"` | en `"{n} spotless days"`
- `wish.pax`: lb `"{n} Passagéier"` | en `"{n} passengers"`
- `wish.tons`: lb `"{n} t Fracht"` | en `"{n} t cargo"`
- `contract.bonus`: lb `"+{pct} % pro Fluch"` | en `"+{pct}% per flight"`
- `contract.mastered`: lb `"Gold-Partner"` | en `"Gold partner"`
- `airline.char.punctual`: lb `"Pünktlech"` | en `"Punctual"`
- `airline.char.reliable`: lb `"Zouverlässeg"` | en `"Reliable"`
- `airline.char.sprinter`: lb `"Séier ënnerwee"` | en `"Fast turnaround"`
- `airline.char.holiday`: lb `"Vakanz"` | en `"Holiday"`
- `airline.char.comfort`: lb `"Komfort"` | en `"Comfort"`
- `airline.char.cargo`: lb `"Fracht"` | en `"Cargo"`
- `airline.char.longHaul`: lb `"Wäit Flich"` | en `"Long-haul"`
- `airline.char.heavyCargo`: lb `"Schwéier Fracht"` | en `"Heavy cargo"`

### Day themes (`theme.*`) & theme bonus goals (`theme.bonus.*`)
- `theme.holidayRush`: lb `"Vakanzewell"` | en `"Holiday Rush"`
- `theme.footballDay`: lb `"Match-Dag"` | en `"Match Day"`
- `theme.cargoDay`: lb `"Fracht-Dag"` | en `"Cargo Day"`
- `theme.smallPlanes`: lb `"Kleng Fligeren"` | en `"Small Planes Day"`
- `theme.nightShift`: lb `"Spéit Well"` | en `"Late Shift"`
- `theme.vipDay`: lb `"VIP-Dag"` | en `"VIP Day"`
- `theme.anniversary`: lb `"Jubiläum: {airline}"` | en `"Anniversary: {airline}"`
- `theme.morningRush`: lb `"Moieswell"` | en `"Morning Rush"`
- `theme.precisionDay`: lb `"Fräien Himmel"` | en `"Precision Day"`
- `theme.expressTurn`: lb `"Express-Dag"` | en `"Express Turnaround"`
- `theme.heavyGiants`: lb `"Risefligeren"` | en `"Heavy Giants Day"`
- `theme.openDay`: lb `"Dag vun der oppener Dier"` | en `"Open Airport Day"`
- `theme.bonus.onTimeCount`: lb `"{target} Flich pünktlech"` | en `"{target} flights on time"`
- `theme.bonus.onTimeRate`: lb `"{target} % pünktlech"` | en `"{target}% on time"`
- `theme.bonus.happy`: lb `"{target} % zefridde Passagéier"` | en `"{target}% happy passengers"`
- `theme.bonus.tons`: lb `"{target} t Fracht"` | en `"{target} t of cargo"`
- `theme.bonus.chain`: lb `"Serie vu {target}"` | en `"Chain of {target}"`
- `theme.bonus.departures`: lb `"{target} Flich fortgeschéckt"` | en `"{target} departures"`
- `theme.bonus.airlineOnTime`: lb `"{target} Mol {airline} pünktlech"` | en `"{target} {airline} flights on time"`
- `theme.bonus.noGoAround`: lb `"Keng zweet Ronn ({target}+ Flich)"` | en `"No go-arounds ({target}+ flights)"`
- `theme.bonus.heavyFlights`: lb `"{target} grouss Fligeren"` | en `"{target} heavy flights"`
- `theme.bonus.points`: lb `"{target} Punkten"` | en `"{target} points"`

### Endless mode (`endless.*`)
- `endless.title`: lb `"Meeschter-Modus · Stuf {level}"` | en `"Master Mode · Level {level}"`
- `endless.target.points`: lb `"Dageszil: {target} Punkten"` | en `"Daily target: {target} points"`
- `endless.target.onTimeCount`: lb `"Dageszil: {target} Flich pünktlech"` | en `"Daily target: {target} flights on time"`
- `endless.target.pax`: lb `"Dageszil: {target} Passagéier"` | en `"Daily target: {target} passengers"`
- `endless.target.chain`: lb `"Dageszil: Serie vu {target}"` | en `"Daily target: chain of {target}"`
- `endless.target.cleanOps`: lb `"Dageszil: {target} % pünktlech, keng zweet Ronn"` | en `"Daily target: {target}% on time, 0 go-arounds"`
- `endless.target.tons`: lb `"Dageszil: {target} t Fracht"` | en `"Daily target: {target} t cargo"`
- `endless.project.solarRoof`: lb `"Solardaach"` | en `"Solar Roof"`
- `endless.project.greenPark`: lb `"Fluchhafen-Park"` | en `"Airport Park"`
- `endless.project.museum`: lb `"Fligermusée"` | en `"Aviation Museum"`
- `endless.project.railLink`: lb `"Tram-Uschloss"` | en `"Tram Link"`
- `endless.project.cargoHub`: lb `"Welt-Frachtzenter"` | en `"Global Cargo Hub"`
- `endless.project.academy`: lb `"Piloteschoul"` | en `"Pilot Academy"`
- `endless.goal.endlessDay60`: lb `"60 Deeg um Findel"` | en `"60 Days at Findel"`
- `endless.goal.endlessDay100`: lb `"100 Deeg um Findel"` | en `"100 Days at Findel"`
- `endless.goal.endlessTargets5`: lb `"5 Meeschter-Ziler"` | en `"5 Master Targets"`
- `endless.goal.endlessTargets15`: lb `"15 Meeschter-Ziler"` | en `"15 Master Targets"`
- `endless.goal.endlessTargets30`: lb `"30 Meeschter-Ziler"` | en `"30 Master Targets"`
- `endless.goal.endlessFlights500`: lb `"500 Flich"` | en `"500 Flights"`
- `endless.goal.endlessFlights1000`: lb `"1 000 Flich"` | en `"1,000 Flights"`
- `endless.goal.endlessPax50k`: lb `"50 000 Passagéier"` | en `"50,000 Passengers"`
- `endless.goal.endlessProjects10`: lb `"10 Groussprojeten"` | en `"10 Legacy Upgrades"`
- `endless.goal.endlessProjectsAll`: lb `"All Groussprojeten"` | en `"All Legacy Upgrades"`
- `endless.goal.endlessContractsAll`: lb `"All 8 Gold-Partner"` | en `"All 8 Gold Partners"`
- `endless.goal.endlessCatalogAll`: lb `"Alles kaaft"` | en `"Complete Airport"`

### Day of the week (`week.*`)
- `week.sunriseWave`: lb `"Fréischicht"` | en `"Sunrise Wave"`
- `week.eastWindRunway`: lb `"Pist 06"` | en `"East Wind Runway"`
- `week.cargoConvoy`: lb `"Frachtkonvoi"` | en `"Cargo Convoy"`
- `week.regionalHop`: lb `"Kuerzstreck"` | en `"Regional Hop"`
- `week.holidayPeak`: lb `"Vakanzestress"` | en `"Holiday Peak"`
- `week.twilightHub`: lb `"Oweswell"` | en `"Twilight Hub"`
- `week.matchDay`: lb `"Match-Dag"` | en `"Match Day"`
- `week.gutlandJubilee`: lb `"Gutland-Fest"` | en `"Gutland Jubilee"`
- `week.vipSummit`: lb `"VIP-Sommet"` | en `"VIP Summit"`
- `week.airshowDay`: lb `"Fligerfest"` | en `"Airshow Day"`
- `week.middayCrunch`: lb `"Mëtteswell"` | en `"Midday Crunch"`
- `week.fullThrottle`: lb `"Vollgas"` | en `"Full Throttle"`

---

## Needs a look on screen
1. **Day 1 first arrival feel**: watch the first plane's landing flare (`550 m` past threshold), rollout onto exit `C`, and taxi into `V31` in ~28 s to confirm the turns feel calm and unhurried on iPad.
2. **UI presentation of new sim data**: day-theme banner + bonus card on `daystart`/`report`, 3-level airline contract character & reward display on `airport`, Tier 6+ endless daily target & legacy project cards, and weekly scenario title/runway badge on `daystart`.
3. **Human review of all Luxembourgish strings listed above** (especially spelling via `lod.lu` by the lead before launch).
