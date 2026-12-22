/* The other surfers: scripted (not simulated), so they always look good. They wait in the line-up, paddle for a set wave, ride it ahead
 * of the breaking section with top and bottom turns and the odd air, kick out and paddle back (and reappear in the line-up when nobody
 * is looking). */
import { WAVE } from './config.js';
import { mulberry32, clamp, wrapAngle } from './noise.js';
import { createSurferModel } from './surfer-model.js';

const LOOKS = [
  { suit: 0x1b2229, panel: 0x2bb3a3, skin: 0x8d5a3b, hair: 0x15100c, hairStyle: 'bun', sleeves: 'short', board: { deck: 0xf2e6c9, stripe: 0xe8873a, bottom: 0xd2622a } },
  { suit: 0x241c2e, panel: 0xf2c84b, skin: 0xe0b08a, hair: 0xc9a25a, hairStyle: 'long', board: { deck: 0xeaf3f6, stripe: 0x7a4fd1, bottom: 0x5a3aa8 } },
];
const BOT_ROOM = 16;         // m: a bot riding this close to the player on the same wave kicks out
const SPOTS = [[-8, 10], [30, 12]];

export function createBots({ scene, ocean, effects, count = 2, seed = 11, coarse = 1.5 }) {
  const rnd = mulberry32(seed);
  const smp = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: 0, crestY: 0, h: 0, e: 0 };
  const bots = [], face = { p: 0, y: 0 };
  for (let i = 0; i < count; i++) {
    const model = createSurferModel({ scene, coarse, ...LOOKS[i % LOOKS.length] });
    const s = { mode: 'paddle', paddlePhase: rnd() * 6, paddling: 0, stand: 0, crouch: 0, lean: 0, pump: 0, inTube: false, grab: 0, tumble: 0, spin: 0 };
    bots.push({ i, model, s, state: 'wait', x: SPOTS[i][0], z: SPOTS[i][1], y: 0, phi: Math.PI / 2, wave: null, t: 0, off: 14, rideT: 0, rideMax: 20, airT: -1, airY0: 0, vx: 0, vz: 0, px: 0, pz: 0, skip: i, nx: 0, ny: 1, nz: 0 });
  }

  /** player = the player's surfer state: his wave is his (nobody drops in on him or rides through him) */
  function step(dt, t, camera, player) {
    for (const b of bots) {
      b.t += dt;
      const s = b.s;
      const camD = Math.hypot(b.x - camera.position.x, b.z - camera.position.z);
      if (b.state === 'wait' || b.state === 'paddle') {
        const nxt = ocean.nextArrival();
        if (b.state === 'wait' && nxt && nxt.in < 4.2 && nxt.in > 2 && b.wave !== nxt.wave) {
          b.skip++;
          if (b.skip % 2 === 0) { b.state = 'paddle'; b.wave = nxt.wave; b.off = 10 + rnd() * 16 + b.i * 6; b.x = WAVE.peakX + b.off - 4; }
          else b.wave = nxt.wave;
        }
        s.mode = 'paddle';
        if (b.state === 'paddle') {
          b.phi += wrapAngle(-Math.PI / 2 - b.phi) * Math.min(1, dt * 2.5);
          s.paddling = 1; s.paddlePhase += dt * 5.2;
          b.z -= 1.9 * dt;
          const w = b.wave;
          if (w && (player.mode === 'ride' || player.caught) && player.waveId === w.id && w.zc - b.z < 6) { b.state = 'wait'; b.t = 0; }     // the player is up: he pulls back
          else if (w && w.zc - b.z < 1.6 * w.L) {      // up while the face is still a slope (later he hung head first on a wall)
            b.state = 'ride'; b.rideT = 0; b.rideMax = 14 + rnd() * 14; b.airT = -1; s.stand = 0;
          }
        } else {
          s.paddling = 0;
          b.phi += wrapAngle(Math.PI / 2 - b.phi) * Math.min(1, dt * 1.5);
          b.x += (SPOTS[b.i][0] - b.x) * dt * 0.05;
          b.z += (SPOTS[b.i][1] - b.z) * dt * 0.05;
        }
        ocean.sample(b.x, b.z, b.y + 0.3, smp);
        b.y += (smp.y - b.y) * Math.min(1, dt * 30);
        b.nx = -smp.gx; b.ny = 1; b.nz = -smp.gz;
      } else if (b.state === 'ride') {
        const w = b.wave;
        if (!w || !ocean.waves.includes(w)) { b.state = 'out'; continue; }
        b.rideT += dt;
        s.mode = b.airT >= 0 ? 'air' : 'ride';
        s.stand = Math.min(1, s.stand + dt * 2.5);
        b.off = clamp(b.off + Math.sin(b.t * 0.37 + b.i) * dt * 1.2, 6, 30);
        const peel = ocean.peelX(w);
        const tx = Math.max(peel + b.off, b.x + 4 * dt);
        b.x += clamp(tx - b.x, -2, 14 * dt + 0.05);
        const frac = 0.48 + 0.32 * Math.sin(b.t * 1.25 + b.i * 2.1);
        const nz = w.zc - ocean.faceAt(w, b.x, clamp(frac, 0.15, 0.85), face).p;
        b.z += clamp((nz - b.z) * (b.rideT < 0.6 ? Math.min(1, dt * 4) : 1), -14 * dt, 9 * dt);
        ocean.sample(b.x, b.z, face.y - 0.4, smp);
        let y = smp.y;
        // an air now and then at the top
        if (b.airT < 0 && frac > 0.76 && b.rideT > 3 && rnd() < dt * 0.25) { b.airT = 0; b.airY0 = y; }
        if (b.airT >= 0) {
          b.airT += dt;
          const T = 0.9;
          y += Math.sin(Math.min(1, b.airT / T) * Math.PI) * 1.6;
          s.spin = Math.min(1, b.airT / T) * Math.PI * 2;
          s.grab = Math.sin(Math.min(1, b.airT / T) * Math.PI);
          if (b.airT >= T) { b.airT = -1; s.spin = 0; s.grab = 0; effects.burst(b.x, y, b.z, 14, 0.8); }
        }
        b.y = b.airT < 0 && b.rideT > 0.6 ? b.y + clamp(y - b.y, -14 * dt, 14 * dt) : y;
        const vx = (b.x - b.px) / Math.max(dt, 1e-3), vz = (b.z - b.pz) / Math.max(dt, 1e-3);
        if (b.rideT > 0.05) b.phi = Math.atan2(vz, vx);
        const turn = wrapAngle(b.phi - (b.lastPhi ?? b.phi)) / Math.max(dt, 1e-3);
        b.lastPhi = b.phi;
        s.lean += (clamp(-turn * 0.3, -0.7, 0.7) - s.lean) * Math.min(1, dt * 6);
        s.crouch = smp.gap < 4 ? 1 : 0.15;
        s.inTube = smp.gap < 4;
        b.nx = -smp.gx; b.ny = 1; b.nz = -smp.gz;
        if (Math.abs(turn) > 1.2 && camD < 70 && b.airT < 0) effects.carve(b.x, b.y, b.z, Math.cos(b.phi), Math.sin(b.phi), Math.sign(turn), Math.min(1, Math.abs(turn) / 3), 9);
        const crowded = (player.mode === 'ride' || player.mode === 'air') && player.waveId === w.id && Math.abs(player.x - b.x) < BOT_ROOM;
        if ((crowded || b.rideT > b.rideMax || b.x > WAVE.endX - 5) && b.airT < 0) { b.state = 'kick'; b.t = 0; b.kickV = 1; }
        else if (smp.b > 1.7) { b.state = 'out'; b.t = 0; s.stand = 0; }
      } else if (b.state === 'kick') {
        // kick out like the player: up the face, over the top, and the wave is gone
        s.mode = 'ride';
        const w = b.wave, p = w.zc - b.z;
        b.kickV = Math.min(4, b.kickV + dt * 5);
        b.x += 4 * dt; b.z += (b.kickV - WAVE.speed) * dt;
        b.phi += wrapAngle(1.1 - b.phi) * Math.min(1, dt * 4);
        ocean.sample(b.x, b.z, p < 1.2 * w.L ? 99 : b.y + 0.3, smp);
        b.y += clamp(smp.y - b.y, -4 * dt, 6 * dt);
        b.nx = -smp.gx; b.ny = 1; b.nz = -smp.gz;
        s.lean *= Math.exp(-dt * 4); s.crouch = 0.15; s.inTube = false;
        if (p < -0.5 * w.L || b.t > 3) { b.state = 'out'; b.t = 0; s.stand = 0; }
      } else if (b.state === 'out') {
        s.mode = 'paddle'; s.paddling = 0.6; s.paddlePhase += dt * 4;
        b.phi += wrapAngle(Math.PI / 2 - b.phi) * Math.min(1, dt * 2);
        ocean.sample(b.x, b.z, b.y + 0.3, smp);
        b.y += (smp.y - b.y) * Math.min(1, dt * 30);
        b.z += 1.2 * dt;
        if ((camD > 70 && b.t > 3) || b.t > 25) { b.state = 'wait'; b.x = SPOTS[b.i][0] + rnd() * 6; b.z = SPOTS[b.i][1] + rnd() * 6; b.wave = null; }
      }
      b.px = b.x; b.pz = b.z;
      b.model.update(s, { x: b.x, y: b.y + (s.mode === 'paddle' ? -0.05 : 0), z: b.z, yaw: -b.phi, nx: b.nx, ny: b.ny, nz: b.nz, roll: -s.lean * 0.6, t, spin: -(s.spin || 0) });
      b.model.setVisible(camD < 400);
    }
  }
  return { bots, step };
}
