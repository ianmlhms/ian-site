/* Ski Alpen online race: the glue between the lobby context, the transport (session.js), the race (race.js), the other skiers
 * (remotes.js), the race screens (hud.js) and the game (main.js, through the small `host` object it hands over).
 * main.js only calls: readMpContext() at boot, mpResort() for the resort, then createMp(...) and mp.begin(), mp.frame(), mp.render(),
 * mp.onFinish(), mp.onAction(), mp.viewState(). Without a lobby context none of this runs: solo stays exactly as it was. */
import { t as tr } from '../i18n.js';
import { NET, SPEC } from './config.js';
import { matchSeed, resolveResort, resolveRuns } from './plan.js';
import { createRace } from './race.js';
import { createSession } from './session.js';
import { createRemotes, packState, outfitOf, MEET_GAP_MS } from './remotes.js';
import { sendSlot, unpackState } from './wire.js';
import { createSampleLog, logToClip } from './samplelog.js';
import { createRecorder } from '../replay.js';
import { createMpHud, resText } from './hud.js';
import { createFreeMp } from './freeride.js';
import { createSpectateMp } from './spectate.js';
import { minRunMs } from '../progress.js';
import { OUTFITS } from '../skier-model.js';
import { sanitizeCfg } from '../../../mp-games.js?v=17';

const GAME = 'ski';
const CTX_KEY = 'mpl.ctx';
const SAVE_PREFIX = 'pb_ski_mp:';
const ID_RE = /^[a-z0-9]{4,16}$/;
const TICK_MS = 200;
const BOARD_MS = 250;

/** The lobby context of this page (mp-gate.js) plus my own roster id, or null (solo). */
export function readMpContext() {
  const gate = window.MPGate;
  const ctx = gate && gate.ctx;
  if (!ctx || ctx.game !== GAME || !ctx.code || !Array.isArray(ctx.roster) || ctx.roster.length < 1) return null;
  const roster = ctx.roster.filter((r) => r && typeof r.id === 'string' && ID_RE.test(r.id)).slice(0, NET.MAX_PLAYERS).map((r) => Object.freeze({ id: r.id, name: String(r.name || '?').slice(0, 16), uid: typeof r.uid === 'string' ? r.uid : '' }));      // LOW 5: names <= 16
  let me = '', late = false, spec = false;
  try { const raw = JSON.parse(sessionStorage.getItem(CTX_KEY) || 'null'); if (raw && raw.code === ctx.code && typeof raw.me === 'string') { me = raw.me; late = raw.late === 1; spec = raw.spec === 1; } } catch (error) { /* storage blocked */ }
  const cfg = sanitizeCfg(GAME, ctx.cfg);
  // a SPECTATOR of a running race (lobby: «Zuschauen»): his id is not in the roster (the racers' roster is), he never races
  spec = spec && cfg.mode !== 'free' && ID_RE.test(me) && !roster.some((r) => r.id === me);
  if (!spec && !roster.some((r) => r.id === me)) me = ctx.role === 'host' ? roster[0].id : '';
  if (!me) { console.warn('[ski-mp] my roster id is unknown: solo'); return null; }
  const seed = matchSeed(ctx.code, roster);
  return Object.freeze({ code: ctx.code, me, role: ctx.role, roster: Object.freeze(roster), cfg, seed, late: late && cfg.mode === 'free', spec });
}
export const mpResort = (ctx, readyIds) => resolveResort(ctx.cfg, ctx.seed, readyIds);

function loadSaved(key) { try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch (error) { return null; } }
function save(key, v) { try { sessionStorage.setItem(key, JSON.stringify(v)); } catch (error) { /* storage blocked: a reload starts the match view fresh */ } }

/**
 * host: { game, rid, pistes, streamer, terrain, surface, scene, camera, canvas, env, hud, input, audio, chase, uiRoot, outfit(),
 *         startRun(piste), level() }
 */
