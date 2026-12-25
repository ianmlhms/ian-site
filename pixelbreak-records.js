/* Arcade — accounts + high-score records.
 *
 * - Captures a score from each game via a small reporter injected into the game iframe
 *   (games broadcast their score with postMessage; we keep the max as that play's result).
 * - Always saves your best per game in localStorage (works logged-out, on-device).
 * - If Supabase is configured (pixelbreak-config.js) and you're signed in, it also syncs
 *   your best to the cloud and shows a global per-game leaderboard.
 *
 * The page calls: PB.chooseMode(game) (owner prompt: true = test, false = normal, null = cancelled),
 * PB.onOpenGame(game, {testMode}), PB.instrument(html), PB.onCloseGame().
 */
import * as auth from "./auth.js?v=51";
import { loadTags, tagsHtml } from "./leaderboard-tags.js?v=15";

import { compactScore, scoreHtml, scoreKeyHtml, arcadeText } from "./score-format.js?v=14";
import { loadWeekly, installWeeklyUi, countdownText, weeklyRowsHtml } from "./arcade-weekly.js?v=16";

const cfg = window.PB_CONFIG || {};
const cloudEnabled = /^https:\/\/.+\.supabase\.co\/?$/.test((cfg.url || "").trim()) &&
                     (cfg.anonKey || "").trim().length > 20;

const PB = (window.PB = {});
PB.current = null;          // currently open game object {id,name,...}
let sessionBests = new Map();   // best score reported during this play, per board id
// Idle games raise their score every tick. Scores reach the cloud at most once a
// minute per board (immediately for the first one, a final one and on leaving),
// and the last known cloud score is cached so each sync is a single request.
const SCORE_SYNC_MS = 60_000;
const cloudBests = new Map();   // "userId:boardId" -> best score known in the cloud (null = none)
let pendingScores = new Map(), scoreTimer = null;
let activeBoard = null;         // sub-leaderboard chosen by the game (e.g. one per level), or null
const GAME_MESSAGE_KEYS = new Set(["__pb", "score", "final", "board", "run", "game"]);
/* The game frame is reused when the player switches games, so a message the old game sends while it unloads (a last score
 * on pagehide) arrives from the same window after PB.current already names the new game. Messages carry their game id;
 * untagged ones (an old cached kit) are ignored for a short moment after a switch. 11 Dec 2026: a Cookie Clicker score
 * landed on the Surf Spot board this way. */
const SWITCH_GRACE_MS = 1500;
let gameOpenedAt = 0;
function fromCurrentGame(d) {
  if (typeof d.game === "string") return d.game === PB.current?.id;
  return performance.now() - gameOpenedAt >= SWITCH_GRACE_MS;
}
const BOARD_ID_PATTERN = /^[a-z0-9-]{1,48}$/;
let sb = null, session = null, username = null, sessionKnown = false;

/* ---------------- test mode (owner only) ----------------
 * The arcade owner is asked "Test mode or Normal?" whenever a game opens. In test mode the game gets
 * window.__pbTestMode=true before any of its scripts run, and this module guarantees that nothing the game does
 * reaches a leaderboard, a counter, the cloud or the real saved progress:
 *   - scores (scores, weekly runs, daily scores, streaks, Halloween progress) are dropped,
 *   - {__pbSave} goes to localStorage "pb_testsave_<gameId>" only (never pb_save_*, never game_saves),
 *   - {__pbWantSave} is not answered, so no cloud save is delivered,
 *   - the game bar shows a "TEST" badge instead of the best score. */
const OWNER_EMAIL = "konto@ian.lu";
const TEST_SAVE_PREFIX = "pb_testsave_";
const MODE_LAST_KEY = "pb_mode_last";          // last choice, used only as the default focus of the prompt
const TEST_TOKEN_KEY = "pb_testmode_game";     // sessionStorage: hands the choice to an href game page (see arcade-kit.js)
let testMode = false;
Object.defineProperty(PB, "testMode", { get: () => testMode, enumerable: true });
function setTestMode(on) {
  testMode = on === true;
  document.body?.classList.toggle("pb-test-mode", testMode);
}

/* ---------------- local best (always on) ---------------- */
function localBest(id) {
  try {
    const stored = localStorage.getItem("pb_best_" + id);
    if (stored === null) return null;
    const value = Number(stored);
    return Number.isFinite(value) ? value : null;
  } catch (error) {
    console.warn("[Arcade] local best read failed", { id, error });
    return null;
  }
}
function isBetter(g, value, previous) {
  return previous === null || previous === undefined || (g?.lowerIsBetter ? value < previous : value > previous);
}
function setLocalBest(g, value) {
  const previous = localBest(g.id);
  if (!isBetter(g, value, previous)) return false;
  try { localStorage.setItem("pb_best_" + g.id, String(value)); }
  catch (error) { console.warn("[Arcade] local best write failed", { id: g.id, error }); return false; }
  return true;
}

/* ---------------- boards: a game may keep several leaderboards (one per level) ----------------
 * The game names the active one through Arcade.setBoard({id,name,format}). Its id must be the game's own id or
 * start with it plus "-" (geometrydash, geometrydash-2 …), so a game can only ever write to its own boards. */
function ownsBoard(g, id) {
  return !!g && typeof id === "string" && BOARD_ID_PATTERN.test(id) && (id === g.id || id.startsWith(g.id + "-"));
}
function cleanBoard(g, board) {
  if (board === null) return null;
  if (!board || typeof board !== "object" || !ownsBoard(g, board.id)) return undefined;
  if (typeof board.name !== "string" || !board.name || board.name.length > 80) return undefined;
  return Object.freeze({ id: board.id, name: board.name, format: typeof board.format === "string" ? board.format : "" });
}
function activeGame() {
  const g = PB.current;
  if (!g) return null;
  return activeBoard ? { ...g, id: activeBoard.id, name: activeBoard.name, format: activeBoard.format } : g;
}
function setActiveBoard(board) {
  const g = PB.current;
  if (!g) return;
  const clean = cleanBoard(g, board);
  if (clean === undefined) { console.warn("[Arcade] ignored a leaderboard that is not this game's", board); return; }
  activeBoard = clean;
  renderGameBar();
}

/* Scores that need more than a bare number: the game names a format, we know how to print it. */
const SCORE_FORMATS = {
  // Kart Lëtzebuerg: times are stored as KART_TIME_BASE - milliseconds, so a faster time is a HIGHER score (the leaderboard
  // table and its keep-best trigger only know "higher is better"). Shown as m:ss.mmm.
  kt(score) {
    const ms = 1_000_000 - score;
    if (!Number.isFinite(ms) || ms < 0) return String(score);
    const m = Math.floor(ms / 60000), s = Math.floor(ms % 60000 / 1000), t = ms % 1000;
    return m + ":" + String(s).padStart(2, "0") + "." + String(t).padStart(3, "0");
  },
  // Ski Alpen: a piste time in milliseconds, LOWER is better (GAMES lowerIsBetter + scripts/ski-v1.sql). Shown as m:ss.mmm.
  ski(score) {
    const ms = Number(score);
    if (!Number.isFinite(ms) || ms < 0) return String(score);
    const m = Math.floor(ms / 60000), s = Math.floor(ms % 60000 / 1000), t = Math.round(ms % 1000);
    return m + ":" + String(s).padStart(2, "0") + "." + String(t).padStart(3, "0");
  },
  // Ski Alpen snow park (board ski-<resort>-park): park POINTS, higher is better, stored as 1,000,000 - points so the board stays
  // lower-is-better like every ski-* board (GAMES lowerIsBetter, scripts/ski-v1.sql, pb/ski/modes/park.js PARK_BASE). Shown as points.
  skipark(score) {
    const points = 1_000_000 - Number(score);
    if (!Number.isFinite(points) || points < 0) return String(score);
    return Math.round(points).toLocaleString("de-LU") + " Pkt.";
  },
  // MTB Mëllerdall: a trail time is stored as MTB_TIME_BASE - milliseconds (higher is better, no SQL needed). Shown as m:ss.mmm.
  mtb(score) {
    const ms = 10_000_000 - score;
    if (!Number.isFinite(ms) || ms < 0) return String(score);
    const m = Math.floor(ms / 60000), s = Math.floor(ms % 60000 / 1000), t = Math.round(ms % 1000);
    return m + ":" + String(s).padStart(2, "0") + "." + String(t).padStart(3, "0");
  },
  // Findel: a career or week score in points.
  findel(score) { return Number(score).toLocaleString("de-LU") + (window.SiteLang?.get?.() === "en" ? " points" : " Punkten"); },
  // Geometry Dash: below 1000 a plain best %, from 1000 up a finished run (1000 + 999 - attempts).
  gd(score) {
    if (score < 1000) return score + " %";
    const attempts = 1999 - score, en = window.SiteLang?.get?.() === "en";
    const word = attempts === 1 && score !== 1000 ? (en ? "attempt" : "Versuch") : (en ? "attempts" : "Versich");
    return "100 % · " + (score === 1000 ? "999+" : attempts) + " " + word;
  },
};
function formatScore(g, score) {
  const format = SCORE_FORMATS[g?.format];
  return format ? format(score) : compactScore(score);
}

/* ---------------- score reporter injected into each game ---------------- */
const REPORTER = `<script>(function(){
  var last=null;
  function num(x){var n=parseInt(String(x).replace(/[^0-9-]/g,''),10);return isNaN(n)?null:n;}
  function read(){
    try{
      if(typeof window.score==='number'&&isFinite(window.score))return window.score;
      var el=document.querySelector('[id*="score" i]:not([id*="high" i]),[class*="score" i]:not([class*="high" i])');
      if(el){var n=num(el.textContent);if(n!=null)return n;}
    }catch(e){}
    return null;
  }
  function rep(){var s=read();if(s!=null&&s!==last){last=s;try{(window.__pbSend||function(m){parent.postMessage(m,'*')})({__pb:1,score:s,game:__PB_GAME__});}catch(e){}}}
  setInterval(rep,800);
  window.addEventListener('pagehide',rep);
  document.addEventListener('visibilitychange',rep);
})();<\/script>`;

/* ---------------- sound + haptics shim injected into each game ----------------
 * Universal feedback with zero per-game edits: a short blip + vibration when the
 * score goes up. Continuously ticking scores (distance counters in driving games)
 * are detected by back-to-back increases and suppressed after the first blip. */
