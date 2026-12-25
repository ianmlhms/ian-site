/* Findel extra activities catalog & entry point.
 * Exports ACTIVITIES (id, titleKey, introKey, icon, unlockTier, reward, durationSec, presets, create),
 * ACTIVITY_BY_ID, i18n helpers, and createLandingRecorder for wiring to main.js. */
import { EXTRA_TEXTS, makeExtraT, resolveT } from './i18n/index.js';
import { create as createTakeoff, TAKEOFF_CHALLENGES } from './takeoff.js';
import { TAKEOFF_REWARD } from './takeoff-sim.js';
import { create as createPushback, PUSHBACK_PLANES } from './pushback.js';
import { PUSHBACK_REWARD } from './pushback-sim.js';
import { create as createSnow, SNOW_AREAS } from './snow.js';
import { SNOW_REWARD } from './snow-sim.js';
import { create as createMarshaller, MARSHALLER_PRESETS } from './marshaller.js';
import { MARSHALLER_REWARD } from './marshaller-sim.js';
import { create as createHeli, HELI_MISSIONS } from './heli.js';
import { HELI_REWARD } from './heli-sim.js';
import { create as createFuel, FUEL_PLANES } from './fuel.js';
import { FUEL_REWARD } from './fuel-sim.js';
import { create as createReplay, createLandingRecorder, generateDemoLanding, REPLAY_CAMERAS } from './replay.js';

/* Rewards are deliberately small (max 240 pts / 700 € for 3 stars) so extra activities
 * are fun side jobs and NEVER beat playing a normal airport day (~600..4000+ pts, 2500..100000+ €). */
export const ACTIVITIES = Object.freeze([
  Object.freeze({
    id: 'takeoff',
    titleKey: 'extra.takeoff.title',
    introKey: 'extra.takeoff.intro',
    icon: 'takeoff',
    iconIdea: 'Plane climbing steeply off a runway line with two small yellow gates ahead',
    unlockTier: 2,
    reward: TAKEOFF_REWARD,
    durationSec: Object.freeze([45, 90]),
    presetParam: 'challenge',
    presets: TAKEOFF_CHALLENGES,
    create: createTakeoff,
  }),
  Object.freeze({
    id: 'pushback',
    titleKey: 'extra.pushback.title',
    introKey: 'extra.pushback.intro',
    icon: 'push',
    iconIdea: 'Curved pushback arrow with a compact yellow tug silhouette attached to a nose wheel',
    unlockTier: 1,
    reward: PUSHBACK_REWARD,
    durationSec: Object.freeze([40, 90]),
    presetParam: 'preset',
    presets: PUSHBACK_PLANES,
    create: createPushback,
  }),
  Object.freeze({
    id: 'snow',
    titleKey: 'extra.snow.title',
    introKey: 'extra.snow.intro',
    icon: 'snow',
    iconIdea: 'Snowflake above an angled orange plough blade sweeping a clean stripe',
    unlockTier: 3,
    reward: SNOW_REWARD,
    durationSec: Object.freeze([45, 90]),
    presetParam: 'area',
    presets: SNOW_AREAS,
    create: createSnow,
  }),
  Object.freeze({
    id: 'marshaller',
    titleKey: 'extra.marshaller.title',
    introKey: 'extra.marshaller.intro',
    icon: 'staff',
    iconIdea: 'Ground crew silhouette holding two bright glowing orange wands raised overhead',
    unlockTier: 1,
    reward: MARSHALLER_REWARD,
    durationSec: Object.freeze([40, 75]),
    presetParam: 'preset',
    presets: MARSHALLER_PRESETS,
    create: createMarshaller,
  }),
  Object.freeze({
    id: 'heli',
    titleKey: 'extra.heli.title',
    introKey: 'extra.heli.intro',
    icon: 'ev_medPriority',
    iconIdea: 'Rescue helicopter side silhouette hovering over an H landing pad circle',
    unlockTier: 4,
    reward: HELI_REWARD,
    durationSec: Object.freeze([65, 115]),
    presetParam: 'mission',
    presets: HELI_MISSIONS,
    create: createHeli,
  }),
  Object.freeze({
    id: 'fuel',
    titleKey: 'extra.fuel.title',
    introKey: 'extra.fuel.intro',
    icon: 'fuel',
    iconIdea: 'Tanker truck beside a wing with a hose',
    unlockTier: 1,
    reward: FUEL_REWARD,
    durationSec: Object.freeze([20, 40]),
    presetParam: 'preset',
    presets: FUEL_PLANES,
    create: createFuel,
  }),
  Object.freeze({
    id: 'replay',
    titleKey: 'extra.replay.title',
    introKey: 'extra.replay.intro',
    icon: 'camera',
    iconIdea: 'Film clapper / camera lens with a circular replay arrow around a landing plane',
    unlockTier: 1,
    reward: Object.freeze({ points: [0, 0, 0, 0], money: [0, 0, 0, 0] }),
    durationSec: Object.freeze([35, 55]),
    presetParam: null,
    presets: Object.freeze([]),
    create: createReplay,
  }),
]);

export const ACTIVITY_BY_ID = Object.freeze(Object.fromEntries(ACTIVITIES.map((a) => [a.id, a])));

export function createActivity(id, opts) {
  const entry = ACTIVITY_BY_ID[id];
  if (!entry) throw new Error(`Unknown extra activity: ${id}`);
  return entry.create(opts);
}

export {
  EXTRA_TEXTS, makeExtraT, resolveT,
  createTakeoff, createPushback, createSnow, createMarshaller, createHeli, createFuel, createReplay,
  createLandingRecorder, generateDemoLanding, REPLAY_CAMERAS,
};
