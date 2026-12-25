# Findel UI, texts, audio — round 3 notes

Branch: `findel-agy-ui2`. Only `pb/findel/ui/*.js`, `pb/findel/ui.css`, `pb/findel/i18n/*.js`, `pb/findel/audio/*.js`, and this notes file were changed.

## What was done

### 1. Strict visual pass from `_shots/` & report cap (`ui/report.js`, `ui/screens.js`, `ui/airport.js`, `ui/index.js`, `ui.css`)
Issues spotted in the current screenshots and fixed across phone portrait (`390x844`), iPad (`820x1180`, `1180x820`), desktop, light and dark themes:
- **Day report overflow (`findel_later.report3.png`, `findel_day.report.png`)**: Capped newly unlocked goals in `.fi-report-goals` to at most **5** (`MAX_REPORT_GOALS = 5`), followed by a compact summary row (`an nach {n} weider` / `and {n} more`, plus the combined remaining reward). Cleared pending toasts on entering `report` and suppressed duplicate `goal` toasts while `report` is open so dimmed toasts no longer stack behind the bottom of the card.
- **Star intro gap (`findel_day.day.png`)**: Adjusted `.fi-stars span` unlit color (`--fi-medal-off`) and `@keyframes fi-star` start opacity (`0.25`) so the star row never starts as a blank gap.
- **Challenge result card (`findel_extras.challenge-result.png`, `version2.jpg`)**: Moved `.fi-facts.plain > div` flex-column stacking cleanly into place (removing the duplicate trailing rule), moved `challenge.failText` below the boarding-pass ticket instead of cramping it under the stats, raised unlit medal contrast (`--fi-medal-off`), and flipped back-button arrows left (`icoCls: 'flip'`) on `challenge.list`, `pause.quit`, and `title.newNo`.
- **Practice & Challenges (`findel_extras.challenges.png`)**: Fixed `.fi-b.fi-ghost-btn` specificity so the Ghost toggle is a compact button instead of stretching across 65% of the row. Inverted the backwards card hierarchy: unlocked challenge cards are crisp elevated cards with a yellow left accent, while locked cards use a dashed paper surface at full opacity (`opacity: 1`) with readable muted text instead of washed-out `opacity: 0.56`.
- **Airport shop (`findel_day.airport.png`)**: Removed the forced `min-height: 100%` + `margin-top: auto` push that created a large empty band above `Nächsten Dag` on iPad portrait (kept sticky bottom positioning for scrolling). Stretched `.fi-overview` columns to equal height, raised contrast on locked shop cards (`opacity: 1` with muted icon/title), simplified contract fleet upgrade arrows to show only newly added types (`Propeller → +Klenge Jet`), and switched `.fi-tabs` on narrow phones (`<= 500px`) to a static 3×2 grid so all 6 tabs stay visible without clipping or stealing vertical scroll height.
- **Logbook (`findel_extras.logbook.png`)**: Stretched `.fi-log-cols` to equal height, removed faint `opacity: 0.48 / 0.62` on locked items and goals in favour of high-contrast dashed muted styling, and enforced a symmetric 2×4 stats grid on phones and 4×2 on iPad/desktop.
- **HUD, Day Start & Event sheet (`findel_later.event.png`, `findel_later.event-sheet.png`, `findel_later.daystart.png`, `lead-sheet.jpg`)**: Turned the floating `+€` gain popup into a solid green pill badge so it stays legible over rain and bright clouds; brightened dark-board secondary text (`#d2d4dc` / `#ebe7d8`) and bumped small mono labels (`11.5–12px`) and `--fi-muted` contrast in both light and dark modes; gave the flight number inside the event sheet a crisp badge.

### 2. Gentle one-time feature introductions (`ui/hints.js`, `ui/index.js`, `ui/screens.js`, `ui.css`, `i18n/*.js`)
- New pure module `ui/hints.js` (`HINTS_KEY = 'findel_hints_v1'`, `HINT_IDS`: `fly`, `events`, `shop`, `staff`, `special`, `challenges`, `logbook`) with strict validation on load and safe localStorage fallback.
- Triggers automatically once per feature when first encountered:
  - `fly`: first approaching plane with `canFly` (waits until Day 1 tutorial coach is hidden)
  - `events`: first event pin or event sheet
  - `shop`: first visit to the Airport screen
  - `staff`: first time unlocked staff is available in the Airport shop (after `shop` was seen) or on opening the Staff tab
  - `special`: first live special visitor plane in the HUD
  - `challenges`: first visit to Practice & Challenges
  - `logbook`: first visit to Logbook
