/* Findel, fly part: numbers of the runway approach and of every aircraft type. Pure data, SI units, angles in radians. */
export const DEG = Math.PI / 180;
export const G = 9.81;
export const KT = 0.514444;
export const FT = 0.3048;

/* Runway in the approach frame: s = metres past the threshold, c = metres right of the centre line, y = metres up. */
export const APPROACH = Object.freeze({
  slope: Math.tan(3 * DEG),
  aim: 340,             // the glide path meets the ground here (white blocks and PAPI)
  zone: [250, 650],     // touchdown zone that earns a star
  halfWidth: 30,
  length: 3870,         // landing distance from the threshold to the far end
});

/* One star each: what a player can read on the card. Hard = no star at all. */
export const SCORE = Object.freeze({ softVs: 1.9, centre: 5, hardVs: 3.4 });

export const FLAP_STEPS = Object.freeze([0, 0.35, 0.7, 1]);

/* vref approach speed m/s | alpha nose-to-air angle at vref with full flaps | span m | eye: cockpit eye height above ground
 * pitchW/rollW: how fast the plane follows the stick (1/s) | rollMax rad/s | thrust in g | spool s | flareH m | gust: how much air moves it */
const type = (o) => Object.freeze({ gearTime: 4, tailPitch: 10 * DEG, ...o });
export const FLY_TYPES = Object.freeze({
  prop:      type({ vref: 56, alpha: 4.0 * DEG, span: 27, len: 27, eye: 3.4, pitchW: 2.9, rollW: 3.4, rollMax: 0.62, thrust: 0.34, spool: 0.7, drag: 0.150, flareH: 8,  gust: 1.25, brake: 3.3, tailPitch: 8 * DEG }),
  regio:     type({ vref: 63, alpha: 5.0 * DEG, span: 27, len: 31, eye: 3.6, pitchW: 2.6, rollW: 3.0, rollMax: 0.55, thrust: 0.32, spool: 1.4, drag: 0.130, flareH: 9,  gust: 1.10, brake: 3.3 }),
  narrow:    type({ vref: 68, alpha: 5.0 * DEG, span: 36, len: 38, eye: 4.8, pitchW: 2.2, rollW: 2.5, rollMax: 0.45, thrust: 0.30, spool: 1.7, drag: 0.125, flareH: 10, gust: 0.95, brake: 3.4 }),
  narrowL:   type({ vref: 70, alpha: 5.0 * DEG, span: 36, len: 44, eye: 4.8, pitchW: 2.0, rollW: 2.4, rollMax: 0.42, thrust: 0.29, spool: 1.8, drag: 0.125, flareH: 11, gust: 0.90, brake: 3.4, tailPitch: 8.5 * DEG }),
  wide:      type({ vref: 71, alpha: 5.5 * DEG, span: 60, len: 63, eye: 7.6, pitchW: 1.95, rollW: 1.9, rollMax: 0.33, thrust: 0.27, spool: 2.3, drag: 0.115, flareH: 13, gust: 0.75, brake: 3.4 }),
  freighter: type({ vref: 74, alpha: 5.5 * DEG, span: 60, len: 64, eye: 7.6, pitchW: 1.92, rollW: 1.7, rollMax: 0.29, thrust: 0.26, spool: 2.5, drag: 0.115, flareH: 14, gust: 0.68, brake: 3.4 }),
  jumbo:     type({ vref: 76, alpha: 5.5 * DEG, span: 68, len: 73, eye: 10.5, pitchW: 1.88, rollW: 1.5, rollMax: 0.25, thrust: 0.25, spool: 2.8, drag: 0.115, flareH: 15.5, gust: 0.60, brake: 3.4, gearTime: 5 }),
});

export const flyType = (id) => FLY_TYPES[id] || FLY_TYPES.narrow;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** Height of the ideal path at s; flattens a little over the runway instead of diving into it. */
export const pathY = (s) => Math.max(0, (APPROACH.aim - s) * APPROACH.slope);

/** Small seeded generator (mulberry32): same seed, same wind. */
export function seeded(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
