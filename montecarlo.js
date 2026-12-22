/* montecarlo.html — score sheet of the card game Montecarlo ("Kein Stich"), for two accounts only.
 * RLS on montecarlo_games is the real gate (scripts/montecarlo-v1.sql); the check here only spares others a request.
 * Views by hash: "" = home, "#new" = choose players, "#g=<id>" = one game. State is replaced by update(), render() redraws.
 * Every change goes to localStorage first and leaves it once the server has it, so a dead connection loses nothing. */
import * as auth from "./auth.js?v=51";
import * as R from "./montecarlo-rules.js?v=1";

const PLAYERS_ALLOWED = ["a40ba59a-3460-4ef2-a8e8-3db0c91eac66", "5761a2c5-d0fe-48b2-8f75-04bebcff641e"];
const TABLE = "montecarlo_games";
const COLUMNS = "id,played_at,players,scores,note,rev,created_at";
const DRAFTS_KEY = "mc_drafts";
const REFRESH_MS = 15000;
const RESUME_MS = 7 * 86400000;      /* an unfinished game is offered on the home view for a week */
const REGULAR_GAMES = 5;             /* fewer games = a guest: not in the ranking */
const LIST_STEP = 15;
const NAME_MAX = 16;
const DUPLICATE = "23505";
const TZ = "Europe/Luxembourg";
const SUITS = ["♠", "♥", "♣", "♦"];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (n) => (n === null ? "·" : String(n).replace("-", "−").replace(".", ","));
const both = (names) => names.join(" & ");
const dayParts = new Intl.DateTimeFormat("de-LU", { timeZone: TZ, day: "numeric", month: "numeric", year: "2-digit" });
const timeParts = new Intl.DateTimeFormat("de-LU", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayLabel = (iso) => (iso ? dayParts.format(new Date(iso)) : "ouni Datum");
const yearOf = (game) => (game.played_at ? new Intl.DateTimeFormat("en", { timeZone: TZ, year: "numeric" }).format(new Date(game.played_at)) : "");

let sb = null;
let state = { ready: false, games: [], year: "", shown: LIST_STEP, chosen: null, extra: [], sheet: null, celebrate: "" };
const update = (patch) => { state = { ...state, ...patch }; render(); };
const gameById = (id) => state.games.find((g) => g.id === id);
const kept = () => state.games.filter((g) => !g.deleted);   /* a deleted game leaves the list before the server has answered */
const routeId = () => (location.hash.startsWith("#g=") ? location.hash.slice(3) : "");

/* ---------- saving ---------- */
let unsent = new Set();
let sending = false;

function readDrafts() {
  try { return JSON.parse(localStorage.getItem(DRAFTS_KEY) || "[]"); } catch (error) { console.warn("montecarlo: drafts unreadable", error); return []; }
}
function storeDrafts() {
  const drafts = state.games.filter((g) => unsent.has(g.id));
  try {
    if (drafts.length) localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
    else localStorage.removeItem(DRAFTS_KEY);
  } catch (error) { console.warn("montecarlo: drafts not stored", error); }
}
function putGame(game) {
  const known = state.games.some((g) => g.id === game.id);
  state = { ...state, games: known ? state.games.map((g) => (g.id === game.id ? game : g)) : [game, ...state.games] };
}
function change(game, patch = {}) {
  putGame(game);
  unsent.add(game.id);
  storeDrafts();
  update(patch);
  flush();
}
function showUnsaved(text) { $("sync").textContent = text; $("sync").hidden = !text; }

/* Sends one game. rev guards against two phones: an update only lands on the version we started from. */
async function send(game) {
  const row = { played_at: game.played_at, players: game.players, scores: game.scores, note: game.note, deleted: !!game.deleted };
  if (game.rev === null) {
    const { error } = await sb.from(TABLE).insert({ ...row, id: game.id, rev: 0 });
    if (!error) return { ...game, rev: 0 };
    if (error.code !== DUPLICATE) throw error;   /* duplicate = an earlier try arrived, only its answer got lost */
  }
  const rev = game.rev ?? 0;
  const { data, error } = await sb.from(TABLE).update({ ...row, rev: rev + 1 }).eq("id", game.id).eq("rev", rev).select("rev");
  if (error) throw error;
  if (data.length) return { ...game, rev: rev + 1 };
  const { data: server, error: readError } = await sb.from(TABLE).select(COLUMNS + ",deleted").eq("id", game.id).single();
  if (readError) throw readError;
  const merged = { ...R.mergeGames(server, game), deleted: server.deleted || !!game.deleted };
  const differs = JSON.stringify(merged.scores) !== JSON.stringify(game.scores);
  if (differs) toast("Dëst Spill gouf och op engem aneren Apparat geännert. Kuck d'Zuelen nach eng Kéier no.");
  return { ...merged, again: merged.deleted !== server.deleted || R.ROUNDS.some((r) => R.roundDone(merged, r.key) && !R.roundDone(server, r.key)) };
}

async function flush() {
  if (sending || !sb || !unsent.size) return;
  sending = true;
  try {
    while (unsent.size) {
      const id = [...unsent][0];
      const before = gameById(id);
      if (!before) { unsent.delete(id); continue; }
      const { again, ...saved } = await send(before);
      const now = gameById(id);
      if (now === before) { putGame(saved); if (!again) unsent.delete(id); }
      else putGame({ ...now, rev: saved.rev });   /* changed while sending: goes out again with the new rev */
      storeDrafts();
    }
    state = { ...state, games: state.games.filter((g) => !g.deleted) };
    showUnsaved("");
  } catch (error) {
    console.error("montecarlo: save failed", error);
    showUnsaved("Keng Verbindung: deng Punkte sinn um Apparat gespäichert a gi geschéckt, soubal et geet.");
  } finally {
    sending = false;
    render();
  }
}

async function load() {
  const { data, error } = await sb.from(TABLE).select(COLUMNS).eq("deleted", false).order("played_at", { ascending: false, nullsFirst: false });
  if (error) throw error;
  if (sending || unsent.size) return;   /* our own change is newer than this answer */
  if (state.ready && JSON.stringify(data) === JSON.stringify(state.games)) return;
  const drafts = state.ready ? [] : readDrafts();
  state = { ...state, ready: true, games: data };
  drafts.forEach((draft) => { putGame(draft); unsent.add(draft.id); });
  render();
  flush();
}
async function refresh() {
  if (!state.ready || document.visibilityState !== "visible" || state.sheet) return;
  if (unsent.size) { flush(); return; }
  try { await load(); } catch (error) { console.error("montecarlo: refresh failed", error); }
}

/* ---------- views ---------- */
function rankingHtml(stats) {
  const regulars = stats.players.filter((p) => p.games >= REGULAR_GAMES);
  const top = regulars.slice(0, 3);
  if (!top.length) return `<p class="gt-sub">D'Klassement kënnt, soubal ee ${REGULAR_GAMES} Partië gespillt huet.</p>`;
  const cells = (list, pick) => list.map(pick).join("");
  const rounds = R.ROUNDS.map((r, k) => {
    const worst = Math.max(...top.map((p) => p.rounds[k]));
    return `<tr><th scope="row">${r.name}</th>${cells(top, (p) => `<td class="${p.rounds[k] === worst ? "bad" : ""}">${num(p.rounds[k])}</td>`)}</tr>`;
  }).join("");
  return `<div class="mc-podium">${cells(top, (p) => `<div><span>${esc(p.name)}</span><b>${p.wins}</b><small>${p.rate} %</small><small>${p.games} Partien</small></div>`)}</div>
    <table class="mc-table"><caption class="gt-sub" style="text-align:left;padding-bottom:6px">Punkten am Duerchschnëtt. Rout = kascht am meeschten.</caption>
      <thead><tr><td></td>${cells(top, (p) => `<th scope="col">${esc(p.name)}</th>`)}</tr></thead><tbody>${rounds}</tbody>
      <tfoot><tr><th scope="row">Pro Partie</th>${cells(top, (p) => `<td>${num(p.average)}</td>`)}</tr></tfoot></table>`;
}
function recordsHtml(stats) {
  if (!stats.count) return "";
  const card = (label, value, sub) => `<div class="mc-card"><span>${label}</span><b>${value}</b><span>${sub}</span></div>`;
  const most = (key) => { const max = Math.max(...stats.players.map((p) => p[key])); return { max, names: esc(both(stats.players.filter((p) => p[key] === max).map((p) => p.name))) }; };
  const streak = most("streak"), kings = most("kings"), last = most("lastTricks");
  return `<section class="mc-sec"><h2>Rekorder</h2><div class="mc-cards">
    ${card("Bescht Partie", `${esc(stats.best.name)}: ${num(stats.best.total)}`, dayLabel(stats.best.game.played_at))}
    ${card("Schlëmmst Partie", `${esc(stats.worst.name)}: ${num(stats.worst.total)}`, dayLabel(stats.worst.game.played_at))}
    ${card("Längst Serie", streak.names, `${streak.max}-mol hannerteneen gewonnen`)}
    ${card("Häerzkinnek-Magnéit", kings.names, `${kings.max}-mol kritt`)}
    ${card("Leschte-Streech-Magnéit", last.names, `${last.max}-mol gemaach`)}
  </div></section>`;
}
function gameRow(game) {
  const t = R.totals(game);
  const done = R.isComplete(game);
  const won = R.leaders(game);
  const people = game.players.map((name, i) => `<span class="${done && won[i] ? "won" : ""}">${esc(name)} <span class="mc-num">${num(t[i])}</span></span>`).join("");
  return `<a class="mc-game" href="#g=${game.id}"><time>${dayLabel(game.played_at)}${done ? "" : "<br>net fäerdeg"}</time><span>${people}</span></a>`;
}
function homeHtml() {
  const years = [...new Set(kept().map(yearOf).filter(Boolean))].sort().reverse();
  const games = state.year ? kept().filter((g) => yearOf(g) === state.year) : kept();
  const stats = R.statistics(games);
  const open = kept().filter((g) => !R.isComplete(g) && g.played_at && Date.now() - Date.parse(g.played_at) < RESUME_MS);
  return `<div class="mc-head"><div class="mc-suits" aria-hidden="true">♠<i>♥</i>♣<i>♦</i></div><a class="gt-btn" href="#new">Neit Spill</a></div>
    ${open.map((g) => `<a class="mc-open" href="#g=${g.id}"><span><b>${esc(g.players.join(", "))}</b><span class="gt-sub">Nächst Ronn: ${R.nextRound(g).name}</span></span><span>Weiderspillen ›</span></a>`).join("")}
    <section class="mc-sec"><h2>Gewonne Partien</h2>
      <div class="mc-seg" role="group" aria-label="Joer">${["", ...years].map((y) => `<button type="button" data-act="year" data-arg="${y}" aria-pressed="${state.year === y}">${y || "Alles"}</button>`).join("")}</div>
      ${rankingHtml(stats)}</section>
    ${recordsHtml(stats)}
    <section class="mc-sec"><h2>All Partien (${games.length})</h2><div>${games.slice(0, state.shown).map(gameRow).join("") || `<p class="gt-sub">Nach keng Partie.</p>`}</div>
      ${games.length > state.shown ? `<button type="button" class="gt-btn ghost" data-act="more">Méi weisen</button>` : ""}</section>`;
}

/* Names by how often they played; the last game's players are chosen already. */
function knownNames() {
  const counts = new Map();
  kept().forEach((g) => g.players.forEach((p) => counts.set(p, (counts.get(p) || 0) + 1)));
  return [...new Set([...[...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name), ...state.extra])];
}
const chosenPlayers = () => state.chosen ?? kept()[0]?.players ?? [];
function newHtml() {
  const chosen = chosenPlayers();
  const full = chosen.length >= R.MAX_PLAYERS;
  const enough = chosen.length >= R.MIN_PLAYERS;
  return `<section class="mc-sec"><h2>Wien spillt mat?</h2><p class="gt-sub">${R.MIN_PLAYERS} bis ${R.MAX_PLAYERS} Spiller. Tipp se an der Reiefolleg un, wéi der um Dësch sëtzt.</p>
    <div class="mc-people">${knownNames().map((name) => { const at = chosen.indexOf(name); return `<button type="button" class="mc-pick" data-act="toggle" data-arg="${esc(name)}" aria-pressed="${at >= 0}"${at < 0 && full ? " disabled" : ""}><span>${esc(name)}</span><span class="mc-num">${at >= 0 ? at + 1 : ""}</span></button>`; }).join("")}</div>
    <form class="gt-field" id="addForm"><input class="gt-input" id="addName" maxlength="${NAME_MAX}" autocomplete="off" aria-label="Neie Spiller" placeholder="Neie Spiller"><button class="gt-btn ghost"${full ? " disabled" : ""}>Dobäisetzen</button></form>
    <div class="mc-actions"><button type="button" class="gt-btn grow" data-act="start"${enough ? "" : " disabled"}>Lassspillen</button><a class="gt-link" href="#">Zeréck</a></div></section>`;
}

function winnerHtml(game) {
  const low = Math.min(...R.totals(game));
  const names = game.players.filter((_, i) => R.leaders(game)[i]);
  const falling = state.celebrate === game.id
    ? Array.from({ length: 18 }, (_, i) => `<i aria-hidden="true" class="${i % 2 ? "red" : ""}" style="left:${(i * 37) % 97}%;animation-delay:${(i * 0.13).toFixed(2)}s">${SUITS[i % 4]}</i>`).join("") : "";
  return `<div class="mc-win">${falling}<span class="gt-sub">Gewonnen</span><b>${esc(both(names))}</b><span class="gt-sub">mat ${num(low)} ${Math.abs(low) === 1 ? "Punkt" : "Punkten"}</span></div>`;
}
function localInput(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function gameHtml(game) {
  const next = R.nextRound(game);
  const t = R.totals(game);
  const lead = R.leaders(game);
  const started = R.ROUNDS.some((r) => R.roundDone(game, r.key));
  const rows = R.ROUNDS.map((r) => {
    const values = game.scores[r.key] || game.players.map(() => null);
    return `<tr class="${next?.key === r.key ? "next" : ""}"><th scope="row"><button type="button" class="mc-rowbtn" data-act="round" data-arg="${r.key}">${r.name}</button></th>${values.map((v) => `<td class="${v ? "" : "zero"}">${num(v)}</td>`).join("")}</tr>`;
  }).join("");
  return `<div class="mc-top"><a class="gt-link" href="#">‹ All Partien</a><span class="gt-sub">${dayLabel(game.played_at)}${game.played_at ? ` · ${timeParts.format(new Date(game.played_at))}` : ""}</span></div>
    ${next ? "" : winnerHtml(game)}
    <table class="mc-table mc-score${game.players.length > 4 ? " many" : ""}"><thead><tr><td></td>${game.players.map((p) => `<th scope="col" title="${esc(p)}">${esc(p)}</th>`).join("")}</tr></thead>
      <tbody>${rows}</tbody><tfoot><tr><th scope="row">Total</th>${t.map((v, i) => `<td class="${started && lead[i] ? "lead" : ""}">${num(v)}</td>`).join("")}</tr></tfoot></table>
    <div class="mc-actions">${next ? `<button type="button" class="gt-btn grow" data-act="round" data-arg="${next.key}">${next.name} androen</button>` : `<button type="button" class="gt-btn grow" data-act="again">Nach eng Partie</button>`}</div>
    <p class="gt-sub">Dee mat de mannste Punkte gewënnt. Tipp op eng Ronn fir se ze änneren.${game.note ? `<br>${esc(game.note)}` : ""}</p>
    <details class="mc-more"><summary>Datum änneren oder läschen</summary><label for="when">Datum an Auerzäit</label><input class="gt-input" type="datetime-local" id="when" value="${localInput(game.played_at)}">
      <div class="mc-actions"><button type="button" class="gt-btn ghost mc-danger" data-act="askDelete">Partie läschen</button></div></details>`;
}

/* ---------- entry sheet ---------- */
function openRound(key) {
  const game = gameById(routeId());
  const round = R.ROUNDS.find((r) => r.key === key);
  const values = game.scores[key] || game.players.map(() => null);
  const quick = R.fitsQuickEntry(round, values);
  update({ sheet: {
    key, typed: !quick, texts: values.map((v) => (v === null ? "" : String(v))),
    counts: quick && round.kind === "count" ? values.map((v) => v ?? 0) : values.map(() => 0),
    order: quick && round.kind === "order" && values[0] !== null ? R.orderFrom(values) : [],
    who: quick && round.kind === "pick" ? values.indexOf(R.PENALTY) : -1,
  } });
}
const sheetRound = () => R.ROUNDS.find((r) => r.key === state.sheet.key);
/* The points as they stand in the sheet; null = something is missing. */
function sheetValues(game) {
  const { typed, texts, counts, order } = state.sheet;
  const round = sheetRound();
  const n = game.players.length;
  if (typed) { const v = texts.map(R.parsePoints); return v.includes(null) ? null : v; }
  if (round.kind === "order") return order.length === n ? R.orderPoints(n, order) : null;
  return R.sumWarning(round, counts) ? null : counts;
}
function quickHtml(game, round) {
  const { counts, order, who } = state.sheet;
  const n = game.players.length;
  if (round.kind === "count") {
    const left = round.sum(n) - counts.reduce((a, b) => a + b, 0);
    return `<div class="mc-list">${game.players.map((p, i) => `<div class="mc-count"><span>${esc(p)}</span><button type="button" data-act="minus" data-arg="${i}" aria-label="${esc(p)} manner"${counts[i] ? "" : " disabled"}>−</button><output class="mc-num">${counts[i]}</output><button type="button" data-act="plus" data-arg="${i}" aria-label="${esc(p)} méi"${left ? "" : " disabled"}>+</button></div>`).join("")}</div>
      <p class="mc-left ${left ? "" : "ok"}" role="status">${left ? `Nach ${left} ze verdeelen` : "Alles verdeelt"}</p>`;
  }
  const points = R.orderPoints(n, order);
  return `<div class="mc-list">${game.players.map((p, i) => `<button type="button" class="mc-pick" data-act="${round.kind}" data-arg="${i}" aria-pressed="${round.kind === "order" ? order.includes(i) : who === i}"><span>${esc(p)}</span><span class="mc-num">${round.kind === "order" && order.includes(i) ? `${order.indexOf(i) + 1}. · ${num(points[i])}` : ""}</span></button>`).join("")}</div>`;
}
function sheetHtml(game) {
  const round = sheetRound();
  const { typed, texts, confirmDelete } = state.sheet;
  if (confirmDelete) return `<h2 id="sheetTitle">Dës Partie läschen?</h2><p class="gt-sub">${esc(game.players.join(", "))}, ${dayLabel(game.played_at)}</p><div class="mc-actions"><button type="button" class="gt-btn ghost mc-danger" data-act="delete">Läschen</button><button type="button" class="gt-btn ghost" data-act="close">Behalen</button></div>`;
  const values = sheetValues(game);
  const warning = typed && values ? R.sumWarning(round, values) : "";
  const body = typed
    ? `<div class="mc-list">${game.players.map((p, i) => `<div class="mc-type"><label for="t${i}">${esc(p)}</label><button type="button" data-act="sign" data-arg="${i}" aria-label="${esc(p)}: Plus oder Minus">±</button><input class="gt-input mc-num" id="t${i}" data-typed="${i}" inputmode="numeric" maxlength="3" autocomplete="off" value="${esc(texts[i])}"></div>`).join("")}</div><p class="mc-left warn" id="warn" role="status">${warning}</p>`
    : quickHtml(game, round);
  const isInstant = !typed && round.kind === "pick";
  return `<div class="mc-top"><h2 id="sheetTitle">${round.name}</h2><button type="button" class="ic-btn" data-act="close" aria-label="Zoumaachen">✕</button></div>
    <p class="gt-sub">${typed ? "Schreif d'Punkte selwer." : round.hint}</p>${body}
    ${isInstant ? "" : `<button type="button" class="gt-btn" id="save" data-act="save" style="min-height:56px"${values ? "" : " disabled"}>${warning ? "Trotzdeem späicheren" : "Späicheren"}</button>`}
    <button type="button" class="gt-link" data-act="mode">${typed ? "Zeréck op déi einfach Manéier" : "Punkte selwer schreiwen"}</button>`;
}

/* ---------- render ---------- */
function render() {
  if (!state.ready) return;
  const focus = document.activeElement?.dataset;
  const again = focus?.act ? `[data-act="${focus.act}"]${focus.arg ? `[data-arg="${CSS.escape(focus.arg)}"]` : ""}` : "";
  const id = routeId();
  const game = id && gameById(id);
  $("wrap").innerHTML = location.hash === "#new" ? newHtml() : game && !game.deleted ? gameHtml(game) : homeHtml();
  const sheet = $("sheet");
  if (state.sheet && game) {
    sheet.innerHTML = sheetHtml(game);
    if (!sheet.open) { sheet.showModal(); return; }
  } else if (sheet.open) sheet.close();
  if (again) (sheet.open ? sheet : document).querySelector(again)?.focus({ preventScroll: true });
}
let toastTimer = 0;
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 5000);
}

