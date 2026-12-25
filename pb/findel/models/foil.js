/* Wings, tailplanes and fins: a swept, tapered aerofoil with pieces cut out of the trailing edge that move (flaps, ailerons, rudder). */
import { range, lerp, sub, mix, rgb } from './geo.js';

const thick = (c) => 5 * (.2969 * Math.sqrt(c) - .126 * c - .3516 * c * c + .2843 * c ** 3 - .1036 * c ** 4);
const COVE = rgb(0x4b4f55);

/* frame(t) -> { le:[x,y,z], chord, tc, camber, n:[x,y,z] }, all in model space */
export function foilPoint(frame, t, c, s) { const f = frame(t), k = f.chord * (f.camber * 4 * c * (1 - c) + s * thick(c) * f.tc); return [f.le[0] - f.chord * c + f.n[0] * k, f.le[1] + f.n[1] * k, f.le[2] + f.n[2] * k]; }

export function buildFoil(b, frame, { t0, t1, step, chordSteps = 7, cuts = [], uv, colorUp, colorLow, closeTip = true, part = 0, near = true }) {
  const cs = (from, to) => (near ? [0, .012, .045, .12, .26, .46, .66, .84, 1] : [0, .05, .3, .65, 1]).map((c) => from + (to - from) * c).filter((_, i, a) => i === 0 || i === a.length - 1 || chordSteps > 3 || i % 2 === 0);
  const spans = (a, e) => range(Math.max(1, Math.round((e - a) / step)), a, e), P = (t, c, s) => foilPoint(frame, t, c, s);
  const skin = (a, e, from, to, p) => { for (const s of [1, -1]) b.surf((t, c) => P(t, c, s), spans(a, e), cs(from, to), { out: () => frame((a + e) / 2).n.map((v) => v * s), uv: uv && ((_, t, c) => uv(t, c, s)), color: s > 0 ? colorUp : colorLow, part: p }); };
  const wall = (a, e, c, p, dir, color) => b.surf((t, v) => P(t, c, v), spans(a, e), [-1, 1], { out: [dir, 0, 0], color, part: p });
  let at = t0;
  for (const cut of [...cuts].sort((x, y) => x.t0 - y.t0)) {
    if (cut.t0 > at + .01) skin(at, cut.t0, 0, 1, part);
    skin(cut.t0, cut.t1, 0, cut.c, part); wall(cut.t0, cut.t1, cut.c, part, -1, COVE);
    skin(cut.t0, cut.t1, cut.c, 1, cut.part);
    if (near) {
      wall(cut.t0, cut.t1, cut.c, cut.part, 1, [.75, .76, .78]);
      for (const [t, d] of [[cut.t0, -1], [cut.t1, 1]]) b.surf((c, v) => P(t, c, v), [cut.c, lerp(cut.c, 1, .4), 1], [-1, 1], { out: sub(P(cut.t1, .8, 0), P(cut.t0, .8, 0)).map((v) => v * d), color: [.7, .71, .73], part: cut.part });
    }
    at = cut.t1;
  }
  if (t1 > at + .01) skin(at, t1, 0, 1, part);
  if (closeTip) b.surf((c, v) => P(t1, c, v), cs(0, 1), [-1, 1], { out: sub(P(t1, .5, 0), P(t0, .5, 0)), uv: uv && ((_, c) => uv(t1, c, 1)), color: colorUp, part });
}

export const hinge = (frame, cut, c = cut.c) => { const a = foilPoint(frame, cut.t0, c, -.4), e = foilPoint(frame, cut.t1, c, -.4); return { pivot: mix(a, e, .5), axis: (e[2] < a[2] ? sub(a, e) : sub(e, a)) }; };

