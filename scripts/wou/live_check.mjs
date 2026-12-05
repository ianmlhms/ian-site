/* Wou ass dat? live check (no browser): plays one guest game against the REAL server (Supabase RPCs, scripts/wou-v1.sql) and the
 * REAL image proxy (cloudflare/wou-img), and checks the anti-cheat promises on the way:
 *  - the round answer has no coordinate and no picture id; the proxy's walk answer neither; the picture has no EXIF / XMP / GPS
 *  - a guess under 1.5 s is refused; the server's points follow 5000 * exp(-d / 16.5 km)
 *  - the closed tables can not be read with the public key
 *  - both sources (Panoramax, Mapillary): plays up to 4 games until it has seen a round of each; for Mapillary also: no Mapillary
 *    id, sequence or signed CDN link (fbcdn) in any answer before the guess, walking along the sequence + a junction when there
 *    is one, the picture's Mapillary page only after the guess
 * It creates 1-4 guest game rows (fixed guest id, kept 30 days like every normal game). Run: node scripts/wou/live_check.mjs */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cfgText = fs.readFileSync(path.join(REPO, "pixelbreak-config.js"), "utf8");
const URL_ = /url:\s*"([^"]+)"/.exec(cfgText)[1];
const KEY = /anonKey:\s*"([^"]+)"/.exec(cfgText)[1];
const IMG = "https://wou-img.ianlu.workers.dev";
const ORIGIN = "https://ian.lu";
const GUEST = "00000000-0000-4000-8000-00000000c0de";
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const COORD = /\b(49|50)\.\d{3,}|\b[56]\.\d{4,}/;
const MLY_ID = /\b\d{11,20}\b/;                       // a Mapillary image id (elapsed_ms / headings are shorter)
const MLY_URL = /fbcdn|mapillary\.com|graph\.mapillary|MLY\|/i;

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? "ok  " : "FAIL"} ${msg}`); if (!cond) fails++; return cond; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rpc(fn, args) {
  const res = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: KEY, authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: JSON.stringify(args) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${fn}: HTTP ${res.status} ${text}`);
  return { data: JSON.parse(text), text };
}
const haversine = (a, b) => {
  const r = (d) => (d * Math.PI) / 180;
  const x = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(x));
};

