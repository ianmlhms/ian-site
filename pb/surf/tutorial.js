/* The first-time guide ("Wéi spillen?"): nine short steps shown at the moment they matter, each waiting until the player has done it:
 * paddle to the peak, paddle into a wave, stand up, steer, pump, a turn, an air, the barrel, a duck dive. One line of text plus the
 * keys (keyboard), the buttons (touch, the real button also pulses) or the gamepad buttons, whatever was used last. While it runs this
 * card is the only instruction on the screen (main.js keeps the status line quiet and lets the arrow point where the card says), the
 * wave comes when he is ready and does not break before he stands (`frame` returns that), the take-off is forgiving (`assist`), and
 * whatever goes wrong is answered with one sentence on what to do next time (`failText`). Runs on the first game, then on demand from
 * the menu. Luxembourgish and English (lang.js). */
import { WAVE } from './config.js';
import { lang, onLang } from './lang.js';

const KEY = 'pb_surf_tut';

/* Key caps per device: [caps, label] groups. Touch caps name the on-screen buttons (▲ ▼ ⤒ and the pad). */
const CAPS = {
  paddle: { kb: [[['W', '↑'], 'paddelen'], [['A', 'D'], 'lenken']], touch: [[['▲'], 'paddelen'], [['◀ ▶'], 'lenken']], pad: [[['X', 'RT'], 'paddelen'], [['Stick'], 'lenken']] },
  hold: { kb: [[['W', '↑'], 'gedréckt halen']], touch: [[['▲'], 'gedréckt halen']], pad: [[['X', 'RT'], 'gedréckt halen']] },
  stand: { kb: [[['Espace'], 'opstoen']], touch: [[['⤒'], 'opstoen']], pad: [[['A'], 'opstoen']] },
  steer: { kb: [[['A', 'D'], 'lenken']], touch: [[['◀ ▶'], 'lenken']], pad: [[['Stick'], 'lenken']] },
  turn: { kb: [[['A', 'D'], 'staark lenken']], touch: [[['◀ ▶'], 'staark lenken']], pad: [[['Stick'], 'staark lenken']] },
  air: { kb: [[['Espace'], 'sprangen'], [['Espace'], 'an der Loft: Salto']], touch: [[['⤒'], 'sprangen']], pad: [[['A'], 'sprangen']] },
  tube: { kb: [[['S', '↓'], 'hocken']], touch: [[['▼'], 'hocken']], pad: [[['B'], 'hocken']] },
  duck: { kb: [[['S', '↓'], 'dauchen']], touch: [[['▼'], 'dauchen']], pad: [[['B'], 'dauchen']] },
};
const LABEL_EN = {'paddelen': 'paddle', 'lenken': 'steer', 'opstoen': 'pop up', 'gedréckt halen': 'hold down', 'staark lenken': 'carve hard', 'sprangen': 'jump', 'an der Loft: Salto': 'in the air: flip', 'hocken': 'crouch', 'dauchen': 'duck'};
const label = (l) => (lang() === 'en' && LABEL_EN[l]) || l;
const TOUCH_BTN = { paddle: 'up', hold: 'up', stand: 'jump', air: 'jump', tube: 'down', duck: 'down' };

