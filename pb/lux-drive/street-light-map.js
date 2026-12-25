/* The light of the street lamps as a small map around the camera, painted on the CPU: how much warm light falls on a place (R) and
 * how high the foot of its lamps stands (G, relative to a base).  Every material reads it once (light-glsl.js streetLight), so the
 * lamps light the road, the house fronts, the trees and the cars alike.  Pure (no THREE): the view uploads it. */
export const LIGHT_MAP = Object.freeze({ size: 192, texel: 2.4, radiusTall: 18, radiusSmall: 13.5, gain: 0.95, heightMargin: 6 });

/** A place on the texel grid, so the map does not shimmer when it moves with the camera. */
export const snapToTexel = (v) => Math.round(v / LIGHT_MAP.texel) * LIGHT_MAP.texel;

/**
 * lamps: { x, y, z (the foot, moved under the head), tall } of the lamps near the camera; (cx, cz) the snapped centre; base: the height G counts from.
 * light / weight / foot: Float32Array(size * size), overwritten.  After it light = 0..1 and foot = the height of the lamps over base.
 */
export function paintLightMap(lamps, cx, cz, base, light, weight, foot) {
  const { size, texel, radiusTall, radiusSmall, gain, heightMargin } = LIGHT_MAP;
  light.fill(0); weight.fill(0); foot.fill(0);
  const x0 = cx - (size * texel) / 2, z0 = cz - (size * texel) / 2;
  for (const lamp of lamps) {
    const r = lamp.tall ? radiusTall : radiusSmall, reach = r + heightMargin;                 // (the height reaches further than the light: no torn edge when the texture is smoothed)
    const i0 = Math.max(0, Math.ceil((lamp.x - reach - x0) / texel - 0.5)), i1 = Math.min(size - 1, Math.floor((lamp.x + reach - x0) / texel - 0.5));
    const j0 = Math.max(0, Math.ceil((lamp.z - reach - z0) / texel - 0.5)), j1 = Math.min(size - 1, Math.floor((lamp.z + reach - z0) / texel - 0.5));
    for (let j = j0; j <= j1; j++) {
      const dz = z0 + (j + 0.5) * texel - lamp.z;
      for (let i = i0; i <= i1; i++) {
        const dx = x0 + (i + 0.5) * texel - lamp.x, d2 = dx * dx + dz * dz;
        if (d2 > reach * reach) continue;
        const k = j * size + i, w = 1 / (4 + d2);
        weight[k] += w; foot[k] += w * (lamp.y - base);
        const f = 1 - d2 / (r * r);
        if (f > 0) light[k] += f * f * f;
      }
    }
  }
  for (let k = 0; k < light.length; k++) {
    if (weight[k] > 0) foot[k] /= weight[k];
    light[k] = 1 - Math.exp(-gain * light[k]);
  }
}
