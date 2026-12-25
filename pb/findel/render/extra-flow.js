/* Extra activities lifecycle controller:
 *   - Lazy-loads pb/findel/extra/index.js only when the Activities tab opens or an activity starts.
 *   - Owns a dedicated PerspectiveCamera so the main airport rig camera is never disturbed.
 *   - Grants differential rewards only when a player beats their previous best stars (zero farming).
 *   - Cleans up scene objects, DOM hosts, listeners, and engine audio on finish, leave, or dispose. */
import { EXTRA_ACTIVITIES, EXTRA_ACTIVITY_BY_ID } from '../extra/catalog.js';
import { newCareer } from '../sim/career.js';
import { translate } from '../i18n/index.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createExtraFlow({
  THREE, stage, world, models, env, audio, ui, host, lang,
  getCareer, setCareer, saveCareer, getLastRecording,
  onFreeze, onEnter, onExit,
  loadModule = () => import('../extra/index.js'),
  loadI18n = () => import('../extra/i18n/index.js'),
}) {
  let modPromise = null;
  let i18nPromise = null;
  let active = null;
  let lastResult = null;
  let token = 0;
  let seedSeq = 1;

  function preload() {
    if (!modPromise) modPromise = loadModule().catch((e) => { modPromise = null; throw e; });
    if (!i18nPromise) i18nPromise = loadI18n().catch((e) => { i18nPromise = null; throw e; });
    return Promise.all([modPromise, i18nPromise]);
  }

  function resolvePreset(entry, preset) {
    if (!entry.presets.length) return { id: 'default', titleKey: entry.titleKey };
    if (typeof preset === 'number' && Number.isFinite(preset)) {
      return entry.presets[clamp(Math.floor(preset), 0, entry.presets.length - 1)];
    }
    if (typeof preset === 'string') {
      return entry.presets.find((p) => p.id === preset) || entry.presets[0];
    }
    return entry.presets[0];
  }

  function nextOptionFor(entry, presetObj, tier) {
    if (entry.presets.length) {
      const idx = entry.presets.findIndex((p) => p.id === presetObj.id);
      if (idx >= 0 && idx + 1 < entry.presets.length) {
        const nextP = entry.presets[idx + 1];
        return { id: entry.id, preset: nextP.id, label: nextP.titleKey };
      }
    }
    const actIdx = EXTRA_ACTIVITIES.findIndex((a) => a.id === entry.id);
    for (let i = actIdx + 1; i < EXTRA_ACTIVITIES.length; i++) {
      const nextA = EXTRA_ACTIVITIES[i];
      if (tier >= nextA.unlockTier) {
        return { id: nextA.id, preset: nextA.presets[0]?.id ?? 'default', label: nextA.titleKey };
      }
    }
    return null;
  }

  function cleanup() {
    if (!active) return;
    const cur = active;
    active = null;
    cur.onKeyOff?.();
    cur.visOff?.();
    cur.leaveOff?.();
    try { cur.instance?.dispose?.(); } catch (e) { console.warn('[findel] extra dispose error', e); }
    cur.hostEl?.remove?.();
    stage.view = null;
    if (cur.frozeEnv) {
      onFreeze?.(false);
    }
    audio?.ambience?.(env);
  }

  function leave() {
    const job = active?.job;
    token++;
    cleanup();
    if (job) { job.done(null); return; }
    lastResult = null;
    onExit?.({ openTab: 'activities' });
  }

  function cancel() {
    token++;
    cleanup();
    lastResult = null;
  }

  function applyReward(entry, presetId, stars) {
    let career = getCareer();
    const prevStars = career?.extras?.[entry.id]?.[presetId] ?? 0;
    let earnedPoints = 0;
    let earnedMoney = 0;
    if (stars > prevStars) {
      const pts = entry.reward.points;
      const mon = entry.reward.money;
      earnedPoints = Math.max(0, (pts[stars] || 0) - (pts[prevStars] || 0));
      earnedMoney = Math.max(0, (mon[stars] || 0) - (mon[prevStars] || 0));
      if (!career) career = newCareer();
      const prevAct = career.extras?.[entry.id] || {};
      career = {
        ...career,
        money: career.money + earnedMoney,
        tb: career.tb + earnedMoney,
        extras: { ...(career.extras || {}), [entry.id]: { ...prevAct, [presetId]: stars } },
      };
      setCareer(career);
      saveCareer();
    }
    const bestStars = Math.max(prevStars, stars);
    return { career, prevStars, bestStars, earnedPoints, earnedMoney };
  }

  function handleDone(res) {
    if (!active || active.finished) return;
    active.finished = true;
    const { entry, presetObj, job } = active;
    if (job) { cleanup(); job.done(res); return; }
    const stars = clamp(Math.floor(res?.stars ?? 0), 0, 3);
    const points = Math.max(0, Math.round(Number(res?.points) || 0));
    const { career, prevStars, bestStars, earnedPoints, earnedMoney } = applyReward(entry, presetObj.id, stars);
    const tier = career?.tier ?? 1;
    const nextOption = nextOptionFor(entry, presetObj, tier);
    lastResult = {
      id: entry.id,
      preset: presetObj.id,
      stars,
      points,
      prevStars,
      bestStars,
      earnedPoints,
      earnedMoney,
      facts: res?.facts ?? {},
    };
    cleanup();
    onExit?.({ screen: 'none' });
    ui.screen('extraResult', {
      activity: entry,
      preset: presetObj,
      presetId: presetObj.id,
      result: res,
      stars,
      points,
      prevStars,
      bestStars,
      earnedPoints,
      earnedMoney,
      nextOption,
      career,
      tier,
    });
  }

  /** job = { preset, done(result | null) }: a hand job inside a running day. No rewards, no screens; the caller keeps the day. */
  async function start(id, preset = null, job = null) {
    const entry = EXTRA_ACTIVITY_BY_ID[id];
    if (!entry) return false;
    const myToken = ++token;
    cleanup();
    lastResult = null;
    if (!job) onEnter?.();
    ui.screen('none');
    ui.tutorial(null);
    ui.eventSheet(null);
    ui.wantIcons([]);

    const [mod, i18nMod] = await preload();
    if (myToken !== token) return false;

    const presetObj = job ? job.preset : resolvePreset(entry, preset);
    const tFn = (key, vars) => {
      const code = lang?.get?.() === 'en' ? 'en' : 'lb';
      const mainVal = translate(code, key, vars);
      if (mainVal && mainVal !== key) return mainVal;
      return i18nMod.makeExtraT(code)(key, vars);
    };

    const w = Math.max(1, stage.size.w || 1024);
    const h = Math.max(1, stage.size.h || 768);
    const cam = new THREE.PerspectiveCamera(52, w / h, 1, 25000);
    stage.view = cam;

    let frozeEnv = false;
    if (id === 'takeoff') {
      const ch = entry.presets.find((p) => p.id === presetObj.id);
      if (ch) {
        const simMod = await import('../extra/takeoff-sim.js');
        if (myToken !== token) { stage.view = null; return false; }
        const fullCh = simMod.TAKEOFF_CHALLENGES.find((c) => c.id === presetObj.id);
        if (fullCh?.env) {
          frozeEnv = true;
          onFreeze?.(true);
          env?.set?.({ ...fullCh.env, instant: true });
          audio?.ambience?.(env);
        }
      }
    }

    const hostEl = typeof document !== 'undefined' && host
      ? (() => { const d = document.createElement('div'); d.className = 'fi-extra-host'; host.appendChild(d); return d; })()
      : null;

    const presetOpt = entry.presetParam ? { [entry.presetParam]: job ? job.preset : presetObj.id } : {};
    if (id === 'replay') {
      const rec = getLastRecording?.();
      if (rec) presetOpt.recording = rec;
    }

    const seed = ((getCareer()?.seed ?? 2412) + seedSeq++ * 31) | 0;
    const instance = mod.createActivity(id, {
      THREE,
      scene: stage.scene,
      camera: cam,
      world,
      models,
      input: hostEl,
      audio,
      t: tFn,
      seed,
      onDone: handleDone,
      quality: stage.quality,
      env,
      card: false,
      ...presetOpt,
    });
    instance.resize(w, h);

    let leaveOff = null;
    if (hostEl && typeof document !== 'undefined') {
      const leaveBtn = document.createElement('button');
      leaveBtn.type = 'button';
      leaveBtn.className = 'fx-btn fi-extra-back';
      leaveBtn.textContent = `← ${tFn(job ? 'hand.leave' : 'extra.back')}`;
      const onLeave = (e) => { e.stopPropagation(); audio?.play?.('back'); leave(); };
      leaveBtn.addEventListener('click', onLeave);
      const bar = hostEl.querySelector('.fx-bar');
      if (bar) bar.insertBefore(leaveBtn, bar.firstChild);
      else hostEl.appendChild(leaveBtn);
      leaveOff = () => leaveBtn.removeEventListener('click', onLeave);
    }

    let onKeyOff = null;
    if (typeof window !== 'undefined' && window.addEventListener) {
      const onKey = (e) => {
        if (e.key === 'Escape' && !e.repeat) {
          e.preventDefault();
          e.stopImmediatePropagation?.();
          audio?.play?.('back');
          leave();
        }
      };
      window.addEventListener('keydown', onKey, true);
      onKeyOff = () => window.removeEventListener('keydown', onKey, true);
    }

    let visOff = null;
    if (typeof document !== 'undefined' && document.addEventListener) {
      const onVis = () => active?.instance?.pause(document.hidden || active.paused);
      document.addEventListener('visibilitychange', onVis);
      visOff = () => document.removeEventListener('visibilitychange', onVis);
    }

    active = {
      id,
      job,
      entry,
      presetObj,
      instance,
      hostEl,
      cam,
      frozeEnv,
      paused: false,
      finished: false,
      lastW: w,
      lastH: h,
      leaveOff,
      onKeyOff,
      visOff,
    };
    return true;
  }

  function step(real) {
    if (!active || active.paused || active.finished) return false;
    const w = Math.max(1, stage.size.w || 1);
    const h = Math.max(1, stage.size.h || 1);
    if (w !== active.lastW || h !== active.lastH) {
      active.lastW = w;
      active.lastH = h;
      active.instance.resize(w, h);
    }
    active.instance.update(real);
    return true;
  }

  function pause(on) {
    if (!active) return;
    active.paused = Boolean(on);
    active.instance.pause(active.paused);
  }

  function finish() {
    if (!active) return lastResult;
    const sim = active.instance.sim;
    const res = sim?.done && typeof sim.result === 'function'
      ? sim.result()
      : { stars: 3, points: active.entry.reward.points[3] || 0, facts: sim?.result?.()?.facts ?? {} };
    handleDone(res);
    return lastResult;
  }

  function state() {
    if (!active) {
      return {
        active: false,
        id: lastResult?.id ?? null,
        preset: lastResult?.preset ?? null,
        paused: false,
        done: Boolean(lastResult),
        result: lastResult,
      };
    }
    return {
      active: true,
      id: active.id,
      preset: active.presetObj.id,
      paused: active.paused,
      done: Boolean(active.instance.sim?.done),
      result: active.instance.sim?.result?.() ?? null,
    };
  }

  return {
    get active() { return Boolean(active); },
    get sim() { return active?.instance.sim ?? null; },
    get current() { return active ? { id: active.id, preset: active.presetObj.id } : null; },
    preload,
    start,
    step,
    pause,
    finish,
    leave,
    cancel,
    state,
    dispose() { token++; cleanup(); },
  };
}