- Renders one short, non-blocking bubble (`.fi-intro`) with icon, one sentence, and an `OK` button (also closes on `Escape`, screen change, or switching tips off). Never overlaps the Day 1 tutorial coach, event sheet, or plane want-pins (included in `measure()`'s `avoid` boxes).
- Added a **Tips** (`set.hints`) On/Off toggle in **Settings** (`ui/screens.js`), persisted in `findel_hints_v1`.

### 3. Offline audio rendering, analysis & balancing (`audio/*.js`)
Rendered all 28 SFX (including variants), 7 engine scenarios (close/mid/far, solo and 6× jets), 3 ambience states, and 60 s each of day and night music offline in Node (22 050 Hz, full biquad filters, envelopes, delay feedback loop, and bus gains).

**Problems found before tuning and fixed:**
- `audio/synth.js`: `noiseBuffer()` had unnormalized brown-noise peaks and a loop seam; `tone()`/`burst()` left `amp.gain.value` at `1` before future `setValueAtTime(0.0001, at)` and stopped at `0.0001` instead of `0`. Fixed with peak normalization (`<= 0.92`), 256-sample loop-seam crossfade, `amp.gain.value = 0` initialization, `>= 4 ms` attack floor, and linear ramp to `0` before `stop()`. `loopNoise()` now fades in cleanly (`0 -> gain` over 30 ms).
- `audio/sfx.js`: `error` (`9.3% > 3 kHz`) and `beep` (`14.8% > 3 kHz`) used raw unfiltered square waves; `coin`, `star(2)` (`10.1% > 3 kHz`), and `gate(8)` (`16.7% > 3 kHz`) had bell partials reaching 4.8–6.5 kHz; `bump` peaked at `-10.8 dB` (`-21.9 dB` RMS, ~9 dB louder than all other cues); `flap` (`-51.5 dB`, `51.3% > 3 kHz`) and `spoilers` (`-43.1 dB`) were too quiet/thin. Fixed by switching `error`/`beep` to triangle/sine, capping bell overtones below `2.8 kHz`, lowering `GATE_SCALE` and `coin`/`star` pitch ranges, softening `bump` (`-27.2 dB` RMS), and giving `flap`/`spoilers` fuller mid-band presence.
- `audio/index.js`: `rain` used an open `highpass` at 1400 Hz (`77.9% > 3 kHz`, `64.1% > 4.5 kHz` — harsh static hiss). Replaced with a warm `bandpass` at `1350 Hz, Q = 0.65` (`23.3% > 3 kHz`), lowered `air` bus slightly (`0.5 -> 0.45`), and gently lifted `musicBus` (`0.55 -> 0.68`) so music sits warmly around `-40 dB` RMS (~8–10 dB under SFX).
- `audio/mix.js` & `audio/engines.js`: In the far overview (`800 m`, `y = 520 m`), 6 jets previously summed to `-39.6 dB` RMS (louder than the music!), and jet whine climbed to 2200 Hz. Tightened distance falloff (`** 1.65`) with an altitude hush above `y = 180 m`, capped jet whine (`520..1280 Hz`) and hiss (`1450 Hz`), switched vehicle knock from square to triangle, and shortened engine stop time constant (`0.075 s`, `-70 dB` before `stop`).
- `audio/music.js`: Guarded Cycle 2 octave lift (`note <= 74`) and 3rd harmonic shimmer (`hz * 3 <= 2400 Hz`) so music stays velvety across multi-cycle sessions.

#### Offline audio balance table (after tuning, pre-limiter bus output)

| Sound / Source | Peak (dBFS) | Active RMS (dBFS) | Clips | Start jump | End jump | > 3 kHz | > 4.5 kHz |
|---|---:|---:|---:|---:|---:|---:|---:|
| `tap` | -19.7 | -31.8 | 0 | 0.0003 | 0.0000 | 0.3% | 0.1% |
| `back` | -20.9 | -33.0 | 0 | 0.0003 | 0.0000 | 0.3% | 0.1% |
| `flap` | -25.2 | -36.3 | 0 | 0.0177 | 0.0000 | 3.4% | 1.1% |
| `error` | -20.0 | -31.8 | 0 | 0.0004 | 0.0000 | 0.0% | 0.0% |
| `coin` | -20.8 | -31.9 | 0 | 0.0011 | 0.0000 | 1.4% | 0.2% |
| `buy` | -19.7 | -30.2 | 0 | 0.0004 | 0.0000 | 0.6% | 0.1% |
| `success` | -20.9 | -31.8 | 0 | 0.0005 | 0.0000 | 0.5% | 0.1% |
| `star(0)` | -16.0 | -28.4 | 0 | 0.0004 | 0.0000 | 0.3% | 0.0% |
| `star(2)` | -15.9 | -28.4 | 0 | 0.0009 | 0.0000 | 1.0% | 0.1% |
| `unlock` | -17.9 | -28.8 | 0 | 0.0004 | 0.0000 | 0.6% | 0.1% |
| `gong` | -18.0 | -29.1 | 0 | 0.0006 | 0.0000 | 0.3% | 0.0% |
| `touchdown` | -23.7 | -36.0 | 0 | 0.0001 | 0.0000 | 0.9% | 0.3% |
| `bump` | -16.7 | -27.2 | 0 | 0.0001 | 0.0000 | 0.0% | 0.0% |
| `reverse` | -20.7 | -36.5 | 0 | 0.0000 | 0.0000 | 0.4% | 0.1% |
| `goAround` | -20.5 | -31.7 | 0 | 0.0006 | 0.0000 | 0.1% | 0.0% |
| `beep` | -23.9 | -34.9 | 0 | 0.0005 | 0.0000 | 0.6% | 0.1% |
| `thunder` | -20.6 | -35.2 | 0 | 0.0000 | 0.0000 | 0.0% | 0.0% |
| `event` | -20.3 | -32.3 | 0 | 0.0008 | 0.0000 | 0.5% | 0.1% |
| `gear (down)` | -20.0 | -31.5 | 0 | 0.0000 | 0.0000 | 0.0% | 0.0% |
| `gear (up)` | -17.8 | -30.5 | 0 | 0.0000 | 0.0000 | 0.0% | 0.0% |
| `flaps` | -22.4 | -34.6 | 0 | 0.0060 | 0.0000 | 0.2% | 0.1% |
| `gate(0)` | -19.4 | -30.9 | 0 | 0.0003 | 0.0000 | 0.1% | 0.0% |
| `gate(8)` | -19.3 | -30.8 | 0 | 0.0011 | 0.0000 | 2.7% | 0.4% |
| `flare` | -18.7 | -30.1 | 0 | 0.0007 | 0.0000 | 0.8% | 0.1% |
| `spoilers` | -23.3 | -36.7 | 0 | 0.0007 | 0.0000 | 0.4% | 0.1% |
| `callout(100)` | -20.4 | -31.6 | 0 | 0.0012 | 0.0000 | 0.7% | 0.1% |
| `callout(50)` | -20.6 | -31.7 | 0 | 0.0016 | 0.0000 | 0.4% | 0.1% |
| `callout(10)` | -20.5 | -32.4 | 0 | 0.0011 | 0.0000 | 0.1% | 0.0% |
| `jet close (120 m)` | -22.9 | -34.4 | 0 | 0.0000 | 0.0000 | 0.8% | 0.2% |
| `jet mid (350 m)` | -38.3 | -49.5 | 0 | 0.0000 | 0.0000 | 0.7% | 0.2% |
| `jet far (800 m)` | -58.3 | -69.4 | 0 | 0.0000 | 0.0000 | 0.8% | 0.2% |
| `6× jet far (800 m)` | -53.9 | -64.7 | 0 | 0.0000 | 0.0000 | 0.5% | 0.1% |
| `prop close (120 m)` | -22.3 | -35.2 | 0 | 0.0000 | 0.0000 | 0.0% | 0.0% |
| `prop far (800 m)` | -inf | -inf | 0 | 0.0000 | 0.0000 | 0.0% | 0.0% |
| `vehicle close` | -35.1 | -40.3 | 0 | 0.0000 | 0.0000 | 0.0% | 0.0% |
| `ambience: calm wind` | -49.5 | -60.8 | 0 | 0.0000 | 0.0001 | 1.5% | 0.6% |
| `ambience: rain` | -30.6 | -41.9 | 0 | 0.0012 | 0.0052 | 23.3% | 10.7% |
| `ambience: storm` | -25.3 | -37.3 | 0 | 0.0018 | 0.0081 | 19.5% | 9.1% |
| `music day (60 s)` | -23.7 | -40.0 | 0 | 0.0002 | 0.0012 | 0.1% | 0.0% |
| `music night (60 s)` | -23.7 | -39.8 | 0 | 0.0000 | 0.0037 | 0.0% | 0.0% |

### 4. Luxembourgish text review (`i18n/lb.js`, `i18n/en.js`)

#### Changed Luxembourgish texts (old → new)
| Key | Old (`lb`) | New (`lb`) | Note / English kept in step |
|---|---|---|---|
| `day.weather` | `D'Wieder` | `Wieder` | Matches `set.weather` and `Arrivée`/`Depart` (no article) |
| `day.time` | `D'Dageszäit` | `Dageszäit` | Matches `set.time` |
| `tip.late` | `E puer Fliger waren ze spéit. Schéck d'Gefierer méi fréi.` | `E puer Fligere waren ze spéit. Schéck d'Gefierer méi fréi.` | Plural `Fligere` |
| `tip.goArounds` | `Looss d'Fligere méi fréi landen, da muss kee méi eng Ronn dréinen.` | `Looss d'Fligere méi fréi landen, da muss keen nach eng Ronn dréien.` | Fixed verb `dréien` (not `dréinen`) + Eifeler Regel `keen nach` |
| `tip.waiting` | `D'Fliger waarde laang. Tipp méi fréi op d'Knäpp.` | `D'Fligere waarde laang. Tipp méi fréi op d'Knäpp.` | Plural `Fligere` |
| `item.bags` | `Gepäckween` | `Gepäckwon` | Singular (matches `Tankcamion`, `Bus`, and `event.bagCart.text`) |
| `item.vehicle.text` | `Ee Gefier méi fir déi selwecht Aarbecht` | `Nach ee Gefier fir d'Aarbecht` | Simpler; EN: `One extra vehicle for the job` |
| `item.ils.text` | `Manner Ierger, wann een nach eng Ronn dréint` | `Manner Ierger, wann e Fliger nach eng Ronn dréit` | Fixed verb `dréit` + clearer subject (`e Fliger`) |
| `practice.chase` | `Vu hannen` | `Vun hannen` | Eifeler Regel before `h` |
| `practice.ghost` | `Geest-Fliger` | `Geescht-Fliger` | Luxembourgish spelling `Geescht` |
| `challenge.newBest` | `Däi beschte Resultat!` | `Däi bescht Resultat!` | Neuter `Resultat`; EN: `Your best result!` |
| `credits.text` | `E Spill iwwer de Fluchhafe vu Lëtzebuerg. All d'Fluchgesellschaften si erfonnt.` | `E Spill iwwer de Fluchhafe vu Lëtzebuerg. All d'Fluchgesellschafte sinn erfonnt.` | Eifeler Regel (`Fluchgesellschafte sinn erfonnt`) |
| `event.vip.escort` | `Mam roude Teppech` | `Mam rouden Teppech` | Eifeler Regel before `T` |
| `goal.threeStars.text` | `En Dag mat 3 Stären ofgeschloss.` | `En Dag mat 3 Stäre gepackt.` | Less formal/Germanic, Eifeler Regel `Stäre gepackt` |
| `goal.firstBuy.text` | `Däin éischt Stéck um Fluchhafe kaaft.` | `Eppes fir däi Fluchhafe kaaft.` | Simpler and warmer for kids |

#### Kept as-is / please check with a native speaker
- `item.stand.cargo` (`Cargo-Plaz {id}`)
- `item.tier.3` (`Gaten A`) and `item.tier.5` (`Gaten B a wäit Flich`) — `Gaten` vs `Gates`
- `item.apron` (`Chef fir d'Plazen`), `item.catering` (`Catering-Camion`)
- `want.push` (`Zréckdrécken`)
- `landing.vs` (`Vitess no ënnen`), `landing.aroundText` (`Keng Suerg: de Fliger dréit eng Ronn a kënnt erëm.`)
- `event.teddyBear.title` (`Verluerenen Teddy`) — `Verluerenen` vs `Verlueren`
- `goal.score6000.title` (`Rekordzuel`) vs EN `Record day`
- `goal.looksAll.text` (`All Schéinheet um Findel gebaut.`)

#### New Luxembourgish texts added in round 3 (please review)
- `report.goalsMore`: `an nach {n} weider`
- `set.hints`: `Tipps`
- `hint.ok`: `OK`
- `hint.fly`: `Mam Joystick kanns du dëse Fliger selwer landen.`
- `hint.events`: `Eng kleng Aufgab! Tipp drop fir ze hëllefen.`
- `hint.shop`: `Hei keefs du nei Plazen, Gefierer a méi fir däi Fluchhafen.`
- `hint.staff`: `Personal hëlleft dir automatesch bei de Fligeren.`
- `hint.special`: `E besonnesche Gaascht kënnt un! Kuck nom Stär.`
- `hint.challenges`: `Hei kanns du fräi üben oder Medailen an Erausfuerderunge gewannen.`
- `hint.logbook`: `Am Logbuch gesäis du all deng Rekorder, Fligeren an Ziler.`
- `airport.whatsNew`: `Wat hei nei ass`
- `tier.new.2`: `Éischt Jetten, Personal fir ze hëllefen a besonnesch Gäscht.`
- `tier.new.3`: `Gaten A mat Brécken, Wanterdéngscht an eng Terrass.`
- `tier.new.4`: `Cargo-Fligeren, nei Frachtplazen a Cargo-Gefierer.`
- `tier.new.5`: `Gaten B, grouss Jette fir wäit Flich an en neien Tuerm.`
- `tier.new.6`: `De grousse Jumbo mat 4 Motoren an de ganze Findel!`
- `tier.pic.jets`: `Jetten`
- `tier.pic.gatesA`: `Gate A`
- `tier.pic.gatesB`: `Gate B`
- `tier.pic.cargoStands`: `Cargo-Plazen`
- `tier.pic.bigCargo`: `Grouss Fracht`

### 5. Next-level "what is new here" preview with small drawn SVG pictures (`ui/icons.js`, `ui/shop.js`, `ui/airport.js`, `ui.css`, `i18n/*.js`)
- Added 6 bespoke 24×24 airport-pictogram SVGs in `ui/icons.js` (`pic_jet`, `pic_bridge`, `pic_cargo`, `pic_wide`, `pic_jumbo`, `pic_special`) in the existing `currentColor` silhouette style.
- Each next airport level (`2..6`) in `fi-tier-preview` now displays a dedicated **"Wat hei nei ass" / "What is new here"** block (`.fi-tier-new`) with a short kid-friendly line and 3 framed picture tiles (`.fi-tier-pics`).

## Tests run
- `node pb/findel/ui/harness-ui.mjs`: **passed** (`ui harness ok`), including new assertions for the 5-goal report cap + "and n more", all 7 one-time hints & settings toggle persistence, normalized `noiseBuffer` + far-view engine hush, and every next-level preview (`2..6`) `whatsNew` text + 3 valid SVG icons in both `lb` and `en`.
- `node --check pb/findel/ui/*.js pb/findel/audio/*.js pb/findel/i18n/*.js`: **passed**.
- Offline Node audio renderer across all 28 SFX, 7 engine scenarios, 3 ambience states, and 60 s day + 60 s night music: **0 clips**, balanced levels, clean start/end fades, far-view engines quiet (`-64.7 dB` RMS for 6 jets at 800 m).

## Needs a look on screen (no browser was started)
1. **Responsive screenshots** on phone portrait (`390x844`), iPad portrait (`820x1180`), iPad landscape (`1180x820`), and desktop in both light and dark themes:
   - Airport shop: 3×2 tab grid on phone, new "Wat hei nei ass" 3-picture row for levels 2–6, balanced overview cards, no empty bottom band on iPad portrait.
   - Day report with > 5 goals (`findel_later.report3` flow): 5 goals + "an nach N weider" row, no dimmed goal toasts underneath.
   - Practice & Challenges: compact Ghost toggle, unlocked vs locked card contrast, and `challengeResult` layout in WebKit & Chromium.
   - Logbook: equal column heights and readable locked chips/goals.
   - Gentle one-time intro bubbles (`.fi-intro`) across all 7 triggers + switching Tips off in Settings.
2. **Real-speaker / headphone listen** on iPad and desktop: verify rain bandpass warmth, `error`/`beep`/`flap`/`spoilers` feel, far-view engine hush vs music volume, and 60 s day/night music loop.
3. **Human Luxembourgish review** of the changed, kept, and new strings listed above (plus `lod.lu` spellcheck when online).