const SOUND = `<script>(function(){
  if(window.__pbSnd)return;window.__pbSnd=1;
  var muted=__PB_MUTED__,ac=null;
  function ctx(){if(!ac){try{ac=new (window.AudioContext||window.webkitAudioContext)()}catch(e){}}
    if(ac&&ac.state==='suspended')ac.resume();}
  document.addEventListener('pointerdown',ctx,{capture:true});
  document.addEventListener('keydown',ctx,{capture:true});
  function blip(){
    if(muted||!ac||ac.state!=='running')return;
    try{var o=ac.createOscillator(),g=ac.createGain();o.type='triangle';o.frequency.value=660;
    g.gain.setValueAtTime(0.07,ac.currentTime);g.gain.exponentialRampToValueAtTime(0.0001,ac.currentTime+0.09);
    o.connect(g);g.connect(ac.destination);o.start();o.stop(ac.currentTime+0.1);}catch(e){}
    if(navigator.vibrate)try{navigator.vibrate(12)}catch(e){}
  }
  var last=null,lastInc=0;
  function num(x){var n=parseInt(String(x).replace(/[^0-9-]/g,''),10);return isNaN(n)?null:n;}
  function read(){try{
    if(typeof window.score==='number'&&isFinite(window.score))return window.score;
    var el=document.querySelector('[id*="score" i]:not([id*="high" i]),[class*="score" i]:not([class*="high" i])');
    if(el){var n=num(el.textContent);if(n!=null)return n;}
  }catch(e){}return null;}
  setInterval(function(){
    var s=read();if(s==null)return;
    if(last!=null&&s>last){
      var t=Date.now();
      if(t-lastInc>700)blip();      // discrete scoring only, not a running counter
      lastInc=t;
    }
    last=s;
  },250);
  window.addEventListener('message',function(e){var d=e.data;if(d&&d.__pbSndMute!==undefined)muted=!!d.__pbSndMute;});
})();<\/script>`;

/* A message posted while the frame unloads (reload, closing the tab) is never delivered, and WebKit has by then removed the hub's event
 * listeners too, so games send what may happen then through this: a message as usual, a plain call into the hub on the way out. A save is
 * not handed over then if the stored one is neither the hub's last write nor the one the game started from (a second tab that played further). */
const SAVE_NOW = `<script>(function(){
  var first=parent.localStorage.getItem(__PB_KEY__),leaving=false;
  addEventListener('beforeunload',function(){leaving=true});addEventListener('pagehide',function(){leaving=true});addEventListener('pageshow',function(){leaving=false});
  window.__pbSend=function(message){
    if(!leaving){parent.postMessage(message,'*');return}
    try{parent.PB.lastMessage(__PB_GAME__,parent.structuredClone(message))}catch(error){console.warn('[PB] direct message failed',error)}
  };
  window.__pbSaveNow=function(data){
    if(leaving){
      try{var mine=parent.PB.savedText();if(parent.localStorage.getItem(__PB_KEY__)!==(mine===null?first:mine))return}
      catch(error){console.warn('[PB] direct save failed',error);return}
    }
    window.__pbSend({__pbSave:1,data:data});
  };
})();<\/script>`;

/* A broken stored save must not become a syntax error inside the game. */
function isJson(text) {
  try { JSON.parse(text); return true; } catch (error) { console.warn("[PB] unreadable local save ignored", error); return false; }
}

const isMuted = () => localStorage.getItem("pb_muted") === "1";

PB.instrument = (html) => {
  // Paket Express and Kart Lëtzebuerg report only finished shifts/races themselves; DOM polling would submit free-drive points or half-race clocks. Wou ass dat? reports its final itself (its HUD shows the running total).
  const automaticFeedback = ["paket-express", "kart-letzebuerg", "wou"].includes(PB.current?.id) ? "" : REPORTER.replace("__PB_GAME__", JSON.stringify(String(PB.current?.id || ""))) + SOUND.replace("__PB_MUTED__", isMuted() ? "true" : "false");
  // Test mode: the flag and the storage redirect come first, ahead of every other script of the game.
  let inject = testMode ? testModeInject(PB.current) : "";
  inject += `<script>window.addEventListener('message',function(event){
    if(event.source===parent&&event.data&&event.data.__pbStreak){
      window.__pbStreak=event.data.__pbStreak;
    }
  });<\/script>`;
  // hand the game its locally saved state (page must call onOpenGame BEFORE instrument)
  const g = PB.current;
  if (g) {
    inject += `<script>window.__pbHalloween=${halloweenVisible()};<\/script>`;
    inject += SAVE_NOW.replace(/__PB_GAME__/g, JSON.stringify(String(g.id))).replace(/__PB_KEY__/g, JSON.stringify((testMode ? TEST_SAVE_PREFIX : SAVE_PREFIX) + g.id));
    if (window.__pbStreak && !testMode) inject += `<script>window.__pbStreak=${JSON.stringify(window.__pbStreak)};<\/script>`;
    const sv = localStorage.getItem((testMode ? TEST_SAVE_PREFIX : SAVE_PREFIX) + g.id);
    if (sv && isJson(sv)) inject += `<script>window.__pbSave=${sv.replace(/</g, "\\u003c")};<\/script>`;
  }
  inject += automaticFeedback;   // after __pbSend, so the reporter's last score has its way out
  return html.includes("<head>") ? html.replace("<head>", "<head>" + inject) : inject + html;
};

/* The script that puts a game frame into test mode: the flag, then the storage redirect (arcade-kit.js owns its source). */
function testModeInject(game) {
  const shim = window.Arcade?.testStorageShim;
  let inject = `<script>window.__pbTestMode=true;<\/script>`;
  if (typeof shim === "function" && game) inject += `<script>(${shim.toString()})(${JSON.stringify(game.id)});<\/script>`;
  else console.warn("[Arcade] test mode storage redirect unavailable");
  return inject;
}

/* ---------------- open / close hooks ---------------- */
PB.onOpenGame = (g, options = {}) => {
  flushScores();                          // the previous game's scores go out before the mode flips
  dismissModeDialog(null);
  setTestMode(options.testMode === true);
  PB.current = g; savedText = null; gameOpenedAt = performance.now(); weeklyFinals = new Set(); touchStreak(); sessionBests = new Map(); activeBoard = null; renderGameBar(); resetGifts(); loadCloudSave(g); loadCloudResume(g); loadEventStatus();
};
PB.savedText = () => savedText;
/* a game's message handed over by a plain call while its frame unloads (SAVE_NOW above) */
PB.lastMessage = (id, d) => { if (PB.current?.id === id && isObject(d)) whileClosing(() => { onGameMessage(d); onScoreMessage(d); }); };
PB.onCloseGame = () => {
  dismissModeDialog(null);
  flushScores(); flushSave(); flushResume(); flushEvent(); netClose();
  resetResumeCache();
  PB.current = null; activeBoard = null; resetGifts(); setTestMode(false); updateSaveHint();
};
PB.registerStandalone = (g) => {
  setTestMode(window.__pbTestMode === true);   // set by arcade-kit.js from the arcade's choice
  PB.current = g;
  weeklyFinals = new Set();
  touchStreak();
  sessionBests = new Map();
  activeBoard = null;
  const chosen = window.Arcade?.getBoard?.();   // the game may have picked a board before this module loaded
  if (chosen) activeBoard = cleanBoard(g, chosen) || null;
  renderGameBar();
};
// Saves reach the cloud on a 3 s debounce; leaving the page inside that window
// (closing the tab, swiping the PWA away) would otherwise drop them from the
// cloud copy. Best effort -- the local copy is always written synchronously.
let isClosing = false;   // true only inside whileClosing: uploads then go out directly, as keepalive requests
function whileClosing(run) {
  const was = isClosing;
  isClosing = true;
  try { run(); } finally { isClosing = was; }
}
/* supabase-js waits for the session before it fetches, which a closing page never gets to: write the row ourselves. `failed` puts
 * it back in the queue for a page that was only hidden. shortcut: browsers cap keepalive bodies at 64 KB in flight; a larger save
 * fails here and reaches the cloud with the next normal save. */
function sendKeepalive(path, row, failed, method = "POST") {
  if (testMode || !session) return;
  const headers = { apikey: cfg.anonKey, Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=minimal" };
  fetch(`${cfg.url.replace(/\/$/, "")}/rest/v1/${path}`, { method, keepalive: true, headers, ...(row ? { body: JSON.stringify(row) } : {}) })
    .then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); })
    .catch((error) => { failed(); console.warn("[PB] last upload failed", { path, error }); });
}
const flushOnHide = () => whileClosing(() => { flushScores(); if (pendingSave) flushSave(); flushResume(); });
window.addEventListener("pagehide", flushOnHide);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushOnHide(); });

/* ---------------- game-state saves (progress, not just score) ----------------
 * Games post {__pbSave:1,data:{...}} → stored in localStorage always, and
 * upserted (debounced) to the game_saves table when signed in.
 * On open, the local save is injected inline; the cloud save is fetched and
 * delivered via {__pbLoadSave:1,data} — games keep whichever has more progress. */
const SAVE_PREFIX = "pb_save_";
let saveTimer = null, pendingSave = null, cloudSave;   // undefined = fetching, null = none
/* A save goes to the cloud only once this game's cloud row has been read (or there is none): until then an old copy on this device
 * cannot be told from a newer one, and it would replace it. "user:game" -> read; -> the content the cloud is known to hold. */
const cloudRead = new Set(), cloudHolds = new Map();
/* The updated_at values this device sent (the last few: a closing upload may never arrive). A row carrying one of them is this device's
 * own write; clocks of different devices are never compared. */
const SYNCED_PREFIX = "pb_synced_", SYNCED_KEPT = 10;
const saveKey = (gameId) => `${session.user.id}:${gameId}`;
/* the progress of a save, without the time it was written: an unchanged game pushes again on every hide */
function saveContent(data) {
  const { savedAt, ts, ...content } = data || {};
  return JSON.stringify(content);
}
function sentTimes(key) {
  try {
    const times = JSON.parse(localStorage.getItem(SYNCED_PREFIX + key) || "[]");
    return Array.isArray(times) ? times : [];
  } catch (error) { console.warn("[PB] sync marks unreadable", error); return []; }
}
function markSynced(gameId, updatedAt) {
  const key = saveKey(gameId);
  try { localStorage.setItem(SYNCED_PREFIX + key, JSON.stringify([...sentTimes(key), Date.parse(updatedAt)].slice(-SYNCED_KEPT))); }
  catch (error) { console.warn("[PB] sync mark not stored", error); }
}
function localSave(gameId) {
  try {
    const data = JSON.parse(localStorage.getItem(SAVE_PREFIX + gameId) || "null");
    return data && isSaveData(data) ? data : null;
  } catch (error) { console.warn("[PB] local save unreadable", error); return null; }
}
let lastPush = null;      // the newest save this game session pushed; delivered after the cloud copy (the game keeps whichever has more progress)

const MAX_MESSAGE_SIZE = 256 * 1024, MAX_SAVE_DEPTH = 32;
const MAX_SCORE = 1e300;   // any finite score up to 1e300 (scores.score is double precision); same limit in arcade-kit.js
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function isGameMessage(e) {
  const frame = document.getElementById("gf");
  return !!frame?.contentWindow && e.source === frame.contentWindow && e.origin === location.origin && isObject(e.data);
}
function isSaveData(data) {
  const seen = new Set();
  let size = 0;
  const check = (value, depth) => {
    if (depth > MAX_SAVE_DEPTH || ++size > MAX_MESSAGE_SIZE) return false;
    if (value === null || typeof value === "boolean") return true;
    if (typeof value === "number") return Number.isFinite(value);
    if (typeof value === "string") { size += value.length; return size <= MAX_MESSAGE_SIZE; }
    if (typeof value !== "object" || seen.has(value)) return false;
    if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype) return false;
    if (Array.isArray(value) && value.length > MAX_MESSAGE_SIZE) return false;
    seen.add(value);
    return Object.entries(value).every(([key, v]) => {
      size += key.length;
      return size <= MAX_MESSAGE_SIZE && check(v, depth + 1);
    });
  };
  return isObject(data) && check(data, 0);
}