/** the text of a step in the active language */
export const stepText = (st) => (lang() === 'en' && st.en ? st.en : st.text);
export const STEPS = [
  { id: 'peak', caps: 'paddle', text: 'Hal „Paddelen“ gedréckt a lenk dem Feil uewen no.', en: 'Hold “Paddle” and steer towards the arrow at the top.' },
  { id: 'wave', caps: 'hold', text: 'Elo! Hal „Paddelen“ gedréckt, bis d\'Well dech huet.', en: 'Now! Hold “Paddle” until the wave has you.' },
  { id: 'stand', caps: 'stand', text: 'D\'Well huet dech: dréck elo „Opstoen“!', en: 'The wave has you: press “Pop up” now!' },
  { id: 'steer', caps: 'steer', text: 'Du stees! Lenk elo dem Feil no, laanscht d\'Well.', en: 'You are standing! Now steer along the wave: follow the arrow.' },
  { id: 'pump', caps: 'hold', text: 'Hal „Pompelen“ gedréckt: esou gëss de méi séier.', en: 'Hold “Pump” down: that makes you faster.' },
  { id: 'turn', caps: 'turn', text: 'Eng Kéier fir Punkten: d\'Well erop, dann erëm erof.', en: 'A turn for points: up the wave, then back down.' },
  { id: 'air', caps: 'air', text: 'Fuer séier d\'Well erop a sprang uewen!', en: 'Ride up the wave fast and jump at the top!' },
  { id: 'tube', caps: 'tube', text: 'Bleif no um Schaum an hock dech: d\'Well rullt iwwer dech, dat ass d\'Tube.', en: 'Stay close to the foam and crouch: the wave rolls over you, that is the tube.' },
  { id: 'duck', caps: 'duck', text: 'Fir d\'lescht: dréck „Dauchen“. Esou kënns de ënner wäissem Waasser duerch.', en: 'Last one: press “Duck”. That is how you get under whitewater.' },
];
const TT = {
  lb: {
    title: 'Wéi spillen?', skip: 'Iwwersprangen', done: 'Super, du kanns et! Vill Spaass.', step: 'Schrëtt {n} vun {m}',
    turn: 'Dréi dech Richtung Strand: dem Feil uewen no.', wait: 'Gutt! Waart e Moment: d\'Well kënnt vun hannen.', lift: 'Moment: du kënns zréck op de Peak.', white: 'Wäisst Waasser kënnt: dréck elo „Dauchen“!',
    fail: {
      heading: 'D\'Well ass fort. Dréi dech déi nächst Kéier méi fréi Richtung Strand.', paddle: 'D\'Well ass fort. Fänk déi nächst Kéier méi fréi un ze paddelen.', stand: 'D\'Well ass fort. Dréck déi nächst Kéier méi séier „Opstoen“.',
      lip: 'Wipeout! D\'Well ass op dech gefall. Lenk méi fréi laanscht d\'Well.', whitewater: 'Wipeout! Lenk laanscht d\'Well, net riichtaus op de Strand.', foam: 'Wipeout! Pompel an der Tube, da bleifs de virum Schaum.',
      land: 'Wipeout! Lenk manner an der Loft, da lants de riicht.', pushed: 'D\'wäisst Waasser huet dech ëmgehäit. Dauch déi nächst Kéier méi fréi.',
      over: 'Du bass hannen iwwer d\'Well gefuer. Lenk uewe méi fréi erëm erof.', slow: 'Du waars ze lues. Bleif op der schréier Säit vun der Well a pompel.', shallow: 'Hei ass et ze flaach. Fuer laanscht d\'Well, net op de Strand.',
    },
  },
  en: {
    title: 'How to play?', skip: 'Skip', done: 'Great, you can do it! Have fun.', step: 'Step {n} of {m}',
    turn: 'Turn to the beach: follow the arrow at the top.', wait: 'Good! Wait a moment: the wave comes from behind.', lift: 'One moment: you are being taken back to the peak.', white: 'Whitewater is coming: press “Duck” now!',
    fail: {
      heading: 'The wave is gone. Next time, turn to the beach sooner.', paddle: 'The wave is gone. Next time, start paddling sooner.', stand: 'The wave is gone. Next time, press “Pop up” faster.',
      lip: 'Wipeout! The wave fell on you. Steer along the wave sooner.', whitewater: 'Wipeout! Steer along the wave, not straight at the beach.', foam: 'Wipeout! Pump in the tube to stay ahead of the foam.',
      land: 'Wipeout! Steer less in the air, then you land straight.', pushed: 'The whitewater knocked you over. Next time, duck sooner.',
      over: 'You rode off the back of the wave. Steer back down sooner at the top.', slow: 'You were too slow. Stay on the steep side of the wave and pump.', shallow: 'It is too shallow here. Ride along the wave, not at the beach.',
    },
  },
};
const T = new Proxy({}, { get: (_, k) => TT[lang()][k] });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function tutorialDone(progress) {
  if (progress && progress.tut) return true;
  try { return localStorage.getItem(KEY) === '1'; } catch (error) { return false; }
}

