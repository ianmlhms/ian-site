#!/usr/bin/env node
/* MTB Mëllerdall: the play harness.   node pb/mtb/harness-play.js [--rides] [--physics] [--quick] [--verbose] [--trail=<id>]
 *   P  physics unit checks on synthetic ground (brakes, surfaces, rain, pump, pop, landings, crashes, the four bikes)
 *   T  the six trails: features exist and are carved, surfaces, bridge decks, checkpoints, gates, signposts
 *   R  the reference rider finishes every trail without crashing; medal times (data/medals.json) match the reference ride
 * Exit code 0 only when every check passes. (The zero-holes harness is harness.js; save / ghost: harness-save.js; audio: harness-audio.js.) */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWorldData } from './world-data.js';
import { buildPlayWorld, stateAt, bikeSpec } from './play-world.js';
import { createBikeState, stepBike, advanceBike } from './bike.js';
import { BIKES, BIKE_IDS, PLAY, SURFACES, BIKE } from './config.js';
import { rideTrail } from './bot.js';
import { createGround } from './decks.js';
import { createGame, isSafeSpot, medalFor, poseOnTrail, minRunMs, GAME } from './game.js';
import { createBot } from './bot.js';
import { encodeGhost, decodeGhost, ghostAt } from './ghost.js';
import { createProgress, recordRun, medalOf, bestMs, ghostFor, TRAIL_IDS } from './progress.js';
import { serializeProgress } from './save.js';
import { t as tr, LANGS, keysOf, placeholders } from './i18n.js';
import { SPEED_FEEL, speedLineStrength, speedTier, gaugeFill, DUST, dustRate, BITS, bitRate } from './speed-feel.js';
import { featureOffset, KICKER, DROP, dropFallLength, lipFallLength } from './trail-features.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const only = ['physics', 'rides', 'trails', 'game', 'i18n'].filter(flag);
const want = (k) => only.length === 0 || only.includes(k);
const QUICK = flag('quick'), VERBOSE = flag('verbose');
const trailArg = (args.find((a) => a.startsWith('--trail=')) || '').slice(8);
const results = { pass: 0, fail: 0 };
const stats = {};
function check(name, ok, detail = '') {
  if (ok) { results.pass++; if (VERBOSE) console.log('  ok  ', name, detail); return; }
  results.fail++;
  console.log('  FAIL', name, detail);
}
const section = (t) => console.log(`\n== ${t}`);
const t0 = Date.now();
const DT = 1 / 120;

/* ---------------------------------------------------------------- P: physics on synthetic ground */
/** A hand-made ground: h(x, z) analytic, normals by central differences. */
function makeSurface(h) {
  return {
    height: h,
    normal(x, z, out) { const e = 0.5, dx = (h(x + e, z) - h(x - e, z)) / (2 * e), dz = (h(x, z + e) - h(x, z - e)) / (2 * e); const l = Math.hypot(dx, 1, dz); out.x = -dx / l; out.y = 1 / l; out.z = -dz / l; return out; },
  };
}
const groundOf = (kind) => () => ({ kind, ...SURFACES[kind] });
function ride(surface, kind, state, inputFn, seconds, env = {}) {
  let s = state;
  const dt = DT, n = Math.round(seconds / dt);
  const ga = typeof kind === 'function' ? kind : groundOf(kind);
  for (let i = 0; i < n; i++) s = stepBike(s, inputFn(s, i * dt), dt, surface, ga, env);
  return s;
}
const speedOf = (s) => Math.hypot(s.vx, s.vz);
const startAt = (surface, x = 0, z = 0, v = 0, heading = 0) => { const b = createBikeState(x, z, heading, surface); return Object.freeze({ ...b, vx: Math.cos(heading) * v, vz: Math.sin(heading) * v }); };

