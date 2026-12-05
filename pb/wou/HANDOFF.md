# Wou ass dat? — handoff (5 Dec 2026)

Luxembourg location game in the PixelBreak Arcade: real street pictures (Panoramax, CC BY-SA 4.0), look around, walk along the
road, drop a pin, score by distance. Page `pb/wou.html` (arcade id `wou`, `pixelbreak.html?g=wou`).

## Files
| what | where |
|---|---|
| page | `pb/wou.html` (import map by `scripts/game_importmap.py`) |
| flow + screens | `pb/wou/main.js` · viewer `viewer.js` (own three.js r160 panorama viewer) · maps `map.js` (Leaflet 1.9.4 + OSM tiles) · server calls `api.js` · texts `lang.js` (lb + en) · `sound.js` · `ui.css` |
| server | `scripts/wou-v1.sql` (applied 5 Dec 2026, see `supabase/APPLIED.md`) |
| image proxy | `cloudflare/wou-img/` (Worker `wou-img`, https://wou-img.ianlu.workers.dev), tests `node --test test/worker.test.mjs` |
| location pipeline | `scripts/wou/curate.py` (+ `scripts/wou/sheets.mjs` for the contact sheets) |
| checks | flows `scripts/flows/wou.mjs` (`wou`, `wou-desktop`), live check `node scripts/wou/live_check.mjs`, look run `scripts/wou/shots.mjs` |
| private data (NOT in the repo) | `~/Library/CloudStorage/OneDrive-Mulheims/WouAssDat/`: `candidates.json`, `rejects.txt`, `sheets/`, `wou_locations.sql`, `secrets.env` (token keys + daily seed) |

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

## Locations (330 on 5 Dec 2026: 98 × 360°, 232 flat; 63 of 100 communes)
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

## Mapillary later (optional)
The viewer only needs: a token → a JPEG, and `/n/<token>` → heading + neighbour tokens. A Mapillary source would be a second
branch in the Worker (`src` field in the token payload) plus a `source` column in `wou_locations`. Ian would need a client token:
mapillary.com/dashboard/developers → register an application → copy the client token (`MLY|…`) → `wrangler secret put MLY_TOKEN`.
Mapillary images are CC BY-SA 4.0 too (attribution "Mapillary").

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