/* ---------- actions ---------- */
function saveRound(values) {
  const game = gameById(routeId());
  const next = R.withRound(game, state.sheet.key, values);
  const justFinished = !R.isComplete(game) && R.isComplete(next);
  change(next, { sheet: null, celebrate: justFinished ? game.id : "" });
  if (justFinished) scrollTo({ top: 0 });
}
const editSheet = (patch) => update({ sheet: { ...state.sheet, ...patch } });
const bump = (list, at, by) => list.map((v, i) => (i === at ? v + by : v));

const ACTIONS = {
  year: (y) => update({ year: y, shown: LIST_STEP }),
  more: () => update({ shown: state.shown + LIST_STEP }),
  toggle: (name) => { const chosen = chosenPlayers(); update({ chosen: chosen.includes(name) ? chosen.filter((p) => p !== name) : [...chosen, name] }); },
  start: () => startGame(chosenPlayers()),
  again: () => startGame(gameById(routeId()).players),
  round: openRound,
  minus: (i) => editSheet({ counts: bump(state.sheet.counts, Number(i), -sheetRound().step) }),
  plus: (i) => editSheet({ counts: bump(state.sheet.counts, Number(i), sheetRound().step) }),
  pick: (i) => saveRound(R.pickPoints(gameById(routeId()).players.length, Number(i))),
  order: (arg) => {
    const i = Number(arg), { order } = state.sheet, n = gameById(routeId()).players.length;
    const next = order.includes(i) ? order.filter((p) => p !== i) : [...order, i];
    const rest = Array.from({ length: n }, (_, k) => k).filter((k) => !next.includes(k));
    editSheet({ order: !order.includes(i) && rest.length === 1 ? [...next, ...rest] : next });   /* the last one is clear */
  },
  sign: (i) => editSheet({ texts: state.sheet.texts.map((t, k) => (k !== Number(i) ? t : /^[-−]/.test(t) ? t.slice(1) : `-${t.replace("+", "")}`)) }),
  mode: () => editSheet(state.sheet.typed ? { typed: false } : { typed: true, texts: (sheetValues(gameById(routeId())) || state.sheet.texts).map(String) }),
  save: () => { const values = sheetValues(gameById(routeId())); if (values) saveRound(values); },
  close: () => update({ sheet: null }),
  askDelete: () => update({ sheet: { key: R.ROUNDS[0].key, confirmDelete: true } }),
  delete: () => { const game = gameById(routeId()); location.hash = ""; change({ ...game, deleted: true }, { sheet: null }); toast("Partie geläscht"); },
};
function startGame(players) {
  const now = new Date().toISOString();
  const game = { id: crypto.randomUUID(), played_at: now, players: [...players], scores: {}, note: null, rev: null, created_at: now };
  change(game, { chosen: null });
  location.hash = `g=${game.id}`;
}

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-act]");
  if (button && !button.disabled) ACTIONS[button.dataset.act](button.dataset.arg);
});
document.addEventListener("submit", (event) => {
  if (event.target.id !== "addForm") return;
  event.preventDefault();
  const typed = $("addName").value.trim().slice(0, NAME_MAX);
  if (!typed) return;
  const name = knownNames().find((n) => n.toLowerCase() === typed.toLowerCase()) || typed;
  const chosen = chosenPlayers();
  update({ extra: [...state.extra, name], chosen: chosen.includes(name) ? chosen : [...chosen, name] });
});
/* Typing must not redraw the field, so only the warning and the button follow. */
document.addEventListener("input", (event) => {
  const at = event.target.dataset?.typed;
  if (at === undefined) return;
  state = { ...state, sheet: { ...state.sheet, texts: state.sheet.texts.map((t, i) => (i === Number(at) ? event.target.value : t)) } };
  const values = sheetValues(gameById(routeId()));
  const warning = values ? R.sumWarning(sheetRound(), values) : "";
  $("warn").textContent = warning;
  $("save").disabled = !values;
  $("save").textContent = warning ? "Trotzdeem späicheren" : "Späicheren";
});
document.addEventListener("change", (event) => {
  if (event.target.id !== "when" || !event.target.value) return;
  change({ ...gameById(routeId()), played_at: new Date(event.target.value).toISOString() });
});
$("sheet").addEventListener("cancel", (event) => { event.preventDefault(); update({ sheet: null }); });
$("sheet").addEventListener("click", (event) => { if (event.target === $("sheet")) update({ sheet: null }); });
addEventListener("hashchange", () => { state = { ...state, sheet: null, celebrate: "" }; render(); scrollTo({ top: 0 }); });
addEventListener("online", refresh);
document.addEventListener("visibilitychange", refresh);
setInterval(refresh, REFRESH_MS);

/* ---------- boot ---------- */
function gate(html) { $("wrap").innerHTML = `<div class="mc-sec" role="status">${html}</div>`; }
let bootNumber = 0;
async function boot() {
  const run = ++bootNumber;
  try {
    sb = await auth.client();
    if (run !== bootNumber) return;
    const user = auth.session()?.user;
    if (!user || !PLAYERS_ALLOWED.includes(user.id)) {
      if (state.sheet || $("sheet").open) $("sheet").close();
      state = { ...state, ready: false, games: [], sheet: null };
      unsent = new Set();
      gate(user ? "Dës Säit ass nëmme fir den Ian an de Quinn." : `Mell dech un fir d'Punkten ze gesinn.<div><button type="button" class="gt-btn" id="signIn">Umellen</button></div>`);
      $("signIn")?.addEventListener("click", () => auth.openAuthModal());
      return;
    }
    await load();
  } catch (error) {
    console.error("montecarlo: boot failed", error);
    if (!state.ready) gate("D'Partië konnten net geluede ginn. Lued d'Säit nach eng Kéier.");
  }
}
auth.onAuth(boot);
boot();