/* How close to the peak (m) the guide sends waves; further away it says "back to the peak" (a first-timer 180 m inside was told to turn to
 * the beach, did exactly that and paddled to the beach). With the wave already on its way he may drift this much further (NEAR_LATE). */
const NEAR_PEAK = 20, NEAR_LATE = 40, AT_PEAK = 9;
/* s: the wave arrives this long after he is ready / "paddle now" / until he is ready the next one waits far out / (nearer than this it is
 * in sight and comes anyway; with his back to the sea he sees nothing) */
const WAVE_AFTER = 6.5, PADDLE_SOON = 3.6, WAVE_LATER = 40, WAVE_LATER_FROM = 26, WAVE_SEEN = 16, WAVE_SEEN_BACK = 8;
/* turned to the beach: sine of the heading to get there / to lose it again */
const TURNED = -0.65, TURNED_LOST = -0.25;
/* s the wave does not break after he stood up: the first time he has to find out how to steer / later; m a missed wave runs past him first */
const HOLD_FIRST = 5, HOLD_LATER = 1.5, HOLD_PAST = 6;
/* s he may lie on the wave without standing up: then back to the peak for the next one (it carried him all the way to the beach) */
const LIE_MAX = 9;
/* s the wave may lose him for a moment before the card stops saying "stand up" (it flickered between two instructions) */
const CAUGHT_GAP = 1.6;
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

  const st = { active: false, i: 0, t: 0, acc: 0, doneT: 0, shown: '', counted: 0, rides: 0, stood: 0, standT: 0, isTurned: false, wave: null, rode: 0, lieT: 0, freeT: 99, nav: '', log: [] };     // log: the steps reached (tests)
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
  /** What to do now to get the next wave: { text, caps, nav (where the arrow points), ready (the wave may come) }. One thing at a time. */
  function waveHint(g) {
    const isComing = g.waveIn < WAVE_AFTER + 0.5;
    if (st.freeT < CAUGHT_GAP) return { text: stepText(STEPS[2]), caps: 'stand' };
    if (g.danger) return { text: T.white, caps: 'duck' };
    if (g.liftIn >= 0) return { text: T.lift };
    if (st.i === 0 || g.peakDist > (st.isTurned && isComing ? NEAR_LATE : NEAR_PEAK)) return { text: stepText(STEPS[0]), caps: 'paddle', nav: 'peak' };
    if (!st.isTurned) return { text: T.turn, caps: 'steer', nav: 'beach' };
    return g.waveIn < PADDLE_SOON ? { text: stepText(STEPS[1]), caps: 'hold', ready: true } : { text: T.wait, ready: true };
  }
  /** A wave went by without him: the reason, once ('' = nothing missed). */
  function missedWave(g) {
    const before = st.wave;
    if (g.s.mode !== 'paddle' || st.nav === 'peak' || g.liftIn >= 0) { st.wave = null; return ''; }
    if (g.waveIn < 0.8 && g.waveId !== st.rode) st.wave = { id: g.waveId, wasReady: st.isTurned || (!!before && before.wasReady), wasCaught: g.s.caught || (!!before && before.wasCaught) };
    if (!before || before.id === g.waveId) return '';
    st.wave = null; st.freeT = 99;
    return before.wasCaught ? 'stand' : before.wasReady ? 'paddle' : 'heading';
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
    /** where the arrow at the top points: 'peak', 'beach', 'along' (the wave) or '' (no arrow) */
    get nav() { return st.nav; },
    /** he waits for the next wave facing the beach (the way to turn there is a step of its own, only once) */
    get facesBeach() { return st.active && st.i > 0 && st.i < STEPS.length - 1; },
    /** what to do differently after a fall / the end of a ride ('' = nothing went wrong) */
    failText: (reason) => T.fail[reason] || '',
    get stepId() { return st.active && st.i < STEPS.length ? STEPS[st.i].id : st.active ? 'done' : ''; },
    start() { st.active = true; st.doneT = 0; st.log = []; st.stood = 0; st.isTurned = false; st.wave = null; st.nav = ''; go(0); box.hidden = false; box.classList.remove('done'); document.body.classList.add('tut'); },
    stop() { if (st.active) finish(true); },
    /** An event from the game (surfer events + moves): { type, data }. */
    event(type, data) {
      if (!st.active || st.i >= STEPS.length) return;
      if (type === 'takeoff') { st.stood++; st.standT = 0; }
      const id = STEPS[st.i].id;
      if (id === 'turn' && type === 'move' && /Turn|Snap|Carve|Cutback|Roundhouse/.test(data.name)) st.counted = 1;
      if (id === 'air' && type === 'land') st.counted = 1;
      if (id === 'duck' && type === 'duck') st.counted = 1;
      if (id === 'stand' && type === 'takeoff') st.counted = 1;
      if (type === 'takeoff' && RIDE_STEPS.includes(id)) st.rides++;
    },
    /**
     * Once a frame while playing. g = { s (surfer state), inp (input), peakDist, waveId / waveIn (the next wave to reach him, s), danger
     * (broken water about to reach him), liftIn (s until he is taken back to the peak, or -1), tubeT, nearCurl }.
     * Returns { wantWave (s: the next wave is to reach him then; 0 = leave it), holdZ (no wave breaks outside this z), miss (why he missed one), lift (take
     * him back to the peak) }.
     */
    frame(dt, g) {
      if (!st.active) return null;
      const s = g.s;
      st.t += dt;
      if (st.i >= STEPS.length) {
        st.doneT += dt; st.nav = '';
        render(T.done, null);
        box.classList.add('done');
        if (st.doneT > 3.2) finish(false);
        return null;
      }
      const step = STEPS[st.i], isLast = step.id === 'duck';
      const riding = s.mode === 'ride' || s.mode === 'air';
      st.freeT = s.caught ? 0 : riding ? 99 : st.freeT + dt;
      if (riding) { st.standT += dt; st.rode = s.waveId || st.rode; }
      st.isTurned = Math.sin(s.phi) < (st.isTurned ? TURNED_LOST : TURNED);
      let ok = false;
      switch (step.id) {
        case 'peak': ok = g.peakDist < AT_PEAK || riding; break;
        case 'wave': ok = s.caught || riding; break;
        case 'stand':
          ok = st.counted > 0 || riding;
          // the wave went past without him: back to paddling into the next one
          if (!ok && !s.caught && s.mode === 'paddle' && st.t > 1.2) go(1);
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
        default: ok = st.counted > 0;
      }
      // enough tries on a ride step: back on the board after the third ride, the guide moves on
      if (!ok && RIDE_STEPS.includes(step.id) && st.rides >= RIDES_PER_STEP && !riding) ok = true;
      if (ok) { go(st.i + 1); return null; }
      const miss = isLast ? '' : missedWave(g);
      const hint = isLast ? { text: stepText(riding ? STEPS[3] : step), caps: riding ? 'steer' : step.caps, nav: riding ? 'along' : '' } : riding ? { text: stepText(step), caps: step.caps, nav: step.id === 'steer' ? 'along' : '' } : waveHint(g);
      st.nav = hint.nav || '';
      render(hint.text, hint.caps || null, step.id !== 'peak' && !hint.caps);
      if (isLast) return { holdZ: Infinity, miss };
      const isHeld = !riding || st.standT < (st.stood > 1 ? HOLD_LATER : HOLD_FIRST);
      st.lieT = !riding && s.caught ? st.lieT + dt : riding || g.waveIn > 2 ? 0 : st.lieT;
      if (st.lieT > LIE_MAX) { st.lieT = 0; st.wave = null; st.freeT = 99; return { holdZ: s.z - HOLD_PAST, miss: 'stand', lift: true }; }
      let wantWave = 0;
      if (!riding && hint.ready && g.waveIn > WAVE_AFTER) wantWave = WAVE_AFTER;
      else if (!riding && !hint.ready && g.waveIn < WAVE_LATER_FROM && g.waveIn > (st.isTurned ? WAVE_SEEN_BACK : WAVE_SEEN)) wantWave = WAVE_LATER;
      return { holdZ: isHeld ? s.z - HOLD_PAST : Infinity, wantWave, miss, lift: !!miss };
    },
  };
}