let savedText = null;   // what the hub last wrote for the open game
function storeSave(g, data) {
  if (!isSaveData(data)) return;
  const json = JSON.stringify(data);
  if (json.length > MAX_MESSAGE_SIZE) return;
  if (testMode) {   // test saves stay on this device under their own key: no pb_save_*, no game_saves
    try { localStorage.setItem(TEST_SAVE_PREFIX + g.id, json); savedText = json; } catch (e) { console.warn("[PB] test save failed", e); }
    return;
  }
  try { localStorage.setItem(SAVE_PREFIX + g.id, json); savedText = json; } catch (e) { console.warn("[PB] local save failed", e); }
  pendingSave = { g, data: data };
  // Keep the cached cloud copy current: a game that reloads inside the frame asks again ({__pbWantSave})
  // and must get its latest progress, not the copy fetched when it was opened (its saves would then be
  // older than the server's and silently rejected by the keep-progress trigger).
  // The cached cloud copy stays as fetched. The game's own pushes are remembered next to it and handed back AFTER it: a game that boots with
  // its local save pushes it before it asks, and replacing the cloud copy with that push hid better cloud progress; handing back only
  // the cloud copy would on the other hand give a reloaded game something older than what this session already pushed. The games
  // keep the one with more progress, whatever the order.
  lastPush = data;
  savingGameId = g.id;
  updateSaveHint();
  if (isClosing) flushSave();
  else if (sb && session && !saveTimer) saveTimer = setTimeout(flushSave, 3000);
}
function onGameMessage(d) {
  const g = PB.current; if (!g) return;
  if (d.__pbSave === 1 && Object.keys(d).length === 2) storeSave(g, d.data);
  if (d && d.__pbWantSave === 1 && !testMode && cloudSave !== undefined) sendCloudSave();
  if (d.__pbResume === 1) onResumeMessage(g, d);
  if (d.__pbWantResume === 1 && !testMode && g.id === RESUME_GAME && resumeRows) sendCloudResume();
  if (d.__pbGiftReady === 1 && !testMode) {   // the idle game loaded its local save and asked for the cloud save (always in that order)
    giftFrameReady = true;
    postGifts();
    void deliverGifts();
  }
  if (d.__pbGiftApplied === 1 && !testMode && Number.isSafeInteger(d.id) && d.id > 0) void ackGift(d.id);
  if (d.__pbEvent && !testMode && eventGame(g) && halloweenVisible() && fullAccount()) {
    const event = d.__pbEvent;
    if (event.event === HALLOWEEN_EVENT && Number.isSafeInteger(event.count) && event.count > 0 && event.count <= 5) {
      queueEvents(event.count);
      scheduleEventFlush();
    }
  }
  if (d && d.__pbRpc) rpcCall(d.__pbRpc);
  if (d && d.__pbNet) {
    const n = d.__pbNet;
    if (n.op === "open" && /^[a-z0-9]{4,10}$/.test(n.code || "") && (n.role === "host" || n.role === "guest"))
      netOpen(n.code, n.role);
    else if (n.op === "send") netSend(n.d);
    else if (n.op === "close") netClose();
  }
}
window.addEventListener("message", (e) => { if (isGameMessage(e)) onGameMessage(e.data); });

/* ---------------- database bridge (PB.rpc) ----------------
 * A game iframe cannot reach Supabase: the client and the auth session live out
 * here. Games post {__pbRpc:{id,fn,args}} and get {__pbRpcRes:{id,data,error}}
 * back. Only the functions named below can be called -- never proxy an
 * arbitrary name, or a game becomes a general-purpose database console. */
const RPC_WHITELIST = new Set([
  "park_gallery", "park_layout", "publish_park", "unpublish_park", "like_park",
  "submit_daily_score", "daily_board",
  "ski_daily_submit", "ski_daily_board",      // Ski Alpen's Dagesfuerderung board (scripts/ski-daily-v1.sql)
  "ski_distance_submit", "ski_distance_board", // Ski Alpen's «Wäitste Skifuerer» (total km skied; scripts/ski-distance-v1.sql); the board is public to read
  // Wou ass dat? (scripts/wou-v1.sql): guests play too (p_anon); the server computes every score and writes the boards itself
  "wou_start", "wou_round", "wou_guess", "wou_summary", "wou_daily_status", "wou_daily_board",
]);
// Wou ass dat? in test mode: these calls go out signed OUT, as a guest game, so nothing reaches a board or the account's daily.
const GUEST_IN_TEST_RPC = new Set(["wou_start", "wou_round", "wou_guess", "wou_summary", "wou_daily_status"]);
// Writes (scores, publishing or liking a park) are refused in test mode; the read-only functions still work.
const TEST_MODE_BLOCKED_RPC = new Set(["submit_daily_score", "ski_daily_submit", "ski_distance_submit", "publish_park", "unpublish_park", "like_park"]);
const MAX_RPC_ARGS = 16;

function rpcPost(id, data, error) {
  const fr = document.getElementById("gf");
  try { fr.contentWindow.postMessage({ __pbRpcRes: { id, data, error } }, "*"); } catch {}
}

async function rpcCall(call) {
  const id = call && call.id;
  if (typeof id !== "number" && typeof id !== "string") return;
  if (!RPC_WHITELIST.has(call.fn)) { rpcPost(id, null, "forbidden"); return; }
  if (testMode && TEST_MODE_BLOCKED_RPC.has(call.fn)) { rpcPost(id, null, "test-mode"); return; }
  const args = call.args === undefined ? {} : call.args;
  if (!isObject(args) || Object.keys(args).length > MAX_RPC_ARGS || !isSaveData(args)) {
    rpcPost(id, null, "bad-args"); return;
  }
  if (["submit_daily_score", "daily_board", "ski_daily_submit", "ski_daily_board", "ski_distance_submit"].includes(call.fn) && !fullAccount()) { rpcPost(id, null, "not signed in"); return; }
  if (!sb) { rpcPost(id, null, "offline"); return; }
  try {
    const client = testMode && GUEST_IN_TEST_RPC.has(call.fn) ? await getNetClient() : sb;
    const { data, error } = await client.rpc(call.fn, args);
    rpcPost(id, error ? null : data, error ? error.message : null);
  } catch (err) { rpcPost(id, null, String(err && err.message || err)); }
}

/* ---------------- online play relay (PB.net) ----------------
 * Games post {__pbNet:{op:'open',code,role}} / {op:'send',d} / {op:'close'}.
 * We hold a Supabase realtime channel pbn_<gameId>_<code>; peer broadcasts come
 * back into the iframe as {__pbNetMsg:{r,d}}, presence as {__pbNetPeers:{n,roles}},
 * subscribe success as {__pbNetUp:1}, failures as {__pbNetErr}. Works signed out —
 * realtime broadcast only needs the anon key, on a dedicated non-persisting client
 * so we never touch the shared auth client's socket or its 10 msg/s default cap. */
let netChan = null, netClient = null, netRole = null;

async function getNetClient() {
  if (netClient) return netClient;
  const createClient = await getCreateClient();
  netClient = createClient(cfg.url.replace(/\/$/, ""), cfg.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    realtime: { params: { eventsPerSecond: 24 } },
  });
  return netClient;
}

function netPost(msg) {
  const fr = document.getElementById("gf");
  try { fr.contentWindow.postMessage(msg, "*"); } catch {}
}

async function netOpen(code, role) {
  netClose();
  if (!cloudEnabled) { netPost({ __pbNetErr: "offline" }); return; }
  const g = PB.current; if (!g) return;
  const client = await getNetClient();
  if (PB.current !== g) return;                      // game was closed while loading
  netRole = role;
  const ch = client.channel("pbn_" + g.id + "_" + code, {
    config: { presence: { key: role }, broadcast: { self: false } },
  });
  netChan = ch;
  ch.on("broadcast", { event: "d" }, (m) => netPost({ __pbNetMsg: m.payload }));
  ch.on("presence", { event: "sync" }, () => {
    const st = ch.presenceState();
    netPost({ __pbNetPeers: { n: Object.keys(st).length, roles: Object.keys(st) } });
  });
  ch.subscribe(async (status) => {
    if (status === "SUBSCRIBED") { try { await ch.track({ t: Date.now() }); } catch {} netPost({ __pbNetUp: 1 }); }
    else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") netPost({ __pbNetErr: status });
  });
}

function netSend(d) {
  if (!netChan || d === undefined) return;
  try { netChan.send({ type: "broadcast", event: "d", payload: { r: netRole, d } }); } catch {}
}

function netClose() {
  if (netChan) { try { netChan.unsubscribe(); } catch {} netChan = null; }
  netRole = null;
}

function sendCloudSave() {
  if (!cloudSave || !PB.current) return;
  const fr = document.getElementById("gf");
  try {
    fr.contentWindow.postMessage({ __pbLoadSave: 1, data: cloudSave }, "*");
    if (lastPush && lastPush !== cloudSave) fr.contentWindow.postMessage({ __pbLoadSave: 1, data: lastPush }, "*");
  } catch {}
}

async function flushSave() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  const p = pendingSave;
  if (!p || !sb || !session) return;
  const key = saveKey(p.g.id);
  if (!cloudRead.has(key)) return;   // stays pending (and in localStorage)
  pendingSave = null;
  const content = saveContent(p.data), held = cloudHolds.get(key);
  if (content === held) return;
  cloudHolds.set(key, content);
  const row = { user_id: session.user.id, game_id: p.g.id, data: p.data, updated_at: new Date().toISOString() };
  const failed = () => {
    cloudHolds.set(key, held);
    if (!pendingSave && PB.current === p.g) pendingSave = p;
  };
  markSynced(p.g.id, row.updated_at);
  if (isClosing) { sendKeepalive("game_saves?on_conflict=user_id,game_id", row, failed); return; }
  try {
    const { error } = await sb.from("game_saves").upsert(row, { onConflict: "user_id,game_id" });
    if (error) throw error;
  } catch (err) {
    failed();
    console.warn("[PB] save state failed", err);
  }
}

// Remote reload/close must also flush when the usual debounce already ran.
// Every validated __pbSave message writes localStorage before scheduling cloud work.
window.__pbFlushSave = async () => {
  const game = PB.current;
  if (!game || !sb || !session || testMode) return;
  if (pendingSave?.g !== game) {
    try {
      const json = localStorage.getItem(SAVE_PREFIX + game.id);
      const data = json ? JSON.parse(json) : null;
      if (json?.length <= MAX_MESSAGE_SIZE && isSaveData(data)) pendingSave = { g: game, data };
    } catch (error) { console.warn("[PB] remote save read failed", error); }
  }
  const board = activeGame();
  const scores = new Map(sessionBests);
  const best = localBest(board.id);
  if (!game.noScore && best !== null) scores.set(board.id, best);
  await Promise.all([
    flushScores(),
    flushSave(),
    flushResume(),
    ...Array.from(scores, ([id, score]) => saveCloud(id === board.id ? board : { ...game, id }, score)),
  ]);
};

