/* Activity 2 (3D view + contract): PUSHBACK.
 * Shared contract: create({ THREE, scene, camera, world, models, input, audio, t, seed, onDone })
 *   -> { update(dt), resize(w, h), pause(on), dispose() } */
import { DEG, clamp, createExtraHud, createExtraInput, resolveCamera, resolveHost } from './shared.js';
import { resolveT } from './i18n/index.js';
import { PUSHBACK_PLANES, createPushbackSim } from './pushback-sim.js';

export { PUSHBACK_PLANES, createPushbackSim };

export function create({ THREE, scene, camera, world = null, models, input = null, audio = null, t, seed = 1, onDone, preset = 0, host = null, quality = 'medium', env = null, card = true } = {}) {
  const tr = resolveT(t);
  const { camera: cam } = resolveCamera(THREE, camera);
  const root = new THREE.Group();
  root.name = 'extra-pushback';
  scene.add(root);

  let ss = createPushbackSim({ preset, seed });
  let planeMesh = models?.createPlane ? models.createPlane(THREE, { type: ss.preset.type, airline: ss.preset.airline, quality }) : null;
  let tugMesh = models?.createVehicle ? models.createVehicle(THREE, { kind: 'tug', quality }) : null;
  if (planeMesh) root.add(planeMesh);
  if (tugMesh) root.add(tugMesh);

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

  const domHost = resolveHost(input, host);
  const hud = createExtraHud(domHost, {
    t: tr,
    stick: true,
    dials: [
      { id: 'dist', value: '0 m', label: tr('pushback.fact.dist') },
      { id: 'ang', value: '0°', label: tr('pushback.fact.angle') },
      { id: 'time', value: '0 s', label: tr('extra.time') },
    ],
  });

  let holdPush = false, holdPull = false;
  let paused = false, disposed = false, finishedSent = false;
  let elapsed = 0, tries = 0;

  hud.addButton(tr('pushback.btn.push'), { cls: 'sign', onHold: (on) => { holdPush = on; } });
  hud.addButton(tr('pushback.btn.pull'), { onHold: (on) => { holdPull = on; } });

  const ctl = createExtraInput(input, { pad: hud.pad, stickEl: hud.stickEl, knobEl: hud.knobEl });
  const inBuf = { x: 0, y: 0 };
  const vCam = new THREE.Vector3();
  const vLook = new THREE.Vector3();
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

    // High apron camera framing plane, tug, and yellow target line
    const midX = p.x * 0.65 + ss.target.x * 0.35;
    const midZ = p.z * 0.65 + ss.target.z * 0.35;
    const camDist = Math.max(58, p.length * 1.45);
    const camH = Math.max(46, p.length * 1.1);
    const dirX = Math.cos(ss.stand.h);
    const dirZ = Math.sin(ss.stand.h);
    vCam.set(midX + dirX * camDist * 0.65, camH, midZ + dirZ * camDist * 0.65);
    vLook.set(midX, 2, midZ);
    if (fresh) cam.position.copy(vCam);
    else cam.position.lerp(vCam, Math.min(1, dt * 4));
    cam.lookAt(vLook);
    cam.updateMatrixWorld?.();
  }

  function restart() {
    tries++;
    ss = createPushbackSim({ preset, seed: seed + tries * 61 });
    holdPush = holdPull = false;
    finishedSent = false;
    hud.hideCard();
    syncStaticGuides();
    syncVisuals(0.016, true);
  }

  function emitDone() {
    if (finishedSent) return;
    finishedSent = true;
    audio?.engine?.('extra-pushback', null);
    const res = ss.result();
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
  hud.setHint(tr('extra.pushback.intro'));

  function update(dt) {
    if (disposed || paused || !Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    elapsed += stepDt;

    if (!ss.done) {
      const inp = ctl.read(stepDt);
      inBuf.x = inp.x;
      inBuf.y = holdPush ? 0.9 : holdPull ? -0.7 : inp.y;
      ss.step(stepDt, inBuf);

      const events = ss.drain();
      for (let i = 0; i < events.length; i++) {
        const e = events[i];
        if (e.type === 'bump') audio?.play?.('beep');
        else if (e.type === 'done') {
          audio?.play?.(e.retry ? 'back' : 'success');
          emitDone();
        }
      }
      audio?.engine?.('extra-pushback', {
        type: 'prop',
        power: clamp(0.06 + Math.abs(ss.plane.v) * 0.08, 0.04, 0.45),
        x: ss.tug.x, z: ss.tug.z,
      });
    }

    syncVisuals(stepDt, false);
    hud.setDial('dist', `${ss.distToTarget.toFixed(1)} m`, ss.distToTarget <= 3 ? 'good' : '');
    hud.setDial('ang', `${Math.round(ss.headErr / DEG)}°`, ss.headErr <= 12 * DEG ? 'good' : '');
    hud.setDial('time', `${Math.round(ss.t)} s`);
    if (elapsed > 3.0 && !ss.done) hud.setHint(tr(ss.hint));
  }

  function resize(w, h) {
    cam.aspect = Math.max(0.3, (w || 1) / Math.max(1, h || 1));
    cam.fov = w < h ? 58 : 48;
    cam.updateProjectionMatrix?.();
    ctl.rest();
  }

  return {
    update,
    resize,
    pause(on) {
      paused = Boolean(on);
      if (paused) { holdPush = holdPull = false; ctl.release(); audio?.engine?.('extra-pushback', null); }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      audio?.engine?.('extra-pushback', null);
      ctl.dispose();
      hud.dispose();
      planeMesh?.userData?.anim?.dispose?.();
      tugMesh?.userData?.anim?.dispose?.();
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
