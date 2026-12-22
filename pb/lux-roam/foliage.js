// Leaves for the trees, bushes and the forest roof: painted dabs on the crown,
// a ragged outline instead of straight facets, and light that shines through.
import { createRng } from './noise.js';
const T = THREE;
const SIZE = 256;

function sheet(renderer, draw, wrap) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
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

const VERTEX = `
attribute vec3 color; attribute vec3 aLeaf;
varying vec3 vN,vC,vTint,vView; varying vec3 vLeaf; varying float vFog;
uniform float uFogDensity;
void main(){
  mat4 M=modelMatrix*instanceMatrix;
  vec3 size=vec3(length(M[0].xyz),length(M[1].xyz),length(M[2].xyz));
  vec4 wp=M*vec4(position,1.);
  vN=normalize(mat3(M)*(normal/(size*size)));
  vC=color; vLeaf=aLeaf;
  vTint=instanceColor;
  vView=cameraPosition-wp.xyz;
  vec4 mv=viewMatrix*wp;
  vFog=1.-exp2(-1.4427*uFogDensity*uFogDensity*dot(mv.xyz,mv.xyz));
  gl_Position=projectionMatrix*mv;
}`;
const FRAGMENT = `
uniform sampler2D uCover,uSpray;
uniform vec3 uFogColor,uSunDir;
varying vec3 vN,vC,vTint,vView; varying vec3 vLeaf; varying float vFog;
void main(){
  vec3 N=normalize(vN),V=normalize(vView),c=vC;
  float far=smoothstep(35.,130.,length(vView));
  if(vLeaf.z<.5){
    c*=.62+.5*max(0.,dot(N,uSunDir));
  }else{
    float tone;
    if(vLeaf.z<1.5){
      tone=texture2D(uCover,vLeaf.xy).r;
      // The outline frays where the crown turns away from the viewer.
      if(abs(dot(N,V))<(.62-tone)*mix(1.15,.5,far)) discard;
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
    }
    float sun=dot(N,uSunDir);
    float lit=smoothstep(-.35,.95,sun);
    // Leaves with the sun behind them glow.
    float through=pow(max(0.,-dot(V,uSunDir)),3.)*.35;
    vec3 shade=vec3(.80,.94,1.04),light=vec3(1.58,1.54,1.26);
    c*=mix(shade,light,lit)*(.62+.72*tone)*vTint;
    c+=vec3(.24,.33,.06)*through*tone;
  }
  gl_FragColor=vec4(mix(c,uFogColor,vFog),1.);
}`;

export function createFoliage(renderer, env) {
  const { uFogColor, uFogDensity, uSunDir } = env.uniforms;
  const leaves = sheet(renderer, cover, T.RepeatWrapping);
  return {
    leaves,
    material: new T.ShaderMaterial({
      uniforms: {
        uFogColor,
        uFogDensity,
        uSunDir,
        uCover: { value: leaves },
        uSpray: { value: sheet(renderer, spray, T.ClampToEdgeWrapping) },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: T.DoubleSide,
    }),
  };
}