export function createMp({ ctx, host }) {
  if (ctx.spec) return createSpectateMp({ ctx, host });                       // 28 Nov: a latecomer of a running race watches (net/spectate.js)
  if (ctx.cfg.mode === 'free') return createFreeMp({ ctx, host });          // R7-D: the online free ride (net/freeride.js)
  const { game, pistes, env, hud, input, audio } = host;
  const runs = resolveRuns(ctx.cfg, host.rid, pistes.list, ctx.seed);
  const pisteOf = (r) => pistes.byId.get(runs[r].piste) || pistes.list[0];
  const nameOf = new Map(ctx.roster.map((r) => [r.id, r.name]));
  const saveKey = `${SAVE_PREFIX}${ctx.code}:${ctx.seed}`;
  const mpHud = createMpHud(host.uiRoot);
  mpHud.show(false);
  const remotes = createRemotes({ scene: host.scene, camera: host.camera, surface: host.surface, overlay: host.uiRoot, liftPath: (i) => (host.liftPath ? host.liftPath(i) : null) });
  remotes.setShadows(host.level() !== 'low');
  const local = { ready: -1, goAt: null, started: -1, lastSend: 0, spectate: null, resultsCard: null, nextAt: 0, over: false, prepToken: 0 };
  const root = document.documentElement;

  let session = null;
  const race = createRace({
    me: ctx.me, roster: ctx.roster, runs: runs.length, now: () => performance.now(),
    send: (to, msg) => { if (!session) return; if (to) session.send(to, msg, true); else session.broadcast(msg, true); },
    latency: (id) => (session ? session.latency(id) : 0),
    minMs: (r) => minRunMs(pisteOf(r).length),
    onEvent, restore: loadSaved(saveKey),
  });

  /* spectators (28 Nov 2026): a latecomer of this race watches. He joins the session (not the race): never in the roster, standings or boards,
   * no figure; the racers see only «👀 N». Everything he sends is ignored; he gets the states, the sync and everybody's results. */
  const spectators = new Set();
  const runLogs = new Map();                       // racer id -> his run as received (net/samplelog.js: the winner's replay; reset at every run)
  session = createSession({
    code: ctx.code, me: ctx.me, roster: ctx.roster, name: nameOf.get(ctx.me),
    racing: () => race.phase === 'go',
    // rc / rs / c / ro: what a latecomer's lobby needs to watch (mp-lobby.js runningJoin); ov = the match is over (the rematch lobby, not a spectator seat)
    extra: { rc: 1, rs: host.rid, c: ctx.cfg, ro: ctx.roster.map((r) => [r.id, r.name]), ov: race.phase === 'over' ? 1 : 0 },
    dynamic: { max: ctx.roster.length + SPEC.MAX, prune: true, accept: (meta) => meta.sp === 1, onJoin: ({ id }) => { spectators.add(id); }, onLeave: (id) => { spectators.delete(id); showWatchers(); } },
    onMessage, onPeer,
  });
  const showWatchers = () => mpHud.watchers([...spectators].filter((id) => session.status(id) === 'here' || session.status(id) === 'away').length);

  /* ---------- messages ---------- */
  function onMessage(from, m) {
    if (spectators.has(from)) return;                    // a spectator never influences anything
    if (m.k === 's') {
      if (m.r !== race.run || !remotes.get(from)) return;
      const t = session.toLocal(from, Number(m.t));
      remotes.push(from, m.r, t === null ? performance.now() : t, m.a);
      if (ctx.roster.some((p) => p.id === from)) { let lg = runLogs.get(from); if (!lg) runLogs.set(from, (lg = createSampleLog())); lg.push(Number(m.t), m.a); }
      return;
    }
    if (m.k === 'hi') { meet(from, outfitOf(m.o)); return; }
    race.receive(from, m);
  }
  /* the outfit a player chose; if mine or another skier's already looks like that, the next free one (everybody stays recognisable) */
  function displayOutfit(id, wanted) {
    const taken = new Set([host.outfit(), ...remotes.all().filter((r) => r.id !== id).map((r) => r.outfit)]);
    if (OUTFITS.some((o) => o.id === wanted) && !taken.has(wanted)) return wanted;
    const free = OUTFITS.find((o) => !taken.has(o.id));
    return free ? free.id : wanted;
  }
  function meet(id, wanted) {
    const r = remotes.get(id);
    if (r && r.wanted === wanted) return;
    if (r && r.wanted && performance.now() - (r.metAt || 0) < MEET_GAP_MS) return;       // LOW 1: no rebuild loop
    if (r) remotes.remove(id);
    Object.assign(remotes.add(id, nameOf.get(id), displayOutfit(id, wanted)), { wanted, metAt: performance.now() });
    remotes.setLink(id, session.viaRelay(id));
  }
  function onPeer(id, status) {
    if (spectators.has(id)) {                             // not a racer: «👀 N», his link, what the race knows
      if (status === 'here') { session.send(id, { k: 'hi', o: host.outfit() }, true); race.welcomeSpectator(id); }
      showWatchers();
      return;
    }
    race.setStatus(id, status);
    if (status === 'here') { session.send(id, { k: 'hi', o: host.outfit() }, true); if (!remotes.get(id)) meet(id, ''); }
    if (status === 'gone') remotes.remove(id);
    remotes.setAway(id, status === 'away');
    remotes.setLink(id, session.viaRelay(id));
    refreshBoard();
  }

  /* ---------- race events ---------- */
  function onEvent(e) {
    save(saveKey, race.snapshot());
    root.dataset.skiMp = `${race.phase}:${race.run}`;
    if (e.type === 'over' && session) session.setExtra({ ov: 1 });         // a latecomer now waits for the rematch lobby instead of watching
    if (e.type === 'prepare') prepare(e.run);
    else if (e.type === 'go') { local.goAt = e.goAt; maybeLate(); }
    else if (e.type === 'end' || e.type === 'over') endRun(e.type === 'over');
    else if (e.type === 'standings' || e.type === 'status') { refreshBoard(); if (local.resultsCard) showResults(local.over); }
  }

  async function prepare(r) {
    const token = ++local.prepToken;
    const p = pisteOf(r), plan = runs[r];
    if (host.replay && host.replay.active) host.replay.close();      // a replay of the last run ends when the next one starts
    runLogs.clear();
    mpHud.closeCard(); local.resultsCard = null; mpHud.bar('');
    local.goAt = null; local.spectate = null;
    env.setWeather(plan.weather, false); env.setTime(plan.time, false); env.snap();
    remotes.clearRun();
    // mass start side by side across the piste, in roster order (no collisions between skiers anyway: ghosts)
    const n = ctx.roster.length, gap = Math.min(1.9, (p.halfWidth * 1.4) / Math.max(1, n - 1));
    host.startRun(p, (ctx.roster.findIndex((x) => x.id === ctx.me) - (n - 1) / 2) * gap);
    mpHud.show(true);
    refreshBoard();
    if (race.started === r && !race.result(r, ctx.me)) {               // reloaded during this run: no second try
      race.localFinish(r, null);
      hud.toast(tr('Du waars fort: dëse Laf zielt net'), 2600);
    }
    const top = p.at(2, {});
    try { await host.streamer.ready(top.x, top.z, 1500); } catch (error) { console.warn('[ski-mp] tiles', error); }
    for (let i = 0; i < 40 && host.terrain.stats.pending > 0; i++) await new Promise((res) => setTimeout(res, 200));
    if (token !== local.prepToken) return;
    local.ready = r;
    race.localReady(r);
    maybeLate();
  }
  /* the start was given while this device was still loading: start on my own, a little later (my time is my own) */
  function maybeLate() {
    if (local.goAt === null || local.ready !== race.run || game.phase !== 'hold') return;
    const now = performance.now();
    if (now > local.goAt - 600) { local.goAt = now + 3000; hud.toast(tr('Spéit gestart: deng Zäit zielt vun dengem Start un'), 2400); }
  }

  function endRun(final) {
    local.over = final;
    const r = race.run;
    if (!race.result(r, ctx.me)) {
      if (game.phase === 'running' || game.phase === 'countdown' || game.phase === 'hold') { game.phase = 'finished'; input.setEnabled(false); hud.toast(tr('Zäit eriwwer!'), 2000); }
      race.localFinish(r, null);
    }
    local.spectate = null;
    mpHud.bar('');
    local.nextAt = performance.now() + 9000;
    showResults(final);
    if (final && window.MPGate && window.MPGate.setOver) window.MPGate.setOver(true);
    root.dataset.skiMpResults = String(r);
  }
  function showResults(final) {
    const r = race.run;
    local.resultsCard = mpHud.results({
      title: tr('Resultat · Laf {r} / {n}', { r: r + 1, n: runs.length }),
      piste: pisteOf(r), table: race.runTable(r), stand: runs.length > 1 || final ? race.standings() : [], final, me: ctx.me,
      statusOf: (id) => (id === ctx.me ? 'here' : race.status(id)),
      foot: final ? tr('Fäerdeg! «‹ Lobby» fir nach eng Kéier.') : tr('Nächste Laf geet gläich un …'),
      buttons: replayButtons(r),
    });
  }

  /* ---------- replay (28 Nov 2026): my own run (the rolling recorder of main.js) and the winner's (what arrived over the links) ---------- */
  function replayButtons(r) {
    if (!host.replay) return [];
    const out = [];
    const mine = race.result(r, ctx.me);
    if (mine && !mine.dnf) out.push({ id: 'replay', label: tr('Replay'), on: () => host.replay.open() });
    const win = race.runTable(r).find((x) => x.place === 1 && x.res && !x.res.dnf && x.res.valid);
    if (win && win.id !== ctx.me) {
      const clip = logToClip(runLogs.get(win.id), { unpack: unpackState, makeRecorder: createRecorder });
      const rem = remotes.get(win.id);
      if (clip) out.push({ id: 'replay-winner', label: tr('Replay: {name}', { name: win.name }), on: () => host.replay.openClip(clip, { outfit: rem ? rem.outfit : undefined, name: win.name }) });
    }
    return out;
  }

  /* ---------- the live table ---------- */
  function refreshBoard() {
    if (!mpHud) return;
    const r = race.run, ph = race.phase;
    const rows = ctx.roster.map((p) => {
      const me = p.id === ctx.me, res = race.result(r, p.id), st = me ? 'here' : race.status(p.id);
      const rem = me ? null : remotes.get(p.id);
      const prog = me ? (game.run ? game.run.progress : 0) : rem && rem.state ? rem.state.progress : 0;
      let text = '', key = 3, sort = 0;
      if (res) { text = resText(res, st); key = res.dnf || !res.valid ? 2 : 0; sort = res.ms || 0; }
      else if (ph === 'prep') { text = race.isReady(p.id) ? tr('prett') : st === 'wait' ? tr('kënnt …') : st === 'gone' ? tr('fort') : tr('lued …'); }
      else { const left = Math.max(0, Math.round(pisteOf(r).length - prog)); text = st === 'gone' ? tr('fort') : st === 'away' ? `${left} m ?` : `${left} m`; key = 1; sort = -prog; }
      return { name: p.name, me, text, away: st === 'away', key, sort };
    }).sort((a, b) => a.key - b.key || a.sort - b.sort);
    mpHud.board(tr('Laf {r} / {n}', { r: r + 1, n: runs.length }), rows);
    if (ph === 'prep') {
      const here = ctx.roster.filter((p) => p.id === ctx.me || race.status(p.id) === 'here');
      const ready = here.filter((p) => race.isReady(p.id)).length;
      const waiting = ctx.roster.some((p) => p.id !== ctx.me && race.status(p.id) === 'wait');
      mpHud.banner(local.ready !== r ? tr('Pist gëtt gelueden …') : waiting ? tr('Verbënnt mat de Spiller … ({ready} / {n} prett)', { ready, n: ctx.roster.length }) : tr("Waart op d'Spiller … ({ready} / {n} prett)", { ready, n: here.length }));
    } else mpHud.banner('');
    root.dataset.skiMpReady = String(ctx.roster.filter((p) => race.isReady(p.id)).length);
  }

  /* ---------- per frame ---------- */
  function frame(now) {
    // the start: hold -> 3-2-1 on the shared clock (wall time, so a slow frame never shifts anybody's start)
    if (local.goAt !== null && (game.phase === 'hold' || game.phase === 'countdown') && local.ready === race.run && !race.result(race.run, ctx.me)) {
      const rem = local.goAt - now;
      if (game.phase === 'hold' && rem <= 3000) game.phase = 'countdown';
      if (game.phase === 'countdown') game.countdown = Math.max(0.0001, rem / 1000);
    }
    if (game.phase === 'running' && local.started !== race.run && race.phase === 'go') { local.started = race.run; race.localStarted(race.run); }
    // my state for the others
    const racing = game.phase === 'running';
    const hz = racing ? NET.SEND_HZ : NET.IDLE_HZ;
    const slot = game.state ? sendSlot(local.lastSend, now, hz) : null;      // cleanup round: on the wall clock, not every n-th frame
    if (slot !== null) {
      local.lastSend = slot;
      session.broadcast({ k: 's', r: race.run, t: Math.round(now), a: packState(game.state, game.run ? game.run.progress : 0, game.phase === 'finished', !!(host.board && host.board()), !!(host.goofy && host.goofy())) }, false);
    }
    if (local.spectate) { const rem = remotes.get(local.spectate); if (!rem || !rem.state || rem.state.finished) nextSpectate(); }
  }
  function render(now, time) {
    const c = host.canvas;
    remotes.update(now, time, c.clientWidth || window.innerWidth, c.clientHeight || window.innerHeight);
  }

  /* ---------- my run ---------- */
  function onFinish(result) {
    const r = race.run;
    race.localFinish(r, result);                 // main.js already marks a scripted run invalid (unless a flow opts in)
    const mine = race.result(r, ctx.me);
    if (race.phase === 'go') spectateBar(mine);
    refreshBoard();
  }
  function spectateBar(mine) {
    const text = `${mine && !mine.dnf ? (mine.valid ? tr('Am Zil: {time}', { time: resText(mine, 'here') }) : tr('Ongëlteg')) : tr('Opginn')} · ${tr('waart op déi aner')}`;
    const target = local.spectate ? nameOf.get(local.spectate) : '';
    mpHud.bar(text, [{ label: target ? `👁 ${target} ▶` : tr('👁 Zuschauen'), on: () => { nextSpectate(); spectateBar(mine); } }, ...(local.spectate ? [{ label: tr('Op mech'), on: () => { local.spectate = null; host.chase.snap(game.state); spectateBar(mine); } }] : [])]);
  }
  function nextSpectate() {
    const live = remotes.all().filter((r) => r.state && !r.state.finished && race.status(r.id) !== 'gone' && !race.result(race.run, r.id));
    if (!live.length) { local.spectate = null; return; }
    const i = live.findIndex((r) => r.id === local.spectate);
    local.spectate = live[(i + 1) % live.length].id;
    host.chase.snap(live[(i + 1) % live.length].state);
  }
  function viewState() { const r = local.spectate && remotes.get(local.spectate); return r && r.state ? r.state : null; }

  function onAction(action) {
    if (action === 'weather' || action === 'time') { hud.toast(tr("Am Rennen ass d'Wieder fir jiddereen d'selwecht")); return true; }
    if (action === 'map' || action === 'confirm') return true;
    if (action === 'menu') { openMenu(); return true; }
    return false;
  }
  function openMenu() {
    if (mpHud.cardOpen) { if (!local.resultsCard) { mpHud.closeCard(); game.paused = false; input.setEnabled(game.phase === 'running'); } return; }
    const racing = game.phase === 'running' || game.phase === 'countdown';
    game.paused = game.phase === 'running';
    input.setEnabled(false);
    const resume = () => { game.paused = false; input.setEnabled(game.phase === 'running'); };
    mpHud.pause({
      buttons: [
        { id: 'resume', label: tr('Weider'), primary: true, on: resume },
        { id: 'sound', label: audio.isMuted() ? tr('Toun un') : tr('Toun aus'), on: () => { audio.setMuted(!audio.isMuted()); resume(); } },
        ...(racing ? [{ id: 'quit', label: tr('Opginn'), ghost: true, on: () => { game.paused = false; game.phase = 'finished'; input.setEnabled(false); onFinish(null); } }] : []),
      ],
    });
  }

  async function begin() {
    root.dataset.skiMp = 'connecting';
    mpHud.show(true);
    mpHud.banner(tr('Verbënnt …'));
    if (race.phase === 'results' || race.phase === 'over') { /* restored after a reload: show where the match stood */ }
    try { await session.start(); } catch (error) { console.error('[ski-mp] no connection', error); mpHud.banner(tr("Keng Verbindung: d'Rennen leeft eleng weider")); }
    setInterval(() => race.tick(), TICK_MS);
    setInterval(refreshBoard, BOARD_MS);
    if (race.phase === 'results' || race.phase === 'over') { host.startRun(pisteOf(race.run)); game.phase = 'finished'; endRun(race.phase === 'over'); }
    else prepare(race.run);
    window.__skiMp = { kind: 'race', race, session, remotes, runs, ctx, info: () => ({ run: race.run, phase: race.phase, coordinator: race.coordinator(), net: session.info(), standings: race.standings(), table: race.runTable(race.run) }) };
  }

  /** The replay hides the other racers (they are drawn live, not at the replay's moment). */
  function replayHide(on) { remotes.setVisible(!on); }
  return { kind: 'race', begin, frame, render, onFinish, onAction, viewState, replayHide, get active() { return true; } };
}
