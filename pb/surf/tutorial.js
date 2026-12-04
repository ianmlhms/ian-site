/* The first-time guide ("Wéi spillen?"): nine short steps shown at the moment they matter, each waiting until the player has done it:
 * paddle to the peak, paddle into a wave, stand up, steer, pump, a turn, an air, the barrel, a duck dive. One line of text plus the
 * keys (keyboard), the buttons (touch, the real button also pulses) or the gamepad buttons, whatever was used last. While it runs the
 * waves come sooner and the take-off is forgiving (main.js reads `active` / `assist`). Runs on the first game, then on demand from the
 * menu. Luxembourgish and English (lang.js). */
import { lang, onLang } from './lang.js';

const KEY = 'pb_surf_tut';

/* Key caps per device: [caps, label] groups. Touch caps name the on-screen buttons (▲ ▼ ⤒ and the pad). */
const CAPS = {
  paddle: { kb: [[['W', '↑'], 'paddelen'], [['A', 'D'], 'lenken']], touch: [[['▲'], 'paddelen'], [['◀ ▶'], 'lenken']], pad: [[['X', 'RT'], 'paddelen'], [['Stick'], 'lenken']] },
  stand: { kb: [[['Espace'], 'opstoen']], touch: [[['⤒'], 'opstoen']], pad: [[['A'], 'opstoen']] },
  steer: { kb: [[['A', 'D'], 'lenken']], touch: [[['◀ ▶'], 'lenken']], pad: [[['Stick'], 'lenken']] },
  pump: { kb: [[['W', '↑'], 'hale']], touch: [[['▲'], 'hale']], pad: [[['X', 'RT'], 'hale']] },
  turn: { kb: [[['A', 'D'], 'staark lenken']], touch: [[['◀ ▶'], 'staark lenken']], pad: [[['Stick'], 'staark lenken']] },
  air: { kb: [[['Espace'], 'sprangen'], [['Espace'], 'an der Loft: Salto']], touch: [[['⤒'], 'sprangen']], pad: [[['A'], 'sprangen']] },
  tube: { kb: [[['S', '↓'], 'hocken']], touch: [[['▼'], 'hocken']], pad: [[['B'], 'hocken']] },
  duck: { kb: [[['S', '↓'], 'dauchen']], touch: [[['▼'], 'dauchen']], pad: [[['B'], 'dauchen']] },
};
const LABEL_EN = {'paddelen': 'paddle', 'lenken': 'steer', 'opstoen': 'pop up', 'hale': 'hold', 'staark lenken': 'carve hard', 'sprangen': 'jump', 'an der Loft: Salto': 'in the air: flip', 'hocken': 'crouch', 'dauchen': 'duck'};
const label = (l) => (lang() === 'en' && LABEL_EN[l]) || l;
const TOUCH_BTN = { paddle: 'up', stand: 'jump', pump: 'up', air: 'jump', tube: 'down', duck: 'down' };

/** the text of a step in the active language */
export const stepText = (st) => (lang() === 'en' && st.en ? st.en : st.text);
export const STEPS = [
  { id: 'peak', caps: 'paddle', text: 'Paddel bei de Peak: dem Feil uewen no.', en: 'Paddle to the peak: follow the arrow at the top.' },
  { id: 'wave', caps: 'paddle', text: 'Eng Well kënnt! Dréi dech Richtung Strand a paddel fest.', en: 'A wave is coming! Turn to the beach and paddle hard.' },
  { id: 'stand', caps: 'stand', text: 'D\'Well huet dech: elo opstoen!', en: 'The wave has you: pop up now!' },
  { id: 'steer', caps: 'steer', text: 'Lenk laanscht d\'Well, virun der Lëps hier.', en: 'Steer along the wave, ahead of the lip.' },
  { id: 'pump', caps: 'pump', text: 'Pompel fir Vitess: hal d\'Taste gedréckt.', en: 'Pump for speed: hold the key down.' },
  { id: 'turn', caps: 'turn', text: 'Eng Kéier fir Punkten: erop bei d\'Lëps, dann erëm erof.', en: 'A turn for points: up to the lip, then back down.' },
  { id: 'air', caps: 'air', text: 'Fuer séier erop a sprang iwwer d\'Lëps!', en: 'Ride up fast and jump off the lip!' },
  { id: 'tube', caps: 'tube', text: 'Bleif no un der Lëps an hock dech: esou kënns de an d\'Tube.', en: 'Stay close to the lip and crouch: that is how you get into the tube.' },
  { id: 'duck', caps: 'duck', text: 'Wäisst Waasser kënnt? Dauch ënnendrënner.', en: 'Whitewater coming? Duck dive under it.' },
];
const TT = {
  lb: { title: 'Wéi spillen?', skip: 'Iwwersprangen', next: 'Hol déi nächst Well: paddel a stell dech op.', wait: 'Waart um Peak op déi nächst Well (Gesiicht op d\'Mier).', back: 'Paddel zréck bei de Peak: dem Feil uewen no.', done: 'Super, du kanns et! Vill Spaass.', step: 'Schrëtt {n} vun {m}' },
  en: { title: 'How to play?', skip: 'Skip', next: 'Catch the next wave: paddle and stand up.', wait: 'Wait at the peak for the next wave (facing the sea).', back: 'Paddle back to the peak: follow the arrow at the top.', done: 'Great, you can do it! Have fun.', step: 'Step {n} of {m}' },
};
const T = new Proxy({}, { get: (_, k) => TT[lang()][k] });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function tutorialDone(progress) {
  if (progress && progress.tut) return true;
  try { return localStorage.getItem(KEY) === '1'; } catch (error) { return false; }
}