/* Main wing including a blended winglet: t runs in metres from the centre line outwards and then up the winglet. */
export function wingFrame(spec, side) {
  const { wing: w, body, winglet, gearX } = spec, at = curve2(w.stations), tip = w.stations.at(-1), bend = winglet ? path(winglet.h, w.dihedral) : null;
  const tEnd = tip[0] + (winglet ? bend.len : 0);
  const frame = (t) => {
    const z = Math.min(t, tip[0]), [X, chord] = at(z), k = z / tip[0], tc = lerp(w.t[0], w.t[1], Math.min(1, k * 1.6));
    let Y = w.y + w.dihedral * z + (w.high ? 0 : .9 * k * k * w.dihedral), out = z, lx = w.X + X, ch = chord, cant = Math.atan(w.dihedral), tk = tc;
    if (t > tip[0]) { const q = t - tip[0], [dz, dy, a] = bend.at(q), r = q / bend.len; out += dz; Y += dy; lx += Math.pow(r, 1.15) * winglet.h * winglet.sweep; ch *= lerp(1, winglet.chord, Math.pow(r, .8)); cant = a; tk = lerp(tc, .075, r); }
    return { le: [gearX - lx, body.cy + Y, out * side], chord: ch, tc: tk, camber: t > tip[0] ? 0 : .016, n: [0, Math.cos(cant), -Math.sin(cant) * side] };
  };
  frame.end = tEnd; frame.tip = tip[0]; return frame;
}
function curve2(st) { return (z) => { let i = 0; while (i < st.length - 2 && z > st[i + 1][0]) i++; const a = st[i], e = st[i + 1], t = (z - a[0]) / (e[0] - a[0]); return [lerp(a[1], e[1], t), lerp(a[2], e[2], t)]; }; }
function path(h, dihedral) {
  const top = 1.38, a0 = Math.atan(dihedral), n = 40, len = h * 1.32, pts = [[0, 0, a0]];
  for (let i = 1; i <= n; i++) { const r = i / n, a = lerp(a0, top, Math.min(1, r / .5) ** 1.2), p = pts[i - 1]; pts.push([p[0] + Math.cos(a) * len / n, p[1] + Math.sin(a) * len / n, a]); }
  return { len, at: (q) => { const f = Math.min(n - 1e-6, q / len * n), i = Math.floor(f); return mix(pts[i], pts[i + 1], f - i); } };
}

export function stabFrame(spec, side) {
  const { stab: s, body, gearX, fin } = spec, half = s.span / 2, y0 = s.tee ? fin.top - .12 : s.y;
  const frame = (t) => ({ le: [gearX - s.X - s.sweep * t, body.cy + y0 + s.dihedral * t, t * side], chord: lerp(s.chord, s.tip, t / half), tc: .1, camber: 0, n: [0, 1, -s.dihedral * side] });
  frame.end = half; return frame;
}

/* Fin: t = height above the fuselage centre line */
export function finFrame(spec) {
  const { fin: f, body, gearX } = spec, y0 = spec.heli ? body.h * .12 : body.h * .3, rise = f.top - y0;
  const frame = (t) => {
    const u = (t - y0) / rise, up = t - body.h * .44, dorsal = f.dorsal * Math.max(0, 1 - Math.max(0, up) / (f.dorsal * .62 || 1)) ** 2.2;
    const lead = f.X + f.sweep * (t - y0), chord = lerp(f.chord, f.tip, u);
    return { le: [gearX - lead + (f.dorsal ? dorsal : 0), body.cy + t, 0], chord: chord + (f.dorsal ? dorsal : 0), tc: .105 * chord / (chord + dorsal * .8 || 1), camber: 0, n: [0, 0, 1] };
  };
  frame.start = y0; frame.end = f.top; return frame;
}

/* Outboard vertical fins for a triple-tail aircraft: oval-tapered foils at the stabilizer tips */
export function outFinFrame(spec, side) {
  const { stab: s, fin: f, body, gearX } = spec, tr = f.triple, half = s.span / 2, z = half * side, yMid = s.y + s.dihedral * half;
  const y0 = yMid + tr.bot, y1 = yMid + tr.top - s.y * .25, span = y1 - y0, le0 = s.X + s.sweep * half - .35;
  const frame = (t) => {
    const u = (t - y0) / span, round = Math.pow(Math.sin(Math.PI * Math.max(.02, Math.min(.98, u))), .42);
    const chord = lerp(tr.tip, tr.chord, round), shift = (tr.chord - chord) * .45 + (u - .5) * .35;
    return { le: [gearX - le0 - shift, body.cy + t, z], chord, tc: .1, camber: 0, n: [0, 0, 1] };
  };
  frame.start = y0; frame.end = y1; return frame;
}
