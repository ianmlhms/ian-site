/* Lightweight metadata catalog for Findel extra activities (no 3D/THREE/fly imports).
 * Used at boot by save.js and ui/screens.js so the 6 activity modules load dynamically only when needed. */

export const EXTRA_ACTIVITIES = Object.freeze([
  Object.freeze({
    id: 'takeoff',
    titleKey: 'extra.takeoff.title',
    introKey: 'extra.takeoff.intro',
    icon: 'takeoff',
    unlockTier: 2,
    reward: Object.freeze({ points: Object.freeze([0, 90, 160, 240]), money: Object.freeze([0, 250, 450, 700]) }),
    durationSec: Object.freeze([45, 90]),
    presetParam: 'challenge',
    presets: Object.freeze([
      Object.freeze({ id: 'propCalm', titleKey: 'takeoff.ch.propCalm', type: 'prop', dir: '24', difficulty: 'easy' }),
      Object.freeze({ id: 'regioBreeze', titleKey: 'takeoff.ch.regioBreeze', type: 'regio', dir: '06', difficulty: 'easy' }),
      Object.freeze({ id: 'narrowCross', titleKey: 'takeoff.ch.narrowCross', type: 'narrow', dir: '24', difficulty: 'easy' }),
      Object.freeze({ id: 'wideGust', titleKey: 'takeoff.ch.wideGust', type: 'wide', dir: '24', difficulty: 'easy' }),
      Object.freeze({ id: 'freighterDusk', titleKey: 'takeoff.ch.freighterDusk', type: 'freighter', dir: '06', difficulty: 'hard' }),
      Object.freeze({ id: 'jumboNight', titleKey: 'takeoff.ch.jumboNight', type: 'jumbo', dir: '24', difficulty: 'hard' }),
    ]),
  }),
  Object.freeze({
    id: 'pushback',
    titleKey: 'extra.pushback.title',
    introKey: 'extra.pushback.intro',
    icon: 'push',
    unlockTier: 1,
    reward: Object.freeze({ points: Object.freeze([0, 80, 145, 210]), money: Object.freeze([0, 220, 400, 620]) }),
    durationSec: Object.freeze([40, 90]),
    presetParam: 'preset',
    presets: Object.freeze([
      Object.freeze({ id: 'prop', titleKey: 'pushback.plane.prop', type: 'prop', standId: 'V10' }),
      Object.freeze({ id: 'narrow', titleKey: 'pushback.plane.narrow', type: 'narrow', standId: 'A8' }),
      Object.freeze({ id: 'wide', titleKey: 'pushback.plane.wide', type: 'wide', standId: 'G05' }),
      Object.freeze({ id: 'jumbo', titleKey: 'pushback.plane.jumbo', type: 'jumbo', standId: 'Z4' }),
    ]),
  }),
  Object.freeze({
    id: 'snow',
    titleKey: 'extra.snow.title',
    introKey: 'extra.snow.intro',
    icon: 'snow',
    unlockTier: 3,
    reward: Object.freeze({ points: Object.freeze([0, 85, 150, 220]), money: Object.freeze([0, 220, 420, 640]) }),
    durationSec: Object.freeze([45, 90]),
    presetParam: 'area',
    presets: Object.freeze([
      Object.freeze({ id: 'apron1', titleKey: 'snow.area.apron1', ploughs: 1 }),
      Object.freeze({ id: 'runway2', titleKey: 'snow.area.runway2', ploughs: 2 }),
      Object.freeze({ id: 'runway3', titleKey: 'snow.area.runway3', ploughs: 3 }),
    ]),
  }),
  Object.freeze({
    id: 'marshaller',
    titleKey: 'extra.marshaller.title',
    introKey: 'extra.marshaller.intro',
    icon: 'staff',
    unlockTier: 1,
    reward: Object.freeze({ points: Object.freeze([0, 80, 145, 210]), money: Object.freeze([0, 200, 380, 580]) }),
    durationSec: Object.freeze([40, 75]),
    presetParam: 'preset',
    presets: Object.freeze([
      Object.freeze({ id: 'prop', titleKey: 'marshaller.preset.prop', type: 'prop', standId: 'V10' }),
      Object.freeze({ id: 'narrow', titleKey: 'marshaller.preset.narrow', type: 'narrow', standId: 'A8' }),
      Object.freeze({ id: 'wide', titleKey: 'marshaller.preset.wide', type: 'wide', standId: 'G05' }),
      Object.freeze({ id: 'jumbo', titleKey: 'marshaller.preset.jumbo', type: 'jumbo', standId: 'Z4' }),
    ]),
  }),
  Object.freeze({
    id: 'heli',
    titleKey: 'extra.heli.title',
    introKey: 'extra.heli.intro',
    icon: 'ev_medPriority',
    unlockTier: 4,
    reward: Object.freeze({ points: Object.freeze([0, 90, 165, 240]), money: Object.freeze([0, 240, 440, 680]) }),
    durationSec: Object.freeze([65, 115]),
    presetParam: 'mission',
    presets: Object.freeze([
      Object.freeze({ id: 'meadow', titleKey: 'heli.mission.meadow', kind: 'meadow' }),
      Object.freeze({ id: 'hospital', titleKey: 'heli.mission.hospital', kind: 'hospital' }),
      Object.freeze({ id: 'hill', titleKey: 'heli.mission.hill', kind: 'meadow' }),
    ]),
  }),
  Object.freeze({
    id: 'fuel',
    titleKey: 'extra.fuel.title',
    introKey: 'extra.fuel.intro',
    icon: 'fuel',
    unlockTier: 1,
    reward: Object.freeze({ points: Object.freeze([0, 80, 145, 210]), money: Object.freeze([0, 200, 380, 580]) }),
    durationSec: Object.freeze([20, 40]),
    presetParam: 'preset',
    presets: Object.freeze([
      Object.freeze({ id: 'prop', titleKey: 'pushback.plane.prop', type: 'prop', standId: 'V10' }),
      Object.freeze({ id: 'narrow', titleKey: 'pushback.plane.narrow', type: 'narrow', standId: 'A8' }),
      Object.freeze({ id: 'wide', titleKey: 'pushback.plane.wide', type: 'wide', standId: 'G05' }),
      Object.freeze({ id: 'jumbo', titleKey: 'pushback.plane.jumbo', type: 'jumbo', standId: 'Z4' }),
    ]),
  }),
  Object.freeze({
    id: 'replay',
    titleKey: 'extra.replay.title',
    introKey: 'extra.replay.intro',
    icon: 'camera',
    unlockTier: 1,
    reward: Object.freeze({ points: Object.freeze([0, 0, 0, 0]), money: Object.freeze([0, 0, 0, 0]) }),
    durationSec: Object.freeze([35, 55]),
    presetParam: null,
    presets: Object.freeze([]),
  }),
]);

export const EXTRA_ACTIVITY_BY_ID = Object.freeze(Object.fromEntries(EXTRA_ACTIVITIES.map((a) => [a.id, a])));

export function validPresetsFor(id) {
  const act = EXTRA_ACTIVITY_BY_ID[id];
  if (!act) return [];
  return act.presets.length ? act.presets.map((p) => p.id) : ['default'];
}
