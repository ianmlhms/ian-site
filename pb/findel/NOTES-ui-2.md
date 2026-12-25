# Findel UI, texts, audio — round 2 notes

Branch: `findel-agy-ui`. Only UI, i18n, save, and audio files were changed.

## What was done

1. **Six missing landing sounds (`audio/sfx.js`)**:
   - `gear` (`{ down = true }`): lowpass hydraulic bay air + triangle servo sweep + mechanical lock clunk at +0.38 s.
   - `flaps`: crisp lever click + smooth electric actuator whirr.
   - `gate` (`{ index = 0 }`): light ascending pentatonic fifth chime stepping up gently with gate index (capped cleanly so late gates never get shrill).
   - `flare`: warm, encouraging two-note cockpit cue (F5 -> C6) — calm, not alarming.
   - `spoilers`: hydraulic panel snap + short air-brake whoosh on touchdown.
   - `callout` (`{ value: 100|50|30|20|10 }`): short friendly descending marimba-like tones (A5, G5, E5, D5, C5; soft double ping at `10`). Not a voice.
   - Added `MIN_GAP_S` entries tuned so rapid callouts (`30`, `20`, `10`) and gate chains are never swallowed.

2. **Longer, calmer music with sections and night variant (`audio/music.js`, `audio/index.js`)**:
   - Expanded from 8 bars to **32 bars across four 8-bar sections** at 70 BPM (~110 s per cycle): A (Warm Departure), B (Above the Clouds lift with soft shimmer arpeggio), C (Golden Hour spacious bridge), D (Homeward Approach gentle resolution).
   - Composed pentatonic/diatonic phrases with resting bars and subtle in-key deterministic variations across cycles.
   - **Night variant**: driven automatically by `env.night` (or `env.time` fallback) in `audio.ambience(env)`, and also settable via `audio.music(on, { night })`. Smoothly lowers lowpass cutoff (2400 Hz -> 1150 Hz), deepens echo slightly, uses softer sine pads, sparser nocturne voicings, held bass, and occasional quiet starlight bells.
   - Guarded `tick()` against burst-stacking missed bars after a browser tab stall. Still cheap (~6–12 short self-freeing oscillators per bar).

3. **Airport shop on iPad (`ui/shop.js`, `ui/airport.js`, `ui.css`)**:
   - Goal banner now displays `current / target` alongside remaining amount and proper `role="progressbar"`.
   - Added a responsive two-column overview below the shop cards (`fi-overview`) so the lower half on iPad is filled usefully from Tier 1 onwards:
     - **Next tier preview (`fi-tier-preview`)**: next level title, money progress bar, reputation progress bar, direct Unlock button when ready, and up to 6 preview chips of what the next tier unlocks (new stands count, airlines in livery colour, staff, buildings, vehicles). At Tier 6 shows an airport capacity summary.
     - **Active airline contracts (`fi-contracts-panel`)**: every signed airline with current -> next aircraft upgrade path (`Propeller -> Klenge Jet`), current wish, progress bar, plus a quick button to the Airlines tab when new airlines are available to sign.
   - Added a Logbook button in the Airport header.

4. **Logbook (`ui/logbook-data.js`, `ui/logbook.js`, `save.js`, `ui/screens.js`, `ui/index.js`)**:
   - Pure module `ui/logbook-data.js`: `emptyLogbook`, `validateLogbook`, `reduceDayReport`, `reduceLanding`, `mergeGoals`, `mergeLogbooks`, `logbookBytes`, `MAX_LOGBOOK_BYTES` (2048 B), `KNOWN_TYPES`, `KNOWN_AIRLINES`, `PROPOSED_GOALS`.
   - Strictly validated on load and capped to `<= 2048` bytes even under full saturation.
   - Persisted in `save.js` via `loadLogbook()` / `storeLogbook()` (`findel_logbook_v1`) and carried/merged monotonically in the cloud save record's optional `l` field whenever within `MAX_CHARS` (5500).
   - New `logbook` screen reachable from both the **Title** footer and the **Airport** header: records grid, hand landings with best touchdown boarding pass & landed aircraft types, aircraft types seen (7), airlines seen (8), destinations flown to (localized), and a generic achievements grid.
   - Achievement grid renders **any** id list passed via `goals` (array of ids or `{ id, icon?, progress?, target?, done? }`) plus any extra unlocked ids from `logbook.goals`. Looks up `goal.<id>.title` and `goal.<id>.text` in i18n, and falls back cleanly to a humanized title if an id is unknown.

