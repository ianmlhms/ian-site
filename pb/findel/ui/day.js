// What sits on top of a running day: the tower lead who explains one thing at a time, the card with the controls of a hand job,
// its short result, the calm ticks, the decision card with its numbered badges, the sign of a skipped wait and the next goal.
import { guideHTML } from './guide.js';
import { el, esc, moneyText } from './dom.js';
import { icon } from './icons.js';
import { planePicture } from './airport.js';


export const JOB_ICON = Object.freeze({ fly: 'joystick', marshal: 'staff', push: 'push', takeoff: 'takeoff', fuel: 'fuel' });
const HOWTO_KEY = 'findel_howto_v1', RESULT_MS = 2600, TICKS = 6;

export const deviceWay = () => (globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches ? 'keys' : 'touch');
export const jobRows = (t, job, way) => [1, 2, 3].map(n => `<li>${esc(t(`howto.${job}.${way}.${n}`))}</li>`).join('');

export function createDayLayer({ host, t, emit, changed, storage = globalThis.localStorage }) {
  const node = el('div', 'fi-day-layer', `<div class="fi-badges"></div>
    <div class="fi-ticks" aria-hidden="true"></div><div class="fi-goal" hidden></div><div class="fi-spot" hidden></div>
    <div class="fi-day-guide" role="status" aria-live="polite" hidden>${guideHTML(t, '', { skip: true })}</div>
    <div class="fi-howto" hidden></div><div class="fi-jobres" role="status" hidden></div>
    <div class="fi-ask" role="dialog" hidden></div><button type="button" class="fi-skipsign" hidden></button><button type="button" class="fi-peek" hidden><b></b><span></span></button>`);
  host.appendChild(node);
  const q = s => node.querySelector(s);
  const card = q('.fi-ask'), badgeHost = q('.fi-badges'), skipsign = q('.fi-skipsign'), peek = q('.fi-peek'), goal = q('.fi-goal'),
    spot = q('.fi-spot'), guide = q('.fi-day-guide'), howto = q('.fi-howto'), result = q('.fi-jobres');
  const ticks = [], badges = [], last = {};
  let skipped = null, shownLesson = null, howJob = null, howGo = null, resultTimer = 0;
  const once = (key, value, write) => { if (last[key] !== value) { last[key] = value; write(value); } };

  q('.fi-guide-skip').addEventListener('click', () => { skipped = shownLesson; emit('tap', {}); });
  // the card and the badges choose; pointing at a button lights up its plane or stand in the picture
  const picked = e => e.target.closest('[data-pick]')?.dataset.pick ?? null;
  for (const host of [card, badgeHost]) {
    host.addEventListener('click', e => { const id = picked(e); if (id != null) emit('askPick', { id }); });
    host.addEventListener('pointerover', e => emit('askHover', { id: picked(e) }));
    host.addEventListener('pointerleave', () => emit('askHover', { id: null }));
    host.addEventListener('focusin', e => emit('askHover', { id: picked(e) }));
  }
  skipsign.addEventListener('click', () => emit('skipNow', {}));
  peek.addEventListener('click', () => emit('peekBack', {}));
  globalThis.addEventListener?.('keydown', e => {
    if (card.hidden || node.hidden || e.metaKey || e.ctrlKey || e.altKey) return;
    const button = card.querySelectorAll('[data-pick]')[Number(e.key) - 1];
    if (button) { e.preventDefault(); button.click(); }
  });
  result.addEventListener('click', () => { result.hidden = true; changed(); });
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
    /** true once the job has been started from its card */
    knows: job => (read()[job] ?? 0) > 0,
    /** true while the card is up: go() is called from its button. A job done once shows it only when asked (again). */
    howto(job, go, again = false) {
      if (!again && this.knows(job)) return false;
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
        q('.fi-guide-skip').textContent = t('guide.skip'); q('.fi-guide small').textContent = t('guide.name');
        guide.hidden = false; changed();
      });
      if (guide.hidden) { guide.hidden = false; changed(); }
      // the bubble takes the half of the screen the thing is not in
      once('place', (box.top + box.bottom) / 2 > height * 0.5 ? 'top' : 'bottom', v => { guide.dataset.place = v; changed(); });
      const x = Math.round(box.left - 8), y = Math.round(box.top - 8), w = Math.round(box.right - box.left + 16), h = Math.round(box.bottom - box.top + 16);
      once('spot', `${x},${y},${w},${h}`, () => { spot.hidden = false; spot.style.transform = `translate(${x}px,${y}px)`; spot.style.width = `${w}px`; spot.style.height = `${h}px`; });
    },
    /** model: null or {key, question, time (0..1), options: [{id, title, icon, line, airline?, type?, tile?}]} */
    ask(model) {
      once('ask', model ? `${model.key}|${t('lang')}` : '', () => {
        card.hidden = !model;
        card.innerHTML = model ? `<h3>${esc(model.question)}</h3>${model.text ? `<p>${esc(model.text)}</p>` : ''}<div class="fi-choices" data-n="${model.options.length}">${model.options.map((o, i) =>
          `<button type="button" class="fi-choice" data-pick="${esc(o.id)}"${o.airline ? ` data-airline="${esc(o.airline)}"` : ''}><kbd>${i + 1}</kbd>${o.tile ? `<span class="fi-choice-tile">${esc(o.tile)}</span>` : o.type ? planePicture(o.type) : ''}<b>${icon(o.icon)}<span>${esc(o.title)}</span></b><small></small></button>`).join('')}</div><i class="fi-asktime"><i></i></i>` : '';
        for (const key of ['askLines', 'askTime']) delete last[key];
        changed();
      });
      if (!model) return;
      once('askLines', model.options.map(o => o.line).join('|'), () => { card.querySelectorAll('.fi-choice small').forEach((el_, i) => { el_.textContent = model.options[i].line; }); changed(); });
      once('askTime', Math.round(model.time * 100), v => { card.querySelector('.fi-asktime i').style.transform = `scaleX(${v / 100})`; });
    },
    /** list: [{id, x, y, on}] the numbered discs in the picture, in the order of the card's buttons */
    badges(list) {
      while (badges.length < list.length) { const b = el('button', 'fi-badge'); b.type = 'button'; b.textContent = badges.length + 1; badgeHost.appendChild(b); badges.push(b); }
      badges.forEach((b, i) => {
        const s = list[i];
        if (b.hidden !== !s) b.hidden = !s;
        if (!s) return;
        once(`bn${i}`, `${s.id}|${s.on}`, () => { b.dataset.pick = s.id; b.classList.toggle('on', s.on); });
        once(`bp${i}`, `${Math.round(s.x)},${Math.round(s.y)}`, () => { b.style.transform = `translate(${Math.round(s.x)}px,${Math.round(s.y)}px) translate(-50%,-50%)`; });
      });
    },
    /** the calm sign while a wait is skipped, or the button to skip it; null hides it */
    skip(text, isButton) {
      once('skip', text ? `${text}|${isButton}` : '', () => { skipsign.hidden = !text; skipsign.textContent = text ?? ''; skipsign.disabled = !isButton; changed(); });
    },
    /** who the camera is looking at because the player tapped it; one tap leads back */
    peek(who) {
      once('peek', who ? `${who}|${t('lang')}` : '', () => { peek.hidden = !who; peek.querySelector('b').textContent = who ?? ''; peek.querySelector('span').textContent = who ? `✕ ${t('common.back')}` : ''; changed(); });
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
    goal(text) { once('goal', text ?? '', v => { goal.hidden = !v; goal.textContent = v; changed(); }); },
    result(stars, money) {
      clearTimeout(resultTimer);
      result.innerHTML = `<span class="fi-jobstars">${[1, 2, 3].map(n => `<i${n <= stars ? ' class="on"' : ''}>★</i>`).join('')}</span><b>${esc(money < 0 ? t('job.botched', { money: moneyText(-money) }) : t(stars === 1 ? 'job.paid1' : 'job.paid', { n: stars, money: moneyText(money) }))}</b>`;
      result.hidden = false; changed();
      resultTimer = setTimeout(() => { result.hidden = true; changed(); }, RESULT_MS);
    },
    /** a day ends or a job starts: nothing stays */
    clear() { hideGuide(); closeHowto(); this.ask(null); this.badges([]); this.skip(null); this.peek(null); this.goal(null); for (const tick of ticks) tick.dataset.on = '0'; },
    reset() { skipped = null; result.hidden = true; this.clear(); },
    relabel() { last.guide = null; last.goal = null; if (howJob) drawHowto(); },
  };
}
