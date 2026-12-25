// What sits on top of a running day: the tower lead who explains one thing at a time, the card with the controls of a hand job,
// its short result, the calm ticks, the question between two planes, the words on free stands and the next goal.
import { el, esc, moneyText } from './dom.js';
import { icon } from './icons.js';

export const TOWER_LEAD = `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="#2f7fb8"/><path d="M7 45c2-9 9-12 17-12s15 3 17 12a24 24 0 0 1-34 0z" fill="#15171c"/>
<circle cx="24" cy="21" r="11" fill="#f0c4a0"/><path d="M12 21c-1-10 6-15 12-15s13 4 12 15c-3-2-5-5-6-8-4 5-11 7-18 8z" fill="#5a3825"/><circle cx="20" cy="22" r="1.6" fill="#15171c"/><circle cx="28" cy="22" r="1.6" fill="#15171c"/>
<path d="M20 27q4 3 8 0" fill="none" stroke="#15171c" stroke-width="1.6" stroke-linecap="round"/><path d="M11 22c0-20 26-20 26 0" fill="none" stroke="#ffcb05" stroke-width="2.4"/><rect x="8.500" y="19" width="5" height="9" rx="2.500" fill="#ffcb05"/><path d="M11 27q1 7 10 6" fill="none" stroke="#ffcb05" stroke-width="2"/><circle cx="22" cy="33" r="2" fill="#ffcb05"/></svg>`;

export const JOB_ICON = Object.freeze({ fly: 'joystick', marshal: 'staff', push: 'push', takeoff: 'takeoff' });
const HOWTO_KEY = 'findel_howto_v1', HOWTO_TIMES = 2, RESULT_MS = 2600, TICKS = 6;

export const deviceWay = () => (globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches ? 'keys' : 'touch');
export const jobRows = (t, job, way) => [1, 2, 3].map(n => `<li>${esc(t(`howto.${job}.${way}.${n}`))}</li>`).join('');

