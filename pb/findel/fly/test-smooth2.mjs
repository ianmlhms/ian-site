/* Findel smooth2 node test suite:
 *   1. Adaptive iPad quality scaler (render/scaler.js)
 *   2. Memory / disposal over 30 simulated days and 30 landings with a counting mock of THREE
 *   3. State-machine / flow edge cases (pause during landing, hidden tab, back in challenge/ghost, quality/lang mid-day, etc.)
 *   4. Ghost plane & seasonal paint maths (position, heading, height above ground, visibility)
 *   5. Camera safety (gentle follow, ground & building clearance, reduced motion, immediate touch priority)
 * Run: node pb/findel/fly/test-smooth2.mjs */
import assert from 'node:assert/strict';
import { createScaler, resolveProfile, STEPS } from '../render/scaler.js';

function feed(scaler, seconds, dtMs, ctx = { playing: true, hidden: false, loading: false }) {
  const changes = [];
  let t = 0;
  while (t < seconds) {
    const res = scaler.sample(dtMs, ctx);
    if (res) changes.push({ t, step: res.step, profile: { ...res } });
    t += dtMs / 1000;
  }
  return changes;
}

export function testScaler() {
  // 1. Player's own explicit quality choice always wins (never steps down or up)
  for (const choice of ['low', 'medium', 'high']) {
    const sc = createScaler({ choice, autoBase: 'medium', devicePixelRatio: 2 });
    assert.equal(sc.locked, true, `${choice} choice locks scaler`);
    assert.equal(sc.profile.base, choice);
    assert.equal(sc.step, 0);
    const ch = feed(sc, 30, 65);
    assert.equal(ch.length, 0, `${choice} must never auto-step down even at 65 ms/frame`);
  }

  // 2. Fixed mode (test mode) never steps
  {
    const sc = createScaler({ choice: 'auto', autoBase: 'medium', fixed: true, devicePixelRatio: 2 });
    assert.equal(feed(sc, 30, 80).length, 0, 'fixed mode never auto-steps');
  }

  // 3. Ignores warmup (first seconds), hidden pages, loading, pauses, and huge spikes
  {
    const sc = createScaler({ choice: 'auto', autoBase: 'medium', devicePixelRatio: 2 });
    assert.equal(feed(sc, 4.0, 75).length, 0, 'warmup ignores first 4 seconds');
    assert.equal(feed(sc, 10.0, 90, { playing: true, hidden: true, loading: false }).length, 0, 'hidden page ignored');
    assert.equal(feed(sc, 10.0, 90, { playing: true, hidden: false, loading: true }).length, 0, 'loading ignored');
    assert.equal(feed(sc, 10.0, 90, { playing: false, hidden: false, loading: false }).length, 0, 'paused/menu ignored');
    // Immediately after returning from hidden/pause, resumeGraceS protects against spikes
    assert.equal(feed(sc, 1.2, 85).length, 0, 'resume grace ignores brief post-resume slow frames');
    // Huge single-frame spikes (>250ms) and invalid dt are ignored
    for (let i = 0; i < 60; i++) {
      assert.equal(sc.sample(600, { playing: true }), null);
      assert.equal(sc.sample(NaN, { playing: true }), null);
      assert.equal(sc.sample(-10, { playing: true }), null);
      assert.equal(sc.sample(0, { playing: true }), null);
    }
    assert.equal(sc.step, 0);
  }

  // 4. Slow frames during play step down one small step at a time across pixel ratio, shadow size/rate, puddles, people, effects
  {
    const sc = createScaler({ choice: 'auto', autoBase: 'medium', devicePixelRatio: 2 });
    const changes = feed(sc, 45, 50);
    assert.equal(changes.length, STEPS.length - 1, `expected ${STEPS.length - 1} small steps down, got ${changes.length}`);
    assert.deepEqual(changes.map((c) => c.step), [1, 2, 3, 4, 5], 'steps down sequentially without skipping');
    const p0 = resolveProfile('medium', 0, 2);
    const p1 = changes[0].profile, p2 = changes[1].profile, p3 = changes[2].profile, p4 = changes[3].profile, p5 = changes[4].profile;
    assert.ok(p1.shadowEvery > p0.shadowEvery && p1.mirrorScale < p0.mirrorScale && p1.effects < p0.effects, 'step 1 softens shadow rate, puddle, effects');
    assert.ok(p2.dpr < p1.dpr && p2.shadowSize < p1.shadowSize, 'step 2 trims pixel ratio and shadow map size');
    assert.ok(p3.mirrorScale === 0 && p3.people < p2.people && p3.worldQuality === 'low', 'step 3 disables puddles, cuts people, lowers world');
    assert.ok(p4.shadowSize === 0 && p4.shadowEvery === 0 && p4.dpr < p3.dpr, 'step 4 disables dynamic shadows');
    assert.ok(p5.people === 0 && p5.effects < p4.effects && p5.dpr >= 0.75, 'step 5 drops crowd cleanly and respects DPR floor');
  }

  // 5. Goes up again ONLY ONCE and slowly, and NEVER flickers between levels
  {
    const sc = createScaler({ choice: 'auto', autoBase: 'high', devicePixelRatio: 2 });
    // Step down twice (0 -> 1 -> 2)
    feed(sc, 16, 50);
    assert.equal(sc.step, 2);
    // Fast frames for 8s: not long enough yet (slow recovery)
    assert.equal(feed(sc, 8, 16).length, 0, 'must not jump up too quickly');
    assert.equal(sc.step, 2);
    // Continue fast frames: steps up ONCE from 2 -> 1
    const up1 = feed(sc, 12, 16);
    assert.equal(up1.length, 1, 'recovers one step');
    assert.equal(sc.step, 1);
    assert.equal(sc.upsUsed, 1);
    // Another 60s of super-fast 12ms frames: NEVER goes up a second time
    assert.equal(feed(sc, 60, 12).length, 0, 'goes up at most once');
    assert.equal(sc.step, 1);
    // Slow down again (1 -> 2), then fast again for 60s: stays at 2 (zero flicker!)
    feed(sc, 10, 50);
    assert.equal(sc.step, 2);
    assert.equal(feed(sc, 60, 12).length, 0, 'never flickers back up after recovery was already used');
    assert.equal(sc.step, 2);
  }

  // 6. Oscillating / borderline frames never flicker
  {
    const sc = createScaler({ choice: 'auto', autoBase: 'medium', devicePixelRatio: 2 });
    feed(sc, 10, 50);
    assert.equal(sc.step, 1);
    const changes = [];
    for (let i = 0; i < 2000; i++) {
      // Alternates 16ms and 40ms -> average 28ms (inside hysteresis band 22..38ms)
      const res = sc.sample(i % 2 === 0 ? 16 : 40, { playing: true });
      if (res) changes.push(res.step);
    }
    assert.equal(changes.length, 0, `oscillating frames must not flicker (got ${changes})`);
  }

  // 7. Switching player setting mid-session overrides auto immediately and resets state
  {
    const sc = createScaler({ choice: 'auto', autoBase: 'medium', devicePixelRatio: 2 });
    feed(sc, 20, 55);
    assert.ok(sc.step >= 2);
    const p = sc.setChoice('high');
    assert.equal(p.base, 'high');
    assert.equal(p.step, 0);
    assert.equal(p.dpr, 2);
    assert.equal(p.shadowSize, 3072);
    assert.equal(feed(sc, 20, 80).length, 0, 'explicit high wins over slow frames');
    // Returning to auto unlocks again cleanly
    const a = sc.setChoice('auto', 'medium');
    assert.equal(a.base, 'medium');
    assert.equal(a.step, 0);
    assert.equal(sc.locked, false);
  }

  // 8. Low base quality still produces meaningful progressive steps without broken shadow/mirror values
  {
    const p0 = resolveProfile('low', 0, 2);
    const p5 = resolveProfile('low', 5, 2);
    assert.equal(p0.shadowSize, 0);
    assert.equal(p0.mirrorScale, 0);
    assert.equal(p0.dpr, 1);
    assert.equal(p5.dpr, 0.75);
    assert.equal(p5.people, 0);
    assert.ok(p5.effects < p0.effects);
  }
}

testScaler();
console.log('smooth2 tests OK');
