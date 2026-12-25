# Findel wire2 notes (`findel-agy-wire2`)

## What was done

1. **i18n (`i18n/lb.js`, `i18n/en.js`, `ui/harness-ui.mjs`)**:
   - Added all new sim keys from `NOTES-play2.md` (`wish.*`, `contract.*`, `airline.char.*`, `theme.*`, `theme.bonus.*`, `endless.*`, `week.*`) plus UI keys for day banners, contract levels, Tier 6 projects, Practice Activities tab, extra result card, and landing replay button.
   - Added a test in `ui/harness-ui.mjs` proving every ID the sim can emit (`WISHES`, `AIRLINES.character`, `THEMES` + all `bonus.kind`, `ENDLESS_TARGET_KINDS`, `ENDLESS_PROJECTS`, `ENDLESS_GOALS`, `WEEKS`) has both `lb` and `en` texts and never renders a raw key.

2. **Save validation (`save.js`, `extra/catalog.js`)**:
   - Preserved and validated `career.lastTheme` (against `THEME_BY_ID`), `career.endless` (`{ level, cleared, projects, goals }` against `ENDLESS_PROJECT_BY_ID` / `ENDLESS_GOAL_BY_ID`), and `career.extras` (`{ [activityId]: { [preset]: 1..3 } }` against `extra/catalog.js`).
   - Unknown IDs, presets, or out-of-range values are dropped; old saves without `lastTheme`, `endless`, or `extras` load identically with zero extra fields added.

3. **Day theme, bonus goal, week scenario, contracts & Tier 6+ (`ui/screens.js`, `ui/report.js`, `ui/shop.js`, `ui/airport.js`, `ui/logbook.js`, `ui/index.js`, `render/shell-aux.js`, `main.js`)**:
   - `daystart`: displays week scenario banner (title + runway), day theme banner + bonus goal + reward, and Tier 6+ endless daily target + reward.
   - `report`: displays compact lines for week scenario, day theme bonus (met/missed + reward), Tier 6+ daily target (met/missed + reward), contract level-up rewards, and endless goal unlocks.
   - `airport`: displays airline contract character (`airline.char.*`), active fee bonus / Gold-Partner badge, and all 3 wish & reward levels; from Tier 6 onward, displays the upcoming daily target and all 6 big legacy projects (`buyProject`, rank progress, `aria-disabled` when too expensive, maxed state).
   - Rewards for `ENDLESS_GOALS` are applied once via `applyEndlessGoals` inside `createGoalTracker` and saved alongside `GOALS`.

4. **Extra activities (`extra/catalog.js`, `ui/extras.js`, `ui/screens.js`, `render/extra-flow.js`, `extra/shared.js`, `extra/*.js`, `main.js`)**:
   - Added a second tab `"Aktivitéiten"` / `"Activities"` in the Practice screen with a card for each of the 6 activities (icon, title, short sentence, best stars, locked ones greyed out with `"Ab Stuf {n}"` / `"Level {n}"`, presets as small buttons inside the card).
   - `extra/index.js` and the 6 activity modules are loaded dynamically only when the Activities tab opens or an activity starts.
   - Starting an activity hides the UI, stops the day/demo simulation, uses a dedicated camera, passes `(THREE, scene, camera, world, models, input, audio, t, seed, onDone)` (plus `quality`, `env`, `card: false`, and preset), handles `pause`/`resize`/`dispose`/leaving at any time, and restores the airport view cleanly.
   - Result card shows stars, points, `"again"`, `"next"`, `"back"`, and grants differential rewards strictly for improving best stars (`stars > prevStars`), preventing farming.
   - Added listener tracking in `extra/shared.js` `hud.dispose()` and optional `card = true` flag in `extra/*.js` (`preview.html` and `harness-extra.mjs` unchanged).

5. **Replay (`fly/flow.js`, `main.js`)**:
   - Records every hand-flown landing (practice, challenge, career) via `createLandingRecorder`.
   - Adds `"Nach eng Kéier kucken"` / `"Watch again"` to the landing result card (`fly.hud`), dynamically loads `extra/replay.js` to play the 3-camera slow-motion replay, and returns directly to the landing result card when done or closed.