/* A failed load would keep the whole session's progress on this device: try again while the game stays open. */
const RETRY_WAITS_MS = [5_000, 15_000, 60_000, 180_000];
let cloudFailed = false, cloudRetryTimer = null, cloudRetries = 0;
function retryCloudSave() {
  if (cloudFailed && PB.current) loadCloudSave(PB.current, true);
}
window.addEventListener("online", retryCloudSave);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") retryCloudSave(); });
async function loadCloudSave(g, isRetry = false) {
  const seq = ++cloudLoadSeq;
  clearTimeout(cloudRetryTimer);
  cloudFailed = false;
  cloudSave = undefined;
  if (!isRetry) { lastPush = null; cloudRetries = 0; }   // a retry hands the game the cloud copy, then its own newest push, as at the start
  giftCloudSettled = false;
  if (testMode || !sb || !session) { cloudSave = null; return; }
  const key = saveKey(g.id);
  cloudRead.delete(key); cloudHolds.delete(key);
  let row;
  try {
    const { data, error } = await sb.from("game_saves")
      .select("data,updated_at").eq("user_id", session.user.id).eq("game_id", g.id).maybeSingle();
    if (error) throw error;
    // A slow response for a game the player has already left must not land in
    // cloudSave: the next game's {__pbWantSave} would be answered with it and
    // could adopt another game's progress as its own.
    if (PB.current !== g || seq !== cloudLoadSeq) return;
    cloudSave = (data && data.data) || null;
    row = data;
  } catch (error) {
    // Not "settled": without knowing the cloud save, no gift may be applied (see deliverGifts).
    console.warn("[PB] cloud save load failed", { game: g.id, error });
    if (PB.current === g && seq === cloudLoadSeq) {
      cloudSave = null;
      cloudFailed = true;
      cloudRetryTimer = setTimeout(retryCloudSave, RETRY_WAITS_MS[Math.min(cloudRetries++, RETRY_WAITS_MS.length - 1)]);
    }
    return;
  }
  settleSave(g, key, row);
  sendCloudSave();
  giftCloudSettled = true;   // the cloud save is now posted to the frame (or the account has none): gifts may follow
  void deliverGifts();
}

/* more progress by the server trigger's own measure (game_saves_keep_progress): rebirth round, then total baked */
function isAhead(mine, row) {
  if (!Number.isFinite(mine?.tb) || !Number.isFinite(row.tb)) return false;
  const rounds = (mine.rbc || 0) - (row.rbc || 0);
  return rounds > 0 || (rounds === 0 && mine.tb > row.tb);
}
/* The cloud row is known now. This device's copy may go up if it is ahead, if this device wrote the row itself, or if
 * there is no row; otherwise whatever the game pushed before it saw the row is dropped, and only what it pushes after merging goes up. */
function settleSave(g, key, row) {
  cloudRead.add(key);
  const stored = localSave(g.id);
  const mine = !row?.data || sentTimes(key).includes(Date.parse(row.updated_at)) || isAhead(stored, row.data);
  if (row?.data) cloudHolds.set(key, saveContent(row.data));
  if (pendingSave?.g === g && !mine) pendingSave = null;
  if (row?.data && mine && stored) pendingSave = { g, data: stored };   // no row: the game's own push is enough
  if (pendingSave && !saveTimer) saveTimer = setTimeout(flushSave, 3000);   // time for the game to merge and push first
}

/* ---------------- running-service resume (Zuch & Tram Sim "Weiderfueren") ----------------
 * The game keeps its running service as a JSON snapshot in localStorage (pb_resume_<slot>). So that a ride started on one device
 * can be carried on from another, the game also posts {__pbResume:1, slot, data} (data = the snapshot text, or null = gone) and we
 * mirror it into game_resume (scripts/train-resume-v1.sql): at most once a minute per slot (latest wins), a delete at once, and
 * whatever is pending leaves on pagehide / hidden / __pbFlushSave / closing the game. On open (and on {__pbWantResume}) the user's
 * rows go back to the frame as {__pbLoadResume:1, rows:[{slot,data}]}; the game validates them like its own storage.
 * We also push a local snapshot the cloud does not have or has older (an old device that still holds a ride). Never in test mode,
 * never signed out. The table's trigger refuses an update with an older snap_at, so a late device cannot overwrite a newer ride. */
const RESUME_GAME = "train-sim";                 // the Zuch and the Tram tile both save under this id
const RESUME_SLOTS = ["train-sim", "train-sim_rail", "train-sim_tram"];   // localStorage key without RESUME_KEY_PREFIX (= game_resume.slot check)
const RESUME_KEY_PREFIX = "pb_resume_";
const RESUME_MAX_CHARS = 32768;                   // = the table's check on data
const RESUME_SYNC_MS = 60_000;
const RESUME_MAX_AGE_MS = 24 * 3600 * 1000;       // the game refuses older snapshots anyway: not worth a request
const RESUME_MESSAGE_KEYS = new Set(["__pbResume", "slot", "data", "upTo"]);
let resumeRows;                                   // undefined = fetching / not this game; else [{slot, data, at}] as last known (cloud + what we sent)
let resumeLoadSeq = 0, resumeTimer = null, resumeChain = Promise.resolve();
const resumePending = new Map();                  // slot -> { userId, data: string|null, at, upTo } not sent yet (latest wins)
const resumeSentAt = new Map();                   // slot -> ms of the last request (the throttle)

/* the snapshot's own time if `text` is a plausible snapshot (JSON object with a usable numeric "at"), else null */
function resumeSnapshotAt(text) {
  if (typeof text !== "string" || !text || text.length > RESUME_MAX_CHARS) return null;
  try {
    const snap = JSON.parse(text);
    return isObject(snap) && Number.isFinite(snap.at) && Number.isFinite(new Date(snap.at).getTime()) ? snap.at : null;
  } catch { return null; }
}
const isResumeTime = (ms) => Number.isFinite(ms) && Number.isFinite(new Date(ms).getTime());

/* a game message -> the operation to queue, or null if it is not well formed (nothing from the frame is trusted) */
function parseResumeMessage(d, userId) {
  if (!Object.keys(d).every((key) => RESUME_MESSAGE_KEYS.has(key)) || !RESUME_SLOTS.includes(d.slot)) return null;
  if (d.upTo !== undefined && !isResumeTime(d.upTo)) return null;
  if (d.data === null) return { userId, slot: d.slot, data: null, at: null, upTo: d.upTo ?? null };
  const at = resumeSnapshotAt(d.data);
  return at === null ? null : { userId, slot: d.slot, data: d.data, at, upTo: null };
}

/* the cached rows after an operation (a delete with upTo only removes a row that is not newer than it) */
function applyResumeOp(rows, op) {
  const others = rows.filter((row) => row.slot !== op.slot);
  const current = rows.find((row) => row.slot === op.slot);
  if (op.data !== null) return [...others, { slot: op.slot, data: op.data, at: op.at }];
  return current && op.upTo !== null && current.at > op.upTo ? rows : others;
}

function onResumeMessage(g, d) {
  if (g.id !== RESUME_GAME || testMode || !sb || !session) return;
  const op = parseResumeMessage(d, session.user.id);
  if (!op) { console.warn("[PB] resume message ignored", { slot: d.slot }); return; }
  queueResume(op);
}
function queueResume(op) {
  resumePending.set(op.slot, op);
  if (resumeRows) resumeRows = applyResumeOp(resumeRows, op);   // a frame that reloads and asks again must not get the row back that we just removed
  if (op.data === null) flushResume(true, op.slot);             // a delete does not wait
  else flushResume(isClosing);                                  // an upload goes at once if its minute is over (or now or never), else the timer takes it
}
/* sends what is pending: force = everything (or just `only`), otherwise only the slots whose minute is over; re-arms the timer for the rest */
function flushResume(force = true, only = null) {
  if (resumeTimer) { clearTimeout(resumeTimer); resumeTimer = null; }
  const now = Date.now();
  let nextWait = Infinity;
  for (const [slot, op] of [...resumePending]) {
    const wait = (resumeSentAt.get(slot) || 0) + RESUME_SYNC_MS - now;
    if (!(only ? slot === only : force || wait <= 0)) {
      if (wait > 0) nextWait = Math.min(nextWait, wait);
      continue;
    }
    resumePending.delete(slot);
    sendResume(op);
  }
  if (Number.isFinite(nextWait)) resumeTimer = setTimeout(() => flushResume(false), nextWait);
}
/* one request after the other, so a delete can never be overtaken by the upload before it */
function sendResume(op) {
  resumeSentAt.set(op.slot, Date.now());
  if (isClosing) { sendResumeKeepalive(op); return; }
  resumeChain = resumeChain.then(async () => {
    if (!sb || !session || session.user.id !== op.userId) return;   // signed out or switched account meanwhile: the next open reconciles
    try {
      let result;
      if (op.data === null) {
        let query = sb.from("game_resume").delete().eq("user_id", op.userId).eq("slot", op.slot);
        if (op.upTo !== null) query = query.lte("snap_at", new Date(op.upTo).toISOString());
        result = await query;
      } else {
        result = await sb.from("game_resume").upsert(
          { user_id: op.userId, slot: op.slot, data: op.data, snap_at: new Date(op.at).toISOString(), updated_at: new Date().toISOString() },
          { onConflict: "user_id,slot" });
      }
      if (result.error) throw result.error;
    } catch (error) {
      if (!resumePending.has(op.slot)) resumePending.set(op.slot, op);   // retried with the next save / flush (a newer one replaces it)
      console.warn("[PB] resume sync failed", { slot: op.slot, delete: op.data === null, error });
    }
  });
}

function sendResumeKeepalive(op) {
  if (session?.user?.id !== op.userId) return;
  const retry = () => { if (!resumePending.has(op.slot)) resumePending.set(op.slot, op); };
  if (op.data !== null) {
    sendKeepalive("game_resume?on_conflict=user_id,slot",
      { user_id: op.userId, slot: op.slot, data: op.data, snap_at: new Date(op.at).toISOString(), updated_at: new Date().toISOString() }, retry);
    return;
  }
  const upTo = op.upTo === null ? "" : `&snap_at=lte.${new Date(op.upTo).toISOString()}`;
  sendKeepalive(`game_resume?user_id=eq.${op.userId}&slot=eq.${op.slot}${upTo}`, null, retry, "DELETE");
}

