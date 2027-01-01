/* Stunt-Foerer: dust, smoke, sparks, splashes, snow, fire and confetti: one cloud of points, one draw call. */
(function(){
'use strict';
const T=window.THREE,MAX=520;
function create(){
  const pos=new Float32Array(MAX*3),col=new Float32Array(MAX*4),size=new Float32Array(MAX),kind=new Float32Array(MAX),list=[];
  const g=new T.BufferGeometry(),A=(n,a,s)=>{const b=new T.BufferAttribute(a,s);b.setUsage(T.DynamicDrawUsage);g.setAttribute(n,b);return b;};
  const aP=A('position',pos,3),aC=A('rgba',col,4),aS=A('size',size,1),aK=A('kind',kind,1);
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{h:{value:600}},
    vertexShader:`attribute vec4 rgba;attribute float size,kind;varying vec4 c;varying float k;uniform float h;void main(){c=rgba;k=kind;vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;gl_PointSize=min(size*h/-v.z,220.);}`,
    fragmentShader:`varying vec4 c;varying float k;void main(){vec2 p=gl_PointCoord-.5;float d=length(p),a;if(k<.5){a=smoothstep(.5,.12,d)*(.82+.18*sin(p.x*17.+c.r*9.)*sin(p.y*19.));}else if(k<1.5){a=smoothstep(.5,.0,d);a*=a*1.4;}else{a=step(max(abs(p.x),abs(p.y)*1.7),.42);}if(a*c.a<.012)discard;gl_FragColor=vec4(c.rgb,a*c.a);
    #include <colorspace_fragment>
    }`});
  const points=new T.Points(g,m);points.frustumCulled=false;points.renderOrder=5;
  const tmp=new T.Color();
  /* o: n,x,y,z,spread,vx,vy,rv,g,life,size,grow,color|colors,a,kind (0 puff, 1 glow, 2 flake) */
  function emit(o){for(let i=0;i<o.n;i++){if(list.length>=MAX)list.shift();tmp.set(o.colors?o.colors[Math.floor(Math.random()*o.colors.length)]:o.color);const r=()=>Math.random()*2-1,s=o.spread??.2;
    list.push({x:o.x+r()*s,y:o.y+r()*s*.6,z:(o.z??0)+r()*(o.sz??.7),vx:(o.vx||0)+r()*(o.rv??1),vy:(o.vy||0)+r()*(o.rv??1)*.7,vz:r()*(o.rv??1)*.4,g:o.g??0,drag:o.drag??1.5,life:0,max:(o.life||.7)*(.6+Math.random()*.7),size:(o.size||.3)*(.6+Math.random()*.8),grow:o.grow??1,r:tmp.r,gr:tmp.g,b:tmp.b,a:o.a??.6,k:o.kind||0,w:o.kind===2?Math.random()*9:0});}}
  function update(dt,hpx){
    m.uniforms.h.value=hpx;let n=0;
    for(let i=list.length-1;i>=0;i--){const p=list[i];p.life+=dt;if(p.life>=p.max){list.splice(i,1);continue;}const d=Math.exp(-p.drag*dt);p.vx*=d;p.vz*=d;p.vy=p.vy*d-p.g*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;}
    for(const p of list){const t=p.life/p.max;pos[n*3]=p.x;pos[n*3+1]=p.y;pos[n*3+2]=p.z;col[n*4]=p.r;col[n*4+1]=p.gr;col[n*4+2]=p.b;col[n*4+3]=p.a*(1-t)*Math.min(1,t*9);size[n]=p.size*(1+t*p.grow)*(p.k===2?.4+.6*Math.abs(Math.sin(p.life*7+p.w)):1);kind[n]=p.k;n++;}
    g.setDrawRange(0,n);aP.needsUpdate=aC.needsUpdate=aS.needsUpdate=aK.needsUpdate=true;
  }
  return{points,emit,update,clear(){list.length=0;}};
}
window.DriveMadFx={create};
})();
