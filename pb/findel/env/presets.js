/* What the sky and the light look like over the day and in each weather. Plain numbers: env/index.js blends them.
 * Colours are linear light. zenith / horizon / glow (under the sun) / anti (opposite the sun) paint the sky; sun = colour x power of the direct light;
 * sky / ground = soft light from above and below; cloud = [more cover, height of the cumulus, high clouds, share of ripples]; exp = exposure. */
export const HOURS = [
  { h: 0, zenith: [0.006, 0.014, 0.045], horizon: [0.028, 0.052, 0.12], glow: [0.034, 0.058, 0.125], anti: [0.022, 0.044, 0.105], sun: [0.3, 0.42, 0.74], sky: [0.115, 0.175, 0.37], ground: [0.045, 0.05, 0.085], cloud: [0, 1.1, 0.35, 0.2], exp: 1.12, night: 1, haze: 1.1 },
  { h: 4.8, zenith: [0.01, 0.022, 0.07], horizon: [0.045, 0.075, 0.16], glow: [0.08, 0.095, 0.17], anti: [0.034, 0.06, 0.14], sun: [0.28, 0.4, 0.7], sky: [0.14, 0.21, 0.42], ground: [0.055, 0.06, 0.1], cloud: [0, 1.1, 0.5, 0.4], exp: 1.12, night: 1, haze: 1.2 },
  { h: 5.8, zenith: [0.06, 0.13, 0.36], horizon: [0.5, 0.38, 0.5], glow: [1.25, 0.62, 0.36], anti: [0.26, 0.26, 0.46], sun: [0, 0, 0], sky: [0.5, 0.56, 0.92], ground: [0.26, 0.21, 0.24], cloud: [0.01, 1, 0.9, 0.6], exp: 1.12, night: 0.32, haze: 1.5 },
  { h: 6.5, zenith: [0.1, 0.27, 0.62], horizon: [0.88, 0.68, 0.56], glow: [1.55, 0.9, 0.44], anti: [0.55, 0.55, 0.7], sun: [3.5, 2.0, 0.98], sky: [0.66, 0.7, 0.88], ground: [0.38, 0.3, 0.26], cloud: [0.01, 0.95, 0.85, 0.5], exp: 1.06, night: 0, haze: 1.2 },
  { h: 7.8, zenith: [0.09, 0.3, 0.74], horizon: [0.82, 0.76, 0.76], glow: [1.25, 0.95, 0.66], anti: [0.56, 0.62, 0.82], sun: [3.5, 2.5, 1.55], sky: [0.66, 0.8, 1.06], ground: [0.42, 0.37, 0.29], cloud: [0.01, 1.1, 0.6, 0.3], exp: 1.0, night: 0, haze: 1.35 },
  { h: 10, zenith: [0.05, 0.22, 0.64], horizon: [0.5, 0.68, 0.9], glow: [0.72, 0.8, 0.9], anti: [0.4, 0.61, 0.87], sun: [3.7, 3.2, 2.5], sky: [0.66, 0.86, 1.12], ground: [0.42, 0.4, 0.3], cloud: [0.03, 1.4, 0.4, 0.1], exp: 0.9, night: 0, haze: 1 },
  { h: 13.5, zenith: [0.036, 0.18, 0.58], horizon: [0.42, 0.63, 0.87], glow: [0.54, 0.7, 0.88], anti: [0.38, 0.6, 0.86], sun: [3.75, 3.45, 2.95], sky: [0.66, 0.88, 1.16], ground: [0.44, 0.42, 0.31], cloud: [0.06, 1.7, 0.35, 0], exp: 0.86, night: 0, haze: 0.9 },
  { h: 16.8, zenith: [0.06, 0.22, 0.6], horizon: [0.56, 0.68, 0.82], glow: [0.92, 0.82, 0.68], anti: [0.44, 0.61, 0.83], sun: [3.8, 3.0, 2.05], sky: [0.66, 0.82, 1.06], ground: [0.45, 0.4, 0.29], cloud: [0.03, 1.45, 0.5, 0.2], exp: 0.92, night: 0, haze: 1.1 },
  { h: 18.8, zenith: [0.09, 0.22, 0.56], horizon: [0.86, 0.66, 0.54], glow: [1.45, 0.88, 0.42], anti: [0.52, 0.5, 0.68], sun: [3.9, 2.25, 1.0], sky: [0.64, 0.7, 0.98], ground: [0.46, 0.35, 0.26], cloud: [0.02, 1.2, 0.85, 0.6], exp: 1.02, night: 0, haze: 1.4 },
  { h: 20, zenith: [0.1, 0.15, 0.44], horizon: [0.92, 0.45, 0.34], glow: [1.65, 0.7, 0.2], anti: [0.42, 0.3, 0.54], sun: [3.3, 1.25, 0.38], sky: [0.58, 0.54, 0.86], ground: [0.38, 0.26, 0.24], cloud: [0.02, 1.1, 1, 0.75], exp: 1.1, night: 0.06, haze: 1.5 },
  { h: 20.8, zenith: [0.07, 0.1, 0.33], horizon: [0.56, 0.28, 0.34], glow: [1.25, 0.46, 0.2], anti: [0.2, 0.18, 0.42], sun: [0, 0, 0], sky: [0.44, 0.44, 0.82], ground: [0.24, 0.18, 0.22], cloud: [0.01, 1.1, 1, 0.75], exp: 1.14, night: 0.4, haze: 1.3 },
  { h: 21.7, zenith: [0.017, 0.034, 0.12], horizon: [0.095, 0.095, 0.21], glow: [0.27, 0.15, 0.19], anti: [0.045, 0.066, 0.18], sun: [0.24, 0.33, 0.6], sky: [0.18, 0.24, 0.5], ground: [0.075, 0.075, 0.12], cloud: [0, 1.1, 0.6, 0.4], exp: 1.14, night: 0.86, haze: 1.2 },
  { h: 22.6, zenith: [0.006, 0.014, 0.045], horizon: [0.028, 0.052, 0.12], glow: [0.034, 0.058, 0.125], anti: [0.022, 0.044, 0.105], sun: [0.3, 0.42, 0.74], sky: [0.115, 0.175, 0.37], ground: [0.045, 0.05, 0.085], cloud: [0, 1.1, 0.35, 0.2], exp: 1.12, night: 1, haze: 1.1 },
  { h: 24, zenith: [0.006, 0.014, 0.045], horizon: [0.028, 0.052, 0.12], glow: [0.034, 0.058, 0.125], anti: [0.022, 0.044, 0.105], sun: [0.3, 0.42, 0.74], sky: [0.115, 0.175, 0.37], ground: [0.045, 0.05, 0.085], cloud: [0, 1.1, 0.35, 0.2], exp: 1.12, night: 1, haze: 1.1 },
];

