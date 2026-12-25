/* Shell runtime helpers extracted from main.js: projected want pins, plane engine audio sync,
 * post-dayEnd climb-out drift, and applying adaptive quality profiles to shadow maps / world / actors / fly. */

import { GOAL_BY_ID, applyGoals } from '../sim/goals.js';
import { ENDLESS_GOALS, ENDLESS_GOAL_BY_ID, applyEndlessGoals } from '../sim/endless.js';
import { reduceLanding, mergeGoals } from '../ui/logbook-data.js';

/** Apply an adaptive quality profile from render/scaler.js across sun shadows, world, actors and fly. */
export function applyQualityProfile(profile, { stage, env, world, actors, fly }) {
  if (!profile) return;
  const sun = env.sun, sm = stage.renderer.shadowMap;
  if (sun && sm) {
    const sz = profile.shadowSize || 0;
    sun.castShadow = sz > 0;
    sm.enabled = sz > 0;
    if (sz > 0 && sun.shadow && (sun.shadow.mapSize.x !== sz || sun.shadow.mapSize.y !== sz)) {
      sun.shadow.mapSize.set(sz, sz);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    } else if (sz === 0 && sun.shadow?.map) {
      sun.shadow.map.dispose(); sun.shadow.map = null;
    }
    stage.invalidateShadows();
  }
  world.quality(profile.worldQuality);
  actors.setProfile(profile);
  fly.setProfile(profile);
}

/** Zero-allocation projector that turns sim wants + world events into screen-space pins for ui.wantIcons(). */
export function createPinProjector({ pick, actors, ui, describe = () => {} }) {
  const pins = [], pinPool = [], spot = {};
  return {
    update(state, eventForPlane) {
      pins.length = 0;
      for (const p of state.planes) {
        const want = p.ask ? null : p.want;            // a question is asked on the card, not over the plane
        if (!want && !p.hand) continue;
        const a = actors.planes.get(p.id); if (!a) continue;
        const pin = pinPool[pins.length] || (pinPool[pins.length] = {});
        pick.project(a.x, a.y + 7, a.z, spot);
        const ev = p.want === 'fix' ? eventForPlane(p.id) : null;
        pin.id = p.id; pin.sx = spot.sx; pin.sy = spot.sy; pin.behind = spot.behind;
        pin.want = want; pin.patience = p.patience; pin.canFly = p.canFly;
        pin.eventKind = ev ? ev.kind : null; pin.optional = ev ? !!ev.optional : false;
        pin.hand = p.hand; pin.handLeft = p.handLeft ?? 1; pin.airline = p.airline; pin.guest = p.guest;
        describe(pin, p, state);
        pins.push(pin);
      }
      for (const e of state.events) {
        if (e.plane != null || e.solving) continue;
        const pin = pinPool[pins.length] || (pinPool[pins.length] = {});
        pick.project(e.x, e.place === 'terrace' ? 12 : e.place === 'terminal' ? 10 : 3, e.z, spot);
        pin.id = `event:${e.id}`; pin.sx = spot.sx; pin.sy = spot.sy; pin.behind = spot.behind;
        pin.want = 'fix'; pin.patience = e.left / e.total; pin.canFly = false;
        pin.eventKind = e.kind; pin.optional = !!e.optional;
        pin.hand = pin.airline = null; pin.guest = pin.skip = false;
        pins.push(pin);
      }
      ui.wantIcons(pins);
    },
    clear() {
      if (!pins.length) return;
      pins.length = 0;
      ui.wantIcons(pins);
    },
  };
}

