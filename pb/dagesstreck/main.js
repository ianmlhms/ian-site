/* The game: loads the track of a day, runs the race in fixed steps, draws in between, and decides what is on the screen. */
import { MEDALS, dayAfter, dayOf, trackOf } from './day.js';
import { DT } from './car.js';
import { createFollower, createRace, reader } from './race.js';
import { bestOf, candidateOf, keep, keepCandidate, medalCount, setSetting, setting, streak } from './save.js';
import { clock, dateText, t } from './i18n.js';
import { createUi } from './ui.js';
import { boardOf } from './board.js';
import { createChime } from './chime.js';
import { LOOKS } from './view/look.js';
import { LOOKS_OF_CARS } from './view/cars.js';
import { VIEW_IDS } from './view/camera.js';
import { createStage } from './view/stage.js';
import { createInput } from '../lux-roam/input.js';
import { createSound } from '../lux-roam/sound.js';

const DAYS_BACK = 7, LONGEST_FRAME = 0.1, TURN = 16;              // days one can still drive; s; steps of the wheel to each side
const SHOW_CAR = 5000;                                            // ms the camera stays at the car after choosing one
const TESTING = new URLSearchParams(location.search).has('test');
const canvas = document.getElementById('view'), gfx = window.ArcadeGfx;

let today = dayOf(), found = null, race = null, mode = 'menu', loading = false, wish = null;
let before = null, rest = 0, own = null, medal = null, ownBest = null, goal = null, auto = null, wantsBack = false, showCarUntil = 0, padHeld = new Set(), lastGate = 0, falls = 0;

const stage = createStage(canvas, gfx.level()), sound = createSound({ muted: setting('sound', '1') === '0' }), chime = createChime();
chime.mute(setting('sound', '1') === '0');

const settings = () => ({ time: setting('time', 'day'), weather: setting('weather', 'day'), sound: setting('sound', '1'), camera: setting('camera', 'far'), ghosts: setting('ghosts', '1') });
function lightOfDay() {
  const S = settings(), L = found.light, weather = S.weather === 'day' ? L.weather : S.weather;
  return { time: S.time === 'day' ? L.time : S.time, weather, season: weather === 'snow' ? 'winter' : L.season };
}
const carOf = () => { const id = setting('car', 'hatch'), c = medalCount(), l = LOOKS_OF_CARS.find((x) => x.id === id); return l && c.medals >= l.medals && c.gold >= l.gold ? id : 'hatch'; };
const medalOf = (ms) => MEDALS.find((m) => ms <= found.medals[m].ms) || null;
/** The next medal above a time: what the second ghost drives. */
const nextMedal = (ms) => { const k = ms ? MEDALS.findIndex((m) => ms <= found.medals[m].ms) : -1, m = k < 0 ? 'bronze' : MEDALS[Math.max(0, k - 1)]; return m; };

addEventListener('resize', () => stage.cam.shift(ASIDE[mode] || 0));
const input = createInput({ root: document.body, onAction: (a) => { if (mode === 'drive') ({ reset: restart, camera: nextCamera, menu: () => pause() })[a]?.(); else if (mode === 'result') ({ reset: restart, confirm: restart, menu: toMenu })[a]?.(); else if (mode === 'pause') ({ menu: resume, reset: restart })[a]?.(); } });
input.ui.querySelector('[data-btn=handbrake] i').textContent = '⤴';
const ui = createUi({
  play: start, again: restart, toMenu, share, resume, leave: toMenu, fromStart: restart, restart, back: () => { wantsBack = true; }, halt: () => pause(),
  day: (day) => choose(day),
  car(id) { setSetting('car', id); stage.setCar(id); showCarUntil = performance.now() + SHOW_CAR; menu(); },
  set(name, value) { setSetting(name, value); if (name === 'sound') { sound.setMuted(value === '0'); chime.mute(value === '0'); } if (name === 'time' || name === 'weather') relight(); },
  graphics(v) { gfx.set(v); stage.quality(gfx.level()); },
});
addEventListener('keydown', (e) => { if (e.code === 'KeyB' && mode === 'drive' && !e.repeat) wantsBack = true; });

function menu() {
  today = dayOf();
  const day = wish || (found && found.day) || today;
  ui.menu({ day, today, worldId: found && found.day === day ? found.worldId : '', medals: found && found.day === day ? found.medals : null, best: bestOf(day), streak: streak(today), count: medalCount(), car: carOf(), set: settings(), days: Array.from({ length: DAYS_BACK + 1 }, (_, i) => dayAfter(today, i - DAYS_BACK)).map((d) => { const b = bestOf(d); return { day: d, medal: b && b.medal, done: !!b }; }) });
  const L = t(); input.setLabels({ steer: L.steer, throttle: L.gas, brake: L.brake, handbrake: L.hop });
}

