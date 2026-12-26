/* Activity 1 (3D view + contract): TAKE OFF YOURSELF.
 * Shared contract: create({ THREE, scene, camera, world, models, input, audio, t, seed, onDone })
 *   -> { update(dt), resize(w, h), pause(on), dispose() } */
import { DEG, FT, KT, clamp } from '../fly/config.js';
import { createGates, createSmoke } from '../fly/effects.js';
import { createExtraHud, createExtraInput, resolveCamera, resolveHost } from './shared.js';
import { resolveT } from './i18n/index.js';
import { announce, bonus, pickVariety } from './variety.js';
import { TAKEOFF_CHALLENGES, createTakeoffSim } from './takeoff-sim.js';

export { TAKEOFF_CHALLENGES, createTakeoffSim };

export function create({ THREE, scene, camera, world = null, models, input = null, audio = null, t, seed = 1, onDone, challenge = 0, host = null, quality = 'medium', env = null, card = true } = {}) {
  const tr = resolveT(t);
  const { camera: cam } = resolveCamera(THREE, camera);
  const root = new THREE.Group();
  root.name = 'extra-takeoff';
  scene.add(root);

  const rig = new THREE.Group();
  rig.rotation.order = 'YZX';
  root.add(rig);

  const job = challenge?.id === 'job';   // inside a running day: km/h and metres
  const variety = job ? pickVariety({ job: 'takeoff', type: challenge.type, env, seed }) : null;
  if (variety === 'wind') challenge = { ...challenge, wind: { dir: (seed & 1 ? 80 : -80) * DEG, kt: 9, gust: 0.2 } };
  let ss = createTakeoffSim({ challenge, seed });
  const speedOf = (v) => Math.round(v * 3.6), heightOf = (y) => Math.round(job ? y : y / FT);
  let plane = models?.createPlane ? models.createPlane(THREE, { type: ss.challenge.type, airline: ss.challenge.airline, quality }) : null;
  if (plane) rig.add(plane);

  // Real 3D cockpit when toggling View -> cockpit (same 10x scale trick as fly/view.js)
  const cabinRig = new THREE.Group();
  cabinRig.rotation.order = 'YZX';
  cabinRig.visible = false;
  root.add(cabinRig);
  let cabin = null;
  let wipe = null;
  if (models?.createCockpit) {
    cabin = models.createCockpit(THREE, { type: ss.challenge.type });
    if (cabin) {
      const CABIN = 10, CABIN_ORDER = 50;
      cabin.traverse?.((o) => {
        o.castShadow = false;
        o.frustumCulled = false;
        o.renderOrder = (o.renderOrder || 0) + CABIN_ORDER;
        if (o.material) {
          for (const m of [].concat(o.material)) m.transparent = true;
        }
      });
      const e = cabin.userData?.eye;
      if (e) cabin.position.set(-e.x * CABIN, -e.y * CABIN, -e.z * CABIN);
      cabin.scale.setScalar?.(CABIN);
      cabinRig.add(cabin);
      const wipeGeo = new THREE.PlaneGeometry(0.01, 0.01);
      const wipeMat = new THREE.MeshBasicMaterial({ transparent: true, colorWrite: false, depthTest: false });
      wipe = new THREE.Mesh(wipeGeo, wipeMat);
      wipe.frustumCulled = false;
      wipe.renderOrder = CABIN_ORDER - 1;
      wipe.onAfterRender = (r) => r.clearDepth?.();
      cabinRig.add(wipe);
    }
  }

  // Reuse fly/'s instanced climb gates & wheel dust/smoke if ShaderMaterial is available (browser/full THREE)
  const hasShaders = typeof THREE.ShaderMaterial === 'function' && typeof THREE.InstancedMesh === 'function';
  const gates = hasShaders ? createGates(THREE, 8) : null;
  const smoke = hasShaders ? createSmoke(THREE, quality === 'low' ? 60 : 120) : null;
  if (gates) root.add(gates.object);
  if (smoke) root.add(smoke.object);

  const domHost = resolveHost(input, host);
  const hud = createExtraHud(domHost, {
    t: tr,
    stick: true,
    dials: [
      { id: 'spd', value: '0', label: 'km/h' },
      { id: 'vr', value: `${speedOf(ss.vr)}`, label: tr('takeoff.dial.vr') },
      { id: 'alt', value: '0', label: job ? 'm' : 'FT' },
    ],
  });

  let viewMode = 'chase'; // chase | cockpit
  let holdThrust = false, tapped = false; // a tap shorter than one frame still counts
  let wasDown = false, pulled = false, pulledUp = false;
  let paused = false;
  let disposed = false;
  let finishedSent = false;
  let elapsed = 0;
  let tries = 0;
  let ending = null;
  const unannounce = variety ? announce(domHost, tr(`variety.${variety}`)) : null;
  let width = 1, height = 1;

  hud.addButton(tr('extra.view'), { where: 'bar', onClick: () => { viewMode = viewMode === 'chase' ? 'cockpit' : 'chase'; audio?.play?.('tap'); } });
  const key = globalThis.matchMedia?.('(hover:hover) and (pointer:fine)').matches ? ` (${tr('takeoff.key')})` : '';      // the button names its key where there is a keyboard
  const actionBtn = hud.addButton(tr('takeoff.btn.thrust') + key, { cls: 'sign', onHold: (on) => { holdThrust = on; tapped ||= on; } });
  let lastActionLabel = 'thrust';

  const ctl = createExtraInput(input, {
    pad: hud.pad, stickEl: hud.stickEl, knobEl: hud.knobEl,
    onKey: (code) => {
      if (code === 'KeyV' || code === 'KeyC') { viewMode = viewMode === 'chase' ? 'cockpit' : 'chase'; return true; }
      return false;
    },
  });

  // Pre-allocated vectors for zero per-frame allocations
  const vPos = new THREE.Vector3();
  const vLook = new THREE.Vector3();
  const vTmp = new THREE.Vector3();
  const vEye = new THREE.Vector3();
  const vUp = new THREE.Vector3(0, 1, 0);
  const mTmp = new THREE.Matrix4();
  const inBuf = { x: 0, y: 0, action: 0 };
  const lamps = { nav: 1, beacon: 1, landing: 1, cabin: 0 };
  const dials = { speed: 0, bug: 0, alt: 0, radio: 0, vs: 0, pitch: 0, roll: 0, heading: 240, loc: 0, gs: 0, dist: 0, track: 0, n1: 0.3, flaps: 0.35, gear: 1, runway: ss.challenge.dir };

  function syncEye() {
    const at = plane?.userData?.anchors?.cockpit;
    if (at) vEye.set(at.x, at.y, at.z);
    else vEye.set(ss.type.len * 0.4, ss.type.eye, 0);
  }
  syncEye();

  function restart() {
    tries++;
    ss = createTakeoffSim({ challenge, seed: seed + tries * 97 });
    holdThrust = false; pulled = pulledUp = false;
    finishedSent = false;
    hud.hideCard();
    smoke?.clear();
    hud.setDial('vr', speedOf(ss.vr));
    placeCamera(0.016, true);
  }

  function emitDone() {
    if (finishedSent) return;
    finishedSent = true;
    audio?.engine?.('extra-takeoff', null);
    if (job) {   // every ending says why; no stars = the tower sends her off, nothing is paid
      const res = bonus(ss.result(), 'takeoff', variety, ss.t), n = ss.retryReason ? 0 : res.stars;
      const f = res.facts, why = !ss.retryReason && n < 3 ? (!f.centreOk ? 'centre' : !f.rotateOk ? 'rotate' : !f.gatesOk ? 'gates' : '') : '';
      hud.setHint(tr(`takeoff.end.${ss.retryReason || `good${n}`}`) + (why ? ` ${tr(`takeoff.why.${why}`)}` : ''));
      ending = { left: 2.6, res: n ? res : null };
      return;
    }
    const res = ss.result();
    if (domHost && card !== false) {
      const f = res.facts;
      hud.showCard({
        stars: res.stars,
        title: f.retry ? tr('extra.good0') : tr(`extra.good${res.stars}`),
        tip: f.retry ? tr(ss.hint) : '',
        rows: [
          { label: tr('takeoff.fact.centre'), value: `${f.maxRollOffset.toFixed(1)} m`, ok: f.retry ? false : f.centreOk },
          { label: tr('takeoff.fact.rotate'), value: `${Math.round(f.rotateSpeedKt * 1.852)} / ${Math.round(f.vrKt * 1.852)} km/h`, ok: f.retry ? false : f.rotateOk },
          { label: tr('takeoff.fact.gates'), value: `${f.gatesHit} / ${f.gatesTotal}`, ok: f.retry ? false : f.gatesOk },
        ],
        onRetry: restart,
        onDone: () => onDone?.(res),
      });
    } else {
      onDone?.(res);
    }
  }

  function placeCamera(dt, fresh) {
    const b = ss.body, fr = ss.frame;
    rig.position.set(fr.x(b.s), b.y, fr.z(b.c));
    rig.rotation.set(b.phi, -fr.h(b.psi), b.theta);
    rig.updateMatrixWorld?.(true);

    if (viewMode === 'cockpit') {
      if (plane) plane.visible = false;
      cabinRig.visible = Boolean(cabin);
      vPos.copy(vEye);
      rig.localToWorld?.(vPos);
      cabinRig.position.copy(vPos);
      cabinRig.rotation.set(b.phi, -fr.h(b.psi), b.theta);
      cam.position.copy(vPos);
      vLook.set(220, Math.sin(b.theta) * 220, 0).applyAxisAngle(vUp, -fr.h(b.psi)).add(vPos);
      cam.lookAt(vLook);
    } else {
      if (plane) plane.visible = true;
      cabinRig.visible = false;
      const back = ss.type.len * 1.45 + 16;
      const up = ss.type.len * 0.32 + 6.5;
      const h = -fr.h(b.psi * 0.7);
      vTmp.set(-back, up, 0).applyAxisAngle(vUp, h).add(rig.position);
      vTmp.y = Math.max(vTmp.y, 4.5);
      if (fresh) cam.position.copy(vTmp);
      else cam.position.lerp(vTmp, Math.min(1, dt * 6));
      vLook.set(back * 1.4, up * 0.15 + Math.sin(b.theta) * 18, 0).applyAxisAngle(vUp, h).add(rig.position);
      cam.lookAt(vLook);
    }
    cam.updateMatrixWorld?.();
  }

  function resize(w, h) {
    width = Math.max(1, w || 1);
    height = Math.max(1, h || 1);
    cam.aspect = width / height;
    cam.fov = width < height ? 62 : 50;
    cam.updateProjectionMatrix?.();
    ctl.rest();
  }

  placeCamera(0.016, true);
  hud.setHint(tr('extra.takeoff.intro'));

  function update(dt) {
    if (disposed || paused || !Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    elapsed += stepDt;
    if (ending && (ending.left -= stepDt) <= 0) { const { res } = ending; ending = null; onDone?.(res); return; }

    if (!ss.done) {
      const inp = ctl.read(stepDt);
      inBuf.x = inp.x;
      const gas = inp.action > 0.5 || holdThrust || tapped;
      tapped = false;
      if (ss.phase === 'rotate') {
        // lifting off is a new press of „Erop“ or a push up: a thumb still on „Gas“ does not count
        if (!wasDown && gas) pulled = true;
        if (inp.y > 0.15) pulledUp = true;
      }
      wasDown = gas;
      inBuf.y = ss.phase === 'rotate' || ss.phase === 'roll' ? (pulled ? 0.7 : pulledUp ? inp.y : Math.min(0, inp.y)) : inp.y;
      inBuf.action = ss.phase === 'rotate' ? (pulled ? 1 : 0) : gas ? 1 : 0;
      ss.step(stepDt, inBuf);

      const events = ss.drain();
      for (let i = 0; i < events.length; i++) {
        const e = events[i];
        if (e.type === 'vr') audio?.play?.('callout', { value: 100 });
        else if (e.type === 'liftoff') audio?.play?.('flare');
        else if (e.type === 'gear') audio?.play?.('gear', { down: false });
        else if (e.type === 'gate' && e.hit) audio?.play?.('gate', { index: e.index });
        else if (e.type === 'done') {
          audio?.play?.(e.retry ? 'goAround' : 'success');
          emitDone();
        }
      }
    }

    const b = ss.body;
    placeCamera(stepDt, false);

    // Animate plane control surfaces, gear, engines, lights, and cockpit instruments
    const night = env?.night ?? (ss.challenge.env.time >= 20 ? 1 : 0);
    const a = plane?.userData?.anim;
    if (a) {
      lamps.cabin = night > 0.3 ? 1 : 0;
      a.gear?.(b.gear);
      a.flaps?.(b.flaps);
      a.engines?.(0.25 + b.thrust * 0.75, stepDt);
      a.lights?.(lamps, elapsed);
      a.steer?.(clamp(ss.ctl.steer * 0.35, -0.4, 0.4));
      a.rudder?.(clamp(ss.ctl.rudder, -1, 1));
      a.elevator?.(clamp(b.theta / (14 * DEG), -1, 1));
      a.aileron?.(clamp(inBuf.x, -1, 1));
    }
    const ca = cabin?.userData?.anim;
    if (ca && viewMode === 'cockpit') {
      ca.yoke?.(clamp(inBuf.y, -1, 1), clamp(inBuf.x, -1, 1));
      ca.throttle?.(clamp(b.thrust, 0, 1));
      ca.lights?.(night);
      dials.speed = b.V / KT;   // the cockpit instruments are a real plane's
      dials.bug = ss.vr / KT;
      dials.alt = dials.radio = b.y / FT;
      dials.vs = (b.uy / FT) * 60;
      dials.pitch = b.theta / DEG;
      dials.roll = b.phi / DEG;
      dials.heading = (((ss.challenge.dir === '06' ? 60 : 240) + b.psi / DEG) % 360 + 360) % 360;
      dials.n1 = 0.25 + b.thrust * 0.72;
      dials.flaps = b.flaps;
      dials.gear = b.gear;
      dials.runway = ss.challenge.dir;
      ca.needles?.(dials);
    }

    // Update climb gates & smoke
    if (gates) {
      // Shift gate lateral coordinate via frame: createGates reads g.s and g.y at c=0, so place each gate via matrix
      gates.update(ss.gates, b, ss.frame, stepDt, elapsed, env?.night ?? 0);
      // Adjust lateral offset if non-zero
      const mesh = gates.object;
      for (let i = 0; i < ss.gates.length; i++) {
        const g = ss.gates[i];
        if (g.c !== 0 && g.state === 0) {
          mesh.getMatrixAt(i, mTmp);
          mTmp.elements[14] = ss.frame.z(g.c);
          mesh.setMatrixAt(i, mTmp);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (smoke) smoke.update(stepDt, height, cam.fov || 50, env?.night ?? 0);

    // Audio
    if (!ss.done) {
      audio?.engine?.('extra-takeoff', {
        type: ss.challenge.type === 'prop' ? 'prop' : 'jet',
        power: clamp(0.15 + b.thrust * 0.85, 0, 1),
        x: rig.position.x, z: rig.position.z,
      });
      audio?.listener?.(cam.position.x, cam.position.z, cam.position.y);
    }

    // HUD dials, button cue & hint
    if (actionBtn) {
      const want = ss.phase === 'rotate' ? 'rotate' : 'thrust';
      if (want !== lastActionLabel) {
        lastActionLabel = want;
        actionBtn.textContent = tr(want === 'rotate' ? 'takeoff.btn.rotate' : 'takeoff.btn.thrust') + key;
      }
    }
    hud.setDial('spd', speedOf(b.V), ss.phase === 'rotate' ? 'good' : '');
    hud.setDial('alt', heightOf(b.y));
    if (elapsed > 3.2 && !ss.done && !ending) hud.setHint(tr(ss.hint));
    if (job && ss.phase === 'lineup' && elapsed > 30 && !ending && !finishedSent) { finishedSent = true; hud.setHint(tr('takeoff.end.idle')); ending = { left: 2.4, res: null }; }
  }

  return {
    update,
    resize,
    pause(on) {
      paused = Boolean(on);
      if (paused) { holdThrust = false; ctl.release(); audio?.engine?.('extra-takeoff', null); }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      audio?.engine?.('extra-takeoff', null);
      unannounce?.();
      ctl.dispose();
      hud.dispose();
      plane?.userData?.anim?.dispose?.();
      cabin?.userData?.anim?.dispose?.();
      wipe?.geometry?.dispose?.();
      wipe?.material?.dispose?.();
      gates?.dispose?.();
      smoke?.dispose?.();
      scene.remove(root);
    },
    get sim() { return ss; },
  };
}

export default create;
