/* A service can raise one incident. The clock and motion come from the simulation. */
(function () {
  'use strict';
  const TS = window.TS = window.TS || {};
  const KINDS = ['alarm', 'medical', 'door', 'obstruction'];
  const CASES = Object.freeze({
    alarmNear: { best: 'platform', prompt: 'decisionAlarmNear', reason: 'decisionReasonAlarmNear' },
    alarmClear: { best: 'stop', prompt: 'decisionAlarmClear', reason: 'decisionReasonAlarmClear' },
    medical: { best: 'platform', prompt: 'decisionMedical', reason: 'decisionReasonMedical' },
    door: { best: 'stop', prompt: 'decisionDoor', reason: 'decisionReasonDoor' },
    obstruction: { best: 'stop', prompt: 'decisionObstruction', reason: 'decisionReasonObstruction' },
  });
  const CHOICES = ['stop', 'platform', 'timeout'];
  const MAX_TIME = 24 * 3600;
  const MAX_LOCATION = 1000000;
  const CHOICE_SECONDS = 12;
  const CRAWL_KMH = 45;

  function plan(seed, eligible, start, end) {
    if (!eligible || !Number.isFinite(seed) || !(end - start > 1000)) return null;
    // One Mulberry32 draw using the service seed, independent of the physics stream.
    let bits = (seed | 0) + 0x6d2b79f5;
    bits = Math.imul(bits ^ (bits >>> 15), bits | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    const draw = (bits ^ (bits >>> 14)) >>> 0;
    if (draw % 3 !== 0) return null;
    return {
      kind: KINDS[(draw >>> 8) % KINDS.length],
      at: Math.round(start + (end - start) * (0.18 + ((draw >>> 16) % 31) / 100)),
      seconds: CHOICE_SECONDS,
    };
  }

  function branchPosition(s, speed, brake, trackEnd) {
    // Include time to react, brake build-up and a downhill allowance.
    const decel = Math.max(0.25, (brake || 0.9) - 0.4);
    const distance = Math.max(45, 12 + 5 * speed + speed ** 2 / (2 * decel));
    return distance <= 300 && s + distance < trackEnd ? s + distance : null;
  }

  function encounter(incident, context) {
    if (!incident || incident.variant || context.s < incident.at || context.t < 35 ||
        context.speed < 3 || !context.doorsClosed || context.reverse || context.emergency) return incident;
    const platformNear = context.platform >= 0 && context.distance > 0 && context.distance <= 650 && context.accessible;
    let variant = incident.kind;
    if (incident.kind === 'alarm') {
      if (context.exposed && !platformNear) return incident;
      variant = context.exposed ? 'alarmNear' : 'alarmClear';
    } else if (incident.kind === 'medical' && !platformNear) return incident;
    else if (incident.kind === 'obstruction' && !Number.isFinite(context.branchAt)) return incident;
    return {
      ...incident, variant, platform: platformNear ? context.platform : -1,
      deadline: context.t + incident.seconds,
      ...(variant === 'obstruction' ? { branchAt: context.branchAt } : {}),
    };
  }

  function answer(incident, choice, now) {
    if (!incident?.variant || incident.choice || !CHOICES.includes(choice)) return incident;
    const actualChoice = now >= incident.deadline ? 'timeout' : choice;
    if (actualChoice === 'timeout' && now < incident.deadline) return incident;
    const correct = CASES[incident.variant].best === actualChoice;
    return {
      ...incident, choice: actualChoice, correct,
      action: correct && actualChoice === 'platform' ? 'platform' : 'stop',
      penalty: correct ? 0 : 55,
    };
  }

  function advance(incident, context) {
    if (!incident?.action || incident.complete) return incident;
    if (incident.releaseAt !== undefined) {
      return context.t >= incident.releaseAt ? { ...incident, complete: true } : incident;
    }
    const atRest = context.speed < 0.1;
    if (incident.action === 'stop' && atRest) {
      return { ...incident, releaseAt: context.t + (incident.correct ? 8 : 18) };
    }
    if (incident.action === 'platform') {
      if (context.platformHere === incident.platform && atRest) return { ...incident, releaseAt: context.t + 8 };
      if (context.passedPlatform) return { ...incident, action: 'stop', penalty: 55, platformMissed: true };
    }
    return incident;
  }

  function brakeLimit(incident, speed) {
    if (!incident?.action || incident.complete) return null;
    if (incident.action === 'stop' || incident.releaseAt !== undefined) {
      return incident.kind === 'obstruction' && incident.releaseAt === undefined ? -7 : -5;
    }
    if (speed * 3.6 > CRAWL_KMH) return -2;
    return null;
  }

  const within = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
  function restore(raw) {
    if (!raw || !KINDS.includes(raw.kind) || !within(raw.at, 0, MAX_LOCATION) || !within(raw.seconds, 3, 30)) return null;
    const value = { kind: raw.kind, at: raw.at, seconds: raw.seconds };
    if (!raw.variant) return value;
    const variants = raw.kind === 'alarm' ? ['alarmNear', 'alarmClear'] : [raw.kind];
    if (!variants.includes(raw.variant) || !within(raw.deadline, 0, MAX_TIME) ||
        !Number.isInteger(raw.platform) || !within(raw.platform, -1, 200) ||
        (CASES[raw.variant].best === 'platform' && raw.platform < 0)) return null;
    Object.assign(value, { variant: raw.variant, platform: raw.platform, deadline: raw.deadline });
    if (value.variant === 'obstruction' && within(raw.branchAt, raw.at, MAX_LOCATION)) value.branchAt = raw.branchAt;
    if (!raw.choice) return value;
    if (!CHOICES.includes(raw.choice)) return null;
    const correct = CASES[value.variant].best === raw.choice;
    const platformMissed = correct && raw.choice === 'platform' && raw.platformMissed === true;
    Object.assign(value, {
      choice: raw.choice, correct,
      action: correct && raw.choice === 'platform' && !platformMissed ? 'platform' : 'stop',
      penalty: correct && !platformMissed ? 0 : 55,
    });
    if (platformMissed) value.platformMissed = true;
    if (within(raw.releaseAt, 0, MAX_TIME)) value.releaseAt = raw.releaseAt;
    if (raw.complete && value.releaseAt !== undefined) value.complete = true;
    return value;
  }

  TS.decisions = Object.freeze({ plan, encounter, answer, advance, brakeLimit, branchPosition, restore, CASES });
})();
