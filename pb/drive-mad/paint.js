/* Stunt-Foerer: tools for the painted look. Kit collects many small shapes into one mesh with painted (vertex) colours,
 * so a whole fairground is one draw call; the textures are painted on canvases when a world loads, nothing is downloaded. */
(function(){
'use strict';
const T=window.THREE;
const mats={};
let seed=1;
const rnd=()=>{seed=seed*16807%2147483647;return(seed&0xfffffff)/0x10000000;};
const reseed=n=>{seed=(n*7919+13)%2147483647||1;};
const col=new T.Color(),m4=new T.Matrix4(),q4=new T.Quaternion(),eul=new T.Euler(),v3=new T.Vector3(),n3=new T.Matrix3(),pos3=new T.Vector3(),scl3=new T.Vector3();

/* box with soft edges: the light catches the rim, which is what makes it look solid instead of cut from paper */
function softBox(w,h,d,r=.05){
  r=Math.min(r,w*.45,h*.45,d*.45);
  const g=new T.BoxGeometry(1,1,1,3,3,3),p=g.attributes.position,n=g.attributes.normal,half=[w/2,h/2,d/2];
  for(let i=0;i<p.count;i++){
    const c=[p.getX(i),p.getY(i),p.getZ(i)],o=[0,0,0],q=[0,0,0];
    for(let k=0;k<3;k++){const s=Math.sign(c[k]),outer=Math.abs(c[k])>.4;q[k]=s*(half[k]-r);o[k]=outer?s:0;}
    const l=Math.hypot(...o)||1;
    p.setXYZ(i,q[0]+o[0]/l*r,q[1]+o[1]/l*r,q[2]+o[2]/l*r);n.setXYZ(i,o[0]/l,o[1]/l,o[2]/l);
  }
  return g;
}
const cyl=(r,h,seg=14,r2=r)=>new T.CylinderGeometry(r2,r,h,seg,1);
const ball=(r,a=12,b=9)=>new T.SphereGeometry(r,a,b);
const rock=(r,k=.28)=>{const g=new T.IcosahedronGeometry(r,1),p=g.attributes.position,memo={};for(let i=0;i<p.count;i++){const key=[p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(2)).join();const f=memo[key]??(memo[key]=1-k/2+rnd()*k);p.setXYZ(i,p.getX(i)*f,p.getY(i)*f*.9,p.getZ(i)*f);}g.computeVertexNormals();return g;};
function tube(points,r=.04,seg=6,closed=false){
  const c=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),closed,'catmullrom',.1);
  return new T.TubeGeometry(c,Math.max(2,points.length*3),r,seg,closed);
}
/* a side view outline (x,y) with thickness d, edges rounded */
function profile(points,d,bevel=.05,curve=false){
  const s=new T.Shape();points.forEach((p,i)=>{if(!i)s.moveTo(p[0],p[1]);else if(p.length===4)s.quadraticCurveTo(p[2],p[3],p[0],p[1]);else s.lineTo(p[0],p[1]);});
  const g=new T.ExtrudeGeometry(s,{depth:Math.max(.01,d-bevel*2),bevelEnabled:bevel>0,bevelSize:bevel*.8,bevelThickness:bevel,bevelSegments:3,curveSegments:10});
  g.translate(0,0,-(d-bevel*2)/2);return curve?g:g;
}

