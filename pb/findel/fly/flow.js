/* Hand-landing, landing-challenge and best-landing ghost controller.
 * Keeps all flying/challenge/ghost transitions in one place with cancellation tokens so back buttons,
 * double taps, mid-challenge aborts, multi-run streaks and day-end hand-offs never get stuck. */
import { CHALLENGES, CHALLENGE_BY_ID, challengeStart, isUnlocked, evaluateChallenge, bestMedals } from './challenges.js';
import { createGhostRecorder, loadGhost, isBetterGhost } from './ghost.js';
import { createFrame } from './frame.js';

export function createFlyFlow({
  fly, ghostView, stage, actors, rig, shots, env, audio, ui,
  fade, onFreeze, onRecordLanding, onChallengeStart, onChallengeDone,
  onPracticeDone, onDayFlyDone, onSaveMedals, onStopEngines,
  storage = globalThis.window?.localStorage ?? null,
}) {
  let flying = null, challengeRun = null, ghostRec = null, ghostFrame = null, ghostKey = null;
  let lastFlySession = null, ghostSaved = false, landingLogged = false, token = 0;

  function readGhost(key) {
    if (!key || !storage) return null;
    try { return loadGhost(storage.getItem(key)); } catch { return null; }
  }
  function writeGhost(key, track) {
    if (!key || !track || !storage) return;
    try { storage.setItem(key, track.serialize()); } catch {}
  }

  function startFly(options, id = null) {
    if (flying) return false;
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
      flying = null; ghostRec = null; ghostFrame = null; ghostKey = null;
      rig.enabled = wasRigEnabled;
      return false;
    }
    return true;
  }

  function endFly({ keepFrozen = false } = {}) {
    token++;
    const wasFlying = Boolean(flying || challengeRun);
    if (flying?.id != null) actors.planes.hidden.delete(flying.id);
    flying = null; challengeRun = null;
    ghostRec = null; ghostFrame = null; ghostKey = null;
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
    if (!flying || fly.stage === 'off') return false;
    fly.update(real);
    const ss = fly.session;
    if (!ss) return true;
    if (ss !== lastFlySession) {
      lastFlySession = ss; ghostSaved = false; landingLogged = false;
      if (ghostRec && ghostFrame) {
        ghostRec.reset({ type: flying.type, dir: flying.dir, challenge: flying.challenge });
        const prev = readGhost(ghostKey);
        ghostView.prepare(prev && prev.dir === flying.dir ? prev : null, ghostFrame);
      }
    }
    if (fly.stage === 'fly') {
      if (ghostRec) ghostRec.push(ss.time, ss.body);
      ghostView.update(ss.time, Boolean(ghostRec), fly.camera);
    } else {
      ghostView.hide();
      if (!ghostSaved && ss.phase === 'stopped') {
        ghostSaved = true;
        const res = ss.result();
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
        onRecordLanding?.(ss.result(), flying.type, flying.airline, { quiet: true });
      }
    }
    return true;
  }

  const offDone = fly.onDone((result) => {
    if (!flying) return;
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
        lastFlySession = null; ghostSaved = false; landingLogged = false;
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
    startFly,
    startChallenge,
    endFly,
    step,
    dispose() { offDone?.(); endFly(); },
  };
}