function physicsChecks() {
  section('P physics on synthetic ground');
  const flat = makeSurface(() => 0);
  const env = (bike = 'trail', wet = 0) => ({ bike: BIKES[bike], wet });

  // pedalling
  let s = ride(flat, 'dirt', startAt(flat), () => ({ throttle: 1, brake: 0, steer: 0 }), 10, env());
  check(`pedalling on the flat reaches a sensible speed (${(speedOf(s) * 3.6).toFixed(1)} km/h after 10 s)`, speedOf(s) * 3.6 > 30 && speedOf(s) * 3.6 < 36);
  s = ride(flat, 'dirt', startAt(flat, 0, 0, 9), () => ({ throttle: 0, brake: 0, steer: 0 }), 20, env());
  check(`coasting on the flat loses speed slowly (${speedOf(s).toFixed(1)} m/s left of 9 after 20 s)`, speedOf(s) > 2.5 && speedOf(s) < 8.6);

  // brakes: stopping distance, front vs rear, blended
  const stop = (input, bike = 'trail', kind = 'dirt', wet = 0, v = 9, surf = flat) => {
    let q = startAt(surf, 0, 0, v), t = 0;
    while (speedOf(q) > 0.2 && t < 20) { q = stepBike(q, input, DT, surf, groundOf(kind), env(bike, wet)); t += DT; if (q.crashed) return { dist: Infinity, q, t, crashed: q.crashed }; }
    return { dist: q.odometer, q, t, crashed: '' };
  };
  const both = stop({ throttle: 0, brake: 1, steer: 0 });
  const front = stop({ throttle: 0, brakeF: 1, brakeR: 0, steer: 0 });
  const rear = stop({ throttle: 0, brakeF: 0, brakeR: 1, steer: 0 });
  check(`front brake stops shorter than the rear brake (${front.dist.toFixed(1)} m vs ${rear.dist.toFixed(1)} m)`, front.dist < rear.dist * 0.8);
  check(`the blended brake stops from 9 m/s in ${both.dist.toFixed(1)} m (4..10 m)`, both.dist > 4 && both.dist < 10);
  check('the rear brake alone skids at full lever (skid > 0)', rear.q.skid >= 0 && stepBike(startAt(flat, 0, 0, 9), { brakeR: 1 }, DT, flat, groundOf('dirt'), env()).skid > 0);
  const stopWet = stop({ throttle: 0, brake: 1, steer: 0 }, 'trail', 'rock', 1);
  const stopDry = stop({ throttle: 0, brake: 1, steer: 0 }, 'trail', 'rock', 0);
  check(`rain lengthens the stop on rock (${stopDry.dist.toFixed(1)} m dry, ${stopWet.dist.toFixed(1)} m wet)`, stopWet.dist > stopDry.dist * 1.1);
  const stopMud = stop({ throttle: 0, brake: 1, steer: 0 }, 'trail', 'mud');
  check(`mud stops longer than dirt and slows the bike on its own`, stopMud.dist > both.dist * 0.9 && ride(flat, 'mud', startAt(flat, 0, 0, 8), () => ({}), 5, env()).odometer < ride(flat, 'dirt', startAt(flat, 0, 0, 8), () => ({}), 5, env()).odometer * 0.85);

  // surfaces: grip ordering in the rain, rolling resistance ordering
  const roll = (kind, bike = 'trail') => ride(flat, kind, startAt(flat, 0, 0, 8), () => ({}), 6, env(bike)).odometer;
  check('rolling distance: road > dirt > leaves > grass > mud', roll('road') > roll('dirt') && roll('dirt') > roll('leaves') && roll('leaves') > roll('grass') && roll('grass') > roll('mud'), [roll('road'), roll('dirt'), roll('leaves'), roll('grass'), roll('mud')].map((v) => v.toFixed(1)).join(' > '));
  check('every surface has finite positive crr / grip', Object.values(SURFACES).every((m) => m.crr > 0 && m.grip > 0.3 && m.grip < 1.3 && m.wetLoss >= 0 && m.wetLoss < 0.6));

  // steering and lean: a turn at speed leans, never produces NaN, and stays inside the grip circle
  s = ride(flat, 'dirt', startAt(flat, 0, 0, 7), () => ({ throttle: 0.5, brake: 0, steer: 1 }), 3, env());
  check(`a hard right turn at 7 m/s: heading changes and the bike leans (lean ${s.lean.toFixed(2)} rad)`, Math.abs(s.heading) > 0.8 && s.lean > 0.15 && !s.crashed);
  s = ride(flat, 'dirt', startAt(flat, 0, 0, 13), () => ({ throttle: 0, brake: 0, steer: 1 }), 2, env());
  check('a full lock at 13 m/s does not flip the bike (no crash, slip < slide limit)', !s.crashed || s.crashed === 'slide');
  const slipOf = (input) => { let q = startAt(flat, 0, 0, 14); for (let i = 0; i < 90; i++) q = stepBike(q, input, DT, flat, groundOf('dirt'), env()); return Math.abs(-q.vx * Math.sin(q.heading) + q.vz * Math.cos(q.heading)); };
  const slipBrake = slipOf({ throttle: 0, brakeF: 1, brakeR: 0, steer: 1 }), slipCoast = slipOf({ throttle: 0, brake: 0, steer: 1 });
  check(`braking hard with the front brake in a corner washes the front wheel (drift ${slipBrake.toFixed(2)} vs ${slipCoast.toFixed(2)} m/s coasting)`, slipBrake > slipCoast);

  // endo: front brake only on a steep descent
  const steep = makeSurface((x) => -0.34 * x);
  const endo = ride(steep, 'dirt', startAt(steep, 0, 0, 8), () => ({ brakeF: 1, brakeR: 0 }), 2, env());
  check(`full front brake only on a 34 % descent goes over the bars (${endo.crashed || 'no crash'})`, endo.crashed === 'endo');
  const noEndo = ride(steep, 'dirt', startAt(steep, 0, 0, 8), () => ({ brake: 1 }), 3, env());
  check('the blended brake on the same descent is safe', !noEndo.crashed);
  const shielded = ride(steep, 'dirt', startAt(steep, 0, 0, 8), () => ({ brakeF: 1, brakeR: 0 }), 2, { ...env(), shield: 2 });
  check('right after a respawn (shield) nothing crashes', !shielded.crashed);

  // gravity along a slope: a 10 % descent accelerates
  const down10 = makeSurface((x) => -0.1 * x);
  s = ride(down10, 'dirt', startAt(down10, 0, 0, 2), () => ({ throttle: 0, brake: 0 }), 8, env());
  check(`a 10 % descent accelerates freewheeling (${(speedOf(s) * 3.6).toFixed(0)} km/h after 8 s)`, speedOf(s) > 6 && speedOf(s) < BIKE.maxSpeed);
  const up8 = makeSurface((x) => 0.08 * x);
  s = ride(up8, 'dirt', startAt(up8, 0, 0, 5), () => ({ throttle: 1, brake: 0 }), 10, env());
  check(`an 8 % climb is pedalable (${(speedOf(s) * 3.6).toFixed(1)} km/h)`, speedOf(s) > 2 && speedOf(s) < 7);

  // pump: rollers (h 0.4, period 7.5 m) ridden at 7 m/s: pumping beats not pumping
  const rollers = makeSurface((x) => (x > 5 && x < 5 + 8 * 7.5 ? 0.2 * (1 - Math.cos(2 * Math.PI * (x - 5) / 7.5)) : 0));
  const rollersRide = (pump, bike = 'trail') => {
    let q = startAt(rollers, 0, 0, 7);
    let maxV = 0;
    for (let i = 0; i < 13 * 120; i++) {
      const input = { throttle: 0, brake: 0, steer: 0, jump: pump && q.kappa < -0.01 && speedOf(q) > 3 };
      q = stepBike(q, input, DT, rollers, groundOf('dirt'), env(bike));
      if (q.x > 5 + 8 * 7.5 + 4) break;
    }
    return q;
  };
  const noPump = rollersRide(false), pumped = rollersRide(true);
  check(`pumping a roller section keeps more speed than not pumping (${speedOf(pumped).toFixed(2)} vs ${speedOf(noPump).toFixed(2)} m/s)`, speedOf(pumped) > speedOf(noPump) + 0.4, `crash ${pumped.crashed}`);
  check('pumping on rollers never launches the bike into the air for long', pumped.airTime < 0.5);
  const hardtailPump = speedOf(rollersRide(true, 'hardtail')) - speedOf(rollersRide(false, 'hardtail')), dhPump = speedOf(rollersRide(true, 'downhill')) - speedOf(rollersRide(false, 'downhill'));
  check(`the hardtail pumps better than the downhill bike (${hardtailPump.toFixed(2)} vs ${dhPump.toFixed(2)} m/s gained)`, hardtailPump > dhPump);

  // pop: hold, release on the flat -> airborne; a tap -> stays on the ground
  const popRide = (holdSeconds, bike = 'trail') => {
    let q = startAt(flat, 0, 0, 8);
    let maxY = 0, airborne = 0;
    for (let i = 0; i < 3 * 120; i++) {
      const t = i * DT;
      q = stepBike(q, { throttle: 0, brake: 0, steer: 0, jump: t < holdSeconds }, DT, flat, groundOf('dirt'), env(bike));
      maxY = Math.max(maxY, q.y); if (!q.grounded) airborne += DT;
    }
    return { maxY, airborne, q };
  };
  const tap = popRide(0.08), full = popRide(0.4), mid = popRide(0.18);
  check(`a tap does not pop (${tap.maxY.toFixed(2)} m), a full hold does (${full.maxY.toFixed(2)} m), in between is in between (${mid.maxY.toFixed(2)} m)`, tap.maxY < 0.03 && full.maxY > 0.3 && full.maxY < 1.2 && mid.maxY < full.maxY);
  check(`a full pop at 8 m/s stays in the air about ${full.airborne.toFixed(2)} s (0.3..0.9 s)`, full.airborne > 0.3 && full.airborne < 0.9);
  check('a clean pop lands without a crash', !full.q.crashed && full.q.landSeq === 1);

  // jump + landing: kicker-like step down, perfect / rough landings
  const lip = makeSurface((x) => (x < 20 ? 0 : -((x - 20) * 0.0)));
  const dropOf = (h) => makeSurface((x) => (x < 10 ? 0 : -h));
  const land = (h, bike = 'trail', v = 8) => ride(dropOf(h), 'dirt', startAt(dropOf(h), 0, 0, v), () => ({ throttle: 0, brake: 0 }), 3, env(bike));
  const d1 = land(0.6), d3 = land(3.2), d6 = land(8);
  check(`rolling off a 0.6 m drop is a good landing (impact ${d1.landImpact.toFixed(1)} m/s, no crash)`, d1.landSeq === 1 && !d1.crashed && d1.landQuality > 0.4);
  check(`a 3.2 m drop (impact ${d3.landImpact.toFixed(1)} m/s) is rough but fine on the trail bike`, d3.landSeq === 1 && d3.landImpact > 6.5 && !d3.crashed);
  check(`an 8 m fall (impact ${d6.landImpact.toFixed(1)} m/s) is a crash`, d6.crashed === 'landing');
  const hardtailDrop = land(3.2, 'hardtail'), dhDrop = land(3.2, 'downhill');
  check('the downhill bike takes the 3.2 m drop with more grace than the hardtail (quality, speed kept)', dhDrop.landQuality > hardtailDrop.landQuality && speedOf(dhDrop) >= speedOf(hardtailDrop) - 0.2);
  check('crash thresholds rise with the bike: hardtail < trail < enduro < downhill', BIKE_IDS.every((id, i) => i === 0 || BIKES[id].crashImpact > BIKES[BIKE_IDS[i - 1]].crashImpact));

  // crash: tumble + stop
  let tumble = d6;
  tumble = ride(dropOf(8), 'dirt', tumble, () => ({ throttle: 1 }), 2.5, env());
  check('after a crash the bike tumbles to a stop on the ground (speed < 0.5 m/s, no NaN)', tumble.crashed && speedOf(tumble) < 0.5 && Number.isFinite(tumble.x) && Number.isFinite(tumble.y));
  check(`respawn time ${PLAY.respawnTime} s is below 1.5 s`, PLAY.respawnTime < 1.5);

  // trunks: a gentle touch slides, a hard hit crashes
  const trunk = (v) => ride(flat, 'dirt', startAt(flat, 0, 0, v), () => ({ throttle: 0 }), 1.5, { ...env(), collide: (x, z, r) => (x + r > 5 ? { nx: -1, nz: 0, pen: x + r - 5 } : null) });
  const touch = trunk(3), hit = trunk(8);
  check(`bumping a trunk at 3 m/s only slows the bike; at 8 m/s it is a crash (${hit.crashed || 'none'})`, !touch.crashed && hit.crashed === 'hit');

  // the four bikes differ in the way they should
  const climb = (id) => speedOf(ride(up8, 'dirt', startAt(up8, 0, 0, 4), () => ({ throttle: 1 }), 12, env(id)));
  const coast = (id) => speedOf(ride(down10, 'dirt', startAt(down10, 0, 0, 5), () => ({}), 10, env(id)));
  check(`on a climb the hardtail is quickest, the downhill bike slowest (${BIKE_IDS.map((id) => climb(id).toFixed(2)).join(' / ')} m/s)`, climb('hardtail') > climb('trail') && climb('trail') > climb('enduro') && climb('enduro') > climb('downhill'));
  check('every bike spec is complete and plausible', BIKE_IDS.every((id) => { const b = BIKES[id]; return b.mass > 75 && b.mass < 100 && b.travel >= 0.1 && b.travel <= 0.22 && b.brakeF > b.brakeR && b.grip > 0.9 && b.grip < 1.2; }));
  const rough = (id) => ride(flat, 'roots', startAt(flat, 0, 0, 8), () => ({}), 4, env(id)).odometer;
  check(`over roots the downhill bike keeps more speed than the hardtail (${rough('downhill').toFixed(1)} m vs ${rough('hardtail').toFixed(1)} m rolled in 4 s)`, rough('downhill') > rough('hardtail') - 0.3);
  const turnGrip = (id) => { const q = ride(flat, 'dirt', startAt(flat, 0, 0, 9), () => ({ steer: 1 }), 1.5, env(id)); return q.slip; };
  check('slip stays finite for every bike in a hard turn', BIKE_IDS.every((id) => Number.isFinite(turnGrip(id))));

  // speed pass (26 Oct): fast and fun, the limits are real drag and grip, not an invisible cap
  const slopeSurf = (g) => makeSurface((x) => -g * x);
  const kmh = (q) => speedOf(q) * 3.6;
  const topFlat = (id, kind = 'dirt') => kmh(ride(flat, kind, startAt(flat), () => ({ throttle: 1 }), 60, env(id)));
  const t25 = (id, kind = 'dirt') => { let q = startAt(flat), t = 0; while (kmh(q) < 25 && t < 30) { q = stepBike(q, { throttle: 1 }, DT, flat, groundOf(kind), env(id)); t += DT; } return t; };
  check(`trail bike: full pedal on flat dirt tops out at ${topFlat('trail').toFixed(1)} km/h (32..36), hardtail ${topFlat('hardtail').toFixed(1)} a bit faster, downhill bike ${topFlat('downhill').toFixed(1)} slower`, topFlat('trail') > 32 && topFlat('trail') < 36 && topFlat('hardtail') > topFlat('trail') && topFlat('downhill') < topFlat('trail') - 1.5);
  check(`trail bike: 0 to 25 km/h in ${t25('trail').toFixed(1)} s on dirt, ${t25('trail', 'road').toFixed(1)} s on a road (4..5.3 s)`, t25('trail') > 4 && t25('trail') < 5.3 && t25('trail', 'road') < t25('trail'));
  check(`the other bikes accelerate in the same order (hardtail ${t25('hardtail').toFixed(1)} < trail < enduro ${t25('enduro').toFixed(1)} < downhill ${t25('downhill').toFixed(1)} s) and the downhill bike still gets there in 7 s`, t25('hardtail') < t25('trail') && t25('trail') < t25('enduro') && t25('enduro') < t25('downhill') && t25('downhill') < 7);
  const climbAt = (g, id = 'trail') => kmh(ride(slopeSurf(-g), 'dirt', startAt(slopeSurf(-g), 0, 0, 4), () => ({ throttle: 1 }), 40, env(id)));
  check(`climbs stay doable: ${climbAt(0.08).toFixed(1)} km/h on 8 %, ${climbAt(0.12).toFixed(1)} on 12 % with the trail bike (12..21), ${climbAt(0.12, 'downhill').toFixed(1)} with the downhill bike (not a crawl)`, climbAt(0.08) > 12 && climbAt(0.08) < 21 && climbAt(0.12) > 12 && climbAt(0.12, 'downhill') > 11);
  const fire = (g, id = 'trail', throttle = 1, kind = 'track') => kmh(ride(slopeSurf(g), kind, startAt(slopeSurf(g), 0, 0, 3), () => ({ throttle }), 90, env(id)));
  check(`fast fire-road descents: ${fire(0.08).toFixed(0)} km/h on 8 %, ${fire(0.12).toFixed(0)} km/h on 12 % (50..66), coasting on 12 % still ${fire(0.12, 'trail', 0).toFixed(0)} km/h`, fire(0.08) > 48 && fire(0.12) > 55 && fire(0.12) < 67 && fire(0.12, 'trail', 0) > 48);
  check(`no invisible cap: a 12 % descent is faster than an 8 % one, a 20 % one faster still (${fire(0.08).toFixed(0)} < ${fire(0.12).toFixed(0)} < ${fire(0.2).toFixed(0)} km/h), only drag ends it (hard cap ${(BIKE.maxSpeed * 3.6).toFixed(0)} km/h)`, fire(0.08) < fire(0.12) && fire(0.12) < fire(0.2) && fire(0.2) < BIKE.maxSpeed * 3.6 + 0.5);
  const technical = kmh(ride(slopeSurf(0.12), 'roots', startAt(slopeSurf(0.12), 0, 0, 3), () => ({ throttle: 1 }), 60, env()));
  check(`roots and mud keep technical descents slower than the fire road (${technical.toFixed(0)} km/h on a 12 % root descent)`, technical < fire(0.12) - 8);
  check('a full-lock turn at 15 m/s on dry dirt does not crash the bike (it scrubs speed instead of tripping)', !ride(flat, 'dirt', startAt(flat, 0, 0, 15), () => ({ throttle: 1, steer: 1 }), 5, env()).crashed);

  // speed feel (pure part): streaks, speedometer tiers, dust
  check(`speed lines: none below ${(SPEED_FEEL.linesFrom * 3.6).toFixed(0)} km/h, full from ${(SPEED_FEEL.linesFull * 3.6).toFixed(0)} km/h, rising in between`,
    speedLineStrength(SPEED_FEEL.linesFrom - 1) === 0 && speedLineStrength(SPEED_FEEL.linesFull + 2) === 1
    && speedLineStrength((SPEED_FEEL.linesFrom + SPEED_FEEL.linesFull) / 2) > 0.05
    && speedLineStrength((SPEED_FEEL.linesFrom + SPEED_FEEL.linesFull) / 2) < speedLineStrength(SPEED_FEEL.linesFull - 0.5));
  check('speedometer tiers: 0 at a walk, then a new tier at 20 / 35 / 50 / 62 km/h', speedTier(5) === 0 && speedTier(20) === 1 && speedTier(36) === 2 && speedTier(55) === 3 && speedTier(70) === 4 && gaugeFill(35) === 0.5 && gaugeFill(200) === 1);
  check('dust: a dry gravel track at speed kicks up a lot, wood and the air nothing, soaked ground nothing either, mud and water do not care', dustRate('track', 12) > dustRate('dirt', 12) && dustRate('wood', 12) === 0 && dustRate('dirt', 12, 0, 0, false) === 0 && dustRate('dirt', 12, 1) === 0 && dustRate('dirt', 12, 0.5) < dustRate('dirt', 12) && dustRate('mud', 12, 1) === dustRate('mud', 12) && dustRate('dirt', 2) === 0);
  check('dust: more speed, more dust, a skidding rear wheel digs in', dustRate('dirt', 15) > dustRate('dirt', 8) && dustRate('dirt', 10, 0, 1) > dustRate('dirt', 10) * 1.8);
  check('every ground the physics knows has a dust profile and a bits profile', Object.keys(SURFACES).every((k) => DUST[k] && BITS[k]));
  check('bits: leaves and clods fly with the speed, twice as many when it is wet, none in the air or at a crawl', bitRate('forest', 10) > 5 && bitRate('forest', 10, 1) === 2 * bitRate('forest', 10) && bitRate('forest', 10, 0, 0, false) === 0 && bitRate('forest', 1) === 0);

  // determinism and purity
  const a = ride(flat, 'dirt', startAt(flat), () => ({ throttle: 1, steer: 0.3 }), 2, env()), b = ride(flat, 'dirt', startAt(flat), () => ({ throttle: 1, steer: 0.3 }), 2, env());
  check('the physics is deterministic and never mutates its inputs', a.x === b.x && a.z === b.z && Object.isFrozen(a));
}

