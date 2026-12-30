// Adapted from Lux Drive's ground-shader and paint-textures. The geometry
// supplies the surface class. One local mask projects house and tree shade
// onto pavements, paint and asphalt without a second 3D rendering pass.
const T = THREE;
const vertex = `
attribute vec4 paint;
varying vec4 vPaint;
varying vec3 vWorld;
varying float vFog;
uniform float uFogDensity;
void main(){
 vWorld=position;
 vec4 mv=viewMatrix*vec4(position,1.);
 vFog=1.-exp2(-1.4427*uFogDensity*uFogDensity*dot(mv.xyz,mv.xyz));
 vPaint=paint;
 gl_Position=projectionMatrix*mv;
}`;
const fragment = `
uniform sampler2D uAsphalt,uPavement,uCobble,uGround,uNoise,uMask,uLeaves;
uniform sampler2D uCampus;
uniform vec4 uBounds;
uniform vec2 uCentre;
uniform vec3 uFogColor;
varying vec4 vPaint;
varying vec3 vWorld;
varying float vFog;
void main(){
 vec2 P=vWorld.xz;
 vec3 c=vPaint.rgb;
 float kind=floor(vPaint.a*255.+.5);
 vec2 m=(P-uCentre)/224.;
 float w=1.-smoothstep(.38,.5,max(abs(m.x),abs(m.y)));
 vec3 mask=texture2D(uMask,m+.5).rgb;
 // Each surface uses the same world coordinates in neighbouring cells.
 if (kind==1.) {
   c *= .47 + texture2D(uAsphalt,P*.285).rgb*vec3(2.15,2.1,2.04);
 } else if (kind==2. || kind==3.) {
   c *= .49 + .84*texture2D(uPavement,P*.28).rgb;
 } else if(kind==4.) {
   vec3 mid=texture2D(uNoise,P*.019).rgb;
   vec3 broad=texture2D(uNoise,P*.0037).rgb;
   c *= (.38 + texture2D(uGround,P*.085).rgb*vec3(1.,.98,1.16))*(.80+.40*mid.r);
   // Meadows are never one green: dry and lush patches, and blades close by.
   c *= mix(vec3(1.04,.99,.88),vec3(.92,1.,.90),smoothstep(.35,.65,broad.g));
   float close=1.-smoothstep(8.,30.,distance(cameraPosition,vWorld));
   c *= 1.+close*(texture2D(uLeaves,P*1.13).r-.58)*.15;
   c=mix(c,vec3(.69,.67,.61),mask.g*w*.9);
 } else if(kind==5.) {
   vec3 n=texture2D(uNoise,P*vec2(.01,.048)).rgb;
   c *= .91 + .18*n.b;
 } else if(kind==6.) {
   c *= .5+texture2D(uCobble,P*.36).rgb;
 } else if(kind==7.) {
   // Hedges and the roof of the forest: leaves, projected along the steepest axis.
   vec3 n=abs(cross(dFdx(vWorld),dFdy(vWorld)));
   vec2 uv=n.y>=max(n.x,n.z)?P:n.x>n.z?vWorld.zy:vWorld.xy;
   float near=texture2D(uLeaves,uv*.26).r,clump=texture2D(uLeaves,uv*.047).r;
   c *= .42+.6*mix(near,.55,smoothstep(40.,140.,distance(cameraPosition,vWorld)))+.5*clump;
 } else if(kind==8.||kind==9.) {
   // A flower bed, or the stones of an old garden wall.
   vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
   float close=1.-smoothstep(25.,60.,distance(cameraPosition,vWorld));
   vec2 uv=abs(n.y)>.6?P:vec2(dot(P,normalize(vec2(n.z,-n.x)+1e-4)),vWorld.y);
   if(kind==8.){
     float bloom=step(.52,fract(sin(dot(floor(uv*11.),vec2(12.99,78.23)))*43758.5));
     c=mix(vec3(.27,.43,.18)*(.7+.6*texture2D(uLeaves,uv*.4).r),c,mix(.5,bloom,close));
   } else {
     float row=floor(uv.y/.21);
     vec2 cell=vec2(uv.x/.46+fract(row*.37)*3.,uv.y/.21),f=fract(cell);
     float tone=fract(sin(dot(floor(cell),vec2(41.3,17.7)))*4758.5);
     float joint=max(step(f.x,.06),step(f.y,.12));
     c*=mix(1.,(.84+.3*tone)*(1.-.3*joint),close);
   }
 }
 if(kind==2.||kind==4.){
   c=mix(c,mask.b>.65?vec3(.62,.35,.30):vec3(.42,.44,.47),w*min(1.,mask.b*1.9));
   if(uBounds.z>0.){
     vec2 uv=(P-uBounds.xy)/uBounds.zw;
     if(min(uv.x,uv.y)>=0. && max(uv.x,uv.y)<=1.){
       vec4 area=texture2D(uCampus,uv);
       c=mix(c,area.rgb,area.a);
     }
   }
 }
 c *= 1.-mask.r*w*vec3(.35,.31,.215);
 gl_FragColor=vec4(mix(c,uFogColor,vFog),1.);
}`;