5. **Accessibility (`ui/index.js`, `ui/screens.js`, `ui/airport.js`, `ui/logbook.js`, `ui/hud.js`, `ui/pins.js`, `ui/dom.js`, `ui/report.js`, `ui.css`)**:
   - Modal dialogs (`fi-screen`): `role="dialog"` (and `role="alertdialog"` for the reset confirmation), `aria-modal="true"`, `aria-labelledby="fi-screen-title"` on every screen, `inert` + `aria-hidden="true"` on background HUD/pins while open.
   - Keyboard focus trap (`Tab` / `Shift+Tab`) inside open dialogs, Escape closes `askNew`, `settings`, `credits`, `practice`, `logbook`, and `pause` (and pauses from HUD), focus restoration on return/re-render, and `ArrowLeft`/`ArrowRight`/`Home`/`End` navigation for the shop `role="tablist"`.
   - High-contrast visible focus rings (`:focus-visible`) on all buttons, boarding-pass tickets, tabs, and pins.
   - ARIA labels & `role="progressbar"` on all meters, `role="group"` on practice/settings segments, `role="status"` on tutorial coach, and off-screen suffix on off-screen want pins.
   - Reduced motion: CSS disables all animations/transitions (`prefers-reduced-motion: reduce`), and JS skips split-flap flips (`dom.js`), money-gain rise (`hud.js`), and report count-up (`report.js`).

---

## Exact lines for the lead to add in `pb/findel/main.js`

1. **Imports (around line 17)**:
   Change:
   ```js
   import { load, store, onCloud, loadSettings } from './save.js';
   ```
   To:
   ```js
   import { load, store, onCloud, loadSettings, loadLogbook, storeLogbook } from './save.js';
   import { reduceDayReport, reduceLanding } from './ui/logbook-data.js';
   ```
   *(If `sim/goals.js` exports a goal list, e.g. `GOAL_IDS` or `GOALS`, import it too and pass `goals: GOAL_IDS` wherever `logbook` is passed below.)*

2. **Load logbook at startup (right after `let career = load() || null;`, around line 35)**:
   ```js
   let logbook = loadLogbook();
   ```

3. **Pass logbook to Title screen (in `title()`, around line 74)**:
   Change:
   ```js
   ui.screen('title', { hasSave: !!career, day: career ? career.day : 1, best: career ? career.best : 0 });
   ```
   To:
   ```js
   ui.screen('title', { hasSave: !!career, day: career ? career.day : 1, best: career ? career.best : 0, logbook });
   ```
   *(Add `, goals: GOAL_IDS` when `sim/goals.js` is connected.)*

4. **Update logbook when a day finishes (in `finish()`, around lines 96–101)**:
   After `if (kind !== 'week') { ... }` (and after `sim/goals.js` evaluates newly unlocked goals, if any):
   ```js
   logbook = reduceDayReport(logbook, r, { schedule: sim.state.schedule, planes: sim.state.planes, career, goals: r.goals });
   storeLogbook(logbook);
   ui.setLogbook(logbook);
   ```

5. **Pass logbook to Airport screen (in `airport()`, line 104, and in `act` -> `buy`, line 157)**:
   Change both:
   ```js
   ui.screen('airport', { career, day: career.day });
   ```
   To:
   ```js
   ui.screen('airport', { career, day: career.day, logbook });
   ```

6. **Record manual landings in logbook (in `startFly()` line 136 and `fly.onDone()` line 140)**:
   In `startFly(options, id)`:
   ```js
   flying = { id, practice: id == null, type: options.type, airline: options.airline };
   ```
   In `fly.onDone((result) => { ... })`, right after `const { id, practice, type, airline } = flying;`:
   ```js
   logbook = reduceLanding(logbook, result, { type, airline });
   storeLogbook(logbook);
   ui.setLogbook(logbook);
   ```

7. **Refresh logbook on cloud sync (in `onCloud(...)`, around line 162)**:
   ```js
   onCloud((c) => { logbook = loadLogbook(); ui.setLogbook(logbook); if (mode === 'title') { career = c; title(true); } });
   ```

8. **Night music**: No change required in `main.js` — `sky()` already calls `audio.ambience(env)` which reads `env.night` and switches the music to its night variant automatically. (If desired, calling `audio.ambience(env)` once a second while `env.night` eases across dusk/dawn will make the transition even smoother.)

---

## Proposed achievement IDs for `sim/goals.js` (32 IDs)

All 32 have `goal.<id>.title` and `goal.<id>.text` in both `i18n/lb.js` and `i18n/en.js`:

| id | English title | English description |
|---|---|---|
| `first_day` | First day | Finish your first day at Findel. |
| `first_perfect` | Perfect day | Finish a day with 3 stars. |
| `streak_5` | In the flow | Reach a streak of 5. |
| `streak_15` | Tower boss | Reach a streak of 15. |
| `no_go_around` | Clear sky | Finish a day with no go-arounds. |
| `all_on_time` | Right on time | Every flight on time in one day. |
| `happy_day` | Big smiles | At least 95% happy passengers. |
| `tier_2` | First jets | Unlock Level 2. |
| `tier_3` | Gate A open | Unlock Level 3. |
| `tier_4` | Cargo hub | Unlock Level 4. |
| `tier_5` | Long-haul | Unlock Level 5. |
| `tier_6` | All of Findel | Unlock Level 6. |
| `flights_10` | Busy runway | Handle 10 flights in total. |
| `flights_50` | Regular traffic | Handle 50 flights in total. |
| `flights_200` | Airport legend | Handle 200 flights in total. |
| `pax_1000` | Thousand travellers | Welcome 1 000 passengers. |
| `pax_10000` | Holiday rush | Welcome 10 000 passengers. |
| `cargo_100` | Heavy load | Move 100 tons of cargo. |
| `cargo_1000` | Freight master | Move 1 000 tons of cargo. |
| `first_landing` | Own hands | Land your first plane yourself. |
| `butter_landing` | Soft as butter | Touch down under 0.8 m/s. |
| `perfect_landing` | Three-star pilot | Score 3 stars on a manual landing. |
| `landings_10` | Skilled pilot | Land 10 planes by hand. |
| `jumbo_landing` | Jumbo touchdown | Land a jumbo by hand. |
| `all_types` | Plane spotter | See all 7 aircraft types. |
| `all_airlines` | Full roster | Welcome all 8 airlines. |
| `destinations_15` | Across Europe | Connect to 15 destinations. |
| `destinations_30` | Around the world | Connect to 30 destinations. |
| `first_staff` | Helping hand | Hire your first staff member. |
| `week_day` | Weekly flyer | Finish a Day of the Week. |
| `rep_5` | Five-star airport | Reach 5.0 reputation. |
| `days_10` | Ten days strong | Play 10 days at Findel. |

---

## Every new Luxembourgish text (please review)

### HUD & Airport Shop
- `hud.clock`: `Auerzäit`
- `hud.flights`: `Nächst Flich`
- `airport.nextTierHead`: `Nächst Stuf: Stuf {n}`
- `airport.tierBrings`: `Wat Stuf {n} bréngt`
- `airport.previewStands`: `{n} nei Plazen`
- `airport.unlock`: `Fräischalten`
- `airport.maxTier`: `Héchst Stuf erreecht`
- `airport.contracts`: `Deng Kontrakter`
- `airport.contractsSub`: `Fluchgesellschaften`
- `airport.moreAirlines`: `Nei Gesellschaften ({n})`

### Logbook
- `log.title`: `Logbuch`
- `log.sub`: `Deng Geschicht um Findel`
- `log.records`: `Rekorder`
- `log.days`: `Deeg`
- `log.totalFlights`: `Flich am Ganzen`
- `log.totalPax`: `Passagéier`
- `log.totalTons`: `Fracht`
- `log.bestPoints`: `Bescht Punkten`
- `log.bestMoney`: `Beschten Dag`
- `log.bestChain`: `Längst Serie`
- `log.perfectDays`: `3-Stären-Deeg`
- `log.landings`: `Selwer gelant`
- `log.landingsSummary`: `{n} Landungen · {p} mat 3 Stären`
- `log.bestTouch`: `Bescht Landung`
- `log.bestStars`: `Stären`
- `log.landedTypes`: `Selwer gelante Fligeren`
- `log.noLanding`: `Nach keng Landung selwer geflunn.`
- `log.types`: `Fligeren gesinn`
- `log.airlines`: `Gesellschaften`
- `log.places`: `Ziler ugeflunn`
- `log.placesCount`: `{n} Stied`
- `log.noPlaces`: `Nach keng Stied am Logbuch.`
- `log.goals`: `Ziler & Medailen`
- `log.unlocked`: `Erreecht`