/* How close to the peak (m) the guide sends waves and says "a wave is coming"; further away it says "back to the peak" (it used to say
 * "turn to the beach and paddle" wherever he was: a first-timer 180 m inside did exactly that and paddled to the beach). */
const NEAR_PEAK = 14, WAVE_SOON = 4.5;
/* A ride step (turn, air, barrel...) not done after this many rides: the guide moves on (a first-timer could stay on "the barrel" for
 * the whole game; the step is shown again from the menu's "Wéi spillen?") */
const RIDES_PER_STEP = 3;
const RIDE_STEPS = ['steer', 'pump', 'turn', 'air', 'tube'];

export function createTutorial({ root, input, onFinish = () => {} }) {
  const box = document.createElement('div');
  box.className = 'stut';
  box.hidden = true;
  box.setAttribute('role', 'status');
  box.innerHTML = `<div class="tut-head"><small id="tutStep"></small><button type="button" class="tut-skip" id="tutSkip">${T.skip}</button></div>
    <p class="tut-text" id="tutText"></p><div class="tut-keys" id="tutKeys"></div>`;
  root.appendChild(box);
  const stepEl = box.querySelector('#tutStep'), textEl = box.querySelector('#tutText'), keysEl = box.querySelector('#tutKeys');
  box.querySelector('#tutSkip').addEventListener('click', (e) => { e.stopPropagation(); finish(true); });

  const st = { active: false, i: 0, t: 0, acc: 0, doneT: 0, shown: '', counted: 0, rides: 0, log: [] };     // log: the steps reached (tests)
  onLang(() => { box.querySelector('#tutSkip').textContent = T.skip; st.shown = ''; });

  function render(text, capsId, sub = false) {
    const dev = input.device();
    const key = `${st.i}|${text}|${capsId}|${dev}|${lang()}`;
    if (st.shown === key) return;
    st.shown = key;
    stepEl.textContent = st.i < STEPS.length ? T.step.replace('{n}', st.i + 1).replace('{m}', STEPS.length) : T.title;
    textEl.textContent = text;
    textEl.classList.toggle('sub', sub);
    const groups = capsId ? CAPS[capsId][dev] || CAPS[capsId].kb : [];
    keysEl.innerHTML = groups.map(([caps, lbl]) => `<span class="tut-grp">${caps.map((c) => `<kbd class="cap${c.length > 2 ? ' wide' : ''}">${esc(c)}</kbd>`).join('<i>/</i>')}<em>${esc(label(lbl))}</em></span>`).join('');
    // on touch the real button pulses too
    document.querySelectorAll('#touchControls .hint').forEach((e) => e.classList.remove('hint'));
    if (dev === 'touch' && capsId) {
      const b = TOUCH_BTN[capsId];
      const el = b ? document.querySelector(`#touchControls [data-btn="${b}"]`) : document.querySelector('#touchControls .pad');
      if (el) el.classList.add('hint');
      if (capsId === 'paddle') { const pad = document.querySelector('#touchControls .pad'); if (pad) pad.classList.add('hint'); }
    }
  }
  /** What to do to get the next wave, from where he is: [text, caps] */
  function waveHint(g) {
    if (g.s.caught) return [stepText(STEPS[2]), 'stand'];
    if (g.peakDist > NEAR_PEAK) return [T.back, 'paddle'];
    if (g.nextIn < WAVE_SOON) return [stepText(STEPS[1]), 'paddle'];
    return [T.wait, null];
  }
  function go(i) { st.i = i; st.t = 0; st.acc = 0; st.shown = ''; st.counted = 0; st.rides = 0; st.log.push(i < STEPS.length ? STEPS[i].id : 'done'); if (st.log.length > 40) st.log.shift(); }
  function finish(skipped) {
    st.active = false; box.hidden = true; box.classList.remove('done'); document.body.classList.remove('tut');
    document.querySelectorAll('#touchControls .hint').forEach((e) => e.classList.remove('hint'));
    try { localStorage.setItem(KEY, '1'); } catch (error) { /* private mode: the save still has it */ }
    onFinish({ skipped });
  }

  return {
    st,
    get active() { return st.active; },
    /** the take-off is forgiving while the guide runs */
    get assist() { return st.active && st.i < STEPS.length; },
    get stepId() { return st.active && st.i < STEPS.length ? STEPS[st.i].id : st.active ? 'done' : ''; },
    start() { st.active = true; st.doneT = 0; st.log = []; go(0); box.hidden = false; box.classList.remove('done'); document.body.classList.add('tut'); },
    stop() { if (st.active) finish(true); },
    /** An event from the game (surfer events + moves): { type, data }. */
    event(type, data) {
      if (!st.active || st.i >= STEPS.length) return;
      const id = STEPS[st.i].id;
      if (id === 'turn' && type === 'move' && /Turn|Snap|Carve|Cutback|Roundhouse/.test(data.name)) st.counted = 1;
      if (id === 'air' && type === 'land') st.counted = 1;
      if (id === 'duck' && type === 'duck') st.counted = 1;
      if (id === 'stand' && type === 'takeoff') st.counted = 1;
      if (type === 'takeoff' && RIDE_STEPS.includes(id)) st.rides++;
    },
    /**
     * Once a frame while playing. g = { s (surfer state), inp (input), peakDist, nextIn (s until the next wave), tubeT, nearCurl }.
     * Returns { wantWave: seconds } when the next wave should come sooner.
     */
    frame(dt, g) {
      if (!st.active) return null;
      const s = g.s;
      st.t += dt;
      if (st.i >= STEPS.length) {
        st.doneT += dt;
        render(T.done, null);
        box.classList.add('done');
        if (st.doneT > 3.2) finish(false);
        return null;
      }
      const step = STEPS[st.i];
      const riding = s.mode === 'ride' || s.mode === 'air';
      let ok = false, wantWave = null;
      switch (step.id) {
        case 'peak':
          ok = g.peakDist < 9 || riding;
          break;
        case 'wave':
          ok = s.caught || riding;
          if (!ok && g.nextIn > 9 && g.peakDist <= NEAR_PEAK) wantWave = 7;
          break;
        case 'stand':
          ok = st.counted > 0 || riding;
          // the wave went past without him: back to paddling into the next one
          if (!ok && !s.caught && s.mode === 'paddle' && st.t > 1.2) { go(1); return { wantWave: 6 }; }
          break;
        case 'steer':
          if (s.mode === 'ride' && Math.abs(g.inp.steer) > 0.3) st.acc += dt;
          ok = st.acc > 0.7;
          break;
        case 'pump':
          if (s.mode === 'ride' && g.inp.up) st.acc += dt;
          ok = st.acc > 0.8;
          break;
        case 'turn': case 'air':
          ok = st.counted > 0;
          break;
        case 'tube':
          if (s.mode === 'ride' && (s.inTube || (s.crouch > 0.6 && g.nearCurl))) st.acc += dt;
          ok = g.tubeT > 0.3 || st.acc > 1.0;
          break;
        case 'duck':
          ok = st.counted > 0;
          break;
        default: ok = true;
      }
      // enough tries on a ride step: back on the board after the third ride, the guide moves on
      if (!ok && RIDE_STEPS.includes(step.id) && st.rides >= RIDES_PER_STEP && !riding) ok = true;
      if (ok) { go(st.i + 1); return null; }
      // steps that need a wave: while he paddles, the next one comes soon and the line says what to do
      const needsRide = ['steer', 'pump', 'turn', 'air', 'tube'].includes(step.id);
      if (needsRide && !riding) {
        if (g.nextIn > 9 && s.mode === 'paddle' && g.peakDist <= NEAR_PEAK) wantWave = 7;
        const [text, caps] = waveHint(g);
        render(text === T.wait ? T.next : text, caps || 'paddle', true);
      } else if (step.id === 'wave') { const [text, caps] = waveHint(g); render(text, caps); }
      else if (step.id === 'duck' && riding) render(stepText(STEPS[3]), 'steer', true);
      else render(stepText(step), step.caps);
      return wantWave !== null ? { wantWave } : null;
    },
  };
}