6. **`window.__findel.extras` (`main.js`)**:
   - Kept all existing test hooks on `window.__findel` and added `extras: { start(id, preset), state(), finish(), leave() }`.

7. **`pb/findel/lock.js`**: untouched; `lock.js` tags intact in `pb/findel.html` and `extra/preview.html`; no arcade entry and no leaderboard added.

## New files (for `scripts/game_importmap.py` on merge)
- `pb/findel/extra/catalog.js`
- `pb/findel/render/extra-flow.js`
- `pb/findel/ui/extras.js`
- `pb/findel/ui/test-wire2.mjs` (Node test script only)

## New Luxembourgish texts for human review (`i18n/lb.js`)
(In addition to the `NOTES-play2.md` strings for `wish.*`, `contract.bonus`, `contract.mastered`, `airline.char.*`, `theme.*`, `theme.bonus.*`, `endless.*`, `week.*` and the `NOTES-extra.md` titles/intros/presets):
- `contract.level`: `Stuf {n} / 3`
- `contract.rewardShort`: `+{money} · +{pct} %`
- `contract.levelUp`: `Kontrakt opgestigen!`
- `theme.label`: `Thema vum Dag`
- `theme.bonusLabel`: `Bonuszil`
- `theme.met`: `Bonuszil gepackt!`
- `theme.missed`: `Bonuszil net gepackt`
- `week.runway`: `Pist {dir}`
- `endless.projects`: `Groussprojeten`
- `endless.projectsSub`: `Ausbau fir ëmmer`
- `endless.rank`: `Stuf {a} / {b}`
- `endless.maxed`: `Komplett`
- `endless.cleared`: `{n} Ziler gepackt`
- `endless.targetMet`: `Dageszil gepackt!`
- `endless.targetMissed`: `Dageszil net gepackt`
- `endless.reward`: `+{money} · +{points} Punkten`
- `endless.effect.pay`: `+{pct} % Suen`
- `endless.effect.happy`: `+{pct} % frou`
- `endless.effect.patience`: `+{pct} % Gedold`
- `endless.effect.speed`: `+{pct} % Vitess`
- `endless.effect.drive`: `+{pct} % Fueren`
- `landing.watchAgain`: `Nach eng Kéier kucken`
- `practice.tab.landings`: `Landen`
- `practice.tab.activities`: `Aktivitéiten`
- `extra.lockedTier`: `Ab Stuf {n}`
- `extra.bestStars`: `Bescht: {n} / 3`
- `extra.play`: `Starten`
- `extra.again`: `Nach eng Kéier`
- `extra.next`: `Nächst`
- `extra.back`: `Zréck`
- `extra.rewardEarned`: `Belounung: +{points} Punkten · +{money}`
- `extra.alreadyBest`: `Bescht Resultat schonn erreecht`
- `extra.duration`: `{a}–{b} s`
- `extra.pointsCount`: `{n} Punkten`
- `extra.starsCount`: `{n} vun 3 Stären`

## Needs a look on screen (no browser or server was started here)
1. **Daystart & Day Report banners**: check spacing and contrast of the week banner, day theme banner, Tier 6 daily target banner, and report bonus lines on phone (`390x844`), iPad (`820x1180`, `1180x820`), and desktop in light and dark mode.
2. **Airport screen**: check the 3-level contract wish ladder + character badge inside `.fi-contracts-panel`, and the Tier 6 daily target + 6 big project cards (buyable vs too-expensive vs maxed).
3. **Practice -> Activities tab & Extra activities**: open all 6 activities (`takeoff`, `pushback`, `snow`, `marshaller`, `heli`, `replay`) in the real browser, check the `← Zréck` / `← Back` top-bar button alignment, pause/resize/leave mid-run, and the Findel result card (`again`, `next`, `back`).
4. **Hand-flown landing Replay**: fly a landing in Practice, Challenge, and Career, tap `"Nach eng Kéier kucken"` / `"Watch again"` on the landing result card, verify `fly`'s parked plane is cleanly hidden during replay, and confirm closing returns straight to the same result card.
5. **Human Luxembourgish review + `lod.lu` spellcheck** of all strings listed above and in `NOTES-play2.md` / `NOTES-extra.md`.
6. Run `python3 scripts/game_importmap.py` on merge so `pb/findel.html` includes `extra/catalog.js`, `render/extra-flow.js`, and `ui/extras.js`.

