// The calm top of the screen (clock, money, streak, pause/speed) and the foldable list of the next flights.
import { el, esc, clockText, moneyText, setFlaps, reducedMotion } from './dom.js';
import { icon } from './icons.js';
import { cityName } from '../i18n/index.js';

const DAY_START = 6 * 60, DAY_END = 23 * 60;
const SPEEDS = [1, 2, 3];
const ROWS = 3;
const PHASE_STATUS = {
  approach: 'approach', final: 'approach', landing: 'landing', rollout: 'landing', taxiIn: 'taxi', parked: 'parked', ready: 'ready',
  pushback: 'taxi', taxiOut: 'taxi', lineup: 'takeoff', takeoff: 'takeoff', climb: 'takeoff', gone: 'gone',
};
const WIDE = '(min-width: 1000px)';

export function createHud({ host, t, emit, sound, lang }) {
  const node = el('div', 'fi-hud');
  node.hidden = true;
  node.innerHTML = `
    <div class="fi-bar">
      <div class="fi-clock" data-r="clockBox"><span class="fi-flaps" data-r="clock"></span><span class="fi-daybar" aria-hidden="true"><b data-r="day"></b></span></div>
      <div class="fi-chip fi-money" data-r="moneyBox">${icon('coin')}<b data-r="money">0</b><em data-r="gain" aria-hidden="true"></em></div>
      <div class="fi-chip fi-chain" data-r="chainBox" hidden>${icon('chain')}<b data-r="chain">0</b></div>
      <div class="fi-controls">
        <button type="button" class="fi-btn" data-h="pause">${icon('pause')}</button>
        <button type="button" class="fi-btn fi-speed" data-h="speed"><span data-r="speedIcon">${icon('play')}</span><small data-r="speedText">1x</small></button>
        <button type="button" class="fi-btn fi-cam" data-h="camera">${icon('camera')}<small data-r="view"></small></button>
        <button type="button" class="fi-btn" data-h="list" aria-expanded="false">${icon('plane')}</button>
      </div>
    </div>
    <aside class="fi-list" data-r="list" hidden>
      <section><h3>${icon('land')}<span data-r="hArr"></span></h3><ol data-r="arr"></ol></section>
      <section><h3>${icon('takeoff')}<span data-r="hDep"></span></h3><ol data-r="dep"></ol></section>
    </aside>`;
  host.appendChild(node);
  const r = Object.fromEntries([...node.querySelectorAll('[data-r]')].map(e => [e.dataset.r, e]));
  const btn = Object.fromEntries([...node.querySelectorAll('[data-h]')].map(e => [e.dataset.h, e]));
  const last = {};
  let why = '';
  let speed = 1, open = window.matchMedia?.(WIDE).matches === true;

  const once = (key, value, write) => { if (last[key] !== value) { last[key] = value; write(value); } };

  function showList(next) {
    open = next;
    r.list.hidden = !open;
    btn.list.setAttribute('aria-expanded', String(open));
    last.arr = last.dep = null;
  }
  function relabel() {
    btn.pause.setAttribute('aria-label', t('hud.pause'));
    btn.camera.setAttribute('aria-label', t('hud.camera'));
    btn.list.setAttribute('aria-label', t('hud.list'));
    btn.speed.setAttribute('aria-label', t('hud.speed', { n: speed }));
    r.clockBox.setAttribute('aria-label', t('hud.clock'));
    r.moneyBox.setAttribute('aria-label', t('hud.money'));
    r.list.setAttribute('aria-label', t('hud.flights'));
    r.hArr.textContent = t('hud.arrivals');
    r.hDep.textContent = t('hud.departures');
    r.chainBox.title = t('hud.chain');
    r.chainBox.setAttribute('aria-label', t('hud.chain'));
    last.arr = last.dep = null;
  }
  btn.pause.addEventListener('click', () => { sound('tap'); emit('pause', true); });
  btn.camera.addEventListener('click', () => { sound('tap'); emit('camera', {}); });
  r.list.addEventListener('click', e => { const row = e.target.closest('[data-flight]'); if (row) { sound('tap'); emit('tapFlight', { flight: row.dataset.flight }); } });
  r.list.addEventListener('keydown', e => { if (e.key === 'Enter') e.target.closest('[data-flight]')?.click(); });
  btn.list.addEventListener('click', () => { sound('flap'); showList(!open); });
  btn.speed.addEventListener('click', () => {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    r.speedIcon.innerHTML = icon(['play', 'fast', 'faster'][speed - 1]);
    r.speedText.textContent = `${speed}x`;
    btn.speed.setAttribute('aria-label', t('hud.speed', { n: speed }));
    btn.speed.classList.toggle('on', speed > 1);
    sound('tap');
    emit('speed', speed);
  });

  /** Next flights of one direction, from the schedule; the live plane (if any) says what it is doing. */
  function rows(state, direction) {
    const key = direction === 'arr' ? 'arr' : 'dep';
    const planes = new Map((state.planes ?? []).map(p => [p.flight, p]));
    const list = [];
    for (const f of state.schedule ?? []) {
      if (f[key] == null || f.status === 'gone') continue;
      const plane = planes.get(f.flight);
      const phase = plane?.phase;
      const arrived = phase && !['approach', 'final', 'landing', 'rollout', 'taxiIn'].includes(phase);
      if (direction === 'arr' && (arrived || f.status === 'night')) continue;
      if (direction === 'dep' && phase === 'climb') continue;
      list.push({ time: f[key], guest: Boolean(f.guest), flight: f.flight, airline: f.airline, special: Boolean(f.special || plane?.special), place: direction === 'arr' ? f.from : f.to,
        status: plane?.late ? 'late' : PHASE_STATUS[phase] ?? 'planned' });
    }
    return list.sort((a, b) => a.time - b.time).slice(0, ROWS);
  }

  function renderRows(key, host_, items) {
    const sign = items.map(i => `${i.flight}${i.special ? '*' : ''}${i.guest ? '+' : ''}${i.status}${i.time}`).join('|') || '-';
    once(key, sign, () => {
      host_.innerHTML = items.length ? items.map(i => `<li tabindex="0" data-flight="${esc(i.flight)}" data-status="${i.status}" data-airline="${esc(i.airline)}"${i.special ? ' data-special="true"' : ''}>
        <time>${clockText(i.time)}</time><b>${i.special ? `<span class="fi-sp" aria-label="${esc(t('log.special'))}">${icon('star')}</span>` : ''}${esc(i.flight)}</b><span>${esc(cityName(lang(), i.place))}${i.guest ? ` <em class="fi-guest">${esc(t('hud.guest'))}</em>` : ''}</span><small>${esc(t(`st.${i.status}`))}</small></li>`).join('')
        : `<li class="none">${esc(t('hud.none'))}</li>`;
    });
  }

  relabel();
  showList(open);
  return {
    node,
    view(name) { once('view', name, v => { r.view.textContent = v; btn.camera.setAttribute('aria-label', `${t('hud.camera')}: ${v}`); }); },
    get speed() { return speed; },
    update(state) {
      const minute = Math.floor(state.clock ?? DAY_START);
      once('minute', minute, () => {
        setFlaps(r.clock, clockText(minute));
        r.day.style.transform = `scaleX(${Math.max(0, Math.min(1, (minute - DAY_START) / (DAY_END - DAY_START)))})`;
        last.arr = last.dep = null;
      });
      const money = Math.round(state.money ?? 0);
      once('money', money, v => {
        if (last.shownMoney !== undefined && v > last.shownMoney && !reducedMotion()) {
          r.gain.textContent = `${why ? `${why} ` : ''}+${moneyText(v - last.shownMoney)}`;
          r.gain.classList.remove('rise'); void r.gain.offsetWidth; r.gain.classList.add('rise');
        }
        last.shownMoney = v; why = '';
        r.money.textContent = moneyText(v);
      });
      once('chain', state.chain ?? 0, v => { r.chainBox.hidden = v < 2; r.chain.textContent = `×${v}`; });
      if (!open) return;
      // the lists are rebuilt only when a row changes
      renderRows('arr', r.arr, rows(state, 'arr'));
      renderRows('dep', r.dep, rows(state, 'dep'));
    },
    relabel,
    /** what the next money is for, said beside the amount */
    why(text) { why = text; },
  };
}