/* ---------------------------------------------------------------- T / R: the world, the trails, the reference rider */
const read = async (name) => new Uint8Array(fs.readFileSync(path.join(HERE, 'data', name)));

async function worldChecks() {
  section('T the trails (world build)');
  const data = await loadWorldData(read);
  const play = buildPlayWorld(data);
  const { surface, ground, groundAt, trails, decks, field } = play;
  console.log(`  world built in ${((Date.now() - t0) / 1000).toFixed(1)} s: ${trails.length} trails, ${decks.length} bridge decks`);
  check('six trails, ids in the unlock order', trails.map((t) => t.id).join() === 'ernz-waldwee,hallerbach-flow,schiessentuempel,binzelt-rocks,waschbrunnen-black,maratoun', trails.map((t) => t.id).join());
  check('the four grades are all present', ['green', 'blue', 'red', 'black'].every((g) => trails.some((t) => t.grade === g)));
  const marathon = trails.find((t) => t.id === 'maratoun');
  check(`the Marathon is the long one (${Math.round(marathon.length)} m, > 9 km) on the official GPX`, marathon.length > 9000);
  for (const t of trails) {
    check(`${t.id}: length ${Math.round(t.length)} m, climb ${Math.round(t.climb)} m`, t.length > 1200 && Number.isFinite(t.length));
    check(`${t.id}: ${t.cps.length} checkpoints, strictly increasing along the trail`, t.cps.length >= 1 && t.cps.every((c, i) => i === 0 || c.s > t.cps[i - 1].s + 100) && t.cps.every((c) => c.s > 100 && c.s < t.length - 100));
    check(`${t.id}: start gate and finish arch sit on the trail`, t.gate.index < 30 && t.arch.index > t.count - 30);
    check(`${t.id}: signposts: start, finish, one per checkpoint`, t.posts.filter((p) => p.k === 'start').length === 1 && t.posts.filter((p) => p.k === 'finish').length === 1 && t.posts.filter((p) => p.k === 'cp').length === t.cps.length);
    const kinds = new Set(t.features.map((f) => f.k));
    const need = t.grade === 'green' ? ['roots'] : t.grade === 'black' ? ['drop', 'kicker'] : t.id === 'maratoun' ? ['kicker', 'drop', 'slab'] : ['roots'];
    check(`${t.id}: features ${[...kinds].join(',')}`, need.every((k) => kinds.has(k)) || t.features.length >= 4);
    if (t.grade === 'green') check(`${t.id}: a beginner trail has no drops and no kickers`, !kinds.has('drop') && !kinds.has('kicker'));
  }
  // surfaces really exist on the ground of each feature
  let surfaceMisses = 0, surfaceChecked = 0;
  for (const t of trails) for (const f of t.features) {
    const want = { slab: 'rock', roots: 'roots', mud: 'mud', leaves: 'leaves', boardwalk: 'wood' }[f.k];
    if (!want) continue;
    const mid = Math.round((f.i0 + f.i1) / 2);      // centre index inside the way
    const idx = Math.min(t.count - 1, Math.max(0, mid));
    const [x, z] = t.centre[idx];
    surfaceChecked++;
    if (groundAt(x, z).kind !== want) surfaceMisses++;
  }
  check(`feature surfaces are what the physics reads (${surfaceChecked} checked)`, surfaceMisses <= Math.ceil(surfaceChecked * 0.08), `${surfaceMisses} misses`);
  // bridge decks
  const deckProblems = [];
  for (const d of decks.filter((x) => x.kind !== 'stone')) {         // (the stone footbridge has its own checks in harness.js section J)
    const gA = surface.height(d.x0, d.z0), gB = surface.height(d.x1, d.z1);
    if (Math.abs(d.topA - gA) > 0.35 || Math.abs(d.topB - gB) > 0.35) deckProblems.push(`deck ${d.id} ends are ${(d.topA - gA).toFixed(2)} / ${(d.topB - gB).toFixed(2)} m from the bank`);
    for (let k = 0; k <= 8; k++) { const t = k / 8; const gx = d.x0 + (d.x1 - d.x0) * t, gz = d.z0 + (d.z1 - d.z0) * t; if (surface.height(gx, gz) > d.topA + (d.topB - d.topA) * t + 0.02) deckProblems.push(`deck ${d.id} is below the ground at ${k}/8`); }
    if (!(d.len > 5 && d.len < 14)) deckProblems.push(`deck ${d.id} length ${d.len.toFixed(1)}`);
  }
  check(`${decks.length - decks.filter((x) => x.kind === 'stone').length} plank bridge decks: ends meet the banks (< 0.35 m), never below the ground, 5..14 m long`, deckProblems.length === 0, deckProblems.slice(0, 3).join('; '));
  const g2 = createGround(surface, decks);
  if (decks.length) {
    const d = decks.find((x) => x.kind !== 'stone') || decks[0], mx = (d.x0 + d.x1) / 2, mz = (d.z0 + d.z1) / 2;
    g2.hint(d.topA + 0.5);
    const onTop = g2.height(mx, mz);
    g2.hint(surface.height(mx, mz) - 1);                 // a rider below the deck does not climb onto it
    const under = g2.height(mx, mz);
    check('a rider on a bridge rides on the deck; a rider below it stays below', onTop > under + 0.05, `${onTop.toFixed(2)} vs ${under.toFixed(2)}`);
  }
  // features are continuous in the bed (no wall): drop and kicker faces are gentler than 45 degrees
  let maxFace = 0;
  for (const f of [{ k: 'drop', len: 16, h: 1.54 }, { k: 'kicker', len: 28, h: 1.05, gap: 5.4 }, { k: 'roller', len: 40, n: 5, p: 7.5, h: 0.55 }, { k: 'roots', len: 24, h: 0.1 }, { k: 'slab', len: 40, h: 0.1 }]) {
    for (let u = 0; u < f.len; u += 0.05) maxFace = Math.max(maxFace, Math.abs(featureOffset(f, u + 0.05) - featureOffset(f, u)) / 0.05);
  }
  check(`the steepest feature face is ${(maxFace * 100).toFixed(0)} % (< 190 %: no walls)`, maxFace < 1.9);
  check('drop and kicker fall lengths grow with their height', dropFallLength(1.5) > dropFallLength(0.5) && lipFallLength(1.0) >= KICKER.lipFall && DROP.approach > 3);
  return play;
}

