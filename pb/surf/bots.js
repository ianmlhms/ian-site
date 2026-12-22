/* The other surfers. They have the player's physics (surfer.js) and the pilot of the tests (autopilot.js), so they paddle, take off, turn,
 * ride the barrel, fall and duck dive like the player does. What is theirs is the etiquette (step): they take waves in turns, the
 * surfer nearest to the curl has the wave (they pull back or kick out for the player), and they stay out of the player's way: they pass
 * over the shoulder, dive under them or bail out. After a ride they paddle back; when nobody is looking they are put back in the line-up. */
import { mulberry32, clamp, wrapAngle } from './noise.js';
import { createSurfer } from './surfer.js';
import { createAutopilot } from './autopilot.js';
import { createSurferModel, placeModel } from './surfer-model.js';

const LOOKS = [
  { suit: 0x1b2229, panel: 0x2bb3a3, skin: 0x8d5a3b, hair: 0x15100c, hairStyle: 'bun', sleeves: 'short', board: { deck: 0xf2e6c9, stripe: 0xe8873a, bottom: 0xd2622a } },
  { suit: 0x241c2e, panel: 0xf2c84b, skin: 0xe0b08a, hair: 0xc9a25a, hairStyle: 'long', board: { deck: 0xeaf3f6, stripe: 0x7a4fd1, bottom: 0x5a3aa8 } },
];
const SPOTS = [{ x: 27, z: 5 }, { x: 40, z: 4 }];     // where they wait (the player's peak is at x = 16)
const WAVE_SHARE = 0.7;      // of the waves nobody else wants they take this many
const CROWD = 16;            // m: this close to the player on one wave the one who has to go kicks out
const LOOK_AHEAD = 1.3;      // s: how early they see a crash with the player coming
const CLEAR = 2.6;           // m they want to pass the player at
const BODY = 1.5;            // m: nearer than this two surfers would be inside each other
const HOME = 12;             // m around his spot he is in the line-up
const UNSEEN = 70;           // m from the camera (or behind it): he can be put somewhere else
const EFFECTS_M = 90;        // m from the camera up to which his splashes are drawn

const riding = (s) => s.mode === 'ride' || s.mode === 'air';

