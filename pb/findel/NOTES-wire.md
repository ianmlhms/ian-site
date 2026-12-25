# Findel wiring — notes (`findel-agy-wire`)

## What was wired

1. **Goal IDs (single source of truth in `sim/goals.js`)**:
   - `ui/logbook-data.js` (`PROPOSED_GOALS`), `ui/logbook.js` (`GOAL_ICON` + `goalIcon`), `i18n/lb.js`, and `i18n/en.js` now use the exact 31 IDs from `sim/goals.js` with zero orphaned goal keys and an explicit icon for every ID.
   - `save.js` `repair()` now preserves and validates `career.goals` against `GOAL_BY_ID` so rewards are added once and survive save/load round-trips.
   - `main.js` `unlockGoals()` feeds hand-flown landing counts and best stars from `logbook.landings` into `applyGoals`, grants reward money once, saves `career` + `logbook`, shows one calm staggered toast per newly unlocked goal, and passes newly unlocked goals to `ui/report.js` so each gets a line with its reward in the day report.
   - `ui/harness-ui.mjs` asserts 1:1 parity between `sim/goals.js`, `i18n/lb.js`, `i18n/en.js`, `ui/logbook-data.js`, and `ui/icons.js`, plus zero orphaned `goal.*` keys and idempotent rewards across reload.

2. **Logbook (`main.js`, `save.js`, `ui/logbook-data.js`, `ui/logbook.js`)**:
   - Loaded on startup, synced with `career.goals`, passed to Title and Airport screens, updated at day end (both career and week days) and on every completed hand landing (once per session, including retries), and refreshed on `onCloud` sync.

3. **Landing challenges (`ui/screens.js`, `ui/index.js`, `ui.css`, `save.js`, `main.js`, `i18n/*.js`)**:
   - Practice screen now lists all 12 challenges from `fly/challenges.js` with order number, title, short text, tags, up to 3 bronze/silver/gold medals, and greyed locked cards showing which challenge must be finished first.
   - Supports single-run and multi-run (`streak`, 3 in a row) challenges, dedicated `challengeResult` screen with medal display, per-leg summary for multi-run challenges, touchdown facts, **Next challenge**, **Try again**, and a clear **Back to list** / Back button (and `Escape`) returning cleanly to Practice and back to Title with the living airport backdrop restored.
   - Medals persisted in `findel_challenges_v1` (and merged into cloud save `m` when within `MAX_CHARS`) with strict validation on load (`validateChallenges`).

4. **Ghost plane (`render/ghost.js`, `main.js`, `save.js`, `ui/screens.js`, `ui/index.js`)**:
   - Records hand landings in free practice (`findel_ghost_v1:free:<type>:<dir>`) and challenges (`findel_ghost_v1:ch:<id>`), keeping only the best landing per key via `fly/ghost.js`.
   - New `render/ghost.js` renders one shared low-poly translucent model (`castShadow = receiveShadow = false`, lamps & prop blur hidden, zero per-frame allocations) during active flight (`fly.stage === 'fly'`), hidden during replay/card.
   - Controlled by a toggle in the Practice screen (`settings.ghost`), **off by default**.

5. **Events (`ui/icons.js`, `ui/pins.js`, `ui/index.js`, `ui.css`, `i18n/*.js`, `main.js`)**:
   - All 10 events from `sim/events.js` have `lb` and `en` title, one-line description, and all choice labels, plus 10 custom SVG icons (`ev_*`) in the existing 24x24 pictogram style.
   - Pins appear at the event's world/plane position (with elevated Y for terrace/terminal events). Optional events use a calmer, smaller soft-blue pin that never pulses red/orange and stays quiet on spawn.
   - Single-choice events answer in one tap; multi-choice events open a compact non-blocking bottom sheet (`.fi-ev-sheet`) with 2 big buttons that leaves the runway view clear even on a phone and closes automatically if the event ends or Escape/backdrop is tapped. Unsolved/expired events end quietly without showing a "Sorted!" toast.

