/* Hand-landing, landing-challenge, best-landing ghost and landing-replay controller.
 * Keeps all flying/challenge/ghost/replay transitions in one place with cancellation tokens so back buttons,
 * double taps, mid-challenge aborts, multi-run streaks and day-end hand-offs never get stuck. */
import { CHALLENGES, CHALLENGE_BY_ID, challengeStart, isUnlocked, evaluateChallenge, bestMedals } from './challenges.js';
import { createGhostRecorder, loadGhost, isBetterGhost } from './ghost.js';
import { createFrame } from './frame.js';
import { createLandingRecorder } from '../extra/replay-sim.js';
import { translate } from '../i18n/index.js';

export function createFlyFlow({
  THREE = globalThis.window?.THREE ?? null,
  fly, ghostView, stage, actors, rig, shots, env, audio, ui,
  world = null, models = null, host = null, lang = null,
  fade, onFreeze, onRecordLanding, onChallengeStart, onChallengeDone,
  onPracticeDone, onDayFlyDone, onSaveMedals, onStopEngines,
  storage = globalThis.window?.localStorage ?? null,
  loadReplay = () => import('../extra/replay.js'),
  loadExtraI18n = () => import('../extra/i18n/index.js'),
}) {
  let flying = null, challengeRun = null, ghostRec = null, ghostFrame = null, ghostKey = null;
  let landingRec = null, lastLandingRec = null;
  let lastFlySession = null, ghostSaved = false, landingLogged = false, token = 0;
  let replayActive = null, replayToken = 0, cardInjected = null, watchBtnOff = null;

  function readGhost(key) {
    if (!key || !storage) return null;
    try { return loadGhost(storage.getItem(key)); } catch { return null; }
  }
  function writeGhost(key, track) {
    if (!key || !track || !storage) return;
    try { storage.setItem(key, track.serialize()); } catch {}
  }

  function langCode() {
    const code = typeof lang === 'string' ? lang : lang?.get?.() ?? globalThis.window?.SiteLang?.get?.();
    return code === 'en' ? 'en' : 'lb';
  }

  function closeReplay({ silent = false } = {}) {
    replayToken++;
    if (!replayActive) return;
    const cur = replayActive;
    replayActive = null;
    cur.keyOff?.();
    cur.backOff?.();
    try { cur.instance?.dispose?.(); } catch (e) { console.warn('[findel] replay dispose error', e); }
    cur.hostEl?.remove?.();
    for (const [obj, vis] of cur.hiddenObjs) obj.visible = vis;
    if (!silent && flying) {
      stage.view = fly.camera;
      fly.hud.hidden = false;
      audio?.ambience?.(env);
      fly.hud.querySelector?.('.primary, [data-f="ok"]')?.focus?.({ preventScroll: true });
    }
  }

  async function openReplay() {
    if (replayActive || !lastLandingRec || lastLandingRec.count < 2 || !THREE) return false;
    const myReplayToken = ++replayToken;
    const myToken = token;
    const [repMod, i18nMod] = await Promise.all([loadReplay(), loadExtraI18n()]);
    if (myReplayToken !== replayToken || myToken !== token || !flying || fly.stage !== 'card') return false;

    const code = langCode();
    const tr = (key, vars) => {
      const mainVal = translate(code, key, vars);
      if (mainVal && mainVal !== key) return mainVal;
      return i18nMod.makeExtraT(code)(key, vars);
    };

    const hiddenObjs = [];
    for (const o of stage.scene.children) {
      const isFlyObj = o.name === 'fly' || (!o.userData?.anim && o.rotation?.order === 'YZX' && o !== ghostView?.mesh && o !== world?.group);
      if (isFlyObj) {
        hiddenObjs.push([o, o.visible]);
        o.visible = false;
      }
    }

    const w = Math.max(1, stage.size.w || 1024);
    const h = Math.max(1, stage.size.h || 768);
    const cam = new THREE.PerspectiveCamera(50, w / h, 1, 25000);
    const parentEl = host || fly.hud?.parentElement || null;
    const hostEl = typeof document !== 'undefined' && parentEl
      ? (() => { const d = document.createElement('div'); d.className = 'fi-extra-host'; parentEl.appendChild(d); return d; })()
      : null;

    fly.hud.hidden = true;
    stage.view = cam;
    audio?.engine?.('fly', null);

    const instance = repMod.create({
      THREE,
      scene: stage.scene,
      camera: cam,
      world,
      models,
      input: hostEl,
      audio,
      t: tr,
      seed: 1,
      recording: lastLandingRec,
      quality: stage.quality,
      env,
      card: false,
      onDone: () => closeReplay(),
    });
    instance.resize(w, h);

    let backOff = null;
    if (hostEl && typeof document !== 'undefined') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fx-btn fi-extra-back';
      btn.textContent = `← ${tr('extra.back')}`;
      const onBack = (e) => { e.stopPropagation(); audio?.play?.('back'); closeReplay(); };
      btn.addEventListener('click', onBack);
      const bar = hostEl.querySelector('.fx-bar');
      if (bar) bar.insertBefore(btn, bar.firstChild);
      else hostEl.appendChild(btn);
      backOff = () => btn.removeEventListener('click', onBack);
    }

    let keyOff = null;
    if (typeof window !== 'undefined' && window.addEventListener) {
      const onKey = (e) => {
        if (e.key === 'Escape' && !e.repeat) {
          e.preventDefault();
          e.stopImmediatePropagation?.();
          audio?.play?.('back');
          closeReplay();
        }
      };
      window.addEventListener('keydown', onKey, true);
      keyOff = () => window.removeEventListener('keydown', onKey, true);
    }

    replayActive = { instance, hostEl, hiddenObjs, lastW: w, lastH: h, backOff, keyOff };
    return true;
  }

  function injectWatchAgain() {
    if (!fly.hud || !lastLandingRec || lastLandingRec.count < 2 || !THREE) return;
    const footer = fly.hud.querySelector?.('.ff-card footer');
    if (!footer || typeof footer.insertBefore !== 'function' || footer === cardInjected || footer.querySelector?.('[data-f="watchAgain"]')) return;
    if (fly.session?.result?.()?.landed === false) return;
    cardInjected = footer;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'fi-b big';
    btn.dataset.f = 'watchAgain';
    btn.textContent = translate(langCode(), 'landing.watchAgain');
    const onWatch = (e) => {
      e.stopPropagation();
      audio?.play?.('tap');
      openReplay();
    };
    btn.addEventListener('click', onWatch);
    watchBtnOff?.();
    watchBtnOff = () => btn.removeEventListener('click', onWatch);
    footer.insertBefore(btn, footer.firstChild);
  }

  function startFly(options, id = null) {
    if (flying) return false;
    closeReplay({ silent: true });
    const myToken = ++token;
    shots.cancel(); ui.eventSheet(null); onStopEngines?.();
    const isPractice = id == null, chId = challengeRun ? challengeRun.ch.id : null;
    flying = {
      id, practice: isPractice,
      type: options.type || 'narrow', airline: options.airline || 'gutland',
      dir: options.dir || '24', challenge: chId,
    };
    ghostKey = isPractice ? (chId ? `findel_ghost_v1:ch:${chId}` : `findel_ghost_v1:free:${flying.type}:${flying.dir}`) : null;
    ghostRec = isPractice ? createGhostRecorder({ type: flying.type, dir: flying.dir, challenge: chId }) : null;
    ghostFrame = isPractice ? createFrame(flying.dir) : null;
    landingRec = createLandingRecorder({ type: flying.type, airline: flying.airline, dir: flying.dir });
    lastLandingRec = null; cardInjected = null;
    lastFlySession = null; ghostSaved = false; landingLogged = false; ghostView.hide();
    const wasRigEnabled = rig.enabled;
    rig.enabled = false; ui.wantIcons([]);
    const started = fade(() => {
      if (myToken !== token || !flying) return;
      ui.screen('none'); ui.tutorial(null);
      if (id != null) actors.planes.hidden.add(id);
      else actors.clear();
      fly.hud.hidden = false;
      fly.start({ wind: { dir: env.windDir, kt: env.windKt }, ...options });
      stage.view = fly.camera;
    });
    if (started === false) {
      flying = null; ghostRec = null; ghostFrame = null; ghostKey = null; landingRec = null;
      rig.enabled = wasRigEnabled;
      return false;
    }
    return true;
  }

  function endFly({ keepFrozen = false } = {}) {
    token++;
    closeReplay({ silent: true });
    watchBtnOff?.(); watchBtnOff = null;
    const wasFlying = Boolean(flying || challengeRun);
    if (flying?.id != null) actors.planes.hidden.delete(flying.id);
    flying = null; challengeRun = null;
    ghostRec = null; ghostFrame = null; ghostKey = null; landingRec = null; cardInjected = null;
    lastFlySession = null; ghostSaved = false; landingLogged = false;
    ghostView.hide();
    if (wasFlying || fly.stage !== 'off') {
      fly.abort();
      fly.hud.hidden = true;
      stage.view = null;
      audio.engine('fly', null);
      if (!keepFrozen) onFreeze?.(false);
      audio.ambience(env);
    } else if (!keepFrozen) {
      onFreeze?.(false);
    }
  }

  function startChallenge(id, medals) {
    if (flying || challengeRun) return false;
    const ch = CHALLENGE_BY_ID[id];
    if (!ch || !isUnlocked(ch, medals)) return false;
    challengeRun = { ch, leg: 0, results: [], prevBest: medals[ch.id] || 0, medals: { ...medals } };
    onChallengeStart?.(ch);
    const opts = challengeStart(ch, 0);
    opts.practice = false;
    const ok = startFly(opts, null);
    if (!ok) { challengeRun = null; onFreeze?.(false); }
    return ok;
  }

  function step(real) {
    if (replayActive) {
      const w = Math.max(1, stage.size.w || 1), h = Math.max(1, stage.size.h || 1);
      if (w !== replayActive.lastW || h !== replayActive.lastH) {
        replayActive.lastW = w; replayActive.lastH = h;
        replayActive.instance.resize(w, h);
      }
      replayActive.instance.update(real);
      return true;
    }
    if (!flying || fly.stage === 'off') return false;
    fly.update(real);
    const ss = fly.session;
    if (!ss) return true;
    if (ss !== lastFlySession) {
      lastFlySession = ss; ghostSaved = false; landingLogged = false; cardInjected = null; lastLandingRec = null;
      landingRec?.reset({ type: flying.type, airline: flying.airline, dir: flying.dir });
      if (ghostRec && ghostFrame) {
        ghostRec.reset({ type: flying.type, dir: flying.dir, challenge: flying.challenge });
        const prev = readGhost(ghostKey);
        ghostView.prepare(prev && prev.dir === flying.dir ? prev : null, ghostFrame);
      }
    }
    if (fly.stage === 'fly') {
      landingRec?.record(ss.time, ss.body);
      if (ghostRec) ghostRec.push(ss.time, ss.body);
      ghostView.update(ss.time, Boolean(ghostRec), fly.camera);
    } else {
      ghostView.hide();
      if (!ghostSaved && ss.phase === 'stopped') {
        ghostSaved = true;
        const res = ss.result();
        if (landingRec) {
          landingRec.record(ss.time, ss.body, true);
          lastLandingRec = landingRec.snapshot(res);
        }
        if (ghostRec) {
          ghostRec.push(ss.time, ss.body, true);
          const prev = readGhost(ghostKey);
          if (isBetterGhost(res, prev)) {
            const track = ghostRec.finish(res);
            if (track) writeGhost(ghostKey, track);
          }
        }
        if (!landingLogged) {
          landingLogged = true;
          onRecordLanding?.(res, flying.type, flying.airline, { quiet: true });
        }
      } else if (!landingLogged && ss.phase === 'gone') {
        landingLogged = true;
        const res = ss.result();
        if (landingRec) {
          landingRec.record(ss.time, ss.body, true);
          lastLandingRec = landingRec.snapshot(res);
        }
        onRecordLanding?.(res, flying.type, flying.airline, { quiet: true });
      }
      if (fly.stage === 'card') injectWatchAgain();
    }
    return true;
  }

  const offDone = fly.onDone((result) => {
    if (!flying) return;
    closeReplay({ silent: true });
    const myToken = token;
    const { id, practice, type, airline } = flying;
    if (!landingLogged) {
      landingLogged = true;
      onRecordLanding?.(result, type, airline, { quiet: true });
    }
    if (challengeRun) {
      const { ch, results, prevBest } = challengeRun;
      results.push(result);
      if (result.landed && result.stars >= 1 && results.length < ch.runs) {
        challengeRun.leg++;
        const nextOpts = challengeStart(ch, challengeRun.leg);
        nextOpts.practice = false;
        ui.toast('challengeLeg', { a: results.length + 1, b: ch.runs });
        lastFlySession = null; ghostSaved = false; landingLogged = false; cardInjected = null;
        fly.start(nextOpts);
        return;
      }
      const ev = evaluateChallenge(ch, ch.runs > 1 ? results : result);
      const nextMedals = ev.passed ? onSaveMedals?.(ch.id, ev.medals, bestMedals) : null;
      const medalsNow = nextMedals || challengeRun.medals || {};
      const next = CHALLENGES.find((c) => c.order === ch.order + 1);
      const nextChallenge = next && isUnlocked(next, medalsNow) ? next : null;
      const newBest = ev.medals > prevBest;
      challengeRun = null;
      fade(() => {
        if (myToken !== token) return;
        endFly();
        onChallengeDone?.({ ch, ev, result, results, newBest, nextChallenge });
      }, { supersede: true });
      return;
    }
    fade(() => {
      if (myToken !== token) return;
      endFly();
      if (practice) { onPracticeDone?.(); return; }
      onDayFlyDone?.(id, result);
    }, { supersede: true });
  });

  return {
    get flying() { return flying; },
    get challengeRun() { return challengeRun; },
    get replaying() { return Boolean(replayActive); },
    get lastLandingRecording() { return lastLandingRec; },
    openReplay,
    closeReplay,
    startFly,
    startChallenge,
    endFly,
    step,
    dispose() { offDone?.(); endFly(); },
  };
}
