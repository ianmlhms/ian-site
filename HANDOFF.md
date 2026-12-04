# ian.lu — Project Handoff

Personal site + web apps for Ian Mulheims. Static front-end (HTML/CSS/vanilla JS),
backed by **Supabase** for accounts, data and realtime. No build step.

_Last updated: 20 July 2026._

---

## 1. Where everything lives

| Thing | Location |
|---|---|
| **Working repo** | `~/OneDrive - Mulheims/website` (= `/Users/ian/Library/CloudStorage/OneDrive-Mulheims/website`). It's a git repo synced via OneDrive. |
| **GitHub** | `https://github.com/ianmlhms/ian-site` (public). `gh` authed as **ianmlhms**. Push needs `gh auth setup-git`. Pushing workflow files needs the `workflow` scope. |
| **Live site** | **https://ian.lu** (EuroDNS **Plesk** hosting, server IP `185.11.137.140`) — valid Let's Encrypt SSL, HTTP→HTTPS redirect on. |
| **Stale mirror** | `https://ianmlhms.github.io/ian-site/` still exists but is **no longer updated** — `pages.yml` was removed 6 Jul 2026. Plesk is the only deploy target. |
| **Registrar** | EuroDNS. **DNS is hosted at Microsoft 365** (nameservers `*.bdm.microsoftonline.com`). The website A record (`@` + `www`) points to the Plesk IP; **email/MX stays on Outlook — never touch it**. |

## 2. Deploy (how changes go live)

Every `git push` to `main` triggers **one** deploy automatically (the GitHub Pages mirror was dropped 6 Jul 2026):
- **Plesk via FTP** — GitHub Actions `.github/workflows/deploy.yml` uses **lftp FTPS**
   (certificate chain verified; hostname check off because the cert names the Plesk host).
