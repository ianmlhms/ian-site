// Leaves for the trees, bushes and the forest roof: painted dabs on the crown,
// a ragged outline instead of straight facets, and light that shines through.
// The season and the snow are uniforms, only the bare wood of winter has its own models.
import { createRng } from './noise.js';
import { PAINT_LIGHT_GLSL } from './light-glsl.js';
const T = THREE;
const SIZE = 256;

function sheet(renderer, draw, wrap, width = SIZE) {
  const cv = document.createElement('canvas');
  cv.width = width;
  cv.height = SIZE;
  draw(cv.getContext('2d'));
  const t = new T.CanvasTexture(cv);
  t.wrapS = t.wrapT = wrap;
  t.colorSpace = T.NoColorSpace;
  t.anisotropy = Math.min(2, renderer.capabilities.getMaxAnisotropy());
  return t;
}
function leaf(g, x, y, size, turn, tone) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.fillStyle = `rgb(${tone},${tone},${tone})`;
  g.beginPath();
  g.moveTo(-size, 0);
  g.quadraticCurveTo(0, -size * 0.62, size, 0);
  g.quadraticCurveTo(0, size * 0.62, -size, 0);
  g.fill();
  g.restore();
}
// A tile of leaves on dark gaps. The tone is the light, dark gaps get cut out at the outline.
const cover = (g) => {
  const rng = createRng(91);
  g.fillStyle = 'rgb(40,40,40)';
  g.fillRect(0, 0, SIZE, SIZE);
  const clumps = Array.from({ length: 13 }, () => [rng() * SIZE, rng() * SIZE, 34 + rng() * 26]);
  for (let i = 0; i < 1500; i++) {
    const [cx, cy, r] = clumps[i % clumps.length],
      a = rng() * Math.PI * 2,
      d = Math.sqrt(rng()) * r,
      x = cx + Math.cos(a) * d,
      y = cy + Math.sin(a) * d;
    // Each clump is lit from above.
    const tone = 92 + 70 * Math.max(0, Math.min(1, 0.5 - (y - cy) / (1.8 * r))) + (i / 1500) * 46 + rng() * 40,
      size = 5 + rng() * 5,
      turn = rng() * Math.PI;
    for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) leaf(g, x + dx, y + dy, size, turn, tone | 0);
  }
};
// One spray of leaves with a free outline, for the cards around a crown.
const spray = (g) => {
  const rng = createRng(47);
  g.clearRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < 330; i++) {
    const a = rng() * Math.PI * 2,
      lobe = 0.78 + 0.22 * Math.sin(a * 5 + 1.3),
      d = Math.pow(rng(), 0.62) * SIZE * 0.43 * lobe,
      x = SIZE / 2 + Math.cos(a) * d,
      y = SIZE / 2 + Math.sin(a) * d * 0.92;
    const tone = 96 + 66 * (1 - y / SIZE) + (i / 330) * 50 + rng() * 40;
    leaf(g, x, y, 9 + rng() * 8, rng() * Math.PI, tone | 0);
  }
};

// Bare wood for the winter, two pictures side by side: a branch with its twigs, growing up from the
// middle of the lower edge, and a whole tree for far away. Red is the light, green the snow on top.
const twigs = (g) => {
  const rng = createRng(12);
  const strokes = [];
  function grow(x, y, angle, length, width, depth) {
    const bend = (rng() - 0.5) * 0.35,
      mx = x + Math.cos(angle) * length * 0.5,
      my = y - Math.sin(angle) * length * 0.5,
      X = mx + Math.cos(angle + bend) * length * 0.5,
      Y = my - Math.sin(angle + bend) * length * 0.5;
    strokes.push([x, y, mx, my, X, Y, width]);
    if (!depth) return;
    const n = depth > 1 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const side = i === 2 ? 0.12 : i ? -1 : 1,
        from = i === 2 ? 1 : 0.45 + 0.4 * rng();
      grow(x + (X - x) * from, y + (Y - y) * from, angle + bend + side * (0.42 + 0.3 * rng()), length * (0.6 + 0.16 * rng()), Math.max(1.5, width * 0.64), depth - 1);
    }
  }
  function print(left, right) {
    g.save();
    g.beginPath();
    g.rect(left, 0, right - left, SIZE);
    g.clip();
    g.lineCap = 'round';
    for (const [paint, k, up] of [[(w) => `rgb(${100 + (w < 3 ? 50 : 0)},0,0)`, 1, 0], [() => 'rgb(150,255,0)', 0.62, 0.3]])
      for (const [x, y, mx, my, X, Y, w] of strokes) {
        // Snow only stays on wood that lies.
        if (up && Math.abs(X - x) < 0.35 * Math.abs(Y - y)) continue;
        g.strokeStyle = paint(w);
        g.lineWidth = w * k;
        g.beginPath();
        g.moveTo(left + x, y - up * w);
        g.quadraticCurveTo(left + mx, my - up * w, left + X, Y - up * w);
        g.stroke();
      }
    g.restore();
    strokes.length = 0;
  }
  g.clearRect(0, 0, 2 * SIZE, SIZE);
  grow(SIZE / 2, SIZE, Math.PI / 2, SIZE * 0.34, 6, 4);
  print(0, SIZE);
  // The whole tree: a trunk and limbs that rise and spread.
  strokes.push([128, 256, 128, 200, 129, 150, 9], [129, 150, 129, 110, 131, 66, 5]);
  for (let i = 0; i < 11; i++) {
    const y = 176 - i * 10.5,
      side = i % 2 ? 1 : -1,
      steep = 0.42 + i * 0.075;
    grow(129, y, side > 0 ? steep : Math.PI - steep, 50 - i * 2, 4.4, 3);
  }
  print(SIZE, 2 * SIZE);
};