/* workspaces of the kits: used again and again, a level has over a million numbers */
const pool=[];
class Kit{
  constructor(){this.v=null;this.len=0;}
  /* o: x y z, rx ry rz, sx sy sz or s, shade = how much darker the bottom is, jitter, flat */
  add(geo,color,o={}){
    const g=geo.index?geo.toNonIndexed():geo;
    eul.set(o.rx||0,o.ry||0,o.rz||0);q4.setFromEuler(eul);const s=o.s??1;
    m4.compose(pos3.set(o.x||0,o.y||0,o.z||0),q4,scl3.set((o.sx??1)*s,(o.sy??1)*s,(o.sz??1)*s));
    if(this.base)m4.premultiply(this.base);
    n3.getNormalMatrix(m4);
    const P=g.attributes.position,N=g.attributes.normal;g.computeBoundingBox();
    const y0=g.boundingBox.min.y,hh=Math.max(.001,g.boundingBox.max.y-y0),shade=o.shade??.22,j=o.jitter??.05,k=1+(rnd()-.5)*j*2;
    const top=o.top?new T.Color(o.top):null;col.set(color);const r=col.r,gg=col.g,b=col.b;
    this.v=this.v||pool.pop()||new Float32Array(9*20000);
    if(this.len+P.count*9>this.v.length){const w=new Float32Array(Math.max(this.v.length*2,this.len+P.count*9));w.set(this.v);this.v=w;}
    const V=this.v;let at=this.len;this.len+=P.count*9;
    for(let i=0;i<P.count;i++,at+=9){
      v3.fromBufferAttribute(P,i);const t=(v3.y-y0)/hh;
      const f=k*(1-shade+shade*1.35*t);v3.applyMatrix4(m4);V[at]=v3.x;V[at+1]=v3.y;V[at+2]=v3.z;
      v3.fromBufferAttribute(N,i).applyMatrix3(n3).normalize();V[at+3]=v3.x;V[at+4]=v3.y;V[at+5]=v3.z;
      const u=top?Math.max(0,t*1.6-.6):0;
      V[at+6]=(top?r+(top.r-r)*u:r)*f;V[at+7]=(top?gg+(top.g-gg)*u:gg)*f;V[at+8]=(top?b+(top.b-b)*u:b)*f;
    }
    if(g!==geo)g.dispose();geo.dispose();return this;
  }
  box(w,h,d,color,o={}){return this.add(softBox(w,h,d,o.r??.04),color,o);}
  cyl(r,h,color,o={}){return this.add(cyl(r,h,o.seg||14,o.r2??r),color,o);}
  ball(r,color,o={}){return this.add(ball(r,o.seg||12,o.seg2||9),color,o);}
  rock(r,color,o={}){return this.add(rock(r,o.k),color,o);}
  /* round bar from a to b */
  bar(a,b,r,color,o={}){
    const A=new T.Vector3(...a),B=new T.Vector3(...b),L=A.distanceTo(B),g=o.square?softBox(r*2,L,r*2,r*.3):cyl(r,L,o.seg||7);
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),B.clone().sub(A).normalize());
    g.applyQuaternion(q);return this.add(g,color,{x:(A.x+B.x)/2,y:(A.y+B.y)/2,z:(A.z+B.z)/2,shade:.1,...o});
  }
  /* lattice mast or jib between two points, width w */
  lattice(a,b,w,color,o={}){
    const A=new T.Vector3(...a),B=new T.Vector3(...b),L=A.distanceTo(B),dir=B.clone().sub(A).normalize(),side=new T.Vector3(0,0,1),up=new T.Vector3().crossVectors(side,dir).normalize();
    const at=(t,u,s)=>A.clone().addScaledVector(dir,t*L).addScaledVector(up,u*w/2).addScaledVector(side,s*w/2).toArray(),n=Math.max(2,Math.round(L/(w*1.15))),r=o.r||.05;
    for(const u of [-1,1])for(const s of [-1,1])this.bar(at(0,u,s),at(1,u,s),r,color,o);
    for(let i=0;i<n;i++){const t0=i/n,t1=(i+1)/n,f=i%2?1:-1;for(const s of [-1,1])this.bar(at(t0,f,s),at(t1,-f,s),r*.6,color,{...o,seg:5});for(const u of [-1,1])this.bar(at(t0,u,f),at(t1,u,-f),r*.6,color,{...o,seg:5});}
    return this;
  }
  at(x,y,z,ry=0,s=1,rz=0){this.base=new T.Matrix4().compose(new T.Vector3(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(0,ry,rz)),new T.Vector3(s,s,s));return this;}
  end(){this.base=null;return this;}
  geometry(){
    const g=new T.BufferGeometry(),n=this.len/9,V=this.v;
    ['position','normal','color'].forEach((name,k)=>{const a=new Float32Array(n*3);for(let i=0,s=k*3,d=0;i<n;i++,s+=9){a[d++]=V[s];a[d++]=V[s+1];a[d++]=V[s+2];}g.setAttribute(name,new T.BufferAttribute(a,3));});
    if(V)pool.push(V);this.v=null;this.len=0;return g;
  }
  mesh(material=paintMat(),shadow=true){const m=new T.Mesh(this.geometry(),material);m.castShadow=m.receiveShadow=shadow;return m;}
  get empty(){return!this.len;}
}
const paintMat=()=>mats.paint||(mats.paint=new T.MeshLambertMaterial({vertexColors:true}));
const metalMat=()=>mats.metal||(mats.metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:.35,envMapIntensity:.9}));
const glowMat=()=>mats.glow||(mats.glow=new T.MeshBasicMaterial({vertexColors:true,fog:true}));

/* ---- painted textures ---- */
function canvas(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);return c;}
function texture(w,h,draw,o={}){
  const t=new T.CanvasTexture(canvas(w,h,draw));t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;t.onUpdate=()=>{t.image.width=t.image.height=0;};   // once it is on the graphics chip the canvas is only memory (Safari keeps it for long)
  if(o.repeat!==false)t.wrapS=T.RepeatWrapping,t.wrapT=o.clampT?T.ClampToEdgeWrapping:T.RepeatWrapping;return t;
}
const mix=(a,b,t)=>'#'+new T.Color(a).lerp(new T.Color(b),t).getHexString();
/* brush strokes that wrap around the edges, so the picture tiles */
function strokes(ctx,w,h,n,colors,o={}){
  for(let i=0;i<n;i++){
    const x=rnd()*w,y=(o.y0??0)*h+rnd()*h*((o.y1??1)-(o.y0??0)),l=(o.len||40)*(.4+rnd()),t=(o.wide||8)*(.4+rnd()),a=(o.angle||0)+(rnd()-.5)*(o.spread??.5);
    ctx.fillStyle=colors[Math.floor(rnd()*colors.length)];ctx.globalAlpha=(o.alpha||.25)*(.4+rnd()*.6);
    for(const dx of [-w,0,w])for(const dy of o.noY?[0]:[-h,0,h]){if(x+dx<-l||x+dx>w+l||y+dy<-l||y+dy>h+l)continue;ctx.save();ctx.translate(x+dx,y+dy);ctx.rotate(a);ctx.beginPath();ctx.ellipse(0,0,l/2,t/2,0,0,7);ctx.fill();ctx.restore();}
  }
  ctx.globalAlpha=1;
}
window.DriveMadPaint={T,Kit,softBox,cyl,ball,rock,tube,profile,rnd,reseed,paintMat,metalMat,glowMat,canvas,texture,mix,strokes};
})();