6. **Special visitors (`main.js`, `ui/hud.js`, `ui/screens.js`, `ui/logbook-data.js`, `ui/logbook.js`, `render/planes.js`, `render/vehicles.js`)**:
   - Enabled `specials: true` in `main.js` for career days from tier 2 onward (off on day 1 tutorial, off on tier 1, off on day of the week).
   - Marked with a small star (`.fi-sp`) in both the HUD flight list and the day-start flight list.
   - Tracked in `logbook.specials` (`heli`, `bizjet`, `oldie`) separately from the 7 normal `KNOWN_TYPES` so completing all 7 normal types stays achievable.
   - Checked and updated render for `heli`, `bizjet`, `oldie`: circular rotor contact shadow and no jet exhaust puffs on `heli` (`render/planes.js`), wider fuel docking capture radius (`12.5 m`) so fuel trucks dock smoothly to `heli` (`render/vehicles.js`), and prop/rotor engine audio mapping for `heli` and `oldie` (`main.js`).

7. **Seasonal paint `special-1..3` (`render/planes.js`)**:
   - Purely visual `liveryOf(p, models.SPECIAL_IDS)` using FNV-1a hash of `p.flight`: ~1 in 25 normal-airline arrivals receives `special-1`, `special-2`, or `special-3`, never applied to special visitors, never in the sim.

8. **Test hooks & `lock.js`**:
   - `pb/findel/lock.js` and HTML files left untouched.
   - `window.__findel` keeps all existing hooks (`sim`, `rig`, `freeze`, `rich`, `career`, `mode`, `standById`, `pick`, etc.) plus read-only `logbook` and `challenges` getters.

---

## Every new or updated Luxembourgish text (please review)

### Report, practice, ghost, challenges
- `report.goals`: `Nei Ziler erreecht`
- `toast.goal`: `Zil erreecht: {name} (+{amount})`
- `toast.challengeLeg`: `Landung {a} vun {b}`
- `practice.free`: `Fräi üben`
- `practice.challenges`: `Erausfuerderungen`
- `practice.challengesSub`: `{n} / {max} Medailen`
- `practice.ghost`: `Geest-Fliger`
- `practice.ghostHint`: `Weist deng bescht Landung als Schiet.`
- `challenge.locked`: `Éischt „{name}“ packen`
- `challenge.runs`: `{n} Landungen hannerteneen`
- `challenge.leg`: `Landung {a} vun {b}`
- `challenge.medals`: `{n} vun 3 Medailen`
- `challenge.pass`: `Gepackt!`
- `challenge.fail`: `Nach eng Kéier!`
- `challenge.failText`: `Dat war nach keng Medail. Probéier et einfach nach eng Kéier.`
- `challenge.again`: `Nach eng Kéier`
- `challenge.next`: `Nächst Erausfuerderung`
- `challenge.list`: `Zréck op d'Lëscht`
- `challenge.medal1`: `Bronze`
- `challenge.medal2`: `Sëlwer`
- `challenge.medal3`: `Gold`
- `challenge.newBest`: `Nei Beschtmedail!`
- `challenge.calm`: `Éischt Landung` — `Rouege Wand a Sonn. Land de Propeller mëll op der Pist.`
- `challenge.otherEnd`: `Vun där anerer Säit` — `Dës Kéier flitts du op d'Pist 06. Hal d'Mëtt.`
- `challenge.crosswind`: `Säitewand` — `De Wand dréckt vun der Säit. Hal de Fliger iwwer der Linn.`
- `challenge.night`: `An der Nuecht` — `Et ass däischter. Folleg de Luuchten op d'Pist.`
- `challenge.fog`: `Am Niwwel` — `Décken Niwwel um Findel. Bleif roueg op der Linn.`
- `challenge.noGates`: `Ouni Rummen` — `Keng giel Rummen am Himmel. Kuck op d'Pist an d'Luuchten.`
- `challenge.shortZone`: `Kuerz Zon` — `Déi giel Zon ass nëmmen hallef sou laang. Setz fréi a mëll op.`
- `challenge.precision`: `Op der Linn` — `Setz sou no wéi méiglech op der wäisser Mëttellinn op.`
- `challenge.jumbo`: `Grousse Jumbo` — `De schwéiere Jumbo reagéiert lues. Zéi fréi genuch erop.`
- `challenge.idle`: `Ouni Gas` — `De Motor gëtt kee Gas. Segel roueg bis op d'Pist.`
- `challenge.storm`: `Am Stuerm` — `Staarke Wand a Wandstéiss. Hal de grousse Jet roueg bis um Buedem.`
- `challenge.streak`: `Dräi Mol hannerteneen` — `Land dräi Flich hannerteneen sécher mam Cargo-Jet.`

