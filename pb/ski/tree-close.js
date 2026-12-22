/* The trees right beside the skier (Mëttel and Héich only): every bough is its own drooping, folded frond. The fragment shader cuts the
 * needle twigs (or, for a winter larch, the bare twigs) out of it, so no straight polygon edge is left when a branch fills the screen. Pure arrays, same vertex layout as the
 * other trees plus aFrond: x = across the bough (-1..1, 0 = its ridge), y = metres along it (< 0 = solid: trunk and the dark core). */
const BOUGH = [[0.07, 0.4], [0.32, 0.86], [0.6, 1], [0.84, 0.54], [1, 0.02]];      // [share of the length, share of the half width]
const SPEC = {          // f = 0 at the lowest tier, 1 at the top; reach, half (width) and sag as in the loop below
  fir: { seed: 23, tiers: 12, base: 1.42, top: 9.55, tip: 9.9, core: 0.86, reach: (f) => 2.42 * (1 - f) ** 0.88 + 0.34, boughs: (f) => (f < 0.3 ? 8 : f < 0.65 ? 7 : 6), half: 0.3, sag: (f) => 0.34 + 0.28 * f, load: 0.86 },
  larch: { seed: 11, tiers: 13, base: 1.75, top: 10.3, tip: 10.9, core: 0, reach: (f) => 1.75 * (1 - f) ** 0.8 + 0.28, boughs: (f) => (f < 0.6 ? 5 : 4), half: 0.3, sag: (f) => 0.06 - 0.12 * f, load: 0.66 },
};

/** kind 'fir' | 'larch'; colours: the two alternating tier tints and the bark. */
export function closeTree(kind, { seeded, tints, bark }) {
  const spec = SPEC[kind], rnd = seeded(spec.seed), pos = [], nrm = [], col = [], frond = [];
  const add = (p, n, c, load, u, v) => {
    const l = Math.hypot(...n) || 1;
    pos.push(...p); nrm.push(n[0] / l, n[1] / l, n[2] / l); col.push(c[0], c[1], c[2], load); frond.push(u, v);
  };
  const cone = (y0, y1, r0, r1, sides, c) => {
    for (let i = 0; i < sides; i++) {
      const a = i / sides * Math.PI * 2, b = (i + 1) / sides * Math.PI * 2;
      const P = (t, r, y) => [Math.cos(t) * r, y, Math.sin(t) * r];
      for (const [t, r, y] of [[a, r0, y0], [a, r1, y1], [b, r1, y1], [a, r0, y0], [b, r1, y1], [b, r0, y0]]) add(P(t, r, y), [Math.cos(t), 0.15, Math.sin(t)], c, 0, 0, -1);
    }
  };
  cone(-0.3, spec.tip, 0.2, 0.02, 6, bark);
  if (spec.core) cone(1.75, 8.6, spec.core, 0.05, 6, tints[0].map((x) => x * 0.6));                        // the dark inside of the crown: no daylight between the boughs
  for (let k = 0; k <= spec.tiers; k++) {
    const f = k / spec.tiers, y = spec.base + (spec.top - spec.base) * f ** 0.93, reach = spec.reach(f);
    const n = spec.boughs(f), turn = k * 1.13;
    for (let i = 0; i < n; i++) {
      const a = turn + (i + (rnd() - 0.5) * 0.5) / n * Math.PI * 2, L = reach * (0.8 + 0.36 * rnd());
      const half = L * (spec.half + 0.08 * rnd()) + 0.1, sag = L * (spec.sag(f) + 0.2 * rnd()), up = L * 0.1 * rnd();
      const y0 = y + 0.5 * (1 - f) + (rnd() - 0.5) * 0.36, tint = 0.86 + 0.3 * rnd(), load = spec.load + 0.24 * rnd();
      const ca = Math.cos(a), sa = Math.sin(a), base = tints[k % 2];
      const ring = BOUGH.map(([t, w], j) => {
        const c = base.map((x) => x * tint * (0.62 + 0.5 * t)), h = y0 - sag * t ** 1.45 + up * t ** 5 + (j % 4 ? (rnd() - 0.3) * half * 0.3 : 0), ww = half * w;       // uneven lumps along the ridge
        const slope = (sag * 1.45 * t ** 0.45 - up * 5 * t ** 4) / L, top = load * [0.52, 1, 0.98, 0.84, 0.3][j];
        return [-1, 0, 1].map((u) => ({
          p: [ca * t * L - sa * u * ww, h - Math.abs(u) * ww * 0.5, sa * t * L + ca * u * ww],
          n: [ca * slope - sa * u * 0.95, 1, sa * slope + ca * u * 0.95], c, load: u ? top * 0.42 : top, u, v: t * L,
        }));
      });
      // wound so that the snowy side is the front face
      for (let j = 0; j < 4; j++) for (let s = 0; s < 2; s++) {
        const p = ring[j][s], q = ring[j][s + 1], r = ring[j + 1][s], t = ring[j + 1][s + 1];
        for (const v of [p, q, r, q, t, r]) add(v.p, v.n, v.c, v.load, v.u, v.v);
      }
    }
  }
  return { pos, nrm, col, frond };
}
/** GLSL: how much of a pixel the needles cover (vFrond, metres per pixel from the derivatives, so far boughs melt into a soft edge). */
export const FROND_GLSL = `
      varying vec2 vFrond;
      // x = needles covering this pixel, y = 1 on a twig, 0 in the gap beside it
      vec2 frond(vec4 rough){
        if (vFrond.y < 0.0) return vec2(1.0, 0.5);
        float u = abs(vFrond.x);
        float q = vFrond.y - u * 0.3 + (vFrond.x > 0.0 ? 0.058 : 0.0) + rough.a * 0.035;
        float px = fwidth(vFrond.y) + fwidth(u) * 0.3;
        float twig = abs(fract(q / 0.125) - 0.5) * 2.0, needle = abs(fract(q / 0.027 + u * 3.0) - 0.5) * 2.0;
        twig = mix(twig, 0.5, clamp(px * 13.0 - 0.3, 0.0, 1.0)); needle = mix(needle, 0.5, clamp(px * 55.0 - 0.3, 0.0, 1.0));
        twig = twig * twig * (3.0 - 2.0 * twig);
        float reach = 0.42 + 0.38 * twig + 0.12 * needle + rough.g * 0.36;
        #if FROND == 2
          // bare larch: a stem, thin twigs that lean forward and short knobs on them, never thinner than about a pixel
          float line = abs(fract(q / 0.21) - 0.5), wide = 0.085 * (1.15 - u) + 0.05 * needle, soft = max(px / 0.21, 0.004);
          float bare = max(smoothstep(wide + soft, wide - soft, line) * step(u, 0.78 + rough.g * 0.6), smoothstep(0.11, 0.05, u));
          return vec2(max(bare, 0.42 * smoothstep(0.1, 0.4, soft) * step(u, 0.8)), 0.6 + 0.4 * needle);
        #endif
        return vec2(clamp((reach - u) / max(fwidth(u), 1e-4) + 0.5, 0.0, 1.0), clamp(twig * 0.7 + needle * 0.3, 0.0, 1.0));
      }`;
