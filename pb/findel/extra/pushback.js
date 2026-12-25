/* Activity 2 (3D view + contract): PUSHBACK.
 * Shared contract: create({ THREE, scene, camera, world, models, input, audio, t, seed, onDone })
 *   -> { update(dt), resize(w, h), pause(on), dispose() } */
import { DEG, clamp, createExtraHud, createExtraInput, resolveCamera, resolveHost } from './shared.js';
import { resolveT } from './i18n/index.js';
import { announce, bonus, pickVariety } from './variety.js';
import { PUSHBACK_PLANES, createPushbackSim } from './pushback-sim.js';

export { PUSHBACK_PLANES, createPushbackSim };

export function create({ THREE, scene, camera, world = null, models, input = null, audio = null, t, seed = 1, onDone, preset = 0, host = null, quality = 'medium', env = null, card = true } = {}) {
  const tr = resolveT(t);
  const { camera: cam } = resolveCamera(THREE, camera);
  const root = new THREE.Group();
  root.name = 'extra-pushback';
  scene.add(root);

  const job = preset?.id === 'job';   // inside a running day
  const variety = job ? pickVariety({ job: 'push', type: preset.type, env, seed }) : null;
  let ss = createPushbackSim({ preset, seed, variety });
  let planeMesh = models?.createPlane ? models.createPlane(THREE, { type: ss.preset.type, airline: ss.preset.airline, quality }) : null;
  let tugMesh = models?.createVehicle ? models.createVehicle(THREE, { kind: 'tug', quality }) : null;
  if (planeMesh) root.add(planeMesh);
  if (tugMesh) root.add(tugMesh);

  // Ring around the tug, drawn over everything: a big nose hides the tug from above
  const ringGeo = new THREE.RingGeometry(4.4, 5.4, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffcb05, transparent: true, opacity: 0.8, depthTest: false, side: THREE.DoubleSide });
  const tugRing = new THREE.Mesh(ringGeo, ringMat);
  tugRing.renderOrder = 6;
  root.add(tugRing);

  // Job inside a day: a large soft arrow at the tail shows which way it should go next (flat, pointing along +x)
  const arrowGeo = new THREE.BufferGeometry();
  arrowGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, 0, -1.6, 9, 0, -1.6, 9, 0, 1.6, 0, 0, -1.6, 9, 0, 1.6, 0, 0, 1.6, 9, 0, -4.2, 15, 0, 0, 9, 0, 4.2,
  ]), 3));
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthTest: false, side: THREE.DoubleSide });
  const arrow = new THREE.Mesh(arrowGeo, arrowMat);
  arrow.renderOrder = 7;
  arrow.visible = job;
  root.add(arrow);

  // Target yellow box + chevron arrow on the taxiway
  const targetGroup = new THREE.Group();
  const boxGeo = new THREE.PlaneGeometry(11, 6);
  boxGeo.rotateX(-Math.PI / 2);
  const boxMat = new THREE.MeshBasicMaterial({ color: 0xffcb05, transparent: true, opacity: 0.32, side: THREE.DoubleSide });
  const targetPad = new THREE.Mesh(boxGeo, boxMat);
  targetPad.position.set(0, 0.14, 0);
  targetGroup.add(targetPad);

  const lineGeo = new THREE.PlaneGeometry(24, 1.1);
  lineGeo.rotateX(-Math.PI / 2);
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xffcb05, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const targetLine = new THREE.Mesh(lineGeo, lineMat);
  targetLine.position.set(0, 0.16, 0);
  targetGroup.add(targetLine);
  root.add(targetGroup);

  // where to stop, inside a day: a green ring on the ground that breathes
  const goalGeo = new THREE.RingGeometry(6, 8, 40);
  goalGeo.rotateX(-Math.PI / 2);
  const goalMat = new THREE.MeshBasicMaterial({ color: 0x35e07f, transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide });
  const goal = new THREE.Mesh(goalGeo, goalMat);
  goal.renderOrder = 5;
  goal.visible = job;
  root.add(goal);

  // Real-time helper trajectory line (pre-allocated BufferAttribute, updated in place)
  const predArr = new Float32Array(ss.predCount * 3);
  const predAttr = new THREE.BufferAttribute(predArr, 3);
  const predGeo = new THREE.BufferGeometry();
  predGeo.setAttribute('position', predAttr);
  const predMat = new THREE.LineBasicMaterial({ color: 0x35e07f });
  const predLine = new THREE.Line(predGeo, predMat);
  root.add(predLine);

  // Subtle dashed reference curve from stand to push spot
  const guideArr = new Float32Array(25 * 3);
  const guideAttr = new THREE.BufferAttribute(guideArr, 3);
  const guideGeo = new THREE.BufferGeometry();
  guideGeo.setAttribute('position', guideAttr);
  const guideMat = new THREE.LineBasicMaterial({ color: 0xffcb05, transparent: true, opacity: 0.55 });
  const guideLine = new THREE.Line(guideGeo, guideMat);
  root.add(guideLine);

  predLine.visible = !job;   // the arrow says it; two lines from the tail would confuse
  const domHost = resolveHost(input, host);
  const hud = createExtraHud(domHost, {
    t: tr,
    stick: true,
    dials: job ? [{ id: 'time', value: '0 s', label: tr('extra.time') }] : [
      { id: 'dist', value: '0 m', label: tr('pushback.fact.dist') },
      { id: 'ang', value: '0°', label: tr('pushback.fact.angle') },
      { id: 'time', value: '0 s', label: tr('extra.time') },
    ],
  });
  const unannounce = variety ? announce(domHost, tr(`variety.${variety}`)) : null;
  let touched = false, leaving = 0, ending = null;

  let holdPush = false, holdPull = false;
  let paused = false, disposed = false, finishedSent = false;
  let elapsed = 0, tries = 0;

  // tap on, tap off: the other hand is free to steer, or one finger does both in turn
  const setDrive = (push, pull) => {
    if (push || pull) touched = true;
    holdPush = push; holdPull = pull;
    pushBtn?.setAttribute('aria-pressed', String(push));
    pullBtn?.setAttribute('aria-pressed', String(pull));
  };
  // acts on the press, not on the release: a held finger never gives a click on iPad. Inside a day Drécken only starts, the tug lets go by itself.
  const press = (label, cls, fn) => {
    const btn = hud.addButton(label, { cls, onHold: (on) => { if (on) fn(); } });
    btn?.addEventListener?.('click', (e) => { if (!e.detail) fn(); });   // keyboard
    return btn;
  };
  const pushBtn = press(tr('pushback.btn.push'), 'sign', () => setDrive(job || !holdPush, false));
  const pullBtn = press(tr('pushback.btn.pull'), '', () => setDrive(false, !holdPull));

  const ctl = createExtraInput(input, { pad: hud.pad, stickEl: hud.stickEl, knobEl: hud.knobEl });
  const inBuf = { x: 0, y: 0, aim: null };
  const aim = { x: 0, z: 0 };
  const vCam = new THREE.Vector3();
  const vLook = new THREE.Vector3();
  const vAim = new THREE.Vector3();
  const pts = Array.from({ length: 10 }, () => ({ x: 0, y: 0, z: 0 }));
  const lamps = { nav: 1, beacon: 1, landing: 0, cabin: 0 };

  function syncStaticGuides() {
    targetGroup.position.set(ss.target.x, 0, ss.target.z);
    targetGroup.rotation.y = -ss.target.h;
    for (let i = 0; i < 25; i++) {
      guideArr[i * 3] = ss.guide[i * 2];
      guideArr[i * 3 + 1] = 0.22;
      guideArr[i * 3 + 2] = ss.guide[i * 2 + 1];
    }
    guideAttr.needsUpdate = true;
  }

  function syncVisuals(dt, fresh) {
    const p = ss.plane, g = ss.tug;
    if (planeMesh) {
      planeMesh.position.set(p.x, 0, p.z);
      planeMesh.rotation.y = -p.h;
      const a = planeMesh.userData?.anim;
      if (a) {
        lamps.cabin = (env?.night ?? 0) > 0.3 ? 1 : 0;
        a.gear?.(1);
        a.flaps?.(0);
        a.engines?.(0.08, dt);
        a.steer?.(clamp(g.steerVisual, -1.0, 1.0));
        a.lights?.(lamps, elapsed);
      }
    }
    tugRing.position.set(g.x, 0.3, g.z);
    if (tugMesh) {
      tugMesh.position.set(g.x, 0, g.z);
      tugMesh.rotation.y = -g.h;
      const ta = tugMesh.userData?.anim;
      if (ta) {
        ta.wheels?.(p.v * dt);
        ta.beacon?.(elapsed, env?.night ?? 0);
      }
    }
    for (let i = 0; i < ss.predCount; i++) {
      predArr[i * 3] = ss.prediction[i * 2];
      predArr[i * 3 + 1] = 0.32;
      predArr[i * 3 + 2] = ss.prediction[i * 2 + 1];
    }
    predAttr.needsUpdate = true;
    boxMat.color?.setHex?.(ss.inZone ? 0x35e07f : 0xffcb05);

    if (job) {
      const breathe = 1 + Math.sin(elapsed * 3) * 0.12;
      goal.position.set(ss.target.x, 0.35, ss.target.z);
      goal.scale.set(breathe, 1, breathe);
      arrow.visible = !ss.done;
      const tail = p.tailLen * 0.8, beat = 1 + Math.sin(elapsed * 4) * 0.06;
      arrow.position.set(p.x - Math.cos(p.h) * tail, 0.5, p.z - Math.sin(p.h) * tail);
      arrow.rotation.y = -ss.arrowH;
      arrow.scale.set(beat, 1, beat);
    }
    frameCamera(dt, fresh);
  }

  // High apron camera: far enough that the whole plane, the tug and the target box all fit the screen.
  function frameCamera(dt, fresh) {
    const p = ss.plane, g = ss.tug, T = ss.target;
    const ph = { x: Math.cos(p.h), z: Math.sin(p.h) }, th = { x: Math.cos(T.h), z: Math.sin(T.h) };
    const half = p.length * 0.55, span = p.length * 0.55, pcx = p.x + ph.x * p.length * 0.25, pcz = p.z + ph.z * p.length * 0.25;
    let n = 0;
    const add = (x, z, y = 0) => Object.assign(pts[n++], { x, y, z });
    add(pcx + ph.x * half, pcz + ph.z * half); add(pcx - ph.x * half, pcz - ph.z * half, p.length * 0.28);
    add(pcx - ph.z * span, pcz + ph.x * span); add(pcx + ph.z * span, pcz - ph.x * span);
    add(g.x + 5, g.z); add(g.x - 5, g.z); add(g.x, g.z + 5); add(g.x, g.z - 5);
    add(T.x + th.x * 12, T.z + th.z * 12); add(T.x - th.x * 12, T.z - th.z * 12);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const v of pts) { x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); }
    if (job) {   // steady: one view of the whole way, it never turns or zooms while pushing
      x0 = z0 = Infinity; x1 = z1 = -Infinity; n = 0;
      const r = p.length * 0.7;
      for (let i = 0; i < 25; i += 3) { const x = ss.guide[i * 2], z = ss.guide[i * 2 + 1]; x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); }
      for (const v of pts) Object.assign(v, { x: x0, y: 0, z: z0 });
      Object.assign(pts[1], { x: x1, z: z1 }); Object.assign(pts[2], { x: x0, z: z1 }); Object.assign(pts[3], { x: x1, z: z0 });
    }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    vLook.set(cx, 0, cz);
    // camera basis: back (towards the camera), right and up on screen
    const flat = 0.5, up = 0.866, bx = Math.cos(ss.stand.h) * flat, bz = Math.sin(ss.stand.h) * flat;
    const rx = bz / flat, rz = -bx / flat, ux = -bx / flat * up, uz = -bz / flat * up;
    const tanV = Math.tan((cam.fov * DEG) / 2), tanH = tanV * cam.aspect;
    let dist = 40;
    for (const v of pts) {
      const dx = v.x - cx, dz = v.z - cz;
      const depth = dx * bx + v.y * up + dz * bz, side = dx * rx + dz * rz, high = dx * ux + v.y * flat + dz * uz;
      // 0.86 / 0.6: room for the hint above and the controls below
      dist = Math.max(dist, depth + Math.max(Math.abs(side) / (tanH * 0.86), Math.abs(high) / (tanV * 0.6)));
    }
    vCam.set(cx + bx * dist, up * dist, cz + bz * dist);
    if (fresh) { cam.position.copy(vCam); vAim.copy(vLook); }
    else { const k = Math.min(1, dt * 4); cam.position.lerp(vCam, k); vAim.lerp(vLook, k); }
    cam.lookAt(vAim);
    cam.updateMatrixWorld?.();
  }

  function restart() {
    tries++;
    ss = createPushbackSim({ preset, seed: seed + tries * 61, variety });
    setDrive(false, false);
    finishedSent = false;
    hud.hideCard();
    syncStaticGuides();
    syncVisuals(0.016, true);
  }

  function emitDone() {
    if (finishedSent) return;
    finishedSent = true;
    audio?.engine?.('extra-pushback', null);
    const res = job ? bonus(ss.result(), 'push', variety, ss.t) : ss.result();
    if (job) {   // every ending says why; no stars = the airport does it, nothing is paid
      const n = touched && !ss.retryReason ? res.stars : 0;
      const why = !touched ? 'idle' : ss.retryReason ? 'time' : n ? `good${n}` : 'off';
      hud.setHint(tr(`pushback.end.${why}`));
      ending = { left: 2.4, res: n ? res : null };
      return;
    }
    if (domHost && card !== false) {
      const f = res.facts;
      hud.showCard({
        stars: res.stars,
        title: f.retry ? tr('extra.good0') : tr(`extra.good${res.stars}`),
        tip: f.retry ? tr(ss.hint) : '',
        rows: [
          { label: tr('pushback.fact.dist'), value: `${f.dist.toFixed(1)} m`, ok: f.distOk },
          { label: tr('pushback.fact.angle'), value: `${f.angleDeg.toFixed(1)}°`, ok: f.angleOk },
          { label: tr('pushback.fact.time'), value: `${Math.round(f.duration)} s` },
        ],
        onRetry: restart,
        onDone: () => onDone?.(res),
      });
    } else {
      onDone?.(res);
    }
  }

  syncStaticGuides();
  syncVisuals(0.016, true);
  hud.setHint(tr(job ? 'pushback.job.start' : 'extra.pushback.intro'));

  function update(dt) {
    if (disposed || paused || !Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    elapsed += stepDt;

    if (!ss.done) {
      const inp = ctl.read(stepDt);
      if (job) {
        // the tail goes the way the player presses, as seen on the screen (camera: see frameCamera)
        const h = ss.stand.h, len = Math.hypot(inp.x, inp.y);
        inBuf.aim = null;
        if (len > 0.35) {
          aim.x = (Math.sin(h) * inp.x - Math.cos(h) * inp.y) / len;
          aim.z = (-Math.cos(h) * inp.x - Math.sin(h) * inp.y) / len;
          inBuf.aim = aim;
          if (!holdPush && !holdPull) setDrive(true, false);   // any direction starts the tug
        }
        inBuf.y = holdPush ? 1 : holdPull ? -0.7 : 0;
      } else {
        inBuf.x = -inp.x;   // right = the tail goes right while pushing away from the camera
        inBuf.y = holdPush ? 0.9 : holdPull ? -0.7 : inp.y;
      }
      ss.step(stepDt, inBuf);

      const events = ss.drain();
      for (let i = 0; i < events.length; i++) {
        const e = events[i];
        if (e.type === 'bump') audio?.play?.('beep');
        else if (e.type === 'done') {
          audio?.play?.(e.retry ? 'back' : 'success');
          if (job && !e.retry) { leaving = 1; hud.setHint(tr('pushback.job.done')); } else emitDone();
        }
      }
      audio?.engine?.('extra-pushback', {
        type: 'prop',
        power: clamp(0.06 + Math.abs(ss.plane.v) * 0.08, 0.04, 0.45),
        x: ss.tug.x, z: ss.tug.z,
      });
    }

    syncVisuals(stepDt, false);
    if (ending && (ending.left -= stepDt) <= 0) { const { res } = ending; ending = null; onDone?.(res); return; }
    // the tug lets go by itself and drives off before the day goes on
    if (ss.done && job && leaving > 0) {
      leaving = Math.max(0, leaving - stepDt);
      const off = (1 - leaving) * 8, g = ss.tug;
      tugMesh?.position.set(g.x - Math.cos(g.h) * off, 0, g.z - Math.sin(g.h) * off);
      tugRing.visible = false;
      if (leaving === 0) emitDone();
    }
    hud.setDial('dist', `${ss.distToTarget.toFixed(1)} m`, ss.distToTarget <= 3 ? 'good' : '');
    hud.setDial('ang', `${Math.round(ss.headErr / DEG)}°`, ss.headErr <= 12 * DEG ? 'good' : '');
    hud.setDial('time', `${Math.round(ss.t)} s`);
    if (job) {
      const left = Math.max(1, Math.round(ss.remaining));
      if (!ss.done) hud.setHint(!holdPush ? tr('pushback.job.start') : left <= 25 ? tr('pushback.job.left', { m: left }) : tr('pushback.job.follow'));
    }
    else if (elapsed > 3.0 && !ss.done) hud.setHint(tr(ss.hint));
  }

  function resize(w, h) {
    cam.aspect = Math.max(0.3, (w || 1) / Math.max(1, h || 1));
    cam.fov = w < h ? 58 : 48;
    cam.updateProjectionMatrix?.();
    ctl.rest();
    if (!disposed) frameCamera(0, true);
  }

  return {
    update,
    resize,
    pause(on) {
      paused = Boolean(on);
      if (paused) { setDrive(false, false); ctl.release(); audio?.engine?.('extra-pushback', null); }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unannounce?.();
      arrowGeo.dispose(); arrowMat.dispose(); goalGeo.dispose(); goalMat.dispose();
      audio?.engine?.('extra-pushback', null);
      ctl.dispose();
      hud.dispose();
      planeMesh?.userData?.anim?.dispose?.();
      tugMesh?.userData?.anim?.dispose?.();
      ringGeo.dispose(); ringMat.dispose();
      boxGeo.dispose(); boxMat.dispose();
      lineGeo.dispose(); lineMat.dispose();
      predGeo.dispose(); predMat.dispose();
      guideGeo.dispose(); guideMat.dispose();
      scene.remove(root);
    },
    get sim() { return ss; },
  };
}

export default create;