### Special visitor types & logbook labels
- `type.heli`: `Rettungshelikopter`
- `type.bizjet`: `Privatjet`
- `type.oldie`: `Oldtimer`
- `log.specials`: `Besonnesch Gäscht`
- `log.special`: `Besonnesche Gaascht`

### Events (10 events + choices)
- `event.latePax`: `Spéide Passagéier` — `Ee Passagéier leeft nach bei de Fliger.` (`Kuerz waarden` / `Direkt fort`)
- `event.deice`: `Äis op de Flilleken` — `Et schneit. De Fliger muss ofgeäist ginn.` (`Grëndlech ofäisen` / `Séier ofäisen`)
- `event.bird`: `Vull op der Pist` — `E Vull sëtzt op der Pist. Scheech en ewech.` (`Ewechscheechen`)
- `event.bagCart`: `Gepäck gefall` — `Eng Wallis ass vum Won gefall. Hëllef se opräumen.` (`Opräumen`)
- `event.vip`: `Besonnesche Gaascht` — `E bekannte Gaascht kënnt un. Wéi empfänks du en?` (`Mat roudem Teppech` / `Frëndlech wénken`)
- `event.sportsTeam`: `Sportsekipp` — `Eng Ekipp flitt op e Match an ass presséiert.` (`Begréissen` / `Séier u Bord`)
- `event.medPriority`: `Wichteg Liwwerung` — `Medikamenter u Bord. Solle si direkt virgoen?` (`Virrang ginn` / `Normal weider`)
- `event.schoolTerrace`: `Schoulklass op der Terrass` — `Kanner kucken de Fligeren no a wénken.` (`Zréckwénken`)
- `event.teddyBear`: `Verluerenen Teddy` — `Am Terminal gouf e klengen Teddy fonnt.` (`Zréckginn`)
- `event.bagJam`: `Gepäckband steet` — `Eng Wallis hänkt um Band. Kuerz fräimaachen!` (`Fräimaachen`)