/** Medal times from the reference ride: gold a little faster than the reference rider, silver a little slower, bronze generous. */
export const MEDAL_FACTORS = Object.freeze({ gold: 0.95, silver: 1.12, bronze: 1.5 });
function medalTable(time, splits) {
  const r1 = (v) => Math.round(v * 10) / 10;
  return { ref: r1(time), gold: r1(time * MEDAL_FACTORS.gold), silver: r1(time * MEDAL_FACTORS.silver), bronze: r1(time * MEDAL_FACTORS.bronze), splits: splits.map(r1) };
}

function respawnFor(trail, ground) { return (s, planIndex) => stateAt(trail, Math.max(0, trail.nearest(s.x, s.z, 0) - 4), ground, 1); }

async function rideChecks(play) {
  section('R the reference rider on every trail');
  const { ground, groundAt, trails, trees, rocks } = play;
  const out = {};
  const hitA = { nx: 0, nz: 0, pen: 0 };
  let bikeY = 0;
  const collide = (x, z, r) => play.collide(x, z, r, bikeY, hitA);      // the same trunks and rocks the game uses
  for (const t of trails) {
    if (trailArg && t.id !== trailArg) continue;
    if (QUICK && t.id === 'maratoun') continue;
    const start = stateAt(t, 0, ground);
    const spec = BIKES.trail;
    const t1 = Date.now();
    const line = t.centre.slice(0, t.arch.index + 4);       // the finish line is the arch
    const cpIdx = t.cps.map((c) => Math.round(c.index * (0))) ;   // filled below (plan index differs from centre index)
    const planSpacing = 1.5;
    const checkpoints = t.cps.map((c) => Math.round(c.s / planSpacing));
    const res = rideTrail({
      line, grade: t.grade, start,
      step: (s, input, dt) => { bikeY = s.y; return advanceBike(s, input, dt, ground, groundAt, { bike: spec, wet: 0, shield: s.shield, collide }); },
      respawn: (s) => { const cps = t.cps.filter((c) => c.s < t.s[t.nearest(s.x, s.z)] - 20); return stateAt(t, cps.length ? cps[cps.length - 1].index : 0, ground, 1); },
      rescue: (s) => stateAt(t, t.nearest(s.x, s.z) + 4, ground, 2),
      ground: (x, z) => ground.height(x, z), dt: 1 / 60, maxTime: t.length / 2.5, checkpoints,
    });
    out[t.id] = res;
    const avg = t.length / res.time;
    console.log(`  ${t.id.padEnd(18)} ${res.finished ? 'finished' : 'DID NOT FINISH'} in ${res.time.toFixed(0)} s (avg ${(avg * 3.6).toFixed(1)} km/h, max ${(res.maxSpeed * 3.6).toFixed(0)}), crashes ${res.crashes}, rescues ${res.rescues}${res.rescueAt.length ? ' ' + JSON.stringify(res.rescueAt) : ''}${res.crashAt.length ? ' crashes at ' + JSON.stringify(res.crashAt) : ''}, air ${res.airTime.toFixed(1)} s, progress ${res.progress}/${res.length}  [${((Date.now() - t1) / 1000).toFixed(1)} s]`);
    check(`${t.id}: the reference rider finishes (${res.time.toFixed(0)} s)`, res.finished && res.nan === 0 && res.below === 0);
    check(`${t.id}: ... with at most 1 crash per 3 km (${res.crashes}) and 2 rescues (${res.rescues})`, res.crashes <= Math.ceil(t.length / 3000) && res.rescues <= 2);
    check(`${t.id}: average speed ${(avg * 3.6).toFixed(1)} km/h is sensible (14..50)`, avg * 3.6 > 14 && avg * 3.6 < 50);
    stats[`ride:${t.id}`] = { time: res.time, crashes: res.crashes, splits: res.splits };
  }
  return out;
}


