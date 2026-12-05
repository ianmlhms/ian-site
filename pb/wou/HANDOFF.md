# Wou ass dat? — handoff (5 Dec 2026)

Luxembourg location game in the PixelBreak Arcade: real street pictures (Mapillary + Panoramax, CC BY-SA 4.0), look around, walk along the
road, drop a pin, score by distance. Page `pb/wou.html` (arcade id `wou`, `pixelbreak.html?g=wou`).

## Files
| what | where |
|---|---|
| page | `pb/wou.html` (import map by `scripts/game_importmap.py`) |
| flow + screens | `pb/wou/main.js` · viewer `viewer.js` (own three.js r160 panorama viewer) · maps `map.js` (Leaflet 1.9.4 + OSM tiles) · server calls `api.js` · texts `lang.js` (lb + en) · `sound.js` · `ui.css` |
| server | `scripts/wou-v1.sql` + `scripts/wou-mapillary-v1.sql` (both applied 5 Dec 2026, see `supabase/APPLIED.md`) |
| image proxy | `cloudflare/wou-img/` (Worker `wou-img`, https://wou-img.ianlu.workers.dev), tests `node --test test/worker.test.mjs` |
| location pipeline | `scripts/wou/curate.py` (Panoramax) + `scripts/wou/curate_mly.py` (Mapillary, the main source since 5 Dec) (+ `scripts/wou/sheets.mjs` for the contact sheets) |
| checks | flows `scripts/flows/wou.mjs` (`wou`, `wou-desktop`), live check `node scripts/wou/live_check.mjs`, look run `scripts/wou/shots.mjs` |
| private data (NOT in the repo) | `~/Library/CloudStorage/OneDrive-Mulheims/WouAssDat/`: `candidates.json`, `rejects.txt`, `sheets/`, `wou_locations.sql`, `secrets.env` (token keys + daily seed), `mapillary.env` (Mapillary client token), `mly_candidates.json`, `mly_rejects.txt`, `mly_sheets/`, `mly_locations.sql`, `pmx_roads.sql`, `retire_cycle_paths.sql` |

## Game design
* 5 rounds, max 5000 each. Points = 5000 within 50 m, else `5000 · exp(-d / 16.5 km)`: 1 km 4706 · 5 km 3693 · 20 km 1488 · 50 km 241.
  Computed only on the server (`wou_points`).
* Modes: **Lafen / Move** (default: arrows on the road, W/S or ↑/↓, double-tap in a direction, "back to start"; other sequences
  within 15 m show amber arrows = junctions), **Kucken / No move**, **Foto / NMPZ** (no pan, no zoom). Optional timer 30 s–3 min
  (server-checked, +4 s slack).
* **Dagesfuerderung** (daily): Move mode, no timer, the same five 360° places for everyone (deterministic from a Vault seed + the
  date, stored in `wou_daily` on first use, never a flat photo, not repeated within 25 days while the pool allows). Move because
  walking is the fun part and it makes the daily friendlier for the casual (mostly phone) players. One attempt per account and day
  (a started daily is resumed, never restarted); guests can play it once per browser but are not on the board.
* Boards: arcade board (🏆, `public.scores`) per mode — `wou` (Move), `wou-nomove`, `wou-nmpz` — best game per account,
  written by `wou_guess()`; the daily board is the game's own (`wou_daily_board`, top 10 + you).
* Layout: corner map on iPad/desktop (grows under the mouse, ⤢ keeps it big); on phones a "Kaart" button opens a bottom sheet
  (portrait) or side sheet (landscape). The panorama canvas and the map are separate elements: their touches never fight.
* Pictures: Panoramax "sd" (2048 px, 150–520 KB) first; after ~0.65 s of looking at a 360, the visible 720 px tiles of the full
  picture are drawn into a 4096 px canvas (sharper). Next/previous frames are preloaded so a step is instant.

## Anti-cheat
* `wou_locations` (+ games, rounds, daily) are closed tables: RLS on, no policy, no grants. Only SECURITY DEFINER RPCs read them.
  The list is not in the public repo.
* The client never sees an image id, a Panoramax URL or a coordinate during a round: `wou_round()` returns an opaque token =
  base64url(iv | AES-256-CBC(json) | HMAC-SHA256[0:16]) made with pgcrypto; keys in Supabase Vault (`wou_token_key`,
  `wou_mac_key`) and as Worker secrets (`WOU_TOKEN_KEY`, `WOU_MAC_KEY`, same values; copy in `WouAssDat/secrets.env`).
* The Worker decrypts, fetches from the Panoramax instance, strips JPEG APP1 (EXIF/XMP), APP13, COM, APP2 except ICC, and
  everything after the first EOI. Walking: `/n/<token>` returns the frame heading and NEW tokens for next/prev (+ junctions) with
  a bearing/distance only; frames more than 3 km from the round start get no token. Tokens expire after 3 h. CORS only for ian.lu.
* Rounds are handed out one at a time; a guess needs ≥ 1.5 s; a timer game is checked server-side; `wou_start` limits: 6/min and
  80/h per player, 1500/h for all guests together. Today's daily places never appear in normal games that day.
* Trigger `wou_scores_server_only`: rows for `wou`/`wou-*` written by the API roles (the hub's normal client score upsert, or a
  hand-made REST call) are dropped silently. Verified 5 Dec: an authenticated insert writes 0 rows; a signed-in game writes its
  board row (both in rolled-back transactions).
* Known limit: someone who plays very many games can collect picture → answer pairs and match the daily later (any game of this
  kind has this). The guest cap and "daily places not in normal games that day" slow it down; more locations make it worse to do.
  The answer area of a 360 can sometimes be guessed from the photographer's name after the round (shown only after the guess).

## Locations, first round (330 Panoramax on 5 Dec 2026: 98 × 360°, 232 flat; 63 of 100 communes) — see the Mapillary section for the current list
360° Panoramax coverage in Luxembourg is thin (≈22 k frames in 26 communes, mostly cycle paths by a few people), so flat
dashcam/phone sequences fill the rest of the country. Every pick has ≥ 20 frames of the same sequence on each side (15 for flat),
no gap > 35 m, daylight (8–18 h), not within 60 m of a motorway/trunk or 25 m of a tunnel (Overpass), spread over communes.
Contact sheets were checked by eye; 47 rejected (dark, glare, wiper/mirror, people close-up, featureless forest, private yard).

To add or refresh locations:
```sh
python3 scripts/wou/curate.py harvest      # 360s, adaptive grid (cache in ~/Library/Caches/wou-work)
python3 scripts/wou/curate.py flat          # flat sequences; WOU_FLAT_OFFSET=0.5 for a second, shifted pass
python3 scripts/wou/curate.py osm           # motorways/trunks/tunnels (Overpass mirrors)
python3 scripts/wou/curate.py select        # -> WouAssDat/candidates.json
python3 scripts/wou/curate.py sheets && BROWSER_POOL=light python3 ~/Library/Caches/browser-slot.py node scripts/wou/sheets.mjs
#   look at WouAssDat/sheets/sheet-NN.jpg, put bad numbers in WouAssDat/rejects.txt
python3 scripts/wou/curate.py export        # -> WouAssDat/wou_locations.sql (on conflict do nothing: only new ones are added)
cd /Users/Ian/work/ian-site && supabase db query --linked -f ~/Library/CloudStorage/OneDrive-Mulheims/WouAssDat/wou_locations.sql
```
Note: a new `select` re-numbers candidates, so redo the sheets + rejects before the export. To retire a bad place:
`update public.wou_locations set active = false where id = …` (never delete: rounds reference it).

## Deploy the Worker
```sh
cd cloudflare/wou-img
# token: ~/.config/cloudflare/api.env (CLOUDFLARE_API_TOKEN), account 138a23df534145202c94e3b39b1fdfcd
CLOUDFLARE_ACCOUNT_ID=138a23df534145202c94e3b39b1fdfcd npx wrangler@4.168.0 deploy
npx wrangler@4.168.0 secret put WOU_TOKEN_KEY   # value from WouAssDat/secrets.env (only needed once / after a key change)
```
Key rotation: new values in Vault (`vault.update_secret`) AND the Worker secrets at the same time; running rounds then fail once
(the player gets "picture did not load" and the next round works).

## Mapillary: real streets (5 Dec 2026, second round)
Ian: "I think it's only bike tracks" (84 of the 98 Panoramax 360s were one cyclist). Mapillary is now the main source.

**Places (active on 5 Dec 2026): 732 in 91 of 100 communes** — Mapillary 467 (280 × 360°, 187 flat), Panoramax 265 (43 × 360°,
222 flat). 360°: 323, flat: 409 (360s still come up about twice as often per game). On a path/track/cycleway by the OSM tag: 5
(0.7 %); the city has ~54 (7 %). Missing communes: Boulaide, Ell, Groussbus-Wal, Manternach, Mertzig, Préizerdaul, Vallée de
l'Ernz, Vichten (no walkable Mapillary there). **Daily-eligible (`daily_ok`): 218** Mapillary 360s on a real street
(primary…residential/pedestrian) within 900 m of a village/town centre, 2020+, quality ≥ 0.7; the daily uses only those while
there are ≥ 30 (else any 360 as before).
* Panoramax: rows kept, never deleted; switched off (`active = false`): 29 path/track/forest ones beyond a 5 % path cap, then all
  54 Pivertd 360s whose nearest OSM way is a cycle path/path/track (nearer than any street), plus 22 Mapillary pictures of
  cyclists on cycle paths next to the road (same strict test) and one green path seen in the round sheet.
* Every Panoramax row has `road` (nearest OSM highway) now.

**Pipeline** `scripts/wou/curate_mly.py` (imports the commune/region helpers of `curate.py`; outputs only in WouAssDat):
```sh
python3 scripts/wou/curate_mly.py harvest    # every 360 in LU via the Graph API (bbox grid, splits on the 2000 cap / HTTP 500)
python3 scripts/wou/curate_mly.py flat       # flat pictures in a 1 km grid where no walkable 360 is within 600 m
python3 scripts/wou/curate_mly.py osm        # roads + places from Geofabrik's daily GeoPackage (Overpass timed out on 5 Dec)
python3 scripts/wou/curate_mly.py select     # -> WouAssDat/mly_candidates.json (renumbers! redo sheets + rejects after it)
python3 scripts/wou/curate_mly.py sheets && WOU_SHEETS=mly_sheets BROWSER_POOL=light python3 ~/Library/Caches/browser-slot.py node scripts/wou/sheets.mjs
#   LOOK at WouAssDat/mly_sheets/sheet-NN.jpg, bad numbers into WouAssDat/mly_rejects.txt (mly_not_daily.txt: keep, but not daily)
python3 scripts/wou/curate_mly.py export     # -> WouAssDat/mly_locations.sql (on conflict do nothing)
WOU_MAX_PATH_SHARE=0.05 python3 scripts/wou/curate_mly.py panoramax   # -> WouAssDat/pmx_roads.sql (road tags + retire paths)
cd /Users/Ian/work/ian-site && supabase db query --linked -f ~/Library/CloudStorage/OneDrive-Mulheims/WouAssDat/mly_locations.sql
```
Rules: 360 first (≥ 20 frames and ≥ 120 m of the same unbroken sequence each way; flat: 10 frames / 50 m inside the harvested box,
the Worker walks the whole sequence), daylight 8–18 h, quality ≥ 0.5 (flat 0.6, landscape ≥ 1600 px, 50–110° lens), 2018+ for
flat, not within 60 m of a motorway/trunk or 25 m of a tunnel, road weight (street 1.0 … service 0.55, path 0.3), villages first
(distance to the OSM place node), commune quota ~ population^0.65 (city 8 %), 350 m apart (city 160 m, big towns 245 m), ≤ 1/4 of a
commune's quota per photographer. 628 candidates looked at by eye, 138 rejected (drops/fog on the lens, tilted/overexposed,
cyclists/people close, forest/field tracks, the "360 Everywhere" watermark band on tracks, Vergilz' big yellow dashboard toy,
side mirror, motorway area).
The road test: the nearest street within 12 m wins over a footway/cycleway next to it, unless the path is > 3 m nearer and the
street > 6 m away (pavements and cycle lanes are separate OSM ways in Luxembourg). That still let cyclists' pictures on cycle paths
beside a road through; the stricter test (nearest way overall is a path) was then applied to the cyclists (padididejurbise, pivert,
Pivertd, Tour_Konzept_eG, drakewla, Mizuna) only — for cars it flags pavements.