## Polish round: activities (new or changed Luxembourgish texts, for human review)
- `takeoff.dial.vr` (new): `Erop bei`
- `extra.takeoff.intro`: `Gëff Gas, bleif an der Mëtt, dréck „Erop“, wann de Knäppche sou heescht, a fléi duerch d'Rummen.`
- `takeoff.hint.retryEnd`: `Ze spéit ofgehuewen. Zéi méi fréi erop!`
- `takeoff.fact.rotate`: `Ofhiewen`

Browser test: `FINDEL_PLAY=1 node scripts/flows/findel_activities.mjs` plays each activity (first preset) with a bot through mouse and keys, then a practice landing and its replay.

## Jobs by hand in the day: new or changed Luxembourgish texts
- `v_wind`: Säitewand!
- `v_wet`: Naass Pist
- `v_dusk`: Owes mat Luuchten
- `v_big`: Grousse Fliger
- `r_hands`: Du hues net gesteiert: de Pilot flitt nach eng Ronn.
- `jobHard`: Haart opgesat: zéi méi fréi erop.
- `jobLong`: Ze wäit geflunn: komm méi fréi erof.
- `flareJobKeys`: Elo: lues erop! (Feil erop)
- `flareJobTouch`: Elo: Fanger lues no uewen!
- `again`: Nach eng Kéier fléien
- `ok`: Weider
- `landing.watchAgain`: Film kucken
- `variety.wind`: Säitewand!
- `variety.wet`: Naasse Buedem
- `variety.dusk`: Owes mat Luuchten
- `variety.captain`: Ellege Pilot!
- `variety.big`: Grousse Fliger
- `pushback.job.start`: Dréck op „Drécken“.
- `pushback.job.follow`: Dréck do hin, wou de wäisse Feil weist.
- `pushback.job.done`: Fäerdeg! Den Trakter fiert ewech.
- `marshaller.job.straight`: Gutt esou!
- `marshaller.job.left`: ← Lénks halen
- `marshaller.job.right`: Riets halen →
- `marshaller.job.slow`: Lues
- `marshaller.job.stop`: STOPP!
- `marshaller.job.braking`: Hie bremst …
- `pushback.end.good3`: Perfekt: genee wéi de Feil!
- `pushback.end.good2`: Gutt gemaach!
- `pushback.end.good1`: Ukomm, awer net ëmmer wéi de Feil.
- `pushback.end.off`: Net wéi de Feil: de Fluchhafe mécht dat fäerdeg.
- `pushback.end.time`: Ze lues: de Fluchhafe mécht dat fäerdeg.
- `pushback.end.idle`: Näischt gedréckt: de Fluchhafe mécht dat.
- `marshaller.end.good3`: Perfekt ageparkt!
- `marshaller.end.good2`: Gutt ageparkt!
- `marshaller.end.good1`: Si steet, awer e bëssen niewendrun.
- `marshaller.end.far`: Ze wäit nieft dem Stréch: keng Stären.
- `marshaller.end.over`: Kee STOPP: si steet schif iwwer dem Stréch!
- `marshaller.end.idle`: Kee STOPP vun dir: de Fluchhafe mécht dat.
- `takeoff.end.good3`: Perfekte Start!
- `takeoff.end.good2`: Flotte Start!
- `takeoff.end.good1`: An der Loft, awer wackeleg.
- `takeoff.end.good0`: An der Loft, awer ganz schif: keng Stären.
- `takeoff.end.side`: Niewent d’Pist gerullt: keng Stären.
- `takeoff.end.end`: D’Pist war eriwwer: keng Stären.
- `takeoff.end.slow`: Ze lues ginn: keng Stären.
- `takeoff.end.idle`: Kee Gas: den Tuerm mécht dat.
- `howto.push.touch.1`: Tipp op „Drécken“: den Trakter dréckt.
- `howto.push.touch.2`: Zéi mam Daum do hin, wou de wäisse Feil weist.
- `howto.push.touch.3`: Um Enn léisst den Trakter eleng lass.
- `howto.push.keys.1`: Feil erop: den Trakter dréckt.
- `howto.push.keys.2`: Dréck d’Feiler do hin, wou de wäisse Feil weist.
- `howto.push.keys.3`: Um Enn léisst den Trakter eleng lass.

