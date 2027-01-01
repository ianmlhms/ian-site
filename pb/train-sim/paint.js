/* Lokféierer: the painted look of everything that is built (TS.paint): walls, concrete, paving, glass, house fronts.
 *
 * Small additions to the materials of the other files (Lambert / Standard + onBeforeCompile), in world metres, so they are sharp at any distance and need no extra mesh and no picture:
 *   TS.paint.wall(material, { glass, grid, deep })   weathered plaster / concrete; glass: the blue panes of the material's own texture mirror the sky and lie in the wall
 *                                                    (grid = [columns, rows] of a texture atlas: the view into a window never leaves its cell)
 *   TS.paint.ground(material)                        painted ground seen from close by: slab joints, asphalt grain, grass, chosen by the colour underneath
 *   TS.paint.mirror(material, share, upOnly)         plain glass and rail heads mirror the sky
 *   TS.paint.soffit(material)                        the underside of a canopy or a hall roof: panels with joints instead of one grey sheet
 *   TS.paint.tools(material)                         only the shader functions (sky mirror, weathering) for a material that paints itself
 *   TS.paint.house()                                 house fronts from four numbers per vertex (aWall, aHouse): windows with depth, shutters, doors, shops, balconies
 *   TS.paint.stones(ctx, w, h, seed)                 crushed stone on a canvas (the ballast of every track)
 *   TS.paint.pane / masonry                          a window pane, coursed stone on the canvas of a facade
 * The material functions return the material.  At quality 'low' (TS.paint.setQuality) the additions are left out or cut down. */