/* rows from the database -> [{slot, data, at}], dropping everything that is not a usable snapshot */
function cleanResumeRows(data) {
  if (!Array.isArray(data)) return [];
  return data.filter((row) => isObject(row) && RESUME_SLOTS.includes(row.slot)).map((row) => ({ slot: row.slot, data: row.data, at: resumeSnapshotAt(row.data) }))
    .filter((row) => row.at !== null);
}
function sendCloudResume() {
  if (!resumeRows?.length || !PB.current || PB.current.id !== RESUME_GAME || testMode) return;
  try { document.getElementById("gf").contentWindow.postMessage({ __pbLoadResume: 1, rows: resumeRows.map(({ slot, data }) => ({ slot, data })) }, "*"); }
  catch (error) { console.warn("[PB] resume delivery failed", error); }
}
function resetResumeCache() {
  resumeLoadSeq += 1;   // a response that is still on its way belongs to a game that is gone
  resumeRows = undefined;
}
async function loadCloudResume(g) {
  const seq = ++resumeLoadSeq;
  resumeRows = undefined;
  if (g.id !== RESUME_GAME || testMode || !sb || !session) return;
  const userId = session.user.id;
  try {
    const { data, error } = await sb.from("game_resume").select("slot,data,snap_at").eq("user_id", userId);
    if (error) throw error;
    if (PB.current !== g || seq !== resumeLoadSeq || session?.user?.id !== userId || testMode) return;   // the player has left / switched game or account
    // what the frame sent while we were asking is newer than the answer
    resumeRows = [...resumePending.values()].reduce((rows, op) => applyResumeOp(rows, op), cleanResumeRows(data));
  } catch (error) {
    console.warn("[PB] cloud resume load failed", { game: g.id, error });
    return;
  }
  sendCloudResume();
  reconcileLocalResume(userId);
}
/* a local snapshot that is newer than the cloud row (or has none) goes up: this device holds a ride the others do not know yet */
function reconcileLocalResume(userId) {
  for (const slot of RESUME_SLOTS) {
    if (resumePending.has(slot)) continue;   // the frame already said something about this slot
    let text = null;
    try { text = localStorage.getItem(RESUME_KEY_PREFIX + slot); } catch (error) { console.warn("[PB] resume read failed", { slot, error }); }
    const at = resumeSnapshotAt(text);
    if (at === null || Date.now() - at > RESUME_MAX_AGE_MS) continue;
    const row = resumeRows.find((r) => r.slot === slot);
    if (row && row.at >= at) continue;
    queueResume({ userId, slot, data: text, at, upTo: null });
  }
}

/* ---------------- live gifts (admin -> the idle game that is open right now) ----------------
 * The admin queues a gift (game_gifts) and a `gift` client command; the command (client-commands.js) or the game's own
 * {__pbGiftReady} calls deliverGifts(): claim_game_gifts hands this game's pending gifts over exactly once, each one is
 * posted to the frame as {__pbGift,id,amount}, the game adds it, saves and answers {__pbGiftApplied,id}, which we
 * acknowledge (ack_game_gift). A gift the game confirmed twice is harmless (the game remembers the ids in its save).
 * ORDERING: gifts are claimed only when BOTH the game announced itself (its local save is loaded, the cloud save was
 * requested) AND this game's cloud save was loaded and posted to the frame (or the account has none). postMessage keeps
 * the order, so the game has run its applySave(cloud) before it sees a gift and nothing can wipe the gift afterwards. */
const GIFT_GAMES = new Set(["idle-empire", "cookie-clicker", "bus-tycoon", "park"]);   // park = Schueberfouer Tycoon (cash, 22 Oct 2026 + W7)
const GIFT_RESEND_MS = 10_000, GIFT_RESEND_MAX = 3;
let cloudLoadSeq = 0;
let giftFrameReady = false, giftCloudSettled = false, giftBusy = false, giftAgain = false;
const giftInflight = new Map();   // id -> { amount, tries }: posted to the frame, not yet confirmed
let giftTimer = null;

function resetGifts() {
  giftFrameReady = false; giftCloudSettled = false; giftAgain = false;
  giftInflight.clear();
  if (giftTimer) { clearTimeout(giftTimer); giftTimer = null; }
}

function postGifts() {
  const frame = document.getElementById("gf");
  if (!giftInflight.size || !frame?.contentWindow || !PB.current) return;
  for (const [id, gift] of giftInflight) {
    try { frame.contentWindow.postMessage({ __pbGift: 1, id, amount: gift.amount }, location.origin); }
    catch (error) { console.warn("[PB] gift post failed", { id, error }); }
  }
  scheduleGiftResend();
}

// A confirmation that never comes (frame reloading, message lost) is asked for again a few times; the game ignores repeats.
function scheduleGiftResend() {
  if (giftTimer || !giftInflight.size) return;
  giftTimer = setTimeout(() => {
    giftTimer = null;
    for (const [id, gift] of giftInflight) {
      if (gift.tries >= GIFT_RESEND_MAX) giftInflight.delete(id);   // stays "claimed": back to pending after 2 min, delivered next time
      else giftInflight.set(id, { ...gift, tries: gift.tries + 1 });
    }
    postGifts();
  }, GIFT_RESEND_MS);
}

async function deliverGifts() {
  const g = PB.current;
  if (!g || testMode || !GIFT_GAMES.has(g.id) || !sb || !session || !giftFrameReady || !giftCloudSettled) return;
  if (giftBusy) { giftAgain = true; return; }
  giftBusy = true;
  const userId = session.user.id;
  try {
    const { data, error } = await sb.rpc("claim_game_gifts", { p_game: g.id });
    if (error) throw error;
    // Left the game, signed out or reloaded the game meanwhile: the claimed gifts return to pending after 2 minutes.
    if (PB.current !== g || session?.user?.id !== userId || testMode || !giftFrameReady || !giftCloudSettled) return;
    for (const row of Array.isArray(data) ? data : []) {
      const id = Number(row?.id), amount = Number(row?.amount);
      if (!Number.isSafeInteger(id) || id < 1 || !Number.isFinite(amount) || amount <= 0) {
        console.warn("[PB] ignored a malformed gift", row);
        continue;
      }
      giftInflight.set(id, { amount, tries: 0 });
    }
    postGifts();
  } catch (error) {
    console.warn("[PB] claiming gifts failed", { game: g.id, error });
  } finally {
    giftBusy = false;
    if (giftAgain) { giftAgain = false; void deliverGifts(); }
  }
}
window.__pbDeliverGifts = deliverGifts;

async function ackGift(id) {
  giftInflight.delete(id);
  if (!sb || !session || testMode) return;
  try {
    const { error } = await sb.rpc("ack_game_gift", { p_id: id });
    if (error) throw error;
  } catch (error) {
    // The gift stays "claimed", returns to pending after 2 minutes and the game just confirms it again next time.
    console.warn("[PB] gift acknowledgement failed", { id, error });
  }
}

/* ---------------- receive scores from iframe or standalone games ---------------- */
function receiveScore(detail) {
  const base = PB.current;
  if (!base || base.noScore || testMode) return;   // test mode never counts
  let g = activeGame();
  if (detail?.board !== undefined) {   // a score tagged with its board: must be one this game owns
    if (!ownsBoard(base, detail.board)) { console.warn("[Arcade] ignored a score for a board this game does not own", detail.board); return; }
    g = detail.board === g.id ? g : { ...base, id: detail.board, name: base.name, format: activeBoard?.format || "" };
  }
  const score = detail?.score;
  if (!Number.isFinite(score) || Math.abs(score) > MAX_SCORE) return;
  if (detail.run !== undefined && (!Number.isSafeInteger(detail.run) || detail.run < 0)) return;
  if (detail.final === true) submitWeeklyRun(base, detail);
  if (!isBetter(g, score, sessionBests.has(g.id) ? sessionBests.get(g.id) : null)) return;
  sessionBests.set(g.id, score);
  setLocalBest(g, score);
  renderGameBar();
  if (sb && session) queueCloudScore(g, score, detail.final === true);
}
function onScoreMessage(d) {
  if ((d.__pbBoard === 1 || d.__pb === 1) && !fromCurrentGame(d)) { console.warn("[Arcade] ignored a message from a game that is no longer open", d.game); return; }
  if (d.__pbBoard === 1) { setActiveBoard(d.board); return; }
  if (d.__pb !== 1 || !Object.keys(d).every((key) => GAME_MESSAGE_KEYS.has(key))) return;
  receiveScore(d);
}
window.addEventListener("message", (e) => { if (isGameMessage(e)) onScoreMessage(e.data); });
window.addEventListener("arcade:score", (event) => receiveScore(event.detail));
window.addEventListener("arcade:board", (event) => setActiveBoard(event.detail?.board ?? null));

