/* Stunt-Foerer: the ground of a level (cut open at the front like a slice of cake, so one sees what it is made of), the land
 * behind it, pits with water, rock or fire, and the things standing around in each world. */
(function(){
'use strict';
const {T,Kit,texture,strokes,rnd,reseed,paintMat,glowMat,mix,softBox,tube,profile}=window.DriveMadPaint;
const HALF=1.72,BACK=-6.5,FAR=-26,DEEP=15;

/* ---- painted ground textures ---- */
function paintTop(id,L){return texture(512,256,(ctx,w,h)=>{
  ctx.fillStyle=L.top[0];ctx.fillRect(0,0,w,h);
  if(id==='harbour'){
    strokes(ctx,w,h,220,L.top,{len:80,wide:14,alpha:.3});ctx.strokeStyle='#7f8786';ctx.lineWidth=3;for(const x of [1,256]){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
    ctx.fillStyle='#e9b233';ctx.fillRect(0,h-26,w,12);strokes(ctx,w,h,40,['#8f9796'],{y0:.88,y1:.96,len:26,wide:4,alpha:.6,noY:true});
  }else if(id==='fair'){
    for(let i=0;i<16;i++){ctx.fillStyle=L.top[i%5];ctx.fillRect(i*32,0,31,h);ctx.fillStyle='#4a2a1c';ctx.fillRect(i*32+30,0,2,h);ctx.fillStyle='#5a3724';ctx.fillRect(i*32+14,18,3,3);ctx.fillRect(i*32+14,h-22,3,3);}
    strokes(ctx,w,h,260,['#d9ad78','#8a5a34'],{len:60,wide:3,alpha:.28,angle:Math.PI/2,spread:.06});
  }else{
    strokes(ctx,w,h,420,L.top,{len:64,wide:12,alpha:.34,spread:.35});
    for(const y of [h*.27,h*.73]){strokes(ctx,w,h,90,[mix(L.top[3],'#000000',.16)],{y0:y/h-.09,y1:y/h+.09,len:90,wide:9,alpha:id==='snow'?.12:.22,spread:.05,noY:true});}
    for(let i=0;i<(id==='snow'?0:90);i++){const x=rnd()*w,y=rnd()*h,r=1.5+rnd()*3.5;ctx.fillStyle=mix(L.top[3],'#000000',.3);ctx.globalAlpha=.5;ctx.beginPath();ctx.ellipse(x+1,y+1.5,r,r*.7,0,0,7);ctx.fill();ctx.fillStyle=L.top[4];ctx.globalAlpha=.8;ctx.beginPath();ctx.ellipse(x,y,r,r*.7,0,0,7);ctx.fill();}
    ctx.globalAlpha=1;
    if(id==='sawmill')strokes(ctx,w,h,110,['#c9a266','#d9b87e'],{len:12,wide:2.4,alpha:.7,spread:3});
  }
});}
function paintFace(id,L){return texture(512,512,(ctx,w,h)=>{
  ctx.fillStyle=L.face[0];ctx.fillRect(0,0,w,h);
  const band=(y,t,c,a)=>{ctx.globalAlpha=a;ctx.fillStyle=c;for(const d of [-h,0,h]){ctx.beginPath();for(let x=0;x<=w;x+=8){const q=y+d+Math.sin(x/w*Math.PI*4+y)*7+Math.sin(x/w*Math.PI*10+y*2)*3;x?ctx.lineTo(x,q):ctx.moveTo(x,q);}for(let x=w;x>=0;x-=8)ctx.lineTo(x,y+d+t+Math.sin(x/w*Math.PI*6+y*3)*6);ctx.fill();}ctx.globalAlpha=1;};
  if(id==='harbour'){
    for(let i=0;i<8;i++){const x=i*64,g=ctx.createLinearGradient(x,0,x+64,0);g.addColorStop(0,'#45575f');g.addColorStop(.18,'#82969c');g.addColorStop(.46,'#8ba0a6');g.addColorStop(.6,'#566a72');g.addColorStop(1,'#4b5d66');ctx.fillStyle=g;ctx.fillRect(x,0,64,h);ctx.fillStyle='#2c3a41';ctx.fillRect(x,0,3,h);}
    strokes(ctx,w,h,170,['#8b5b3e','#a06a44','#5f7178'],{len:70,wide:7,alpha:.26,angle:Math.PI/2,spread:.08});strokes(ctx,w,h,40,['#b4c4c6'],{len:50,wide:3,alpha:.3,angle:Math.PI/2,spread:.05});
  }else if(id==='fair'){
    for(let i=0;i<8;i++){ctx.fillStyle=L.face[i%5];ctx.fillRect(0,i*64,w,62);ctx.fillStyle='#3a1f18';ctx.fillRect(0,i*64+61,w,3);for(let k=0;k<2;k++){const x=((i*173+k*256)%w);ctx.fillRect(x,i*64,3,62);}}
    strokes(ctx,w,h,300,['#b5774f','#4a2a20'],{len:110,wide:3,alpha:.3,spread:.03});
  }else{
    for(let i=0;i<13;i++)band(i*40+rnd()*16,12+rnd()*20,L.face[1+i%4],.62);
    strokes(ctx,w,h,420,L.face,{len:60,wide:10,alpha:.3,spread:.3});
    const stones=id==='snow'?16:id==='quarry'?34:44;
    for(let i=0;i<stones;i++){const x=rnd()*w,y=rnd()*h,r=6+rnd()*17,a=rnd()*3;for(const dx of [-w,0,w])for(const dy of [-h,0,h]){if(x+dx<-30||x+dx>w+30||y+dy<-30||y+dy>h+30)continue;ctx.save();ctx.translate(x+dx,y+dy);ctx.rotate(a*.3);const c=id==='scrap'?['#7a6a63','#8a4f35','#566067','#9a7a4a'][i%4]:mix(L.face[4],L.face[1],rnd()*.7);ctx.fillStyle=mix(L.face[3],'#000000',.25);ctx.beginPath();ctx.ellipse(1,3,r,r*.62,0,0,7);ctx.fill();ctx.fillStyle=c;if(id==='scrap'&&i%3===0)ctx.fillRect(-r,-r*.5,r*2,r);else{ctx.beginPath();ctx.ellipse(0,0,r,r*.6,0,0,7);ctx.fill();}ctx.fillStyle='#ffffff26';ctx.beginPath();ctx.ellipse(-r*.2,-r*.22,r*.6,r*.24,0,0,7);ctx.fill();ctx.restore();}}
    if(id==='sawmill'){ctx.strokeStyle='#8a6a48';for(let i=0;i<11;i++){ctx.lineWidth=2+rnd()*4;ctx.globalAlpha=.7;let x=rnd()*w,y=rnd()*h*.8;ctx.beginPath();ctx.moveTo(x,y);for(let k=0;k<6;k++){x+=(rnd()-.5)*50;y+=12+rnd()*18;ctx.lineTo(x,y);}ctx.stroke();}ctx.globalAlpha=1;}
  }
});}
const paintLand=L=>texture(256,256,(ctx,w,h)=>{ctx.fillStyle='#e6e6e6';ctx.fillRect(0,0,w,h);strokes(ctx,w,h,300,['#ffffff','#cfcfcf','#dadada','#f3f3f3'],{len:40,wide:12,alpha:.4,spread:3});});

/* ---- geometry from rows of points; each column: {u, rows:[[x,y,z,v,shade]..]} ---- */
function sheet(cols,mat,o={}){
  const pos=[],uv=[],c=[],ix=[],n=cols[0].length,tint=new T.Color(o.tint||'#ffffff');
  for(const rows of cols)for(const r of rows){pos.push(r[0],r[1],r[2]);uv.push(r[3],r[4]);const s=r[5]??1;if(r[6])c.push(r[6].r*s,r[6].g*s,r[6].b*s);else c.push(tint.r*s,tint.g*s,tint.b*s);}
  for(let i=0;i<cols.length-1;i++)for(let j=0;j<n-1;j++){const a=i*n+j,b=a+n;ix.push(a,a+1,b,b,a+1,b+1);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.setIndex(ix);g.computeVertexNormals();
  const m=new T.Mesh(g,mat);m.receiveShadow=true;return m;
}

function buildLand(sim,id,L,low){
  const group=new T.Group(),runs=sim.runs.filter(r=>!r.skin),xMin=-26,xMax=sim.finishX+40;
  // the line of the track everywhere, pits bridged, then smoothed: the height of the land behind
  const raw=[];for(let x=xMin;x<=xMax;x++){let y=sim.heightAt(x);if(y==null||sim.runs.some(r=>r.skin&&x>=r[0].x&&x<=r[r.length-1].x)){y=null;}raw.push(y);}
  let last=0;for(let i=0;i<raw.length;i++){if(raw[i]==null){let j=i;while(j<raw.length&&raw[j]==null)j++;const b=j<raw.length?raw[j]:last;for(let k=i;k<j;k++)raw[k]=last+(b-last)*((k-i+1)/(j-i+1));i=j-1;}else last=raw[i]>6&&raw[i]-last>5?last:raw[i];}
  let base=raw;for(let p=0;p<3;p++)base=base.map((_,i)=>{let s=0,n=0;for(let k=-7;k<=7;k++)if(base[i+k]!=null){s+=base[i+k];n++;}return s/n;});
  const B=x=>{const i=Math.max(0,Math.min(base.length-1.001,x-xMin)),k=Math.floor(i);return base[k]+((base[k+1]??base[k])-base[k])*(i-k)-.25;};
  const hills=(x,z)=>{const t=Math.max(0,Math.min(1,(-z-7)/16));return L.hill*t*(.75+.5*Math.sin(x*.11+z*.1)+.35*Math.sin(x*.27+1.3)+.2*Math.sin(x*.05-z*.3));};
  const topTex=paintTop(id,L),faceTex=paintFace(id,L),landTex=paintLand(L);
  const M=map=>new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide});
  const topMat=M(topTex),faceMat=M(faceTex),landMat=M(landTex);
  const lc=L.land.map(c=>new T.Color(c)),landCol=(x,z)=>lc[0].clone().lerp(lc[(Math.sin(x*.7+z)+Math.sin(x*.23-z*.6))>0?1:2],.5+.5*Math.sin(x*1.3+z*.9)*.8);
  const shade=d=>Math.max(.34,1.02-Math.pow(Math.max(0,d)/DEEP,.6)*.8);

  for(const run of runs){
    const cols=[],face=[],back=[];
    const pts=[];for(let i=0;i<run.length;i++){const a=run[i],b=run[i+1];pts.push({x:a.x,y:a.y});if(b&&b.x-a.x>1.2){const n=Math.ceil((b.x-a.x)/1.1);for(let k=1;k<n;k++)pts.push({x:a.x+(b.x-a.x)*k/n,y:a.y+(b.y-a.y)*k/n});}}
    let s=0;pts.forEach((q,i)=>{if(i)s+=Math.hypot(q.x-pts[i-1].x,q.y-pts[i-1].y);
      const u=s/6;
      cols.push([[q.x,q.y-.16,HALF+.1,u,1.05,.95],[q.x,q.y-.03,HALF+.06,u,1.01,1.06],[q.x,q.y,HALF-.05,u,.98,1.08],[q.x,q.y,0,u,.5,1],[q.x,q.y,-HALF,u,0,.95]]);
      face.push([0,.14,.5,1.2,2.6,5,9,DEEP].map(d=>[q.x,q.y-.14-d,HALF+.09-Math.min(.12,d*.1),q.x/7,(q.y-d)/7,d<.3?.78:shade(d)]));
      const by=B(q.x);back.push([-HALF,-2.1,-3,-4.4,BACK].map((z,k)=>{const t=[0,.12,.35,.75,1][k],y=q.y*(1-t)+by*t-(k===1?.16:0)+(k>1?Math.sin(q.x*1.7+k)*.06:0);return[q.x,y,z,q.x/4,z/4,k===1?.74:.98,L.sea?undefined:landCol(q.x,z)];}));
    });
    group.add(sheet(cols,topMat),sheet(face,faceMat),sheet(back,L.sea?topMat:landMat,{}));
    // the two ends
    for(const [q,dir] of [[pts[0],-1],[pts[pts.length-1],1]])
      group.add(sheet([[HALF+.04,0],[-HALF,0],[-2.1,.12],[-3,.35],[-4.4,.75],[BACK,1]].map(([z,t])=>{const top=q.y*(1-t)+B(q.x)*t-(t?.2:.02);return[0,.3,1.5,4,8,DEEP].map(d=>[q.x+dir*.01,top-d,z,z/7,(q.y-d)/7,(.86-.16*t)*shade(d)]);}),faceMat));   // follows the shape of the ground, nothing sticks out above it
  }
  // pits: neighbours with only a tower between them share one floor
  const areas=[];for(const p of [...sim.pits].sort((a,b)=>a.x0-b.x0)){const l=areas[areas.length-1];if(l&&sim.runs.some(r=>r.skin&&Math.abs(r[0].x-l.x1)<.1&&Math.abs(r[r.length-1].x-p.x0)<.1)){l.x1=p.x1;l.y=Math.min(l.y,p.y);}else areas.push({...p});}
  const waters=[];
  for(const a of areas){
    const wet=/water/.test(a.kind),fl=wet?a.y-1.6:a.y-.5,n=Math.max(2,Math.ceil((a.x1-a.x0)/1.5)),xs=[];for(let i=0;i<=n;i++)xs.push(a.x0+(a.x1-a.x0)*i/n);
    const bump=(x,z)=>wet?0:Math.abs(Math.sin(x*2.1+z*1.7))*.35;
    group.add(sheet(xs.map(x=>[HALF,0,-2.5,-4.6,BACK].map(z=>[x,fl+bump(x,z),z,x/7,z/7,.62])),faceMat));
    group.add(sheet(xs.map(x=>{const t=B(x);return[0,.25,.5,.75,1].map(k=>[x,t+(fl-t)*k,BACK-.1+Math.sin(x*1.3+k*5)*.12,x/7,(t+(fl-t)*k)/7,.95-k*.42]);}),faceMat));
    group.add(sheet(xs.map(x=>[0,1,4,DEEP].map(d=>[x,fl-d+bump(x,HALF),HALF+.02,x/7,(fl-d)/7,.55*shade(d)+.05])),faceMat));
    if(wet){waters.push({x0:a.x0,x1:a.x1,y:a.y,z0:BACK,z1:HALF+.03});}
    a.floor=fl;
  }
  // land behind, up to where the painted ridge takes over
  const zs=[BACK+1.2,BACK,-8,-10,-13,-17,-21,FAR],far=[];
  if(!L.sea){for(let x=xMin-14;x<=xMax+14;x+=2)far.push(zs.map(z=>[x,B(x)+hills(x,z)-(z>BACK?.5:0),z,x/5,z/5,1,landCol(x,z)]));const m=sheet(far,landMat);group.add(m);}
  else{
    const seaY=areas.length?Math.min(...areas.map(a=>a.y)):-3;waters.push({x0:xMin-60,x1:xMax+60,y:seaY,z0:-95,z1:BACK-.02,open:true});
    for(const run of runs){const a=run[0].x,b=run[run.length-1].x;const xs=[];for(let x=a;x<b;x+=3)xs.push(x);xs.push(b);group.add(sheet(xs.map(x=>[[x,B(x),BACK,x/7,0,.9],[x,seaY-1,BACK-.05,x/7,1,.6]]),faceMat));}
  }
  return{group,B,hills,areas,waters,height:(x,z)=>B(x)+(z<BACK?hills(x,z):0),textures:[topTex,faceTex,landTex],mats:[topMat,faceMat,landMat]};
}

/* water: one moving surface and a see-through cut at the front */
function buildWater(list,L,icy){
  const group=new T.Group();if(!list.length)return{group,update(){}};
  const time={value:0},[light,dark]=(L.water||['#2b8fa8','#0c3a50']).map(c=>new T.Color(c));
  const surf=new T.ShaderMaterial({transparent:true,uniforms:{t:time,a:{value:light},b:{value:dark},fogC:{value:new T.Color(L.fog)},far:{value:L.fogFar}},
    vertexShader:`varying vec3 w;varying float d;uniform float t;void main(){vec4 p=modelMatrix*vec4(position,1.);p.y+=sin(p.x*1.3+t*1.7)*.05+sin(p.z*1.1+p.x*.6+t*1.2)*.05;w=p.xyz;vec4 v=viewMatrix*p;d=-v.z;gl_Position=projectionMatrix*v;}`,
    fragmentShader:`varying vec3 w;varying float d;uniform float t,far;uniform vec3 a,b,fogC;float s(vec2 p){return sin(p.x*1.9+t*1.1+sin(p.y*2.3-t*.7)*1.2)*sin(p.y*2.7+t*.8+sin(p.x*1.3+t*.5));}
      void main(){float n=s(w.xz*.9)+.6*s(w.zx*2.1+3.);vec3 c=mix(b,a,.62+.2*n);c+=vec3(.75,.85,.85)*smoothstep(1.02,1.3,n)*.65;c=mix(c,a*1.15+.06,clamp(d/60.,0.,.6));gl_FragColor=vec4(mix(c,fogC,smoothstep(far*.45,far,d)),.94);
      #include <colorspace_fragment>
      }`});
  const cut=new T.MeshBasicMaterial({transparent:true,vertexColors:true,opacity:.84,depthWrite:false,fog:false});
  for(const q of list){
    const nx=Math.min(160,Math.max(2,Math.ceil((q.x1-q.x0)/1.2))),nz=q.open?10:6,g=new T.PlaneGeometry(q.x1-q.x0,q.z1-q.z0,nx,nz);g.rotateX(-Math.PI/2);
    const m=new T.Mesh(g,surf);m.position.set((q.x0+q.x1)/2,q.y,(q.z0+q.z1)/2);group.add(m);
    if(!q.open){
      const f=new T.PlaneGeometry(q.x1-q.x0,DEEP,1,6),c=[],p=f.attributes.position;for(let i=0;i<p.count;i++){const k=Math.pow(.5-p.getY(i)/DEEP,.55),cc=light.clone().multiplyScalar(1.15).lerp(dark,Math.min(1,k*1.25));c.push(cc.r,cc.g,cc.b);}
      f.setAttribute('color',new T.Float32BufferAttribute(c,3));const fm=new T.Mesh(f,cut);fm.position.set((q.x0+q.x1)/2,q.y-DEEP/2-.02,q.z1+.02);fm.renderOrder=3;group.add(fm);
    }
  }
  return{group,update(t){time.value=t;},mats:[surf,cut]};
}
window.DriveMadLand={HALF,BACK,DEEP,buildLand,buildWater,sheet};
})();