### Goals (31 IDs matching `sim/goals.js`)
- `goal.firstDay`: `Éischten Dag` — `Däin éischten Dag um Findel gepackt.`
- `goal.threeStars`: `Perfekten Dag` — `En Dag mat 3 Stären ofgeschloss.`
- `goal.onTime100`: `Op d'Minutt` — `All Flich pünktlech un engem Dag.`
- `goal.noGoAround`: `Fräien Himmel` — `En Dag ab Stuf 2 ouni eng zweet Ronn.`
- `goal.happyDay`: `Frou Passagéier` — `Op d'mannst 95 % zefridde Passagéier.`
- `goal.score4000`: `Staarken Dag` — `4 000 Punkten un engem Dag gepackt.`
- `goal.score6000`: `Rekorddag` — `6 000 Punkten un engem Dag gepackt.`
- `goal.chain10`: `Am Floss` — `Eng Serie vun 10 gepackt.`
- `goal.chain25`: `Chef am Tuerm` — `Eng Serie vu 25 gepackt.`
- `goal.chain40`: `Onstoppbar` — `Eng Serie vu 40 gepackt.`
- `goal.events3`: `Séier gehollef` — `3 kleng Aufgaben un engem Dag geléist.`
- `goal.eventsClean`: `Alles am Grëff` — `All Aufgaben un engem Dag geléist.`
- `goal.flyFirst`: `Selwer gelant` — `Däin éischte Fliger selwer gelant.`
- `goal.flyPerfect`: `3-Stäre-Pilot` — `Eng Landung mat 3 Stären.`
- `goal.flyThree`: `Dages-Pilot` — `3 Fligere selwer gelant un engem Dag.`
- `goal.fly10`: `Gudde Pilot` — `10 Fligere selwer gelant.`
- `goal.tier2`: `Éischt Jetten` — `Stuf 2 fräigeschalt.`
- `goal.tier3`: `Gate A op` — `Stuf 3 fräigeschalt.`
- `goal.tier4`: `Cargo-Zenter` — `Stuf 4 fräigeschalt.`
- `goal.tier5`: `Wäit Flich` — `Stuf 5 fräigeschalt.`
- `goal.tier6`: `De ganze Findel` — `Stuf 6 fräigeschalt.`
- `goal.repMax`: `5-Stäre-Fluchhafen` — `E Ruff vu 5 Stären erreecht.`
- `goal.firstBuy`: `Éischten Akaf` — `Däin éischt Stéck um Fluchhafe kaaft.`
- `goal.staffAll`: `Komplett Ekipp` — `All 3 Zorte Personal agestallt.`
- `goal.airlinesAll`: `All Gesellschaften` — `All 8 Fluchgesellschaften um Findel.`
- `goal.looksAll`: `Schéinste Findel` — `All Schéinheet um Findel gebaut.`
- `goal.flights50`: `Alldag um Findel` — `50 Flich am Ganzen.`
- `goal.flights250`: `Fluchhafen-Legend` — `250 Flich am Ganzen.`
- `goal.pax10000`: `Vakanzenzäit` — `10 000 Passagéier um Findel.`
- `goal.cargo200`: `Schwéier Fracht` — `200 Tonne Fracht un engem Dag.`
- `goal.specialVisit`: `Besonnesche Besuch` — `E besonnesche Gaascht um Findel empfaangen.`

---

## Tests run

- `node pb/findel/harness-sim.mjs`: **ALL OK**
- `node pb/findel/ui/harness-ui.mjs`: **ui harness ok**
- `node pb/findel/fly/harness-fly.mjs`: **fly harness OK**
- `node pb/findel/models/check.mjs`: **models ok**
- `node --check` on every changed `.js` / `.mjs` file: **passed**
- Node render/ghost/docking harness for all 10 plane types (`heli`, `bizjet`, `oldie` + 7 normal): **passed**

## Needs a look on screen (no browser was started here)

1. Run `scripts/flows/findel_day.mjs` in Chromium/WebKit to verify the full first-day tap flow, goal unlock toast + day report goal line, shop purchase, and day 2 start.
2. Practice screen & challenge flow on iPad and portrait phone: scrolling through all 12 challenge cards, locked greyed cards, starting `calm` -> `otherEnd` -> `streak`, `challengeResult` medals + Next challenge + Back to list, and Ghost toggle off by default.
3. Ghost translucent plane readability and depth-sorting in cockpit and chase view during a second attempt of a challenge or free practice.
4. Multi-choice event bottom sheet (`.fi-ev-sheet`) on a portrait phone to confirm it leaves the runway view clear, plus visual calmness of optional event pins (`vip`, `schoolTerrace`, `teddyBear`, `bagJam`) vs normal wants and required events.
5. Special visitors (`heli`, `bizjet`, `oldie`) on a Tier 2+ career day: star icon in flight list, rotor shadow and fuel truck docking on `heli`, and separate counting in Logbook.
6. Seasonal liveries (`special-1..3`) appearing rarely on normal arrivals.
7. Human review of the new Luxembourgish strings listed above.