export function createDayLayer({ host, t, emit, changed, storage = globalThis.localStorage }) {
  const node = el('div', 'fi-day-layer', `<svg class="fi-askline" aria-hidden="true"><line/><line/></svg><div class="fi-askq" hidden></div><div class="fi-stands"></div>
    <div class="fi-ticks" aria-hidden="true"></div><div class="fi-goal" hidden></div><div class="fi-spot" hidden></div>
    <div class="fi-guide" role="status" aria-live="polite" hidden>${TOWER_LEAD}<p></p><button type="button" class="fi-guide-skip"></button></div>
    <div class="fi-howto" hidden></div><div class="fi-jobres" role="status" hidden></div>`);
  host.appendChild(node);
  const q = s => node.querySelector(s);
  const [line1, line2] = node.querySelectorAll('line'), askq = q('.fi-askq'), standHost = q('.fi-stands'), goal = q('.fi-goal'),
    spot = q('.fi-spot'), guide = q('.fi-guide'), howto = q('.fi-howto'), result = q('.fi-jobres');
  const ticks = [], standButtons = [], last = {};
  let skipped = null, shownLesson = null, howJob = null, howGo = null, resultTimer = 0;
  const once = (key, value, write) => { if (last[key] !== value) { last[key] = value; write(value); } };

  q('.fi-guide-skip').addEventListener('click', () => { skipped = shownLesson; emit('tap', {}); });
  standHost.addEventListener('click', e => { const b = e.target.closest('[data-stand]'); if (b) emit('tapStand', { stand: b.dataset.stand }); });
  result.addEventListener('click', () => { result.hidden = true; });
  howto.addEventListener('click', e => {
    const b = e.target.closest('[data-how]');
    if (!b) return;
    const go = howGo, job = howJob;
    closeHowto();
    if (b.dataset.how !== 'go') return emit('howtoBack', {});
    try { const seen = read(); storage.setItem(HOWTO_KEY, JSON.stringify({ ...seen, [job]: (seen[job] ?? 0) + 1 })); } catch { /* shown again next time */ }
    go?.();
  });
  const read = () => { try { return JSON.parse(storage.getItem(HOWTO_KEY)) ?? {}; } catch { return {}; } };
  function closeHowto() { howto.hidden = true; howto.innerHTML = ''; howJob = howGo = null; }
  function drawHowto() {
    howto.innerHTML = `<div class="fi-howcard" role="dialog" aria-label="${esc(t(`hand.${howJob}`))}"><h3>${icon(JOB_ICON[howJob])}<span>${esc(t(`hand.${howJob}`))}</span></h3>
      <ul>${jobRows(t, howJob, deviceWay())}</ul><div><button type="button" class="fi-b quiet" data-how="back">${esc(t('common.back'))}</button><button type="button" class="fi-b primary big" data-how="go">${esc(t('howto.go'))}</button></div></div>`;
  }

  function hideGuide() { if (guide.hidden) return; guide.hidden = true; spot.hidden = true; shownLesson = null; last.guide = last.spot = null; changed(); }

  return {
    node,
    /** true while this job still needs its card: go() is called from the card's button */
    howto(job, go) {
      if ((read()[job] ?? 0) >= HOWTO_TIMES) return false;
      howJob = job; howGo = go; drawHowto(); howto.hidden = false;
      howto.querySelector('[data-how="go"]').focus({ preventScroll: true });
      return true;
    },
    get asking() { return !howto.hidden; },
    back() { howto.querySelector('[data-how="back"]')?.click(); },
    /** lesson id or null; box = what it talks about, {left, top, right, bottom} in screen pixels of the game */
    guide(id, box, width, height) {
      if (!id || id === skipped || !box) return hideGuide();
      shownLesson = id;
      once('guide', `${id}|${t('lang')}`, () => {
        guide.querySelector('p').textContent = t(`lesson.${id}`);
        q('.fi-guide-skip').textContent = t('guide.skip');
        guide.hidden = false; changed();
      });
      if (guide.hidden) { guide.hidden = false; changed(); }
      // the bubble takes the half of the screen the thing is not in
      once('place', (box.top + box.bottom) / 2 > height * 0.5 ? 'top' : 'bottom', v => { guide.dataset.place = v; changed(); });
      const x = Math.round(box.left - 8), y = Math.round(box.top - 8), w = Math.round(box.right - box.left + 16), h = Math.round(box.bottom - box.top + 16);
      once('spot', `${x},${y},${w},${h}`, () => { spot.hidden = false; spot.style.transform = `translate(${x}px,${y}px)`; spot.style.width = `${w}px`; spot.style.height = `${h}px`; });
    },
    /** two planes that want the same thing: [ax, ay, bx, by] or null */
    between(points, text) {
      once('line', points ? points.map(Math.round).join(',') : '', () => {
        const [ax, ay, bx, by] = points ?? [0, 0, 0, 0];
        for (const line of [line1, line2]) { line.setAttribute('x1', ax); line.setAttribute('y1', ay); line.setAttribute('x2', bx); line.setAttribute('y2', by); }
        node.dataset.ask = points ? 'yes' : 'no';
        askq.hidden = !points;
        if (points) askq.style.transform = `translate(${Math.round((ax + bx) / 2)}px,${Math.round((ay + by) / 2)}px) translate(-50%,-50%)`;
      });
      once('askq', text ?? '', v => { askq.textContent = v; });
    },
    /** list: [{id, x, y, title, sub}] */
    stands(list) {
      while (standButtons.length < list.length) { const b = el('button', 'fi-standword', '<b></b><small></small>'); b.type = 'button'; standHost.appendChild(b); standButtons.push(b); }
      standButtons.forEach((b, i) => {
        const s = list[i];
        if (b.hidden !== !s) b.hidden = !s;
        if (!s) return;
        once(`sn${i}`, `${s.id}|${s.title}|${s.sub}`, () => { b.dataset.stand = s.id; b.children[0].textContent = s.title; b.children[1].textContent = s.sub; });
        once(`sp${i}`, `${Math.round(s.x)},${Math.round(s.y)}`, () => { b.style.transform = `translate(${Math.round(s.x)}px,${Math.round(s.y)}px) translate(-50%,-50%)`; });
      });
    },
    tick(x, y) {
      let tick = ticks.find(e => e.dataset.on !== '1');
      if (!tick) {
        if (ticks.length >= TICKS) return;
        tick = el('span', 'fi-tick', `<i>${icon('check')}</i>`); ticks.push(tick); q('.fi-ticks').appendChild(tick);
        tick.addEventListener('animationend', () => { tick.dataset.on = '0'; });
      }
      tick.dataset.on = '0'; void tick.offsetWidth; tick.dataset.on = '1';
      tick.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
    },
    goal(text) { once('goal', text ?? '', v => { goal.hidden = !v; goal.textContent = v; }); },
    result(stars, money) {
      clearTimeout(resultTimer);
      result.innerHTML = `<span class="fi-jobstars">${[1, 2, 3].map(n => `<i${n <= stars ? ' class="on"' : ''}>★</i>`).join('')}</span>${money > 0 ? `<b>+${esc(moneyText(money))}</b>` : ''}`;
      result.hidden = false;
      resultTimer = setTimeout(() => { result.hidden = true; }, RESULT_MS);
    },
    /** a day ends or a job starts: nothing stays */
    clear() { hideGuide(); closeHowto(); this.between(null); this.stands([]); this.goal(null); for (const tick of ticks) tick.dataset.on = '0'; },
    reset() { skipped = null; result.hidden = true; this.clear(); },
    relabel() { last.guide = null; last.goal = null; if (howJob) drawHowto(); for (const key in last) if (key.startsWith('sn')) last[key] = null; },
  };
}