export function createBots({ scene, ocean, effects, onDropIn = () => {}, count = 2, seed = 11, coarse = 1.5 }) {
  const rnd = mulberry32(seed);
  const bots = Array.from({ length: count }, (_, i) => {
    const bot = { i, spot: SPOTS[i], model: createSurferModel({ scene, coarse, ...LOOKS[i % LOOKS.length] }), events: [], waited: i, away: 0, spray: 0 };
    bot.sim = createSurfer({ ocean, onEvent: (type, data) => bot.events.push({ type, data }) });
    bot.s = bot.sim.s;
    bot.pilot = createAutopilot({ ocean, peak: bot.spot });
    Object.assign(bot.pilot.ap, { on: true, mix: true, trick: true, spin: 1, seed: 100 + i * 977 + seed, hold: true });
    bot.sim.place(bot.spot.x, bot.spot.z);
    return bot;
  });
  let decided = 0, taker = null, droppedIn = 0;        // the wave of the last decision, who takes it; the wave the player dropped in on

  /** The player is on this wave or paddling for it. */
  const playerWants = (p, wave) => (riding(p) && p.waveId === wave.id) || (p.mode === 'paddle' && Math.abs(p.x - SPOTS[0].x) < 40 && p.z > -30 && (p.caught || (p.paddling > 0.3 && Math.sin(p.phi) < -0.4)));

  /** Who goes on the next wave: one of those in the line-up, the one who has waited longest. */
  function takeTurns(p) {
    const next = ocean.nextArrival();
    if (!next || next.in > 3.6 || next.wave.id === decided) return;
    decided = next.wave.id; taker = null;
    const ready = bots.filter((b) => b.s.mode === 'paddle' && Math.hypot(b.s.x - b.spot.x, b.s.z - b.spot.z) < HOME).sort((a, b) => b.waited - a.waited);
    for (const b of ready) b.waited++;
    if (ready.length && rnd() < WAVE_SHARE && !playerWants(p, next.wave)) { taker = ready[0]; taker.waited = 0; }
  }

  /** s until he passes the player closer than CLEAR m if both keep going, or -1. */
  function crashIn(s, p) {
    for (let t = 0; t <= LOOK_AHEAD; t += 0.1) if (Math.hypot(s.x + s.vx * t - p.x - p.vx * t, s.z + s.vz * t - p.z - p.vz * t) < CLEAR) return t;
    return -1;
  }

  /** What he does with the player around: the etiquette, and never through the player. */
  function mindThePlayer(b, p, inp) {
    const s = b.s, ap = b.pilot.ap;
    ap.leave = false;
    const sameWave = riding(p) && riding(s) && p.waveId === s.waveId;
    if (sameWave) {
      if (p.x > s.x && p.mode === 'ride' && p.t < 1 && p.x - s.x < 2 * CROWD && s.t > 1 && droppedIn !== s.waveId) { droppedIn = s.waveId; onDropIn(); }
      ap.leave = p.x < s.x || p.x - s.x < CROWD;       // the player has the wave, or took off right in front of him
    }
    const crash = crashIn(s, p);
    if (crash < 0 || p.mode === 'wipe' || p.mode === 'duck') return inp;
    if (s.mode === 'paddle' && riding(p)) return { ...inp, downPressed: s.duckCool <= 0 };      // dives under
    if (s.mode !== 'ride' || sameWave) return inp;
    // the player lies in his way: over them on the shoulder side, or low past them
    const over = p.y > s.y - 0.3 ? -1.1 : 0.9;
    return { ...inp, steer: clamp(wrapAngle(over - s.phi) * 2.5, -1, 1) };
  }

  /** Two bodies never in one place: a rider who did not get past falls off, the others drift apart. */
  function keepApart(b, o) {
    const s = b.s, dx = s.x - o.x, dz = s.z - o.z, d = Math.hypot(dx, dz) || 0.01;
    if (d > BODY || (riding(s) && Math.abs(s.y - o.y) > BODY)) return;
    if (riding(s)) b.sim.bail();
    s.x = o.x + dx / d * BODY; s.z = o.z + dz / d * BODY;
  }

  /** One physics step, together with the ocean's and the player's. */
  function step(dt, player) {
    takeTurns(player);
    for (const b of bots) {
      const w = b === taker && ocean.waves.find((v) => v.id === decided);
      if (b === taker && b.s.mode === 'paddle' && (!w || playerWants(player, w))) taker = null;      // the player goes: he pulls back
      b.pilot.ap.hold = b !== taker;
      b.sim.step(dt, mindThePlayer(b, player, b.pilot.input(b.s, dt)));
      keepApart(b, player);
      for (const o of bots) if (o !== b) keepApart(b, o.s);
    }
  }

  const splashes = {
    takeoff: (s) => effects.burst(s.x, s.y, s.z, 8, 0.6),
    wipe: (s) => effects.burst(s.x, s.y + 0.4, s.z, 40, 1.3),
    land: (s) => effects.burst(s.x, s.y, s.z, 16, 0.9),
    reentry: (s) => effects.plume(s.x, s.y, s.z, Math.cos(s.phi), Math.sin(s.phi), Math.sign(s.steerRate) || 1, 1, s.speed),
  };
  function sprayOf(b, dt) {
    const s = b.s, k = Math.abs(s.steerRate) * s.speed / 22;
    b.spray -= dt;
    if (s.mode !== 'ride' || k < 0.35 || b.spray > 0) return;
    b.spray = 0.03;
    effects.carve(s.x, s.y, s.z, Math.cos(s.phi), Math.sin(s.phi), Math.sign(s.steerRate), Math.min(1, k), s.speed);
  }

  /** Far down the reef after a ride and nobody looking: back to the line-up, or to the sea behind it when that is in view. */
  function returnUnseen(b, dt, camera) {
    const s = b.s, e = camera.matrixWorld.elements;
    b.away = s.mode === 'paddle' && Math.hypot(s.x - b.spot.x, s.z - b.spot.z) > 3 * HOME ? b.away + dt : 0;
    if (b.away < 3) return;
    const isSeen = (x, z) => { const dx = x - camera.position.x, dz = z - camera.position.z; return Math.hypot(dx, dz) < UNSEEN && -dx * e[8] - dz * e[10] > 0; };
    if (isSeen(s.x, s.z)) return;
    const place = [[b.spot.x, b.spot.z], [b.spot.x + 15, b.spot.z + UNSEEN]].find(([x, z]) => !isSeen(x, z));
    if (place) { b.sim.place(...place); b.away = 0; }
  }

  /** Once a frame: the models, their water, back to the line-up. */
  function draw(dt, t, camera) {
    for (const b of bots) {
      const s = b.s, far = Math.hypot(s.x - camera.position.x, s.z - camera.position.z);
      if (far < EFFECTS_M) { for (const e of b.events) if (splashes[e.type]) splashes[e.type](s); sprayOf(b, dt); }
      b.events.length = 0;
      placeModel(b.model, s, t);
      b.model.setVisible(far < 400);
      returnUnseen(b, dt, camera);
    }
  }
  return { bots, step, draw };
}