/** Loads a day. A later wish wins over one that is still being built. */
async function choose(day) {
  wish = day; menu(); ui.busy(true);
  if (loading) return;
  loading = true;
  try {
    while (wish && (!found || wish !== found.day || !stage.ready)) {
      const d = wish; await new Promise((done) => setTimeout(done, 30));
      const next = trackOf(d, candidateOf(d)); if (d === today) keepCandidate(d, next.candidate);
      if (wish !== d) continue;
      found = next; race = createRace(found.track); before = pose(race.car); ui.world(LOOKS[found.worldId].sign);
      await stage.load(found.track, lightOfDay(), carOf());
    }
    wish = null; lineUp(); menu(); ui.busy(false);
  } catch (error) { console.error('[dagesstreck] the track could not be built', error); ui.fail(); } finally { loading = false; }
}
async function relight() {
  if (loading || !found) return;
  loading = true; ui.busy(true);
  try { await stage.load(found.track, lightOfDay(), carOf()); } catch (error) { console.error('[dagesstreck] the light could not be changed', error); ui.fail(); return; } finally { loading = false; }
  if (wish) choose(wish); else ui.busy(false);
}

const pose = (c) => ({ x: c.x, y: c.y, z: c.z, qx: c.qx, qy: c.qy, qz: c.qz, qw: c.qw });
/** The car at the line, the clock at zero, the ghosts beside it. */
function lineUp() {
  race.reset(); before = pose(race.car); rest = 0; wantsBack = false; lastGate = 0; falls = 0; ownBest = bestOf(found.day);
  const m = nextMedal(ownBest && ownBest.ms), ghosts = settings().ghosts === '1'; goal = { medal: m, ms: found.medals[m].ms };
  own = ghosts && ownBest && ownBest.log ? createFollower(found.track, ownBest.log) : null; medal = ghosts ? createFollower(found.track, found.medals[m].log) : null;
  if (stage.ready) { stage.setMedal(m); stage.snap(); }
}
const ASIDE = { menu: 0.16, result: -0.15 };                      // how far the picture moves away from the panel
function enter(next) { mode = next; ui.show(next); stage.cam.shift(ASIDE[next] || 0); input.setBlocked(next !== 'drive'); input.showTouchUi(next === 'drive' && touches()); }
const touches = () => input.isTouch() || (navigator.maxTouchPoints > 0 && !matchMedia('(hover: hover)').matches) || matchMedia('(pointer: coarse)').matches;
function start() { if (!stage.ready || loading) return; if (document.activeElement) document.activeElement.blur(); lineUp(); enter('drive'); ui.lineUp(goal); }
function restart() { start(); }
function pause() { if (mode === 'drive') enter('pause'); }
function resume() { enter('drive'); }
function toMenu() { auto = null; lineUp(); enter('menu'); stage.cam.start(); if (dayOf() !== today && found.day === today) { choose(dayOf()); return; } menu(); }
function nextCamera() { const v = VIEW_IDS[(VIEW_IDS.indexOf(settings().camera) + 1) % VIEW_IDS.length]; setSetting('camera', v); stage.cam.snap(); }
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'drive' && race.started) pause(); });

const sections = (splits) => splits.map((ms, i) => ms - (i ? splits[i - 1] : 0));
let lastRun = null;
function finish() {
  const old = ownBest, medalNow = medalOf(race.ms), had = medalCount(), isBest = !old || race.ms < old.ms;
  keep(found.day, { ms: race.ms, splits: race.splits, log: race.log }, medalNow);
  const has = medalCount(), best = bestOf(found.day), up = MEDALS[MEDALS.findIndex((m) => race.ms <= found.medals[m].ms) - 1] || (medalNow ? null : 'bronze');
  // compared with the own best before this run; the first time with the medal that was the aim
  const against = old && old.splits.length === race.splits.length ? 'own' : goal.medal, mine = sections(race.splits), theirs = sections(against === 'own' ? old.splits : found.medals[goal.medal].splits);
  const newMedal = medalNow && (!old || !old.medal || MEDALS.indexOf(medalNow) < MEDALS.indexOf(old.medal)) ? medalNow : null;
  if (found.day === today) boardOf(found.day, isBest ? race : null).then(ui.board);
  lastRun = { best }; enter('result'); chime.play(newMedal ? 'medal' : 'finish');
  const opened = LOOKS_OF_CARS.find((c) => (had.medals < c.medals || had.gold < c.gold) && has.medals >= c.medals && has.gold >= c.gold);
  ui.result({ ms: race.ms, medal: medalNow, newMedal, next: up ? { medal: up, ms: found.medals[up].ms } : null, isBest, isFirst: !old, parts: mine.map((ms, i) => ms - theirs[i]), against, opened: opened ? opened.id : null });
}