## Job by hand "fuel" (extra/fuel.js): built, in the Activities list, not yet offered inside a day

To connect it (files of the day, not touched here):
- `sim/hands.js`: add `"fuel"` to `HAND_JOBS`; offer it when a parked plane needs fuel and no truck has started (`needs.fuel`); `FINISH.fuel` ends that plane's fuel task; add `fuel` to `LESSONS` if it gets a lesson sentence.
- `main.js`: `const ACTIVITY = { …, fuel: 'fuel' }`. `handsOff()` already hides the airport's own truck at that plane. The preset it passes (`id: 'job'`, `type`, `standId`, `airline`) is all the job reads.
- `ui/day.js`: `JOB_ICON.fuel = 'fuel'` (icon exists). `hand.fuel` and `howto.fuel.*` are in `i18n/`.
- Pins / help texts that list the jobs need the fuel pump too.

New Luxembourgish texts, round 3 (`extra/i18n/lb.js`, `i18n/lb.js`):
- `extra.fuel.title`: Tanken
- `extra.fuel.intro`: Fuer den Tankcamion bei de Fligel a tank bis an dat gréngt Feld.
- `fuel.btn`: Tanken
- `fuel.gauge`: Tank
- `fuel.hint.drive`: Fuer op déi gréng Plaz.
- `fuel.hint.left`: Nach {m} m
- `fuel.hint.bump`: Lues! Do ass de Fliger.
- `fuel.hint.hold`: Hal „Tanken“ gedréckt.
- `fuel.hint.release`: Looss lass!
- `fuel.end.good3`: Perfekt getankt!
- `fuel.end.good2`: Gutt getankt!
- `fuel.end.good1`: Voll, awer net genee.
- `fuel.end.time`: Ze lues: de Fluchhafe mécht dat.
- `fuel.end.idle`: Näischt gemaach: de Fluchhafe mécht dat.
- `fuel.why.over`: Ze vill getankt.
- `fuel.why.bump`: Du bass un de Fliger gestouss.
- `pushback.job.left`: Nach {m} m
- `marshaller.why.past`: {n} m ze wäit.
- `marshaller.why.short`: {n} m ze kuerz.
- `marshaller.why.side`: {n} m nieft der Linn.
- `marshaller.why.turned`: {n}° schif.
- `takeoff.why.centre`: Du waars net an der Mëtt.
- `takeoff.why.rotate`: Zéi méi genee bei „Erop“.
- `takeoff.why.gates`: Laanscht de Rumm geflunn.
- `takeoff.hint.rotate`: Elo: dréck op „Erop“!
- `pushback.end.good2`: Gutt, awer net ëmmer do gedréckt, wou de Feil weist.
- `pushback.end.good1`: Ukomm, awer dacks niewent de Feil gedréckt.
- `marshaller.end.good1`: Si steet.
- `marshaller.end.far`: Keng Stären.
- `hand.fuel`: Selwer tanken
- `howto.fuel.touch.1`: Zéi mam Daum: de Camion fiert dohin.
- `howto.fuel.touch.2`: Halt op der grénger Plaz beim Fligel.
- `howto.fuel.touch.3`: Hal „Tanken“, looss am grénge Feld lass.
- `howto.fuel.keys.1`: Feiler: de Camion fiert dohin.
- `howto.fuel.keys.2`: Halt op der grénger Plaz beim Fligel.
- `howto.fuel.keys.3`: Hal d’Espace-Tast, looss am grénge Feld lass.
- At the launch in the arcade: SCORE_FORMATS.findel (points) in pixelbreak-records.js, see commit on branch findel-shop.
