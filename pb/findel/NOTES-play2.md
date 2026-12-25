# Findel — reasons to come back (`findel-agy-play2`)

## 1. Career audit (critical game designer review)

Full 80-day career simulations with both `greedy` (0.6 s) and `clumsy` (6–10 s, 12% careless) bots + isolated purchase A/B tests exposed six structural issues:

### Findings (before fixes)
1. **Cargo (Tier 4) and widebody (Tier 5) aprons were never bought in an 80-day career.**
   - Both bots hit Tier 6 by days 52–56, yet owned **0 cargo stands (`Z*`) and 0 widebody stands (`A2`, `G05`, `G04`)** at day 80.
   - Cause: `Z4` cost `150,000 €` (more than `tier:5` at `130,000 €`), `G05` cost `280,000 €`, and `A2` cost `320,000 €` (more than `tier:6` at `260,000 €`). Meanwhile players could buy `kueb` (`32k`), `grouss` (`60k`), `belt:1` (`60k`), and `cargoFuel:1` (`50k`), all sitting completely idle with zero flights.
2. **Buying stands beyond the first 6 changed nothing — and A-gates with jet bridges actively hurt income and on-time %!**
   - `VOLUME` barely grew (`10 -> 13` flights across 6 tiers) while 38 stands cost `7.23 M €` (60% of the `12.1 M €` catalog).
   - A/B test at Tier 3: buying `A8, A6, A10, A4` (`300k €`) dropped on-time from `92.8%` to `80.7%` and money from `21,906 €` to `21,675 €`, because bridges granted zero revenue/mood bonus while increasing vehicle travel.
3. **Turnaround schedules were structurally late for cargo (`Z`), widebody (`A2`), and `D2`-exiting small planes.**
   - `freighter@Z` averaged `142 s` taxi-in + `99 s` service = `242 s`, against `CARGO_TAXI = 20 s` (`+31 s` late even for greedy).
   - `TURN.S = 106 s` assumed early exit `Cx_6` (`37 s`); whenever a departure blocked `C`, small planes took `D2` (`74 s` taxi-in) and finished `+14..31 s` late.
4. **Dead / inverted tech & look purchases:**
   - `snow` (`30,000 €`) had `{ snow: 1, events: -0.3 }`: `snow` was ignored in `kitOf`, and `events: -0.3` multiplied `EVERY` by `0.7` — making disruptions happen **43% more often** instead of less often!
   - `ils` (`65,000 €`) only halved go-around mood loss: literally `0 € / 0 pts` change for a player with zero go-arounds, and `+82 €/day` for clumsy (792-day payback).
   - `gardens / floodlights / terrace / tower2` (`414,500 €`) only added `+0.02..+0.03` happy, which clipped at `1.0` since clumsy already averaged `0.92–0.96` happy.
   - `kit.drive` existed in `kitOf` and `service.js` but nothing in `CATALOG` ever upgraded it.
5. **Hiring staff lowered points even for clumsy players.**
   - Staff answers granted `0` points, costing clumsy `-359 pts` at Tier 3.
6. **Score plateaued across tiers (Tier 1 `4,276` vs Tier 6 `4,336`) and late-career money had no sink.**
   - Heavy planes stayed overnight without points, `SIZE_POINTS` topped out at `2.4`, and reputation maxed at `5.0` by day 26.

### Fixes applied (small, data-driven, save-compatible)
- `sim/career.js`:
  - Re-priced gateway cargo/widebody/late stands via `STAND_PRICES` (`Z4: 52k`, `G05: 95k`, `A2: 125k`, trimmed Tier 5–6 B/G/Z stands) so cargo opens in Tier 4 and widebodies in Tier 5.
  - Fixed `snow` to `{ snow: 1, events: 0.35, drive: 0.1 }` (35% fewer regular disruptions + 10% faster service roads) and wired `drive` in `kitOf`.
  - Upgraded `ils` to `{ calm: 1, pay: 0.08, patience: 0.1 }` (all-weather reliability bonus + calmer go-arounds).
  - Added modest visitor/prestige `pay` bonuses to `gardens` (`+2%`), `floodlights` (`+3%`), `terrace` (`+5%`), `tower2` (`+8%`).
  - Added `+1.5%` airport scale `pay` bonus per purchased stand in `kitOf`, and `+5..7%` `drive` speed on `dispatch:1..3`.
- `sim/score.js` & `sim/staff.js` & `sim/plane.js`:
  - Jet-bridge stands (`stand.bridge`) now grant `+12%` turnaround pay and `+0.04` mood on departure; `standOptions` prefers bridge stands (`-300` way bias).
  - Staff-assisted wants grant modest credit (`+6 pts`, no chain gain) so hiring staff helps on-time and never punishes score while manual play still earns much more.
  - Updated `SIZE_POINTS` (`S: 1, M: 1.45, L: 2.3, XL: 3.0`) and added overnight arrival completion points (`25 * SIZE_POINTS[size]`).
- `sim/schedule.js`:
  - Tuned `TURN` (`S: 122, M: 136, L: 185, XL: 215`) and `CARGO_TAXI` (`52 s`) to match real taxi distances; scaled `VOLUME` cleanly from `10` (Tier 1) to `15` (Tier 6).
- Result: Tier 3 A-bridges now increase money (`+649 €/day`), happy, and points; `ils` adds `+1,620 €/day`; looks add `+1,965 €/day`; clumsy + staff jumps from `72.2%` to `81.5%` on-time; greedy Tier 6 reaches `98%` on-time, `115k €/day`, `5,260 pts`, `0.0` go-arounds; `Z4` is bought during career and cargo airlines level up. Legacy v1 save round-trip tested in `harness-sim.mjs` (`save`).
