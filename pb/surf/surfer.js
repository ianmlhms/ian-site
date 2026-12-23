/* One surfer's physics (the player and the other surfers, bots.js). Pure: no THREE, no DOM.
 *
 * Modes: paddle (lying on the board: steer, paddle, duck dive, pop up), duck (under the whitewater), ride (standing), air, wipe
 * (thrown, tumbling in the broken water, swimming up, his board on the leash; then back on it), fall (a failed pop-up: a short tumble).
 * Heading phi is the board's direction in the x/z plane: dir = (cos phi, sin phi); steering right (as seen from behind) raises phi.
 * Riding is computed in the plane of the water under the board, moving with the wave: phi is his angle on the face (0 = along the wave,
 * + = up), going up costs the height's energy, gravity pulls down the face, the water runs up it (fast at the bottom, hardly at the top),
 * the fins turn the velocity towards the board's direction (losing a little speed; too slow, they let go and he slides back down), drag
 * relative to the water, pumping on the face, crouching stalls. At the top (atTheTop): fast = the lip throws him into an air, turning
 * back down = a turn off the top, else he goes over the back and the wave is gone (or over the falls where the lip pitches). An ollie
 * works anywhere on the face; in the air steering spins, up / down grab; a released spin
 * finishes itself to the next half turn, and the landing is forgiving (clean up to SURF.landClean off a half turn, a wobble up to
 * SURF.landCrash, more is a fall). Jump in the air = a backflip (the rider rolls over the board's long axis, head towards the heel side);
 * it is timed to the air time that is left, so it always comes round if there is time for it (with a spin: a corked rotation). The lip coming down closer than the headroom, the whitewater, or landing badly is a wipeout.
 */
import { G, SURF, WAVE, SCORE } from './config.js';
import { seabedY, edgeIndex } from './ocean.js';
import { clamp, lerp, wrapAngle } from './noise.js';

const AIR_DT = 0.04, AIR_MAX = 3;      // s: the air time prediction's step and horizon
const BOUNDS = Object.freeze({ xMin: WAVE.peakX - 260, xMax: WAVE.endX + 180, zMax: 260 });   // m: how far he can paddle away from the reef

/** The part of a wave that is dangerous for a paddler lying at forward position p on its profile (p = crest z - his z, + = the crest
 * is still seaward of him): 'white' (the broken water, b >= 1.58, from 1.5 m behind the crest to whiteZone wave heights in front of it),
 * 'lip' (a pitching lip, b >= lateB, up to 1.1 heights in front), else null. `margin` m extends the zone forwards (= "comes soon"). */
export function dangerZone(b, p, h, margin = 0) {
  if (b >= 1.58) return p > -1.5 && p < h * SURF.whiteZone + margin ? 'white' : null;
  if (b >= SURF.lateB - (margin > 0 ? 0.12 : 0)) return p > -0.5 && p < h * 1.1 + margin ? 'lip' : null;
  return null;
}

/** The first wave whose dangerous part (whitewater / a pitching lip, see dangerZone) is over a paddler at (x, z) or will be within
 * `margin` m (the HUD's duck dive prompt and the autopilot use this). */
export function dangerAhead(ocean, x, z, margin = 3, tmp = { b: 0, hf: 1, h: 0, e: 0 }) {
  for (const w of ocean.waves) {
    const st = ocean.stateAt(w, x, tmp);
    const zone = dangerZone(st.b, w.zc - z, st.h, margin);
    if (zone) return { w, zone };
  }
  return null;
}

/** The foam ball: d m behind the curl (x the root of the section's hollowness hf) takes a surfer who has been in the tube for t s (see SURF.foam*). */
export function foamDist(t, hf, assist = false) {
  if (assist) return SURF.foamStart * Math.sqrt(hf);
  const k = t < SURF.foamKnee ? SURF.foamStart - SURF.foamClose * t : SURF.foamStart - SURF.foamClose * SURF.foamKnee - SURF.foamLate * (t - SURF.foamKnee);
  return Math.max(SURF.foamMin, k) * Math.sqrt(hf);
}

/** Inside the barrel, in the air pocket under the lip. */
const inPocket = (sm) => !!sm.w && sm.gap < 4.4 && sm.b > 0.95 && sm.b < 1.6;

/** m/s the water runs up the face (measured along it, against the moving wave) at a sample `sm`: fast at the bottom, hardly at the top.
 * m = the face's stretch, sqrt(1 + slope^2). */
export function upflow(sm, m) {
  if (inPocket(sm)) return WAVE.speed * (1 - SURF.pocketCarry) * m;      // inside the barrel the wave draws the board along with it
  return WAVE.speed * (1 - 0.95 * clamp((sm.y - 0.1) / (sm.h * 1.05), 0, 1));
}

