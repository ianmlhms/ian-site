/* The chase camera: low behind the surfer, looking along the wave (the direction he moves relative to the wave, so a trim down the line
 * looks down the line), springy, never inside the wave unless it follows him under water (duck dive, wipeout). */
import { CAMERA, WAVE } from './config.js';
import { clamp } from './noise.js';

const THREE = window.THREE;
const LIFT_CLOSER = 0.17;      // share of the distance the paddling camera gives up per metre it has to rise over a wave
const LIFT_MAX = 2;            // m: the most it rises; a wave higher than that and it goes round to his side
const ROUND_MAX = 1.75;        // rad: how far round (1.57 = beside him; further and left and right would be swapped)
const NARROW_K = 0.45;         // how far sideways he may be, as a part of half the picture's width
const EDGE_K = 0.85;           // how far out the ends of his board may be when he lies on it
const BOARD_ENDS = [-1.4, 1], MIDDLE = [0];      // m from his middle (behind: his feet stick out over the tail)
const DIVES = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5, Math.PI];      // rad: where it may look at him from under water
const STEP = 0.25;             // rad
const ACROSS = 0.5;            // more than this along the coast (1 = exactly): the side his turn comes from counts
const SOON = 0.8;              // s ahead: it moves before the wave hides him
const DEEP = 0.6;              // m of water over him: the camera is under water too
const SKIN = 0.16;             // m: how near to the surface the lens may come
const LYING = 0.5;             // m: his back above the water when he lies on the board (a wave cut him in half)
const RISEN = 0.8;             // how far he has swum up after a fall (0..1) when the camera leaves the water ...
const HEAD = 1.2;              // m: ... unless a wave is just going over his head
const UP = new THREE.Vector3(0, 1, 0);