const WHO_GLSL = `float hash(vec2 p){ return fract(sin(dot(fract(p*.0137),vec2(127.1,311.7)))*4375.85); }`;
// The same trees seen from the sun (sun-shadow.js), and everything else that casts a shadow: without leaves aLeaf is 0.
export const CASTER_VERTEX = `
attribute vec3 aLeaf; varying vec3 vLeaf; uniform vec3 uYear;
${WHO_GLSL}
void main(){
  mat4 M=modelMatrix;
  vec3 p=position;
  #ifdef USE_INSTANCING
  M=modelMatrix*instanceMatrix;
  if(uYear.z>.5&&aLeaf.z>.5&&length(M[1].xyz)<3.){
    bool green=hash(M[3].xz)<=.42;
    if(aLeaf.z>3.5?green:!green) p=vec3(0.);
  }
  #endif
  vLeaf=aLeaf;
  gl_Position=projectionMatrix*viewMatrix*M*vec4(p,1.);
}`;
export const CASTER_FRAGMENT = `
uniform sampler2D uSpray,uTwigs; varying vec3 vLeaf;
void main(){
  if(vLeaf.z>3.5){ if(texture2D(uTwigs,vLeaf.xy).a<.3) discard; }
  else if(vLeaf.z>1.5&&vLeaf.z<2.5&&texture2D(uSpray,vLeaf.xy).a<.4) discard;
  gl_FragColor=vec4(1.);
}`;
const VERTEX = `
attribute vec3 color; attribute vec3 aLeaf;
varying vec3 vN,vC,vTint,vView,vGlow; varying vec3 vLeaf; varying float vFog;
uniform float uFogDensity;
uniform vec3 uYear;
${WHO_GLSL}
void main(){
  mat4 M=modelMatrix*instanceMatrix;
  vec3 size=vec3(length(M[0].xyz),length(M[1].xyz),length(M[2].xyz));
  vec3 p=position;
  vC=color; vLeaf=aLeaf;
  vTint=instanceColor;
  vGlow=vec3(.20,.24,.06);
  // One tree is not like the next: who it is decides about blossom, colour and bare wood.
  float who=hash(M[3].xz),tone=hash(M[3].zx+31.);
  bool bush=size.y<3.;
  if(aLeaf.z>.5&&aLeaf.z<2.5){
    vec3 leaf=mix(vec3(.245,.330,.120),mix(vec3(.300,.345,.130),vec3(.205,.300,.135),who),tone);      // lime, oak, beech
    if(uYear.x>.5){
      leaf=mix(vec3(.33,.50,.15),vec3(.43,.55,.21),tone);
      if(bush?who<.16:who<.17&&size.y<11.) leaf=bush?vec3(.74,.64,.12):tone<.5?vec3(.76,.68,.67):vec3(.74,.52,.58);
    }else if(uYear.y>.5){
      leaf=who<.16?vec3(.36,.42,.14):who<.45?vec3(.60,.49,.15):who<.72?vec3(.60,.35,.12):who<.88?vec3(.50,.21,.10):vec3(.43,.29,.15);
      leaf*=.88+.24*tone;
      // The top turns first.
      leaf=mix(leaf,vec3(.40,.43,.14),(1.-smoothstep(.45,.85,p.y+.25*tone))*.45);
      if(bush&&who<.4) leaf=vec3(.27,.37,.16);
    }else if(uYear.z>.5){
      // Only evergreen bushes keep a crown.
      leaf=vec3(.20,.31,.16);
      if(who>.42) p=vec3(0.);
    }
    vC=color/vec3(.27,.42,.16)*leaf;
    vGlow=leaf*vec3(.6,.55,.28);
  }else if(aLeaf.z>3.5&&aLeaf.z<4.5&&bush&&who<=.42) p=vec3(0.);
  else if(aLeaf.z>2.5&&aLeaf.z<3.5&&uYear.z>.5) vC*=vec3(.84,.90,.98);
  vec4 wp=M*vec4(p,1.);
  vN=normalize(mat3(M)*(normal/(size*size)));
  vView=cameraPosition-wp.xyz;
  vec4 mv=viewMatrix*wp;
  vFog=1.-exp2(-1.4427*uFogDensity*uFogDensity*dot(mv.xyz,mv.xyz));
  gl_Position=projectionMatrix*mv;
}`;
const FRAGMENT = `
uniform sampler2D uCover,uSpray,uTwigs;
varying vec3 vN,vC,vTint,vView,vGlow; varying vec3 vLeaf; varying float vFog;
${PAINT_LIGHT_GLSL}
void main(){
  vec3 N=normalize(vN),V=normalize(vView),c=vC;
  float far=smoothstep(35.,130.,length(vView)),snow=0.;
  if(vLeaf.z<.5){
    c*=.52+.62*max(0.,dot(N,uSunDir))*sunShadowAt(-vView,N);
    snow=.4*smoothstep(.3,.9,N.x)+smoothstep(.4,.7,N.y);
  }else if(vLeaf.z>3.5){
    vec4 s=texture2D(uTwigs,vLeaf.xy);
    if(s.a<mix(.5,.22,far)) discard;
    c*=(.55+1.05*s.r)*(.82+.38*smoothstep(-.5,.9,dot(N,uSunDir)));
    snow=smoothstep(.2,.6,s.g/max(s.a,.01))*.95+.22*far;
  }else{
    float tone;
    if(vLeaf.z<1.5){
      tone=texture2D(uCover,vLeaf.xy).r;
      // The outline frays where the crown turns away from the viewer.
      if(abs(dot(N,V))<(.66-tone)*mix(1.35,.5,far)) discard;
      // Gaps between the twigs, more of them low down.
      if(tone<mix(.27+.07*smoothstep(.2,-.6,N.y),0.,far)) discard;
    }else if(vLeaf.z<2.5){
      vec4 s=texture2D(uSpray,vLeaf.xy);
      // Seen from its edge a spray would smear.
      float edge=abs(dot(normalize(cross(dFdx(vView),dFdy(vView))),V));
      if(s.a*smoothstep(.12,.42,edge)<mix(.5,.3,far)) discard;
      tone=s.r;
    }else{
      // Needles hang from the hem of each skirt.
      float comb=abs(fract(vLeaf.x)-.5)*2.,fine=abs(fract(vLeaf.x*4.3+vLeaf.y*2.)-.5)*2.;
      if(vLeaf.y<mix(.2*comb+.09*fine,.1,far)) discard;
      tone=mix(.36+.3*fine+.22*(1.-comb)*(1.-vLeaf.y),.58,far);
      // Snow bends the branches: white along each of them, green in between.
      snow=.86*smoothstep(.40,.74,(1.-comb)*.62+.35*(1.-vLeaf.y)+.14*fine);
    }
    float sun=dot(N,uSunDir);
    // The crown hides the sun from its own far side, a house or the next tree from all of it.
    float seen=sunShadowAt(-vView+uSunDir*1.5,N);
    float lit=smoothstep(-.30,.90,sun)*mix(.40,1.,seen);
    // Under clouds the light comes from everywhere above.
    lit=mix(.50+.25*N.y,lit,min(1.,uShade*1.5));
    // Leaves with the sun behind them glow.
    float through=pow(max(0.,-dot(V,uSunDir)),3.)*.35*uShade*seen;
    vec3 shade=vec3(.84,.94,1.0),light=vec3(1.52,1.40,1.12);
    // Deep between the leaves it is dark.
    c*=mix(shade,light,lit)*(.52+.82*tone)*vTint;
    c+=vGlow*(through+.22*uShade*smoothstep(.15,-.7,N.y))*tone;
    if(vLeaf.z<2.5) snow=smoothstep(.25,.75,N.y+(tone-.5)*.9);
    snow*=.80+.2*lit;
  }
  if(uSnow>0.) c=mix(c,vec3(.82,.86,.92)*(.80+.24*smoothstep(-.4,.9,dot(N,uSunDir))),clamp(snow,0.,1.)*uSnow*.92);
  c=grade(c*uDay)+c*lampLight(cameraPosition-vView,N);
  gl_FragColor=vec4(mix(c,uFogColor,vFog),1.);
}`;

export function createFoliage(renderer, env) {
  const leaves = sheet(renderer, cover, T.RepeatWrapping);
  return {
    leaves,
    material: new T.ShaderMaterial({
      uniforms: {
        ...env.uniforms,
        uCover: { value: leaves },
        uSpray: { value: sheet(renderer, spray, T.ClampToEdgeWrapping) },
        uTwigs: { value: sheet(renderer, twigs, T.ClampToEdgeWrapping, 2 * SIZE) },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: T.DoubleSide,
    }),
  };
}