const seenSources = new Set();
let game = null, total = 0, games = 0, junctionWalked = false;
while (games < 4 && !(seenSources.has("panoramax") && seenSources.has("mapillary"))) {
  if (games) await sleep(11000);   // wou_start: 6 games a minute per player
  games++;
  const start = await rpc("wou_start", { p_mode: "move", p_timer: null, p_daily: false, p_anon: GUEST });
  ok(start.data.game && !start.data.error, `game ${games}: guest game started (${start.data.error || "ok"})`);
  game = start.data.game;
  total = 0;
  for (let n = 1; n <= 5; n++) {
    const round = await rpc("wou_round", { p_game: game, p_anon: GUEST });
    const roundText = round.text.replace(game, "<game>");
    const src = round.data.source || "panoramax";
    seenSources.add(src);
    ok(!UUID.test(roundText) && !COORD.test(roundText) && !MLY_ID.test(roundText) && !MLY_URL.test(roundText), `round ${n} (${src}): the round answer carries no id, no link and no coordinate`);
    const tok = round.data.token;
    if (n === 1 && games === 1) {
      const fast = await rpc("wou_guess", { p_game: game, p_n: n, p_lat: 49.6, p_lon: 6.1, p_anon: GUEST });
      ok(fast.data.error === "too-fast", "a guess in the first 1.5 s is refused");
    }
    const navRes = await fetch(`${IMG}/n/${tok}`, { headers: { origin: ORIGIN } });
    const navText = await navRes.text();
    ok(navRes.ok && navRes.headers.get("access-control-allow-origin") === ORIGIN, `round ${n}: proxy walk answer (HTTP ${navRes.status}, CORS for ian.lu)`);
    ok(!UUID.test(navText) && !COORD.test(navText) && !MLY_ID.test(navText) && !MLY_URL.test(navText), `round ${n}: the walk answer carries no id, no link and no coordinate`);
    const nav = JSON.parse(navText);
    ok(nav.links.length >= 1, `round ${n}: Move mode offers ${nav.links.length} arrows (${nav.links.map((l) => l.kind + " " + l.dist + " m").join(", ")})`);
    const imgRes = await fetch(`${IMG}/i/${tok}/sd`, { headers: { origin: ORIGIN } });
    const img = Buffer.from(await imgRes.arrayBuffer());
    ok(img[0] === 0xff && img[1] === 0xd8 && img.length < 1_500_000, `round ${n}: picture is a JPEG of ${(img.length / 1024).toFixed(0)} KB (< 1.5 MB)`);
    ok(!img.includes("Exif") && !img.includes("GPS") && !img.includes("http://ns.adobe.com/xap") && !img.includes("GPano"), `round ${n}: no EXIF, GPS or XMP in the picture`);
    ok(![...imgRes.headers.values()].some((v) => MLY_URL.test(v)), `round ${n}: no upstream link in the picture's headers`);
    if (n === 1 && nav.tiles) {
      const t = Buffer.from(await (await fetch(`${IMG}/i/${tok}/t/0_1`, { headers: { origin: ORIGIN } })).arrayBuffer());
      ok(t[0] === 0xff && !t.includes("Exif") && !t.includes("GPS"), `round ${n}: a tile (${(t.length / 1024).toFixed(0)} KB) is clean too`);
    }
    const own = nav.links.find((l) => l.kind !== "x");
    if (own) {
      const step = await fetch(`${IMG}/n/${own.token}`, { headers: { origin: ORIGIN } });
      const stepText = await step.text();
      ok(step.ok && !MLY_ID.test(stepText) && !COORD.test(stepText), `round ${n}: one step along the road works (${own.kind}, ${own.dist} m)`);
      const stepImg = await fetch(`${IMG}/i/${own.token}/sd`, { headers: { origin: ORIGIN } });
      ok(stepImg.ok, `round ${n}: the next frame's picture loads`);
    }
    const x = nav.links.find((l) => l.kind === "x");
    if (x && !junctionWalked) {
      const j = await fetch(`${IMG}/n/${x.token}`, { headers: { origin: ORIGIN } });
      const jText = await j.text();
      junctionWalked = j.ok;
      ok(j.ok && !MLY_ID.test(jText) && !COORD.test(jText), `round ${n} (${src}): a junction arrow leads onto another sequence (${JSON.parse(jText).links.length} arrows there)`);
    }
    await sleep(1700);
    const guess = [49.61 + n * 0.01, 6.13];
    const g = await rpc("wou_guess", { p_game: game, p_n: n, p_lat: guess[0], p_lon: guess[1], p_anon: GUEST });
    const d = haversine(guess, g.data.answer);
    const expect = d <= 50 ? 5000 : Math.round(5000 * Math.exp(-d / 16500));
    ok(Math.abs(g.data.score - expect) <= 1 && Math.abs(g.data.distance_m - d) < 2, `round ${n}: ${g.data.commune} (${g.data.region}), ${(d / 1000).toFixed(1)} km -> ${g.data.score} points`);
    ok(g.data.source === src && (src !== "mapillary" || /^https:\/\/www\.mapillary\.com\/app\/\?pKey=\d+$/.test(g.data.link || "")), `round ${n}: after the guess: source ${g.data.source}${g.data.link ? ", picture page " + g.data.link.replace(/\d{6}$/, "......") : ""}, by ${g.data.author}`);
    total += g.data.score;
    ok(g.data.total === total, `round ${n}: running total ${g.data.total}`);
  }
}
ok(seenSources.has("mapillary"), `a Mapillary round was played (sources seen: ${[...seenSources].join(", ")})`);
console.log(junctionWalked ? "     (a junction was walked)" : "     (no junction arrow came up in these rounds)");
const sum = await rpc("wou_summary", { p_game: game, p_anon: GUEST });
ok(sum.data.finished && sum.data.total === total && sum.data.rounds.length === 5, "summary: finished, five rounds, same total");
const after = await rpc("wou_round", { p_game: game, p_anon: GUEST });
ok(after.data.error === "finished", "no sixth round");
const stranger = await fetch(`${URL_}/rest/v1/rpc/wou_summary`, { method: "POST", headers: { apikey: KEY, authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: JSON.stringify({ p_game: game, p_anon: "00000000-0000-4000-8000-0000000000ff" }) });
ok(!stranger.ok, `another guest can not read this game (HTTP ${stranger.status})`);
const board = await rpc("wou_daily_board", {});
ok(Array.isArray(board.data), `daily board is public to read (${board.data.length} rows)`);
for (const table of ["wou_locations", "wou_games", "wou_rounds", "wou_daily"]) {
  const r = await fetch(`${URL_}/rest/v1/${table}?select=*&limit=1`, { headers: { apikey: KEY, authorization: `Bearer ${KEY}` } });
  const body = await r.text();
  ok(!r.ok || body === "[]", `${table} is closed to the public key (HTTP ${r.status})`);
}
for (const fn of ["wou_token", "wou_secret", "wou_daily_set", "wou_photo_link"]) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: KEY, authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: "{}" });
  ok(!r.ok, `${fn} can not be called with the public key (HTTP ${r.status})`);
}
const bad = await fetch(`${IMG}/n/${"A".repeat(80)}`, { headers: { origin: ORIGIN } });
ok(bad.status === 403, `a made-up token is refused by the proxy (HTTP ${bad.status})`);
console.log(fails ? `\n${fails} check(s) FAILED` : "\nall live checks passed");
process.exit(fails ? 1 : 0);