/* cover / cumulus = clouds; gray = how much colour the weather takes; dim = what is left of the sun; air = haze per metre; layer = ground fog per metre, layerH its height;
 * shade = cloud shadows on the ground; wind = [knots, degrees off the runway line]; soft = the clouds spread the light around */
export const WEATHERS = {
  sun: { cover: 0.18, cumulus: 0.44, gray: 0, dim: 1, air: 0.000085, layer: 0, layerH: 40, shade: 0.12, wet: 0, snow: 0, rain: 0, flakes: 0, soft: 1, wind: [6, 12], bolts: 0 },
  clouds: { cover: 0.5, cumulus: 0.57, gray: 0.08, dim: 0.96, air: 0.00013, layer: 0, layerH: 40, shade: 0.52, wet: 0, snow: 0, rain: 0, flakes: 0, soft: 1.04, wind: [11, 18], bolts: 0 },
  rain: { cover: 1, cumulus: 0.9, gray: 0.62, dim: 0.3, air: 0.00026, layer: 0.0006, layerH: 60, shade: 0.12, wet: 1, snow: 0, rain: 0.7, flakes: 0, soft: 0.98, wind: [15, 24], bolts: 0 },
  fog: { cover: 0.7, cumulus: 0.5, gray: 0.42, dim: 0.5, air: 0.0002, layer: 0.0085, layerH: 26, shade: 0, wet: 0.35, snow: 0, rain: 0, flakes: 0, soft: 1.12, wind: [3, 8], bolts: 0 },
  snow: { cover: 0.95, cumulus: 0.8, gray: 0.48, dim: 0.5, air: 0.00032, layer: 0.0007, layerH: 60, shade: 0, wet: 0, snow: 1, rain: 0, flakes: 1, soft: 1.0, wind: [9, 20], bolts: 0 },
  storm: { cover: 1, cumulus: 0.98, gray: 0.7, dim: 0.16, air: 0.00036, layer: 0.0009, layerH: 80, shade: 0.2, wet: 1, snow: 0, rain: 1, flakes: 0, soft: 0.78, wind: [27, 28], bolts: 1 },
};
export const WEATHER_IDS = Object.keys(WEATHERS);

const LAT = 49.63 * Math.PI / 180, DECL = 14.5 * Math.PI / 180, SOLAR_NOON = 13.5, RUNWAY_BEARING = 60.2 * Math.PI / 180;
/** Direction to the sun at a clock time (a day in early May: up at 6, down at 20:45), in the airport frame (x = bearing 60.2 degrees, z = 150.2). */
export function sunAt(hour, out) {
  const a = (hour - SOLAR_NOON) / 24 * Math.PI * 2;
  const up = Math.sin(LAT) * Math.sin(DECL) + Math.cos(LAT) * Math.cos(DECL) * Math.cos(a);
  const east = -Math.cos(DECL) * Math.sin(a), north = Math.cos(LAT) * Math.sin(DECL) - Math.sin(LAT) * Math.cos(DECL) * Math.cos(a);
  const s = Math.sin(RUNWAY_BEARING), c = Math.cos(RUNWAY_BEARING);
  return out.set(east * s + north * c, up, east * c - north * s);
}