export function createChaseCam(camera, ocean) {
  const pos = new THREE.Vector3(0, 3, 30), look = new THREE.Vector3(0, 0, 0);
  const want = new THREE.Vector3(), wantLook = new THREE.Vector3();
  let fx = 0, fz = -1, mode = 'chase', tubeK = 0, swing = 0, round = 0, side = 1, dive = 0, lineSign = 1, blocked = false, wasUnder = false;
  const los = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: 0, crestY: 0, h: 0, e: 0 };
  /** Is the view from (cx, cy, cz) to the rider (his chest, lying down his back) clear? Water (the back of the wave, the crest, the lip) closer than `margin`
   * to the line anywhere between them = blocked; so is a camera low over broken water (it would sit in the foam and the spray).
   * soon = with the water as it is when the wave has come on that many metres. */
  function clearView(cx, cy, cz, t, margin = 0.35, room = true, soon = 0) {
    const tx = t.x, ty = t.y + (t.mode === 'paddle' ? LYING : 1.0), tz = t.z;
    for (let k = 0; k <= 9; k++) {
      const u = k / 10;
      const x = cx + (tx - cx) * u, y = cy + (ty - cy) * u, z = cz + (tz - cz) * u;
      ocean.sample(x, z + soon, y + margin, los);
      if (los.y > y - margin * (1 - u * 0.6)) return false;
      if (k === 0 && los.b > 1.0 && los.e < 0.9 && y - los.y < 1.4) return false;
    }
    // room around the lens: no lip curtain or crest right next to it (seen edge-on from a metre away it is a white wall)
    for (let k = 0; room && k < 4; k++) {
      const ox = k === 0 ? 1.2 : k === 1 ? -1.2 : 0, oz = k === 2 ? 1.2 : k === 3 ? -1.2 : 0;
      ocean.sample(cx + ox, cz + oz, cy + 0.9, los);
      if (los.y > cy - 0.5) return false;
    }
    return true;
  }
  /** Both under water: is there water all the way between them? (A wave's wall in between = air behind it.) */
  function allWater(cx, cy, cz, t) {
    for (let u = 0.1; u < 1; u += 0.1) {
      const y = cy + (t.y + 0.4 - cy) * u;
      if (ocean.sample(cx + (t.x - cx) * u, cz + (t.z - cz) * u, y, los).y < y - 0.2) return false;
    }
    return true;
  }
  /** In the air pocket under a lip, with room below and above. */
  const isAir = (p, below, above) => [-below, 0, above].every((d) => !ocean.inWater(p.x, p.y + d, p.z));
  /** Does the camera, where it hangs now, see him? (No water, no lip in between.) */
  function isSeen(t, o = off) {
    for (let u = 0.03; u < 0.93; u += 0.06) {
      if (ocean.inWater(t.x + o.x * (1 - u), t.y + 0.9 * u + o.y * (1 - u), t.z + o.z * (1 - u))) return false;
    }
    return true;
  }
  const smp = { y: 0, gx: 0, gz: 0, gap: 0, b: 0, w: null, p: 0, s: 0, crestY: 0, h: 0, e: 0 };
  const tubePos = new THREE.Vector3(), tubeLook = new THREE.Vector3(), tmpW = new THREE.Vector3();
  const off = new THREE.Vector3(0, 2, 4), lookOff = new THREE.Vector3(), wantOff = new THREE.Vector3(), tgt = new THREE.Vector3();
  const rid = new THREE.Vector3(), lookDir = new THREE.Vector3();

  /** In the barrel: a point in the middle of the air pocket a few metres behind the surfer (along the tube's axis, x), looking past him
   * at the opening. Returns false when there is no pocket big enough there (then the chase camera stays). */
  function tubeTarget(t) {
    const axis = Math.abs(t.vx) > 2 ? Math.sign(t.vx) : lineSign;      // going straight he drifts a little to either side: that does not turn the view round
    const cx = t.x - axis * 3.0;
    let best = null;
    for (let k = -7; k <= 3; k++) {
      const z = t.z + k * 0.45;
      ocean.sample(cx, z, t.y + 0.6, smp);
      if (!Number.isFinite(smp.gap) || smp.gap < 2.1 || smp.y > t.y + 1.0) continue;
      const score = Math.min(smp.gap, 3.2) - k * 0.12;       // the middle of the pocket, a little towards the lip side (-z)
      if (!best || score > best.score) best = { score, z, y: smp.y, gap: smp.gap };
    }
    if (!best) return false;
    const y = best.y + Math.min(best.gap * 0.45, 1.6);
    tubePos.set(cx, y, best.z);
    const isLying = t.mode === 'paddle';      // (caught inside: the look goes down to him)
    tubeLook.set(t.x + axis * (isLying ? 5 : 9), y + (isLying ? -0.9 : 0.15), best.z * 0.75 + t.z * 0.25 - 0.4);           // along the tube's axis at the mouth, the surfer below it
    return true;
  }

  return {
    get mode() { return mode; },
    get tubeK() { return tubeK; },
    get swing() { return swing; },
    clearView: (x, y, z, t, room = true) => clearView(x, y, z, t, 0.35, room),
    setMode(m) { mode = m; },
    snap(t) { this.update(1, t, true); },
    /** t = { x, y, z, vx, vz, phi, mode, speed, rise, inTube } */
    update(dt, t, instant = false) {
      const riding = t.mode === 'ride' || t.mode === 'air';
      // forward: on a wave the motion relative to the wave, else the board's heading
      let dx, dz;
      if (riding) {
        dx = t.vx; dz = t.vz + WAVE.speed * 0.75;
        const l = Math.hypot(dx, dz);
        if (l > 0.6) { dx /= l; dz /= l; } else { dx = Math.cos(t.phi); dz = Math.sin(t.phi); }
        if (t.mode === 'air') { dx = fx; dz = fz; }
      } else { dx = Math.cos(t.phi); dz = Math.sin(t.phi); }
      const k = instant ? 1 : 1 - Math.exp(-dt * (riding ? 3.2 : 2.2));
      fx += (dx - fx) * k; fz += (dz - fz) * k;
      const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
      // (after a fall, as soon as his head comes out: from above the water again, like at a paddler; low down a swell stood between them)
      const isFallen = t.mode === 'wipe' || t.mode === 'fall', sunk = isFallen ? ocean.sample(t.x, t.z, t.y, smp).y - t.y : 0, isHeadOut = t.rise > RISEN && sunk < HEAD;      // (sunk: his feet, m under water)
      const under = t.mode === 'duck' || (isFallen && !isHeadOut);
      if (!under) dive = 0;
      let lift = 0, cut = instant;
      let dist = riding ? CAMERA.dist + clamp(t.speed - 8, 0, 6) * 0.12 : CAMERA.paddleDist;
      let height = riding ? CAMERA.height : CAMERA.paddleHeight + Math.max(0, sunk);
      if (mode === 'far') { dist *= 2.2; height *= 2.2; }
      if (t.inTube) { dist *= 1.35; height *= 0.72; }
      if (riding) {
        round = 0;
        // behind him along the line, never out behind the wave: a forward that points at the beach (the drop) would put the camera
        // up on the back of the wave and in the lip, with the crest between the camera and him. So the "behind" direction is
        // mostly along the line (the side he is going), and it swings round towards the beach (a more frontal view of the face,
        // a little higher) as far as needed for a clear view of him (water or the lip in between, foam right at the camera).
        if (Math.abs(t.vx) > 4) lineSign = Math.sign(t.vx);              // a turn's short swing back does not flip the side
        let bx = -fx, bz = Math.min(-fz, 0.15);                       // bz > 0 = seaward: at most a little
        if (Math.abs(bx) < 0.75) bx = -lineSign * 0.75;
        const bl = Math.hypot(bx, bz); bx /= bl; bz /= bl;
        const at = (a, out) => {
          const ca = Math.cos(a), sa = Math.sin(a);
          let ox = bx * ca, oz = bz * ca - sa;                          // rotate towards -z (the beach)
          const l = Math.hypot(ox, oz); ox /= l; oz /= l;
          const lift = 1 + 0.35 * (a / 1.3);
          return out.set(t.x + ox * dist, t.y + height * lift, t.z + oz * dist);
        };
        if (instant) {
          swing = 0;
          while (swing < 1.3 && !clearView(at(swing, want).x, want.y, want.z, t)) swing += 0.26;
        } else {
          at(swing, want);
          blocked = !clearView(pos.x, pos.y, pos.z, t, 0.35, false);
          if (!clearView(want.x, want.y, want.z, t)) swing = Math.min(1.3, swing + dt * 6);
          else if (swing > 0) { at(Math.max(0, swing - 0.3), tmpW); if (clearView(tmpW.x, tmpW.y, tmpW.z, t)) swing = Math.max(0, swing - dt * 0.7); }
        }
        at(swing, want);
        want.z -= 0.5;                                                  // a little to the open side, so the face shows
      } else {
        swing = 0; lineSign = 1;                                         // a new ride starts down the line
        // the wave he paddles for rises between him and the camera: up over its crest and closer; when that is not enough, round to the side
        // the ride is seen from (he was hidden when he stood up late), or to the other one when the wave stands there
        if (round === 0) side = fx < (fz > 0 ? 0 : -ACROSS) ? -1 : 1;      // the way that leads to the beach
        const ahead = Math.max(0, WAVE.speed + t.vz) * SOON;                // how far the wave gains on him
        const behind = (a, out, isSoon = true) => {
          const ca = Math.cos(a), sa = Math.sin(a) * side, ox = -fx * ca + fz * sa, oz = -fx * sa - fz * ca;
          for (lift = 0; ; lift += 0.5) {
            const d = dist * (1 - LIFT_CLOSER * lift);
            out.set(t.x + ox * d, t.y + height + lift, t.z + oz * d);
            if (under || (clearView(out.x, out.y, out.z, t, 0.35, false) && (!isSoon || clearView(out.x, out.y, out.z, t, 0.35, false, ahead)))) return true;
            if (lift >= LIFT_MAX * (1 - a / ROUND_MAX)) return false;      // (beside him it stays low, or the falling lip lifts it up)
          }
        };
        const find = () => {      // this side, then the other: clear for the next moment too, else as far round as it is clear now
          for (let n = 0, from = round; n < 2; n++, from = 0, side = -side) {
            for (let a = from; a < ROUND_MAX + STEP; a += STEP) if (behind(Math.min(a, ROUND_MAX), want)) { round = Math.min(a, ROUND_MAX); return true; }
            for (let a = ROUND_MAX; a >= 0; a -= STEP) if (behind(a, want, false)) { round = a; return true; }
          }
          return false;
        };
        if (instant || under) round = 0;
        if (round > 0 && behind(Math.max(0, round - 0.3), tmpW)) round = Math.max(0, round - dt * 0.7);
        // he comes up and a wave stands between them: the picture changes here anyway, so it cuts straight to the side with a clear view
        cut = wasUnder && !under && !behind(0, want);
        if (!behind(round, want) && !find()) behind(round, want);
      }
      let ux = fx, uz = fz, isWalled = false;                    // under water: where it looks; a wave's wall stands between them
      if (under) {
        const place = (a) => { ux = fx * Math.cos(a) - fz * Math.sin(a); uz = fx * Math.sin(a) + fz * Math.cos(a); want.set(t.x - ux * 3.2, t.y + 0.35, t.z - uz * 3.2); };
        // thrown off inside the tube he is in the air first: so is the camera, or it would look at him out of the wave's wall
        const isInAir = isFallen && !ocean.inWater(t.x, t.y + 0.4, t.z);
        const isOpen = (a) => { place(a); return isInAir ? isSeen(t, tmpW.copy(want).sub(tgt.set(t.x, t.y, t.z))) : allWater(want.x, want.y, want.z, t); };
        if (isInAir || ocean.sample(t.x, t.z, t.y, smp).y - t.y > DEEP) {
          isWalled = !(isInAir ? isSeen(t) : allWater(pos.x, pos.y, pos.z, t));
          if (!isOpen(dive)) dive = DIVES.find(isOpen) ?? dive;
          cut = cut || (isFallen && isWalled && isOpen(dive));
        }
        place(dive);
      }
      else {
        // keep out of the water: above the top surface, unless the camera is in the air pocket of the barrel
        ocean.sample(want.x, want.z, want.y + 60, smp);
        const top = smp.y;
        if (want.y < top + 0.55) {
          if (!isAir(want, 0.45, 0.35)) want.y = top + 0.55;
        }
      }
      const ahead = (riding ? CAMERA.lookAhead : 5 - lift) * (1 - 0.6 * (swing + round) / 1.3);       // swung round: look more at him
      wantLook.set(t.x + fx * ahead, t.y + (riding ? 0.95 : 0.55), t.z + fz * ahead);
      if (under) wantLook.set(t.x + ux * 2, t.y, t.z + uz * 2);
      // in the barrel: blend over to the tube camera (and back out when the tube closes or he leaves it)
      const tubeOk = (t.mode === 'ride' || t.mode === 'paddle') && t.inTube && tubeTarget(t);
      // (lying under the lip: at once, and it stays there while the tube shuts over him)
      const lyingIn = t.mode === 'paddle' && t.inTube;
      tubeK = instant ? (tubeOk ? 1 : 0) : clamp(tubeK + (tubeOk ? dt * (lyingIn ? 5 : 2.2) : lyingIn ? 0 : -dt * 1.6), 0, 1);
      // on the way into the tube or out of it, never through the lip: straight to the other side
      if (tubeK > 0 && tubeK < 1 && !isSeen(t)) { tubeK = tubeOk ? 1 : 0; cut = true; }
      if (lyingIn && !tubeOk && tubeK > 0) { tubePos.set(t.x, t.y, t.z).add(off); tubeLook.set(t.x, t.y, t.z).add(lookOff); }
      if (tubeK > 0) { const e = tubeK * tubeK * (3 - 2 * tubeK); want.lerp(tubePos, e); wantLook.lerp(tubeLook, e); }
      const kp = cut ? 1 : 1 - Math.exp(-dt * (under ? (isWalled ? 10 : 3) : riding ? 5.5 + tubeK * 4 + (blocked ? 5 : 0) : 3.5 + lift * 2 + round * 3));
      const kl = cut ? 1 : 1 - Math.exp(-dt * 8);
      // the spring works on the offset from the rider, not on the world position: a world-space spring trails metres behind a
      // rider at 10 m/s (up the face, into the lip and the foam he just left)
      wantOff.copy(want).sub(tgt.set(t.x, t.y, t.z));
      off.lerp(wantOff, kp);
      // swinging from one side of him to the other, the straight blend would pass through him (a top turn filled the screen with
      // his head): keep a minimum distance, so it goes round him
      const hl = Math.hypot(off.x, off.z), minH = under ? 1.5 : riding ? 2.6 : lift > 0 ? 1.2 : 2.2;
      if (!instant && hl < minH && tubeK < 0.5) {
        if (hl > 1e-3) { off.x *= minH / hl; off.z *= minH / hl; } else { off.x = wantOff.x; off.z = wantOff.z; }
      }
      pos.copy(tgt).add(off);
      lookOff.lerp(wantLook.sub(tgt), kl);
      look.copy(tgt).add(lookOff);
      if (!under) {
        // the spring lags behind a fast rising wave: never let the camera itself end up inside the water (the air pocket is fine)
        ocean.sample(pos.x, pos.z, pos.y + 60, smp);
        const top = smp.y;
        if (pos.y < top + 0.4) {
          if (!isAir(pos, 0.3, 0.25)) pos.y = top + 0.4;
        }
      }
      wasUnder = under;
      if (under) {
        // he is well under: so is the camera (beside a swell it hung outside, looking at the water he was in); and it never stays right in the
        // surface, where the lens cuts it open
        const deep = ocean.sample(t.x, t.z, t.y, smp).y - t.y > DEEP, top = ocean.sample(pos.x, pos.z, pos.y, smp).y;
        if (deep) pos.y = Math.min(pos.y, top - SKIN); else if (t.mode === 'duck') pos.y = Math.max(pos.y, top + SKIN); else if (Math.abs(pos.y - top) < SKIN) pos.y = top + (pos.y < top ? -SKIN : SKIN);
      }
      camera.position.copy(pos);
      const fov = CAMERA.fov + clamp(t.speed - 6, 0, 10) * 0.9 + tubeK * 8;
      // keep him well inside the frame whatever the springs do (a big air, a hard landing, a swing round him): the look point
      // is turned towards him until he is within ~45 % of the half field of view (vertically; wider sideways)
      rid.set(t.x, t.y + 0.9, t.z).sub(pos).normalize();
      lookDir.copy(look).sub(pos);
      const ll = lookDir.length();
      if (ll > 1e-3) {
        lookDir.divideScalar(ll);
        const ang = Math.acos(clamp(lookDir.dot(rid), -1, 1)), half = camera.fov * Math.PI / 360;
        const maxA = half * (0.45 + 0.3 * tubeK);      // (the tube view frames the mouth)
        if ((riding || under || round > 0) && ang > maxA) lookDir.lerp(rid, 1 - maxA / ang).normalize();
        // the same in the width of the picture (an upright screen is narrow); lying down the whole board stays in, nose and tail
        const maxYaw = Math.atan(Math.tan(half) * camera.aspect) * (riding ? NARROW_K : EDGE_K), maxPitch = half * EDGE_K;
        for (const e of riding || under ? MIDDLE : BOARD_ENDS) {
          if (!riding) rid.set(t.x + Math.cos(t.phi) * e, t.y + 0.1, t.z + Math.sin(t.phi) * e).sub(pos).normalize();
          const yaw = Math.atan2(rid.x * lookDir.z - rid.z * lookDir.x, rid.x * lookDir.x + rid.z * lookDir.z);
          lookDir.applyAxisAngle(UP, yaw - clamp(yaw, -maxYaw, maxYaw));
          if (riding) continue;
          const pitch = Math.asin(rid.y) - Math.asin(lookDir.y);
          lookDir.applyAxisAngle(tmpW.crossVectors(lookDir, UP).normalize(), pitch - clamp(pitch, -maxPitch, maxPitch));
        }
        look.copy(pos).addScaledVector(lookDir, ll);
        lookOff.copy(look).sub(tgt);
      }
      camera.lookAt(look);
      if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
      return { focus: pos.distanceTo(want.set(t.x, t.y + 0.9, t.z)) };
    },
  };
}