**Server** `scripts/wou-mapillary-v1.sql` (applied): new columns `source` (panoramax | mapillary), `ext_id` (Mapillary image id),
`ext_seq` (sequence), `road`, `daily_ok`, `quality`; `image_id`/`collection_id` of a Mapillary row = md5 uuid of its ids,
`instance` = https://www.mapillary.com. `wou_round` adds `source` (credit line only); `wou_guess`/`wou_summary` add `source` +
`link` (the picture's Mapillary page, only after the guess). Mapillary token payload: `{s:'m', i, c, a, o, m, p, e}` (no `h`).

**Worker**: secret `MLY_TOKEN` (Ian's Mapillary *client* token, from `WouAssDat/mapillary.env`; set with `wrangler secret put
MLY_TOKEN`, never in the repo or the browser). `/i/<tok>/sd` asks the Graph API for a fresh `thumb_2048_url` (signed, expires —
the URL is never stored or sent, only the cleaned bytes), falls back to `thumb_1024_url` above 1.45 MB; host must be *.fbcdn.net /
*.mapillary.com. No tiles for Mapillary (so no sharper zoom: 2048 px only). `/n/<tok>`: `image_ids?sequence_id=` (cached per
isolate) → next/prev = first frame ≥ 6 m away (a 360 camera can shoot every metre); junctions = frames of other 360 sequences
4–25 m away (≤ 2 directions each, newest sequences first, 4 max); a `view` bearing along the sequence for both sources (the viewer
starts looking along the road: several Mapillary cameras are mounted sideways). ~4 Graph calls per walk answer, well within
Mapillary's limits (entity 60 k/min, search 10 k/min).

**Credits** (Mapillary terms §11: logo + link back): during a round the neutral line "Biller: [logo] Mapillary · CC BY-SA 4.0"
with a link to mapillary.com only; after the guess the creator, the month and a link to the picture's Mapillary page. The logo is
Mapillary's own favicon (`pb/wou/mapillary.webp`). Panoramax rounds keep their old credit.

**Cloudflare requests**: a 5-round Move game with two steps in round 1 = 38 Worker requests (19 pictures + 19 walk answers; no tiles
for Mapillary); ~45–95 when lingering on Panoramax 360s (tiles) or walking a lot. Unchanged order of magnitude.

**Checks**: Worker unit tests 13/13; flows `wou` + `wou-desktop` (mock server now mixes Mapillary + Panoramax rounds: logo credit,
no tiles, the picture page only after the guess, no Mapillary id/sequence in the page before the guess) pass in Chromium + WebKit;
`node scripts/wou/live_check.mjs` plays until it has seen both sources (walk, junction when one comes up, no id / coordinate /
fbcdn link / EXIF before the guess); `scripts/wou/shots.mjs` saves every round + `/Users/Ian/work/geo-shots/mapillary-sheet.jpg`.

**Weak / open**: about half of the 360 rounds are country roads between villages (most Mapillary 360s in LU are 3 motorbike/car
riders on N-roads: andreymaznyak, tumblecow, padididejurbise); andreymaznyak's pictures show the rider's helmet, tumblecow's the
black car roof. Flat pictures are phone/dashcam shots (sergcatalan, Vergilz' small yellow toy at the left edge on some). No tiles →
Mapillary 360s stay at 2048 px. Not tried on a real iPhone/iPad or the school filter (the pictures still come from *.workers.dev).
Mapillary's terms do not name games; credit + logo + link are shown as §11 asks.

## Not tested / weak spots
* Not tested on a real iPhone/iPad (only Playwright WebKit + Chromium with touch emulation), and not on the school iPad web
  filter: the proxy is on `*.workers.dev` (like the visitor counter) — if the filter blocks it, the pictures will not load there.
* Workers free plan: 100 k requests/day shared with `ian-count` and `ianlu-inbox`; a game is ~15–40 requests (more when walking a lot
  and looking long at 360s: tiles). Cloudflare's cache does not work on workers.dev, so every picture is fetched from Panoramax.
* Flat dashcam frames show the car bonnet and are harder than 360s; Stad has only 12 places, Minett 22.
* Some 360s are on cycle paths/forest tracks (that is where the 360 cameras went): hard rounds.
* The daily pool is 98 × 360°: after ~19 days places repeat sooner than the 25-day rule wants (the function then allows repeats).
* Multiplayer duels (later): the arcade's realtime relay (`PB.net`, `pbn_<game>_<code>` channels) could carry two players in the same
  game: both call `wou_start` for a shared seed (needs a `wou_start_duel(code)` that gives both the same five ids) and broadcast their
  guesses; the server still scores each guess. Not built.
