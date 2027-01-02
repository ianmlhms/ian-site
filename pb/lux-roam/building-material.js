/* The painted material of the buildings: everything is drawn in the fragment shader from the surface info of the
 * mesh (building-mesh.js): rendered walls with a grid of windows, shutters and a door (lit from inside at night),
 * slate and tile roofs in staggered rows, tar on the flat roofs, damp streaks low on the walls.  No picture files.
 *
 * The style of the façade comes from the bake (the OSM says what the building is for, the height says how big it is):
 * a house of the old town has shutters, small windows and a shop below; an office of Kirchberg has bands of glass
 * and the metal of the frame; a shed has nothing but a corrugated wall; a church is dressed stone.
 *
 * This is the MTB town material, cut down to the three surfaces the LOD2 buildings have and adapted to the
 * Luxembourgish palette. */
import { PAINT_LIGHT_GLSL } from './light-glsl.js';

const THREE = window.THREE;
const LITE_DETAIL = 0.5;            // uDetail at low quality: see the `rich` switch of the fragment shader

const VERTEX = `
  attribute vec3 color; attribute vec4 aInfo; attribute vec2 aGeo; attribute vec2 aStyle; attribute vec4 aFront;
  varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying vec4 vInfo; varying vec2 vGeo; varying float vDist; varying vec3 vRel;
  varying vec2 vStyle; varying vec4 vFront;
  void main(){
    vFront = aFront;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal); vC = color; vWorld = wp.xyz; vInfo = aInfo; vGeo = aGeo; vStyle = aStyle;
    vec4 mv = viewMatrix * wp; vDist = length(mv.xyz); vRel = wp.xyz - cameraPosition;
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAGMENT = `
  precision highp float;
  uniform float uDetail;                                           // 1 = everything, 0.5 = LITE (low quality): windows and doors, no shutters / sills / lintels / bars / rails
  uniform sampler2D uNoise;
  uniform vec3 uSkyTop, uSkyHorizon;
  varying vec3 vN; varying vec3 vC; varying vec3 vWorld; varying vec4 vInfo; varying vec2 vGeo; varying float vDist; varying vec3 vRel;
  varying vec2 vStyle; varying vec4 vFront;                        // bays + 256 traits, door + 256 gate, their heights (fronts.js)
  ${PAINT_LIGHT_GLSL}
  float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
  float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec2 gView, gSun;                                                // how far the look and the sun move along the wall per metre into it
  float gSky = 1.0;                                                // how much of the sky this spot sees
  vec3 gLamp = vec3(0.0);                                          // lamps inside, also by day
  float gSunny = 1.0, gGlass = 0.0;                                // the sun on this spot of the wall, and how much of a mirror it is
  // An opening in the wall: size is half of it, p the place on the wall from its middle. Gives the place on the pane that lies deep
  // metres in the wall; .z is 1 where the eye meets the reveal instead.
  vec3 pane3(vec2 p, vec2 size, float deep){
    vec2 g = p + gView * deep;
    return vec3(clamp(g, -size, size), 1.0 - step(abs(g.x), size.x) * step(abs(g.y), size.y));
  }
  float sunInside(vec2 g, vec2 size, float deep){
    vec2 e = size - abs(g + gSun * deep);
    return smoothstep(-0.02, 0.03, min(e.x, e.y));
  }
  // The side of the opening the eye meets: dark at the top, light on the sill.
  float revealTone(vec2 p, vec2 size, float deep){
    vec2 g = p + gView * deep;
    return g.y > size.y ? 0.50 : g.y < -size.y ? 0.95 : 0.72;
  }
  vec3 shopSign(float k){
    k *= 7.0;
    return k < 1.0 ? vec3(0.42, 0.19, 0.16) : k < 2.0 ? vec3(0.18, 0.29, 0.24) : k < 3.0 ? vec3(0.20, 0.25, 0.33) : k < 4.0 ? vec3(0.66, 0.60, 0.49) : k < 5.0 ? vec3(0.23, 0.23, 0.24) : k < 6.0 ? vec3(0.62, 0.48, 0.25) : vec3(0.40, 0.45, 0.44);
  }
  // A shop behind its pane: the back wall with shelves a good metre inside, goods in the window, a frame in front. .a: how much is glass.
  vec4 shopWindow(float u, float v, float bay, float seed){
    float bi = floor(u / bay), shop = floor(bi / 3.0) + seed * 97.0, k = h1(shop), one = h2(vec2(bi, seed * 41.0));
    vec2 p = vec2((fract(u / bay) - 0.5) * bay, v - 1.75), g = p + gView * 1.5;
    float seen = 1.0 - smoothstep(0.22, 0.75, 2.6 * length(fwidth(g)));          // goods smaller than a few pixels would only flicker
    vec3 wall = k < 0.35 ? vec3(0.78, 0.68, 0.52) : k < 0.7 ? vec3(0.70, 0.70, 0.66) : vec3(0.52, 0.56, 0.54);
    vec3 room;
    if (g.y > 1.15) room = vec3(0.62, 0.58, 0.50) + 0.55 * step(abs(fract((p.x + gView.x * 0.9) * 0.9) - 0.5), 0.16) * step(abs(g.y - 1.6), 0.22);      // the ceiling with its lamps
    else if (g.y < -1.6) room = vec3(0.26, 0.22, 0.18);
    else {
      vec2 q = vec2((g.x + bi * bay) * 3.1, g.y * 2.3), c = floor(q), f = fract(q);
      float thing = step(0.3, h2(c + shop)) * step(f.y, 0.45 + 0.4 * h2(c + 3.0)) * step(0.1, f.x);
      vec3 goods = mix(mix(vec3(0.50, 0.30, 0.22), vec3(0.27, 0.36, 0.38), h2(c + 7.0)), vec3(0.76, 0.70, 0.56), step(0.55, h2(c + 11.0)));
      room = mix(wall * 0.85, mix(vec3(0.48, 0.44, 0.38), goods, seen), mix(0.34, thing * 0.75, seen)) * (1.0 - 0.4 * mix(0.07, step(0.93, f.y), seen)) * (0.72 + 0.30 * smoothstep(-1.4, 1.1, g.y));
    }
    room *= 0.62;
    vec2 n = p + gView * 0.3;                                      // what stands in the window itself
    float stand = step(n.y, -0.62 + 0.55 * h2(vec2(floor((n.x + bi * bay) * 2.4), one))) * step(0.15, fract((n.x + bi * bay) * 2.4)) * seen;
    room = mix(room, mix(vec3(0.60, 0.54, 0.44), vec3(0.24, 0.27, 0.30), h2(vec2(floor((n.x + bi * bay) * 2.4), 5.0))), stand * 0.8);
    bool door = one < 0.3;
    float bar = max(step(0.90, abs(p.x)), max(step(abs(v - 2.42), 0.035), step(2.92, v)));
    bar = max(bar, door ? max(step(abs(abs(p.x) - 0.48), 0.05), step(v, 0.95) * step(abs(p.x), 0.48)) : step(abs(p.x), 0.025));
    vec3 frame = k < 0.5 ? vec3(0.21, 0.22, 0.23) : mix(shopSign(h1(shop * 3.7)), vec3(0.3), 0.3);
    return vec4(mix(room, frame, bar), 1.0 - bar);
  }
  // The board over the window with a line of letters, or a striped awning over it.
  vec4 shopBoard(float u, float v, float bay, float seed, float low, float high){
    float bi = floor(u / bay), shop = floor(bi / 3.0) + seed * 97.0, x = (fract(u / bay) - 0.5) * bay;
    vec3 c = shopSign(h1(shop * 5.3));
    if (h1(shop * 2.9) < 0.38) {
      float t = (v - low + 0.35) / (high - low + 0.35);
      float hem = low - 0.35 + 0.05 * abs(sin(u * 9.4));
      vec3 cloth = mix(c, vec3(0.84, 0.80, 0.71), step(0.5, fract(u * 1.5))) * (0.80 + 0.28 * t);
      return vec4(cloth, step(hem, v) * step(v, high) * step(abs(x), bay * 0.5 - 0.1));
    }
    float mid = (low + high) * 0.5, word = step(abs(x), 0.35 + 0.35 * h1(shop * 7.7));
    // Strokes like those of capitals: a stem, and two or three bars or a second stem.
    vec2 glyph = vec2(fract(-u * 4.2) * 1.45, (v - mid) / 0.12);
    float sort = h2(vec2(floor(-u * 4.2), shop)), bars = max(step(0.66, glyph.y), max(step(glyph.y, -0.66) * step(0.3, sort), step(abs(glyph.y), 0.17) * step(sort, 0.7)));
    float letter = word * step(abs(glyph.y), 1.0) * step(glyph.x, 1.0) * max(max(step(glyph.x, 0.3), step(0.7, glyph.x) * step(0.45, sort)), bars);
    letter = mix(0.45 * word * step(abs(glyph.y), 1.0), letter, 1.0 - smoothstep(0.25, 0.8, 9.0 * fwidth(v)));
    c = mix(c, dot(c, vec3(0.33)) > 0.42 ? vec3(0.22, 0.20, 0.18) : vec3(0.88, 0.84, 0.74), letter * (1.0 - smoothstep(25.0, 60.0, vDist)));
    return vec4(c, step(low, v) * step(v, high) * step(abs(x), bay * 0.5 - 0.22));
  }
  void main(){
    vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N;
    vec3 P = vWorld;
    float kind = vInfo.z, seed = floor(vInfo.w * 4096.0 + 0.5) / 4096.0;
    float rich = step(0.75, uDetail);                               // the small parts that cost fragment time: only at medium and high quality
    vec2 gp = vInfo.xy * 0.5 + seed * 13.0;                         // the noise in the surface's own coordinates (no stretched streaks on the walls)
    float grain = texture2D(uNoise, gp).g;
    float grain2 = texture2D(uNoise, gp * 0.21 + 0.3).b;
    vec3 albedo = vC;
    vec3 look = normalize(vRel);
    {
      vec3 along = normalize(vec3(N.z, 0.0, -N.x) + vec3(1e-5, 0.0, 0.0));
      along *= sign(dFdx(vInfo.x) * dot(dFdx(vRel), along) + dFdy(vInfo.x) * dot(dFdy(vRel), along) + 1e-9);      // (vWorld counts in steps of 4 mm: its derivative is noise close up)
      float into = max(0.12, -dot(look, N)), sunN = dot(uSunDir, N);
      gView = clamp(vec2(dot(look, along), look.y) / into, -5.0, 5.0) * rich;
      gSun = sunN > 0.03 ? clamp(vec2(dot(uSunDir, along), uSunDir.y) / sunN, -8.0, 8.0) : vec2(0.0);
    }
    float glow = 0.0;
    // the style of the façade: the kind and the bit "there is a shop on the ground floor"
    float style = mod(floor(vStyle.x+0.5), 8.0);
    float shop = step(0.5, vStyle.x - style);
    float levels = max(1.0, vStyle.y);
    bool isHouse = style < 0.5;                                     // the shutters and the door belong to the houses
    bool isOffice = style > 1.5 && style < 2.5;                     // an office: a stone base and bands of glass
    bool isModern = style > 3.5 && style < 4.5;                     // a tower: glass from the ground up
    bool isShed = style > 2.5 && style < 3.5;                       // a shed: a corrugated metal wall
    bool isStone = style > 4.5 && style < 5.5;                      // a church: dressed stone
    bool isTown = style > 5.5;                                      // the 19th-century stone façade of the old town and the stone city
    float traits = floor(vFront.x / 256.0 + 0.0005);
    bool front = mod(traits, 2.0) > 0.5, old = mod(floor(traits / 2.0), 2.0) > 0.5, barn = mod(floor(traits / 4.0), 2.0) > 0.5;
    bool gable = mod(floor(traits / 16.0), 2.0) > 0.5, upper = traits > 31.5;
    bool slant = upper && vFront.w > 1060.0;                        // half a gable: no corner stones up its middle
    if (kind < 0.5) {                                              // the wall
      float len = max(vGeo.x, 0.5), eave = vGeo.y, v = vInfo.y;
      if (isOffice || isModern) {
        // A modern façade: the glass between the stone spandrels, the mullions of the metal frame.
        // The height of the band is the height of the storey, so the tower is striped by its own floors.
        float bandH = eave / levels;
        float bi = floor(v / bandH);
        float bf = fract(v / bandH);
        float base = isOffice ? step(3.6, v) : 1.0;                 // an office on a street stands on stone
        float glass = step(0.18, bf) * step(bf, 0.84) * base;
        float mu = abs(fract(vInfo.x / 1.7) - 0.5) * 1.7;
        float mull = (1.0 - smoothstep(0.05, 0.10, mu)) * glass;
        float frame = (1.0 - smoothstep(0.02, 0.06, min(bf - 0.18, 0.84 - bf))) * glass;
        float tilt = h2(vec2(floor(vInfo.x / 1.7) + bi * 7.0, seed * 23.0));                       // no two panes hang quite the same
        vec3 glassCol = mix(vec3(0.10, 0.14, 0.16), vec3(0.20, 0.25, 0.26), tilt);
        albedo = mix(albedo, glassCol, glass * 0.95);
        gGlass = glass * (0.40 + 0.22 * tilt);
        gSunny *= mix(1.0, smoothstep(0.0, 0.05, 0.84 - bf - gSun.y * 0.12 / bandH), glass);
        albedo = mix(albedo, vec3(0.36, 0.38, 0.40), clamp(mull + frame, 0.0, 1.0));
        gGlass *= 1.0 - clamp(mull + frame, 0.0, 1.0);
        albedo *= 0.94 + 0.10 * grain;
        // the offices are lit at night, one window here and there
        glow = glass * step(0.88, h2(vec2(floor(vInfo.x / 1.7), bi * 3.0 + seed * 31.0))) * (1.0 - mull - frame) * 0.6;
      } else if (isShed) {
        // A shed: a corrugated metal wall and a strip of high windows.
        float corr = 0.5 + 0.5 * sin(vInfo.x * 9.0);
        albedo *= 0.88 + 0.16 * corr;
        float strip = step(2.8, v) * step(v, 3.8) * step(0.25, fract(vInfo.x / 3.2));
        albedo = mix(albedo, vec3(0.32, 0.40, 0.45), strip * 0.75);
        albedo = mix(albedo, albedo * vec3(0.8, 0.78, 0.76), 1.0 - smoothstep(0.0, 1.2, v));
      } else if (isStone) {
        // A church: corner stones, tall windows with round heads, a portal on the street side; louvres and a clock high on a tower.
        float k1 = h1(seed * 43.0);
        vec3 trim = k1 < 0.4 ? vec3(0.62, 0.46, 0.34) : k1 < 0.8 ? vec3(0.80, 0.68, 0.46) : vec3(0.70, 0.66, 0.58);
        albedo *= 0.95 + 0.09 * grain;
        albedo *= 1.0 - 0.10 * smoothstep(0.5, 0.9, grain2) * (1.0 - smoothstep(0.0, 6.0, v));
        float bays = max(1.0, floor(len / 3.7)), cw = len / bays, cu = vInfo.x / cw;
        float dx = abs(fract(cu) - 0.5) * cw, mid = vInfo.x - len * 0.5;
        float corner = slant ? len - vInfo.x : min(vInfo.x, len - vInfo.x);
        float stones = step(1.6, len) * step(corner, 0.36 + 0.16 * step(0.5, fract(v / 0.9)));
        stones = max(stones, float(!upper) * step(9.0, len) * step(cw * 0.5 - dx, 0.17) * step(v, eave - 0.5) * step(h1(seed * 13.0), 0.5));
        float up = (vFront.z - 1000.0) / 100.0;                     // over the roof of the nave
        float cornice = float(!gable) * step(eave - 0.42, v) * step(v, eave);
        albedo = mix(albedo, trim * (0.92 + 0.12 * h1(floor(v / 0.45) + seed)), max(max(stones, cornice), float(!upper) * step(v, 0.9)));
        if (vDist < 500.0) {
          float ww = min(0.62, cw * 0.5 - 0.62), low = min(2.3, eave * 0.32), top = eave - 1.15 - ww;
          float arch = top + sqrt(max(0.0, ww * ww - dx * dx));
          float outer = top + sqrt(max(0.0, (ww + 0.2) * (ww + 0.2) - dx * dx));
          float on = float(!upper) * step(0.3, ww) * step(low + 0.8, top) * (1.0 - float(front) * step(abs(mid), 1.7 + ww));
          albedo = mix(albedo, trim, on * step(dx, ww + 0.2) * step(low - 0.2, v) * step(v, outer));
          vec2 lead = vec2(vInfo.x, v) * 2.6;
          vec3 pane = mix(vec3(0.13, 0.16, 0.21), vec3(0.26, 0.30, 0.38), h2(floor(lead) + seed)) * (1.0 - 0.5 * max(step(fract(lead.x), 0.1), step(fract(lead.y), 0.1)));
          albedo = mix(albedo, pane, on * step(dx, ww) * step(low, v) * step(v, arch));
          gGlass = 0.22 * on * step(dx, ww) * step(low, v) * step(v, arch);
          // the portal
          float dv = v - max(0.0, up), am = abs(mid), portal = float(front) * step(4.0, len) * step(-0.05, dv);
          float head = 2.3 + sqrt(max(0.0, 0.81 - am * am)), hood = 2.3 + sqrt(max(0.0, 1.44 - am * am));
          albedo = mix(albedo, trim, portal * step(am, 1.2) * step(dv, hood));
          vec3 oak = vec3(0.33, 0.20, 0.13) * (0.85 + 0.25 * h1(floor(mid / 0.18))) * (1.0 - 0.5 * step(am, 0.03));
          albedo = mix(albedo, oak, portal * step(am, 0.9) * step(dv, head));
          // the tower: a wall that rises over the nave
          if (upper && !slant && len > 2.4 && len < 9.0 && eave - up > 5.0) {
            float r = min(0.5, len * 0.12), spring = eave - 1.5;
            float a2 = min(abs(mid - len * 0.17), abs(mid + len * 0.17));
            float hole = step(a2, r) * step(eave - 3.0, v) * step(v, spring + sqrt(max(0.0, r * r - a2 * a2)));
            float rim = step(a2, r + 0.16) * step(eave - 3.15, v) * step(v, spring + sqrt(max(0.0, (r + 0.16) * (r + 0.16) - a2 * a2)));
            albedo = mix(albedo, trim, rim);
            albedo = mix(albedo, vec3(0.24, 0.21, 0.19) * (0.7 + 0.6 * step(0.5, fract(v * 4.0))), hole);
            vec2 q = vec2(mid, v - (eave - 4.6));
            float d = length(q), clock = step(1.4, eave - 4.6 - up);
            albedo = mix(albedo, vec3(0.16, 0.17, 0.2), clock * step(d, 0.98));
            float hand = max(step(abs(q.x), 0.05) * step(0.0, q.y) * step(q.y, 0.68), step(abs(q.y), 0.05) * step(0.0, q.x) * step(q.x, 0.46));
            albedo = mix(albedo, mix(vec3(0.94, 0.92, 0.84), vec3(0.12), hand), clock * step(d, 0.86));
          }
        }
      } else if (isTown) {
        // The stone façade of the 19th / early 20th century: a rusticated ground floor (or a shopfront), tall windows with stone
        // frames, a lintel and a sill, a string course between the floors, a wrought-iron rail on the first floor, a cornice.
        albedo *= 0.96 + 0.08 * grain;
        albedo *= 1.0 - 0.07 * smoothstep(0.55, 0.9, grain2) * (1.0 - smoothstep(0.0, 4.0, v));      // the damp streaks low on the wall
        float floors = max(1.0, floor(eave / 3.4 + 0.5));
        float fh = eave / floors;                                    // the real floor height of this wall
        float row = floor(v / fh), ly = v - row * fh;                // the floor and the height inside it
        vec3 stoneCol = clamp(albedo * 1.07 + vec3(0.035), 0.0, 1.0);                                  // the dressed stone of frames and bands
        float cornice = step(eave - 0.55, v);
        float cornShadow = step(eave - 0.95, v) * (1.0 - cornice);
        float course = step(ly, 0.13) * step(0.5, row) * (1.0 - cornice);                             // the string course
        albedo = mix(albedo, stoneCol, clamp(cornice + course, 0.0, 1.0));
        albedo *= 1.0 - 0.14 * cornShadow;
        gSunny *= mix(smoothstep(0.0, 0.05, eave - 0.55 - v - 0.3 * gSun.y), 1.0, cornice);                 // the cornice throws its shade
        albedo = mix(albedo, albedo * vec3(0.8, 0.78, 0.76), 1.0 - smoothstep(0.2, 0.7, v));          // the plinth
        if (uDetail > 0.25 && eave > 2.2 && vDist < 720.0) {
          vec3 plain = albedo;
          float cells = max(1.0, floor(len / 2.6 + 0.5)), cw = len / cells;
          float cu = vInfo.x / cw, fi = floor(cu), dx = (fract(cu) - 0.5) * cw;
          float fx = abs(dx);
          float groundRow = step(row, 0.5);
          float shopFloor = shop * groundRow * step(0.25, v);
          float topRow = step(floors - 1.5, row);                                                    // the top floor under the cornice has lower windows
          float winH = mix(1.95, 1.55, topRow);
          float wy = ly - 0.5;                                                                        // the sill is half a metre over the floor
          float present = step(h2(vec2(fi + row * 5.0, seed * 17.0)), 0.97);
          float hasRow = step(0.0, row) * step(row, floors - 0.999) * step(0.3, v) * (1.0 - shopFloor) * present;
          if (upper) hasRow *= step((vFront.z - 1000.0) / 100.0 + 0.1, row * fh + 0.5);                  // no window cut by the roof below it
          else if (vFront.w > 1060.0) hasRow *= step(row * fh + 0.5 + winH, (vFront.w - 1000.0) / 100.0 + 0.1);      // nor by the end of the wall
          float inner = step(fx, 0.5) * step(0.0, wy) * step(wy, winH);
          float surround = step(fx, 0.66) * step(-0.16, wy) * step(wy, winH + 0.22) * (1.0 - inner);
          float lintel = step(winH, wy) * step(wy, winH + 0.22) * step(fx, 0.72);
          albedo = mix(albedo, stoneCol, clamp(surround + lintel, 0.0, 1.0) * hasRow * rich);
          vec2 hole = vec2(0.5, winH * 0.5), at = vec2(dx, wy - winH * 0.5);
          vec3 g = pane3(at, hole, 0.2);
          float gx = abs(g.x), gy = g.y + winH * 0.5;
          float bars = max(max(step(0.44, gx), step(gx, 0.035)), max(step(abs(gy - winH * 0.68), 0.035), max(step(gy, 0.07), step(winH - 0.06, gy)))) * rich;
          float who = h2(vec2(fi * 3.0 + row, seed * 5.0));
          vec3 glass = mix(vec3(0.075, 0.08, 0.09), vec3(0.66, 0.63, 0.57), step(0.4, who) * step(0.14 + 0.2 * who, gx) * 0.62);
          vec3 pane = mix(mix(glass, vec3(0.86, 0.85, 0.80), clamp(bars, 0.0, 1.0)), stoneCol * revealTone(at, hole, 0.2), g.z);
          albedo = mix(albedo, pane, inner * hasRow);
          gGlass = 0.34 * inner * hasRow * (1.0 - clamp(bars + g.z, 0.0, 1.0));
          gSunny *= mix(1.0, sunInside(g.xy, hole, 0.2), inner * hasRow * rich);
          float lit = step(0.6, h2(vec2(fi + row * 3.0, seed * 7.0)));
          glow = inner * hasRow * lit * (1.0 - clamp(bars, 0.0, 1.0));
          // the wrought-iron rail of the first floor, in front of the tall windows
          float rail = step(abs(row - 1.0), 0.5) * step(0.32, wy) * step(wy, 0.95) * step(fx, 0.85) * hasRow * step(0.5, h1(seed * 19.0));
          float railBars = step(0.5, fract(vInfo.x * 5.0)) * 0.55 + step(abs(wy - 0.9), 0.04) * 0.6;
          albedo = mix(albedo, vec3(0.1, 0.11, 0.12), rail * clamp(railBars, 0.0, 1.0) * step(0.45, wy) * 0.85 * rich);
          // the ground floor: grooves of the rustication, a door, or the shopfront
          float groove = groundRow * step(abs(fract(v / 0.55) - 0.5), 0.02) * (1.0 - shopFloor);
          albedo *= 1.0 - 0.1 * groove;
          float isDoor = float(front) * groundRow * step(abs(fi - floor(cells * 0.5)), 0.5) * (1.0 - shopFloor);
          float door = isDoor * step(fx, 0.6) * step(0.0, v) * step(v, 2.5);
          albedo = mix(albedo, mix(vec3(0.25, 0.16, 0.1), vec3(0.14, 0.22, 0.2), step(0.5, h1(seed * 53.0))), door * 0.95);
          albedo = mix(albedo, stoneCol, isDoor * step(fx, 0.75) * step(fx, 0.75) * step(2.5, v) * step(v, 2.75));
          if (shopFloor > 0.5) {
            float bay = 2.6;
            float bx = abs(fract(vInfo.x / bay) - 0.5) * bay;
            float pier = step(bx, 1.0);
            float riser = step(v, 0.7) * pier;
            float glazed = pier * step(0.7, v) * step(v, 3.0);
            vec4 inside = shopWindow(vInfo.x, v, bay, seed), board = shopBoard(vInfo.x, v, bay, seed, 3.0, 3.45);
            albedo = mix(albedo, vec3(0.42, 0.4, 0.36), riser * 0.9);
            albedo = mix(albedo, inside.rgb, glazed);
            albedo = mix(albedo, board.rgb, board.a);
            glazed *= inside.a * (1.0 - board.a);
            gGlass = mix(gGlass, 0.20, glazed);
            gSunny *= mix(1.0, 0.35, pier * step(0.7, v) * step(v, 3.0) * (1.0 - board.a));
            gLamp = inside.rgb * glazed;
          }
          // Far away the windows melt into the wall, they do not vanish from it.
          albedo = mix(albedo, plain * 0.80, 0.65 * smoothstep(280.0, 720.0, vDist));
        }
      } else {
        // The house: plinth, corner stones, windows with frame and sill, shutters or blinds, flowers, door, garage or barn door.
        float k1 = h1(seed * 43.0), k2 = h1(seed * 13.0), k3 = h1(seed * 31.0);
        vec3 trim = old ? (k1 < 0.45 ? vec3(0.83, 0.69, 0.44) : k1 < 0.7 ? vec3(0.80, 0.76, 0.68) : vec3(0.95, 0.93, 0.87))
                        : (k1 < 0.6 ? vec3(0.95, 0.95, 0.93) : vec3(0.29, 0.30, 0.32));
        bool flats = style > 0.5 && style < 1.5;
        if (flats && k1 < 0.88) trim = mix(albedo, vec3(0.86, 0.84, 0.79), 0.65);                        // pale stone round the windows of a block of flats
        vec3 base = old ? trim * 0.86 : albedo * vec3(0.62, 0.62, 0.64);
        albedo *= 0.97 + 0.07 * grain;
        albedo *= 1.0 - 0.06 * smoothstep(0.55, 0.9, grain2) * (1.0 - smoothstep(0.0, 5.0, v));        // a little weather low on the wall
        albedo = mix(albedo, base * (0.95 + 0.1 * grain), step(v, 0.5));
        albedo *= 1.0 - 0.3 * step(0.5, v) * (1.0 - smoothstep(0.5, 0.56, v)) * rich;                    // the shadow line over the plinth
        float corner = slant ? len - vInfo.x : min(vInfo.x, len - vInfo.x);
        float stones = float(old && isHouse) * step(k2, 0.6) * step(3.0, len) * step(0.5, v) * step(corner, mix(0.24, 0.42, step(0.5, fract(v / 0.62))));
        albedo = mix(albedo, trim * (0.93 + 0.1 * h1(floor(v / 0.31) + seed)), stones);
        if (!gable) {                                              // the shade under the eaves
          albedo *= 1.0 - 0.22 * smoothstep(eave - 0.9, eave - 0.05, v) * step(v, eave);
          gSunny *= smoothstep(0.0, 0.05, eave - 0.1 - v - 0.3 * gSun.y);
        }
        if (uDetail > 0.25 && eave > 2.2 && vDist < 720.0) {
          vec3 plain = albedo;
          float cells = max(1.0, floor(mod(vFront.x, 256.0) + 0.5)), cw = len / cells;
          float cu = vInfo.x / cw, fi = floor(cu), dx = (fract(cu) - 0.5) * cw;
          float rowH = max(2.52, eave / max(levels, ceil(eave / 3.8))), row = floor((v - 0.05) / rowH), rows = max(1.0, floor((eave + 0.18) / rowH));
          float ground0 = step(row, 0.5);
          float hasRow = step(0.0, row) * step(row, rows - 0.999) * step(0.5, vFront.x);
          float shopFloor = shop * step(v, 3.4) * step(0.25, v);
          // the door and the gate of the street side, on the height of their own piece of ground
          float doorBay = mod(vFront.y, 256.0) - 1.0, gateBay = floor(vFront.y / 256.0) - 1.0;
          float isDoor = step(abs(fi - doorBay), 0.5) * (1.0 - shopFloor);
          float isGate = step(abs(fi - gateBay), 0.5) * (1.0 - shopFloor);
          float dv = v - max(0.0, (vFront.z - 1000.0) / 100.0), gv = v - (vFront.w - 1000.0) / 100.0;
          // The windows of a block of flats stand in columns.
          float fx = abs(dx), present = flats ? step(h2(vec2(fi + floor(len * 7.0), seed * 17.0)), len > 3.6 ? 1.0 : 0.7) : step(h2(vec2(fi + row * 5.0, seed * 17.0)), front ? 0.97 : 0.72);
          float ww = min(old ? 0.47 : (flats ? 0.62 : 0.5) + 0.28 * k2, cw * 0.5 - 0.34), wh = old ? 0.74 : flats ? 0.70 : 0.62;
          float vc = min((row + 0.5) * rowH + 0.38, eave - wh - 0.3), over = (vFront.z - 1000.0) / 100.0;
          if (upper) vc = max(vc, over + wh + 0.35);                    // clear of the roof below it
          float wy = v - vc, fy = abs(wy);
          float on = hasRow * present * (1.0 - shopFloor) * (1.0 - ground0 * max(isDoor, isGate)) * step(0.3, ww);
          if (upper) on *= step(vc + wh + 0.15, min(eave, (row + 1.0) * rowH + 0.05));
          // Every third column of a block is a row of balconies cut into the wall.
          float loggia = float(flats && len > 8.0 && cells > 2.5 && !upper) * step(k2, 0.72) * step(abs(mod(fi + floor(k3 * 3.0), 3.0) - 1.0), 0.5) * step(0.5, row) * hasRow * step(rowH * (row + 1.0), eave + 0.1);
          on *= 1.0 - loggia;
          float inner = step(fx, ww) * step(fy, wh);
          vec2 hole = vec2(ww, wh);
          float deep = old ? 0.2 : 0.14;
          vec3 g = pane3(vec2(dx, wy), hole, deep);
          float gx = abs(g.x), gy = g.y;
          float band = old ? 0.15 : 0.08;
          float frame = step(fx, ww + band) * step(fy, wh + band) * (1.0 - inner);
          float sill = step(fx, ww + band + 0.07) * step(abs(wy + wh + 0.07), 0.055);
          float under = step(fx, ww + band + 0.07) * step(abs(wy + wh + 0.17), 0.05) * rich;
          vec3 glass = vec3(0.075, 0.08, 0.09);
          float who = h2(vec2(fi * 3.0 + row, seed * 5.0));
          float curtain = step(0.45, who) * step(ww * (0.35 + 0.4 * who), gx) * rich;
          glass = mix(glass, vec3(0.70, 0.68, 0.62) * (0.85 + 0.15 * sin(g.x * 60.0)), curtain * 0.7);
          float blind = float(!old) * step(who, 0.42) * step(wh - 2.0 * wh * (0.25 + 1.4 * who), gy);
          glass = mix(glass, vec3(0.80, 0.80, 0.78) * (0.9 + 0.1 * step(0.3, fract(v * 9.0))), blind);
          float bars = max(step(ww - 0.06, gx), step(wh - 0.06, abs(gy)));                                     // the casement
          bars = max(bars, rich * step(gx, old || ww > 0.6 ? 0.035 : 0.0));
          bars = max(bars, rich * float(old) * step(abs(gy - wh * 0.3), 0.025)) * (1.0 - blind);
          vec3 pane = mix(glass, k3 < 0.7 || flats ? vec3(0.93, 0.93, 0.9) : vec3(0.34, 0.24, 0.17), bars);
          pane = mix(pane, (old ? trim : albedo) * revealTone(vec2(dx, wy), hole, deep), g.z);             // the window lies in the wall
          gGlass = 0.34 * inner * on * (1.0 - clamp(bars + g.z + blind, 0.0, 1.0));
          gSunny *= mix(1.0, sunInside(g.xy, hole, deep), inner * on * rich);
          albedo = mix(albedo, trim, max(frame, sill) * on);
          albedo *= 1.0 - 0.28 * under * on;
          albedo = mix(albedo, pane, inner * on);
          if (flats) {
            // The edge of each floor shows as a pale band, the ground floor is a shade darker.
            float inRow = v - 0.05 - row * rowH;
            albedo = mix(albedo, vC * 1.05, step(inRow, 0.16) * step(0.5, row) * step(v, eave - 0.2) * (1.0 - inner * on) * step(k1, 0.6));
            albedo *= 1.0 - 0.13 * ground0 * step(0.5, v) * (1.0 - inner * on);
          }
          float porch = 0.0;
          if (loggia > 0.5) {
            float floorAt = row * rowH + 0.2;
            vec2 room = vec2(cw * 0.5 - 0.12, (rowH - 0.3) * 0.5), at = vec2(dx, v - floorAt - room.y);
            if (abs(at.x) < room.x && abs(at.y) < room.y) {
              vec3 b = pane3(at, room, 1.15);
              float up = b.y + room.y, bx = abs(b.x - 0.25);
              vec3 back = vC * 0.80;
              float door = step(bx, 0.85) * step(up, 2.05), edge = max(step(0.79, bx), max(step(bx, 0.04), step(1.98, up)));
              back = mix(back, mix(mix(vec3(0.08, 0.085, 0.095), vec3(0.60, 0.58, 0.53), step(0.5, who) * step(0.3, bx) * 0.6), vec3(0.88), edge), door);
              back = mix(back, vC * vec3(0.86) * revealTone(at, room, 1.15), b.z);
              float seen = door * (1.0 - edge) * (1.0 - b.z);
              gGlass = 0.3 * seen;
              gSunny *= sunInside(b.xy, room, 1.15);
              back *= 0.80;
              // the parapet: bars, a plain panel or frosted glass
              vec3 railCol = k1 < 0.35 ? vec3(0.30, 0.32, 0.34) : k1 < 0.7 ? vC * 0.94 : vec3(0.52, 0.60, 0.62);
              float solid = step(v - floorAt, 1.0) * (k1 < 0.35 ? max(step(0.93, v - floorAt), step(fract(vInfo.x * 8.0), 0.22)) : 1.0);
              albedo = mix(back, railCol, solid);
              gGlass = mix(gGlass, k1 < 0.7 ? 0.0 : 0.25, solid);
              gSunny = mix(gSunny, 1.0, solid);
              porch = seen * step(0.5, h2(vec2(fi + row * 3.0, seed * 7.0))) * (1.0 - solid);
            }
          }
          if (old && isHouse && k2 > 0.18) {
            float sw = ww * 0.92, s0 = ww + band + 0.03;
            float leaf = step(s0, fx) * step(fx, s0 + sw) * step(fy, wh + 0.05) * step(s0 + sw + 0.06, cw * 0.5);
            vec3 wood = k3 < 0.4 ? vec3(0.36, 0.23, 0.16) : k3 < 0.6 ? vec3(0.21, 0.34, 0.25) : k3 < 0.75 ? vec3(0.45, 0.17, 0.15) : k3 < 0.9 ? vec3(0.36, 0.42, 0.48) : vec3(0.88, 0.87, 0.82);
            wood *= 1.0 - 0.22 * rich * step(0.55, fract(v * 8.0)) * step(0.07, min(fx - s0, s0 + sw - fx));
            wood *= 1.0 - 0.3 * rich * step(abs(fy - wh * 0.02), 0.03);
            albedo = mix(albedo, wood, leaf * on);
          }
          // a box of geraniums on the sill
          float box = float(front) * (flats ? step(0.72, who) : 1.0) * step(0.62, k3 * 0.6 + k2 * 0.4 + (old ? 0.12 : 0.0)) * step(fx, ww + 0.04) * on * rich;
          float fly = wy + wh;
          float plants = step(-0.02, fly) * step(fly, 0.2 + 0.12 * h1(floor(vInfo.x * 11.0) + row));
          vec2 dot2 = floor(vec2(vInfo.x, v) * 15.0);
          vec3 bloom = h2(dot2) > 0.52 ? (k1 < 0.5 ? vec3(0.72, 0.15, 0.16) : k1 < 0.8 ? vec3(0.78, 0.44, 0.50) : vec3(0.95, 0.90, 0.88)) : vec3(0.23, 0.42, 0.17);
          if (uYear.z > 0.5) bloom = vec3(0.24, 0.32, 0.22);              // heather, not geraniums
          albedo = mix(albedo, bloom, box * plants);
          albedo = mix(albedo, vec3(0.42, 0.27, 0.18), box * step(-0.17, fly) * step(fly, -0.02));
          float lit = step(0.55, h2(vec2(fi + row * 3.0, seed * 7.0)));
          glow = max(porch, inner * on * lit * (1.0 - clamp(bars + g.z, 0.0, 1.0)));
          // the front door: frame, leaf with a pane, light above it
          float doorway = isDoor * step(-0.05, dv);
          albedo = mix(albedo, trim, doorway * step(fx, 0.5 + band) * step(dv, 2.45 + band));
          vec3 leafCol = k2 < 0.3 ? vec3(0.38, 0.23, 0.14) : k2 < 0.5 ? vec3(0.19, 0.31, 0.25) : k2 < 0.7 ? vec3(0.45, 0.14, 0.14) : k2 < 0.85 ? vec3(0.27, 0.32, 0.38) : vec3(0.86, 0.86, 0.83);
          float panel = rich * step(abs(fx - 0.24), 0.15) * step(abs(fract(dv / 1.0) - 0.5), 0.36) * step(dv, 1.0);
          leafCol *= 1.0 - 0.2 * panel;
          leafCol = mix(leafCol, vec3(0.30, 0.38, 0.44), step(fx, 0.3) * step(1.15, dv) * step(dv, 1.95));
          leafCol = mix(leafCol, vec3(0.42, 0.52, 0.6), step(2.14, dv));
          leafCol = mix(leafCol, trim * 0.9, step(abs(dv - 2.11), 0.035));
          leafCol *= 1.0 - 0.4 * max(step(dx, -0.42), step(2.36, dv));
          albedo = mix(albedo, leafCol, doorway * step(fx, 0.5) * step(dv, 2.45));
          // a garage door in panels, or the round arch of an old barn
          float gw = min(1.32, cw * 0.5 - 0.16);
          float top = barn ? 2.35 + 0.85 * sqrt(max(0.0, 1.0 - fx * fx / (gw * gw))) : 2.25;
          float gateway = isGate * step(-0.3, gv);
          albedo = mix(albedo, trim, gateway * step(fx, gw + (barn ? 0.2 : 0.06)) * step(gv, top + (barn ? 0.22 : 0.06)));
          vec3 gateCol = barn ? (k2 < 0.5 ? vec3(0.37, 0.24, 0.16) : vec3(0.22, 0.34, 0.27)) : k3 < 0.55 ? vec3(0.88, 0.88, 0.86) : k3 < 0.8 ? vec3(0.42, 0.43, 0.45) : vec3(0.42, 0.29, 0.2);
          gateCol *= barn ? (0.86 + 0.2 * h1(floor(vInfo.x / 0.19))) * (1.0 - 0.45 * step(fx, 0.03)) : 1.0 - 0.2 * step(fract(gv / 0.46), 0.09);
          gateCol *= 1.0 - 0.4 * step(top - 0.12, gv);
          albedo = mix(albedo, gateCol, gateway * step(fx, gw) * step(gv, top));
          // the attic window under the point of a gable
          float rise = (vFront.w - 1000.0) / 100.0;
          float attic = float(upper) * (1.0 - step(0.5, mod(vFront.x, 256.0))) * step(2.3, rise);
          float ax = vInfo.x, ay = v - (vFront.z - 1000.0) / 100.0 - 0.85;
          albedo = mix(albedo, trim, attic * step(ax, 0.42 + band) * step(abs(ay), 0.5 + band));
          albedo = mix(albedo, mix(vec3(0.12, 0.16, 0.21), vec3(0.93, 0.93, 0.9), max(step(ax, 0.03), step(0.37, ax))) * (1.0 - 0.45 * step(0.41, ay)), attic * step(ax, 0.42) * step(abs(ay), 0.5));
          if (shopFloor > 0.5) {
            // The shopfront: a window between the piers, a stall riser and a sign board over it.
            float bay = 2.4;
            float bx = abs(fract(vInfo.x / bay) - 0.5) * bay;
            float pier = step(bx, 0.95);
            float riser = step(v, 0.8) * pier;
            float glazed = pier * step(0.8, v) * step(v, 2.9);
            vec4 inside = shopWindow(vInfo.x, v, bay, seed), board = shopBoard(vInfo.x, v, bay, seed, 2.9, 3.28);
            albedo = mix(albedo, vec3(0.45, 0.42, 0.38), riser * 0.85);
            albedo = mix(albedo, inside.rgb, glazed);
            albedo = mix(albedo, board.rgb, board.a);
            glazed *= inside.a * (1.0 - board.a);
            gGlass = mix(gGlass, 0.20, glazed);
            gSunny *= mix(1.0, 0.35, pier * step(0.8, v) * step(v, 2.9) * (1.0 - board.a));
            gLamp = inside.rgb * glazed;
          }
          // Far away the windows melt into the wall, they do not vanish from it.
          albedo = mix(albedo, plain * 0.80, 0.65 * smoothstep(280.0, 720.0, vDist));
        }
      }
      // Render ages: big soft tones, runs under the sills, splashes and damp at the foot, less sky low down.
      float wash = texture2D(uNoise, gp * vec2(0.13, 0.09)).r, runs = texture2D(uNoise, gp * vec2(1.7, 0.06)).g;
      float solid = 1.0 - step(0.01, gGlass);
      if (!gable && !isOffice && !isModern && len > 5.0 && vDist < 120.0) {
        // The rain comes down in a zinc pipe at one end of the wall.
        float x = (seed < 0.5 ? vInfo.x : len - vInfo.x) - 0.32, pipe = step(abs(x), 0.05) * step(v, eave - 0.1);
        float clip = step(abs(fract(v / 2.1) - 0.5), 0.02);
        albedo *= 1.0 - 0.22 * step(abs(x - 0.085), 0.035) * step(v, eave - 0.1);
        albedo = mix(albedo, vec3(0.50, 0.52, 0.53) * (0.80 + 0.45 * smoothstep(0.05, -0.03, x)) * (1.0 - 0.3 * clip), pipe * 0.92);
      }
      albedo *= mix(1.0, 0.86 + 0.28 * wash, solid);
      // Where the render was mended the tone is a little off.
      albedo *= 1.0 + solid * 0.05 * (smoothstep(0.49, 0.51, texture2D(uNoise, gp * 0.31 + 0.6).r + 0.02 * grain) - 0.5);
      albedo *= 1.0 - solid * 0.08 * smoothstep(0.50, 0.85, runs) * smoothstep(0.0, 3.0, v);
      albedo = mix(albedo, albedo * vec3(0.76, 0.74, 0.70), solid * (1.0 - smoothstep(0.0, 0.9, v + 0.6 * (grain - 0.5))) * 0.6);
      gSky = (0.80 + 0.20 * smoothstep(-0.2, 2.6, v)) * (gable ? 1.0 : 1.0 - 0.18 * smoothstep(eave - 1.0, eave, v));
    } else if (kind < 1.5) {                                        // the slate and tile roofs in staggered rows
      // Rows that follow the eaves: along the slope and up it, from where the point lies.
      vec3 along = normalize(vec3(N.z, 0.0, -N.x) + vec3(1e-5, 0.0, 0.0));
      vec2 q = vec2(dot(P - floor(cameraPosition / 512.0) * 512.0, along), P.y / max(0.25, sqrt(max(0.0, 1.0 - N.y * N.y))));
      bool tiled = vC.r > vC.b * 1.35;
      vec2 size = tiled ? vec2(0.30, 0.34) : vec2(0.30, 0.20);
      float rr = floor(q.y / size.y), tx = fract(q.x / size.x + mod(rr, 2.0) * 0.5), ty = fract(q.y / size.y);
      float seen = 1.0 - smoothstep(22.0, 75.0, vDist);
      float tint = h2(vec2(rr, floor(q.x / size.x + mod(rr, 2.0) * 0.5)));
      float wide = texture2D(uNoise, q * 0.045).r, fine = texture2D(uNoise, q * 0.31).g;
      // Slate is grey with a hint of blue, whatever the camera of the survey saw.
      vec3 base = tiled ? mix(vC, vec3(dot(vC, vec3(0.33))), 0.12) : mix(vC, vec3(dot(vC, vec3(0.33))) * vec3(0.96, 1.0, 1.05), 0.65);
      albedo = base * (0.70 + 0.24 * wide + 0.10 * (fine - 0.5));
      albedo *= 1.0 + seen * ((tiled ? 0.16 : 0.20) * (tint - 0.5) - 0.42 * smoothstep(0.16, 0.0, ty) - 0.16 * step(tx, 0.06) + (tiled ? 0.14 * sin(tx * 3.14159) : 0.08 * ty) - 0.04);
      albedo = mix(albedo, vec3(0.30, 0.34, 0.20), smoothstep(0.58, 0.82, fine * 0.5 + wide * 0.5) * 0.35);
    } else {                                                        // the flat roof: tar and gravel
      vec2 q = P.xz - floor(cameraPosition.xz / 512.0) * 512.0;
      float near0 = 1.0 - smoothstep(40.0, 130.0, vDist);
      albedo = vC * (0.78 + 0.26 * texture2D(uNoise, q * 0.043).r + 0.20 * mix(0.5, texture2D(uNoise, q * 0.9).g, near0));
      albedo *= 1.0 - 0.16 * near0 * step(abs(fract(q.x + 0.35 * q.y) - 0.5), 0.02);
    }
    if (uSnow > 0.01 && kind > 0.5) {
      // A thick blanket on every roof. Close by the rows of the tiles show in it, and here and there a thin place.
      N.y = abs(N.y);
      float rows = step(kind, 1.5) * (1.0 - smoothstep(20.0, 70.0, vDist)) * (0.5 + 0.5 * sin(vInfo.y * 29.9));
      float thin = 0.45 * smoothstep(0.56, 0.74, grain * 0.6 + grain2 * 0.4);
      albedo = mix(albedo, SNOW * (0.96 + 0.08 * grain2 - 0.05 * rows), snowCover(N, P) * (1.0 - thin));
    }
    float sunMul = mix(1.0, 0.8, uCloud * 0.6);
    vec3 col = paintLightW(albedo * (1.0 - 0.2 * uWet), N, sunMul * gSunny, 1.15 * gSky, P);
    col += gLamp * (0.26 + 2.2 * uNight * step(0.35, h1(seed * 71.0))) * mix(vec3(1.0), vec3(1.15, 0.95, 0.68), uNight);
    if (gGlass > 0.0) {
      // The pane shows the sky, and the dark street below the horizon.
      vec3 R = reflect(look, N);
      vec3 sky = mix(mix(uSkyHorizon, uSkyTop, pow(max(R.y, 0.0), 0.55)), vec3(0.20, 0.20, 0.19) * uDay, smoothstep(0.06, -0.10, R.y + 0.05 * (grain - 0.5)));
      float grazing = pow(1.0 - abs(dot(look, N)), 3.0);
      col = mix(col, sky * 0.92, clamp(gGlass + (1.0 - gGlass) * grazing * 0.7, 0.0, 0.9) * (1.0 - 0.6 * glow * uNight));
      col += uSunColor * pow(max(0.0, dot(R, uSunDir)), 300.0) * 0.8 * gGlass;
    }
    col += vec3(1.0, 0.76, 0.4) * glow * uNight * 0.9;
    col = pow(col, vec3(0.97));
    gl_FragColor = vec4(applyFogW(col, vDist, P.y), 1.0);
  }
`;

export function createBuildingMaterial(env, noiseTexture, quality) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...env.uniforms,
      uNoise: { value: noiseTexture },
      // low quality is LITE, not plain: the windows and the doors of the near houses stay (a street of blank boxes was the bug); only the small parts go
      uDetail: { value: quality && quality.id === 'low' ? LITE_DETAIL : 1 },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.DoubleSide,
  });
}