### Achievements (`goal.*.title` / `goal.*.text`)
- `goal.first_day`: `Éischten Dag` — `Däin éischten Dag um Findel gepackt.`
- `goal.first_perfect`: `Perfekten Dag` — `En Dag mat 3 Stären ofgeschloss.`
- `goal.streak_5`: `Am Floss` — `Eng Serie vu 5 gepackt.`
- `goal.streak_15`: `Chef am Tuerm` — `Eng Serie vu 15 gepackt.`
- `goal.no_go_around`: `Fräien Himmel` — `En Dag ouni eng zweet Ronn.`
- `goal.all_on_time`: `Op d'Minutt` — `All Flich pünktlech un engem Dag.`
- `goal.happy_day`: `Frou Passagéier` — `Op d'mannst 95 % zefridde Passagéier.`
- `goal.tier_2`: `Éischt Jetten` — `Stuf 2 fräigeschalt.`
- `goal.tier_3`: `Gate A op` — `Stuf 3 fräigeschalt.`
- `goal.tier_4`: `Cargo-Zenter` — `Stuf 4 fräigeschalt.`
- `goal.tier_5`: `Wäit Flich` — `Stuf 5 fräigeschalt.`
- `goal.tier_6`: `De ganze Findel` — `Stuf 6 fräigeschalt.`
- `goal.flights_10`: `Vill lass op der Pist` — `10 Flich am Ganzen.`
- `goal.flights_50`: `Alldag um Findel` — `50 Flich am Ganzen.`
- `goal.flights_200`: `Fluchhafen-Legend` — `200 Flich am Ganzen.`
- `goal.pax_1000`: `Dausend Passagéier` — `1 000 Passagéier um Findel.`
- `goal.pax_10000`: `Vakanzenzäit` — `10 000 Passagéier um Findel.`
- `goal.cargo_100`: `Schwéier Fracht` — `100 Tonne Fracht verlueden.`
- `goal.cargo_1000`: `Fracht-Meeschter` — `1 000 Tonne Fracht verlueden.`
- `goal.first_landing`: `Selwer gelant` — `Däin éischte Fliger selwer gelant.`
- `goal.butter_landing`: `Botterweech` — `Eng Landung ënner 0,8 m/s.`
- `goal.perfect_landing`: `3-Stäre-Pilot` — `Eng Landung mat 3 Stären.`
- `goal.landings_10`: `Gudde Pilot` — `10 Fligeren selwer gelant.`
- `goal.jumbo_landing`: `Jumbo gelant` — `E Jumbo selwer op d'Pist gesat.`
- `goal.all_types`: `Fliger-Sammler` — `All 7 Fligertyppe gesinn.`
- `goal.all_airlines`: `All Gesellschaften` — `All 8 Fluchgesellschaften um Findel.`
- `goal.destinations_15`: `Duerch Europa` — `Flich no 15 verschiddene Stied.`
- `goal.destinations_30`: `Ronderëm d'Welt` — `Flich no 30 verschiddene Stied.`
- `goal.first_staff`: `Éischt Hëllef` — `Däin éischt Personal agestallt.`
- `goal.week_day`: `Dag vun der Woch` — `En Dag vun der Woch gepackt.`
- `goal.rep_5`: `5-Stäre-Fluchhafen` — `E Ruff vu 5 Stären erreecht.`
- `goal.days_10`: `Zéng Deeg` — `10 Deeg um Findel gespillt.`

---

## Tests & what needs a look on screen

- `node pb/findel/ui/harness-ui.mjs`: **passed** (pin layout, i18n parity & placeholders, save + logbook persistence/corruption/2 KB cap, mock-AudioContext check of all 6 new landing sounds and 64-bar day + night music, full shop playthrough & next-tier preview, logbook reducer & generic unknown-goal rendering, accessibility heading & ARIA checks).
- `node --check` on all JS/MJS files in `ui/`, `audio/`, `i18n/`, `save.js`: **passed**.
- **Needs a look/listen on screen (no browser was started)**:
  1. **Listen** to all six new landing sounds (`gear`, `flaps`, `gate`, `flare`, `spoilers`, `callout` 100/50/30/20/10) during a real approach in `fly`, plus the 32-bar day and night music loop (volume balance vs engines and SFX).
  2. **iPad portrait & landscape** check of `airport` (Tier 1 and Tier 6) and `logbook` in both light and dark mode (`pb/findel/ui/preview.html?screen=airport` and `?screen=logbook`).
  3. **Keyboard-only pass** in a real browser: Tab/Shift+Tab focus trap inside dialogs (`title`, `askNew`, `settings`, `logbook`, `airport`, `pause`), Escape back/close, Arrow keys on shop tabs, visible focus rings in both themes, and `prefers-reduced-motion: reduce`.
  4. **Human review** of all new Luxembourgish texts listed above.
