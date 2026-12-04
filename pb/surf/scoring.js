/* Points of a ride. Moves (turns, airs, the barrel) go into a chain; the chain's multiplier grows with every DIFFERENT move in it; a chain
 * is banked after SCORE.chainBank seconds without a new move, at SCORE.chainMax moves or when the ride ends cleanly, and lost in a wipeout. Metres ridden along
 * the wave count on their own. A tube banks its points every SCORE.tubeBank s while he is inside (a wipeout deep in a long tube only
 * loses the last open seconds); leaving it, the rest goes into the chain as the move "Tube n s". Pure (no DOM). */
import { SCORE } from './config.js';

import { dec, pick } from './lang.js';
const SPIN_NAME = { 1: '180', 2: '360', 3: '540', 4: '720' };

export function judgeOf(points) { return Math.round(100 * (1 - Math.exp(-points / 5200))) / 10; }

/** The points of a tube of t s. */
export const tubePoints = (t) => SCORE.tubePerSec * Math.pow(t, SCORE.tubePow);

export function createScoring({ onMove = () => {}, onBank = () => {}, onLost = () => {}, onTubeBank = () => {} } = {}) {
  const st = {
    active: false, banked: 0, dist: 0, chain: [], chainPts: 0, idle: 0, best: null, wave: 0,
    turn: null, calm: 0, tubeT: 0, tubeOutT: 0, tubeMax: 0, tubeBankT: 0, tubeBankPts: 0, tubes: [], moves: 0, airs: 0, lastMove: null, extras: 0,
  };
  const mult = () => Math.min(4, 1 + 0.5 * (new Set(st.chain.map((m) => m.kind)).size - 1) + 0.15 * Math.max(0, st.chain.length - 1));

  function add(kind, name, pts, shown) {
    const repeats = st.chain.filter((m) => m.kind === kind).length;
    const value = Math.round(pts * Math.pow(0.65, repeats));
    const m = { kind, name, pts: value, shown: shown === undefined ? value : Math.round(shown) };
    st.chain.push(m); st.chainPts += value; st.idle = 0; st.moves++; st.lastMove = m;
    onMove(m, { chainPts: st.chainPts, mult: mult() });
    if (st.chain.length >= SCORE.chainMax) bank();          // a long chain is banked on its own: a wipeout can't take a whole ride
  }
  function bank() {
    if (!st.chain.length) return;
    const v = Math.round(st.chainPts * mult());
    st.banked += v;
    onBank({ pts: v, moves: st.chain.slice(), mult: mult() });
    st.chain = []; st.chainPts = 0; st.idle = 0;
  }
  function lose() {
    if (st.chain.length) onLost({ pts: Math.round(st.chainPts * mult()) });
    st.chain = []; st.chainPts = 0;
  }
  /** inside the tube: bank what the tube is worth so far (beyond what was banked before) */
  function bankTube() {
    const v = Math.round(tubePoints(st.tubeT) - st.tubeBankPts);
    st.tubeBankT = st.tubeT;
    if (v <= 0) return;
    st.tubeBankPts += v; st.banked += v;
    onTubeBank({ pts: v, t: st.tubeT, total: st.tubeBankPts });
  }
  /** out of the tube (or the ride ends in it): the open rest goes into the chain as the move (shown with the whole tube's value) */
  function closeTube() {
    if (st.tubeT >= 0.5) {
      const all = tubePoints(st.tubeT);
      st.tubes.push(+st.tubeT.toFixed(2));
      add('tube', `Tube ${dec(st.tubeT)} s`, Math.max(0, all - st.tubeBankPts), all);
    }
    st.tubeT = 0; st.tubeOutT = 0; st.tubeBankT = 0; st.tubeBankPts = 0;
  }
  function endTurn(s, h) {
    const t = st.turn; st.turn = null;
    if (!t) return;
    const ang = Math.abs(t.ang);
    if (ang < 0.95) return;
    const rate = ang / Math.max(0.1, t.time);
    const hf = t.yMid / Math.max(1, h);
    let name;
    if (t.back && ang > 2.5) name = ang > 4.2 ? 'Roundhouse' : 'Cutback';
    else if (hf > 0.62) name = rate > 3.1 ? 'Snap' : 'Top Turn';
    else if (hf < 0.36) name = 'Bottom Turn';
    else if (ang > 1.3) name = 'Carve';
    if (!name) return;
    const base = SCORE.turn[name];
    add(name === 'Snap' || name === 'Top Turn' ? 'top' : name === 'Bottom Turn' ? 'bottom' : name, name, base * (0.75 + 0.35 * Math.min(2.2, ang / 1.6)));
    void s;
  }

  return {
    st, mult,
    start(waveId, { late = false } = {}) {
      Object.assign(st, { active: true, banked: 0, dist: 0, chain: [], chainPts: 0, idle: 0, wave: waveId, turn: null, calm: 0, tubeT: 0, tubeOutT: 0, tubeMax: 0, tubeBankT: 0, tubeBankPts: 0, tubes: [], moves: 0, airs: 0, lastMove: null, extras: 0 });
      if (late) { st.banked += SCORE.lateDrop; st.extras += SCORE.lateDrop; onMove({ kind: 'late', name: 'Late Drop', pts: SCORE.lateDrop }, { chainPts: 0, mult: 1 }); }
    },
    /** Once a frame while the ride lasts. s = surfer state, h = wave height there. */
    frame(s, dt, h) {
      if (!st.active) return;
      if (s.mode === 'ride') {
        st.dist += Math.abs(s.vx) * dt;
        // turns
        const r = s.steerRate || 0;
        if (Math.abs(r) > 0.85) {
          if (!st.turn || Math.sign(r) !== Math.sign(st.turn.ang)) { if (st.turn) endTurn(s, h); st.turn = { ang: 0, time: 0, yMid: s.y, back: false, ySum: 0, n: 0 }; }
          st.turn.ang += r * dt; st.turn.time += dt; st.turn.ySum += s.y; st.turn.n++; st.turn.yMid = st.turn.ySum / st.turn.n;
          if (Math.cos(s.phi) < -0.2) st.turn.back = true;
          st.calm = 0;
        } else if (st.turn) { st.calm += dt; if (st.calm > 0.18) endTurn(s, h); }
        // barrel
        if (s.inTube) {
          st.tubeT += dt; st.tubeOutT = 0; st.tubeMax = Math.max(st.tubeMax, st.tubeT);
          if (st.tubeT - st.tubeBankT >= SCORE.tubeBank) bankTube();
        } else if (st.tubeT > 0) { st.tubeOutT += dt; if (st.tubeOutT > SCORE.tubeMerge) closeTube(); }
      } else if (s.mode === 'air' && st.tubeT > 0) closeTube();     // out of the barrel into the air: that tube is over
      if (s.mode === 'ride' || s.mode === 'air') {
        st.idle += dt;
        if (st.idle > SCORE.chainBank && st.chain.length && !st.turn && s.mode === 'ride') bank();
      }
    },
    landing({ quality, halves, flips = 0, air, grab }) {
      if (!st.active || quality === 'crash') return;
      if (air < 0.3 && halves === 0 && flips === 0) return;
      let pts = SCORE.airBase + SCORE.airPerSec * air;
      let name = 'Air';
      const spinName = SPIN_NAME[Math.min(4, halves)] || `${halves * 180}`;
      if (flips > 0) {
        // a flip: a backflip on its own, with a spin a corked rotation (worth more than both apart)
        pts += SCORE.flip[Math.min(2, flips)] || 2700;
        if (halves > 0) { pts = (pts + (SCORE.spin[Math.min(4, halves)] || 2000)) * SCORE.cork; name = `${flips > 1 ? 'Double ' : ''}Corked ${spinName}`; }
        else name = flips > 1 ? 'Double Backflip' : 'Backflip';
      } else if (halves > 0) { pts += SCORE.spin[Math.min(4, halves)] || 2000; name += ' ' + spinName; }
      if (grab >= 0.22) { pts += SCORE.grab; name += ' Grab'; }
      if (quality === 'sketchy') { pts *= 0.5; name += pick(' (wackeleg)', ' (sketchy)'); }
      st.airs++;
      add(flips > 0 ? 'flip' : halves > 0 ? 'spin' : 'air', name, pts);
    },
    /** The ride is over: clean (kick out / the wave faded) banks the chain, a wipeout loses it. Returns the wave's points. */
    end(clean) {
      if (!st.active) return 0;
      if (st.turn) st.turn = null;
      closeTube();
      if (clean) { bank(); const k = Math.round(st.banked * SCORE.kickout); st.banked += k; st.extras += k; } else lose();
      st.active = false;
      return this.total();
    },
    total() { return Math.round(st.banked + st.dist * SCORE.perMetre); },
    /** the open chain's value (lost in a wipeout, banked after SCORE.chainBank s without a new move or at a clean ride end) */
    pending() { return st.chain.length ? Math.round(st.chainPts * mult()) : 0; },
    /** inside the tube: the seconds and points already banked, and the open part (lost in a wipeout) */
    tubeInfo() { return { t: st.tubeT, bankT: st.tubeBankT, banked: st.tubeBankPts, open: Math.max(0, Math.round(tubePoints(st.tubeT) - st.tubeBankPts)) }; },
    live() { return Math.round(st.banked + st.dist * SCORE.perMetre + st.chainPts * mult()); },
  };
}