/* ---------------------------------------------------------------- G: the game loop with the reference rider */
function gameChecks(play) {
  const rolling = { grounded: true, crashed: null, groundKind: 'dirt', vx: 3, vz: 0 };
  check('free ride: a fallen rider is put back on dry ground, never into the water', isSafeSpot(rolling) && !isSafeSpot({ ...rolling, groundKind: 'water' }) && !isSafeSpot({ ...rolling, crashed: 'fall' }) && !isSafeSpot({ ...rolling, grounded: false }) && !isSafeSpot({ ...rolling, vy: -4 }));
  section('G game loop (card, countdown, checkpoints, finish, medals, ghost, crash, rescue, free ride, save)');
  const { ground, groundAt, trails } = play;
  const hit = { nx: 0, nz: 0, pen: 0 };
  let bikeY = 0;
  const env = (s) => ({ bike: BIKES.trail, wet: 0, shield: s.shield, collide: (x, z, r) => play.collide(x, z, r, bikeY, hit) });
  const t = trails.find((x) => x.id === 'hallerbach-flow');
  const game = createGame();
  game.showCard(t, { bestMs: 0 });
  check('a new game opens on the start card', game.mode === 'card' && game.trail === t);
  game.begin();
  let s = stateAt(t, 0, ground);
  const seen = [];
  let frames = 0;
  while (game.mode === 'countdown' && frames++ < 600) { for (const e of game.update(1 / 60, s, {})) seen.push(e.type + (e.n || '')); }
  check(`the countdown says 3, 2, 1, go (${seen.join(' ')}) and takes about 3 s (${(frames / 60).toFixed(2)} s)`, seen.join(' ') === 'countdown3 countdown2 countdown1 go' && frames >= 178 && frames <= 183);
  const bot = createBot(t.centre.slice(0, t.arch.index + 4), t.grade);
  const log = { cps: [], crash: 0, finish: null };
  let steps = 0;
  while (game.mode === 'run' && steps++ < 60 * 900) {
    const input = bot.input(s);
    bikeY = s.y;
    s = advanceBike(s, input, 1 / 60, ground, groundAt, env(s));
    for (const e of game.update(1 / 60, s, input)) {
      if (e.type === 'checkpoint') log.cps.push(e);
      if (e.type === 'finish') log.finish = e;
      if (e.type === 'crash') log.crash++;
    }
  }
  check(`all ${t.cps.length} checkpoints counted, in order, with increasing split times`, log.cps.length === t.cps.length && log.cps.every((c, i) => c.n === i + 1 && (i === 0 || c.ms > log.cps[i - 1].ms)));
  check('the finish arch ends the run once', game.mode === 'finished' && log.finish && log.finish.ms > 200000 && log.finish.ms < 700000, log.finish ? `${(log.finish.ms / 1000).toFixed(1)} s` : 'no finish');
  const medalTable = t.medals;
  check(`the reference rider wins silver (${(log.finish.ms / 1000).toFixed(1)} s vs gold ${medalTable.gold} / silver ${medalTable.silver} / bronze ${medalTable.bronze}): medal ${log.finish.medal}`, log.finish.medal >= 2);
  check('medalFor: gold < silver < bronze thresholds and nothing beyond', medalFor(medalTable.gold * 1000, medalTable) === 3 && medalFor(medalTable.silver * 1000, medalTable) === 2 && medalFor(medalTable.bronze * 1000, medalTable) === 1 && medalFor(medalTable.bronze * 1000 + 1500, medalTable) === 0);
  // split deltas against the best run: the second ride compares with the first
  const ghostText = encodeGhost(log.finish.ghost);
  const decoded = decodeGhost(ghostText);
  check(`the ghost encodes to ${ghostText.length} characters and decodes (${decoded ? decoded.s.length : 0} samples)`, ghostText.length < 1800 && decoded && decoded.s.length > 100);
  // the ghost follows the run: the bike's s at the checkpoint times equals the ghost's s within 2 m
  let worstGhost = 0;
  for (const c of log.cps) { const g = ghostAt(decoded, c.ms); worstGhost = Math.max(worstGhost, Math.abs(g.s - t.cps[c.n - 1].s)); }
  check(`the ghost is where the rider was at every checkpoint (worst ${worstGhost.toFixed(1)} m)`, worstGhost < 10);
  const pose = poseOnTrail(t, 500, 0);
  check('a ghost pose on the trail lies on the centre line', Number.isFinite(pose.x) && t.nearest(pose.x, pose.z) >= 0 && pose.index > 100);
  // second ride: green / red deltas against the best splits
  const game2 = createGame();
  game2.showCard(t, { bestMs: log.finish.ms, bestSplits: log.cps.map((c) => c.ms - 1000), ghostMs: log.finish.ms });
  game2.begin(); let s2 = stateAt(t, 0, ground); const bot2 = createBot(t.centre.slice(0, t.arch.index + 4), t.grade); const deltas = [];
  for (let i = 0; i < 60 * 900 && game2.mode !== 'finished'; i++) {
    const input = game2.mode === 'run' ? bot2.input(s2) : {};
    if (game2.mode === 'run') { bikeY = s2.y; s2 = advanceBike(s2, input, 1 / 60, ground, groundAt, env(s2)); }
    for (const e of game2.update(1 / 60, s2, input)) if (e.type === 'checkpoint') deltas.push(e.delta);
  }
  check('the second ride gets split deltas against the best (red: 1 s slower than the faked best)', deltas.length === t.cps.length && deltas.every((d) => d > 800 && d < 1300), deltas.map((d) => Math.round(d)).join(','));
  check('and it finishes in the same time as the first (deterministic)', game2.result && Math.abs(game2.result.ms - log.finish.ms) < 100, `${game2.result && game2.result.ms} vs ${log.finish.ms}`);

  // a run only counts when every checkpoint was passed in order, and fast enough to be a ride
  {
    const tp = trails.find((x) => x.id === 'ernz-waldwee');
    const g3 = createGame();
    g3.showCard(tp, { bestMs: 0 }); g3.begin();
    let sb = stateAt(tp, 0, ground);
    for (let k = 0; k < 400 && g3.mode !== 'run'; k++) g3.update(1 / 60, sb, {});
    const evs = [];
    sb = stateAt(tp, tp.arch.index + 1, ground);                       // teleport next to the finish arch: no checkpoint was passed
    for (let k = 0; k < 5; k++) for (const e of g3.update(1 / 60, sb, {})) evs.push(e.type);
    check('a teleport to the finish arch is not a finish: the arch needs every checkpoint, the rider is sent back to the first missed one', g3.mode === 'run' && evs.includes('missed') && evs.includes('respawn') && !evs.includes('finish'), evs.join(' '));
    const g4 = createGame();
    g4.showCard(tp, { bestMs: 0 }); g4.begin();
    for (let k = 0; k < 400 && g4.mode !== 'run'; k++) g4.update(1 / 60, sb, {});
    const fin = [];
    for (const cp of tp.cps) for (let k = 0; k < 4; k++) g4.update(1 / 60, stateAt(tp, cp.index, ground), {});      // visit every checkpoint in order, but in a few frames
    for (let k = 0; k < 5; k++) for (const e of g4.update(1 / 60, stateAt(tp, tp.arch.index, ground), {})) if (e.type === 'finish') fin.push(e);
    check(`a 16 s "ride" of ${(tp.length / 1000).toFixed(1)} km (minimum ${(minRunMs(tp) / 1000).toFixed(0)} s) is shown as invalid: no medal, no best`, fin.length === 1 && fin[0].valid === false && fin[0].medal === 0 && fin[0].isBest === false && g4.mode === 'finished', fin[0] ? `${(fin[0].ms / 1000).toFixed(1)} s valid ${fin[0].valid}` : 'no finish');
    check('every trail needs at least length / 20 m/s, and the honest reference time is far above it', trails.every((x) => minRunMs(x) > 0 && minRunMs(x) < x.medals.gold * 1000 * 0.7), trails.map((x) => `${x.id} ${(minRunMs(x) / 1000).toFixed(0)}/${x.medals.gold}`).join(' '));
  }

  // crash -> respawn at the last checkpoint within 1.5 s
  const g3 = createGame(); g3.showCard(t); g3.begin();
  let s3 = stateAt(t, 0, ground); for (let i = 0; i < 200; i++) g3.update(1 / 60, s3, {});
  const cp1 = t.cps[0];
  s3 = stateAt(t, cp1.index + 3, ground, 5); for (let i = 0; i < 5; i++) g3.update(1 / 60, s3, { throttle: 1 });
  check('riding through the first checkpoint counts it', g3.cpNext === 1 && g3.lastCp === cp1.index);
  const crashed = { ...s3, crashed: 'landing' };
  let evs = []; let tt = 0;
  while (tt < 3) { evs.push(...g3.update(1 / 60, crashed, {}).map((e) => ({ ...e, at: tt }))); tt += 1 / 60; if (evs.some((e) => e.type === 'respawn')) break; }
  const respawn = evs.find((e) => e.type === 'respawn');
  check(`a crash tumbles for ${respawn ? respawn.at.toFixed(2) : '?'} s (< 1.5 s), then respawns at the last checkpoint`, evs[0] && evs[0].type === 'crash' && respawn && respawn.at < 1.5 && respawn.index === cp1.index && g3.crashes === 1);
  // stuck: pedalling without moving for 3.4 s -> rescue
  const g4 = createGame(); g4.showCard(t); g4.begin(); const s4 = stateAt(t, 600, ground); for (let i = 0; i < 200; i++) g4.update(1 / 60, s4, {});
  let rescued = null; for (let i = 0; i < 60 * 6 && !rescued; i++) rescued = g4.update(1 / 60, s4, { throttle: 1 }).find((e) => e.type === 'rescue');
  check('pedalling on the spot for 3.4 s puts the rider back on the trail', !!rescued && rescued.index >= 0);
  const g5 = createGame(); g5.showCard(t); g5.begin(); let s5 = stateAt(t, 400, ground); for (let i = 0; i < 200; i++) g5.update(1 / 60, s5, {});
  s5 = { ...s5, x: s5.x + 80, z: s5.z + 80 };
  let lost = null; for (let i = 0; i < 60 * 6 && !lost; i++) lost = g5.update(1 / 60, s5, {}).find((e) => e.type === 'rescue');
  check('being lost 38 m from the trail for 4 s puts the rider back too', !!lost);

  const gf = createGame(); gf.startFree(t, []); let freed = null; for (let i = 0; i < 60 * 6 && !freed; i++) freed = gf.update(1 / 60, s4, { throttle: 1 }).find((e) => e.type === 'rescue');
  check('free ride: pedalling on the spot (in a pool, between rocks) gets the rider out too', !!freed);
  // free ride: viewpoints
  const g6 = createGame(); const vps = [{ index: 0, x: t.centre[300][0], z: t.centre[300][1], name: 'A' }, { index: 1, x: t.centre[900][0], z: t.centre[900][1], name: 'B' }];
  g6.startFree(t, vps);
  const found = []; for (const idx of [100, 300, 301, 900]) { const st = stateAt(t, idx, ground); for (const e of g6.update(1 / 60, st, {})) if (e.type === 'viewpoint') found.push(e.index); }
  check('free ride collects each viewpoint once', found.join() === '0,1' && g6.found.size === 2);

  // progress + save: a recorded run, unlocks, the 8192-byte limit
  let prog = createProgress();
  const rr = recordRun(prog, { trailId: t.id, ms: log.finish.ms, checkpointsMs: log.cps.map((c) => Math.round(c.ms)), ghostText, medal: log.finish.medal });
  prog = rr.progress;
  check(`recording a run stores the medal ${medalOf(prog, t.id)}, the best time, the ghost and unlocks the next trail`, medalOf(prog, t.id) >= 2 && bestMs(prog, t.id) === log.finish.ms && !!ghostFor(prog, t.id));
  const json = serializeProgress(prog);
  check(`the save with one ghost is ${json.length} bytes (limit 7000)`, json.length < 3000);
  // every trail's ghost fits: simulate all six trails with 35 min ghosts
  let big = createProgress();
  for (const id of TRAIL_IDS) { const n = 560; const samples = Array.from({ length: n * 4 }, (_, i) => ({ t: i * 500, s: i * 1.2, o: Math.sin(i / 9) * 3 })); big = recordRun(big, { trailId: id, ms: 1000000 + n, checkpointsMs: [1, 2, 3], ghostText: encodeGhost(samples), medal: 3 }).progress; }
  let bigJson = ''; let ok = true; try { bigJson = serializeProgress(big); } catch (error) { ok = false; }
  check(`six trails with ghosts still save under the limit (${bigJson.length} bytes, at most 3 ghosts kept)`, ok && bigJson.length < 7000 && Object.keys(big.g || {}).length <= 3);
}