/* ---------------- cloud: auth + scores ---------------- */
async function getCreateClient() {
  if (window.supabase && window.supabase.createClient) return window.supabase.createClient;
  try {
    return (await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.1/+esm")).createClient;
  } catch {
    return (await import("https://esm.sh/@supabase/supabase-js@2.117.1")).createClient;
  }
}

async function initCloud() {
  if (!cloudEnabled) return;
  sb = await auth.client();
  const { data } = await sb.auth.getSession();
  applySession(data.session);
  sb.auth.onAuthStateChange((_e, s) => applySession(s));
}
function applySession(s) {
  const previousUserId = session?.user?.id || null;
  session = s || null;
  sessionKnown = true;
  username = s ? (s.user.user_metadata?.username || s.user.email) : null;
  renderAccount();
  renderGameBar();
  updateSaveHint();
  // Signed in while a game is open (e.g. opened it signed out on a new device):
  // fetch that account's cloud save now, so the game adopts it instead of the
  // fresh local progress. The server also refuses saves with less progress.
  const userId = session?.user?.id || null;
  if (userId !== previousUserId) {
    delete window.__pbStreak;
    try { document.getElementById("gf")?.contentWindow?.postMessage({ __pbStreak: null }, location.origin); }
    catch (error) { console.warn("[Arcade] streak clear failed", error); }
    eventStatus = null;
    if (eventTimer) clearTimeout(eventTimer);
    eventTimer = null;
    loadEventStatus();
  }
  if (userId && userId !== previousUserId && PB.current) { loadCloudSave(PB.current); loadCloudResume(PB.current); }
  if (PB.current) touchStreak();
  loadWeeklyHome();
}
function queueCloudScore(g, s, isFinal) {
  if (testMode) return;
  pendingScores.set(g.id, { g, s });
  const isFirst = !cloudBests.has(`${session.user.id}:${g.id}`);
  if (isFinal || isFirst || isClosing) { flushScores(); return; }
  if (!scoreTimer) scoreTimer = setTimeout(flushScores, SCORE_SYNC_MS);
}
function flushScores() {
  if (scoreTimer) { clearTimeout(scoreTimer); scoreTimer = null; }
  if (!pendingScores.size || !sb || !session) return Promise.resolve();
  const batch = [...pendingScores.values()];
  pendingScores = new Map();
  return Promise.all(batch.map(({ g, s }) => saveCloud(g, s)));
}
async function saveCloud(g, s) {
  if (testMode) return;
  try {
    const uid = session.user.id;
    const key = `${uid}:${g.id}`;
    const row = () => ({ user_id: uid, username, game_id: g.id, game_name: g.name, score: s, updated_at: new Date().toISOString() });
    if (isClosing) {   // no time to read first: the server keeps the better score (scripts/scores-keep-best.sql)
      const known = cloudBests.get(key);
      if (known !== undefined && known !== null && !isBetter(g, s, known)) return;
      cloudBests.set(key, s);
      sendKeepalive("scores?on_conflict=user_id,game_id", row(), () => { cloudBests.delete(key); pendingScores.set(g.id, { g, s }); });
      return;
    }
    if (!cloudBests.has(key)) {
      const { data: ex, error: readError } = await sb.from("scores")
        .select("score").eq("user_id", uid).eq("game_id", g.id).maybeSingle();
      if (readError && readError.code !== "PGRST116") throw readError;
      cloudBests.set(key, ex ? ex.score : null);
    }
    const known = cloudBests.get(key);
    if (known !== null && !isBetter(g, s, known)) return;
    cloudBests.set(key, s);   // the server keeps the better score if another device got further
    const { error } = await sb.from("scores").upsert(row(), { onConflict: "user_id,game_id" });
    if (error) { cloudBests.delete(key); throw error; }
    // A caught cheat gets its notice now, not on the next page load.
    import("./site-notice.js?v=5").then((m) => m.showFreshNotice(sb)).catch((e) => console.warn("[PB] notice check", e));
  } catch (err) { console.warn("[PB] save score failed", err); }
}
async function fetchBoard(g) {
  try {
    const { data, error } = await sb.from("scores")
      .select("user_id,username,score").eq("game_id", g.id).order("score", { ascending: Boolean(g.lowerIsBetter) }).limit(10);
    if (error) throw error;
    return data || [];
  } catch (error) {
    console.warn("[Arcade] leaderboard load failed", { id: g.id, error });
    return null;
  }
}

async function fetchBoardTags() {
  if (!sb || !session) return null;
  try {
    return await loadTags(sb);
  } catch (error) {
    console.warn("[Arcade] leaderboard tags unavailable", error);
    return null;
  }
}


/* ---------------- weekly runs and daily streak ---------------- */
let weeklyFinals = new Set();
const streakResults = new Map();
let homeWeekly = null;
const fullAccount = () => !!session && session.user.user_metadata?.account_kind !== "kart";

async function submitWeeklyRun(game, detail) {
  if (testMode || !sb || !fullAccount() || !Number.isFinite(detail.score) || detail.score < 0 || detail.score > MAX_SCORE) return;
  // Arcade supplies a run token. Retain the fallback for older cached game reporters.
  const key = `${session.user.id}:${game.id}:${detail.run ?? "legacy-" + detail.score}`;
  if (weeklyFinals.has(key)) return;
  weeklyFinals.add(key);
  const account = session;
  try {
    const weekly = await loadWeekly(sb, account);
    if (weekly?.gameId !== game.id || session?.user.id !== account.user.id) return;
    const { error } = await sb.rpc("submit_weekly_score", { p_game: game.id, p_score: detail.score });
    if (error) throw error;
  } catch (error) { console.warn("[Arcade] weekly score failed", error); }
}

function showStreakToast(copy) {
  document.getElementById("pbStreakToast")?.remove();
  const toast = document.createElement("div");
  toast.id = "pbStreakToast";
  toast.className = "pb-save-hint";
  toast.style.pointerEvents = "none";
  toast.setAttribute("role", "status");
  toast.textContent = copy;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function sendStreak() {
  if (!window.__pbStreak || !PB.current || testMode) return;
  try { document.getElementById("gf")?.contentWindow?.postMessage({ __pbStreak: window.__pbStreak }, location.origin); }
  catch (error) { console.warn("[Arcade] streak delivery failed", error); }
}

async function touchStreak() {
  if (testMode || !sb || !fullAccount() || !PB.current) return;
  const userId = session.user.id;
  if (streakResults.has(userId)) {
    const cached = streakResults.get(userId);
    if (cached) { window.__pbStreak = cached; sendStreak(); }
    return;
  }
  streakResults.set(userId, null);
  try {
    const { data, error } = await sb.rpc("touch_streak");
    if (error) throw error;
    if (!data || !Number.isFinite(data.streak) || !Number.isFinite(data.best)) throw new Error("Invalid streak result");
    const result = Object.freeze({ streak: data.streak, best: data.best });
    streakResults.set(userId, result);
    if (session?.user.id !== userId) return;
    window.__pbStreak = result;
    sendStreak();
    if (data.is_new_day) showStreakToast(arcadeText(data.streak === 1 && data.best > 1 ? "arc.streakNew" : "arc.streakDay", { n: data.streak }));
  } catch (error) {
    console.warn("[Arcade] streak unavailable", error);
    showStreakToast(arcadeText("arc.streakError"));
  }
}

document.getElementById("gf")?.addEventListener("load", sendStreak);

function renderWeeklyHome() {
  const card = document.getElementById("weeklyCard");
  if (!card || !homeWeekly) return;
  const game = window.arcadeGameById(homeWeekly.gameId);
  const thumb = window.ArcadeCatalogue.smallThumb(game.id);
  const joined = fullAccount();
  const details = joined ? weeklyRowsHtml(homeWeekly, 5) : `<p>${esc(arcadeText("arc.weeklySignin"))}</p>`;
  const boardAttrs = joined ? ` tabindex="0" role="region" aria-label="${esc(arcadeText("nav.leaderboard"))}"` : "";
  card.innerHTML = `<div class="weekly-feature">
    <div class="game-thumb"><span aria-hidden="true">${esc(game.emoji)}</span><img src="${esc(thumb)}" alt="" decoding="async" onerror="this.classList.add('failed')"></div>
    <div>
      <p class="weekly-label">${esc(arcadeText("arc.weeklyTitle"))}</p>
      <h2>${esc(game.name)}</h2>
      <p class="weekly-countdown" data-weekly-end="${esc(homeWeekly.endsAt)}">${esc(countdownText(homeWeekly.endsAt))}</p>
      <button type="button" class="ui-btn ui-btn--primary weekly-play">${esc(arcadeText("arc.weeklyPlay"))}</button>
    </div>
  </div><div class="weekly-aside"${boardAttrs}>${details}</div>`;
  card.querySelector(".weekly-play").onclick = () => window.openGame(window.arcadeGameIndex(game.id));
  card.hidden = false;
  window.__pbWeeklyGame = homeWeekly.gameId;
  window.applyFilters?.();
}

async function loadWeeklyHome() {
  const card = document.getElementById("weeklyCard");
  if (!card || !sb) return;
  const account = session;
  try {
    installWeeklyUi();
    const weekly = await loadWeekly(sb, account);
    if (session?.user.id !== account?.user.id) return;
    if (weekly && !window.arcadeGameById?.(weekly.gameId)) throw new Error("Unknown weekly game: " + weekly.gameId);
    homeWeekly = weekly;
    card.hidden = !weekly;
    renderWeeklyHome();
  } catch (error) {
    card.hidden = true;
    console.warn("[Arcade] weekly card unavailable", error);
  }
}
document.addEventListener("i18n:change", renderWeeklyHome);

/* ---------------- UI ---------------- */
function css() {
  const s = document.createElement("style");
  s.textContent = `
  .pb-acct{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:30px;border:2px solid var(--border);background:var(--card2);color:var(--text);font-weight:700;font-size:14px;cursor:pointer;font-family:'Nunito',sans-serif;white-space:nowrap}
  .pb-acct:hover{border-color:var(--accent2);color:var(--accent2)}
  .pb-modal{position:fixed;inset:0;background:rgba(0,0,0,.65);display:none;align-items:center;justify-content:center;z-index:3000;padding:18px}
  .pb-modal.open{display:flex}
  .pb-box{background:var(--card);border:1px solid rgba(255,255,255,.08);border-radius:16px;padding:26px 24px;width:340px;max-width:100%;font-family:'Nunito',sans-serif}
  .pb-box h3{margin:0 0 4px;font-family:'Fredoka',sans-serif;font-size:20px}
  .pb-tabs{display:flex;gap:8px;margin:14px 0}
  .pb-tab{flex:1;padding:8px;border-radius:10px;border:1px solid var(--border);background:transparent;color:var(--text2);cursor:pointer;font-weight:700;font-size:13px}
  .pb-tab.active{background:var(--accent);border-color:var(--accent);color:var(--accent-foreground,#fff)}
  .pb-box input{width:100%;background:var(--card2);border:1px solid var(--border);color:var(--text);border-radius:10px;padding:11px 12px;font-size:14px;margin-bottom:10px;font-family:'Nunito',sans-serif}
  .pb-go{width:100%;background:var(--accent);color:var(--accent-foreground,#fff);border:none;border-radius:10px;padding:12px;font-size:15px;font-weight:800;cursor:pointer}
  .pb-go:hover{filter:brightness(1.08)}
  .pb-msg{font-size:12.5px;margin-top:10px;min-height:16px}
  .pb-msg.err{color:#ff6b6b}.pb-msg.ok{color:var(--accent4)}
  .pb-x{float:right;background:none;border:none;color:var(--text2);font-size:20px;cursor:pointer;line-height:1}
  .pb-row{display:flex;align-items:center;justify-content:space-between;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.06);font-size:14px}
  .pb-row .r{width:26px;flex:none;color:var(--text2)}.pb-row .pb-name{min-width:0;flex:1;overflow-wrap:anywhere}.pb-row b{flex:none;margin-left:6px;color:var(--accent3);text-align:right;font-variant-numeric:tabular-nums;max-width:45%;min-width:0}
  .pb-link{color:var(--accent2);cursor:pointer;font-size:12.5px}
  .pb-save-hint{position:fixed;left:50%;bottom:max(14px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2500;display:flex;align-items:center;gap:10px;width:max-content;max-width:calc(100vw - 24px - env(safe-area-inset-left) - env(safe-area-inset-right));padding:8px 8px 8px 14px;border-radius:14px;background:var(--card,#161625);color:var(--text,#e8e8f0);border:1px solid var(--border,rgba(255,255,255,.14));box-shadow:0 10px 30px rgba(0,0,0,.4);font:600 13.5px/1.35 'Nunito',system-ui,sans-serif}
  .pb-save-hint__go{flex:none;min-height:44px;padding:0 16px;border:0;border-radius:10px;background:var(--accent,#6c5ce7);color:var(--accent-foreground,#fff);font:inherit;font-weight:800;cursor:pointer}
  .pb-mode{z-index:3100}
  .pb-mode__box{text-align:center}
  .pb-mode__box h3{margin-bottom:2px}
  .pb-mode__ask{margin:0 0 14px;color:var(--text2,#9a9ab8);font-size:14px}
  .pb-mode__box .pb-go{display:block;width:100%;margin:0 0 8px;min-height:46px;font-family:inherit}
  .pb-mode__box .pb-go kbd{margin-left:6px;padding:1px 6px;border-radius:6px;background:rgba(255,255,255,.2);font:700 11px/1.4 inherit;vertical-align:1px}
  .pb-mode__box .pb-mode__test{background:transparent;color:var(--text,#e8e8f0);box-shadow:inset 0 0 0 2px #ffcc00}
  .pb-mode__box .pb-mode__test kbd{background:rgba(255,204,0,.22)}
  .pb-mode__box .pb-go:focus-visible,.pb-mode__back:focus-visible{outline:3px solid var(--accent2,#4de8ff);outline-offset:2px}
  .pb-mode__note{margin:2px 0 12px;font-size:12.5px;line-height:1.4;color:var(--text2,#9a9ab8)}
  .pb-mode__back{display:inline-block;min-height:44px;padding:0 12px;background:none;border:0;font:inherit;font-size:13px}
  .pb-save-hint__x{flex:none;min-width:44px;min-height:44px;border:0;background:none;color:var(--text2,#9a9ab8);font-size:20px;cursor:pointer}`;
  document.head.appendChild(s);
}

function modal(html) {
  const m = document.createElement("div");
  m.className = "pb-modal";
  m.innerHTML = `<div class="pb-box">${html}</div>`;
  m.addEventListener("click", (e) => { if (e.target === m) m.classList.remove("open"); });
  document.body.appendChild(m);
  return m;
}

let authModal, boardModal;
/* Two-language text (lang.js): L("Luxembourgish", "English") answers in the active language. */
const L = (lb, en) => (window.SiteLang?.get() === "en" ? en : lb);
function renderAccount() {
  let btn = document.getElementById("pbAcct");
  if (!btn) {
    const host = document.querySelector(".header-right") || document.querySelector(".header-inner");
    if (!host) return;
    btn = document.createElement("button");
    btn.id = "pbAcct"; btn.className = "pb-acct";
    btn.onclick = openAuth;
    host.appendChild(btn);
  }
  btn.textContent = session ? username : arcadeText("auth.signinShort");
}

document.addEventListener("i18n:change", () => { try { renderAccount(); } catch (error) { console.warn("[Arcade] account button", error); } });

function openAuth() {
  if (session) {
    authModal.querySelector(".pb-box").innerHTML =
      `<button class="pb-x">&times;</button><h3>${L("Ugemellt", "Signed in")}</h3>
       <p style="color:var(--text2);font-size:13px">${L("als", "as")} <b>${esc(username)}</b></p>
       <button class="pb-go" id="pbOut">${L("Ofmellen", "Sign out")}</button>`;
    authModal.querySelector(".pb-x").onclick = () => authModal.classList.remove("open");
    authModal.querySelector("#pbOut").onclick = async () => { await sb.auth.signOut(); authModal.classList.remove("open"); };
    authModal.classList.add("open");
    return;
  }
  let mode = "in";
  const draw = () => {
    authModal.querySelector(".pb-box").innerHTML = `
      <button class="pb-x">&times;</button>
      <h3>Arcade</h3>
      <div class="pb-tabs">
        <button class="pb-tab ${mode==='in'?'active':''}" data-m="in">${L("Umellen", "Sign in")}</button>
        <button class="pb-tab ${mode==='up'?'active':''}" data-m="up">${L("Kont erstellen", "Create account")}</button>
      </div>
      ${mode==='up'?'<input id="pbUser" placeholder="${L("Benotzernumm", "Username")}" maxlength="24" autocomplete="username">':''}
      <input id="pbEmail" type="email" placeholder="${L("E-Mail", "Email")}" autocomplete="email">
      <input id="pbPass" type="password" placeholder="${L("Passwuert (mindestens 6)", "Password (at least 6)")}" autocomplete="current-password">
      <button class="pb-go">${mode==='up'?L("Kont erstellen", "Create account"):L("Umellen", "Sign in")}</button>
      <div class="pb-msg" id="pbMsg"></div>`;
    const box = authModal.querySelector(".pb-box");
    box.querySelector(".pb-x").onclick = () => authModal.classList.remove("open");
    box.querySelectorAll(".pb-tab").forEach((t) => t.onclick = () => { mode = t.dataset.m; draw(); });
    box.querySelector(".pb-go").onclick = submit;
  };
  const submit = async () => {
    const msg = document.getElementById("pbMsg");
    const email = val("pbEmail"), pass = val("pbPass");
    msg.className = "pb-msg";
    if (!email || pass.length < 6) { msg.className = "pb-msg err"; msg.textContent = L("Gëff eng E-Mail an e Passwuert mat mindestens 6 Zeechen an.", "Enter an email and a password with at least 6 characters."); return; }
    msg.textContent = "…";
    try {
      if (mode === "up") {
        const uname = val("pbUser") || email.split("@")[0];
        const { data, error } = await sb.auth.signUp({ email, password: pass, options: { data: { username: uname } } });
        if (error) throw error;
        if (!data.session) { msg.className = "pb-msg ok"; msg.textContent = L("Kont erstallt. Bestätegt deng E-Mail, dann mell dech un.", "Account created. Confirm your email, then sign in."); return; }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password: pass });
        if (error) throw error;
      }
      authModal.classList.remove("open");
    } catch (e) { msg.className = "pb-msg err"; msg.textContent = e.message || L("Et ass eppes schifgaangen.", "Something went wrong."); }
  };
  draw();
  authModal.classList.add("open");
}

