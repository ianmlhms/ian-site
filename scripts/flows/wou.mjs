/* Flow: Wou ass dat? (5 Dec 2026). Plays full games against a mocked server (the RPCs of scripts/wou-v1.sql, re-implemented here) and
 * a mocked image proxy (synthetic panoramas drawn as PNG in Node: no real picture, no real place in the repo):
 *  - phone portrait (390x844, touch): menu, a Move game (look around, step forward / back, back to start, the map sheet, pin, guess,
 *    result screen with distance + commune + credit), all 5 rounds, the final screen; then the daily challenge to the end with
 *    the daily board (the player's row), and "played today" on the menu; layouts at phone landscape 874x402 and iPad 1180x820
 *  - anti-cheat: before each guess neither the DOM, the JS globals nor any request / response the page saw contains the answer's
 *    coordinates or a picture id (Panoramax uuid, Mapillary id + sequence); the page never talks to Panoramax or Mapillary
 *    directly; pictures and tiles only by opaque token; rounds 1 + 5 of a free game are Mapillary (logo credit, no tiles)
 *  - desktop (1440x900, mouse, flow "wou-desktop"): the corner map grows on hover, keys W / S walk, Enter guesses, NMPZ mode
 *    hides the move tools and refuses pan + zoom, the timer runs out and the round scores 0; the hub: the tile and a round in the frame
 * Run it in Chromium and in WebKit: FLOW_BROWSER=webkit node scripts/flows/run_all.mjs wou */
import zlib from "node:zlib";
import { runIfMain } from "./lib.mjs";

const IMG = "https://wou-img.ianlu.workers.dev";
const PAGE = "/pb/wou.html";

// ---------- synthetic pictures (PNG made here in plain Node: no real picture, no real place in the repo) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
/** an RGB PNG: sky gradient on top, ground below, one coloured block (so two frames look different) */
function png(w, h, { sky, ground, block, bx }) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    const k = y / h;
    const base = k < 0.55 ? sky.map((c, i) => Math.round(c + (255 - c) * k * 0.6)) : ground;
    for (let x = 0; x < w; x++) {
      const inBlock = x > bx && x < bx + w / 18 && k > 0.38 && k < 0.66;
      const stripe = k > 0.66 && k < 0.7;
      const c = inBlock ? block : stripe ? [235, 235, 230] : base;
      const o = row + 1 + x * 3;
      raw[o] = c[0]; raw[o + 1] = c[1]; raw[o + 2] = c[2];
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}
const cache = new Map();
const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const panoA = () => once("a", () => png(2048, 1024, { sky: [143, 195, 234], ground: [61, 107, 46], block: [180, 68, 68], bx: 980 }));
const panoB = () => once("b", () => png(2048, 1024, { sky: [159, 208, 240], ground: [90, 74, 46], block: [51, 102, 204], bx: 300 }));
const tile = () => once("t", () => png(360, 360, { sky: [160, 200, 232], ground: [74, 122, 58], block: [200, 200, 60], bx: 100 }));
const blankTile = () => once("m", () => png(256, 256, { sky: [232, 235, 228], ground: [232, 235, 228], block: [232, 235, 228], bx: 0 }));

// ---------- the mocked server ----------
const LOCATIONS = [
  { id: "7d1e2c3a-0000-4000-8000-000000000001", lat: 49.611723, lon: 6.131944, commune: "Luxembourg", region: "stad", source: "mapillary", mly: "4417362590012345", seq: "Zq81mPx0Kd2LwQe7RtYu5c" },
  { id: "7d1e2c3a-0000-4000-8000-000000000002", lat: 49.496187, lon: 5.980655, commune: "Esch-sur-Alzette", region: "minett" },
  { id: "7d1e2c3a-0000-4000-8000-000000000003", lat: 50.054377, lon: 6.031122, commune: "Clervaux", region: "eislek" },
  { id: "7d1e2c3a-0000-4000-8000-000000000004", lat: 49.81457, lon: 6.41776, commune: "Echternach", region: "mellerdall" },
  { id: "7d1e2c3a-0000-4000-8000-000000000005", lat: 49.545213, lon: 6.367419, commune: "Remich", region: "musel", source: "mapillary", mly: "5528473601123456", seq: "Ab12Cd34Ef56Gh78Ij90Kl" },
];
// what must never reach the page before the guess: coordinates, the picture id (Panoramax uuid / Mapillary id + sequence)
const secretsOf = (loc) => [String(loc.lat), String(loc.lon), loc.lat.toFixed(4), loc.lon.toFixed(4), loc.id, loc.mly, loc.seq].filter(Boolean);
const sourceOf = (loc) => loc.source || "panoramax";
const linkOf = (loc) => (loc.mly ? `https://www.mapillary.com/app/?pKey=${loc.mly}` : null);