- **Incremental since 23 Sep 2026: ~1–2 min instead of 7–11.** The live commit is recorded in
   `httpdocs/.deploy-sha`; each run uploads only `git diff <live>..HEAD` (+ `rm -f` for deleted
   files) and writes the marker **last**. With no usable marker it diffs from the **last
   successful run** of the workflow. A full `mirror -R --delete` only happens when neither
   exists, or on demand: *Actions → Deploy → Run workflow → full = true* (use it if a file was
   ever changed on the server by hand — incremental mode can't see that).
- Why it was slow before: a fresh checkout stamps every file "now", so `mirror` re-sent all
  ~1,970 files on every push, deleting each one just before replacing it.
- The workflow needs `fetch-depth: 0` and `permissions: actions: read` — keep both.

Standard loop:
```sh
cd "~/OneDrive - Mulheims/website"
git pull --rebase --autostash    # other sessions/machines may have pushed (the Mini's dashboard publisher is off since the brix move)
# edit files…
git add -A && git commit -m "…" && git push
```
Then watch the run:
```sh
gh run list --repo ianmlhms/ian-site --workflow "Deploy to ian.lu (Plesk FTP)" --limit 1
```

**Repo secrets** (Settings → Secrets → Actions): `FTP_SERVER` = `185.11.137.140`,
`FTP_USERNAME` = `ftp-zlssfj7utm6y`, `FTP_PASSWORD` (rotated Jul 2026 after the setup-time
exposure — done ✓). `deploy.yml` has a `plesk-deploy` concurrency group so two pushes can't
run parallel FTP mirrors (that race once broke a deploy).

### Pre-deploy check: `node scripts/site_test.mjs` (run it before every push)
Loads **every page** (root `*.html` + `pb/*.html`, minus the skip list shared with
`check_overlap.mjs`) in headless Chrome at **iPad portrait 820×1180**, light + dark, signed out,
and fails on anything **new**: uncaught JS errors / `console.error` (network failures are
ignored — off-site calls are refused on purpose, see `scripts/audit/net.mjs`), horizontal
overflow, and the `check_overlap` probes (offscreen, collision, clipped, contrast, hit-target).
"New" = worse than `scripts/audit/site_test_baseline.json` (known errors + per-theme layout counts).
~2 min for all 99 pages; no npm, just Node + Chrome over CDP (`scripts/audit/{cdp,probe,net}.mjs`).
- `--pages a.html,pb/snake.html` limits it; `--shots DIR` saves `<page>.<theme>.png` per page/theme;
  `--details` also lists the known findings; `--write-baseline` accepts the current state
  (refused if any page failed to load — `BROKEN` always fails the run).
- After a real fix, run `--write-baseline` so the lower counts become the new floor; commit the file.
- Page dialogs (`prompt()` in `color.html`) are auto-cancelled — an open dialog would hang the page.
- `check_overlap.mjs` (390/1280px, root pages only) still exists for phone/desktop widths.

### Flow tests + videos: `node scripts/flows/run_all.mjs` (next to `site_test`)
Plain-Playwright user flows at iPad 820×1180 against a local server with **all Supabase mocked**
(REST `/rest/v1`, auth, `/functions/v1`, and the Realtime WebSocket incl. a fake second player) — never a real
account. Flows: `messenger-new-group` (name search «emm» → pick 2 → create), `messenger-add-member` (＋ button on an
existing group; members are hidden from suggestions), `friends-add` («emm» → tap → request), `slf-round`
(Stadt-Land-Fluss: a single-letter answer scores 0, shared word 5, unique 10), `arcade-pad` (Solitaire has no D-pad;
Snake shows it on touch and hides it after a key press, remembered across reloads). Each asserts its result and records
`<flow>.webm` (to `$FLOW_VIDEO_DIR`, default the overnight `videos/` folder, else a temp dir). `run_all.mjs foo` runs
flows whose name contains `foo`; `FLOW_SHOTS_DIR=/tmp/x` also saves step screenshots; each flow also runs alone
(`node scripts/flows/slf_round.mjs`). Playwright isn't a repo dependency — it's found via `$PLAYWRIGHT_DIR`, a normal
`playwright` import, or the global playwright-cli install; shared mock code is `scripts/flows/lib.mjs`
(`createBackend` handlers per rpc/table, `mockRealtime` presence/broadcast hooks). Add a flow = new file exporting
`flow` + one line in `run_all.mjs`.

### Improvement pass, 15 Nov 2026 (what changed in the plumbing)
- **`site_test.mjs` themes:** it now also sets `gt-theme` and emulates `prefers-color-scheme`, so the light run is really
  light and the dark run really dark on Gitter pages (before, both followed the host Mac's appearance).
- **`scripts/perf_pages.mjs`:** load numbers for home / messenger / friends / grades / arcade (iPad size, CPU ×4, every
  Supabase answer delayed, backend mocked). `--root <other checkout>` measures another version to compare with.
- **`scripts/check_catalog.mjs`:** checks the Gitter home page: every `data-app` link is in `apps-catalog.js`, every catalog
  page exists, and what the home page shows only to Ian (`data-gate="ian"`) is `admin: true` in the catalog.
- **`auth.js` `client()` no longer waits for `upsert_profile`** (it was one extra round-trip before every page's content);
  a successful call is remembered per account per day (`localStorage.profileEnsured`). Pages must not call
  `upsert_profile` themselves. `class-gate.js` remembers a good answer for the day too (`classGateOk`).
- **Messenger / Friends boot:** the page frame shows at once for a stored session, and admin ids, the visibility
  restriction and the lists load side by side. Messenger loads the **newest** 300 messages (it loaded the oldest 300).
- **Grades / Stonneplang sync:** an edit whose cloud save failed is marked (`gc_dirty_<sheet>` / `tt_dirty` = user id);
  while the mark is set the local copy wins on load and is sent again. Never overwrite local data from the cloud
  without checking the mark.
- **`sw.js`:** pages with a stored copy fall back to it when the network hangs > 4 s; files without `?v=` that are not
  code (icon sprite, fonts, images) are served from the cache and refreshed in the background; ranged requests bypass
  the worker. Versioned JS/CSS stay cache-first, `/pb/` and `/demo` stay network-first.

### Shared look: `site-ui.css`
The home-page design (tokens, header, title, card, tile, button, input) lived in `site-ui.css` (removed 4 Dec 2026 as unreferenced; see git history); usage note at the top of the file. Opt in with `class="ui"` on `<body>` + `ui-*` classes. Only `index.html` uses it so far; other pages get it page by page. Bump `?v=` when it changes.

### ⚠️ Cache-busting (read this!)
Plesk serves assets with `cache-control: max-age=600` (10 min), and the service worker
serves **versioned** JS/CSS **cache-first** — a changed file behind an unchanged `?v=` stays
stale for returning visitors indefinitely. That includes files that only *import* a changed
module: bump the importer too, all the way up the chain. A normal reload
does **not** refetch JS — so after changing a `.js` file, **bump its `?v=N`** in the `<script>`
tags that reference it (e.g. `messenger.js?v=4`), or the user keeps the old cached version.
Exception: Ski Alpen, Tower Defense, MTB, Schueberfouer (+ old park.html) (`pb/ski/`, `pb/towerdefense/`, `pb/mtb/`, `pb/fouer/`, `pb/park/`) are versioned by content hash in a generated
import map: run `python3 scripts/game_importmap.py` after every change **and every merge / rebase** (`check_site.py` fails otherwise).
"Nothing changed after reload" = stale cache, not a bug. To test instantly: a **private window**.
Current versions (23 Sep 2026): `theme.js?v=21`, `auth.js?v=16`, `i18n-dict.js?v=35` (same on ALL
pages — keep it unified), `i18n.js?v=3`, `messenger.js?v=34`, `friends.js?v=30`,
`pixelbreak-records.js?v=16`, `admin.js?v=19`, `factory-auth.js?v=17`, `notify.js?v=12`,
`notify-ambient.js?v=12`, `class-gate.js?v=13`, `rtc-ring.js?v=12`, `game-common.js?v=3`.
Don't trust this list — `grep -o 'NAME.js?v=[0-9]*'` is the truth.
`supabase-js` is **pinned** to `2.117.1` with an SRI hash on every page; to upgrade, change
the version and recompute `sha384` of `dist/umd/supabase.js` (never hash the bare `@2` URL —
jsdelivr rewrites it).
(`sw.js` is registered, not query-versioned — it updates on its own SW lifecycle).

## 3. Supabase

- Project URL: `https://lvksqmgfwkfbblfsozfk.supabase.co`
- **Publishable (anon) key** lives in `pixelbreak-config.js` (public-safe; RLS protects data).
- **Admin** = the account with email `konto@ian.lu` (row in `app_admins`; `is_admin()` checks the JWT email).
- **Service-role key** (secret) is set only on the **Mac mini** for the dashboard publisher — never in the repo.
- Email confirmation is **ON** by default for signups.
- **TURN credentials are authenticated** (20 Jul security audit): the `turn` Edge Function now validates a real Supabase user JWT before minting Metered relay credentials; `call.html` passes its signed-in session token. Anonymous callers receive 401. Deploy this function with `--no-verify-jwt` so its own explicit authentication code handles the token consistently.

All SQL lives in `scripts/` and **has been run** in the Supabase SQL editor (run new migrations there manually):
`supabase-setup.sql` (scores) · `messenger-setup.sql` / `-v2` / `-v3` / **`-v4`** · `dashboard-private-setup.sql`
· `admin-users-setup.sql` · `grades-sync-setup.sql` · `social-games-setup.sql` · `social-fix.sql`.
⚠️ **`messenger-setup-v4.sql` must be run** (replies, read-state, push tables) — see §8.
⚠️ **`messenger-setup-v5.sql` must be run** (read receipts: chat_reads shared-select policy + realtime).
⚠️ **`messenger-setup-v6.sql` must be run** (emoji reactions table + realtime; `messages.edited_at` + update policy).
⚠️ **`wordle-setup.sql` must be run** (Wordle public leaderboard: `wordle_results` + RPCs). [run ✓]
⚠️ **`rankings-setup.sql` must be run** (cross-game rankings: `game_results` + `record_match`/`game_leaderboard`). [run ✓]
⚠️ **`homework-setup.sql`** (WebUntis homework table) + deploy `webuntis-sync` Edge Function — see `scripts/WEBUNTIS-SETUP.md`.
⚠️ **`hotel-setup.sql`** (private Hotel-Simulator cloud saves: `hotel_saves` + owner-only RLS). [run ✓]
⚠️ **`game-saves-v1.sql`** (PixelBreak cross-device game-state saves). [run ✓]
⚠️ **`security-hardening-v1.sql`** (RLS lockdown: group_members insert via RPCs only, chat-media
   scoped reads, kart_sessions locked, server-derived usernames, notify fail-closed pairing). [run ✓ Jul 2026, verified]
⚠️ **`features-v1.sql`** (feedback box, class polls, exams, profile avatars — Jul 2026).
   [run ✓ 5 Jul 2026 — verified live: polls/poll_votes/exams/feedback tables +
   `poll_results_all()` RPC + `profiles.avatar` column all present]
✅ **`study-buddy-v1.sql`** (AI tutor daily-usage cap: `ai_usage` + `ai_usage_bump()` RPC — Jul 2026).
   [run ✓; `study-buddy` Edge Function deployed ✓. **Per-request model routing** (`pickModel()`):
   Ian (`konto@ian.lu` only) → Claude Sonnet 4.6 (no cap); everyone else (incl. test acct
   `ian@ian.lu`) msgs 1–10/day →
   Claude Haiku 4.5, msgs 11+/day → Gemini 2.5 Flash-Lite (best budget LB; GPT-5 nano's LB was
   garbled so it's not routed to). Keys set: `ANTHROPIC_API_KEY` + `GEMINI_API_KEY` (+ optional
   `OPENAI_API_KEY`). See `scripts/STUDY-BUDDY-SETUP.md`.]
⚠️ **`study-buddy-conversations-v1.sql`** (saved chats: `buddy_conversations`, owner-only RLS,
   14-day pg_cron purge — Jul 2026). [PENDING run. Page persists/resumes conversations + a
   read filter hides >14d even if pg_cron isn't enabled. buddy.html also now does multi-image
   upload in every mode + a redesigned mode picker.]

Key tables: `profiles` (auto-created per user via `handle_new_user` trigger), `scores`,
`groups`/`group_members`/`messages`, `dashboard_state` (admin-only), `app_admins`,
`grade_sheets`, `friendships`, `game_invites`. Most access is via `SECURITY DEFINER` RPCs
(`is_admin`, `my_chats`, `start_dm`, `add_friend`, `directory`, `invite_game`, `admin_*`, …).
Realtime publication includes `messages`, `game_invites`, `group_members`.

## 4. Pages / features

| Page | Files | What it is |
|---|---|---|
| **Home** | `index.html`, `home.css`, `home.js`, `studio-allow.js`, `assets/fonts/` | **"Gitter" redesign (6 Nov 2026)**: one hairline grid, sharp corners, paper #f6f6f3 / ink #16171a / ONE green #1f7a4d, self-hosted Geist + Geist Mono (OFL, `assets/fonts/`), inline Phosphor SVG sprite, **light only** (theme tokens pinned on `body.gt`, no 🎨 picker here, no Halloween layer). Rows: header · greeting + wordmark + live clock (visitor: "gratis Kont" → sign-in; member: "Mäi Profil") · search button (presses the ⌘K quick-open) + quick links · category index (columns with nothing visible drop out, the rest share the width) · Admin row (Ian) · Arcade: see **"Home page: every game"** below · compact about (visitors). **Visibility** in `home.js`: Noten/Messenger/Frënn/Bus public ("Kont" tag signed out); Tester = `profiles.class` 4C6; PPT/Word = `studio-allow.js` (the same list ppt-app.js/doc-app.js enforce); Hotel, Mäin Dashboard (me.html → links traffic.html), Admin row = `is_admin()`; KartTracker = Ian or `isKartAccount()` (kart accounts are redirected off index by auth.js, so in practice Ian). Gate answers are cached per user in `localStorage.homeGates` (UI only). Removed from the homepage (pages stay online): Hausaufgaben, Study Buddy, Lännervergläich, SkyLens, Sue, Wanderkaart/Geoportal tiles (still linked from the about text + footer trails links), favourites/edit mode. Flow: `scripts/flows/home_page.mjs` (visitor / member / Ian, screenshots with `HOME_SHOTS_DIR`). |
| **PixelBreak** | `pixelbreak.html`, `pb/*.html` (31 games), `pixelbreak-records.js`, `pixelbreak-config.js`, `pixelbreak.webmanifest` | Hub + 31 single-player games as separate files in `pb/` (fetched into a sandboxed iframe srcdoc; `robots.txt` disallows `/pb/`). **Per-game URLs** `?g=<id>` (pushState + dynamic title/canonical/meta-description; all 31 in sitemap.xml). Accounts, high scores, cloud game-saves, PB.net multiplayer relay. **Install-as-app** button (`beforeinstallprompt`; iOS hint toast). **Feedback box** (💬 FAB → `feedback` table). **Sound+haptics shim** injected into every game by `PB.instrument` (score-up blip + vibration, running-counter suppression, 🔊/🔇 in game bar, localStorage `pb_muted`). Chill Drive is a true-3D three.js game (see pb/chill-drive.html). Word Scramble + Typing have 🇱🇺 LB toggles. |
| **Study Buddy** | `buddy.html`, `supabase/functions/study-buddy`, `scripts/study-buddy-v1.sql` | **AI homework tutor** (Claude Haiku 4.5 via Edge Function). Sign-in gated; 5 modes picked up front: ask/explain · flashcards · quiz-me · language help · **scan & solve** (photo of a homework page → full worked answer, vision). Subject picker. Per-user **daily cap** (`DAILY_LIMIT=40`, `ai_usage` + `ai_usage_bump()`), hard spend cap set in the Anthropic console. System prompt = `BASE`+`MODES` in `index.ts`. Setup: `scripts/STUDY-BUDDY-SETUP.md`. Phase 2 (not built): schoolbook RAG via pgvector. |
| **Moien** | `moien.html`, `supabase/functions/transport` | **Luxembourg day companion.** LB greeting + live clock/date, **weather** via Open-Meteo (no key, live now), and **live public-transport departures** via the `transport` Edge Function (proxies the Verkéiersbond/HAFAS `departureBoard`+`location.name`). Transport is **LIVE** — `TRANSPORT_API_KEY` is set and verified (4 Aug 2026: `configured:true`, 8 live departures for Niederanven Laach `id=200504002`). Board action param is `id` (`?action=board&id=<stopId>`). Setup/history: `scripts/MOIEN-SETUP.md`. Public page (no login). |
| **SkyLens** | `skylens.html`, `skylens.css`, `skylens.js`, `skylens.webmanifest`, `supabase/functions/skylens` | **Public live aircraft tracker.** Map-first Leaflet/OSM radar with visible-bounds ADS-B queries (5–250 NM), proxy-first adsb.lol feed + airplanes.live/direct fallbacks, oriented markers, search/quick filters, list view, flight details, in-session trails, follow mode, route enrichment, and lazy real-aircraft thumbnails from the Planespotters.net Photo API. Photo URLs remain provider-hosted and every photo is linked/credited; missing photos use a SkyLens silhouette. `?icao=<hex>` selects/follows Telegram deep links; `?lat=&lon=&zoom=` shares a map view. **Sky view** uses the rear camera + device orientation/location and degrades to bearing cards where sensors are unavailable. No account required. Setup/test contract: `scripts/SKYLENS-SETUP.md`. |
| **Polls** | `polls.html` | Class polls: admin creates/closes/deletes (RLS-gated), signed-in users vote (one changeable vote, `poll_votes` PK), anonymous totals via `poll_results_all()` RPC. Needs `features-v1.sql`. |
| **Exams** | `exams.html` | **Admin-only** exam countdowns (subject/date/note, live tick, red <3 days, auto-hides >1 day past). `exams` table, admin RLS. Not indexed (robots + noindex). Needs `features-v1.sql`. |
| **Profile** | `profile.html` | Avatar picker (24 emoji presets → `profiles.avatar` via `set_avatar` RPC) + player stats (game_leaderboard + local Wordle stats). Messenger renders avatars next to bubbles/member list (`avatarMap` in messenger.js, fails quietly pre-migration). Needs `features-v1.sql`. |
| **Frot deng Daten** | `ask.html`, `supabase/functions/ask` | **AI over the user's own data** (finance/health/workouts/subs/countdowns + Ian's kart sessions). No tool loop — per request the function builds a compact JSON snapshot (service role, always filtered to the caller's uid) and answers in one model call. Routing like study-buddy: Ian → Sonnet 4.6 uncapped, others → Haiku 4.5 sharing the `ai_usage` 40/day cap. Home tile 🧠 (signed-in). |
| **Moies-Briefing** | `supabase/functions/briefing`, `scripts/briefing-v1.sql` | Daily 07:00 push to Ian: weather (Open-Meteo, Niederanven), next 2 countdowns, Shorts posted overnight (`data/factory.json`). NO bus line (Ian's call). Triggered by pg_cron+pg_net (`briefing-v1.sql`, '0 5 * * *' UTC = 07:00 CEST; winter → bump to '0 6'). Guarded by `x-briefing-secret` = `BRIEFING_SECRET` (fails closed); pushes via the shared VAPID keys to `push_subscriptions`. |
| **Lock-screen widget** | `transport` fn `?action=widget`, `scripts/widget-scriptable.js`, `scripts/WIDGET-SETUP.md` | Scriptable widget for Ian's iPhone: 06:50–09:30 the live D02 departure at Laach (stop 200504002, delay/cancelled); rest of the day date+weather in LB. Params `stop/line/from/until` override the defaults; works without `TRANSPORT_API_KEY` (day mode only). |
| **Trails SEO sites (Auto-Pédestres + MTB)** | `trails/**` + `mtb/**` (generated — don't hand-edit), `scripts/trails/{config.py,discover_trails.py,fetch_trails.py,fetch_official.py,route_match.py,fetch_pois.py,enrich.py,composer.py,build.py,build_map.py,strings.py,templates/*}`, `data/trails/*` + `data/mtb/*` (each: registry/curated/computed/pois/affiliate/geo), `sitemap-trails.xml`, `sitemap-mtb.xml` | **Programmatic-SEO directories** (money-plan workstream C): ALL 154 official Auto-Pédestre loop walks at `/trails/` + ALL (~37 usable of 40) marked MTB loops at `/mtb/`. One category-driven pipeline (`config.py`, every script takes `--cat mtb`): `discover_trails.py` (OSM → registry) → `fetch_trails.py` (geometry/bus/region, chunked Overpass) → **`fetch_official.py`** (hiking only: reconciles the registry against geoportail.lu's CC0 layer — the ministry cut the network from 201 circuits to 154, so OSM both misses 66 real ones and still carries 17 retired ones. Matching is by route **overlap** (`route_match.py`), never by name; matched circuits keep their slug/geometry/enrichment, unmatched ones are added from the official line, and published routes that match nothing are marked `"retired": true` and their pages deleted by `build.py`) → `fetch_pois.py` (country POIs, shared) → `enrich.py` (EU-DEM elevation + POIs + CC Commons photos w/ attribution, resumable) → `build.py` (DE/FR/EN static pages: honest `lang`, hreflang, JSON-LD, Leaflet map, SVG elevation profile, photo gallery, GPX download, **Komoot link pre-filled with the whole route as waypoints**, Google-Maps start point, bus stops+lines). `/trails/` + `/mtb/` choosers auto-pick language (navigator.language, lb→de) with sticky localStorage override `trails_lang`; per-lang indexes cross-link the sister site. Texts: per-cat `curated.json` overrides (10 hand-written hiking flagships; MTB uses composed prose + place fixes; `"exclude": true` drops broken OSM routes) else `composer.py` fact-driven variants per category. Sitemaps in robots.txt + index URLs in `sitemap.xml`. `affiliate.json` gear links render only when filled. **Measured texts (26 Nov 2026, Search Console was dropping the pages as near-duplicates):** `fetch_context.py` measures what each route runs through (woodland/vineyard share, tarmac/track/path, villages in order, streams, steps, benches/picnic/shelters, food, churches) into `data/<cat>/context.json`; Overpass is often overloaded, so it also reads a Geofabrik extract: `pip install osmium` (Python ≤ 3.13 venv) then `fetch_context.py [--cat mtb] --pbf luxembourg-latest.osm.pbf`. `composer.py` writes every sentence from those numbers + the elevation profile + the 5 nearest trails (comparison, links); curated texts replace only the overview. LB text gets the n-rule from `lb_n()` (numbers count as spoken). Region pages `/<cat>/<lang>/region-<key>.html` (breadcrumb index › region › trail). Retired trails 301 to their region page; renamed ones via `data/<cat>/moved.json`. Sitemaps: `sitemap.xml` is an INDEX (pages/trails/mtb), lastmod from git (`scripts/sitemaps.py`); `check_site.py` fails on any sitemap URL that is noindex, non-self-canonical, a query URL or listed twice. Audit: `python3 scripts/seo_audit.py [--live]` → audit.csv + summary (politely rate-limited live). Flow: `trail_pages`. No em dashes in visible trail text. |
| **ShortsFactory stats** | `stats.html` | Public sanitized stats, reads `data/factory.json`. |
| **ShortsFactory dashboard** | `factory.html`, `factory-auth.js` | Full dashboard, **admin-only** (Supabase login + `is_admin`), reads `dashboard_state`. |
| **Messenger** | `messenger.html`, `messenger.js` | Groups + 1:1 DMs (by username), member lists, leave, photo/video (private `chat-media` bucket, signed URLs), 30-sec delete, realtime. `?dm=username` deep-links a DM. **Tap a photo → fullscreen lightbox. Swipe a message (or long-press) to reply** (denormalised `reply_*` cols; quoted bubble jumps to original). **Unread chats show the name in bold + a dot + last-message preview** (`chat_reads`/`mark_read`, `my_chats` v4 returns `unread`/`last_preview`). **🔔 Notify** button = Web Push opt-in. **Read receipts**: own messages show ✓ (sent) → blue ✓✓ "Gelies" once all other members have read (`chat_reads` + v5 select policy + realtime). **❓** header link → `notify-help.html`. **v6 features**: emoji **reactions** (`message_reactions` table + realtime; 🙂 button/pop), **edit** own messages (✏️, `edited_at`, realtime UPDATE), **typing indicator** (broadcast on the chat channel), **online dots** (global `online` presence channel keyed by username), **per-chat mute** (localStorage `mutedChats`; honoured by `notify.js` ambient — NOT server push), **chat search** (sidebar filter), **voice messages** (MediaRecorder → `chat-media`, `media_type:'audio'`). |
| **Notifications** | `notify.js`, `notify-ambient.js`, `sw.js`, `manifest.webmanifest` | Shared module. `initAmbient()` (loaded via `notify-ambient.js` on most pages) shows live in-app toasts + system notifications for new messages while you're elsewhere on the site (e.g. in a game) — no server. `enablePush()` subscribes the device for **Web Push** (closed-app notifications) via the `notify` Edge Function. See **§8**. |
| **Admin** | `admin.html`, `admin.js` | Read all groups/DMs/messages; delete group/message; add/remove members; **Users tab**: list/delete users, reset password (can't view — bcrypt). |
| **Grades** | `grades.html` | Luxembourg grade calc: Year → Track/Section (7e–1ère, official MEN coefficients), "what do I need next", **account sync** (`grade_sheets`) + local fallback. |
| **Hausaufgaben** | `homework.html` | **Admin-only** WebUntis homework. "Sync now" invokes the **`webuntis-sync` Edge Function** (logs in with WebUntis creds from function secrets, upserts into `homework`). `homework` table is admin-read. Home tile is admin-only. Deploy/secrets: `scripts/WEBUNTIS-SETUP.md`. School = Aline Mayrisch / `laml.webuntis.com`. |
| **Friends** | `friends.html`, `friends.js` | Add by username, **People** directory, sent/received requests, Message (→ DM) or invite to a game. |
| **Games hub** | `games.html` | Now just a redirect to `pixelbreak.html` — the hub lists the online 1v1 games as `o-*` entries alongside the arcade games. |
| **Connect 4** | `connect4.html` | 1v1, realtime broadcast (`c4:<room>`). **`?ai=1`** = local single-player vs a minimax/alpha-beta computer (no network). |
| **Stadt-Land-Fluss** | `slf.html` | 2+ players, realtime (`slf:<room>`), letter→categories→uniqueness scoring. **Answers are fact-checked against Wikidata at the reveal** (host queries query.wikidata.org per answer — city/country/river/given-name/animal/profession class checks — and broadcasts verdicts; invalid answers score 0, shown struck-through). The host gets a "✓ count it" override next to each rejected answer (re-scores the round incl. duplicates, broadcast to guests). Fails open on API errors/timeouts so the game never blocks. |
| **Battleship** | `battleship.html` | 1v1, realtime (`bs:<room>`), manual ship placement (H/V toggle) + Shuffle. **`?ai=1`** = local single-player vs a hunt/target computer (random fleet, checkerboard hunt). |
| **Colour Dial** | `color.html` | dialed.gg-style: everyone matches the same target colour with R/G/B sliders, closest match wins the round; host sets the round count **and mode** in the lobby. Two modes: **👁 visible** (target stays on screen) and **⚡ flash** (target shown ~3s then hidden — match from memory). Realtime (`col:<room>`), **host-authoritative** scoring. **`?ai=1`** = solo vs two bots (🤖 Pixel / 🤖 Byte) that guess with random error. 2+ players. |
| **Meme Party** | `meme.html` | **MakeItMeme-style** realtime party game on `meme:<room>`. Everyone captions the **same** meme template (Impact top/bottom text, live preview), then votes for the funniest; +100/vote over `ROUNDS=4`. **Host-authoritative** phase machine (lobby→caption→vote→reveal→final; 70s/35s timers, early-end when all in, live ready-counter). ~311 templates fetched at runtime (memegen 211 + imgflip 100, both CORS; 48 hardcoded `FALLBACK`). Each player can **reroll their template up to `MAX_REROLLS=10`×** during captioning (per-player templates travel with the caption). Launched from the hub (`openOnline` → `?room=&role=host/guest`) or self-generates a room + copyable invite link. 3+ players best. No SQL (Broadcast only). |
| **Molerei (draw & guess)** | `draw.html` | Skribbl-style realtime: one player draws a secret word (canvas strokes broadcast as normalised segments on `draw:<room>`), everyone else guesses in a chat box. **Host-authoritative** (host picks word options/validates guesses/scores/rotates drawer over `LAPS=2` laps, 75s turns). Drawer rotates each turn; speed-based scoring. Targeted DOM updates during a turn so the canvas isn't wiped. 2+ players. |
| **Wuertspill (Wordle)** | `wordle.html` | Single-player daily Wordle in **Lëtzebuergesch + Deutsch** (language toggle). Deterministic daily word per language, 6 guesses, on-screen QWERTZ keyboard (incl. ÄÖÜËÉ), emoji-grid share, local stats/streak. **Public leaderboard** (🏆 Top, signed-in results → `wordle_results`, `record_wordle`/`wordle_leaderboard`). Home tile "🟩 Wuertspill". Word lists are editable arrays at the top of the file (LB list is conservative — expand it). |
| **Reversi** | `reversi.html` | 1v1 Othello, realtime (`rev:<room>`), legal-move hints + pass handling. **`?ai=1`** = vs computer (alpha-beta minimax, positional weights + mobility, depth-8 endgame). Records to leaderboard. |
| **Dots & Boxes** | `dots.html` | 1v1, realtime (`dab:<room>`), 4×4 boxes; complete a box → go again. **`?ai=1`** = vs computer (greedy chain-aware heuristic). Records to leaderboard. |
| **Tic-Tac-Toe** | `tictactoe.html` | 1v1, realtime (`ttt:<room>`). **`?ai=1`** = vs computer (perfect minimax). Records to leaderboard. |
| **Checkers** | `checkers.html` | 1v1 English draughts, realtime (`chk:<room>`): mandatory chain captures, kings, board flipped for the guest. **`?ai=1`** = vs computer (alpha-beta minimax over jump chains, depth 2/4/7). Records to leaderboard (`checkers`). |
| **Mau-Mau** | `maumau.html` | 1v1 card game (32-card deck) on `mau:<room>`: match suit/rank, 7 = +2 (stackable), 8 = play again, J = wish a suit. Whole game derives **deterministically from one seed** (deal + reshuffles via mulberry32) so clients only exchange the seed and moves. **`?ai=1`** = vs bot. Records to leaderboard (`maumau`). |
| **Kniffel (Dice Duel)** | `dice-duel.html` | 1v1 Yahtzee-style on `dd:<room>`: 3 rolls, hold dice, 14 categories, 63+ upper bonus. Only rolls/holds/picks are broadcast; both clients score identically. **`?ai=1`** = vs heuristic bot. Records to leaderboard (`diceduel`). |
| **Hotel-Simulator** | `hotel.html`, `scripts/hotel-setup.sql` | **PRIVATE** German hotel-builder (Quinn's project). Email-allowlist gate (`konto@ian.lu` + `quinn@mulheims.lu`) via shared `auth.js`; home tile hidden from others. Cloud saves in `hotel_saves` (owner-only RLS, separate per account) replacing the original localStorage. B1 privacy: not listed/usable without an allowed login, but HTML is still fetchable by direct URL. |
| **Leaderboard** | `leaderboard.html` | Cross-game rankings (All / Connect 4 / Battleship / Colour Dial / Reversi / Dots / Tic-Tac-Toe / Checkers / Mau-Mau / Kniffel), public read. Players **self-report their own win/loss** via the shared authed client (`window.__pbAuth.sb`) on match end — only when signed in. `game_results` table + `record_match`/`game_leaderboard`. Linked from the Games hub. SLF excluded (endless). |
| **Theme** | `theme.js` | Floating 🎨 picker (dark/light + accent) on every page; sets CSS vars on `:root`, localStorage. |
| **Shared auth** | `auth.js` | Supabase client + account button + sign-in modal (loads supabase-js from jsDelivr UMD global, **not** esm.sh — that broke in Safari). |

**Multiplayer games** use Supabase **Realtime Broadcast** (channel per room, presence by role/clientId) —
no DB tables, no extra SQL. Players join via room code or friend invite. Name = account username or a prompt.

**`game-common.js` + `game-common.css` (Jul 2026):** shared plumbing for the 1v1 board games
(connect4, tictactoe, reversi, dots, battleship). Provides the sanitised `room`/`role`/`AI`
context, the realtime channel factory (persistSession:false enforced), `joinRoom()` with
refresh-safe state resync (a rejoining client sends `gc-req`; a peer whose game has progressed
answers `gc-state` — the host never pushes a fresh board over a live one) and seat-collision
detection, plus `recordResult` and the AI difficulty picker. Battleship additionally persists
its local view in sessionStorage (the opponent never knows your fleet, so it can't be restored
from the peer). color/draw/slf still run their own host-authoritative protocols but track
`role` in presence and show a "host left" notice to guests.

## 5. ShortsFactory dashboard data pipeline (Mac mini)

The full ShortsFactory data is **private** (admin-only). On the **Mac mini**, `scripts/publish_factory.py`
(copied into the ShortsFactory project) runs after each pipeline run via `scripts/publish-dashboard.sh`:
it writes a **sanitized** `data/factory.json` (public stats) to this repo and pushes the **full** data to
Supabase `dashboard_state` using the service-role key (`SUPABASE_SERVICE_KEY` env on the Mac mini).
Old full data was scrubbed from git history.

## 6. Gotchas / conventions

- **Luxembourgish only (6 Nov 2026, Ian):** `i18n.js` always answers `lb`, overwrites a stored
  `site_lang` with `lb` (many modules/games read it directly) and no longer mounts the LB/DE/EN
  switcher (the empty `#langSw` hosts stay: theme.js anchors its picker there). de/en strings stay in
  the dictionaries. `data-lang-lock` pages (kart.html, kart-link.html, Garmin QR) keep their pinned
  language. Jeopardy, Partyspill and notify-help had their own pickers: hidden, forced to lb. The arcade games
  Zuchsimulator/Tram (`pb/train-sim*`), Kart Lëtzebuerg, Paket Express, MTB and Schueberfouer are lb-only too
  (buttons/settings removed, stored `site_lang` / `pb_*_lang` ignored, copy tables kept). Lux Drive was left out on
  purpose. `quick-open.js` and `pin-pad.js` fall back to lb instead of the browser language.

- **One Supabase client only.** `auth.js` caches its client on `window.__pbAuth`, so every
  import (even mismatched `auth.js` vs `auth.js?v=3`) shares ONE GoTrue. Two session-managing
  clients on the same localStorage race on token refresh → "signed in but everything 401s"
  (no chats, no admin link). Realtime-only clients (the game pages' own `createClient`) must pass
  `{ auth:{ persistSession:false, autoRefreshToken:false } }` so they don't touch the session.
  `notify-ambient.js` is deliberately NOT on `pixelbreak.html` (it runs its own login client there).
- **Bump `?v=` on any JS change** (see §2) — the #1 source of "it didn't update".
- **`auth.onAuth` only fires on real changes** (sign-in/out, user switch, USER_UPDATED) —
  silent `TOKEN_REFRESHED` / tab-refocus `SIGNED_IN` echoes are filtered in auth.js (Jul 10 2026),
  because many pages hang a full `boot()` rebuild off it. `mountAccountButton` is idempotent
  (re-mounting reuses the existing button instead of stacking a duplicate).
- **`git pull --rebase` before pushing** — the Mac mini commits dashboard refreshes to the same repo.
- After any **git history rewrite**, every clone must `git reset --hard` (never plain pull) or old commits return.
- New Supabase features need their SQL **run manually** in the dashboard.
- Realtime `postgres_changes`: register `.on()` **before** `.subscribe()`, and don't double-subscribe the same channel.
- `iOS Safari` quirks handled: `100dvh` for full-height pages; UMD supabase-js (not esm.sh); theme uses CSS vars.
- **Never inline node scripts with single quotes in `bash node -e '…'`** — zsh strips them
  silently (string matches fail without error). Write patch scripts to a temp file with a
  `must()` guard before any `writeFileSync` (pattern: earlier sessions' `patch-*.js`).
- **Headless testing** works well: `python3 -m http.server 8123` + Chrome
  `--headless --disable-gpu --virtual-time-budget=6000 --dump-dom/--screenshot`
  (WebGL needs `--enable-unsafe-swiftshader`, budgets ≤9000ms). Game-AI changes were validated
  with a Node harness (ctx Proxy + rAF pump + seeded RNG) compared old-vs-new via `git stash`.

## 7. Status & open items (as of 5 Jul 2026)

**Wave 3 (Jul 2026) — DONE & LIVE** (commits up to "Site features: countdown hero, polls, …"):
- **Security audit closed out**: `security-hardening-v1.sql` run ✓, `notify` Edge Function
  redeployed fail-closed ✓ (verified: anon `kart_sessions` select returns `[]`, notify → 401),
  FTP password rotated ✓.
- **Analytics**: GoatCounter on all 19 public pages (site code **`ianm`** →
  https://ianm.goatcounter.com; account owned by Ian). PixelBreak counts each game open as its
  own pageview (`/pixelbreak.html?g=<id>`). Private pages (admin/grades/homework/hotel/factory/
  stats/exams) deliberately have NO counter.
- **SEO**: 31 per-game URLs + polls in `sitemap.xml`; per-game canonical/title/description;
  Wordle titled "Wordle op Lëtzebuergesch" (near-zero keyword competition).
- **PixelBreak games split** from one giant base64 HTML into `pb/*.html` + per-game URLs.
- **Chill Drive rebuilt in 3D** (three.js r160 UMD, 3 endless worlds + 20 levels, traffic/zen
  mode pills, sim constants preserved so old level saves work).
- **Game AI fixes** (all validated with a headless Node harness, old-vs-new): Tank Wars routes
  around walls, Neon Pong aims returns away from the player, Air Hockey strikes along the
  goal line (no more own-goals), Pixel Fighters climbs platforms to reach a camping player.
- **Features wave**: homepage hero + holiday countdown, class polls, private exam countdowns,
  profile avatars (shown in Messenger), PWA install, universal game sounds/haptics,
  LB modes in Word Scramble/Typing, feedback box, real daily Wordle streaks + native share.

**Open items after Wave 3:**
- ✅ **`scripts/features-v1.sql` run** (5 Jul 2026, verified live — see §3). Remaining manual test:
  create a poll, pick an avatar, check the Messenger avatar, add an exam.
- **Countdown date**: Ian asked for "9th June 12:40" which was already past — implemented as
  **9 July 2026 12:40**; confirm with him.
- **Google Search Console**: suggested but not set up. Verify ian.lu (DNS record or HTML file
  in repo root) and submit `https://ian.lu/sitemap.xml` so the 31 game pages get crawled.
- ~~**AdSense**~~: **removed site-wide on 14 Sep 2026** at Ian's request, after sitting at
  "Maßnahme erforderlich" over thin templated content. The loader script is gone from every
  page and template, `ads.txt` is deleted, and the privacy policy no longer claims ads are
  served. Nothing needs re-adding; if it ever comes back it is a fresh application.
- ~~**Feedback reading UI**~~: **built** — `admin.js:183` selects the feedback rows and
  `admin.js:243` wires the Feedback tab in `admin.html`. (This entry said no tab existed
  until 7 Sep 2026; it had been built and the note was never updated.)

## 7b. Older status (Jun 2026)

**All SQL migrations have been run** by the user: messenger v2–v6, grades-sync, social-games,
social-fix, admin-users, dashboard-private, `wordle-setup`, `rankings-setup`, `homework-setup`.
Web Push is fully live (see §8). Latest cache versions are in §2.

**Wave 2 (games) — DONE.** messenger v6 (reactions/edit/typing/online/mute/search/voice),
**Wordle** (`wordle.html`, +public leaderboard), **Colour Dial AI** (`color.html?ai=1`),
**Connect4/Battleship AI** (`?ai=1`), **cross-game leaderboard** (`leaderboard.html`),
**Molerei** draw-&-guess (`draw.html`), and the remaining **1v1 AI games — Reversi
(`reversi.html`), Dots & Boxes (`dots.html`), Tic-Tac-Toe (`tictactoe.html`)** — all with
`?ai=1` + leaderboard recording, registered in games hub / friends.js (`?v=6`) / leaderboard tabs.

**Private Hotel-Simulator — DONE & LIVE:** `hotel.html` (Quinn's German hotel-builder) gated to
`konto@ian.lu` + `quinn@mulheims.lu`, with Supabase cloud saves (`hotel_saves`, separate per
account). `hotel-setup.sql` run ✓; Quinn's account (`quinn@mulheims.lu`) created ✓.

**Needs real-device playtesting:** Molerei (`draw.html`) and Colour Dial — multiplayer was not
tested with 2+ devices. Watch for stroke lag, scoring, drawer rotation.

**WebUntis homework — PARKED (blocked by the school):** table/page/Edge Function are built
(`homework.html`, `supabase/functions/webuntis-sync`, `scripts/homework-setup.sql` run) but LAML
has **`publicAppAccessAllowed:false`** + IAM SSO (`urn:x-iam-education-lu:auth`), so the mobile-secret
(TOTP) login is rejected server-side ("bad credentials") even with correct creds. Verified: TOTP code
is correct, no clock skew. Revisit if the school enables app access, else make `homework.html`
manual-entry. School API id = `laml` (NOT "Aline Mayrisch"); user `Mulla383`, Schulnummer 6349000.

**Smaller open items:**
- ~~Rotate the FTP password~~ done ✓ Jul 2026.
- ~~PNG apple-touch-icon~~ done ✓ (`apple-touch-icon.png` 180px + `icon-192.png`/`icon-512.png`
  rasterized from favicon.svg for the manifests `site.webmanifest`/`pixelbreak.webmanifest`).
- Per-chat **mute** only affects in-app notifications, not server Web Push (would need a server-side mute table).
- Light mode: a few deeply-custom spots may still look dark — tune as reported.
- **Luxembourgish Wordle word list** in `wordle.html` (`WORDS.lb`) is a conservative starter — expand/verify it.

## 8. Notifications (in-app + Web Push)

Two layers:
1. **In-app / foreground** (no server): `notify.js` `initAmbient()` — loaded via
   `notify-ambient.js` on most pages (index, games hub, every multiplayer game page,
   leaderboard, friends, grades — but NOT pixelbreak/wordle/messenger) — subscribes to
   `messages` INSERTs over Realtime (RLS scopes it to
   your chats) and shows a toast + a system Notification (if permission granted). This is the
   "get messenger notifications while you're in a game" piece.
2. **Web Push / closed-app** (needs backend): `sw.js` + `manifest.webmanifest` +
   `push_subscriptions` table + the **`notify` Edge Function** (`supabase/functions/notify`).
   The 🔔 Notify button in Messenger calls `enablePush()` → stores the device subscription;
   a **DB webhook on `messages` INSERT** calls the function, which signs a push with the
   **VAPID** keypair and fans it out to every group member's devices.

VAPID **public** key is in `pixelbreak-config.js` (`vapidPublicKey`); the **private** key +
`NOTIFY_SECRET` are Supabase function secrets only (never committed — repo is public).
**Full deploy walkthrough: `scripts/PUSH-SETUP.md`.** iOS only delivers push to the site once
it's **Added to Home Screen** (iOS 16.4+).

## 9. iOS wrapper app (15 Jul 2026)

A native SwiftUI+WKWebView app that loads the live site lives at **`~/IanLuApp`**
(local Mac only — deliberately NOT in this repo, nothing to deploy). Facts the
site side must know:

- Its user agent ends in **`IanLuApp/1.0`** — `theme.js` uses this to hide the
  install chip inside the app. Keep the marker if the UA is ever changed.
- **No push inside the wrapper** (free Apple team = no push entitlement; Web
  Push doesn't run in WKWebView). The installed **PWA remains the
  notifications route** — don't "fix" that by removing PWA install paths.
- `WKAppBoundDomains = ian.lu` in the app, so `sw.js` runs inside it.
- Signing is a free personal team: the app re-signs every **7 days** via Xcode
  (same routine as KartTracker2/SkyLens).
- `scripts/normalize_head.py` (idempotent) keeps theme-color / touch-icon /
  manifest / web-app-capable meta consistent across all top-level pages — run
  it after creating a new page.
- iOS Safari now shows a proactive "📲 Als App" chip (`theme.js` — no
  `beforeinstallprompt` on iOS) that opens a small Add-to-Home-Screen guide;
  dismissal is remembered in `localStorage.pwaInstallDismissed`.

## 10. Vereenegt Inbox — chats + mail (28 Aug 2026)

`inbox.html` is the companion page for the [Unified Messenger] bridge. It has
**two modes**, switched by the segmented control above the chat list:

- **💬 Chats** — WhatsApp + iMessage, from `bridge_chats` / `bridge_messages`.
- **✉️ Mail** — four IMAP mailboxes, from `bridge_mail_*`.

Files: `inbox.js` (entry, mode state), `inbox-data.js` + `inbox-render.js`
(chats), `inbox-mail-data.js` + `inbox-mail-render.js` (mail).

**Backend switch (20 Oct 2026):** the data now lives in a Cloudflare Worker
(`ianlu-inbox.ianlu.workers.dev`, repo `MessengerCloud`), Supabase only does
login. `inbox-backend.js` picks the data layer at startup: `cloud`
(`inbox-cloud-data.js` + `-http` + `-socket`, default) or `supabase`
(`inbox-data.js` + `inbox-mail-data.js`, the old tables). Rollback: set
`DEFAULT_BACKEND` in `inbox-backend.js` to `BACKEND_SUPABASE`, or open
`inbox.html?backend=supabase` (remembered per browser; `?backend=cloud` undoes).
`?cloud=http://127.0.0.1:PORT` points a test run at a mock (loopback only).
Tests: `node scripts/test-inbox-cloud.mjs`, flow `inbox-cloud`
(`scripts/flows/inbox_cloud.mjs` + `inbox_cloud_mock.mjs`). Web Push for cloud
messages arrives as `table: "inbox_message"` in `supabase/functions/notify`.

### Mail schema
`scripts/bridge-mail-v1.sql` — `bridge_mail_accounts`, `bridge_mail_messages`,
`bridge_mail_attachments`, `bridge_mail_outbox`. Same RLS shape as the chat
tables (`owner = auth.uid()`, service-role writes). All four are in the
`supabase_realtime` publication. Seeded accounts:

| label | address | provider |
|---|---|---|
| `mulheims` | ian@mulheims.lu | Microsoft 365 (receives `konto@ian.lu`, `ian@ian.lu`) |
| `icloud` | ianmulheims@icloud.com | iCloud |
| `gmail` | iamulheims@gmail.com | Google |
| `school` | im9141@elaml.lu | Google Workspace |

### Daemon
`~/OneDrive - Mulheims/MessengerBridge/mail/` (stdlib Python, see its README).
App passwords go in `~/.messengerbridge/mail.env` (0600, never in the repo).

### Gotchas
- **`hidden` needs help here.** `.connection-strip`, `.mail-strip` and
  `.filters` all set an explicit `display:`, which beats the UA `[hidden]`
  rule — there is an explicit `…[hidden]{display:none}` line for them.
- **Never `innerHTML` mail content.** Bodies are other people's HTML. Plain
  text is rendered into a `<pre>` via `textContent`; the rendered HTML is only
  ever opened in a new tab through a signed Storage URL, off ian.lu's origin.
- **No Web Push for mail yet.** The `notify` edge function has a
  `bridge_messages` branch but no `bridge_mail_messages` one — deliberate, so
  newsletters do not buzz the phone. Wire it with a bulk filter if wanted.

## Leaderboard anti-cheat (12 Nov 2026, after Lou's "Hermes" AI audit)
All in `scripts/security-hardening-v3.sql` (applied live):
- `scores.username` is always forced from `profiles` (trigger `scores_force_username`); renames sync to scores.
- Other users' `casino_balance` / `can_casino` / `account_checked_at` are not readable; own row via RPC `my_profile_private()`. `admin_user_ids()` is signed-in only.
- `leaderboard_bans`: banned accounts can play, but rows into scores / weekly / daily / wordle / streaks are dropped (`drop_banned_score`). Lou = `dengens` is banned.
- `zz_catch_suspicious_score` (BEFORE trigger on scores, runs last): a new #1 on a board with ≥3 others that is >1.5× the old #1 (or ÷1.5 for memory/maze/reaction), or from an account <1 day old, is **not saved**, the account is banned, it gets the notice "Haha, du hues also awer probéiert", and Slack #claude gets an alert (pg_net; token in Supabase vault `slack_bot_token` / `slack_claude_channel`). Admins are exempt. Caught scores are kept in `score_flags`.
- Undo a false catch: `delete from leaderboard_bans where user_id = '<id>';`

## Home page: every game + one catalogue (25 Nov 2026)

Ian: no more "a few main games and the rest folded away".
- **`arcade-catalogue.js`** (classic script, `window.ArcadeCatalogue`) is the ONE list of games: `GAMES`, `GROUPS` (drive, build, action, puzzle, duo,
  online), texts (`DESC_I18N`), usage numbers (`OPENS`). Loaded with the same `?v=` by `index.html` and `pixelbreak.html` (bump both). It also sets
  `window.arcadeGameById`. `pixelbreak.html` keeps `const GAMES = ArcadeCatalogue.GAMES` (flows use the bare name).
- **Add a game:** one line in `GAMES` with a `group` + lb/de text + `pb/thumbs/<id>.webp` (640x400), then `python3 scripts/make_small_thumbs.py`
  (`pb/thumbs/s/<id>.webp`, 320x200). `check_site.py` ([arcade]) fails when group, text, a picture or the page is missing.
- **Order = real use:** opens in 90 days + opens in 30 days + players on the board. Refresh: `python3 scripts/fetch_game_plays.py` (GoatCounter token)
  or `--usage <json>`; it rewrites the `<usage>` block (`data/game-plays.json` is gone), then bump the `?v=`.
- **`home-games.js`** draws the wall into `#gtWall` before the first paint (classic script right behind it, so no layout shift): one continuous grid
  (`--n` 8 columns, 6 up to 1000 px) where the group names are cells of the grid; the 8 most played first, then the groups; **each game exactly once**.
  Signed in: "Weider spillen" first (from `appUsage` keys `pixelbreak.html?g=<id>` that `home.js` writes for a clicked game link, then local
  `pb_save_*` / `pb_best_*`), those games are not repeated below. Phone (<= 700 px): one sideways row per group; a filter turns it into a 3-column grid.
  Chips = groups + "Mat Kamera" (a chip shows ALL its games, the most played ones too); search runs over names + the three descriptions, without accents.
  Pictures load through an IntersectionObserver (200 px), not `loading=lazy` (Chromium starts 1250 px early). The ink cell `#gtAll` closes the last row and
  is all that is left without JavaScript.
- **Above the wall:** the featured game (`arcade-feature.js`) wide, game of the week next to it; outside a feature window the game of the week is the wide
  one and Wuertspill stands next to it. Schoul / Frënn / Ënnerwee stay above the arcade (phone: two columns), visitors get an "Iwwer mech" jump link in the header.
- **Arcade hub:** same groups as chips and sections (big games with descriptions first, then every group open, nothing folded), same order.
- **Taken out of the arcade:** Dräi an enger Rei Online, Reversi, Mau-Mau (no opens in 30 days). Pages, `mp-games.js` entries, rooms, invites, scores and
  SQL stay; `friends.js` `RETIRED_IDS` no longer offers them. The local Dräi an enger Rei stays.
- 43 thumbnails were taken again (light boards, zoomed in: the old dark ones were unreadable at 130 px).
- Flows: `=home-page` (wall, filter, recent games, pictures, targets, no JS), `=arcade-feature`.

## Kamera-Arcade (webcam games, Nov 2026)
`pb/webcam.html` = arcade entry `webcam` ("Kamera-Arcade", `go:` page, own category "Kamera"): six games played through the webcam (Ballonen, Steen Pabeier Schéier, D'Mauer, Sprangen, Hand-Pong, Loftmolerei).
- **Code:** `pb/webcam/core.js` (input layer, landmark maths, synthetic landmarks, sound), `g-*.js` (one module per game), `app.js` (menu, camera flow, runner), `webcam.css`. Bump the `?v=` on every import of a changed module (the importers too).
- **MediaPipe Tasks Vision 0.10.35** (Apache-2.0) is self-hosted: `pb/webcam/vision_bundle.mjs`, `pb/webcam/data/wasm/vision_wasm_internal.{js,wasm}` (SIMD build only), `data/models/{hand_landmarker,pose_landmarker_lite}.task`. `webcam` is in `sw.js` `GAMEDATA_GAMES`, so after the first load the worlds-style cache keeps them; after changing a file in `data/` run `python3 scripts/gamedata_manifest.py`. Upgrading: replace the files from the npm package of that version, adapt `ASSETS` byte sizes in `core.js`.
- **Privacy:** frames go camera -> canvas -> on-device model only; nothing is uploaded or recorded. The camera stops on leaving a game, on a hidden tab and on `pagehide`.
- **Input abstraction:** games read `frame = {hands, pose, aspect}` from `Input` (display space, mirrored). `?fake=hands|pose` swaps the camera for a scripted source (`window.__wc.feed(...)`, `window.__wc.Synth.hand/pose`), `?speed=N` scales game time, `?seed=N` makes the RNG reproducible, `?delegate=cpu` skips the GPU delegate. The scripted source reports no scores (unless a test sets `window.__wcAllowReport`).
- **Scores:** boards `webcam-balloons`, `webcam-rps-3`, `webcam-rps-5`, `webcam-wall`, `webcam-jump`, `webcam-draw` through `Arcade.setBoard`/`score`/`gameOver` (generic score path, no SQL, higher is better). Hand-Pong and free draw have no board. The anti-cheat trigger (new #1 > 1.5x) applies like everywhere else.
- **Tests:** `node scripts/flows/run_all.mjs webcam` (scripted games, the Chromium fake camera against the real models, iPad portrait).

## Own visitor counter `ian-count` (25 Nov 2026)

Replaces GoatCounter as the SOURCE OF THE NUMBERS on traffic.html (GoatCounter still runs in parallel, `scripts/fetch_visitors.py` still fills `site_traffic`).
- **Worker** `ian-count` -> https://ian-count.ianlu.workers.dev (account "Konto@ian.lu's Account", same workers.dev subdomain as `ianlu-inbox`). Source:
  `cloudflare/ian-count/` (README-less: this section is it). **No D1**: the API token has no D1 permission, so ONE SQLite Durable Object `IanCount`
  (name `main`, hint weur) is the database; schema = `schema.sql` (-> `src/schema.js` via `node scripts/make-schema.mjs`; a test checks they agree).
  Deploy: `cd cloudflare/ian-count && set -a; . ~/.config/cloudflare/api.env; set +a; CLOUDFLARE_ACCOUNT_ID=138a23df534145202c94e3b39b1fdfcd npx wrangler@4.168.0 deploy`.
  Tests: `npm test` there (node:test, 40 tests; store logic runs on node:sqlite). Local run: `wrangler dev --local --var TEST_ORIGINS:http://localhost:8123 --var SUPABASE_URL:<mock>`.
  No secrets anywhere (admin check uses the public publishable key).
- **Client** `count.js` (root, `?v=1` on every page next to the GoatCounter tag; `scripts/add_count_js.py` is the idempotent includer, also run over
  `scripts/trails/templates/*.html`; `check_site.py` fails when a GoatCounter page lacks it). sid = random id in sessionStorage (one per tab session, no cookie, no localStorage).
  Off with DNT/GPC, webdriver, non-ian.lu hosts, framed pages. The arcade hub calls `ianCount.view('/pixelbreak.html?g=<id>')` (next to the old goatcounter.count call).
  Tests may set `window.__IAN_COUNT_TEST__ = {endpoint, sidPrefix}` (localhost only). Flow: `node scripts/flows/run_all.mjs "=count-js"`.
  Pings: 22 max per page while visible (30 s for 2 min, 60 s to 10 min, 5 min to 1 h) + one on leave. **Bump `COUNT_VERSION` in add_count_js.py and re-run it when count.js changes.**
- **Worker rules** (shared free limits with the Messenger!): validation, bot filter, origin allowlist and flood limits run BEFORE the object is touched; the object keeps a daily
  write cap (`DAILY_WRITE_CAP`, 40 000 rows; then nothing is counted until midnight Lux, `/stats` says `capped: true`); no WebSockets/timers, the object can sleep. Finished days
  are rolled into `daily` (kept forever); raw `sessions`/`hits` for 180 days (`RAW_DAYS`), purged by a daily alarm, which also deletes `test-` sessions (use a `test-` sid prefix for tests; `/stats` ignores them).
- **/stats** (`GET ?from&to[&only=live]`): Bearer = Ian's Supabase token, checked with rpc `is_admin` (5 min verdict cache by SHA-256). traffic-details.js uses it for "Elo online", "Lescht Visitten"
  and every day from the first FULL day the counter has data (`first_day + 1`); older days stay GoatCounter (`site_traffic`) and are marked so on the page. Worker down = old data only.
- `visit-org.js` is gone (both includes removed). The Supabase function `visit-org` (+ `org_visits` table) is STILL DEPLOYED but unused; delete it when convenient. `org.ts` was ported to `src/org.js`.
- Free-limit estimate and open points: see the commit message / report. Raw-retention deletes count as rows written: at ~10k views/day lower `RAW_DAYS` (e.g. 60).