/* Shared in-game bar: back, title, best, leaderboard, restart, mute. */
let mountedGameBar = null;
function renderGameBar() {
  const gh = document.getElementById("gh");
  const g = PB.current;
  if (gh && g && window.Arcade) {
    mountedGameBar = window.Arcade.mountBar({
      host: gh,
      title: g.name,
      noScore: g.noScore || !cloudEnabled,
      badge: testMode,
      langSwitch: true,
      restart: true,
      onBack: (event) => { event.preventDefault(); window.closeGame?.(); },
      onLeaderboard: openBoard,
      onRestart: () => {
        try { document.getElementById("gf")?.contentWindow?.postMessage({ __pbCommand: "restart" }, "*"); }
        catch (error) { console.warn("[Arcade] restart message failed", error); }
      },
      onMute: (muted) => {
        try { document.getElementById("gf")?.contentWindow?.postMessage({ __pbSndMute: muted }, "*"); }
        catch (error) { console.warn("[Arcade] mute message failed", error); }
      },
    });
  }
  renderEventChip();
  const best = mountedGameBar?.best || document.getElementById("arcadeBest");
  const shown = activeGame();
  if (!best || !shown || shown.noScore) return;
  if (testMode) { best.textContent = ""; return; }   // a test play has no best
  const stored = localBest(shown.id);
  const sessionBest = sessionBests.has(shown.id) ? sessionBests.get(shown.id) : null;
  const value = sessionBest !== null && isBetter(shown, sessionBest, stored) ? sessionBest : stored;
  best.innerHTML = value === null ? "" : (window.SiteLang?.get?.() === "en" ? "Best: " : "Rekord: ") + (SCORE_FORMATS[shown.format] ? esc(formatScore(shown, value)) : scoreHtml(value));
}

/* Halloween preview affects the visuals; the server decides whether catches count. */
const HALLOWEEN_EVENT = "halloween-2026", EVENT_FLUSH_MS = 6000, EVENT_BATCH_MAX = 5;
let eventStatus = null, eventTimer = null, eventBusy = false, eventLastCall = 0;
/* Pumpkins not yet sent, per account. They wait on the device (the server takes one call every 5 s, so a closing page cannot send
 * them) and leave the queue before their call: counted at most once. */
const eventQueueKey = () => `pb_event_queue_${HALLOWEEN_EVENT}_${session?.user?.id}`;
function eventQueued() {
  try { return Math.max(0, Math.floor(Number(localStorage.getItem(eventQueueKey()))) || 0); }
  catch (error) { console.warn("[Arcade] event queue unreadable", error); return 0; }
}
function queueEvents(change) {
  try { localStorage.setItem(eventQueueKey(), String(Math.max(0, eventQueued() + change))); }
  catch (error) { console.warn("[Arcade] event queue not stored", error); }
}
function halloweenVisible() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Luxembourg", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const day = `${date.year}-${date.month}-${date.day}`;
  return new URLSearchParams(location.search).get("halloween") === "1" || (day >= "2026-10-24" && day <= "2026-11-02");
}
function eventGame(game) { return game?.id === "cookie-clicker" || game?.id === "idle-empire" || game?.id === "bus-tycoon"; }
function renderEventChip() {
  const host = document.getElementById("gh");
  document.getElementById("pbEventChip")?.remove();
  const banner = document.getElementById("halloweenBanner");
  if (banner) { banner.hidden = !halloweenVisible(); banner.textContent = arcadeText("arc.halloweenBanner"); }
  if (!host || testMode || !eventGame(PB.current) || !halloweenVisible() || (fullAccount() && eventStatus?.active === false && new URLSearchParams(location.search).get("halloween") !== "1")) return;
  const chip = document.createElement("div");
  chip.id = "pbEventChip"; chip.className = "arcade-context"; chip.setAttribute("role", "status");
  chip.textContent = fullAccount() ? `🎃 ${eventStatus?.count ?? 0} / ${eventStatus?.goal ?? 50}` : arcadeText("arc.halloweenSignin");
  host.append(chip);
}
async function loadEventStatus() {
  renderEventChip();
  if (!sb || !fullAccount() || !halloweenVisible()) return;
  const userId = session.user.id;
  try {
    const { data, error } = await sb.rpc("event_status", { p_event: HALLOWEEN_EVENT });
    if (error) throw error;
    if (session?.user?.id !== userId) return;
    eventStatus = data; renderEventChip();
    if (eventQueued()) { eventLastCall = Date.now(); scheduleEventFlush(); }   // left from last time: after the server's 5 s
  } catch (error) { console.warn("[Arcade] event status unavailable", error); }
}
function scheduleEventFlush() {
  if (eventTimer || eventBusy || !eventQueued()) return;
  eventTimer = setTimeout(() => { eventTimer = null; flushEvent(); }, Math.max(0, EVENT_FLUSH_MS - (Date.now() - eventLastCall)));
}
async function flushEvent() {
  if (!eventQueued() || eventBusy || !sb || !fullAccount()) return;
  if (Date.now() - eventLastCall < EVENT_FLUSH_MS) { scheduleEventFlush(); return; }
  if (eventTimer) clearTimeout(eventTimer);
  eventTimer = null;
  const count = Math.min(EVENT_BATCH_MAX, eventQueued()), userId = session.user.id;
  queueEvents(-count); eventBusy = true; eventLastCall = Date.now();
  try {
    const { data, error } = await sb.rpc("add_event_progress", { p_event: HALLOWEEN_EVENT, p_count: count });
    if (error) throw error;
    if (session?.user?.id !== userId) return;
    if (data?.badge && !eventStatus?.badge) showStreakToast(arcadeText("arc.halloweenEarned"));
    eventStatus = data; renderEventChip();
  } catch (error) {
    // only a refusal goes back: after a lost connection the server may have counted it
    if (session?.user?.id === userId && error?.code) queueEvents(count);
    console.warn("[Arcade] event progress failed", error);
  } finally { eventBusy = false; scheduleEventFlush(); }
}
document.addEventListener("i18n:change", renderEventChip);
// the game bar keeps its title element: follow the language (English names come from the catalogue)
document.addEventListener("i18n:change", () => {
  const title = document.querySelector("#gh .arcade-bar__title");
  if (title && PB.current?.name) title.textContent = PB.current.name;
});
document.addEventListener("DOMContentLoaded", renderEventChip);

