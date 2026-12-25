/* Activity 6 (3D view + contract): LANDING REPLAY.
 * Plays back a recorded landing from three automatic cameras (tower, beside the runway, behind the plane)
 * with smooth slow motion and tyre smoke at touchdown.
 * Shared contract: create({ THREE, scene, camera, world, models, input, audio, t, seed, onDone })
 *   -> { update(dt), resize(w, h), pause(on), dispose() } */
import { KT, clamp } from '../fly/config.js';
import { createSmoke } from '../fly/effects.js';
import { createExtraHud, createExtraInput, resolveCamera, resolveHost } from './shared.js';
import { resolveT } from './i18n/index.js';
import { REPLAY_CAMERAS, createLandingRecorder, createReplaySim, generateDemoLanding } from './replay-sim.js';

export { REPLAY_CAMERAS, createLandingRecorder, createReplaySim, generateDemoLanding };

const SIDES = Object.freeze([-1, 1]);

export function create({ THREE, scene, camera, world = null, models, input = null, audio = null, t, seed = 1, onDone, recording = null, type = 'narrow', airline = 'gutland', dir = '24', host = null, quality = 'medium', env = null, card = true } = {}) {
  const tr = resolveT(t);
  const { camera: cam } = resolveCamera(THREE, camera);
  const root = new THREE.Group();
  root.name = 'extra-replay';
  scene.add(root);

  const ss = createReplaySim({ recording, type, airline, dir, seed });

  const rig = new THREE.Group();
  rig.rotation.order = 'YZX';
  const planeMesh = models?.createPlane ? models.createPlane(THREE, { type: ss.recording.type, airline: ss.recording.airline, quality }) : null;
  if (planeMesh) rig.add(planeMesh);
  root.add(rig);

  const hasShaders = typeof THREE.ShaderMaterial === 'function';
  const smoke = hasShaders ? createSmoke(THREE, quality === 'low' ? 60 : 120) : null;
  if (smoke) root.add(smoke.object);

  const domHost = resolveHost(input, host);
  const hud = createExtraHud(domHost, {
    t: tr,
    stick: false,
    dials: [
      { id: 'cam', value: tr('replay.cam.auto'), label: tr('extra.view') },
      { id: 'spd', value: '0 kt', label: tr('extra.speed') },
      { id: 'rate', value: '1.0×', label: tr('extra.time') },
    ],
  });

  let paused = false, disposed = false, finishedSent = false;
  let elapsed = 0, height = 600, smokeLeft = 0, smokeTick = 0;

  const camBtns = new Map();
  function refreshButtons() {
    for (const [mode, btn] of camBtns) {
      if (btn) btn.classList.toggle('sign', ss.cameraMode === mode);
    }
    if (playBtn) playBtn.textContent = tr(ss.playing ? 'replay.btn.pause' : 'replay.btn.play');
  }
  const selectCam = (mode) => { ss.setCamera(mode); refreshButtons(); audio?.play?.('tap'); };
  const togglePlay = () => { ss.playing = !ss.playing; refreshButtons(); audio?.play?.('tap'); };
  const doRestart = () => { finishedSent = false; smoke?.clear(); hud.hideCard(); ss.restart(); refreshButtons(); syncVisuals(0.016, true); audio?.play?.('tap'); };

  for (const mode of REPLAY_CAMERAS) {
    camBtns.set(mode, hud.addButton(tr(`replay.cam.${mode}`), {
      cls: mode === 'auto' ? 'sign' : '',
      onClick: () => selectCam(mode),
    }));
  }
  const playBtn = hud.addButton(tr('replay.btn.pause'), { where: 'bar', onClick: togglePlay });
  hud.addButton(tr('replay.btn.again'), { where: 'bar', onClick: doRestart });

  const ctl = createExtraInput(input, {
    pad: hud.pad,
    onKey: (code) => {
      if (code === 'Digit1') { selectCam('tower'); return true; }
      if (code === 'Digit2') { selectCam('runway'); return true; }
      if (code === 'Digit3') { selectCam('behind'); return true; }
      if (code === 'Digit0' || code === 'KeyC') { ss.cycleCamera(); refreshButtons(); return true; }
      if (code === 'KeyR') { doRestart(); return true; }
      if (code === 'Space') { togglePlay(); return true; }
      return false;
    },
  });

  const vLook = new THREE.Vector3();
  const vCamTmp = new THREE.Vector3();
  const lamps = { nav: 1, beacon: 1, landing: 1, cabin: 0 };

  function syncVisuals(dt, snap) {
    const p = ss.pose, c = ss.cam;
    rig.position.set(p.wx, p.wy, p.wz);
    rig.rotation.set(p.phi, -p.wh, p.theta);

    const a = planeMesh?.userData?.anim;
    if (a) {
      lamps.cabin = (env?.night ?? 0) > 0.3 ? 1 : 0;
      a.gear?.(p.gear);
      a.flaps?.(p.flaps);
      a.spoilers?.(p.spoilers);
      a.engines?.(p.ground ? 0.45 : 0.65, dt * ss.rate);
      lamps.landing = c.activeCam === 'tower' ? 0.2 : 1; // head-on from far away the beam lamps would hide the plane
      a.lights?.(lamps, elapsed);
    }

    if (snap) {
      cam.position.set(c.px, c.py, c.pz);
    } else if (c.activeCam === 'behind') {
      cam.position.lerp(vCamTmp.set(c.px, c.py, c.pz), Math.min(1, dt * 7));
    } else {
      cam.position.set(c.px, c.py, c.pz);
    }
    vLook.set(c.lx, c.ly, c.lz);
    cam.lookAt(vLook);
    if (Math.abs((cam.fov || 50) - c.fov) > 0.05) {
      cam.fov = c.fov;
      cam.updateProjectionMatrix?.();
    }
    cam.updateMatrixWorld?.();

    if (smoke) {
      if (smokeLeft > 0) {
        smokeLeft -= dt;
        smokeTick -= dt;
        if (smokeTick <= 0) {
          smokeTick = 0.04;
          const wide = Math.max(2, ss.spec.span * 0.09);
          for (let s = 0; s < SIDES.length; s++) {
            const side = SIDES[s];
            smoke.puff(p.wx, 0.55, p.wz + side * wide, ss.frame.sign * p.speed * 0.12, 1.4, side * 1.4, 1.5, 4.2, 1.5, 0.65);
          }
        }
      }
      smoke.update(dt * Math.max(0.35, ss.rate), height, cam.fov || 50, env?.night ?? 0);
    }
  }

  function emitDone() {
    if (finishedSent) return;
    finishedSent = true;
    audio?.engine?.('extra-replay', null);
    const res = ss.result();
    if (domHost && card !== false) {
      const f = res.facts;
      hud.showCard({
        stars: res.stars,
        title: tr('extra.replay.title'),
        rows: [
          { label: tr('replay.fact.vs'), value: `${f.vs.toFixed(2)} m/s`, ok: f.vs <= 1.9 },
          { label: tr('replay.fact.offset'), value: `${Math.abs(f.offset).toFixed(1)} m`, ok: Math.abs(f.offset) <= 5 },
          { label: tr('replay.fact.dist'), value: `${f.dist} m`, ok: f.dist >= 250 && f.dist <= 650 },
        ],
        onRetry: doRestart,
        onDone: () => onDone?.(res),
      });
    } else {
      onDone?.(res);
    }
  }

  syncVisuals(0.016, true);
  hud.setHint(tr('extra.replay.intro'), true);

  function update(dt) {
    if (disposed || paused || !Number.isFinite(dt) || dt <= 0) return;
    const stepDt = Math.min(0.1, dt);
    elapsed += stepDt;

    if (!ss.done) {
      let switched = false;
      ss.step(stepDt);
      const events = ss.drain();
      for (let i = 0; i < events.length; i++) {
        const e = events[i];
        if (e.type === 'touchdown') {
          smokeLeft = 0.7;
          audio?.play?.(e.vs > 2.7 ? 'bump' : 'touchdown', { power: e.vs });
        } else if (e.type === 'camera') {
          switched = true;
        } else if (e.type === 'done') {
          emitDone();
        }
      }
      if (ss.playing || switched) syncVisuals(stepDt, switched);
      if (ss.playing) {
        audio?.engine?.('extra-replay', {
          type: ss.recording.type === 'prop' ? 'prop' : 'jet',
          power: clamp(0.25 + (ss.pose.speed / 80) * 0.5, 0.2, 0.75),
          x: ss.pose.wx, z: ss.pose.wz,
        });
      } else {
        audio?.engine?.('extra-replay', null);
      }
      audio?.listener?.(cam.position.x, cam.position.z, cam.position.y);
    }

    hud.setDial('cam', tr(`replay.cam.${ss.activeCam}`), ss.slowMo ? 'warn' : '');
    hud.setDial('spd', `${Math.round(ss.pose.speed / KT)} kt`);
    hud.setDial('rate', ss.slowMo ? tr('replay.badge.slomo') : `${ss.rate.toFixed(1)}×`, ss.slowMo ? 'warn' : '');
    if (elapsed > 3.0 && !ss.done) {
      if (!ss.playing) hud.setHint(tr('replay.hint.watch'), true);
      else hud.setHint(ss.slowMo ? `${tr('replay.badge.slomo')} · ${tr(`replay.cam.${ss.activeCam}`)}` : tr(`replay.cam.${ss.activeCam}`), !ss.slowMo);
    }
  }

  function resize(w, h) {
    height = Math.max(1, h || 1);
    cam.aspect = Math.max(0.3, (w || 1) / height);
    cam.updateProjectionMatrix?.();
  }

  return {
    update,
    resize,
    pause(on) {
      paused = Boolean(on);
      if (paused) audio?.engine?.('extra-replay', null);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      audio?.engine?.('extra-replay', null);
      ctl.dispose();
      hud.dispose();
      planeMesh?.userData?.anim?.dispose?.();
      smoke?.dispose?.();
      scene.remove(root);
    },
    get sim() { return ss; },
  };
}

export default create;