/** Zero-allocation engine audio tracker: releases voices immediately when planes stop, disappear or scenes change. */
export function createEngineAudio({ audio, stage }) {
  const active = new Set();
  const msg = { type: 'jet', power: 0, x: 0, z: 0 };
  function stopAll() {
    for (const id of active) audio.engine(id, null);
    active.clear();
  }
  function update(state, liveSource) {
    const c = stage.camera.position;
    audio.listener(c.x, c.z, c.y);
    if (!state || !liveSource) { stopAll(); return; }
    let seen = 0;
    for (const p of state.planes) {
      if (p.engines > 0.03) {
        msg.type = p.type === 'prop' || p.type === 'oldie' || p.type === 'heli' ? 'prop' : 'jet';
        msg.power = p.engines; msg.x = p.x; msg.z = p.z;
        audio.engine(p.id, msg);
        active.add(p.id);
        seen++;
      } else if (active.delete(p.id)) {
        audio.engine(p.id, null);
      }
    }
    if (seen < active.size) {
      for (const id of active) {
        if (!state.planes.some((p) => p.id === id && p.engines > 0.03)) {
          audio.engine(id, null);
          active.delete(id);
        }
      }
    }
  }
  return { update, stopAll };
}

/** After dayEnd stops the sim, let any still-climbing plane drift smoothly out of sight. */
export function flyOut(p, dt) {
  const flat = p.speed * dt * Math.cos(p.pitch);
  p.x += Math.cos(p.h) * flat;
  p.z += Math.sin(p.h) * flat;
  p.y += p.speed * dt * Math.sin(p.pitch);
  if (p.y > 1500) { p.phase = 'gone'; p.engines = 0; }
}

/** Manages goal unlock rewards, staggered toasts (quietly queued while flying) and logbook landing updates. */
export function createGoalTracker({ ui, goals, testing, getCareer, setCareer, getLogbook, setLogbook, saveCareer, storeLogbook }) {
  const timers = [], pending = [];
  function clearTimers() { while (timers.length) clearTimeout(timers.pop()); }
  function announce(ids) {
    ids.forEach((id, i) => {
      const money = GOAL_BY_ID[id]?.reward?.money ?? ENDLESS_GOAL_BY_ID[id]?.reward?.money ?? 0;
      const fire = () => ui.toast('goal', { id, amount: money });
      if (testing || i === 0) fire(); else timers.push(setTimeout(fire, i * 1400));
    });
  }
  function flush() { if (pending.length) announce(pending.splice(0, pending.length)); }
  function unlock(dayReport = null, { quiet = false } = {}) {
    const career = getCareer(), logbook = getLogbook();
    if (!career) return [];
    const cView = { ...career, landings: Math.max(career.landings || 0, logbook.landings.n || 0) };
    const bestStar = Math.max(dayReport?.bestLanding || 0, logbook.landings.best?.stars || 0);
    const rView = dayReport ? { ...dayReport, bestLanding: bestStar } : (bestStar > 0 ? { bestLanding: bestStar } : null);
    const res = applyGoals(cView, rView);
    let updated = { ...career, money: res.career.money, tb: res.career.tb, goals: res.career.goals };
    let unlocked = [...res.unlocked];
    if (updated.tier >= 6) {
      const er = applyEndlessGoals(updated, rView);
      if (er.unlocked.length) {
        updated = er.career;
        unlocked.push(...er.unlocked);
      }
    }
    if (!unlocked.length) return [];
    setCareer(updated);
    saveCareer();
    const nextLog = mergeGoals(logbook, unlocked);
    const goalList = updated.tier >= 6 || updated.endless?.goals?.length ? [...goals, ...ENDLESS_GOALS] : goals;
    setLogbook(nextLog); storeLogbook(nextLog); ui.setLogbook(nextLog, goalList);
    if (quiet) pending.push(...unlocked); else announce(unlocked);
    return unlocked;
  }
  function recordLanding(result, type, airline, { quiet = false } = {}) {
    if (!result) return;
    const nextLog = reduceLanding(getLogbook(), result, { type, airline });
    setLogbook(nextLog); storeLogbook(nextLog); ui.setLogbook(nextLog, goals);
    unlock(null, { quiet });
  }
  return { unlock, recordLanding, flush, clearTimers };
}