async function openBoard() {
  const g = activeGame(); if (!g || g.noScore) return;
  boardModal.querySelector(".pb-box").innerHTML =
    `<button class="pb-x">&times;</button><h3>🏆 ${esc(g.name)}</h3><div id="pbBoardList" style="margin-top:12px;color:var(--text2)">Loading…</div>`;
  boardModal.querySelector(".pb-x").onclick = () => boardModal.classList.remove("open");
  boardModal.classList.add("open");
  if (PB.current && PB.current.id === "ski") renderSkiDistance();
  const [rows, tagData] = await Promise.all([fetchBoard(g), fetchBoardTags()]);
  const list = document.getElementById("pbBoardList");
  if (!list) return;
  if (rows === null) {
    list.textContent = "Leaderboard unavailable right now. Please try again.";
    return;
  }
  if (!rows.length) {
    list.innerHTML = session
      ? "No scores yet — be the first!"
      : `No scores yet. <span class="pb-link" id="pbSignin">Sign in</span> to get on the board.`;
    const si = document.getElementById("pbSignin"); if (si) si.onclick = () => { boardModal.classList.remove("open"); openAuth(); };
    return;
  }
  const visibleTagData = session ? tagData : null;
  list.innerHTML = rows.map((r, i) => boardRowHtml(g, r, i, visibleTagData)).join("") +
    (SCORE_FORMATS[g.format] ? "" : scoreKeyHtml(rows.map((row) => row.score)));
}
PB.openBoard = openBoard;

/* Ski Alpen: under the piste board of the 🏆 dialog, «Wäitste Skifuerer» = the total distance skied (top 20 + your place). The server
 * function is public to read (guests see it, only signed-in players are on it); the game posts the km itself (RPC bridge above). */
async function renderSkiDistance() {
  const box = boardModal.querySelector(".pb-box");
  if (!box) return;
  const host = document.createElement("div");
  host.id = "pbSkiDist"; host.style.marginTop = "18px";
  host.innerHTML = `<h3 style="font-size:16px">${L("Wäitste Skifuerer", "Farthest skiers")} <span style="font-weight:400;color:var(--text2)">· ${L("km gefuer", "km skied")}</span></h3><div class="pb-skidist" style="margin-top:8px;color:var(--text2)">${L("Gëtt gelueden …", "Loading …")}</div>`;
  box.appendChild(host);
  const body = host.querySelector(".pb-skidist");
  const km = (m) => (Math.max(0, Number(m) || 0) / 1000).toLocaleString(L("de-LU", "en-GB"), { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " km";
  try {
    if (!sb) throw new Error("offline");
    const { data, error } = await sb.rpc("ski_distance_board", {});
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    if (!rows.length) { body.textContent = L("Nach keen gefuer. Sief deen éischten!", "Nobody has skied yet. Be the first!"); return; }
    let prev = 0;
    const lines = rows.map((r) => {
      const gap = prev && r.rank > prev + 1 ? `<div style="text-align:center;opacity:.6">…</div>` : "";
      prev = r.rank;
      return `${gap}<div class="pb-skidist-row" data-rank="${esc(String(r.rank))}" style="display:flex;gap:10px;padding:3px 0;${r.is_self ? "font-weight:700;color:var(--text)" : ""}"><span style="width:2.2em">${esc(String(r.rank))}.</span><span style="flex:1">${esc(String(r.username || "?"))}${r.is_self ? " (du)" : ""}</span><span>${esc(km(r.metres))}</span></div>`;
    });
    body.innerHTML = lines.join("");
  } catch (error) {
    console.warn("[Arcade] ski distance board unavailable", error);
    body.textContent = L("D'Klassement ass grad net erreechbar.", "The ranking is not available right now.");
  }
}

/* ---------------- mode prompt: Test mode or Normal (owner only) ---------------- */
const MODE_COPY = Object.freeze({
  lb: Object.freeze({ ask: "Wéi wëlls du spillen?", normal: "Normal spillen", test: "🧪 Test-Modus", back: "‹ Zréck",
    note: "Alles fräigeschalt, zielt net fir d'Leaderboard, däi richtege Spillstand bleift onberéiert." }),
  de: Object.freeze({ ask: "Wie möchtest du spielen?", normal: "Normal spielen", test: "🧪 Test-Modus", back: "‹ Zurück",
    note: "Alles freigeschaltet, zählt nicht fürs Leaderboard, dein echter Spielstand bleibt unberührt." }),
  en: Object.freeze({ ask: "How do you want to play?", normal: "Play normally", test: "🧪 Test mode", back: "‹ Back",
    note: "Everything unlocked, doesn't count for any leaderboard, your real progress stays untouched." }),
});
let modeDialog = null;   // { el, game, resolve, cleanup }

/* The arcade owner is the account signed in as OWNER_EMAIL. The live session wins; until it has loaded, the session
 * Supabase stored on this device answers (same approach as the owner preview in pixelbreak.html). */
function storedSessionEmail() {
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!/^sb-.+-auth-token$/.test(key)) continue;
      return JSON.parse(localStorage.getItem(key) || "null")?.user?.email || "";
    }
  } catch (error) { console.warn("[Arcade] stored session unreadable", error); }
  return "";
}
PB.isOwner = () => String((sessionKnown ? session?.user?.email : storedSessionEmail()) || "").toLowerCase() === OWNER_EMAIL;

function lastMode() {
  try { return localStorage.getItem(MODE_LAST_KEY) === "test" ? "test" : "normal"; }
  catch (error) { console.warn("[Arcade] last mode unreadable", error); return "normal"; }
}

function dismissModeDialog(result) {
  const dialog = modeDialog;
  if (!dialog) return;
  modeDialog = null;
  dialog.cleanup();
  dialog.resolve(result);
}

/* Resolves true = test mode, false = normal, null = cancelled (Back or Escape). Non-owners resolve false at once. */
function askMode(game) {
  dismissModeDialog(null);
  return new Promise((resolve) => {
    const copy = MODE_COPY[hintLanguage()];
    const opener = document.activeElement;
    const el = document.createElement("div");
    el.className = "pb-modal open pb-mode";
    el.innerHTML = `<div class="pb-box pb-mode__box" role="dialog" aria-modal="true" aria-labelledby="pbModeT" aria-describedby="pbModeN">
      <h3 id="pbModeT">${esc(game.name)}</h3>
      <p class="pb-mode__ask">${esc(copy.ask)}</p>
      <button type="button" class="pb-go pb-mode__normal" data-mode="normal">${esc(copy.normal)} <kbd>Enter</kbd></button>
      <button type="button" class="pb-go pb-mode__test" data-mode="test">${esc(copy.test)} <kbd>T</kbd></button>
      <p class="pb-mode__note" id="pbModeN">${esc(copy.note)}</p>
      <button type="button" class="pb-link pb-mode__back" data-mode="back">${esc(copy.back)}</button>
    </div>`;
    const buttons = [...el.querySelectorAll("button")];
    const choose = (mode) => {
      if (mode === "back") { dismissModeDialog(null); opener?.isConnected && opener.focus?.(); return; }
      try { localStorage.setItem(MODE_LAST_KEY, mode); } catch (error) { console.warn("[Arcade] last mode not saved", error); }
      dismissModeDialog(mode === "test");
    };
    const onClick = (event) => {
      const button = event.target.closest("button[data-mode]");
      if (!button) return;
      choose(button.dataset.mode);
    };
    const onKey = (event) => {
      // Enter held down on the game card repeats into the dialog: only a fresh press may choose.
      if (event.repeat && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); return; }
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); choose("back"); return; }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "t" || event.key === "T") { event.preventDefault(); event.stopPropagation(); choose("test"); return; }
      if (event.key === "n" || event.key === "N") { event.preventDefault(); event.stopPropagation(); choose("normal"); return; }
      if (event.key === "Tab") {   // keep focus inside the dialog
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        else if (!el.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
      }
    };
    el.addEventListener("click", onClick);
    window.addEventListener("keydown", onKey, true);
    document.body.appendChild(el);
    const preferred = el.querySelector(lastMode() === "test" ? ".pb-mode__test" : ".pb-mode__normal");
    preferred.focus();
    modeDialog = {
      game, resolve,
      cleanup() { window.removeEventListener("keydown", onKey, true); el.remove(); },
    };
  });
}

PB.chooseMode = (game) => (game && PB.isOwner() ? askMode(game) : Promise.resolve(false));
PB.setStandaloneTest = (id, on) => {
  try {
    if (on) sessionStorage.setItem(TEST_TOKEN_KEY, id);
    else sessionStorage.removeItem(TEST_TOKEN_KEY);
  } catch (error) { console.warn("[Arcade] test mode hand-over failed", error); }
};
// Back on the hub: a hand-over token from an earlier href game must not outlive its visit.
if (document.getElementById("gf")) PB.setStandaloneTest("", false);

/* ---------------- sign-in hint ----------------
 * A game that saves progress while nobody is signed in keeps it on this device
 * only, so a player on a new device sees 0 and thinks it is gone. Say so. */
const SAVE_HINT_TEXT = Object.freeze({
  lb: Object.freeze({ msg: "Mell dech un, fir däi Spillstand ze lueden an op all Apparat ze späicheren.", go: "Umellen" }),
  de: Object.freeze({ msg: "Melde dich an, um deinen Spielstand zu laden und auf allen Geräten zu speichern.", go: "Anmelden" }),
  en: Object.freeze({ msg: "Sign in to load your progress and keep it on every device.", go: "Sign in" }),
});
let saveHintDismissed = false;
let savingGameId = null;   // the open game has posted a progress save

function hintLanguage() {
  const langs = ["lb", "en"];
  if (langs.includes(window.I18N?.lang)) return window.I18N.lang;
  try {
    const saved = localStorage.getItem("site_lang");
    if (langs.includes(saved)) return saved;
  } catch (error) {
    console.warn("[Arcade] hint language", error);
  }
  return "lb";
}

function updateSaveHint() {
  const show = cloudEnabled && !session && !!PB.current && PB.current.id === savingGameId && !saveHintDismissed;
  let hint = document.getElementById("pbSaveHint");
  if (!show) { hint?.remove(); return; }
  if (hint) return;
  const copy = SAVE_HINT_TEXT[hintLanguage()];
  hint = document.createElement("div");
  hint.id = "pbSaveHint";
  hint.className = "pb-save-hint";
  hint.setAttribute("role", "status");
  hint.innerHTML = `<span>💾 ${esc(copy.msg)}</span><button type="button" class="pb-save-hint__go">${esc(copy.go)}</button><button type="button" class="pb-save-hint__x" aria-label="OK">&times;</button>`;
  hint.querySelector(".pb-save-hint__go").onclick = () => openAuth();
  hint.querySelector(".pb-save-hint__x").onclick = () => { saveHintDismissed = true; hint.remove(); };
  document.body.appendChild(hint);
}

/* ---------------- helpers ---------------- */

function boardRowHtml(g, row, index, tagData) {
  const tagRow = tagData?.byUserId?.[row.user_id];
  const tagMarkup = tagRow ? tagsHtml(tagRow) : "";
  return `<div class="pb-row"><span class="r">${index + 1}</span><span class="pb-name">${esc(row.username || "anon")}${tagMarkup}</span><b>${SCORE_FORMATS[g.format] ? esc(formatScore(g, row.score)) : scoreHtml(row.score)}</b></div>`;
}


const esc = (s) => (s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const val = (id) => (document.getElementById(id)?.value || "").trim();

/* ---------------- boot ---------------- */
css();
authModal = modal("");
boardModal = modal("");
if (cloudEnabled) initCloud().catch((e) => console.warn("[PB] cloud init failed", e));