export function groundPaint(day, world) {
  const mask = document.createElement('canvas');
  mask.width = mask.height = 512;
  const g = mask.getContext('2d', { alpha: false }),
    texture = new T.CanvasTexture(mask);
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  const centre = new T.Vector2(-10000, -10000);
  const { asphalt, pavement, cobble, ground, noise } = day.textures;
  const material = new T.ShaderMaterial({
    uniforms: {
      ...day.env.uniforms,
      uAsphalt: { value: asphalt },
      uPavement: { value: pavement },
      uGround: { value: ground },
      uNoise: { value: noise },
      uCobble: { value: cobble },
      uLeaves: { value: day.leaves },
      uCentre: { value: centre },
      uMask: { value: texture },
      uCampus: { value: null },
      uBounds: { value: new T.Vector4(0, 0, 0, 0) },
    },
    side: T.DoubleSide,
    vertexShader: vertex,
    fragmentShader: fragment,
  });
  const M = new T.Matrix4();
  let total = 0;
  function update(s, town, furniture, blocks, campus) {
    material.uniforms.uCampus.value = campus?.userData.paint || null;
    const bounds = material.uniforms.uBounds.value;
    if (campus) bounds.copy(campus.userData.bounds);
    else bounds.set(0, 0, 0, 0);
    const known = town.all.size + [...blocks.values()].filter((b) => b.life).length;
    if (total === known && Math.hypot(s.x - centre.x, s.z - centre.y) < 26) return;
    total = known;
    centre.set(Math.floor(s.x), Math.floor(s.z));
    const k = mask.width / 224;
    g.setTransform(k, 0, 0, k, k * (112 - centre.x), k * (112 - centre.y));
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'black';
    g.fillRect(centre.x - 113, centre.y - 113, 226, 226);
    g.globalCompositeOperation = 'lighten';
    g.lineJoin = g.lineCap = 'round';
    function line(color, width) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    }
    function crown(x, z, h, width) {
      if (Math.abs(x - centre.x) > 122 || Math.abs(z - centre.y) > 122) return;
      g.beginPath();
      g.ellipse(x - h * 0.29, z - h * 0.13, width ? width * 0.5 : h * 0.34, width ? width * 0.37 : h * 0.25, 0.45, 0, Math.PI * 2);
      g.fillStyle = '#bd0000';
      g.fill();
      line('#780000', 0.72);
      line('#370000', 1.45);
      g.beginPath();
      g.moveTo(x, z);
      g.lineTo(x - h * 0.2, z - h * 0.1);
      line('#ac0000', 0.4);
    }
    // Continue the paving around the clipped ends of footways at junctions.
    for (const e of world.area(s.x, s.z, 120)) {
      if (!(e.flags & 3) || e.tube || e.bridge) continue;
      g.beginPath();
      g.moveTo(e.a.x, e.a.z);
      g.lineTo(e.b.x, e.b.z);
      line('#00e800', e.w * 2 + 3.26);
    }
    world.verges.paint(g, s);
    for (const c of town.all) {
      if (Math.abs(c.x - centre.x) > 225 || Math.abs(c.z - centre.y) > 225) continue;
      for (const b of c.items) {
        const p = b.pts,
          dx = Math.min(18, b.eave * 0.43),
          dz = dx * 0.53;
        g.beginPath();
        for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
        g.closePath();
        line('#005b00', 6.8);
        line('#00ad00', 4.7);
        line('#a4d400', 1.5);
        g.beginPath();
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          const x = p[i],
            z = p[i + 1],
            a = p[j],
            d = p[j + 1];
          g.moveTo(a, d);
          g.lineTo(x, z);
          g.lineTo(x - dx, z - dz);
          g.lineTo(a - dx, d - dz);
          g.closePath();
        }
        g.fillStyle = '#b90000';
        g.fill();
        line('#890000', 0.55);
        line('#400000', 1.3);
      }
      for (const t of c.trees) crown(...t);
    }
    for (const b of blocks.values()) {
      if (!b.detail || Math.abs(b.x + 125 - s.x) > 258 || Math.abs(b.z + 125 - s.z) > 258) continue;
      g.fillStyle = '#00f400';
      for (const ring of b.life?.paving || []) {
        g.beginPath();
        for (const p of ring) g.lineTo(...p);
        g.fill();
      }
      for (const [x, y, z, h] of b.grove || []) crown(x, z, h || 8);
    }
    for (const mesh of [furniture.lamps, furniture.seats]) {
      g.beginPath();
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, M);
        const x = M.elements[12],
          z = M.elements[14];
        g.moveTo(x, z);
        if (mesh === furniture.lamps) g.lineTo(x - 3, z - 1.6);
        else g.lineTo(x - 0.51, z - 0.24);
      }
      line('#bf0000', mesh === furniture.lamps ? 0.27 : 1.04);
    }
    texture.needsUpdate = true;
  }
  return { material, update };
}