export function createSurfer({ ocean, onEvent = () => {} }) {
  const s = {
    mode: 'paddle', t: 0, x: WAVE.peakX + 10, z: 18, y: 0, vx: 0, vz: 0, vy: 0, phi: Math.PI / 2,
    spin: 0, spinVel: 0, spinHeld: false, spun: 0, flip: 0, flipTarget: 0, flipRate: 0, airT: 0, grabT: 0, grab: 0, fakie: false, fakieT: 0,
    lean: 0, crouch: 0, pump: 0, paddlePhase: 0, paddling: 0, strokeT: 99, popT: 0, stand: 0, caught: false, share: 0, onFace: false,
    gap: Infinity, inTube: false, b: 0, p: 0, prof: -1, waveId: 0, speed: 0, steer: 0, steerRate: 0,
    duckCool: 0, slowT: 0, wipeReason: '', pushT: 0, rolledBy: 0, sink: 0, tumble: 0, nx: 0, ny: 1, nz: 0, airDir: 0,
    lastJump: false, lastDown: false, lateTakeoff: false, wantRevert: 0,
    over: 0, through: false, stallT: 0, lipT: 0, reentry: false, slopeM: 0, climbDebt: 0, tubeT: 0, tubeOut: 0, pocket: 0, foamD: 99, foamTouch: 0, foamClose: 0, airLeft: 0,
  };
  // a fall: his body is a point (its middle) with the state here, the board (its middle, d = where its nose points) floats on the leash
  Object.assign(s, { sit: 0, sitT: 0, churn: 0, rise: 0, climb: 0, offX: 0, offZ: 0, board: { x: 0, y: 0, z: 0, vx: 0, vz: 0, dx: 1, dy: 0, dz: 0, roll: 0 } });
  const smp = { y: 0, gx: 0, gz: 0, gap: Infinity, b: 0, w: null, p: 0, s: -1, crestY: 0, h: 0, e: 0 };
  const dTmp = { b: 0, hf: 1, h: 0, e: 0 };

  function sample(x, z, refY) { return ocean.sample(x, z, refY, smp); }
  /** The edges of the play area: lying on the board he can not paddle onto the sand (the board grounds where the water gets shallower
   * than SURF.groundDepth) nor away from the reef for ever (x / z limits). He used to paddle straight up the beach and under the sand. */
  function keepInBounds(px, pz) {
    if (seabedY(s.x, s.z) > -SURF.groundDepth && seabedY(px, pz) < seabedY(s.x, s.z)) {
      s.x = px; s.z = pz;
      s.vx *= 0.3; s.vz *= 0.3;
    }
    const cx = clamp(s.x, BOUNDS.xMin, BOUNDS.xMax), cz = Math.min(s.z, BOUNDS.zMax);
    if (cx !== s.x) { s.x = cx; s.vx = 0; }
    if (cz !== s.z) { s.z = cz; s.vz = Math.min(0, s.vz); }
  }
  function setMode(m, data) { const prev = s.mode; s.mode = m; s.t = 0; s.sitT = 0; if (m !== 'paddle') s.sit = 0; s.over = 0; s.stallT = 0; s.lipT = 0; s.reentry = false; s.slopeM = 0; s.climbDebt = 0; if (m !== 'air') s.through = false; onEvent('mode', { from: prev, to: m, ...data }); }

  function normalFrom(sm) {
    const l = Math.hypot(sm.gx, 1, sm.gz);
    s.nx = -sm.gx / l; s.ny = 1 / l; s.nz = -sm.gz / l;
  }
  /** Water velocity near the surface: the crest carries the water towards the beach. */
  function waterVel(sm) {
    if (!sm.w || sm.h <= 0) return 0;
    if (inPocket(sm)) return -WAVE.speed * SURF.pocketCarry;
    const lift = clamp((sm.y - 0.1) / (sm.h * 1.1), 0, 1);
    const broken = sm.b > 1.6 ? 0.75 : 0;
    return -WAVE.speed * (0.62 * lift + broken * (sm.p > -1 && sm.p < sm.h * 3.5 ? 1 : 0));
  }

  function wipe(reason) {
    s.rolledBy = s.waveId;
    s.wipeReason = reason;
    s.inTube = false; s.tubeT = 0; s.tubeOut = 0; s.caught = false; s.stand = 0; s.spin = 0; s.spinVel = 0; s.fakie = false; s.flip = 0; s.flipTarget = 0;
    const dx = Math.cos(s.phi), dz = Math.sin(s.phi);
    s.board = { x: s.x, y: s.y, z: s.z, vx: s.vx, vz: s.vz, dx, dy: s.ny > 0.1 ? -(s.nx * dx + s.nz * dz) / s.ny : 0, dz, roll: 0 };
    s.y += SURF.bodyMid; s.vy = clamp(s.vy, -3, reason === 'lip' ? -2 : 2.5);      // (the lip throws him down)
    s.tumble = 0; s.churn = 0; s.rise = 0; s.climb = 0;
    setMode(reason === 'early' ? 'fall' : 'wipe', { reason });
    onEvent('wipe', { reason });
  }
  function endRide(reason) {
    s.inTube = false; s.tubeT = 0; s.tubeOut = 0; s.caught = false; s.spin = 0; s.spinVel = 0; s.fakie = false;
    onEvent('rideEnd', { reason });
    setMode('paddle');
    s.stand = 0;
  }

  /** Past the reef the wave backs off into a swell: the ride is over there, and none starts (a jump just then made a wave of 0 points). */
  const hasFaded = (sm) => s.x > WAVE.endX && sm.b < 0.2;

  /* ---------------------------------------------------------------- paddle / duck */
  function stepPaddle(dt, inp) {
    const sm = sample(s.x, s.z, s.y + 0.3);
    const c = WAVE.speed;
    s.phi += inp.steer * SURF.paddleTurn * dt;
    const dx = Math.cos(s.phi), dz = Math.sin(s.phi);
    let ax = 0, az = 0;
    if (inp.up) {
      s.paddlePhase += dt * 5.2;
      s.paddling = Math.min(1, s.paddling + dt * 4);
      const pulse = 0.62 + 0.38 * Math.max(0, Math.sin(s.paddlePhase * 2));
      const along = s.vx * dx + s.vz * dz;
      if (along < SURF.paddleMax) { ax += dx * SURF.paddleAccel * pulse; az += dz * SURF.paddleAccel * pulse; }
      s.strokes = (s.strokes || 0) + dt;
      s.strokeT = 0;
    } else { s.paddling = Math.max(0, s.paddling - dt * 3); s.strokeT += dt; }
    // waiting for a set on quiet water he sits up on his board; a stroke, a turn or a wave under him and he lies down again
    const isWaiting = !inp.up && Math.abs(inp.steer) < 0.2 && s.climb === 0 && s.t > 1 && sm.gz < 0.25 && !isBroken(sm);
    s.sitT = isWaiting ? s.sitT + dt : 0;
    s.sit = clamp(s.sit + (s.sitT > SURF.sitAfter ? dt * 1.4 : -dt * 2.5), 0, 1);
    // the slope pulls the lying surfer down the face; paddling into it the board starts to plane (catch assist). With the nose to the
    // sea he rises over the wave instead: it hardly takes him along
    const towardsBeach = -dz, pull = G * (0.2 + 0.6 * clamp(towardsBeach + 0.3, 0, 1));
    ax += -pull * sm.gx / (1 + sm.gx * sm.gx); az += -pull * sm.gz / (1 + sm.gz * sm.gz);
    const faceNow = !!sm.w && sm.gz > 0.06 && sm.p > -0.5 && sm.b < 1.5;
    if (faceNow && (inp.up || (s.assist && s.strokeT < SURF.assistStroke)) && towardsBeach > 0.3) { const a = SURF.catchAssist * (s.assist ? 1.4 : 1) * Math.min(sm.gz, 0.9) * towardsBeach; ax += dx * a; az += dz * a; }
    s.vx += ax * dt; s.vz += az * dt;
    const wz = waterVel(sm);
    const k = (faceNow ? SURF.paddleDrag * 0.45 : SURF.paddleDrag) * dt;
    s.vx -= s.vx * k; s.vz -= (s.vz - wz) * k;
    // board keeps going roughly where it points
    const along = s.vx * dx + s.vz * dz, side = -s.vx * dz + s.vz * dx;
    const sideKeep = Math.exp(-dt * 2.5);
    s.vx = dx * along - dz * side * sideKeep; s.vz = dz * along + dx * side * sideKeep;
    const px = s.x, pz = s.z;
    s.x += s.vx * dt; s.z += s.vz * dt;
    keepInBounds(px, pz);
    const sm2 = sample(s.x, s.z, s.y + 0.3);
    s.y += (sm2.y - s.y) * Math.min(1, dt * (sm2.y > s.y ? 40 : 14));      // (a steep wave lifts him at once: he sank into it up to his neck)
    s.vy = 0;
    normalFrom(sm2);
    s.b = sm2.b; s.p = sm2.p; s.prof = sm2.s; s.gap = sm2.gap; s.waveId = sm2.w ? sm2.w.id : 0;
    s.speed = Math.hypot(s.vx, s.vz);
    // has the wave got you?
    s.share = -s.vz / c;
    s.onFace = !!sm2.w && sm2.gz > 0.07 && sm2.p > -0.6 && sm2.b < 1.55 && !hasFaded(sm2);
    s.caught = s.onFace && Math.sin(s.phi) < SURF.catchHeading && s.share >= (s.assist ? 0.52 : SURF.catchShare);      // the guide (tutorial.js) is forgiving
    s.popT = Math.max(0, s.popT - dt);
    if (inp.jumpPressed || (s.popT > 0 && s.caught)) pop(sm2);
    else if (inp.downPressed && s.duckCool <= 0 && !(s.assist && s.caught)) { setMode('duck'); s.duckCool = 99; s.sink = 0; s.isUnder = false; s.caught = false; onEvent('duck', {}); }      // (the guide: the wrong button does not cost a beginner the wave)
    // too late: lying on the face where the lip pitches = over the falls
    const zone = s.mode === 'paddle' && sm2.w ? dangerZone(sm2.b, sm2.p, sm2.h) : null;
    if (zone === 'lip' && !s.assist && sm2.y > sm2.h * 0.45) wipe('late');
    else if (zone === 'white') whitewaterHit(sm2);
  }
  function whitewaterHit(sm) {
    if (s.pushT > 0 || sm.w.id === s.rolledBy) return;          // the wave that took him passes over, it does not roll him a second time
    s.pushT = 1.4;
    // an old bore far inside (it has run 30 m+ since it broke) only shoves you back; near the break it rolls you over
    if (sm.e > SURF.softBoreE) { s.vz = -WAVE.speed * 0.4; s.vx *= 0.5; onEvent('pushed', { soft: true }); return; }
    s.vz = -WAVE.speed * 0.55;
    onEvent('pushed', {});
    wipe('pushed');
  }
  function pop(sm) {
    const wasCaught = s.caught;
    if (s.caught || (s.onFace && Math.sin(s.phi) < SURF.catchHeading && s.share >= (s.assist ? 0.25 : SURF.popEarlyShare))) {
      s.lateTakeoff = sm.b > 0.82;
      const v = Math.hypot(s.vx, s.vz);
      // the board turns down the line a little as you stand (right-hand wave: +x)
      s.phi = wrapAngle(s.phi);
      setMode('ride', { late: s.lateTakeoff, early: !wasCaught });
      s.vx = Math.cos(s.phi) * v; s.vz = Math.sin(s.phi) * v;
      s.stand = 0; s.caught = false; s.slowT = 0; s.popT = 0;
      onEvent('takeoff', { late: s.lateTakeoff, early: !wasCaught, b: sm.b });
      return;
    }
    if (s.assist) { s.popT = SURF.assistPop; return; }            // the guide: pressed too early, he stands up as soon as the wave has him
    // only on a wave's face is standing up too early a fall; on flat water / the back of a wave nothing happens (a first-timer
    // pressing Space while waiting used to fall off his board: "Ze fréi!")
    if (!s.onFace) return;
    wipe('early');
  }
  function stepDuck(dt, inp) {
    const sm = sample(s.x, s.z, s.y + 0.3);
    s.phi += inp.steer * SURF.paddleTurn * 0.5 * dt;
    const dx = Math.cos(s.phi), dz = Math.sin(s.phi);
    // (the wave does not carry him down there: he kept its speed and went along under it until his air was gone)
    const v = Math.hypot(s.vx, s.vz), u = Math.max(1.2, v - Math.max(0, v - (s.vz < 0 ? 1.2 : SURF.paddleMax)) * Math.min(1, dt * 5));
    s.vx = dx * u; s.vz = dz * u;
    const px = s.x, pz = s.z;
    s.x += s.vx * dt; s.z += s.vz * dt;
    keepInBounds(px, pz);
    // under the board: down quickly, stay down while broken water or a pitching lip is over you (up to duckMax), then up
    const over = !!dangerAhead(ocean, s.x, s.z, 4, dTmp);       // over him or arriving within ~0.6 s
    const stay = s.t < 0.55 || (s.t < SURF.duckMax && (over || (inp.down && s.t < SURF.duckTime)));
    s.sink += ((stay ? 1.5 : 0) - s.sink) * Math.min(1, dt * (stay ? 7 : 5));
    s.y = sm.y - s.sink;
    s.b = sm.b; s.p = sm.p; s.waveId = sm.w ? sm.w.id : 0;
    // too late: the broken water is there before he is under
    if (s.sink > SURF.duckUnder) s.isUnder = true;
    if (!s.isUnder && dangerZone(sm.b, sm.p, sm.h) === 'white') { whitewaterHit(sm); if (s.mode !== 'duck') return; }
    if (!stay && s.sink < 0.08) { s.sink = 0; s.duckCool = 0.3; setMode('paddle'); }
  }

  /* ---------------------------------------------------------------- ride */
  /** Which way is "down the face" for the steering: he turns right (+) or left (-). */
  const downSteer = (inp) => -inp.steer * (Math.cos(s.phi) >= 0 ? 1 : -1);

  /** The board has reached the end of the face at the top (from px, pz, py, climbing at `climb` m/s). Returns true when the ride is over
   * or went into the air. */
  function atTheTop(dt, inp, sm, px, pz, py, climb, slope) {
    const heading = Math.sin(s.phi);
    // (already steering back down: he hits the lip and turns, only at a real speed it still throws him)
    if (climb > SURF.launchVy + (downSteer(inp) > 0.25 ? SURF.launchTurn : 0) && s.t > 0.45 && heading < SURF.kickHeading) {
      s.x = px; s.z = pz;
      s.y = py + 0.02; s.vy = Math.min(climb * 1.1, SURF.launchVyMax);
      s.vz = -WAVE.speed + SURF.launchBack;
      s.through = true;
      toAir();
      return true;
    }
    const need = Math.max(SURF.overVy, Math.sqrt(2 * G * SURF.overUp * Math.max(0, sm.y - py)));
    const turning = (downSteer(inp) > 0.25 || heading < -0.2) && s.lipT < SURF.lipHold;
    const waiting = !turning && s.lipT < SURF.lipWait && downSteer(inp) > -0.25;
    if (turning || waiting || (climb < need && slope > SURF.holdSlope)) {
      // the lip carries him along while he turns back down; too slow to get over it, the nose drops and he slides back
      if (turning && !s.reentry) { s.reentry = true; onEvent('reentry', {}); }
      if (turning || waiting) s.lipT += dt; else if (heading > 0) s.stallT = SURF.stallT;
      if (turning && heading > -0.6) s.phi = wrapAngle(s.phi - Math.sign(Math.cos(s.phi)) * SURF.stallTurn * 0.5 * dt);
      s.vz = Math.min(s.vz, -WAVE.speed - (heading > 0.1 || turning ? 0.5 : 0.05));
      s.x = px + s.vx * dt; s.z = pz + s.vz * dt;
      // stay on the face: where the wall has moved back under the lip, go with it
      for (let k = 0; k < 12 && sample(s.x, s.z, py - 0.5).y > py + 0.2; k++) s.z -= 0.06;
      return false;
    }
    if (sm.b >= SURF.lateB) { wipe('lip'); return true; }
    s.over = 1e-6;
    return false;
  }

  function stepRide(dt, inp) {
    s.stand = Math.min(1, s.stand + dt * 3.2);
    const sm0 = sample(s.x, s.z, s.y + 0.25);
    let speed = Math.hypot(s.vx, s.vz);
    const rate = (SURF.turnRateLow + (SURF.turnRate - SURF.turnRateLow) * clamp(speed / 9, 0, 1)) * (1 + s.crouch * 0.15);
    // out of speed under the lip: the fins have let go, he slides back down and the nose drops down the line
    const sliding = s.stallT > 0;
    s.stallT = Math.max(0, s.stallT - dt);
    s.steerRate = inp.steer * rate * (sliding ? SURF.stallSteer : 1);
    s.phi = wrapAngle(s.phi + s.steerRate * dt);
    if (sliding && Math.sin(s.phi) > -0.35) s.phi = wrapAngle(s.phi - Math.sign(Math.cos(s.phi)) * SURF.stallTurn * dt);
    if (s.fakie) { s.fakieT += dt; if (s.fakieT > 0.55) { s.fakie = false; s.wantRevert = 1; onEvent('revert', {}); } }
    const dx = Math.cos(s.phi), dz = Math.sin(s.phi);
    const onWave = !!sm0.w, c = onWave ? WAVE.speed : 0;
    const front = onWave && !s.over && sm0.b < 1.7;                    // the side of the wave that drives a board
    const slope = Math.hypot(sm0.gx, sm0.gz), m = Math.sqrt(1 + slope * slope);
    const ux = slope > 1e-3 ? sm0.gx / slope : 0, uz = slope > 1e-3 ? sm0.gz / slope : 1;      // up the face
    // velocity over the wave in the plane of the face (a, b); its part up the face keeps its length when the face steepens: that is
    // what makes a climb cost its height
    let U = s.vx, V = s.vz + c;
    {
      const up = (U * ux + V * uz), full = up * (s.slopeM > 0 ? s.slopeM : m);
      // (a wall steeper than the sampled slope: the height it gave him beyond that slope is paid here)
      const paid = full > 0 && s.climbDebt > 0 ? Math.sqrt(Math.max(0, full * full - 2 * G * s.climbDebt)) : full;
      U += ux * (paid - up); V += uz * (paid - up);
      s.climbDebt = 0;
    }
    const inBarrel = front && inPocket(sm0);
    // the water over the wave: it runs up the face, slower the higher it gets, hardly at all at the crest
    let flow = c;
    if (front) flow = upflow(sm0, m);
    else if (onWave && !s.over && sm0.p > -1 && sm0.p < sm0.h * SURF.whiteReach) flow = c * 0.25;              // whitewater carries everything along
    // always out to sea, over the wave; on (almost) flat water straight out: "up the face" is any direction there
    const side = uz >= 0 ? flow : -flow, onFace = clamp((slope - 0.1) / 0.2, 0, 1);
    const wx = ux * side * onFace, wz = lerp(flow, uz * side, onFace);
    // gravity down the face
    U -= G * slope / m * ux * dt; V -= G * slope / m * uz * dt;
    // pumping on the face, and the wave's push: the board planes towards a trim speed that grows with the steepness; none on flat water,
    // over the back, or with the nose pointing up the face
    s.pump = inp.up ? Math.min(1, s.pump + dt * 3) : Math.max(0, s.pump - dt * 3);
    const trimSlope = !front ? 0 : inBarrel ? Math.max(slope, SURF.pocketSlope) : slope;     // the pocket drives like a steep face
    const drive = clamp((trimSlope - 0.05) / 0.3, 0, 1);
    if (inp.up && drive > 0 && speed < SURF.maxSpeed * 0.85) { U += dx * SURF.pumpAccel * drive * dt; V += dz * SURF.pumpAccel * drive * dt; }
    if (drive > 0) {
      // crouching stalls (unless he pumps at the same time: low and compressed, under a lip, keeps the speed)
      const stall = inp.down && !inp.up;
      const vt = SURF.trimBase * clamp(trimSlope / SURF.trimFull, 0, 1) + SURF.trimSlope * Math.min(trimSlope, 1.2) - (stall ? (inBarrel ? SURF.stallTube : SURF.stallTrim) : 0) + (inp.up && inBarrel ? SURF.pocketPump : 0);
      let a = clamp((vt - (s.vx * dx + s.vz * dz)) * SURF.trimK, -2.5, 6) * drive;
      if (a > 0) a *= clamp(1 - SURF.climbPush * (dx * ux + dz * uz), 0, 1);
      U += dx * a * dt; V += dz * a * dt;
    }
    s.crouch += ((inp.down ? 1 : 0) - s.crouch) * Math.min(1, dt * 6);
    // fins: the velocity through the water follows the board
    let rx = U - wx, rz = V - wz;
    {
      const rs = Math.hypot(rx, rz);
      if (rs > 0.05) {
        const va = Math.atan2(rz, rx), off = wrapAngle(s.phi - va);
        // out of speed on the way up (the water comes from the wrong side): the fins let go, the nose drops down the line
        const stalled = sliding || (front && slope > 0.25 && Math.cos(off) < 0.25);
        if (stalled && !sliding) s.phi = wrapAngle(s.phi - Math.sign(off || 1) * SURF.stallTurn * dt);
        const turn = clamp(off * (1 - Math.exp(-SURF.finK * clamp(rs / 8, 0.1, 1.3) * (stalled ? 0.2 : 1) * dt)), -SURF.grip * dt, SURF.grip * dt);
        const na = va + turn, loss = 1 - SURF.turnLoss * Math.abs(turn);
        rx = Math.cos(na) * rs * loss; rz = Math.sin(na) * rs * loss;
      }
      const kd = 1 - (SURF.rideDrag + SURF.rideDrag2 * rs + (front ? SURF.troughDrag : SURF.flatDrag) * (1 - drive) + (s.over ? SURF.overDrag : 0) + (inp.down && !inp.up ? (inBarrel ? SURF.stallDragTube : SURF.stallDrag) : 0)) * dt;
      U = wx + rx * kd; V = wz + rz * kd;
    }
    s.slopeM = m;
    const climb = (U * ux + V * uz) * slope / m;                          // m/s upwards over the wave
    { const up = (U * ux + V * uz), k = 1 / m - 1; s.vx = U + ux * up * k; s.vz = V + uz * up * k - c; }
    speed = Math.hypot(s.vx, s.vz);
    if (speed > SURF.maxSpeed) { s.vx *= SURF.maxSpeed / speed; s.vz *= SURF.maxSpeed / speed; speed = SURF.maxSpeed; }
    s.speed = speed;
    const px = s.x, pz = s.z;
    s.x += s.vx * dt; s.z += s.vz * dt;
    let sm = sample(s.x, s.z, s.over ? 99 : s.y + 0.35);
    // an ollie: the board leaves the water
    if (inp.jumpPressed && !s.over && s.stand > 0.8 && s.t > SURF.ollieCool && sm.gap > SURF.ollieRoom) {
      const nearTop = sm.w && sm.p < sm.h * 0.9 && sm.y > sm.h * 0.55;
      s.vy = Math.min(SURF.jumpVyMax, clamp(climb, 0, 3) + SURF.jumpVy * (nearTop ? 1.25 : 0.85));
      if (nearTop && onWave && dz < SURF.kickHeading) s.vz = Math.min(s.vz, -WAVE.speed + SURF.launchBack);      // back onto the face, not out over it
      s.y = Math.max(s.y, sm.y) + 0.02;
      toAir(); return;
    }
    // the end of the face at the top (also the overhang of a thrown lip: the wall he climbs ends under it)
    if (front && sm.w && sm.b < 1.6 && (sm.s < edgeIndex(sm.b) || sm.y - s.y > SURF.lipJump)) {
      if (atTheTop(dt, inp, sm, px, pz, s.y, climb, slope)) return;
      sm = sample(s.x, s.z, s.over ? 99 : s.y - 0.5);
      s.slopeM = 0;                                                       // (over the edge the speed upwards does not turn into speed forwards)
    } else if (!s.over && sm.w && sm.b >= 1.6 && sm.s < edgeIndex(sm.b)) s.over = 1e-6;      // the back of the whitewater drives nobody
    else if (s.lipT > 0 && sm.w && sm.p > sm.edgeP + SURF.lipRearm) { s.lipT = 0; s.reentry = false; }
    if (s.over) { s.over += dt; if (s.over > SURF.overT) { endRide('over'); return; } }
    // the board's vertical speed from the surface under it; a jump of the surface (onto another layer: the top of the lip) is no
    // speed (it threw riders 13 m up with an ollie on top of it)
    s.vy = clamp((sm.y - s.y) / Math.max(dt, 1e-3), -12, SURF.rideVyMax);
    if (front && !s.over && climb > 0) s.climbDebt = Math.max(0, sm.y - s.y - climb * dt);
    s.y = s.over ? Math.min(sm.y, s.y + SURF.rideVyMax * dt) : sm.y;
    normalFrom(sm);
    s.b = sm.b; s.p = sm.p; s.prof = sm.s; s.gap = sm.gap; s.waveId = sm.w ? sm.w.id : 0;
    s.lean += (clamp(-s.steerRate * speed * 0.055, -0.8, 0.8) - s.lean) * Math.min(1, dt * 7);
    s.inTube = sm.gap < 4.4 && sm.b > 0.95;
    // the pocket: how far behind the curl he is (m along the beach), and how close the foam ball is (it closes in the longer he
    // stays in: a long tube needs him to hold the pocket, pumping when he falls back, stalling when he runs out of the mouth)
    if (s.inTube) { s.tubeT += dt; s.tubeOut = 0; } else if (s.tubeT > 0) { s.tubeOut += dt; if (s.tubeOut > SCORE.tubeMerge) { s.tubeT = 0; s.tubeOut = 0; } }
    if (sm.w && s.x >= WAVE.peakX) {
      const foamPrev = s.tubeT > 0 && s.foamD < 50 && s.pocket > -90 ? s.pocket - s.foamD : null;   // last step's gap
      s.pocket = ocean.peelX(sm.w) - s.x;
      ocean.stateAt(sm.w, s.x, dTmp);
      s.foamD = s.tubeT > 0 ? foamDist(s.tubeT, dTmp.hf, !!s.assist) : 99;
      // how fast the gap closes (m/s, smoothed)
      if (foamPrev !== null && s.foamD < 50) s.foamClose += (((s.pocket - s.foamD) - foamPrev) / dt - s.foamClose) * Math.min(1, dt * 4);
      else s.foamClose = 0;
    } else { s.pocket = -99; s.foamD = 99; }
    // dangers and the end of the ride
    const head = SURF.headroom + (SURF.headroomStand - SURF.headroom) * (1 - s.crouch);
    // the foam ball behind him caught up: it first touches him (spray on his back, the HUD shouts) and takes him after SURF.foamGrace s
    // or once it is SURF.foamDeep m past him; pumping out in that moment saves him (a player needs ~0.3 s to react)
    const foamIn = s.inTube ? s.pocket - s.foamD : -99;
    s.foamTouch = foamIn > 0 ? s.foamTouch + dt : 0;
    if (foamIn > SURF.foamDeep || s.foamTouch > SURF.foamGrace) { wipe('foam'); return; }
    // a crest that only feathers over the top does not take you, nor does the wave backing off into the channel past the reef's end
    if (sm.gap < head && sm.b > SURF.lipPitchB && s.x < WAVE.endX) { wipe(s.foamTouch > 0 ? 'foam' : 'lip'); return; }     // (the foam already on him: the tube closed)
    if (sm.w && sm.b >= SURF.whitewaterB && sm.p > -0.6 && sm.p < sm.h * SURF.whiteReach) { wipe('whitewater'); return; }
    if (seabedY(s.x, s.z) > s.y - 0.45) { endRide('shallow'); return; }
    if (!sm.w) { endRide('over'); return; }
    const faded = hasFaded(sm);
    if (speed < 2.2 || faded) { s.slowT += dt; if (s.slowT > (front ? 1.8 : 0.9)) { endRide(faded ? 'end' : 'slow'); return; } } else s.slowT = 0;
  }

  function toAir() {
    setMode('air');
    s.spin = 0; s.spinVel = 0; s.spun = 0; s.airT = 0; s.grabT = 0; s.grab = 0; s.spinHeld = false; s.flip = 0; s.flipTarget = 0; s.flipRate = 0;
    s.airDir = Math.atan2(s.vz, s.vx);
    s.inTube = false; s.tubeT = 0; s.tubeOut = 0;
    s.airLeft = airTimeLeft();
    onEvent('launch', { vy: s.vy });
  }

  /* ---------------------------------------------------------------- air */
  function stepAir(dt, inp) {
    s.airT += dt;
    s.vy -= G * dt;
    s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt;
    // spin: steering spins; released, it finishes to the next half turn (past 30 % of it) or falls back. Forgiving like the ski
    // park: a turn held into a small hop does not spin (only after spinStartT, and only with spinMinAir of air left), a released spin
    // turns fast enough to finish before the board meets the water, and just before touch-down a held spin finishes itself.
    const left = s.airLeft = airTimeLeft();
    const holding = Math.abs(inp.steer) > 0.25 && left > SURF.spinAutoT && (s.spinHeld || (s.airT > SURF.spinStartT && left > SURF.spinMinAir));
    if (holding) {
      s.spinHeld = true;
      s.spinVel += (Math.sign(inp.steer) * SURF.airSpin - s.spinVel) * Math.min(1, dt * 10);
    } else {
      const half = Math.PI;
      const k = s.spin / half;
      const dir = Math.sign(s.spinVel) || Math.sign(s.spin) || 1;
      let target = Math.round(k) * half;
      if (s.spinHeld) {
        const frac = k - Math.floor(k);
        target = dir > 0 ? (frac > 0.3 ? Math.ceil(k) : Math.floor(k)) * half : (frac < 0.7 ? Math.floor(k) : Math.ceil(k)) * half;
        s.spinHeld = false;
        s.spinTarget = target;
      }
      if (s.spinTarget === undefined) s.spinTarget = target;
      const d = s.spinTarget - s.spin;
      const settle = clamp(Math.abs(d) / Math.max(0.06, left * 0.8), SURF.spinSettle, SURF.spinSettleMax);
      s.spinVel = clamp(d * 9, -settle, settle);
      if (Math.abs(d) < 0.01) s.spinVel = 0;
    }
    if (holding) s.spinTarget = undefined;
    s.spin += s.spinVel * dt;
    // the flip: each jump press adds a full turn if the air time left allows it at no more than SURF.flipMax rad/s
    if (inp.jumpPressed && s.airT > 0.04) {
      const target = s.flipTarget + Math.PI * 2;
      const need = (target - s.flip) / Math.max(0.05, left * 0.82);
      if (need <= SURF.flipMax) { s.flipTarget = target; s.flipRate = Math.max(SURF.flipMin, need); onEvent('flip', { target }); }
    }
    if (s.flip < s.flipTarget) {
      // a started flip always comes round: when the water comes up sooner than planned (a rising face), it turns faster
      const need = (s.flipTarget - s.flip) / Math.max(0.04, left - 0.03);
      s.flipRate = Math.min(SURF.flipRush, Math.max(s.flipRate, need));
      s.flip = Math.min(s.flipTarget, s.flip + s.flipRate * dt);
    }
    s.grab = (inp.up || inp.down) && s.airT > 0.08 ? Math.min(1, s.grab + dt * 8) : Math.max(0, s.grab - dt * 6);
    if (s.grab > 0.6) s.grabT += dt;
    s.lean *= Math.exp(-dt * 3);
    const sm = sample(s.x, s.z, s.y + 0.1);
    s.b = sm.b; s.p = sm.p; s.gap = sm.gap; s.waveId = sm.w ? sm.w.id : 0;
    // the board levels out in the air (it kept the tilt of the steep face) and meets the water at its slope again
    {
      const k = 1 - Math.exp(-dt * SURF.airLevel), down = left < 0.3 ? 1 : 0;
      s.nx += (-sm.gx * down - s.nx) * k; s.ny += (1 - s.ny) * k; s.nz += (-sm.gz * down - s.nz) * k;
    }
    if (s.through) s.through = s.vy > 0.5 && s.y < sample(s.x, s.z, 99).y;      // going up through the edge of the lip
    else if (s.y <= sm.y) land(sm);
    else if (s.airT > 6) wipe('land');
  }

  /** Seconds until the board meets the water again. The board falls along its path while the wave moves on: the surface at (x, z)
   * in t s is the surface now at (x - peel speed x t, z + wave speed x t) (the crest runs to the beach, the curl peels along +x).
   * The old estimate (the water right under him stays where it is) missed the face rising under a rider in the pocket: flips were
   * accepted that could not come round and landed as "Schlecht gelant". */
  function airTimeLeft() {
    const y0 = s.through ? Math.max(s.y, sample(s.x, s.z, 99).y + 0.02) : s.y;
    const sm0 = sample(s.x, s.z, y0);
    if (y0 <= sm0.y) return 0;
    const vp = sm0.w && s.x >= WAVE.peakX ? ocean.peelSpeed(sm0.w) : 0, c = WAVE.speed;
    let tPrev = 0, gPrev = y0 - sm0.y;
    for (let t = AIR_DT; t <= AIR_MAX + 1e-9; t += AIR_DT) {
      const by = y0 + s.vy * t - 0.5 * G * t * t;
      const g = by - sample(s.x + (s.vx - vp) * t, s.z + (s.vz + c) * t, by).y;
      if (g <= 0) return tPrev + AIR_DT * gPrev / Math.max(1e-6, gPrev - g);
      tPrev = t; gPrev = g;
    }
    return AIR_MAX;
  }

  function land(sm) {
    const half = Math.PI, full = Math.PI * 2;
    const k = Math.round(s.spin / half);
    const flips = Math.round(s.flip / full);
    const err = Math.max(Math.abs(s.spin - k * half), Math.abs(s.flip - flips * full));
    const halves = Math.abs(k);
    const quality = err < SURF.landClean ? 'clean' : err < SURF.landCrash ? 'sketchy' : 'crash';
    s.y = sm.y;
    if (quality === 'crash' || (sm.gap < SURF.headroom && sm.b > SURF.lipPitchB)) { onEvent('land', { quality: 'crash', halves, flips, air: s.airT, grab: s.grabT }); wipe('land'); return; }
    const sp = Math.hypot(s.vx, s.vz);
    const travel = Math.atan2(s.vz, s.vx);
    s.phi = sp > 1.5 ? travel : wrapAngle(s.phi);
    if (quality === 'sketchy') { s.vx *= 0.72; s.vz *= 0.72; }
    s.fakie = halves % 2 === 1; s.fakieT = 0;
    s.vy = 0; s.spin = 0; s.spinVel = 0; s.spinTarget = undefined; s.grab = 0; s.flip = 0; s.flipTarget = 0; s.flipRate = 0;
    onEvent('land', { quality, halves, flips, air: s.airT, grab: s.grabT });
    // down on the flat top or on the back of the wave: it is gone (never back onto the face from there)
    const behind = sm.w && sm.b < 1.6 && sm.s < edgeIndex(sm.b) && sm.p < sm.edgeP - 0.4;
    setMode('ride');
    s.stand = 1;
    if (behind) s.over = 1e-6;
  }

  /* ---------------------------------------------------------------- wipe / fall */
  /** The water carries him: under a breaking or broken wave it rolls him round and along with it. */
  const isBroken = (sm) => !!sm.w && sm.b > 1.2 && sm.p > -1 && sm.p < sm.h * 3.5;

  function stepWipe(dt) {
    const small = s.mode === 'fall';
    const dur = small ? 1.3 : s.wipeReason === 'pushed' ? 1.5 : SURF.wipeTime;
    const sm = sample(s.x, s.z, Math.min(s.y, s.board.y) + 0.5), top = sm.y, broken = isBroken(sm);
    s.churn += ((broken ? 1 : 0) - s.churn) * Math.min(1, dt * 5);
    s.rise = clamp((s.t - (dur - SURF.riseTime)) / (SURF.riseTime * 0.6), 0, 1);      // the last second: he swims up to his board
    const calm = 1 - s.rise;
    // along with the wave, and round in it
    const push = broken ? -WAVE.speed * 0.6 : 0, round = Math.cos(s.tumble) * 2.4 * s.churn * calm;
    s.vx *= Math.exp(-dt * 1.6);
    s.vz += (push + round - s.vz) * Math.min(1, dt * (s.y > top ? 0.5 : 2.4));
    const px = s.x, pz = s.z;
    s.x += s.vx * dt; s.z += s.vz * dt;
    keepInBounds(px, pz);
    // he falls into the water, it stops him, he rolls at that depth; then up until his head is out
    const deep = lerp((small ? 0.9 : SURF.wipeDepth) + 0.45 * Math.sin(s.tumble) * s.churn, SURF.headOut, s.rise);
    if (s.y > top) s.vy -= G * dt;
    else s.vy += ((top - deep - s.y) * (3.5 + 5 * s.rise) - s.vy) * Math.min(1, dt * (5 + 20 * s.rise));
    s.vy = clamp(s.vy, -9, 7);
    s.y += s.vy * dt;
    const ground = seabedY(s.x, s.z) + 0.4;
    if (s.y < ground && ground < top - SURF.headOut) { s.y = ground; s.vy = Math.max(0, s.vy); }
    s.tumble += dt * ((small ? 2.2 : 3) + 4.5 * s.churn) * calm * Math.exp(-0.35 * s.t);
    s.phi = wrapAngle(s.phi + wrapAngle(Math.PI / 2 - s.phi) * Math.min(1, dt * 5 * s.rise));           // he looks out to sea again
    s.b = sm.b; s.p = sm.p; s.waveId = sm.w ? sm.w.id : 0;
    s.speed = Math.hypot(s.vx, s.vz);
    floatBoard(dt);
    if (s.t >= dur) {
      // up on the board where it floats: climb is what the model still has to do
      const b = s.board;
      s.offX = s.x - b.x; s.offZ = s.z - b.z; s.climb = 1;
      s.x = b.x; s.z = b.z; s.y = b.y;
      s.tumble = 0; s.pushT = 0; s.churn = 0;
      s.vx = 0; s.vz = 0; s.vy = 0; s.phi = Math.PI / 2;           // facing out to sea again
      setMode('paddle');
      onEvent('surface', {});
    }
  }

  /** The loose board: it floats, the broken water drags and rolls it, the leash holds it by the tail (shorter while he pulls it in). */
  function floatBoard(dt) {
    const b = s.board, sm = sample(b.x, b.z, b.y + 0.5), broken = isBroken(sm), calm = 1 - s.rise;
    b.vx *= Math.exp(-dt * 1.2);
    b.vz += ((broken ? -WAVE.speed * 0.85 : 0) - b.vz) * Math.min(1, dt * 3);
    b.x += b.vx * dt; b.z += b.vz * dt;
    b.y += (sm.y - b.y) * Math.min(1, dt * 7);
    b.roll = broken ? b.roll + dt * 7 * calm : b.roll + (Math.round(b.roll / (Math.PI * 2)) * Math.PI * 2 - b.roll) * Math.min(1, dt * 5);
    let dx = b.x - s.x, dy = b.y - s.y, dz = b.z - s.z;
    const len = Math.hypot(dx, dy, dz) || 0.01, max = lerp(SURF.leash, SURF.leashIn, s.rise), taut = clamp(len / max, 0, 1);
    if (len > max) {
      const k = max / len;
      b.x = s.x + dx * k; b.y = s.y + dy * k; b.z = s.z + dz * k;
      dx *= k; dy *= k; dz *= k;
    }
    // it trails nose away from him, on a taut leash above a deep body it stands up; at the end he turns it out to sea
    const pull = taut * calm / Math.max(0.3, Math.hypot(dx, dy, dz));
    const want = { x: lerp(b.dx, dx * pull, pull > 0.05 ? 0.8 : 0), y: dy * pull * taut, z: lerp(b.dz, dz * pull, pull > 0.05 ? 0.8 : 0) + 1.5 * s.rise };
    const k = Math.min(1, dt * (3 + 5 * s.rise));
    b.dx += (want.x - b.dx) * k; b.dy += (want.y - b.dy) * k; b.dz += (want.z - b.dz) * k;
    const l = Math.hypot(b.dx, b.dy, b.dz) || 1;
    b.dx /= l; b.dy /= l; b.dz /= l;
  }

  return {
    s,
    step(dt, inp) {
      s.t += dt;
      s.duckCool = Math.max(0, s.duckCool - dt);
      s.climb = Math.max(0, s.climb - dt / SURF.climbTime);
      s.pushT = Math.max(0, s.pushT - dt);
      if (s.wantRevert > 0) s.wantRevert = Math.max(0, s.wantRevert - dt * 3);
      if (s.mode === 'paddle') stepPaddle(dt, inp);
      else if (s.mode === 'duck') stepDuck(dt, inp);
      else if (s.mode === 'ride') stepRide(dt, inp);
      else if (s.mode === 'air') stepAir(dt, inp);
      else stepWipe(dt);
    },
    /** Put the surfer somewhere, lying on the board (heading phi). */
    place(x, z, phi = Math.PI / 2) {
      s.x = x; s.z = z; s.vx = 0; s.vz = 0; s.vy = 0; s.phi = phi; s.spin = 0; s.spinVel = 0; s.spinHeld = false; s.spinTarget = undefined; s.flip = 0; s.flipTarget = 0; s.flipRate = 0;
      s.fakie = false; s.fakieT = 0; s.wantRevert = 0; s.sink = 0; s.tumble = 0; s.stand = 0; s.grab = 0; s.grabT = 0; s.airT = 0;
      // every transient: R / a new game during a duck dive used to leave duckCool at 99 s (no duck dive for the next 99 s)
      s.inTube = false; s.tubeT = 0; s.tubeOut = 0; s.foamD = 99; s.foamTouch = 0; s.foamClose = 0; s.caught = false; s.crouch = 0; s.lean = 0; s.pump = 0; s.paddling = 0;
      s.duckCool = 0; s.pushT = 0; s.climb = 0; s.sit = 0; s.rolledBy = 0; s.slowT = 0; s.wipeReason = '';
      const sm = sample(x, z, 5); s.y = sm.y;
      setMode('paddle');
    },
    /** Lets go of the board (before he would hit somebody). */
    bail() { wipe('bail'); },
    setVelocity(vx, vz) { s.vx = vx; s.vz = vz; },
    forceRide(phi, speed) { s.phi = phi; s.vx = Math.cos(phi) * speed; s.vz = Math.sin(phi) * speed; s.stand = 1; setMode('ride'); },
  };
}