function haversine(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const x = Math.sin(r(b[0] - a[0]) / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(r(b[1] - a[1]) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(x));
}
const points = (d) => (d == null ? 0 : d <= 50 ? 5000 : Math.round(5000 * Math.exp(-d / 16500)));

function makeServer() {
  const games = new Map();
  const daily = { done: null, board: [{ rank: 1, username: "Emma", total: 21000, is_self: false, players: 3 }, { rank: 2, username: "Max", total: 15000, is_self: false, players: 3 }] };
  let seq = 0;
  const server = {
    games, daily, timeLimitSlackMs: 4000,
    rpc: {
      wou_start: ({ p_mode, p_timer, p_daily }) => {
        if (p_daily && daily.done) return { error: "daily-done", total: daily.done };
        const id = `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
        const g = { id, mode: p_daily ? "move" : p_mode, timer: p_daily ? null : p_timer, daily: p_daily ? "2026-12-05" : null, rounds: [], total: 0, locs: p_daily ? LOCATIONS : [...LOCATIONS].reverse() };
        games.set(id, g);
        return { game: id, mode: g.mode, timer: g.timer, daily: g.daily, rounds: 5, resume: false };
      },
      wou_round: ({ p_game }) => {
        const g = games.get(p_game);
        if (!g) return { error: "no such game" };
        let r = g.rounds[g.rounds.length - 1];
        if (!r || r.guessed) {
          if (g.rounds.length >= 5) return { error: "finished" };
          r = { n: g.rounds.length + 1, loc: g.locs[g.rounds.length], started: Date.now(), guessed: false };
          g.rounds.push(r);
        }
        const move = g.mode === "move";
        // a Mapillary round's token starts with TM here (the mock proxy then answers like the real Worker: no tiles)
        const prefix = sourceOf(r.loc) === "mapillary" ? "TM" : "TK";
        return { n: r.n, rounds: 5, token: `${prefix}${g.id.slice(-4)}R${r.n}xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`, source: sourceOf(r.loc), pano: true, move, pan: g.mode !== "nmpz", zoom: g.mode !== "nmpz", timer: g.timer, elapsed_ms: Date.now() - r.started, total: g.total };
      },
      wou_guess: ({ p_game, p_n, p_lat, p_lon }) => {
        const g = games.get(p_game);
        const r = g && g.rounds[p_n - 1];
        if (!r) return { error: "no such round" };
        if (!r.guessed) {
          const elapsed = Date.now() - r.started;
          if (elapsed < 1500) return { error: "too-fast" };
          const late = g.timer && elapsed > g.timer * 1000 + server.timeLimitSlackMs;
          const d = p_lat == null ? null : haversine([p_lat, p_lon], [r.loc.lat, r.loc.lon]);
          r.score = late ? 0 : points(d); r.d = late || d == null ? null : Math.round(d); r.guess = late || p_lat == null ? null : [p_lat, p_lon];
          r.guessed = true; g.total += r.score;
          if (p_n === 5 && g.daily) { daily.done = g.total; daily.board.push({ rank: 0, username: "tester", total: g.total, is_self: true, players: 3 }); }
        }
        return { n: r.n, score: r.score, distance_m: r.d, late: !r.guess && r.score === 0, guess: r.guess, answer: [r.loc.lat, r.loc.lon], commune: r.loc.commune, region: r.loc.region, author: "Testfotograf", license: "CC-BY-SA-4.0", source: sourceOf(r.loc), link: linkOf(r.loc), captured: "2025-06-14", total: g.total, finished: r.n === 5, daily: g.daily };
      },
      wou_summary: ({ p_game }) => {
        const g = games.get(p_game);
        return { game: g.id, mode: g.mode, total: g.total, finished: g.rounds.length === 5 && g.rounds[4].guessed, daily: g.daily,
          rounds: g.rounds.filter((r) => r.guessed).map((r) => ({ n: r.n, score: r.score, distance_m: r.d, guess: r.guess, answer: [r.loc.lat, r.loc.lon], commune: r.loc.commune, region: r.loc.region, author: "Testfotograf", license: "CC-BY-SA-4.0", source: sourceOf(r.loc), link: linkOf(r.loc), captured: "2025-06-14" })) };
      },
      wou_daily_status: () => (daily.done ? { day: "2026-12-05", state: "done", total: daily.done } : { day: "2026-12-05", state: "open" }),
      wou_daily_board: () => daily.board.sort((a, b) => b.total - a.total).map((r, i) => ({ ...r, rank: i + 1, players: daily.board.length })),
    },
  };
  return server;
}

// ---------- the mocked image proxy ----------
async function mockProxy(context, seen) {
  await context.route(/wou-img\.ianlu\.workers\.dev\//, async (route) => {
    const url = new URL(route.request().url());
    const parts = url.pathname.split("/").filter(Boolean);
    seen.push(url.href);
    const cors = { "access-control-allow-origin": "*", "cache-control": "private, max-age=600" };
    if (parts[0] === "n") {
      const tok = parts[1];
      const depth = (tok.match(/S/g) || []).length;
      const body = { heading: 90, pano: true, fov: 360, dims: [5760, 2880], tiles: tok.startsWith("TM") ? null : { cols: 8, rows: 4, size: 720 },
        links: [{ token: tok.replace(/x$/, "S"), bearing: 90 + depth, dist: 8.4, kind: "next" }, { token: tok.replace(/x$/, "P"), bearing: 270, dist: 8.1, kind: "prev" }, { token: tok.replace(/x$/, "X"), bearing: 0, dist: 12, kind: "x" }] };
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body), headers: cors });
    }
    if (parts[0] === "i" && parts[2] === "sd") return route.fulfill({ status: 200, contentType: "image/png", body: /S|X/.test(parts[1].slice(-3)) ? panoB() : panoA(), headers: cors });
    if (parts[0] === "i" && parts[2] === "t") return route.fulfill({ status: 200, contentType: "image/png", body: tile(), headers: cors });
    return route.fulfill({ status: 404, body: "nope", headers: cors });
  });
}

async function blankTiles(context) {
  if (process.env.FLOW_SHOTS_DIR) return;   // look runs: the real map
  await context.route(/tile\.openstreetmap\.org\//, (route) => route.fulfill({ status: 200, contentType: "image/png", body: blankTile() }));
}

/** everything the page could read before a guess: DOM text + attributes, sessionStorage, localStorage */
async function pageText(page) {
  return page.evaluate(() => document.documentElement.outerHTML + JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }) + JSON.stringify(window.__wou.game, (k, v) => (k === "frameCache" ? undefined : v)));
}

const until = (page, fn, timeout = 30000, arg) => page.waitForFunction(fn, arg, { timeout, polling: 100 });
const phase = (page, p, timeout = 30000) => until(page, (want) => document.documentElement.dataset.wouPhase === want, timeout, p);

async function overlaps(page, selectors) {
  return page.evaluate((sels) => {
    const vw = innerWidth, vh = innerHeight;
    const items = sels.flatMap((sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === "fixed").map((e) => ({ sel, r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0 && x.r.height > 0));
    const out = [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i].r, b = items[j].r;
      if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) out.push(`${items[i].sel} x ${items[j].sel}`);
    }
    const off = items.filter((x) => x.r.left < -1 || x.r.top < -1 || x.r.right > vw + 1 || x.r.bottom > vh + 1).map((x) => x.sel);
    return { n: items.length, overlaps: out, off, scrollX: document.documentElement.scrollWidth > vw + 1 };
  }, selectors);
}
const PLAY_UI = ["#hud", "#compass", "#tools .tbtn:not([hidden])", "#btnMap:not([hidden])", "html:not(.wou-phone) #dock"];

/** tap a point of the guess map (fraction of its box) */
async function tapMap(page, fx, fy, { touch }) {
  const box = await page.locator("#guessMap").boundingBox();
  const x = box.x + box.width * fx, y = box.y + box.height * fy;
  if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
}

async function playRound(h, server, { touch, phone, n, checkCheat = true }) {
  const { page } = h;
  await phase(page, "play", 40000);
  const g = [...server.games.values()].at(-1);
  const loc = g.locs[n - 1];
  if (checkCheat) {
    const text = await pageText(page);
    const leaks = secretsOf(loc).filter((s) => text.includes(s));
    h.eq(leaks, [], `round ${n}: the page holds no answer coordinate or picture id before the guess`);
  }
  if (phone) { await page.click("#btnMap"); await until(page, () => document.getElementById("dock").classList.contains("open")); await h.pause(350); }
  await tapMap(page, 0.45 + n * 0.03, 0.5, { touch });
  await until(page, () => !document.getElementById("btnGuess").disabled);
  await h.pause(1700);
  await page.click("#btnGuess");
  await phase(page, "result");
}

export const flow = {
  name: "wou",
  fullChromium: true,
  touch: true,
  viewport: { width: 390, height: 844 },
  async run(h) {
    const { page, context } = h;
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    const server = makeServer();
    Object.assign(h.backend.rpc, server.rpc);
    const seen = [];
    const bodies = [];
    await mockProxy(context, seen);
    await blankTiles(context);
    page.on("request", (r) => { if (/panoramax|mapillary\.com|fbcdn\.net/i.test(r.url())) seen.push("DIRECT " + r.url()); });
    page.on("response", async (r) => { try { if (/json|javascript/.test(r.headers()["content-type"] || "") && !/\.js(\?|$)/.test(r.url())) bodies.push(await r.text()); } catch { /* gone */ } });

    h.step("boot: the menu with the daily challenge, the three modes and the timer");
    await h.goto(PAGE);
    await until(page, () => document.documentElement.dataset.wouReady === "1" || document.documentElement.dataset.bootError, 60000);
    h.eq(await page.evaluate(() => document.documentElement.dataset.bootError || ""), "", "no boot error");
    await phase(page, "menu");
    const menu = await page.evaluate(() => ({ title: document.querySelector(".menu h1").textContent, modes: document.querySelectorAll("[data-mode]").length, on: document.querySelector("[data-mode].on")?.dataset.mode, timers: document.querySelectorAll("#timerSel option").length, daily: document.getElementById("btnDaily").textContent }));
    h.eq(menu.title, "Wou ass dat?", "the title");
    h.expect(menu.modes === 3 && menu.on === "move" && menu.timers === 5, `three modes, Move is the default, five timer choices (${JSON.stringify(menu)})`);
    h.eq(menu.daily, "Spillen", "the daily can be played (Luxembourgish by default)");
    await until(page, () => document.querySelectorAll("#dailyBoard li").length >= 2);
    await h.shot("menu");
    const menuLayout = await overlaps(page, [".menu .card", ".menu__head"]);
    h.expect(!menuLayout.scrollX && !menuLayout.off.some((s) => s === ".menu__head"), `menu fits the phone (${JSON.stringify(menuLayout)})`);

    h.step("a free Move game: the picture, look around, walk, back to start");
    const reqBefore = seen.length;
    await page.click("#btnStart");
    await phase(page, "play", 40000);
    const s0 = await page.evaluate(() => ({ yaw: window.__wou.viewer.state.yaw, links: window.__wou.viewer.state.links.length, move: window.__wou.game.round.move, hud: document.getElementById("hudRound").textContent, credit: document.getElementById("credit").textContent, creditHref: document.querySelector("#credit a")?.href || "", logo: !!document.querySelector("#credit img[src*='mapillary']") }));
    h.expect(s0.links === 3 && s0.move, `Move mode with 3 arrows (next, prev, other road) (${JSON.stringify(s0)})`);
    h.expect(/Ronn 1\/5/.test(s0.hud.replace(/\s+/g, " ")), `HUD says round 1/5 (${s0.hud})`);
    h.expect(/Mapillary/.test(s0.credit) && !/Testfotograf/.test(s0.credit) && s0.logo && s0.creditHref === "https://www.mapillary.com/", `round 1 is a Mapillary picture: neutral credit with the logo and a link to mapillary.com only (${s0.credit} ${s0.creditHref})`);
    const box = await page.locator("#pano").boundingBox();
    // touch drag = look around
    const cdp = await context.newCDPSession(page).catch(() => null);
    if (cdp) {
      const pt = (x, y) => [{ x, y, id: 1 }];
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(box.x + 250, box.y + 400) });
      for (let i = 1; i <= 8; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(box.x + 250 - i * 20, box.y + 400) });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await page.mouse.move(box.x + 250, box.y + 400); await page.mouse.down(); await page.mouse.move(box.x + 90, box.y + 400, { steps: 8 }); await page.mouse.up();
    }
    await h.pause(300);
    const yaw1 = await page.evaluate(() => window.__wou.viewer.state.yaw);
    h.expect(Math.abs(((yaw1 - s0.yaw + 540) % 360) - 180) > 10, `dragging the picture turns the view (${s0.yaw.toFixed(1)} -> ${yaw1.toFixed(1)})`);
    await h.shot("round");
    await page.click("#btnFwd");
    await until(page, () => window.__wou.game.walked === true, 15000);
    const tok1 = await page.evaluate(() => window.__wou.game.token);
    h.expect(/S$/.test(tok1) || /P$/.test(tok1), `the forward button walked to a neighbour (${tok1.slice(-6)})`);
    await page.click("#btnBackStart");
    await until(page, () => window.__wou.game.walked === false, 15000);
    h.eq(await page.evaluate(() => window.__wou.game.token === window.__wou.game.startToken), true, "back to start returns to the first frame");
    h.expect(!seen.some((u) => u.startsWith("DIRECT")), "the page never requests Panoramax or Mapillary directly");
    await h.pause(1200);
    h.expect(!seen.some((u) => /\/i\/TM[^/]*\/t\//.test(u)), "no tile requests for a Mapillary picture (the Worker has none)");
    const proxied = seen.slice(reqBefore);
    h.expect(proxied.some((u) => /\/i\/[^/]+\/sd$/.test(u)) && proxied.some((u) => /\/n\//.test(u)), "pictures and walking go through the proxy by token");
    const loc1 = [...server.games.values()].at(-1).locs[0];
    const leakNet = bodies.filter((b) => secretsOf(loc1).some((s) => b.includes(s)));
    h.eq(leakNet.length, 0, "no response before the first guess carries the answer");

    h.step("the map sheet: open, pin, guess -> result");
    const layoutPlay = await overlaps(page, PLAY_UI);
    h.eq(layoutPlay.overlaps, [], `nothing overlaps on the phone (${layoutPlay.n} controls)`);
    h.eq(layoutPlay.off, [], "nothing off screen on the phone");
    await playRound(h, server, { touch: true, phone: true, n: 1, checkCheat: true });
    const res1 = await page.evaluate(() => ({ score: window.__wou.game.results[0].score, dist: document.getElementById("resDist").textContent, place: document.getElementById("resPlace").textContent, credit: document.getElementById("resCredit").textContent, links: [...document.querySelectorAll("#resCredit a")].map((a) => a.href) }));
    const want1 = [...server.games.values()].at(-1).locs[0];
    h.expect(res1.score > 0 && /km|m/.test(res1.dist), `the result shows the distance (${res1.dist}) and points (${res1.score})`);
    h.expect(res1.place.includes(want1.commune), `the commune and the region (${res1.place})`);
    h.expect(/Testfotograf/.test(res1.credit) && /CC BY-SA 4.0/.test(res1.credit) && /Mapillary/.test(res1.credit), `full credit after the guess (${res1.credit})`);
    h.expect(res1.links.some((u) => u === `https://www.mapillary.com/app/?pKey=${want1.mly}`), `after the guess the credit links the picture's Mapillary page (${res1.links.join(" ")})`);
    await h.pause(1000);
    h.eq(await page.evaluate(() => document.getElementById("resScore").textContent.replace(/\D/g, "")), String(res1.score), "the score counted up to the server's points");
    await h.shot("result");

    h.step("rounds 2-5, then the final screen");
    for (let n = 2; n <= 5; n++) {
      await page.click("#btnNext");
      if (n === 2) {
        await phase(page, "play", 40000);
        const c2 = await page.evaluate(() => ({ text: document.getElementById("credit").textContent, logo: !!document.querySelector("#credit img") }));
        h.expect(/Panoramax/.test(c2.text) && !c2.logo, `round 2 is a Panoramax picture: its own credit (${c2.text})`);
      }
      await playRound(h, server, { touch: true, phone: true, n, checkCheat: true });
    }
    await page.click("#btnNext");
    await phase(page, "final");
    await h.pause(1600);
    const fin = await page.evaluate(() => ({ total: Number(document.getElementById("finTotal").textContent.replace(/\D/g, "")), rows: document.querySelectorAll("#finRounds li").length }));
    const g1 = [...server.games.values()].at(-1);
    h.eq(fin.total, g1.total, "the final total is the server's sum");
    h.eq(fin.rows, 5, "five rounds listed");
    await h.shot("final");

    h.step("the daily challenge: five rounds, then the daily board with the player's row");
    await page.click("#btnMenu");
    await phase(page, "menu");
    await page.click("#btnDaily");
    for (let n = 1; n <= 5; n++) {
      await playRound(h, server, { touch: true, phone: true, n, checkCheat: n === 1 });
      await page.click("#btnNext");
    }
    await phase(page, "final");
    await until(page, () => document.querySelectorAll("#finBoard li").length >= 3, 15000);
    const board = await page.evaluate(() => ({ me: document.querySelector("#finBoard li.me")?.textContent || "", title: document.getElementById("finTitle").textContent }));
    h.expect(/tester/.test(board.me), `the daily board shows the player's row (${board.me})`);
    h.expect(/Dagesfuerderung/.test(board.title), `the final screen names the daily (${board.title})`);
    await h.shot("daily-final");
    await page.click("#btnMenu");
    await phase(page, "menu");
    await until(page, () => /gespillt/.test(document.getElementById("dailyState").textContent), 10000);
    h.expect(await page.evaluate(() => document.getElementById("btnDaily").disabled), "the daily can not be played twice");

    h.step("other screens: phone landscape and iPad");
    for (const size of [{ w: 874, h: 402, name: "phone-landscape" }, { w: 1180, h: 820, name: "ipad" }]) {
      await page.setViewportSize({ width: size.w, height: size.h });
      await page.click("#btnStart");
      await phase(page, "play", 40000);
      await h.pause(400);
      const lay = await overlaps(page, PLAY_UI);
      h.eq(lay.overlaps, [], `${size.name}: nothing overlaps (${lay.n} controls)`);
      h.eq(lay.off, [], `${size.name}: nothing off screen`);
      await h.shot(`round-${size.name}`);
      const phoneLayout = await page.evaluate(() => document.documentElement.classList.contains("wou-phone"));
      await playRound(h, server, { touch: true, phone: phoneLayout, n: 1, checkCheat: false });
      await h.shot(`result-${size.name}`);
      await page.click("#btnNext");
      await phase(page, "play", 40000);
      await page.evaluate(() => { sessionStorage.clear(); });
      await h.goto(PAGE);
      await phase(page, "menu", 40000);
    }

    const real = errors.filter((e) => !/favicon|Failed to load resource.*(goatcounter|count|tile)/i.test(e));
    h.eq(real, [], "zero console errors");
  },
};

export const flowDesktop = {
  name: "wou-desktop",
  fullChromium: true,
  viewport: { width: 1440, height: 900 },
  async run(h) {
    const { page, context } = h;
    const errors = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    const server = makeServer();
    Object.assign(h.backend.rpc, server.rpc);
    const seen = [];
    await mockProxy(context, seen);
    await blankTiles(context);

    h.step("desktop: corner map grows on hover, W walks, Enter guesses");
    await h.goto(PAGE);
    await phase(page, "menu", 60000);
    await page.click("#btnStart");
    await phase(page, "play", 40000);
    const small = await page.locator("#dock").boundingBox();
    await page.mouse.move(small.x + small.width / 2, small.y + small.height / 2);
    await h.pause(400);
    const big = await page.locator("#dock").boundingBox();
    h.expect(big.width > small.width + 100, `the corner map grows under the mouse (${Math.round(small.width)} -> ${Math.round(big.width)} px)`);
    await page.mouse.move(400, 400);
    await h.pause(400);
    await page.locator("#pano").click({ position: { x: 300, y: 300 } });
    await page.keyboard.press("w");
    await until(page, () => window.__wou.game.walked === true, 15000);
    h.expect(true, "W walks forward");
    await h.shot("round");
    await page.mouse.move(small.x + small.width / 2, small.y + small.height / 2);
    await h.pause(400);
    await tapMap(page, 0.5, 0.45, { touch: false });
    await h.pause(1700);
    await page.locator("#pano").click({ position: { x: 300, y: 300 } });
    await page.keyboard.press("Enter");
    await phase(page, "result");
    await h.shot("result");

    h.step("NMPZ: no move tools, no pan, no zoom; the timer runs out -> 0 points");
    await page.evaluate(() => { sessionStorage.clear(); });
    await h.goto(PAGE);
    await phase(page, "menu", 40000);
    await page.click('[data-mode="nmpz"]');
    await page.selectOption("#timerSel", "30");
    server.timeLimitSlackMs = -29000;    // the mock server's clock: the 30 s round is over after ~1 s
    await page.click("#btnStart");
    await phase(page, "play", 40000);
    const nm = await page.evaluate(() => ({ tools: !document.getElementById("btnFwd").hidden, arrows: window.__wou.viewer.state.canMove, yaw: window.__wou.viewer.state.yaw, fov: window.__wou.viewer.state.fov, timer: !document.getElementById("hudTimer").hidden }));
    h.expect(!nm.tools && !nm.arrows && nm.timer, `NMPZ hides walking, shows the timer (${JSON.stringify(nm)})`);
    const b = await page.locator("#pano").boundingBox();
    await page.mouse.move(b.x + 500, b.y + 400); await page.mouse.down(); await page.mouse.move(b.x + 200, b.y + 400, { steps: 6 }); await page.mouse.up();
    await page.mouse.wheel(0, -600);
    await h.pause(300);
    const nm2 = await page.evaluate(() => ({ yaw: window.__wou.viewer.state.yaw, fov: window.__wou.viewer.state.fov }));
    h.eq([nm2.yaw, nm2.fov], [nm.yaw, nm.fov], "NMPZ refuses pan and zoom");
    // let the timer run out on the page too
    await page.evaluate(() => { window.__wou.game.timerEnd = performance.now() + 1800; });
    await phase(page, "result", 15000);
    const r = await page.evaluate(() => ({ score: window.__wou.game.results.at(-1).score, dist: document.getElementById("resDist").textContent }));
    h.expect(r.score === 0 && /Zäit|Keen/.test(r.dist), `time up: 0 points (${JSON.stringify(r)})`);
    await h.shot("timeup");
    server.timeLimitSlackMs = 4000;

    h.step("the hub: the tile and a round inside the arcade frame (RPC bridge)");
    await h.signIn();
    await page.evaluate(() => { sessionStorage.clear(); });
    await h.goto("/pixelbreak.html");
    const tileCard = page.locator(".game-card", { hasText: "Wou ass dat?" }).first();
    await tileCard.waitFor({ timeout: 20000 });
    h.expect(await tileCard.isVisible(), "the Wou ass dat? tile is in the arcade");
    await h.goto("/pixelbreak.html?g=wou");
    await page.waitForFunction(() => { try { return document.getElementById("gf").contentDocument.documentElement.dataset.wouPhase === "menu"; } catch { return false; } }, null, { timeout: 60000 });
    const frame = page.frames().find((f) => f.parentFrame());
    await frame.click("#btnStart");
    await frame.waitForFunction(() => document.documentElement.dataset.wouPhase === "play", null, { timeout: 40000 });
    h.expect(h.backend.callsTo("wou_start").length >= 1 && h.backend.callsTo("wou_round").length >= 1, "the game called the server through the hub bridge");
    await h.shot("hub");

    const real = errors.filter((e) => !/favicon|Failed to load resource.*(goatcounter|count|tile)/i.test(e));
    h.eq(real, [], "zero console errors");
  },
};

runIfMain(import.meta.url, flow);