/** The card of a day as text: one square for each section, by the medal whose time it reached. */
export function card() {
  const { best } = lastRun, mine = sections(best.splits), by = Object.fromEntries(MEDALS.map((m) => [m, sections(found.medals[m].splits)]));
  const squares = mine.map((ms, i) => (ms <= by.gold[i] ? '🟩' : ms <= by.silver[i] ? '🟨' : ms <= by.bronze[i] ? '🟧' : '⬜')).join(''), sign = { gold: '🥇', silver: '🥈', bronze: '🥉' }[best.medal] || '🏁';
  return `${t().title} · ${dateText(found.day)} · ${t().worlds[found.worldId]}\n${sign} ${clock(best.ms)}\n${squares}\nhttps://ian.lu/pb/dagesstreck.html`;
}
async function share() {
  const text = card();
  try { if (navigator.share && touches()) { await navigator.share({ text }); return; } await navigator.clipboard.writeText(text); ui.shared(t().copied); } catch (error) { if (error.name !== 'AbortError') { console.warn('[dagesstreck] could not share', error); window.prompt(t().share, text); } }
}

/** The buttons of a controller that the steering module does not know. */
function readPad() {
  const g = navigator.getGamepads ? [...navigator.getGamepads()].find((p) => p && p.connected) : null, now = new Set(); if (!g) return;
  g.buttons.forEach((b, i) => { if (b.pressed) now.add(i); });
  const hit = (i) => now.has(i) && !padHeld.has(i); 
  if (hit(3) && mode !== 'menu') restart(); else if (hit(2) && mode === 'drive') wantsBack = true; else if (hit(9)) { if (mode === 'drive') pause(); else if (mode === 'pause') resume(); else start(); } else if (hit(0) && (mode === 'menu' || mode === 'result')) start();
  padHeld = now;
}

const IDLE = Object.freeze({ steer: 0, gas: false, brake: false, hop: false, back: false });
function keysNow() {
  if (auto) return auto() || IDLE;
  const s = input.read(), back = wantsBack; wantsBack = false;
  return { steer: Math.round(s.steer * TURN), gas: s.throttle > 0.3, brake: s.brake > 0.3, hop: !!s.handbrake, back };
}
function steps(dt, now) {
  rest += dt; let keys = null;
  while (rest >= DT && mode === 'drive') {
    rest -= DT; before = pose(race.car); keys = keysNow(); race.step(keys);
    if (race.started) { if (own) own.step(); if (medal) medal.step(); }
    if (race.gate !== lastGate) { lastGate = race.gate; const ref = ownBest && ownBest.splits.length ? ownBest.splits : found.medals[goal.medal].splits, d = race.splits[lastGate - 1] - ref[lastGate - 1]; if (!race.done) { ui.gap(d, now); chime.play(d <= 0 ? 'good' : 'gate'); } }
    if (race.falls !== falls) { falls = race.falls; before = pose(race.car); stage.cam.snap(); chime.play('fall'); }
    if (race.done) finish(); else if (race.lost) toMenu();
  }
  return keys;
}

const GROUND_SOUND = ['asphalt', 'cobble', 'gravel', 'asphalt', 'cobble', 'asphalt', 'asphalt', 'grass'];
let last = performance.now(), braking = false, hits = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - last, dt = Math.min(LONGEST_FRAME, ms / 1000); last = now;
  readPad();
  if (!stage.ready || !race) return;
  if (mode === 'drive') { const k = steps(TESTING ? dt * window.dagesstreck.speed : dt, now); if (k) braking = k.brake; stage.pace(ms); ui.frame(race, now); }
  const c = race.car, live = mode === 'drive' && race.started; if (c.hits !== hits) { if (c.hits > hits) stage.cam.jolt(Math.min(0.3, c.hitSpeed * 0.02)); hits = c.hits; }
  const ghost = (g) => (g && race.started && !g.race.done && mode !== 'menu' ? g.race.car : null);
  stage.draw(mode === 'pause' ? 0 : dt, { mode: mode === 'menu' ? (now < showCarUntil ? 'car' : 'menu') : 'drive', race, before, mix: mode === 'drive' ? rest / DT : 1, own: ghost(own), medal: ghost(medal), braking, camera: settings().camera });
  sound.update(dt, { speed: c.forward, slip: c.slip, grounded: c.wheels > 1, surface: GROUND_SOUND[c.mat], hits: c.hits, lastHitSpeed: c.hitSpeed }, { throttle: live && input.state.throttle ? 1 : 0 }, stage.rain, mode === 'drive');
}

if (window.SiteLang) window.SiteLang.onChange(() => { if (race) menu(); });
enter('menu');
choose(TESTING && /^\d{4}-\d{2}-\d{2}$/.test(new URLSearchParams(location.search).get('day') || '') ? new URLSearchParams(location.search).get('day') : today);
requestAnimationFrame(frame);
if (TESTING) window.dagesstreck = { speed: 1, stage, get race() { return race; }, get found() { return found; }, get mode() { return mode; }, get loading() { return loading; }, start, card, drive(m = 'gold') { auto = reader(found.medals[m].log); start(); }, hand() { auto = null; } };