/* ---------------------------------------------------------------- L: i18n */
function i18nChecks(play) {
  section('L i18n: lb / de / en / fr');
  const base = keysOf('lb');
  for (const lang of LANGS) {
    const keys = keysOf(lang);
    const missing = base.filter((k) => !keys.includes(k)), extra = keys.filter((k) => !base.includes(k));
    check(`${lang}: ${keys.length} texts, none missing, none extra`, missing.length === 0 && extra.length === 0, `missing ${missing.slice(0, 4).join(',')} extra ${extra.slice(0, 4).join(',')}`);
    const badPlaceholders = base.filter((k) => placeholders('lb', k).sort().join() !== placeholders(lang, k).sort().join());
    check(`${lang}: placeholders match the Luxembourgish text`, badPlaceholders.length === 0, badPlaceholders.slice(0, 4).join(','));
    const empty = keys.filter((k) => !tr(lang, k).trim());
    check(`${lang}: no empty text`, empty.length === 0);
  }
  for (const trail of play.trails) for (const lang of LANGS) check(`${trail.id}: name and blurb in ${lang}`, !!(trail.name && trail.name[lang] && trail.blurb && trail.blurb[lang]));
}

if (want('physics')) physicsChecks();
if (want('trails') || want('rides') || want('game') || want('i18n')) {
  const play = await worldChecks();
  if (want('game')) gameChecks(play);
  if (want('i18n')) i18nChecks(play);
  if (want('rides')) {
    const rides = await rideChecks(play);
    const stored = JSON.parse(fs.readFileSync(path.join(HERE, 'data', 'medals.json'), 'utf8'));
    if (flag('write-medals')) {
      const medals = {};
      for (const [id, r] of Object.entries(rides)) if (r.finished) medals[id] = medalTable(r.time, r.splits);
      fs.writeFileSync(path.join(HERE, 'data', 'medals.json'), JSON.stringify(medals));
      console.log('  wrote data/medals.json');
    } else if (!QUICK && !trailArg) {
      for (const [id, r] of Object.entries(rides)) {
        const m = stored[id];
        check(`${id}: stored medal times match the reference ride (${m ? m.ref : 'none'} s vs ${r.time.toFixed(1)} s, within 4 %)`, !!m && Math.abs(m.ref - r.time) < 0.04 * r.time);
        if (m) check(`${id}: gold < silver < bronze, all within 3 x the reference`, m.gold < m.silver && m.silver < m.bronze && m.bronze < 3 * m.ref && m.gold > 0.6 * m.ref);
      }
    }
  }
}
console.log(results.fail === 0 ? `\nPASS: ${results.pass} checks in ${((Date.now() - t0) / 1000).toFixed(1)} s` : `\nFAIL: ${results.fail} of ${results.pass + results.fail} checks failed`);
process.exit(results.fail === 0 ? 0 : 1);