(function () {
  'use strict';
  const TS = (window.TS = window.TS || {});
  const T = THREE;
  const NOISE_PX = 128;
  let lite = false;
  let noiseTex = null;

  function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* tileable noise: R soft clouds, G single grains, B large soft clouds, A grains of ~3 px */
  function noiseTexture() {
    if (noiseTex) return noiseTex;
    const n = NOISE_PX;
    const data = new Uint8Array(n * n * 4);
    const layer = (cells, seed) => {
      const r = mulberry(seed);
      const g = Array.from({ length: cells * cells }, r);
      return (x, y) => {
        const u = (x / n) * cells; const v = (y / n) * cells;
        const i = Math.floor(u); const j = Math.floor(v);
        const fx = u - i; const fy = v - j; const sx = fx * fx * (3 - 2 * fx); const sy = fy * fy * (3 - 2 * fy);
        const at = (a, b) => g[((b + cells) % cells) * cells + ((a + cells) % cells)];
        return (at(i, j) * (1 - sx) + at(i + 1, j) * sx) * (1 - sy) + (at(i, j + 1) * (1 - sx) + at(i + 1, j + 1) * sx) * sy;
      };
    };
    const a = layer(8, 1); const b = layer(16, 2); const c = layer(32, 3); const d = layer(4, 4); const e = layer(8, 5); const f = layer(48, 6);
    const r = mulberry(9);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4;
      data[o] = 255 * (a(x, y) * 0.5 + b(x, y) * 0.3 + c(x, y) * 0.2);
      data[o + 1] = 255 * r();
      data[o + 2] = 255 * (d(x, y) * 0.65 + e(x, y) * 0.35);
      data[o + 3] = 255 * f(x, y);
    }
    noiseTex = new T.DataTexture(data, n, n, T.RGBAFormat, T.UnsignedByteType);
    noiseTex.wrapS = noiseTex.wrapT = T.RepeatWrapping;
    noiseTex.magFilter = T.LinearFilter; noiseTex.minFilter = T.LinearMipmapLinearFilter; noiseTex.generateMipmaps = true;
    noiseTex.needsUpdate = true;
    return noiseTex;
  }

  /* crushed stone, one stone = 4 to 7 cm (at about 170 px per metre): each with its own grey, a light upper edge and its shade below; drawn again over the border, so the tile has no seam */
  function stones(ctx, w, h, seed) {
    const rnd = mulberry(seed);
    const tones = ['#8f8b84', '#a39e94', '#7b7770', '#989083', '#6b6862', '#b0aa9e', '#877a6b'];
    ctx.fillStyle = '#5d5953';
    ctx.fillRect(0, 0, w, h);
    const step = Math.sqrt(w * h) / 57;
    for (let gy = 0; gy < h; gy += step) for (let gx = 0; gx < w; gx += step) {
      const x = gx + rnd() * step; const y = gy + rnd() * step;
      const rx = step * (0.45 + rnd() * 0.4); const ry = rx * (0.6 + rnd() * 0.35); const turn = rnd() * 3.14;
      const tone = tones[Math.floor(rnd() * tones.length)];
      const wrapX = x < 10 ? [0, w] : x > w - 10 ? [0, -w] : [0]; const wrapY = y < 10 ? [0, h] : y > h - 10 ? [0, -h] : [0];
      wrapX.forEach((ox) => wrapY.forEach((oy) => {
        const blob = (dx, dy, k, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.ellipse(x + ox + dx, y + oy + dy, rx * k, ry * k, turn, 0, 6.3); ctx.fill(); };
        blob(1.2, 1.6, 1, 'rgba(24,22,20,0.42)'); blob(0, 0, 1, tone); blob(-0.8, -1, 0.6, 'rgba(255,250,238,0.16)');
      }));
    }
  }

  /* ---------------------------------------------------------------- parts of painted facades (canvas) */
  const GLASS = '#2c4056';           // blue on purpose: wall({ glass }) finds the panes by it and lets them mirror the sky
  /* the glass of a window without its frame: a dark room, in some of them curtains or a blind, the shade of the lintel and of one jamb (arched: the top half circle is clipped) */
  function pane(ctx, x, y, w, h, rnd, arched) {
    ctx.save(); ctx.beginPath();
    if (arched) { ctx.moveTo(x, y + h); ctx.lineTo(x, y + w / 2); ctx.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); ctx.lineTo(x + w, y + h); } else ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.fillStyle = GLASS; ctx.fillRect(x, y, w, h);
    const veil = rnd(); ctx.fillStyle = 'rgba(226,218,198,0.8)';
    if (veil < 0.3) { ctx.fillRect(x, y, w * 0.24, h); ctx.fillRect(x + w * 0.76, y, w * 0.24, h); } else if (veil < 0.5) ctx.fillRect(x, y, w, h * (0.2 + rnd() * 0.3));
    ctx.fillStyle = 'rgba(8,8,12,0.5)'; ctx.fillRect(x, y, w, h * 0.07); ctx.fillStyle = 'rgba(8,8,12,0.32)'; ctx.fillRect(x, y, w * 0.08, h);
    ctx.restore();
  }
  /* coursed stone: rows of blocks that differ a little, thin joints; the tile repeats in both directions */
  function masonry(ctx, w, h, base, row, rnd) {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const rows = Math.max(1, Math.round(h / row)); const rh = h / rows;
    for (let k = 0; k < rows; k++) {
      const n = Math.max(1, Math.round(w / (rh * (1.6 + rnd() * 0.9)))); const bw = w / n; const shift = (k % 2) * bw * 0.5;
      for (let i = 0; i < n; i++) {
        const t = rnd() - 0.5; ctx.fillStyle = (t > 0 ? 'rgba(255,246,224,' : 'rgba(44,34,20,') + (Math.abs(t) * 0.26).toFixed(3) + ')';
        [i * bw + shift, i * bw + shift - w].forEach((x) => ctx.fillRect(x, k * rh, bw - 1, rh - 1));
        ctx.fillStyle = 'rgba(50,40,26,0.2)'; ctx.fillRect((i * bw + shift) % w, k * rh, 1, rh);
      }
      ctx.fillStyle = 'rgba(50,40,26,0.2)'; ctx.fillRect(0, (k + 1) * rh - 1, w, 1);
    }
  }

  /* ---------------------------------------------------------------- shared shader parts */
  const VERT_COMMON = '#include <common>\nvarying vec3 vPw; varying vec3 vPn;';
  const VERT_MAIN = `#include <begin_vertex>
    #ifdef USE_INSTANCING
    vPw = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz; vPn = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
    #else
    vPw = (modelMatrix * vec4(transformed, 1.0)).xyz; vPn = mat3(modelMatrix) * normal;
    #endif`;
  const FRAG_COMMON = `#include <common>
    varying vec3 vPw; varying vec3 vPn;
    uniform sampler2D uPaint;
    vec3 gPane = vec3(0.0);                                        // light that comes from a pane: the mirrored sky by day, the lamp behind it at night
    float ph(float n) { return fract(sin(n * 127.1) * 43758.5453); }
    float ph2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    vec2 paintPlane(vec3 n) { return abs(n.y) > 0.7 ? vPw.xz : vec2(abs(n.x) > abs(n.z) ? vPw.z : vPw.x, vPw.y); }`;
  /* the sky a pane mirrors takes its light from the fog colour: that is the horizon of this hour and this weather */
  const FRAG_SKY = `
    float paintDusk() {
      #ifdef USE_FOG
      return 1.0 - smoothstep(0.03, 0.14, dot(fogColor, vec3(0.3, 0.59, 0.11)));
      #else
      return 0.0;
      #endif
    }
    vec3 paintMirror(vec3 look, vec3 n) {
      #ifdef USE_FOG
      vec3 r = reflect(look, n);
      float along = r.x / (abs(r.x) + abs(r.z) + 0.01) + (vPw.x + vPw.z) * 0.006;
      float roofs = -0.03 + 0.34 * texture2D(uPaint, vec2(along * 0.55, 0.37)).r;
      vec3 sky = mix(fogColor * 1.02, fogColor * vec3(0.45, 0.66, 0.98), smoothstep(0.05, 0.75, r.y));
      sky = mix(sky, fogColor * 1.25, 0.55 * smoothstep(0.5, 0.72, texture2D(uPaint, vec2(along * 0.4, r.y * 0.5)).b));
      return mix(fogColor * vec3(0.16, 0.18, 0.17), sky, smoothstep(roofs - 0.03, roofs + 0.03, r.y)) * (0.22 + 0.62 * pow(1.0 - clamp(-dot(look, n), 0.0, 1.0), 2.5));
      #else
      return vec3(0.0);
      #endif
    }`;
  const TONE = `
    vec3 paintTone(vec2 q, bool up) {
      vec4 near = texture2D(uPaint, q * 0.9); vec4 far = texture2D(uPaint, q * 0.023 + 0.3);
      float run = up ? 0.0 : smoothstep(0.5, 0.78, texture2D(uPaint, vec2(q.x * 0.31, q.y * 0.017)).r);
      return (1.0 + 0.2 * (far.r - 0.5) + 0.26 * (far.b - 0.5) + 0.14 * (near.g - 0.5) + 0.06 * (near.r - 0.5) - 0.1 * run) * mix(vec3(1.03, 1.0, 0.95), vec3(0.97, 1.0, 1.03), far.b);
    }`;

  /* the materials of infra.js live as long as the page: a change of quality compiles them again */
  const painted = new Set();
  const chain = (material, key, edit, always) => {
    const prev = material.onBeforeCompile; const prevKey = material.customProgramCacheKey;
    material.onBeforeCompile = (sh, renderer) => {
      prev.call(material, sh, renderer);
      if (lite && !always) return;
      sh.uniforms.uPaint = { value: noiseTexture() };
      edit(sh);
    };
    material.customProgramCacheKey = () => prevKey.call(material) + '|' + key + (lite ? '|lite' : '');
    painted.add(material);
    material.addEventListener('dispose', () => painted.delete(material));
    return material;
  };
  function setQuality(quality) {
    const next = quality === 'low';
    if (next === lite) return;
    lite = next;
    painted.forEach((m) => { m.needsUpdate = true; });
  }
  const withPlane = (sh, extra) => {
    if (sh.fragmentShader.includes('uniform sampler2D uPaint')) return; // painted twice: declared once, else the shader fails without a word and the mesh is gone
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_COMMON).replace('#include <begin_vertex>', VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FRAG_COMMON + TONE).replace('#include <fog_pars_fragment>', '#include <fog_pars_fragment>\n' + (extra || ''));
  };

  /* ---------------------------------------------------------------- weathered walls, and the panes painted on them */
  function wall(material, o) {
    const opt = o || {};
    const grid = opt.grid; const deep = (opt.deep || 0.2).toFixed(2);
    const pane = `
      if (abs(pn.y) < 0.35 && dot(vPw - cameraPosition, vPw - cameraPosition) < 90000.0) {
        vec3 look = normalize(vPw - cameraPosition);
        float glass = smoothstep(1.22, 1.5, sampledDiffuseColor.b / max(sampledDiffuseColor.r, 0.004));
        // the same look goes on to the pane, which lies behind the wall: how far that is on the texture comes from the screen derivatives
        vec3 into = look / max(0.2, -dot(look, pn)); into = (into - pn * dot(into, pn)) * ${deep};
        vec3 px = dFdx(vPw); vec3 py = dFdy(vPw); float xx = dot(px, px); float yy = dot(py, py); float xy = dot(px, py); float det = xx * yy - xy * xy;
        vec2 ux = dFdx(vMapUv); vec2 uy = dFdy(vMapUv);
        if (glass > 0.02 && det > 1e-12) {
          float ix = dot(into, px); float iy = dot(into, py);
          vec2 uv2 = vMapUv + ux * ((ix * yy - iy * xy) / det) + uy * ((iy * xx - ix * xy) / det);
          ${grid ? `vec2 grid = vec2(${grid[0].toFixed(1)}, ${grid[1].toFixed(1)}); vec2 cell = floor(vMapUv * grid); uv2 = clamp(uv2, (cell + 0.02) / grid, (cell + 0.98) / grid);` : ''}
          vec3 back = textureGrad(map, uv2, ux, uy).rgb;
          float still = smoothstep(1.22, 1.5, back.b / max(back.r, 0.004));
          diffuseColor.rgb = mix(diffuseColor.rgb, vColorPaint * mix(back * 0.42, back * 0.62, still), glass);
          gPane = paintMirror(look, pn) * glass * mix(0.25, 1.0, still);
          tone = mix(tone, vec3(1.0), glass);
        }
      }`;
    return chain(material, 'paint-wall1' + (opt.glass ? 'g' + deep + (grid || '') : ''), (sh) => {
      withPlane(sh, opt.glass ? FRAG_SKY : '');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            vec3 pn = normalize(vPn); if (dot(pn, vPw - cameraPosition) > 0.0) pn = -pn;
            vec3 tone = paintTone(paintPlane(pn), pn.y > 0.7);
            ${opt.glass ? `
            #if defined( USE_COLOR )
            vec3 vColorPaint = vColor;
            #else
            vec3 vColorPaint = diffuse;
            #endif
            #ifdef USE_MAP
            ${pane}
            #endif` : ''}
            diffuseColor.rgb *= tone;
          }`);
      if (opt.glass) sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gPane;');
    });
  }

  /* ---------------------------------------------------------------- painted ground close by */
  function ground(material) {
    return chain(material, 'paint-ground1', (sh) => {
      withPlane(sh);
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 c = diffuseColor.rgb; float l = dot(c, vec3(0.33)); float hi = max(c.r, max(c.g, c.b)); float lo = min(c.r, min(c.g, c.b));
          float grey = 1.0 - smoothstep(0.34, 0.5, (hi - lo) / max(hi, 0.01));
          float paved = grey * smoothstep(0.24, 0.34, l); float tar = grey * (1.0 - smoothstep(0.17, 0.25, l));
          vec2 q = vPw.xz; float fw = max(length(dFdx(q)), length(dFdy(q)));
          vec2 s = vec2(q.x / 0.4, q.y / 0.8 + 0.5 * mod(floor(q.x / 0.4), 2.0)); vec2 f = fract(s);
          float joint = smoothstep(0.0, 0.05, min(f.x, 1.0 - f.x)) * smoothstep(0.0, 0.025, min(f.y, 1.0 - f.y));
          float near = 1.0 - smoothstep(0.03, 0.16, fw);
          float slab = mix(1.0, mix(0.74, 0.9 + 0.2 * ph2(floor(s)), joint), near);
          float grain = texture2D(uPaint, q * 1.6).g - 0.5; float clump = texture2D(uPaint, q * 0.35).a - 0.5; float wide = texture2D(uPaint, q * 0.035).r - 0.5;
          float k = mix(1.0 + 0.3 * clump + 0.28 * grain + 0.3 * wide, 1.0 + 0.16 * grain + 0.14 * clump + 0.32 * wide, clamp(paved + tar, 0.0, 1.0));
          diffuseColor.rgb *= k * mix(1.0, slab, paved);
        }`);
    });
  }

  /* ---------------------------------------------------------------- smooth things: panes of plain glass, and rail heads (share < 1, only what looks up) */
  function mirror(material, share, upOnly) {
    return chain(material, 'paint-mirror1' + share + (upOnly ? 'u' : ''), (sh) => {
      withPlane(sh, FRAG_SKY);
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 pn = normalize(vPn); vec3 look = normalize(vPw - cameraPosition); if (dot(pn, look) > 0.0) pn = -pn;
          totalEmissiveRadiance += paintMirror(look, pn) * ${share.toFixed(2)}${upOnly ? ' * smoothstep(0.9, 0.97, pn.y)' : ''};
        }`);
    });
  }

  /* ---------------------------------------------------------------- only the functions above, for a material with a shader of its own (luxtram-facades.js): it asks for PAINT_ON and adds to gPane */
  function tools(material) {
    return chain(material, 'paint-tools1', (sh) => {
      withPlane(sh, FRAG_SKY);
      sh.fragmentShader = ('#define PAINT_ON\n' + sh.fragmentShader).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gPane;');
    });
  }

  /* ---------------------------------------------------------------- canopy decks and hall roofs: sheets of 0.6 x 3 m along the platform (in the frame of the station, which is turned to its track) */
  function soffit(material) {
    return chain(material, 'paint-soffit1', (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSheet;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSheet = vec3(position.xz, abs(normal.y));');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSheet;').replace('#include <color_fragment>', `#include <color_fragment>
        float sheetTone = 1.0;
        if (vSheet.z > 0.4) {
          vec2 s = vSheet.xy / vec2(0.6, 3.0); vec2 fw = max(fwidth(s), vec2(0.0001)); vec2 f = abs(fract(s) - 0.5);
          vec2 seam = smoothstep(vec2(0.5) - vec2(0.035, 0.012) - fw, vec2(0.5) - vec2(0.02, 0.006) + fw, f) * (1.0 - smoothstep(0.15, 0.6, fw));
          float one = fract(sin(dot(floor(s), vec2(12.9898, 78.233))) * 43758.5453);
          sheetTone = (1.0 - 0.34 * max(seam.x, seam.y)) * (0.95 + 0.1 * one);
          diffuseColor.rgb *= sheetTone;
        }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= sheetTone;');
    });
  }

  /* ---------------------------------------------------------------- house fronts
   * aWall  = (x along the wall, y over the ground, width of the wall, height of the eaves over the ground), metres
   * aHouse = (kind, seed 0..1, storey height, 1 = a wall that starts on a roof: a dormer, a tower)
   * kind: 0 old village house (stone frames, shutters), 1 newer house, 2 flats with balconies, 3 brick house, 4 shop on the ground floor, 5 shed / hall */
  const HOUSE_BODY = `
    {
      vec3 look = vPw - cameraPosition; float away = length(look); look /= away;
      vec3 n = normalize(vPn); if (dot(n, look) > 0.0) n = -n;
      float x = vWall.x; float y = vWall.y; float W = vWall.z; float H = vWall.w;
      float kind = floor(vHouse.x + 0.5); float seed = vHouse.y; float fh = vHouse.z; bool upper = vHouse.w > 0.5;
      float ax = clamp(0.7 * length(vec2(dFdx(x), dFdy(x))), 0.004, 0.6); float ay = clamp(0.7 * length(vec2(dFdx(y), dFdy(y))), 0.004, 0.6);
      #define OVX(e, v) smoothstep((e) - ax, (e) + ax, v)
      #define OVY(e, v) smoothstep((e) - ay, (e) + ay, v)
      #define INX(h, v) (1.0 - OVX(h, abs(v)))
      #define INY(h, v) (1.0 - OVY(h, abs(v)))
      float k1 = ph(seed * 43.0 + 0.1); float k2 = ph(seed * 13.0 + 0.7); float k3 = ph(seed * 31.0 + 0.3); float kw = ph(seed * 7.0 + floor(W * 10.0) * 0.13);
      vec3 base = diffuseColor.rgb;
      bool old = kind < 0.5; bool flats = kind > 1.5 && kind < 2.5; bool brick = kind > 2.5 && kind < 3.5; bool shop = kind > 3.5 && kind < 4.5; bool shed = kind > 4.5;
      vec3 trim = old ? (k1 < 0.5 ? vec3(0.66, 0.50, 0.30) : vec3(0.72, 0.68, 0.58)) : brick ? vec3(0.72, 0.69, 0.60) : k1 < 0.65 ? vec3(0.82, 0.82, 0.79) : vec3(0.10, 0.11, 0.12);
      vec3 col = base * paintTone(vec2(x + seed * 50.0, y), false);
      float glass = 0.0; float lit = 0.0;
      if (shed) {
        float wave = 0.5 + 0.5 * sin(x * 12.0); col *= mix(0.95, 0.84 + 0.2 * wave, 1.0 - smoothstep(0.06, 0.25, ax));
        float cells = max(1.0, floor(W / 4.5)); float cw = W / cells; float fi = floor(x / cw); float dx = x - (fi + 0.5) * cw;
        float strip = INX(cw * 0.5 - 0.35, dx) * INY(0.42, y - min(H - 0.9, 3.9)) * step(2.6, H);
        float bars = INX(0.035, abs(dx) - cw * 0.17);
        col = mix(col, mix(vec3(0.07, 0.085, 0.10), vec3(0.45), bars), strip); glass = strip * (1.0 - bars) * 0.9;
        float gate = step(ph2(vec2(fi, seed * 9.0)), 0.3) * step(5.0, W) * float(!upper) * INX(min(1.7, cw * 0.5 - 0.3), dx) * (1.0 - OVY(min(3.0, H - 1.2), y));
        col = mix(col, (k2 < 0.5 ? vec3(0.42, 0.44, 0.46) : vec3(0.20, 0.27, 0.34)) * (0.82 + 0.18 * step(0.14, fract(y / 0.42))), gate);
      } else {
        float bay = old ? 2.75 : flats ? 3.0 : brick ? 2.5 : shop ? 2.9 : 3.3;
        float cells = max(1.0, floor(W / bay + 0.45)); float cw = W / cells; float fi = clamp(floor(x / cw), 0.0, cells - 1.0); float dx = x - (fi + 0.5) * cw;
        float row = floor(y / fh); float ly = y - row * fh; float id = fi * 3.0 + row * 17.0;
        float who = ph2(vec2(id, seed * 5.0));
        bool ground0 = row < 0.5 && !upper;
        float fits = step(0.0, row) * step((row + 1.0) * fh, H + 0.3);
        vec2 hole = vec2(min(old ? 0.48 : flats ? 0.72 : brick ? 0.52 : 0.52 + 0.34 * k2, cw * 0.5 - 0.3), old ? 0.72 : flats ? 0.68 : brick ? 0.78 : 0.63);
        vec2 p = vec2(dx, ly - min(0.92 + hole.y, fh - 0.42 - hole.y));
        float on = fits * step(0.2, hole.x) * step(1.3, W) * step(ph2(vec2(fi + (flats ? 0.0 : row * 5.0), seed * 17.0)), 0.9);
        // the door and the garage on the ground
        float doorAt = floor(kw * cells); float door = float(ground0 && !shop) * step(4.0, W) * step(0.3, kw) * step(abs(fi - doorAt), 0.5) * step(2.3, H);
        float gate = float(ground0 && !shop && !old) * step(8.0, W) * step(0.62, k3) * step(abs(fi - mod(doorAt + 1.0, cells)), 0.5) * step(2.3, H);
        on *= 1.0 - max(door, gate);
        float shopRow = float(ground0 && shop) * step(3.2, H);
        on *= 1.0 - shopRow;
        #ifndef PAINT_LITE
        vec3 along = normalize(vec3(n.z, 0.0, -n.x) + vec3(1e-5, 0.0, 0.0)); along *= sign(dFdx(x) * dot(dFdx(vPw), along) + dFdy(x) * dot(dFdy(vPw), along) + 1e-9);
        vec2 slant = clamp(vec2(dot(look, along), look.y) / max(0.14, -dot(look, n)), -4.0, 4.0);
        #else
        vec2 slant = vec2(0.0);
        #endif
        // plinth, corner stones, a band between the floors, the shade of the eaves
        float plinth = upper ? 0.0 : 1.0 - OVY(0.5, y);
        col = mix(col, (old ? vec3(0.47, 0.41, 0.31) : base * vec3(0.52, 0.52, 0.53)) * (0.95 + (old ? 0.2 : 0.06) * (ph2(floor(vec2(x / 0.55 + 0.5 * mod(floor(y / 0.28), 2.0), y / 0.28)) + seed) - 0.25)), plinth);
        // a building on a slope: below the ground floor the wall goes on, with small cellar windows
        float cellar = upper ? 0.0 : 1.0 - OVY(-0.35, y); col = mix(col, (old ? vec3(0.52, 0.46, 0.36) : base * 0.8) * paintTone(vec2(x + seed * 50.0, y), false), cellar);
        float hatch = INX(min(0.42, cw * 0.5 - 0.3), dx) * INY(0.24, y + 0.85) * step(1.5, W) * cellar; col = mix(col, mix(vec3(0.05, 0.06, 0.07), trim * 0.8, max(INX(0.025, dx), OVX(0.35, abs(dx)))), hatch); glass = max(glass, hatch * 0.5);
        if (brick) { vec2 bq = vec2(x / 0.22 + 0.5 * mod(floor(y / 0.075), 2.0), y / 0.075); vec2 bf = fract(bq); col *= mix(0.93, (0.78 + 0.36 * ph2(floor(bq))) * mix(1.25, 1.0, step(0.09, bf.x) * step(0.16, bf.y)), 1.0 - smoothstep(0.012, 0.05, max(ax, ay))); }
        float corner = min(x, W - x);
        if (old && k2 < 0.55 && !upper) col = mix(col, trim * (0.88 + 0.2 * ph(floor(y / 0.33) + seed)), step(3.5, W) * (1.0 - OVX(0.26 + 0.17 * step(0.5, fract(y / 0.66)), corner)) * (1.0 - plinth) * (1.0 - OVY(H, y)));
        if (flats || (shop && row > 0.5)) col = mix(col, base * 1.08, INY(0.09, ly - 0.09) * step(0.5, row) * (1.0 - OVY(H - 0.1, y)) * 0.8);
        col *= 1.0 - 0.3 * smoothstep(H - 0.75, H - 0.05, y) * (1.0 - smoothstep(H, H + 0.1, y));
        // the window: frame, sill and its shade, then what lies behind the wall
        float band = old || brick ? 0.14 : 0.06;
        float inner = INX(hole.x, p.x) * INY(hole.y, p.y) * on;
        float frame = INX(hole.x + band, p.x) * INY(hole.y + band, p.y) * on;
        col = mix(col, trim, frame * (old || brick ? 1.0 : 0.85));
        float below = p.y + hole.y;
        col = mix(col, trim * 1.06, INX(hole.x + band + 0.07, p.x) * INY(0.05, below + 0.09) * on);
        col *= 1.0 - 0.34 * INX(hole.x + band + 0.05, p.x) * INY(0.06, below + 0.21) * on;
        vec2 g = p + slant * (old ? 0.2 : 0.15);
        float side = clamp(OVX(hole.x, abs(g.x)) + OVY(hole.y, abs(g.y)), 0.0, 1.0);
        float bars = max(max(OVX(hole.x - 0.07, abs(g.x)), OVY(hole.y - 0.07, abs(g.y))), old || flats || hole.x > 0.66 || brick ? INX(0.03, g.x) : 0.0);
        if (old || brick) bars = max(bars, INY(0.022, g.y - hole.y * 0.36));
        vec3 room = vec3(0.035, 0.038, 0.045);
        float cloth = step(0.42, who) * OVX(hole.x * (0.3 + 0.45 * ph(who * 9.0)), abs(g.x));
        room = mix(room, vec3(0.50, 0.48, 0.42) * (0.82 + 0.18 * sin(g.x * 70.0)), cloth * 0.75);
        float blind = float(!old) * step(who, 0.3) * OVY(hole.y * (1.0 - 5.0 * who), g.y);
        room = mix(room, vec3(0.60, 0.60, 0.57) * (0.86 + 0.14 * step(0.25, fract(y * 9.0))), blind);
        vec3 inside = mix(room, k3 < 0.72 ? vec3(0.80, 0.80, 0.76) : vec3(0.13, 0.08, 0.05), bars);
        inside = mix(inside, (old ? trim : base) * (g.y > hole.y ? 0.34 : g.y < -hole.y ? 0.95 : 0.6), side);
        col = mix(col, inside, inner);
        glass = inner * (1.0 - clamp(bars + side + blind * 0.8, 0.0, 1.0));
        lit = glass * step(0.55, ph2(vec2(id + 3.0, seed * 7.0)));
        if (old && k3 > 0.25) {                                      // shutters, folded back on the wall
          float leaf = INX(hole.x * 0.48, abs(p.x) - hole.x * 1.5 - band - 0.03) * INY(hole.y + 0.04, p.y) * on * step(hole.x * 2.0 + band + 0.1, cw * 0.5);
          vec3 wood = k1 < 0.3 ? vec3(0.12, 0.20, 0.13) : k1 < 0.5 ? vec3(0.25, 0.07, 0.06) : k1 < 0.7 ? vec3(0.17, 0.10, 0.06) : k1 < 0.85 ? vec3(0.14, 0.21, 0.30) : vec3(0.60, 0.58, 0.50);
          col = mix(col, wood * (0.8 + 0.25 * mix(0.5, step(0.45, fract(y * 8.0)), 1.0 - smoothstep(0.02, 0.07, ay))), leaf);
        }
        if (flats && cells > 2.5 && !upper && k2 < 0.8) {            // every third column: balconies in front of a room
          float column = step(abs(mod(fi + floor(k3 * 3.0), 3.0) - 1.0), 0.5) * fits * step(0.5, row);
          vec2 r = vec2(cw * 0.5 - 0.1, fh * 0.5 - 0.14); vec2 b = vec2(dx, ly - fh * 0.5); vec2 d = b + slant * 1.1;
          float open = INX(r.x, b.x) * INY(r.y, b.y) * column;
          float cheek = clamp(OVX(r.x, abs(d.x)) + OVY(r.y, abs(d.y)), 0.0, 1.0);
          float pane = INX(0.95, d.x) * (1.0 - OVY(0.85, d.y)); float edge = clamp(INX(0.04, d.x) + OVX(0.88, abs(d.x)) + OVY(0.77, d.y), 0.0, 1.0);
          vec3 back = mix(mix(base * 0.5, mix(room, vec3(0.7), edge), pane), base * (d.y > r.y ? 0.3 : 0.5), cheek);
          float rail = 1.0 - OVY(1.05, ly);
          vec3 railing = k1 < 0.4 ? base * 1.05 : k1 < 0.75 ? vec3(0.32, 0.40, 0.43) : vec3(0.12);
          float solid = k1 < 0.75 ? 1.0 : max(OVY(0.97, ly), mix(0.4, step(fract(x * 7.0), 0.25), 1.0 - smoothstep(0.02, 0.08, ax)));
          col = mix(col, mix(back, railing, rail * solid), open);
          glass = mix(glass, pane * (1.0 - edge) * (1.0 - cheek) * (1.0 - rail) + rail * solid * step(0.4, k1) * step(k1, 0.75) * 0.5, open); lit *= 1.0 - open;
        }
        if (door > 0.5) {
          float lean = INX(0.52, dx) * (1.0 - OVY(2.25, y));
          vec3 leaf = k2 < 0.3 ? vec3(0.19, 0.10, 0.05) : k2 < 0.5 ? vec3(0.06, 0.15, 0.10) : k2 < 0.7 ? vec3(0.24, 0.05, 0.05) : vec3(0.66, 0.66, 0.63);
          float light = INX(0.3, dx) * INY(0.42, y - 1.55);
          leaf = mix(leaf * (1.0 - 0.35 * OVY(2.1, y)), vec3(0.06, 0.08, 0.09), light);
          col = mix(col, trim, INX(0.52 + max(band, 0.09), dx) * (1.0 - OVY(2.25 + max(band, 0.09), y))); col = mix(col, leaf, lean); glass = max(glass, light * lean);
        }
        if (gate > 0.5) {
          float gw = min(1.3, cw * 0.5 - 0.2); vec3 leaf = k1 < 0.6 ? vec3(0.68, 0.68, 0.65) : vec3(0.20, 0.21, 0.23);
          col = mix(col, leaf * (0.8 + 0.2 * step(0.1, fract(y / 0.48))) * (1.0 - 0.45 * OVY(2.1, y)), INX(gw, dx) * (1.0 - OVY(2.25, y)));
        }
        if (shopRow > 0.5) {
          float shopId = floor(fi / 2.0) + seed * 97.0; float half0 = cw * 0.5 - 0.16; vec2 s = vec2(dx, y - 1.6); vec2 d = s + slant * 1.2;
          float open = INX(half0, dx) * INY(1.15, s.y);
          vec2 shelf = vec2((d.x + fi * cw) * 2.7, d.y * 2.1); vec2 c = floor(shelf); vec2 f = fract(shelf);
          vec3 goods = mix(mix(vec3(0.30, 0.12, 0.08), vec3(0.08, 0.14, 0.17), ph2(c + 7.0)), vec3(0.60, 0.52, 0.36), step(0.6, ph2(c + 11.0)));
          vec3 hall = mix(vec3(0.17, 0.155, 0.13), goods, step(0.3, ph2(c + shopId)) * step(f.y, 0.5 + 0.4 * ph2(c + 3.0)) * step(0.1, f.x) * 0.55 * (1.0 - smoothstep(0.04, 0.16, ax)));
          if (d.y > 1.15) hall = vec3(0.24, 0.22, 0.19) + 0.55 * step(abs(fract(d.x * 0.8) - 0.5), 0.17); else if (d.y < -1.15) hall = vec3(0.10, 0.085, 0.07);
          float fr = max(OVX(half0 - 0.07, abs(dx)), max(OVY(1.08, abs(s.y)), INX(0.03, dx)));
          col = mix(col, mix(hall, vec3(0.07, 0.075, 0.08), fr), open); glass = open * (1.0 - fr) * 0.6; lit = open * (1.0 - fr);
          float hue = ph(shopId * 5.3); vec3 board = hue < 0.25 ? vec3(0.22, 0.05, 0.05) : hue < 0.5 ? vec3(0.05, 0.13, 0.10) : hue < 0.75 ? vec3(0.06, 0.10, 0.19) : vec3(0.55, 0.47, 0.30);
          float sign0 = INX(half0 + 0.05, dx) * INY(0.24, y - 3.05);
          float word = INX(0.2 + half0 * 0.5 * ph(shopId), dx) * INY(0.09, y - 3.05) * step(0.3, fract(x * 5.0)) * (1.0 - smoothstep(0.03, 0.1, ax));
          col = mix(col, mix(board, vec3(0.80, 0.77, 0.66), word), sign0); glass *= 1.0 - sign0;
        }
      }
      diffuseColor.rgb = col;
      float dusk = paintDusk();
      #ifndef PAINT_LITE
      if (glass > 0.01) gPane = paintMirror(look, n) * glass;
      #endif
      gPane += vec3(1.0, 0.66, 0.30) * lit * dusk * 0.85;
    }`;
  function house() {
    return chain(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), 'paint-house1', (sh) => {
      withPlane(sh, FRAG_SKY);
      sh.vertexShader = sh.vertexShader.replace('varying vec3 vPw;', 'attribute vec4 aWall; attribute vec4 aHouse; varying vec4 vWall; varying vec4 vHouse; varying vec3 vPw;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall; vHouse = aHouse;');
      sh.fragmentShader = (lite ? '#define PAINT_LITE\n' : '') + sh.fragmentShader.replace('varying vec3 vPw;', 'varying vec4 vWall; varying vec4 vHouse; varying vec3 vPw;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + HOUSE_BODY)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += gPane;');
    }, true);
  }

  TS.paint = Object.freeze({ setQuality, wall, ground, mirror, tools, soffit, house, stones, pane, masonry, GLASS });
})();
