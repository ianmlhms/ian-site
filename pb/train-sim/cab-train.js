/* Lokféierer: the driver's cabs of the trains (TS.cabTrain). One console kit, a layout per type (cab-desks.js), all measures relative to the driver's eye:
   x right, y up, z backwards (forward = -z), metres.
   The console is a loft along a plan line: dashboard hood, instrument face (flat facets that turn towards the driver), desk, rounded edge, footwell.
   build() returns the rig that the runtime in cab.js drives (screens, needle, lever, lamps, hover, picking). */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});
  const T = THREE;
  const { DEG, LEVER_MIN, LEVER_MAX, NOTCH_EB, HOVER_TINT, HOVER_EMISSIVE, PALS, clamp, num, makeCanvas, canvasTexture, dialScale } = TS.cabKit;
  const { Bag, grid, circle, rrect, turned, tube, quad, shadow, softTexture, grainTexture, reflectionTexture, sideViewTexture, makeAtlas, KEY_OF, drawDmi, drawTrainPage, STRIP_TEXTS, SOFT_KEYS } = TS.cabParts;
  const STYLES = TS.cabDesks;

  const EYE_ABOVE_FLOOR = 1.22;
  const EYE_BEHIND_FACE = 1.15;
  const DESK_Y = -0.4;                  // desk top below the eye
  const LIP_Y = -0.13;                  // edge of the dashboard hood: any lower and it hides the instruments
  const GRAIN_PER_M = 2.2;
  const SIDE_VIEW_M = 5;                // metres of line-side per turn of the side window picture
  const LEVER_PIVOT = 0.16;             // the lever turns this far below its notch plate
  const GATE_PAD = 0.055, EB_STEP = 1.7;
  const NIGHT = {
    matte0: new T.Color('#1b1c1f'), matte1: new T.Color('#3b3f49'), metal0: new T.Color('#15171a'), metal1: new T.Color('#2a2f38'), print0: new T.Color('#2c2c2c'), print1: new T.Color('#8a8880'),
  };
  const LAMP_COLORS = { traction: '#3fe07a', brake: '#ffb52e', eb: '#ff4030', head: '#4aa0ff', door: '#f2f6ff', wiper: '#4ad0ff', parking: '#ff4030', blank: '#c9c4b0' };

  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------------------------------------------------------------- plan lines ([x, z] corner points, from left to right) */
  function offsetPath(pts, d) {   // mitred parallel line, d > 0 = towards the driver
    const nrm = pts.slice(1).map((b, i) => { const a = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
    return pts.map((p, i) => {
      const a = nrm[Math.max(0, i - 1)], b = nrm[Math.min(nrm.length - 1, i)], mx = a[0] + b[0], mz = a[1] + b[1], k = (2 * d) / (mx * mx + mz * mz);
      return [p[0] + mx * k, p[1] + mz * k];
    });
  }
  function roundPath(pts, r, cs) {   // the corners rounded: always the same number of points for the same number of corners
    const out = [pts[0]];
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], p = pts[i], b = pts[i + 1], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
      const ta = Math.min(r, la * 0.46) / la, tb = Math.min(r, lb * 0.46) / lb, A = [lerp(p[0], a[0], ta), lerp(p[1], a[1], ta)], B = [lerp(p[0], b[0], tb), lerp(p[1], b[1], tb)];
      for (let j = 0; j <= cs; j++) { const t = j / cs, u = 1 - t; out.push([u * u * A[0] + 2 * u * t * p[0] + t * t * B[0], u * u * A[1] + 2 * u * t * p[1] + t * t * B[1]]); }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  function build(cfg, quality, fr) {
    const isLow = quality === 'low', isHigh = quality === 'high';
    const S = STYLES[fr.type], C = S.colors;
    const seg = isLow ? 1 : 3;                                   // corner segments of small rounded parts
    const round = (n) => (isLow ? Math.max(8, Math.round(n * 0.6)) : n);
    const own = { geos: [], mats: [], texs: [] };
    const geo = (g) => { own.geos.push(g); return g; }, mat = (m) => { own.mats.push(m); return m; }, tex = (t) => { own.texs.push(t); return t; };

    /* ---- where the driver sits */
    const zF = -fr.frontL / 2, floorY = -EYE_ABOVE_FLOOR;
    const eye = new T.Vector3(S.eyeX || 0, fr.floor + EYE_ABOVE_FLOOR, zF + Math.max(1.55, fr.rake * (fr.floor + 0.84 - fr.yb) + 0.12 + EYE_BEHIND_FACE));
    const glassZ = (y) => zF + fr.rake * (y + eye.y - fr.yb) - eye.z;   // the raked windscreen plane at height y
    const win = { x0: -fr.windHW - eye.x, x1: fr.windHW - eye.x, y0: fr.windY0 - eye.y, y1: fr.windY1 - eye.y };
    const wallAt = (z) => lerp((fr.W / 2) * fr.capSx - 0.05, fr.W / 2 - 0.1, clamp((z - (zF - eye.z)) / Math.max(0.6, fr.noseLen), 0, 1));   // half width of the lining behind the nose
    const wallL = (z) => -wallAt(z) - eye.x, wallR = (z) => wallAt(z) - eye.x;

    /* ---- materials */
    const soft = tex(softTexture()), grain = tex(grainTexture(isLow ? 128 : 256)); grain.repeat.set(GRAIN_PER_M, GRAIN_PER_M);
    const reflect = isLow ? null : tex(reflectionTexture());
    /* the glow of a surface follows its painted colour (vertex colour, occlusion, print), so the shadows stay dark at night */
    const paintedGlow = (m) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;'); }; m.customProgramCacheKey = () => 'cab-painted'; return m; };
    const std = (o) => paintedGlow(mat(new T.MeshStandardMaterial({ vertexColors: true, emissive: '#ffffff', envMap: reflect, ...o })));
    const matMatte = std({ map: grain, roughness: S.gloss || 0.62, metalness: 0, envMapIntensity: 0.55 });
    const matMetal = std({ map: grain, roughness: 0.36, metalness: isLow ? 0.25 : 0.8, envMapIntensity: 1.5 });
    const scale = dialScale(num(cfg.maxKmh, 140));
    const aniso = isLow ? 1 : 4;
    const stepsOf = (n) => (n === NOTCH_EB ? LEVER_MAX - NOTCH_EB - 1 + EB_STEP : LEVER_MAX - n), uOf = (n) => GATE_PAD + (1 - 2 * GATE_PAD) * (stepsOf(n) / stepsOf(NOTCH_EB));   // notch -> 0 (far end of the plate) .. 1 (near end)
    const pal = PALS[S.pal || 'modern'];
    const atlas = makeAtlas(isLow ? 512 : 1024, { scale, old: !!S.old, gateU: uOf, slotLeft: S.lever.labels === 'right', plate: S.plate, pal }, aniso);
    tex(atlas.texture);
    const matPrint = std({ map: atlas.texture, roughness: 0.7, envMap: null, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const matGlow = mat(new T.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    const matShadow = mat(new T.MeshBasicMaterial({ map: soft, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    const matSpill = mat(new T.MeshBasicMaterial({ map: soft, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, blending: T.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    const matSide = mat(new T.MeshBasicMaterial({ map: tex(sideViewTexture()), vertexColors: true }));

    const group = new T.Group(); group.name = 'cab';
    const interior = new T.Group(); interior.name = 'cabInterior'; interior.position.copy(eye); group.add(interior);
    const bags = { matte: new Bag(), metal: new Bag(), print: new Bag(), glow: new Bag(), shadow: new Bag(true), spill: new Bag(), lamps: new Bag(), side: new Bag() };

    /* ---- frames */
    const at = (M, x, y, z, rot) => { const m = M.clone().multiply(new T.Matrix4().makeTranslation(x, y, z || 0)); return rot ? m.multiply(new T.Matrix4().makeRotationZ(rot)) : m; };
    const basis = (X, Y, Z, o) => new T.Matrix4().makeBasis(X, Y, Z).setPosition(o);
    const vec = (x, y, z) => new T.Vector3(x, y, z);
    const deskM = basis(vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0), vec(0, DESK_Y, 0));   // desk panel: x, distance ahead of the driver
    const faceShade = [];                                        // [bag, from, to, frame]: parts of the instrument face, darkened under the hood afterwards

    /* ---- the console */
    const lean = S.lean || 0.1, over = S.over || 0.05, lipY = LIP_Y;
    const cs = isLow ? 4 : 8, R = S.radius || 0.07;
    const foot = S.foot, topPath = offsetPath(foot, -lean), lipPath = offsetPath(foot, -lean + over);
    const facets = foot.slice(1).map((b, i) => {
      const a = foot[i], A = topPath[i], B = topPath[i + 1], o = vec((a[0] + b[0]) / 2, DESK_Y, (a[1] + b[1]) / 2), X = vec(b[0] - a[0], 0, b[1] - a[1]), w = X.length(); X.normalize();
      const up = vec((A[0] + B[0]) / 2, lipY - 0.012, (A[1] + B[1]) / 2).sub(o); up.addScaledVector(X, -up.dot(X));
      const h = up.length(); up.normalize();
      return { M: basis(X, up, X.clone().cross(up), o), w, h };
    });
    const faceH = facets[0].h;
    {
      const ring = (path, y, r) => roundPath(path, r == null ? R : r, cs).map((p) => [p[0], typeof y === 'function' ? y(p) : y, p[1]]);
      const last = foot.length - 1, gz = glassZ(lipY) + 0.05;
      const G = S.back || foot.map((p, i) => {   // the line where the hood meets the windscreen and the walls
        if (i === 0) return [wallL(p[1]) - 0.01, p[1] - 0.02];
        if (i === last) return [wallR(p[1]) + 0.01, p[1] - 0.02];
        if (i === 1 || i === last - 1) return [(i === 1 ? wallL(gz + 0.2) : wallR(gz + 0.2)), gz + 0.2];
        return [i <= last / 2 ? Math.min(p[0], win.x0 * 0.7) : Math.max(p[0], win.x1 * 0.7), gz];
      });
      const lipR = S.lipR || 0.02, topY = lipY + 0.012, D = S.edge;
      const hood = [ring(G, topY + 0.004), ring(offsetPath(lipPath, -0.09), topY + 0.004), ring(offsetPath(lipPath, -0.012), topY), ring(lipPath, topY - lipR * 0.55), ring(offsetPath(lipPath, -0.003), topY - lipR * 1.3), ring(offsetPath(lipPath, -0.02), topY - lipR * 1.7), ring(topPath, lipY - 0.012)];
      grid(bags.matte, hood, { color: C.hood, k: [0.72, 1, 1.12, 1.3, 0.75, 0.42, 0.3], flip: true });
      const F = ring(foot, DESK_Y), Tp = ring(topPath, lipY - 0.012), mix = (t) => Tp.map((p, j) => [lerp(p[0], F[j][0], t), lerp(p[1], F[j][1], t), lerp(p[2], F[j][2], t)]);
      grid(bags.matte, [Tp, mix(0.08), mix(0.2), mix(0.4), mix(0.85), mix(0.97), F], { color: C.face, k: [0.3, 0.5, 0.78, 1, 1, 0.82, 0.55], flip: true });
      const E = offsetPath(foot, 0.018), e = (d, y, r) => ring(offsetPath(D, d), DESK_Y + y, r == null ? S.edgeRadius || 0.12 : r);
      grid(bags.matte, [F, ring(E, DESK_Y), e(-0.012, 0), e(0, -0.004), e(0.008, -0.016), e(0.008, -0.034), e(-0.004, -0.05), e(-0.05, -0.054)], { color: C.desk, k: [0.5, 0.9, 1, 1.28, 1.15, 0.7, 0.4, 0.22], crease: [], flip: true });
      /* cabinets under the wings, the dark footwell between them */
      const well = (S.well || D.map((p, i) => (i < 2 || i > last - 2 ? offsetPath(D, -0.05)[i] : [p[0], -1.12])));
      grid(bags.matte, [ring(offsetPath(D, -0.05), DESK_Y - 0.054), ring(well, DESK_Y - 0.12, 0.03), ring(well, DESK_Y - 0.4, 0.03), ring(well, floorY, 0.03)], { color: C.low, k: [0.2, 0.4, 0.7, 0.35], flip: true });
      /* the wings end at the walls; where the wall is further away the hood runs on as a counter with a cabinet below */
      for (const right of [false, true]) {
        const j = right ? F.length - 1 : 0, col = hood.map((r) => r[j]).concat([F[j]], [e(-0.012, 0)[j], e(0.008, -0.016)[j], e(-0.05, -0.054)[j]]);
        const a = col[0], b = [well[right ? last : 0][0], floorY, well[right ? last : 0][1]];
        const front = [col[1], a]; if (Math.hypot(col[1][0] - a[0], col[1][2] - a[2]) < 0.15) front[1] = front[0];
        const down = (y) => front.map((p) => [p[0], y, p[2] + 0.004]);
        grid(bags.matte, [down(topY), down(topY - 0.03), down(DESK_Y - 0.1), down(floorY)], { color: [C.hood, C.hood, C.low, C.low], k: [0.9, 0.6, 0.55, 0.3], flip: right });
        const poly = col.slice(1).concat([b, [a[0], floorY, a[2]]]), flat = poly.map((p) => new T.Vector2(right ? p[0] + p[2] : -p[0] + p[2], p[1]));
        const base = bags.matte.count, rgbc = TS.cabParts.rgb(C.face), nx = right ? 0.7 : -0.7;
        for (const p of poly) bags.matte.vert(p[0], p[1], p[2], nx, 0, 0.7, 0, 0, rgbc, 0.55, 1);
        for (const t of T.ShapeUtils.triangulateShape(flat, [])) bags.matte.idx.push(base + t[0], base + t[1], base + t[2], base + t[0], base + t[2], base + t[1]);   // both sides: seen only edge-on
      }
      /* the joints between the panels of the face, and the foot of the hood's shadow on the desk */
      facets.forEach((f, i) => { if (S.joints !== false && i) turned(bags.matte, at(f.M, -f.w / 2 + 0.004, f.h * 0.46, 0), rrect(0.003, f.h * 0.86, 0.001, 1), [[0, -0.002, 0.2], [0, 0.0009, 0.2]], '#08090a', 0.25); });
    }

    /* ---------------------------------------------------------------- parts (M = panel frame, x, y on it) */
    const plate = (M, x, y, w, h, o) => {   // a screwed-on plate with a bevelled rim
      const q = o || {}, d = q.d || 0.004, P = at(M, x, y, 0, q.rot), r = Math.min(q.r == null ? 0.006 : q.r, w / 2 - 0.001, h / 2 - 0.001), ch = Math.min(0.0018, d * 0.5);
      if (q.shadow !== false) shadow(bags.shadow, at(P, 0.002, -d * 0.6, 0.0008), w, h, 0.012 + d * 0.8, 0.5);
      turned(bags[q.bag || 'matte'], P, rrect(w, h, r, seg), [[0, 0, 0.45], [0, d - ch, 0.85], [-ch, d, 1.35, true]], q.color || C.plate, 1);
      if (q.screws && !isLow) for (const sx of [-1, 1]) for (const sy of [-1, 1]) screw(P, sx * (w / 2 - 0.008), sy * (h / 2 - 0.008), d);
      return at(P, 0, 0, d);
    };
    const screw = (P, x, y, z) => { turned(bags.metal, at(P, x, y, z), circle(0.0032, 8), [[0, 0, 0.5], [-0.0006, 0.0012, 1.2]], '#8c9196', 0.9); };
    const print = (M, x, y, w, h, cell, k, color, bag) => quad(bags[bag || 'print'], at(M, x, y, 0.0009), w, h, atlas.uv[cell], color, k);
    const label = (M, x, y, w) => { labelNo = (labelNo * 5 + 3) % STRIP_TEXTS.length; print(M, x, y, w || 0.034, (w || 0.034) * 0.21, 'strip' + labelNo, 0.9); };
    let labelNo = S.labelSeed || 1;
    const cap = (M, x, y, w, h, color, d, lit) => {   // small square push button in its black collar
      const P = at(M, x, y, 0);
      turned(bags.matte, P, rrect(w + 0.005, h + 0.005, 0.002, 1), [[0, 0, 0.5], [-0.0008, 0.003, 0.9]], '#121315', 0.4);
      turned(bags.matte, at(P, 0, 0, 0.003), rrect(w, h, 0.002, 1), [[0, 0, 0.55], [-0.001, d || 0.005, 1.25, true]], color, lit ? 1.25 : 1);
    };
    const button = (M, x, y, r, color, ring) => {   // round push button with a metal ring
      const P = at(M, x, y, 0), n = round(18);
      shadow(bags.shadow, at(P, 0.001, -0.003, 0.0012), r * 2, r * 2, 0.007, 0.45);
      turned(bags.metal, P, circle(r * 1.28, n), [[0, 0, 0.6], [-0.0008, 0.0035, 1.2], [-r * 0.3, 0.0035, 0.8]], ring || C.metal, 0.4);
      turned(bags.matte, at(P, 0, 0, 0.002), circle(r, n), [[0, 0, 0.55], [0, 0.005, 0.9], [-r * 0.12, 0.0068, 1.35]], color, 1.05);
    };
    const toggle = (M, x, y, up) => {   // metal toggle switch
      const P = at(M, x, y, 0);
      turned(bags.metal, P, circle(0.0085, round(12)), [[0, 0, 0.6], [-0.0008, 0.004, 1.1]], C.metal, 0.6);
      const tip = up ? 0.015 : -0.015, p = (q) => { const v = vec(...q).applyMatrix4(P); return [v.x, v.y, v.z]; };
      tube(bags.metal, [p([0, 0, 0.002]), p([0, tip * 0.5, 0.014]), p([0, tip, 0.026])], [0.003, 0.0052], 2, isLow ? 5 : 7, '#d5d8da', 1.05);
    };
    const knob = (bag, P, r, color) => {   // fluted rotary knob with a white pointer
      const n = round(20), out = circle(r, n).map((p, i) => (i % 2 ? p : [p[0] * 0.93, p[1] * 0.93, p[2], p[3]]));
      turned(bag, P, out, [[0, 0, 0.5], [-0.001, r * 0.75, 0.95], [-r * 0.16, r * 0.9, 1.3]], color || '#1a1c1f', 0.85);
      turned(bag, at(P, 0, r * 0.5, r * 0.9), rrect(r * 0.18, r * 0.8, 0.0005, 1), [[0, 0, 1]], '#f4f2ea', 1.1);
    };
    const gauge = (M, x, y, r, i) => {   // round instrument sunk into the panel, metal ring
      const P = at(M, x, y, 0), n = round(32);
      shadow(bags.shadow, at(P, 0, -0.004, 0.0008), r * 2, r * 2, 0.012, 0.5);
      turned(bags.metal, P, circle(r * 1.1, n), [[0, 0, 0.45], [0, 0.005, 0.85], [-r * 0.05, 0.008, 1.4], [-r * 0.13, 0.007, 0.9], [-r * 0.15, 0.002, 0.25]], C.bezel, null);
      quad(bags.glow, at(P, 0, 0, 0.0022), r * 1.94, r * 1.94, atlas.uv['gauge' + i]);
      quad(bags.glow, at(P, 0, 0, 0.0045), r * 1.3, r * 1.3, atlas.uv.sheen);
    };
    const mfdList = [];
    const screen = (M, x, y, w, h, role, o) => {   // a display sunk into its bezel, soft keys around it
      const q = o || {}, b = q.b || 0.024, keys = q.keys || '', d = q.d || 0.012, W = w + 2 * b, H = h + 2 * b, P = at(M, x, y, 0), rim = 0.004;
      shadow(bags.shadow, at(P, 0, -0.008, 0.0008), W, H, 0.022, 0.6);
      turned(bags.matte, P, rrect(W, H, 0.01, isLow ? 2 : 4), [[0, 0, 0.4], [0, d - 0.003, 0.95], [-0.003, d, 1.8], [-0.006, d, 1.1, true], [-(b - rim), d, 1, true], [-b, d - 0.006, 0.4]], q.color || C.screen, null);
      const face = at(P, 0, 0, d - 0.0058);
      if (role.startsWith('diag')) quad(bags.glow, face, w, h, atlas.uv[role]);
      else {
        const canvas = makeCanvas(isLow ? 384 : 512, isLow ? 240 : 320), texture = tex(canvasTexture(canvas, aniso));
        const m = new T.Mesh(geo(new T.PlaneGeometry(w, h)), mat(new T.MeshBasicMaterial({ map: texture, toneMapped: false })));
        m.applyMatrix4(face); interior.add(m);
        mfdList.push({ canvas, texture, sig: '', pal, draw: role === 'main' ? (c, v, p) => drawDmi(c, v, p, scale) : drawTrainPage });
      }
      quad(bags.spill, at(P, 0, -h * 0.35, 0.001), W * 1.9, H * 2.1, [0, 0, 1, 1], q.pal === 'amber' || S.pal === 'amber' ? '#8a5a1c' : '#39577c');
      quad(bags.glow, at(face, 0, 0, 0.002), w, h, atlas.uv.sheen);
      /* keys: l r t b sides */
      const ks = Math.min(0.0135, b * 0.62), put = (kx, ky, i) => {
        if (isLow) quad(bags.print, at(P, kx, ky, d + 0.0008), ks, ks, atlas.uv.white, '#4a4e54'); else turned(bags.matte, at(P, kx, ky, d), rrect(ks, ks, 0.002, 1), [[0, 0, 0.4], [-0.0008, 0.002, 1.3, true]], q.keyColor || '#3a3e44', 0.95);
        quad(bags.glow, at(P, kx, ky, d + 0.0026), ks * 0.85, ks * 0.85, atlas.uv['soft' + (i % SOFT_KEYS)], S.softKeys || '#dfe6ee', 0.8);
      };
      let i = q.first || 0; const row = (n, len, f) => { for (let k = 0; k < n; k++) f(((k + 0.5) / n - 0.5) * len, i++); };
      if (keys.includes('t')) row(8, w, (t, j) => put(t, h / 2 + b / 2, j));
      if (keys.includes('b')) row(8, w, (t, j) => put(t, -h / 2 - b / 2, j));
      if (keys.includes('l')) row(5, h, (t, j) => put(-w / 2 - b / 2, -t, j));
      if (keys.includes('r')) row(5, h, (t, j) => put(w / 2 + b / 2, -t, j));
    };
    let needlePivot = null, limitPivot = null, targetPivot = null;
    const flatMat = (color) => mat(new T.MeshBasicMaterial({ color, side: T.DoubleSide }));
    const speedo = (M, x, y, r, o) => {   // the big analogue speedometer
      const q = o || {}, n = round(44), P = at(M, x, y, 0);
      if (q.box) plate(M, x, y + (q.boxDy || 0), q.box[0], q.box[1], { d: 0.007, r: 0.008, color: q.boxColor || '#0e0f11', screws: true });
      const F = at(P, 0, 0, q.box ? 0.007 : 0);
      shadow(bags.shadow, at(F, 0, -0.005, 0.0008), r * 2, r * 2, 0.016, 0.55);
      turned(bags.metal, F, circle(r * 1.1, n), [[0, 0, 0.45], [0, 0.007, 0.9], [-r * 0.04, 0.011, 1.5], [-r * 0.11, 0.01, 0.85], [-r * 0.13, 0.003, 0.25]], q.ring || C.bezel, null);
      quad(bags.glow, at(F, 0, 0, 0.0032), r * 1.94, r * 1.94, atlas.uv.speedo);
      quad(bags.spill, at(F, 0, 0, 0.001), r * 4, r * 4, [0, 0, 1, 1], '#5a4a30');
      const host = new T.Group(); host.applyMatrix4(at(F, 0, 0, 0.0052)); interior.add(host);
      const add = (g, m) => { const p = new T.Group(); p.add(new T.Mesh(geo(g), m)); host.add(p); return p; };
      const tri = (...p) => { const s = new T.Shape(); s.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) s.lineTo(p[i], p[i + 1]); s.closePath(); return new T.ShapeGeometry(s); };
      limitPivot = add(tri(-r * 0.045, r * 0.98, -r * 0.045, r * 0.86, 0, r * 0.74, r * 0.045, r * 0.86, r * 0.045, r * 0.98), flatMat('#e0261f'));
      targetPivot = add(tri(0, r * 0.7, -r * 0.06, r * 0.57, r * 0.06, r * 0.57), flatMat('#35c8ff'));
      const nb = new Bag(), id = new T.Matrix4(), ink = S.old ? '#14110c' : '#ff7a1a';
      grid(nb, [[[-r * 0.035, -r * 0.18, 0.002], [r * 0.035, -r * 0.18, 0.002]], [[-r * 0.012, r * 0.84, 0.002], [r * 0.012, r * 0.84, 0.002]]], { color: ink, k: 1 });
      turned(nb, id, circle(r * 0.1, 14), [[0, 0.001, 0.6], [-r * 0.02, 0.006, 1.2]], '#3a3d41', 0.9);
      needlePivot = new T.Group(); needlePivot.add(new T.Mesh(geo(nb.build()), mat(new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false })))); needlePivot.position.z = 0.002; host.add(needlePivot);
      quad(bags.glow, at(F, 0, 0, 0.0125), r * 1.34, r * 1.34, atlas.uv.sheen);
    };

    const handset = (M, x, y, rot) => {   // telephone handset in its cradle with the coiled cord
      const P = at(M, x, y, 0, rot);
      plate(P, 0, 0, 0.07, 0.19, { d: 0.012, r: 0.012, color: '#26282b' });
      const H = at(P, 0, 0, 0.012);
      shadow(bags.shadow, at(H, 0, -0.004, 0.0008), 0.045, 0.17, 0.012, 0.6);
      turned(bags.matte, H, rrect(0.04, 0.165, 0.014, isLow ? 2 : 4), [[0, 0.004, 0.5], [0.002, 0.014, 0.9], [-0.004, 0.024, 1.45], [-0.012, 0.027, 1.05]], '#17181a', 0.95);
      for (const sy of [-1, 1]) turned(bags.matte, at(H, 0, sy * 0.058, 0.02), rrect(0.046, 0.044, 0.014, isLow ? 2 : 4), [[0, 0, 0.6], [0, 0.008, 1], [-0.005, 0.014, 1.5], [-0.014, 0.016, 1]], '#1c1d20', 0.9);
      const pt = (a, b, c) => { const v = vec(a, b, c).applyMatrix4(H); return [v.x, v.y, v.z]; }, turns = isLow ? 5 : 11, pts = [];
      for (let i = 0; i <= turns * 4; i++) { const t = i / (turns * 4), a = (i / 4) * Math.PI * 2; pts.push(pt(0.012 * Math.sin(t * 5) + 0.008 * Math.cos(a), -0.085 - 0.075 * Math.sin(t * Math.PI * 0.9), 0.016 + 0.008 * Math.sin(a) + 0.01 * t)); }
      tube(bags.matte, pts, 0.0028, turns * (isLow ? 5 : 8), isLow ? 4 : 5, '#141517', 1);
    };
    const gooseneck = (x, y, z, pts) => {   // microphone on a flexible stalk
      const P = basis(vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0), vec(x, y, z));
      turned(bags.matte, P, circle(0.022, round(18)), [[0, 0, 0.5], [-0.002, 0.012, 1.2], [-0.012, 0.016, 0.9]], '#1a1b1d', 0.9);
      const abs = [[0, 0.01, 0], ...pts].map((p) => [x + p[0], y + p[1], z + p[2]]), n = abs.length;
      tube(bags.matte, abs, 0.0055, isLow ? 10 : 22, isLow ? 5 : 8, '#1d1e20', 1.1);
      const a = abs[n - 1], b = abs[n - 2], d = vec(a[0] - b[0], a[1] - b[1], a[2] - b[2]).normalize();
      tube(bags.matte, [[a[0], a[1], a[2]], [a[0] + d.x * 0.03, a[1] + d.y * 0.03, a[2] + d.z * 0.03], [a[0] + d.x * 0.06, a[1] + d.y * 0.06, a[2] + d.z * 0.06]], [0.013, 0.015], 3, isLow ? 7 : 12, '#101112', 1.2);
    };
    const paper = (M, x, y, w, rot, clip) => {   // timetable sheet under its clip
      const P = at(M, x, y, 0, rot), h = w * 1.33;
      shadow(bags.shadow, at(P, 0.002, -0.002, 0.0008), w, h, 0.007, 0.5);
      print(P, 0, 0, w, h, 'paper', 0.92);
      if (clip !== false) turned(bags.metal, at(P, 0, h / 2 - 0.004, 0.001), rrect(w * 0.5, 0.014, 0.003, 1), [[0, 0, 0.5], [-0.001, 0.005, 1.4]], '#a9afb4', 1);
    };

    const extinguisher = (P, x, y) => {   // red extinguisher in its strap on a wall panel
      const B = at(P, x, y, 0.055).multiply(new T.Matrix4().makeRotationX(-Math.PI / 2)), n = round(18);
      shadow(bags.shadow, at(P, x + 0.01, y + 0.14, 0.001), 0.1, 0.34, 0.03, 0.55);
      turned(bags.matte, B, circle(0.045, n), [[-0.044, 0, 0.3], [-0.012, 0, 0.35], [0, 0.01, 0.6], [0.003, 0.025, 0.9], [0.003, 0.24, 1.1], [-0.01, 0.275, 1.35], [-0.03, 0.295, 1.1]], '#c9271d', 0.8);
      turned(bags.matte, B, circle(0.05, n), [[0, 0.1, 0.8], [0.0005, 0.103, 1.3], [0.0005, 0.122, 1], [0, 0.125, 0.6]], '#1a1b1d', null);
      turned(bags.matte, at(B, 0, 0, 0.29), rrect(0.026, 0.05, 0.006, 1), [[0, 0, 0.7], [0, 0.03, 1.2]], '#17181a', 1);
      const e = (q) => { const v = vec(...q).applyMatrix4(B); return [v.x, v.y, v.z]; };
      tube(bags.matte, [e([0, -0.02, 0.31]), e([0.045, -0.045, 0.27]), e([0.058, -0.03, 0.17]), e([0.055, -0.02, 0.08])], 0.007, 8, isLow ? 5 : 7, '#141517', 1);
      print(at(P, x, y + 0.055, 0.1035), 0, 0, 0.05, 0.05, 'white', 0.85, '#e8e4d8');
    };
    const rail = (P, x, y, len) => {   // grab rail on two feet
      const e = (q) => { const v = vec(...q).applyMatrix4(P); return [v.x, v.y, v.z]; }, a = y - len / 2, b = y + len / 2;
      shadow(bags.shadow, at(P, x + 0.012, y, 0.001), 0.012, len, 0.02, 0.4);
      tube(bags.metal, [e([x, a, 0]), e([x, a + 0.006, 0.035]), e([x, a + 0.05, 0.05]), e([x, b - 0.05, 0.05]), e([x, b - 0.006, 0.035]), e([x, b, 0])], 0.0095, isLow ? 9 : 18, isLow ? 6 : 9, S.railColor || '#c7ccd0', 1);
      for (const q of [a, b]) turned(bags.metal, at(P, x, q, 0), circle(0.02, round(14)), [[0, 0, 0.6], [-0.001, 0.005, 1.2]], S.railColor || '#aeb4b9', 0.95);
    };

    /* ---------------------------------------------------------------- controls: own meshes with their own (hoverable) materials, hit boxes, key plates */
    const hoverable = {}, halos = {}, hitMeshes = [], baseEm = new Map(), frames = {};
    const hitMat = mat(new T.MeshBasicMaterial({ visible: false }));
    const haloMat = mat(new T.MeshBasicMaterial({ map: soft, color: HOVER_TINT, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    const gateHaloMat = mat(haloMat.clone()); gateHaloMat.opacity = 0.16;
    const ctrlMat = (id, o, floor) => {
      const m = mat(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, envMap: reflect, envMapIntensity: 0.8, emissive: HOVER_TINT, emissiveIntensity: 0, ...o }));
      (hoverable[id] = hoverable[id] || []).push({ m, floor: floor == null ? HOVER_EMISSIVE : floor }); baseEm.set(m, m.emissiveIntensity); return m;
    };
    /* a control stands in a holder: x right, y out of the panel, z towards the driver */
    const holder = (id, M, x, y) => { const h = new T.Group(); h.applyMatrix4(at(M, x, y, 0).multiply(new T.Matrix4().makeRotationX(Math.PI / 2))); interior.add(h); frames[id] = h; return h; };
    const dyn = (h, draw, m) => { const b = new Bag(); draw(b, new T.Matrix4().makeRotationX(-Math.PI / 2)); const mesh = new T.Mesh(geo(b.build()), m); h.add(mesh); return mesh; };
    const addHit = (id, parent, w, h, d, x, y, z, extra) => { const m = new T.Mesh(geo(new T.BoxGeometry(w, h, d)), hitMat); m.position.set(x, y, z); m.name = 'hit-' + id; m.userData = { ctrl: id, ...(extra || {}) }; parent.add(m); hitMeshes.push(m); };
    const addHalo = (id, parent, w, d, y, z, m) => { const q = new T.Mesh(geo(new T.PlaneGeometry(w, d).rotateX(-Math.PI / 2)), m || haloMat); q.position.set(0, y, z || 0); q.visible = false; q.renderOrder = 6; parent.add(q); halos[id] = q; };
    const control = (id, M, x, y, o) => {   // hit box, halo and the engraved key plate
      const q = o || {}, h = holder(id, M, x, y), kx = q.key ? q.key[0] : 0, ky = q.key ? q.key[1] : 0.041;
      addHit(id, h, q.w || 0.078, 0.05, q.h || 0.078, 0, 0.02, 0); addHalo(id, h, 0.13, 0.13, 0.003);
      if (KEY_OF[id] !== undefined) print(M, x + kx, y + ky, 0.032, 0.022, 'key' + KEY_OF[id]);
      return h;
    };
    const parts = {};
    const lit = (id, color, emissive, on) => ctrlMat(id, { color, emissive, emissiveIntensity: on, vertexColors: true });
    const make = {
      door(side, M, x, y, o) {   // big square lit push button in a steel frame, with an arrow to its side
        const id = side === 'left' ? 'doorLeft' : 'doorRight', h = control(id, M, x, y, o), P = at(M, x, y, 0);
        shadow(bags.shadow, at(P, 0.001, -0.005, 0.0012), 0.05, 0.05, 0.012, 0.5);
        turned(bags.metal, P, rrect(0.054, 0.054, 0.007, seg), [[0, 0, 0.5], [0, 0.005, 0.9], [-0.002, 0.007, 1.4], [-0.006, 0.0065, 0.7], [-0.007, 0.003, 0.2]], C.metal, 0.2);
        const m = lit(id, '#2f9a55', '#23b85a', 0.05);
        parts[side] = m;
        dyn(h, (b, Z) => {
          turned(b, at(Z, 0, 0, 0.003), rrect(0.039, 0.039, 0.005, seg), [[0, 0, 0.5], [0, 0.007, 0.9], [-0.002, 0.0095, 1.5, true]], '#ffffff', 1);
          const s = side === 'left' ? -1 : 1;
          for (const d of [-1, 1]) turned(b, at(Z, d * 0.0065, 0, 0.0126), rrect(0.009, 0.021, 0.001, 1), [[0, 0, 1]], '#0f3a20', 1);
          grid(b, [[[s * 0.0185, 0, 0.0131], [s * 0.0135, 0.004 * s, 0.0131]], [[s * 0.0135, -0.004 * s, 0.0131], [s * 0.0135, 0.004 * s, 0.0131]]], { M: Z, color: '#ffffff', k: 1.4 });
        }, m);
      },
      announce(M, x, y, o) {
        const h = control('announce', M, x, y, o), P = at(M, x, y, 0);
        turned(bags.metal, P, rrect(0.044, 0.044, 0.006, seg), [[0, 0, 0.5], [0, 0.004, 0.9], [-0.002, 0.006, 1.4], [-0.006, 0.0055, 0.6]], C.metal, 0.2);
        parts.announce = lit('announce', '#2f6cc0', '#2f7fe0', 0.05);
        dyn(h, (b, Z) => {
          turned(b, at(Z, 0, 0, 0.003), rrect(0.031, 0.031, 0.004, seg), [[0, 0, 0.5], [0, 0.006, 0.9], [-0.002, 0.008, 1.5, true]], '#ffffff', 1);
          turned(b, at(Z, -0.003, 0, 0.0112), rrect(0.006, 0.008, 0.001, 1), [[0, 0, 1]], '#ffffff', 1.6);   // loudspeaker sign
          grid(b, [[[0, -0.004, 0.0114], [0.006, -0.009, 0.0114]], [[0, 0.004, 0.0114], [0.006, 0.009, 0.0114]]], { M: Z, color: '#ffffff', k: 1.6 });
        }, parts.announce);
      },
      horn(M, x, y, o) {
        const h = control('horn', M, x, y, o), P = at(M, x, y, 0), n = round(26);
        shadow(bags.shadow, at(P, 0.001, -0.005, 0.0012), 0.05, 0.05, 0.012, 0.5);
        turned(bags.metal, P, circle(0.028, n), [[0, 0, 0.5], [0, 0.005, 0.9], [-0.002, 0.007, 1.4], [-0.006, 0.0065, 0.7]], C.metal, 0.2);
        parts.horn = ctrlMat('horn', { emissive: '#ffb347' });
        parts.hornCap = dyn(h, (b, Z) => turned(b, Z, circle(0.0205, n), [[0, 0, 0.6], [0, 0.007, 0.9], [-0.003, 0.0105, 1.6], [-0.012, 0.0115, 1.1]], S.hornColor || '#e3b020', 1), parts.horn);
        parts.hornCap.position.y = 0.004;
      },
      parking(M, x, y, o) {
        const h = control('parking', M, x, y, o), P = at(M, x, y, 0), n = round(24);
        turned(bags.metal, P, circle(0.025, n), [[0, 0, 0.5], [0, 0.005, 0.9], [-0.002, 0.007, 1.4], [-0.006, 0.0065, 0.7]], C.metal, 0.2);
        parts.parking = lit('parking', '#c23a24', '#e03a14', 0.05);
        dyn(h, (b, Z) => { turned(b, at(Z, 0, 0, 0.004), circle(0.018, n), [[0, 0, 0.6], [0, 0.006, 0.9], [-0.002, 0.0085, 1.5]], '#ffffff', 1); turned(b, at(Z, 0, 0, 0.0128), circle(0.0095, n), [[0, 0, 1.6], [-0.0025, 0, 1.6]], '#ffffff', null); }, parts.parking);
      },
      eb(M, x, y, o) {   // red mushroom in its yellow collar
        const q = o || {}, h = control('eb', M, x, y, { w: 0.09, h: 0.09, ...q, key: q.key || [0, 0.05] }), P = at(M, x, y, 0), n = round(32);
        shadow(bags.shadow, at(P, 0.003, -0.01, 0.0012), 0.075, 0.075, 0.022, 0.6);
        turned(bags.matte, P, circle(0.04, n), [[0, 0, 0.55], [-0.001, 0.004, 1.3, true], [-0.014, 0.004, 1, true], [-0.016, 0.012, 0.7]], ['#e6b80a', '#e6b80a', '#e6b80a', '#2a2b2d'], 0.4);
        parts.eb = ctrlMat('eb', { color: '#d6201a', emissive: '#ff2a1a', emissiveIntensity: 0.12, roughness: 0.24 }, 0.7);
        dyn(h, (b, Z) => turned(b, at(Z, 0, 0, 0.01), circle(0.018, n), [[0, 0, 0.35], [-0.002, 0.014, 0.4], [0.0125, 0.017, 0.55], [0.0135, 0.022, 0.95], [0.0095, 0.029, 1.25], [0.001, 0.034, 1.15], [-0.01, 0.036, 1.05]], '#ffffff', 1), parts.eb);
      },
      lights(M, x, y, o) {
        const h = control('lights', M, x, y, o), P = at(M, x, y, 0);
        turned(bags.metal, P, circle(0.026, round(24)), [[0, 0, 0.5], [-0.001, 0.0035, 1.3, true]], C.metal, 0.75);
        parts.lights = dyn(h, (b, Z) => knob(b, Z, 0.0185), ctrlMat('lights', {}, 0.4)); parts.lights.position.y = 0.0035;
      },
      wipers(M, x, y, o) {
        const h = control('wipers', M, x, y, o), P = at(M, x, y, 0);
        turned(bags.metal, P, circle(0.021, round(20)), [[0, 0, 0.5], [-0.001, 0.0035, 1.3, true]], C.metal, 0.75);
        print(M, x, y + 0.034, 0.018, 0.018, 'lamp_wiper', 0.55);
        parts.wipers = dyn(h, (b, Z) => knob(b, Z, 0.0145), ctrlMat('wipers', {}, 0.4)); parts.wipers.position.y = 0.0035;
      },
    };

    /* ---- power / brake lever on its inclined quadrant: frame y = away from the driver along the plate, z out of it */
    const LV = S.lever, gateLen = LV.len || 0.225, gateW = 0.05, slotW = 0.02;
    const gateSide = LV.labels === 'right' ? 1 : -1;
    const tilt = (LV.tilt || 24) * DEG;
    const quadrant = (x, labels) => {   // housing + slot (+ notch plate); returns its frame
      const M = deskM.clone().multiply(new T.Matrix4().makeTranslation(x, LV.d, 0)), L = gateLen * Math.cos(tilt), w = labels ? gateW + slotW + 0.018 : slotW + 0.022, cx = labels ? gateSide * (gateW / 2) : 0;
      const h = (xx, yy) => (LV.h || 0.022) + (yy + L / 2) * Math.tan(tilt), O = at(M, cx, L / 2, 0);
      shadow(bags.shadow, at(O, 0, -0.004, 0.001), w, L, 0.03, 0.7);
      turned(bags.matte, O, rrect(w + 0.012, L + 0.02, 0.012, isLow ? 2 : 4), [[0.006, 0, 0.35], [0.002, (a, b) => h(a, b) * 0.55, 0.7], [0, (a, b) => h(a, b) - 0.004, 1], [-0.004, h, 1.5, true]], LV.color || C.plate, 0.9);
      const G = M.clone().multiply(new T.Matrix4().makeTranslation(0, 0, LV.h || 0.022)).multiply(new T.Matrix4().makeRotationX(tilt));
      quad(bags.print, at(G, 0, gateLen / 2, 0.0012), slotW * 0.62, gateLen * 0.95, atlas.uv.white, '#020203');
      for (const s of [-1, 1]) turned(bags.metal, at(G, s * slotW * 0.42, gateLen / 2, 0), rrect(0.0025, gateLen * 0.96, 0.001, 1), [[0, 0, 0.6], [-0.0004, 0.002, 1.4]], '#8d9296', 1.1);
      return G;
    };
    const gateM = quadrant(LV.x, true);
    const gateFrame = new T.Group(); gateFrame.applyMatrix4(gateM); interior.add(gateFrame);
    const plateX = gateSide * (slotW / 2 + gateW / 2 + 0.002);
    quad(bags.glow, at(gateM, plateX, gateLen / 2, 0.0016), gateW, gateLen, atlas.uv.gate);
    const yOf = (n) => gateLen * (1 - uOf(n));
    const leverMat = ctrlMat('lever', { roughness: 0.3 }, 0.16);
    const lb = new Bag(), Lz = new T.Matrix4();
    {
      const D = LEVER_PIVOT - 0.004, n = round(16), up = (z) => at(Lz, 0, 0, z), H = LV.reach || 0.075, stem = (r0, r1, len, color) => turned(lb, up(D), circle(r0, n), [[0, 0, 0.45], [r1 - r0, len, 1.1]], color, null);
      const rubber = () => turned(lb, up(D), rrect(0.017, 0.03, 0.006, 2), [[0.002, 0.004, 0.5], [0, 0.01, 1.1], [-0.003, 0.012, 0.9]], '#16171a', 0.7);
      if (LV.grip === 'ball') { rubber(); stem(0.0052, 0.0045, H, '#d5d8dc'); turned(lb, up(D + H - 0.012), circle(0.008, n), [[0, 0, 0.6], [0.0095, 0.006, 0.7], [0.0125, 0.0165, 1], [0.0095, 0.027, 1.4], [0, 0.0335, 1.7], [-0.005, 0.0345, 1.5]], '#131416', 1.4); }
      else if (LV.grip === 'tee') { rubber(); stem(0.0085, 0.0075, H, '#17181b'); turned(lb, up(D + H - 0.016), rrect(0.058, 0.026, 0.011, isLow ? 3 : 5), [[-0.006, 0, 0.45], [0, 0.007, 0.85], [0, 0.017, 1.1], [-0.005, 0.0245, 1.7], [-0.009, 0.026, 1.3]], '#1b1d20', 1.1); turned(lb, up(D + H + 0.01), rrect(0.03, 0.006, 0.002, 1), [[0, 0, 1], [-0.0006, 0.0012, 1.3]], C.accent, 1.1); }
      else if (LV.grip === 'paddle') { rubber(); stem(0.006, 0.0055, H - 0.02, '#1c1e21'); turned(lb, up(D + H - 0.034), rrect(0.021, 0.018, 0.006, 3), [[-0.003, 0, 0.5], [0, 0.008, 0.9], [0.003, 0.036, 1.1], [0.0005, 0.044, 1.6], [-0.005, 0.0465, 1.3]], '#141518', 1.2); turned(lb, up(D + H - 0.036), circle(0.0085, n), [[0, 0, 0.8], [0.0012, 0.002, 1.3], [0, 0.004, 1]], '#c9ced3', null); }
      else { rubber(); stem(0.0075, 0.0065, H - 0.012, '#24262a'); turned(lb, up(D + H - 0.034), circle(0.0105, n), [[0, 0, 0.5], [0.003, 0.008, 0.85], [0.0055, 0.03, 1.05], [0.0035, 0.04, 1.5], [-0.004, 0.045, 1.6]], '#151619', 1.25); turned(lb, up(D + H + 0.0112), circle(0.0062, n), [[0, 0, 1]], C.accent, 1.2); }
    }
    const leverGeo = geo(lb.build()), levers = [];
    const addLever = (frame) => { const p = new T.Group(); p.position.set(0, gateLen / 2, -LEVER_PIVOT); p.add(new T.Mesh(leverGeo, leverMat)); frame.add(p); levers.push(p); return p; };
    const mainLever = addLever(gateFrame);
    if (LV.twin != null) { const g2 = new T.Group(); g2.applyMatrix4(quadrant(LV.twin, false)); interior.add(g2); addLever(g2); }   // the coupled second handle on the other side of the central box
    const pointer = new T.Mesh(geo(new T.PlaneGeometry(0.009, 0.0055)), mat(new T.MeshBasicMaterial({ color: '#ffc845', toneMapped: false })));
    pointer.position.set(gateSide * (slotW / 2 + 0.0015), 0, 0.0032); gateFrame.add(pointer);
    {
      const h = new T.Group(); h.applyMatrix4(at(gateM, 0, 0, 0)); interior.add(h);
      const w = gateW + slotW + 0.03; addHit('lever', gateFrame, w, gateLen + 0.02, 0.012, plateX * 0.6, gateLen / 2, -0.004, { gate: true });
      addHit('lever', mainLever, 0.05, 0.05, 0.075, 0, 0, LEVER_PIVOT + 0.05, { grip: true });
      const q = new T.Mesh(geo(new T.PlaneGeometry(0.15, gateLen * 1.35)), gateHaloMat); q.position.set(plateX * 0.5, gateLen / 2, 0.004); q.visible = false; q.renderOrder = 6; gateFrame.add(q); halos.lever = q;
    }
    print(gateM, plateX, -0.013, 0.036, 0.024, 'key0');

    /* ---- indicator tiles: one mesh whose vertex colours change (dark = off) */
    const lampAt = {}, lampBase = {};
    const lamp = (M, x, y, s, role) => {
      turned(bags.matte, at(M, x, y, 0), rrect(s + 0.003, s + 0.003, 0.002, 1), [[0, 0, 0.5], [-0.0006, 0.0028, 1.1]], '#0d0e10', 0.5);
      const from = bags.lamps.count; quad(bags.lamps, at(M, x, y, 0.0036), s, s, atlas.uv['lamp_' + role], LAMP_COLORS[role], role === 'blank' ? 0.3 : 0.16);
      if (role !== 'blank') { lampAt[role] = from; lampBase[role] = TS.cabParts.rgb(LAMP_COLORS[role]); }
    };
    const lampRow = (M, x, y, s, step, cols) => ['traction', 'brake', 'eb', 'head', 'door', 'wiper', 'parking'].forEach((r, i) => { const c = cols || 7; lamp(M, x + ((i % c) - (c - 1) / 2) * step, y - Math.floor(i / c) * step, s, r); });

    /* ---- a box with a sloping top standing on the desk: the central box of the French desks (Z 2, 2200, BB 36000, TGV), the inclined button consoles. Returns the frame of its top. */
    const topOf = (M, o) => M.clone().multiply(new T.Matrix4().makeTranslation(0, 0, (o.h0 + o.h1) / 2)).multiply(new T.Matrix4().makeRotationX(Math.atan2(o.h1 - o.h0, o.len)));
    const wedge = (base, o) => {
      const M = at(base, o.x, o.d + o.len / 2, 0, o.rot), h = (x, y) => o.h0 + (o.h1 - o.h0) * (y / o.len + 0.5), out = rrect(o.w, o.len, 0.008, seg);
      shadow(bags.shadow, at(M, 0, -0.004, 0.001), o.w, o.len, 0.012 + o.h1 * 0.4, 0.75);
      turned(bags.matte, M, out, [[0.014, 0, 0.35], [0.012, (x, y) => h(x, y) * 0.3, 0.6], [0, (x, y) => h(x, y) - 0.005, 0.95], [-0.003, h, 1.5, true]], o.color || C.plate, 1);
      if (!isLow && !o.lid) for (const sx of [-1, 1]) for (const sy of [-1, 1]) screw(topOf(M, o), sx * (o.w / 2 - 0.009), sy * (o.len / 2 - 0.009), 0);
      const L = topOf(M, o);
      if (o.lid) turned(bags.matte, L, rrect(o.w - 0.03, o.len - 0.03, 0.006, seg), [[0, 0, 0.35], [-0.001, 0.0022, 1.35, true]], o.lid, 1);
      return at(L, 0, 0, o.lid ? 0.0022 : 0);
    };

    /* ---------------------------------------------------------------- the cab round the desk: windscreen surround, walls, ceiling, side windows */
    const ceilY = Math.min(win.y1 + 0.13, fr.windY1 - eye.y + 0.13), zBack = 1.0;
    {
      const N = 6, inset = fr.type === 'emu' ? 0.03 : 0.02, x0 = win.x0 + inset, x1 = win.x1 - inset, y0 = win.y0 + 0.005, y1 = win.y1 - 0.01, ti = S.topInset == null ? 0.05 : S.topInset, r = 0.11;
      const outline = [];   // the opening, clockwise seen from the driver's seat, 4 rounded corners with points between them
      const corner = (cx, cy, a0) => { for (let i = 0; i < N; i++) { const a = (a0 - (90 * i) / (N - 1)) * DEG; outline.push([cx + r * Math.cos(a), cy + r * Math.sin(a), Math.cos(a), Math.sin(a)]); } };
      const mids = (a, b) => { for (const t of [0.33, 0.67]) outline.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), a[2], a[3]]); };
      const seq = [[x1 - ti - r, y1 - r, 90], [x1 - r, y0 + r, 0], [x0 + r, y0 + r, -90], [x0 + ti + r, y1 - r, 180]];
      seq.forEach(([cx, cy, a], i) => { corner(cx, cy, a); const p = outline[outline.length - 1], n = seq[(i + 1) % 4], a2 = n[2] * DEG; mids(p, [n[0] + r * Math.cos(a2), n[1] + r * Math.sin(a2)]); });
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const section = (z) => [[wallL(z), floorY], [wallL(z), ceilY - 0.3], [wallL(z) + 0.2, ceilY], [wallR(z) - 0.2, ceilY], [wallR(z), ceilY - 0.3], [wallR(z), floorY]];
      const onSection = (p, z) => {   // the ray from the middle of the windscreen through p meets the lining
        const S2 = section(z), dx = p[0] - cx, dy = p[1] - cy; let best = Infinity;
        for (let i = 0; i < S2.length; i++) { const a = S2[i], b = S2[(i + 1) % S2.length], ex = b[0] - a[0], ey = b[1] - a[1], det = dx * ey - dy * ex; if (Math.abs(det) < 1e-9) continue; const t = ((a[0] - cx) * ey - (a[1] - cy) * ex) / det, u = ((a[0] - cx) * dy - (a[1] - cy) * dx) / det; if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t; }
        return [cx + dx * best, cy + dy * best];
      };
      const zg = glassZ((y0 + y1) / 2), flat = (d, dz) => outline.map((p) => { const x = p[0] + p[2] * d, y = p[1] + p[3] * d; return [x, y, glassZ(y) + dz]; });
      const low = (y, z) => lerp(z, Math.min(z, glassZ(y0) + 0.08), 1 - smooth(y0 - 0.25, y0 - 0.02, y));   // below the sill the front wall stays flat behind the desk
      const blendTo = (t, dz, z) => outline.map((p) => { const q = onSection(p, z), x = lerp(p[0] + p[2] * 0.09, q[0], t), y = lerp(p[1] + p[3] * 0.09, q[1], t); return [x, y, low(y, lerp(glassZ(y) + dz, z, t))]; });
      grid(bags.matte, [flat(-0.004, 0.012), flat(-0.008, 0.024), flat(0.006, 0.034), flat(0.022, 0.032), flat(0.026, 0.02)], { closed: true, color: '#0b0c0e', k: [0.5, 1.2, 2, 1.1, 0.4] });
      const zc = Math.max(zg + 0.34, glassZ(y1) + 0.16), byY = (k) => (i, j) => k[i] * (0.5 + 0.5 * smooth(floorY, DESK_Y + 0.1, rings[i][j][1])), rings = [flat(0.024, 0.024), flat(0.03, 0.052), flat(0.04, 0.06), flat(0.082, 0.064), flat(0.088, 0.058), flat(0.09, 0.044), blendTo(0.12, 0.05, zc), blendTo(0.5, 0.05, zc), blendTo(0.9, 0.02, zc), outline.map((p) => { const q = onSection(p, zc + 0.02); return [q[0], q[1], low(q[1], zc + 0.02)]; })];
      const stations = [zc + 0.08, zc + 0.35, zc + 0.8, zBack];
      for (const z of stations) rings.push(outline.map((p) => { const q = onSection(p, z); return [q[0], q[1], z]; }));
      const lift = (v) => { if (v.y < -0.35) v.set(v.x * 0.5, 0.25, 0.85).normalize(); };   // the ceiling takes the light of the windscreen, not of the dark floor
      grid(bags.matte, rings, { closed: true, color: C.wall, k: byY([0.6, 1.25, 1.2, 1.1, 1.3, 0.5, 0.88, 0.95, 0.88, 0.68, 0.84, 1, 0.95, 0.8]), crease: [2, 3], face: lift, uv: (x, y, z) => [y + 0.5 * x, z + Math.abs(x - cx)] });
      const back = rings[rings.length - 1], bM = bags.matte, b0 = bM.count, wc = TS.cabParts.rgb(C.wall);
      for (const p of back) bM.vert(p[0], p[1], p[2], 0, 0, -1, 0, 0, wc, 0.55, 1);
      for (let i = 1; i < back.length - 1; i++) bM.idx.push(b0, b0 + i, b0 + i + 1);
      const fl = vec(0, floorY + 0.004, -0.4); turned(bags.matte, basis(vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0), fl), rrect(3.2, 3, 0.01, 1), [[0, 0, 1]], C.floor || '#2b2d30', 0.7);

      if (fr.twin) {   // the pillar between the two windscreens, seen from inside: padded, darker than the wall, rubber on both sides
        const px = (fr.divX !== undefined ? fr.divX : fr.windHW * 0.52) - eye.x, ya = y0 - 0.05, yb = y1 + 0.06, dir = vec(0, yb - ya, glassZ(yb) - glassZ(ya)), len = dir.length(); dir.normalize();
        const X = vec(-1, 0, 0), Z = dir, Y = Z.clone().cross(X), P = basis(X, Y, Z, vec(px, ya, glassZ(ya) + 0.025));
        turned(bags.matte, P, rrect(0.088, 0.11, 0.01, 1), [[0, 0, 0.8], [0, len, 0.8]], '#0b0c0e', null);
        turned(bags.matte, at(P, 0, Y.z > 0 ? 0.055 : -0.055, 0), rrect(0.062, 0.05, 0.016, isLow ? 2 : 4), [[0, 0, 0.7], [0, len * 0.5, 1.05], [0, len, 0.8]], C.pillar || C.wall, null);
      }

      /* side windows: rubber seal, frame, the blurred line-side behind the pane */
      const sw = S.sideWindow || {}, zw0 = sw.z0 == null ? zc + 0.2 : sw.z0, zw1 = zw0 + 0.78, wy0 = win.y0 - 0.08, wy1 = Math.min(win.y1 - 0.02, ceilY - 0.32);
      for (const s of [-1, 1]) {
        const a = vec(s < 0 ? wallL(zw0) : wallR(zw0), 0, zw0), b = vec(s < 0 ? wallL(zw1) : wallR(zw1), 0, zw1), X = (s < 0 ? a.clone().sub(b) : b.clone().sub(a)).normalize(), Y = vec(0, 1, 0), Z = X.clone().cross(Y);
        const c = a.clone().add(b).multiplyScalar(0.5); c.y = (wy0 + wy1) / 2;
        const P = basis(X, Y, Z, c.addScaledVector(Z, 0.004)), w = zw1 - zw0, h = wy1 - wy0;
        turned(bags.matte, P, rrect(w + 0.09, h + 0.09, 0.1, isLow ? 3 : 6), [[0, 0, 0.6], [0, 0.012, 0.95], [-0.006, 0.018, 1.35], [-0.028, 0.018, 1.05], [-0.032, 0.012, 0.5]], C.frame || C.wall, null);
        turned(bags.matte, P, rrect(w + 0.028, h + 0.028, 0.075, isLow ? 3 : 6), [[0, 0.012, 0.6], [-0.004, 0.02, 1.9], [-0.016, 0.016, 1], [-0.02, 0.004, 0.4]], '#0c0d0f', null);
        quad(bags.side, at(P, 0, 0, 0.005), w, h, s < 0 ? [0.42, 0, 0, 1] : [0, 0, 0.42, 1], '#ffffff', 0.92);
        turned(bags.matte, at(P, 0, h * 0.08, 0.004), rrect(0.018, h * 0.98, 0.002, 1), [[0, 0, 0.6], [-0.002, 0.012, 1.6]], '#131416', 1);   // the bar of the sliding pane
        if (S.sideBlind !== false) { turned(bags.matte, at(P, 0, h / 2 - 0.05, 0.022), rrect(w + 0.02, 0.1, 0.004, 1), [[0, 0, 0.5], [0, 0.004, 0.9]], C.blind, 0.85); }
      }
      if (S.blind !== false) {   // roller sun blind: cassette, a hand's breadth of cloth, the bar with its pull
        const w = x1 - x0 - 2 * ti - 0.02, mx = (x0 + x1) / 2, drop = S.blind || 0.075, zt = glassZ(y1) + 0.07;
        const P = basis(vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1), vec(mx, y1 + 0.005, zt));
        turned(bags.matte, P, rrect(w + 0.08, 0.055, 0.02, isLow ? 2 : 5), [[0, 0, 0.6], [0, 0.03, 0.95], [-0.012, 0.05, 1.2], [-0.02, 0.053, 1]], C.cassette || C.wall, 0.95);
        turned(bags.matte, at(P, 0, -0.027 - drop / 2, 0.012), rrect(w, drop, 0.002, 1), [[0, 0, 0.8], [0, 0.002, 0.9]], C.blind, 0.92);
        turned(bags.metal, at(P, 0, -0.027 - drop, 0.008), rrect(w + 0.01, 0.014, 0.005, 1), [[0, 0, 0.5], [0, 0.006, 0.9], [-0.002, 0.01, 1.4]], '#8e9398', 1);
      }
    }
    const wallPoint = (s, z, y, out) => {   // panel frame on a side wall (x along it, y up)
      const a = vec(s < 0 ? wallL(z - 0.05) : wallR(z - 0.05), 0, z - 0.05), b = vec(s < 0 ? wallL(z + 0.05) : wallR(z + 0.05), 0, z + 0.05), X = (s < 0 ? a.clone().sub(b) : b.clone().sub(a)).normalize(), Y = vec(0, 1, 0), Z = X.clone().cross(Y);
      return basis(X, Y, Z, vec(s < 0 ? wallL(z) : wallR(z), y, z).addScaledVector(Z, out || 0.004));
    };

    /* panel frame on the lining between windscreen and side wall, t = 0 (windscreen) .. 1 (wall); it leans with the windscreen (y = height from the eye) */
    const cornerPanel = (s, t) => {
      const inset = S.topInset == null ? 0.05 : S.topInset, z1 = Math.max(glassZ((win.y0 + win.y1) / 2) + 0.34, glassZ(win.y1) + 0.16);
      const p = (u, y) => { const xs = (s < 0 ? win.x0 - 0.07 : win.x1 + 0.07) - s * inset * ((y - win.y0) / (win.y1 - win.y0)); return vec(lerp(xs, s < 0 ? wallL(z1) : wallR(z1), u), y, lerp(glassZ(y) + 0.05, z1, u)); };
      const o = p(t, 0), Y = p(t, 1).sub(o).normalize(), X = p(1, 0.3).sub(p(0, 0.3)).multiplyScalar(s).normalize(); X.addScaledVector(Y, -X.dot(Y)).normalize();
      const Z = X.clone().cross(Y);
      return basis(X, Y, Z, o.addScaledVector(Z, 0.008));
    };

    /* ---------------------------------------------------------------- the layout of this type */
    const kit = { C, S, fr, bags, at, basis, vec, deskM, facets, faceH, lipY, win, glassZ, wallL, wallR, wallPoint, cornerPanel, ceilY, isLow, isHigh, round, seg, plate, screw, print, label, cap, button, toggle, knob, gauge, screen, speedo, handset, gooseneck, paper, extinguisher, rail, make, lamp, lampRow, wedge, turned, rrect, circle, tube, quad, shadow, grid, atlas, DESK_Y, floorY };
    const mark = () => Object.fromEntries(['matte', 'metal', 'print'].map((k) => [k, bags[k].count]));
    const before = mark();
    S.face(kit);
    const after = mark();
    /* the hood shades the upper part of everything on the instrument face */
    for (const name of Object.keys(before)) {
      const b = bags[name], top = lipY - 0.012;
      for (let i = before[name]; i < after[name]; i++) { const y = b.pos[i * 3 + 1], k = 0.55 + 0.45 * smooth(0.005, 0.075, top - y); for (let c = 0; c < 3; c++) b.col[i * 3 + c] *= k; }
    }
    S.desk(kit);
    if (S.around) S.around(kit);

    /* the seat (behind the eye, seen when the driver looks down) */
    {
      const P = basis(vec(1, 0, 0), vec(0, 0, -1), vec(0, 1, 0), vec(0, floorY + 0.42, 0.24));
      turned(bags.matte, P, rrect(0.5, 0.5, 0.1, isLow ? 2 : 5), [[-0.02, 0, 0.4], [0, 0.03, 0.75], [0, 0.07, 1], [-0.03, 0.1, 1.15], [-0.08, 0.105, 1]], S.seat, 0.95);
      turned(bags.matte, basis(vec(1, 0, 0), vec(0, 1, 0), vec(0, 0, 1), vec(0, floorY + 0.86, 0.46)), rrect(0.48, 0.72, 0.1, isLow ? 2 : 5), [[0, 0, 0.7], [0, 0.08, 0.6]], S.seat, 0.6);
      turned(bags.matte, at(P, 0, 0, -0.42), circle(0.05, 10), [[0.05, 0, 0.5], [0, 0.06, 0.6], [0, 0.42, 0.4]], '#1b1c1f', null);
    }

    {   // footrest and dead man's pedal in the footwell
      const F = basis(vec(1, 0, 0), vec(0, 0.45, -0.89).normalize(), vec(0, 0.89, 0.45).normalize(), vec(0, floorY + 0.14, -0.82));
      turned(bags.metal, F, rrect(0.46, 0.3, 0.01, 1), [[0, 0, 0.5], [0, 0.015, 0.8], [-0.004, 0.018, 1.2]], '#6a7076', 0.7);
      turned(bags.matte, at(F, 0.08, 0, 0.018), rrect(0.13, 0.22, 0.012, seg), [[0, 0, 0.5], [0, 0.02, 0.9], [-0.004, 0.024, 1.4]], '#1c1d20', 0.9);
      for (let i = 0; i < 5; i++) quad(bags.print, at(F, 0.08, -0.08 + i * 0.04, 0.0428), 0.1, 0.012, atlas.uv.white, '#0c0d0e', 1);
    }

    /* ---------------------------------------------------------------- bake */
    const bake = (name, m, order) => { if (!bags[name].count) return null; const mesh = new T.Mesh(geo(bags[name].build()), m); mesh.name = 'cab-' + name; if (order) mesh.renderOrder = order; interior.add(mesh); return mesh; };
    bake('matte', matMatte); bake('metal', matMetal); bake('side', matSide); bake('shadow', matShadow, 1);
    const spill = bake('spill', matSpill, 2); bake('print', matPrint, 3); bake('glow', matGlow, 3);
    const lampMesh = bake('lamps', matGlow, 3), lampCol = lampMesh.geometry.attributes.color, lampLevel = {};

    group.userData.eye = eye;
    group.userData.eyeLookAt = new T.Vector3(eye.x, eye.y, eye.z - 10);
    group.userData.frame = { type: fr.type, zF, floor: fr.floor, eyeY: eye.y, eyeZ: eye.z, windHW: fr.windHW, windY0: fr.windY0, windY1: fr.windY1, deskFrontY: eye.y + DESK_Y, deskRearZ: eye.z - 0.62 };

    const tmpA = new T.Vector3(), tmpB = new T.Vector3(), tmpPlane = new T.Plane();
    return {
      group, own, scale, mfdList, needlePivot, limitPivot, targetPivot, hoverable, halos, hitMeshes, baseEm,
      doorMats: { left: parts.left, right: parts.right }, ebMat: parts.eb, hornMat: parts.horn, parkMat: parts.parking, announceMat: parts.announce, lightKnob: parts.lights, wiperKnob: parts.wipers,
      setLever(notch) {
        const n = clamp(notch, LEVER_MIN, LEVER_MAX), y = n < NOTCH_EB + 1 ? lerp(yOf(NOTCH_EB), yOf(NOTCH_EB + 1), n - NOTCH_EB) : yOf(n);
        for (const p of levers) p.rotation.x = -Math.atan((y - gateLen / 2) / LEVER_PIVOT);
        pointer.position.y = y;
      },
      pressHorn(on) { parts.hornCap.position.y = on ? 0.0005 : 0.004; },
      setLamp(role, v) {
        if (lampLevel[role] === v) return;
        lampLevel[role] = v;
        const c = lampBase[role], k = 0.16 + 1.05 * Math.min(1, v / 1.6);
        for (let i = lampAt[role]; i < lampAt[role] + 4; i++) lampCol.setXYZ(i, c[0] * k, c[1] * k, c[2] * k);
        lampCol.needsUpdate = true;
      },
      setNight(k) {
        matMatte.emissive.copy(NIGHT.matte0).lerp(NIGHT.matte1, k); matMetal.emissive.copy(NIGHT.metal0).lerp(NIGHT.metal1, k); matPrint.emissive.copy(NIGHT.print0).lerp(NIGHT.print1, k);
        matMatte.envMapIntensity = 0.55 * (1 - 0.9 * k); matMetal.envMapIntensity = 1.5 * (1 - 0.88 * k);
        matGlow.color.setScalar(0.92 - 0.12 * k); matSide.color.setScalar(1 - 0.955 * k); matSpill.opacity = 0.55 * k; spill.visible = k > 0.05;
      },
      roll(metres) { matSide.map.offset.x = (matSide.map.offset.x + metres / SIDE_VIEW_M) % 1; },
      notchOnPlate(raycaster) {
        tmpA.set(0, 0, 1).transformDirection(gateFrame.matrixWorld);
        tmpB.set(0, 0, 0.002).applyMatrix4(gateFrame.matrixWorld);
        const p = raycaster.ray.intersectPlane(tmpPlane.setFromNormalAndCoplanarPoint(tmpA, tmpB), tmpA);
        if (!p) return null;
        const y = gateFrame.worldToLocal(tmpA).y;
        let best = 0, bestD = Infinity;
        for (let n = LEVER_MIN; n <= LEVER_MAX; n++) { const d = Math.abs(yOf(n) - y); if (d < bestD) { bestD = d; best = n; } }
        return best;
      },
      controlPoint(id, notch) {
        if (id === 'lever') return gateFrame.localToWorld(new T.Vector3(plateX, yOf(notch == null ? 0 : notch), 0.002));
        return frames[id] ? frames[id].localToWorld(new T.Vector3(0, 0.012, 0)) : null;
      },
    };
  }

  TS.cabTrain = { build, STYLES };
})();
