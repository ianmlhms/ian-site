/* Everything on the screen that is not 3D: the menu, the line of numbers while driving, the result. Text goes in with textContent only. */
import { clock, dateText, gap, t } from './i18n.js';
import { LOOKS_OF_CARS } from './view/cars.js';
import { CAR_COLOURS } from '../lux-roam/config.js';

const $ = (id) => document.getElementById(id);
const MEDALS = ['gold', 'silver', 'bronze'];
const GAP_SHOWN = 2600;                // ms the gap stays after a gate
/** make('b', { class: 'x', text: 'y', on: fn }, ...children) */
function make(tag, { text, on, ...attributes } = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attributes)) if (v !== undefined && v !== false) e.setAttribute(k, v === true ? '' : v);
  if (text !== undefined) e.textContent = text; if (on) e.addEventListener('click', on);
  e.append(...children.filter(Boolean)); return e;
}
const coin = (m) => make('i', { class: `coin ${m || 'open'}`, 'aria-hidden': 'true' });

export function createUi(act) {
  const body = document.body;
  let gapUntil = 0, shown = '', tenth = -1, lastKmh = -1;
  const show = (mode) => { body.dataset.mode = mode; $('menu').hidden = mode !== 'menu'; $('hud').hidden = mode !== 'drive'; $('result').hidden = mode !== 'result'; $('pause').hidden = mode !== 'pause'; };
  for (const id of ['restart', 'back', 'halt', 'play', 'again', 'toMenu', 'share', 'resume', 'fromStart', 'leave']) $(id).addEventListener('click', () => act[id]());

  const pick = (label, value, options, set) => make('label', { class: 'pick' }, make('span', { text: label }), (() => { const s = make('select', {}, ...options.map(([v, text]) => make('option', { value: v, text, selected: v === value }))); s.addEventListener('change', () => set(s.value)); return s; })());

  return {
    show,
    world(sign) { document.documentElement.style.setProperty('--sign', sign); },
    busy(on) { body.classList.toggle('busy', on); $('play').disabled = on; $('playText').textContent = on ? t().loading : t().play; },
    fail() { $('playText').textContent = t().failed; $('play').disabled = true; },

    menu(m) {
      const L = t(), held = document.activeElement, box = held && held.parentElement, place = box && ['days', 'cars'].includes(box.id) ? [...box.children].indexOf(held) : -1;
      document.title = `${L.title} · ian.lu`; document.documentElement.lang = L.locale === 'en-GB' ? 'en' : 'lb';
      $('title').textContent = L.title; $('lead').textContent = L.lead;
      $('when').textContent = m.day === m.today ? L.today : dateText(m.day); $('where').textContent = L.worlds[m.worldId] || '';
      $('fun').textContent = m.day === m.today ? '' : L.forFun;
      $('goals').replaceChildren(...(m.medals ? MEDALS.map((k) => make('li', { class: m.best && m.best.ms <= m.medals[k].ms ? 'got' : '' }, coin(k), make('span', { text: L.medals[k] }), make('b', { text: clock(m.medals[k].ms) }))) : []));
      $('mine').replaceChildren(make('span', { text: L.best }), make('b', { text: m.best ? clock(m.best.ms) : L.none }));
      $('streak').textContent = m.streak > 0 ? L.streak(m.streak) : '';
      $('daysTitle').textContent = L.days; $('carsTitle').textContent = L.car;
      $('days').replaceChildren(...m.days.map(({ day, medal, done }) => make('button', { type: 'button', 'aria-pressed': String(day === m.day), 'aria-label': `${dateText(day)}${medal ? `, ${L.medals[medal]}` : ''}`, on: () => act.day(day) }, make('span', { text: L.weekdays[new Date(`${day}T00:00:00Z`).getUTCDay()] }), make('b', { text: String(Number(day.slice(8))) }), medal || done ? coin(medal || 'done') : make('i', { class: 'coin empty' }))));
      $('cars').replaceChildren(...LOOKS_OF_CARS.map((c) => { const open = m.count.medals >= c.medals && m.count.gold >= c.gold; return make('button', { type: 'button', disabled: !open, 'aria-pressed': String(c.id === m.car), on: () => act.car(c.id) }, make('i', { class: 'paint', style: `background:${CAR_COLOURS[c.colour]}` }), make('span', { text: L.cars[c.id] }), open ? null : make('small', { text: c.gold ? L.needGold(c.gold) : L.needMedals(c.medals) })); }));
      $('howTitle').textContent = L.how; $('how').replaceChildren(...[L.howGas, L.howCut, L.howSlide, L.howFall].map((text) => make('li', { text })));
      $('keys').replaceChildren(...L.keys.flatMap(([k, what]) => [make('dt', {}, ...k.split(' ').map((q) => make('kbd', { text: q }))), make('dd', { text: what })])); $('pad').textContent = L.pad;
      $('setTitle').textContent = L.settings; const S = m.set, yes = [['1', L.on], ['0', L.off]], gfx = window.ArcadeGfx;
      $('sets').replaceChildren(
        pick(L.light, S.time, [['day', L.ofDay], ...Object.entries(L.times)], (v) => act.set('time', v)), pick(L.weather, S.weather, [['day', L.ofDay], ...Object.entries(L.weathers)], (v) => act.set('weather', v)),
        make('p', { text: L.lookOnly }), pick(L.graphics, gfx.choice(), ['auto', 'low', 'medium', 'high'].map((v) => [v, gfx.LABELS[v]]), (v) => act.graphics(v)),
        pick(L.sound, S.sound, yes, (v) => act.set('sound', v)), pick(L.camera, S.camera, Object.entries(L.views), (v) => act.set('camera', v)), pick(L.ghosts, S.ghosts, yes, (v) => act.set('ghosts', v)));
      for (const [id, text] of [['restart', L.restart], ['back', L.back], ['halt', L.pause]]) $(id).setAttribute('aria-label', text), ($(id).title = text);
      $('again').firstElementChild.textContent = L.again; $('toMenu').textContent = $('leave').textContent = L.menu; $('share').textContent = L.share; $('resume').textContent = L.resume; $('fromStart').textContent = L.restart; $('pauseTitle').textContent = L.pause;
      if (place >= 0) $(box.id).children[place].focus({ preventScroll: true });             // the buttons are new: the keyboard stays where it was
    },

    /** The line before the first gas: what to do, and which time to beat. */
    lineUp(goal) { $('hint').textContent = t().start; $('hint').hidden = false; $('gap').hidden = true; gapUntil = 0; $('goal').replaceChildren(...(goal ? [coin(goal.medal), make('b', { text: clock(goal.ms) })] : [])); tenth = lastKmh = -1; shown = ''; },
    frame(race, now) {
      const ms = race.done ? race.ms : (race.tick * 1000) / 120, c = Math.floor(ms / 10);
      if (c !== tenth) { tenth = c; $('time').textContent = clock(ms); }
      if (race.started && !$('hint').hidden) $('hint').hidden = true;
      const last = race.track.gates.length - 1, text = `${Math.min(race.gate + 1, last)}/${last}`; if (text !== shown) { shown = text; $('gate').textContent = `${race.gate + 1 >= last ? t().finish : `${t().gate} ${text}`}`; }
      const kmh = Math.round(Math.abs(race.car.forward) * 3.6); if (kmh !== lastKmh) { lastKmh = kmh; $('kmh').textContent = kmh; }
      if (gapUntil && now > gapUntil) { $('gap').hidden = true; gapUntil = 0; }
    },
    gap(ms, now) { const g = $('gap'); g.textContent = gap(ms); g.className = ms <= 0 ? 'ahead' : 'behind'; g.hidden = false; gapUntil = now + GAP_SHOWN; },

    /** r = { ms, medal, next: {medal, ms}|null, isBest, isFirst, parts: [{ms, gap}]|null, against, opened: car id | null } */
    result(r) {
      const L = t(); show('result');
      $('headline').textContent = r.newMedal ? L.got(L.medals[r.newMedal]) : r.isFirst ? L.firstBest : r.isBest ? L.newBest : L.done;
      $('bigCoin').className = `coin big ${r.medal || 'open'}`; $('final').textContent = clock(r.ms);
      $('next').textContent = r.next ? L.missing(((Math.ceil((r.ms - r.next.ms) / 10) * 10) / 1000).toFixed(2).replace('.', L.locale === 'en-GB' ? '.' : ','), L.medals[r.next.medal]) : '';
      $('opened').textContent = r.opened ? `${L.opened}: ${L.cars[r.opened]}` : '';
      $('against').textContent = L.against(r.against === 'own' ? L.yourBest : L.medals[r.against]);
      const most = Math.max(600, ...r.parts.map((p) => Math.abs(p))), n = r.parts.length;
      $('parts').replaceChildren(...r.parts.map((p, i) => make('li', { class: p <= 0 ? 'ahead' : 'behind' }, make('span', { text: i === n - 1 ? L.finish : `${L.gate} ${i + 1}` }), make('i', {}, make('u', { style: `width:${Math.max(2, (Math.abs(p) / most) * 50).toFixed(1)}%` })), make('b', { text: gap(p) }))));
      $('board').hidden = true; $('again').focus({ preventScroll: true });
    },
    /** The best of the day under the result; stays hidden without a board (board.js). */
    board(b) { $('board').hidden = !b; if (b) $('board').replaceChildren(...b.rows.map((r) => make('li', { class: r.me ? 'me' : '' }, make('span', { text: `${r.rank}. ${r.name}` }), make('b', { text: clock(r.value) })))); },
    shared(text) { $('share').textContent = text; },
  };
}
