/* Stunt-Foerer: the cars, the driver and the spring legs, as the camera sees them. Shapes follow the collision hulls in core.js. */
(function(){
'use strict';
const {T,Kit,softBox,tube,profile,metalMat,paintMat,glowMat,mix}=window.DriveMadPaint;
const DARK='#2a2e34',GREY='#8b959d',GLASS='#2f4656';
const shape=(k,pts,d,c,o)=>k.add(profile(pts,d,o?.b??.06),c,{shade:.18,jitter:0,...o});
const lamp=(k,g,x,y,z,r=.09)=>{k.cyl(r*1.25,.1,GREY,{x:x-.02,y,z,rz:Math.PI/2});g.ball(r,'#fff3c4',{x:x+.03,y,z,sx:.5,shade:0});};
const tail=(g,x,y,z)=>g.box(.05,.1,.16,'#ff3b34',{x,y,z,shade:0});
const arch=(k,x,y,r,z,c)=>{const g=new T.TorusGeometry(r,.055,7,16,Math.PI*.95);k.add(g,c,{x,y,z,rz:.08,sz:2.6,shade:0});};

const BODY={
  buggy(k,g,f){const c='#e8542c';
    shape(k,[[-1.02,-.08],[.9,-.12],[1.2,.03],[1.19,.17],[.56,.36],[.3,.3],[-.3,.24],[-.72,.34],[-.78,.5],[-1.14,.48],[-1.14,.06]],.98,c,{b:.09});
    shape(k,[[-.9,.02],[.85,-.03],[.62,.1],[-.7,.13]],1.02,'#fff1d6',{b:.02});shape(k,[[-.95,-.16],[.9,-.2],[.9,-.08],[-.95,-.06]],.9,DARK,{b:.03});
    for(const z of [-.46,.46]){k.add(tube([[.56,.3,z],[.16,.92,z*.9],[-.5,.98,z*.9],[-.98,.44,z]],.042,7),DARK,{shade:0});k.bar([-.5,.96,z*.9],[-.42,.2,z],.032,DARK);k.bar([.16,.9,z*.9],[-.46,.5,z],.024,DARK);}
    for(const [x,y] of [[.16,.92],[-.5,.98]])k.bar([x,y,-.42],[x,y,.42],.038,DARK);k.box(.1,.09,.84,DARK,{x:.18,y:1.02});for(const z of [-.3,-.1,.1,.3])g.cyl(.072,.05,'#fff3c4',{x:.25,y:1.02,z,rz:Math.PI/2,shade:0});
    k.box(.44,.3,.56,'#737d86',{x:-.98,y:.6});for(const z of [-.17,0,.17])k.cyl(.07,.16,'#d8dee2',{x:-.98,y:.8,z});for(const z of [-.34,.34])k.add(tube([[-.9,.6,z],[-1.2,.52,z],[-1.36,.68,z]],.045,7),'#c7ced3');
    k.cyl(.15,.16,'#ffb02e',{x:-.82,y:.84,z:.24});k.box(.34,.5,.5,'#3a3f48',{x:-.45,y:.42,r:.09,rz:.14});
    for(const z of [-.3,.3])lamp(k,g,1.13,.16,z,.1);tail(g,-1.16,.36,-.34);tail(g,-1.16,.36,.34);
    f.cyl(.19,.03,'#fff',{x:-.06,y:.07,z:.535,rx:Math.PI/2,shade:0});f.box(.045,.19,.02,DARK,{x:-.05,y:.07,z:.56,shade:0,r:.005});
  },
  mini(k,g,f){const c='#35a58c';
    shape(k,[[-.93,-.14],[.92,-.14],[.99,.02],[.96,.2],[.84,.3],[-.84,.34],[-.96,.16]],1.06,c,{b:.1});
    shape(k,[[-.8,.28],[.5,.26],[.27,.76],[.12,.84],[-.66,.84],[-.82,.66]],.96,'#fdf6e6',{b:.07});
    shape(k,[[-.02,.34],[.4,.33],[.2,.72],[-.02,.74]],1,GLASS,{b:.012});shape(k,[[-.7,.35],[-.1,.34],[-.1,.74],[-.6,.74]],1,GLASS,{b:.012});
    for(const z of [-.28,.28])k.box(1.9,.012,.14,'#fdf6e6',{x:.0,y:.335,z,r:.004});
    k.box(.07,.1,.98,'#d8dee2',{x:1,y:-.05});k.box(.06,.1,.5,'#d8dee2',{x:.98,y:.12});for(const z of [-.38,.38])lamp(k,g,.95,.16,z,.12);tail(g,-.97,.16,-.4);tail(g,-.97,.16,.4);k.bar([-.2,.86,-.3],[-.2,.86,.3],.02,DARK);k.box(.5,.05,.5,DARK,{x:-.2,y:.86});
  },
  pickup(k,g,f){const c='#3c76c4';
    shape(k,[[-1.48,-.1],[1.36,-.12],[1.5,.05],[1.46,.3],[.74,.42],[-.44,.42],[-.46,.3],[-1.5,.3]],1.16,c,{b:.08});
    shape(k,[[-.44,.38],[.76,.36],[.44,.92],[.3,.98],[-.3,.98],[-.42,.9]],1.06,c,{b:.07});shape(k,[[.02,.44],[.62,.42],[.36,.86],[.02,.87]],1.1,GLASS,{b:.012});shape(k,[[-.32,.44],[-.08,.44],[-.08,.87],[-.26,.87]],1.1,GLASS,{b:.012});
    for(const z of [-.54,.54])k.box(1.04,.3,.1,c,{x:-.98,y:.42,z});k.box(.08,.3,1.1,c,{x:-1.48,y:.42});k.box(.98,.05,.98,'#4a4f57',{x:-.96,y:.34});k.box(.5,.34,.7,'#c99a5f',{x:-1.05,y:.52});k.cyl(.19,.7,'#d8582f',{x:-.66,y:.55,rx:Math.PI/2});
    k.box(2.6,.09,1.2,'#f4ead2',{x:-.02,y:.06,r:.02});k.box(.1,.16,1.16,'#d8dee2',{x:1.52,y:-.02});k.box(.06,.2,.7,DARK,{x:1.48,y:.17});for(const z of [-.44,.44])lamp(k,g,1.45,.2,z,.1);tail(g,-1.55,.34,-.46);tail(g,-1.55,.34,.46);k.bar([.3,1,-.3],[.3,1,.3],.03,GREY);
  },
  monster(k,g,f){const c='#7a3fb0';
    shape(k,[[-1.28,.04],[1.22,.02],[1.36,.18],[1.3,.4],[.5,.5],[-.58,.5],[-.6,.42],[-1.3,.44]],1.1,c,{b:.08});shape(k,[[-.58,.46],[.52,.44],[.24,1],[.1,1.06],[-.44,1.06],[-.56,.98]],1,c,{b:.07});
    shape(k,[[-.05,.52],[.4,.5],[.18,.95],[-.05,.96]],1.04,GLASS,{b:.012});shape(k,[[-.48,.52],[-.15,.52],[-.15,.96],[-.42,.96]],1.04,GLASS,{b:.012});
    for(const s of [0,1,2])shape(k,[[1.2-s*.1,.1],[.55-s*.3,.16],[.75-s*.25,.2],[.25-s*.32,.27],[.6-s*.2,.29],[.2-s*.3,.38],[1.15-s*.1,.34]],1.12,['#ffd23c','#ff9c2e','#f25c2a'][s],{b:.006+s*-.001,sx:1-s*.12});
    k.box(1.9,.14,.7,DARK,{y:-.1});k.bar([-.9,-.1,0],[-.98,-.45,0],.07,GREY);k.bar([.9,-.1,0],[1.02,-.45,0],.07,GREY);for(const z of [-.3,.3])k.add(tube([[-.62,.5,z],[-.72,1.25,z],[-.8,1.3,z]],.05,7),'#d8dee2');
    k.box(.1,.16,1.1,'#d8dee2',{x:1.38,y:.14});for(const z of [-.4,.4])lamp(k,g,1.32,.3,z,.1);for(const z of [-.3,0,.3])lamp(k,g,.12,1.16,z,.08);tail(g,-1.34,.32,-.42);tail(g,-1.34,.32,.42);
  },
  bus(k,g,f){const c='#f4b02a';
    shape(k,[[-2.04,-.14],[1.94,-.14],[2.04,.05],[2,.36],[1.36,.5],[-2.05,.5]],1.2,c,{b:.08});shape(k,[[-2.03,.42],[1.36,.42],[1.3,1.16],[1.16,1.3],[-1.9,1.3],[-2.02,1.18]],1.16,c,{b:.08});
    shape(k,[[-2,1.24],[1.24,1.24],[1.14,1.36],[-1.86,1.36]],1.06,'#fff4dc',{b:.04});for(let i=0;i<5;i++)k.add(softBox(.44,.4,1.24,.05),GLASS,{x:-1.66+i*.54,y:.9,shade:.1,jitter:0});k.add(softBox(.42,.5,1.24,.05),GLASS,{x:1.04,y:.86,shade:.1,jitter:0});
    for(const y of [.2,.52])k.box(3.4,.05,1.25,DARK,{x:-.3,y,r:.01});k.box(.12,.18,1.16,DARK,{x:2.06,y:-.04});for(const z of [-.42,.42])lamp(k,g,2,.22,z,.1);tail(g,-2.1,.3,-.46);tail(g,-2.1,.3,.46);for(const z of [-.4,.4])g.ball(.07,'#ff9a3c',{x:1.18,y:1.42,z,shade:0});
    for(let i=0;i<4;i++)k.ball(.12,['#f0c8a0','#8a5a3c','#e8b890','#c98f66'][i],{x:-1.6+i*.54,y:.84,z:.56,shade:0});
  }
};
const SEAT={buggy:[-.3,.52,0],mini:[-.2,.62,0],pickup:[.02,.72,0],monster:[-.18,.82,0],bus:[.72,1.1,.0]};

function driver(){
  const k=new Kit();k.add(new T.CapsuleGeometry(.16,.2,5,12),'#2f6fb5',{y:.02,shade:.3});k.bar([.05,.1,.17],[.36,.0,.15],.055,'#2f6fb5');k.bar([.05,.1,-.17],[.36,.0,-.15],.055,'#2f6fb5');k.ball(.06,'#f2c79c',{x:.38,y:0,z:.15});k.ball(.06,'#f2c79c',{x:.38,y:0,z:-.15});
  const torso=k.mesh(metalMat()),h=new Kit();
  h.ball(.235,'#f2c79c',{y:.02,seg:16,seg2:12,shade:.1});h.add(new T.SphereGeometry(.275,20,14,0,Math.PI*2,0,Math.PI*.62),'#fbf4e4',{y:.04,rz:.16,shade:.15});h.add(new T.SphereGeometry(.282,20,14,-.38,.76,0,Math.PI*.6),'#e8542c',{y:.04,ry:Math.PI/2,rz:0,shade:0});
  h.add(new T.SphereGeometry(.262,16,8,-1,2,1.05,.62),'#22303c',{y:.03,ry:Math.PI/2+Math.PI/2*0,shade:0});for(const z of [-.085,.085])h.ball(.045,'#ffffff',{x:.225,y:-.02,z,sx:.5,shade:0});for(const z of [-.085,.085])h.ball(.024,'#1c1e22',{x:.248,y:-.02,z,sx:.5,shade:0});h.ball(.04,'#e8ab82',{x:.245,y:-.085,shade:0});
  const head=new T.Group();head.add(h.mesh(metalMat()));head.position.y=.4;
  const sg=new T.PlaneGeometry(.62,.13,8,1);sg.translate(-.31,0,0);const scarf=new T.Mesh(sg,new T.MeshLambertMaterial({color:'#ffd23c',side:T.DoubleSide}));scarf.position.set(-.1,.22,.06);
  const g=new T.Group();g.add(torso,head,scarf);g.userData={head,scarf,base:sg.attributes.position.array.slice()};return g;
}
function wheel(r,mono){
  const k=new Kit(),w=mono?.56:.36;
  const pts=[[r*.58,-w/2],[r*.86,-w/2],[r*.97,-w*.36],[r,-w*.2],[r,w*.2],[r*.97,w*.36],[r*.86,w/2],[r*.58,w/2]].map(a=>new T.Vector2(...a));
  k.add(new T.LatheGeometry(pts,26),'#26282d',{rx:Math.PI/2,shade:0,jitter:0});
  const n=mono?14:18;for(let i=0;i<n;i++){const a=i*Math.PI*2/n;for(const s of [-1,1])k.add(softBox(r*.17,r*.1,w*.44,.02),'#34373d',{x:Math.cos(a+s*.09)*r*.99,y:Math.sin(a+s*.09)*r*.99,z:s*w*.25,rz:a+Math.PI/2,shade:0,jitter:0});}
  k.cyl(r*.6,w*.72,'#dfe4e7',{rx:Math.PI/2,seg:22,shade:0});k.cyl(r*.5,w*.76,'#4a5058',{rx:Math.PI/2,seg:22,shade:0});
  for(let i=0;i<5;i++){const a=i*Math.PI*2/5;k.add(softBox(r*.5,r*.16,w*.82,.02),'#e6eaec',{x:Math.cos(a)*r*.3,y:Math.sin(a)*r*.3,rz:a,shade:0,jitter:0});}k.cyl(r*.15,w*.9,'#ffb02e',{rx:Math.PI/2,seg:12,shade:0});
  return k.geometry();
}
const springGeo=()=>{const pts=[];for(let i=0;i<=54;i++){const t=i/54;pts.push(new T.Vector3(Math.cos(t*Math.PI*12)*.075,-t,Math.sin(t*Math.PI*12)*.075));}return new T.TubeGeometry(new T.CatmullRomCurve3(pts),90,.021,5);};

function build(spec,ghost){
  const id=spec.id,root=new T.Group(),body=new T.Group();root.add(body);
  const k=new Kit(),g=new Kit(),f=new Kit();BODY[id](k,g,f);
  const gm=ghost?new T.MeshBasicMaterial({color:'#e8f4ff',transparent:true,opacity:.42,depthWrite:false,fog:false}):null;
  const main=k.mesh(gm||metalMat(),!ghost);body.add(main);
  const lamps=g.mesh(gm||glowMat(),false);if(!ghost){body.add(lamps);if(!f.empty)body.add(f.mesh(metalMat(),false));}
  // the ground pan gets a shallow dark belly so that the springs have something to hang on
  const wg=wheel(spec.r,id==='monster'),tw=id==='monster'?.78:id==='bus'||id==='pickup'?.6:.6;
  const wheels=[0,1].map(()=>{const p=new T.Group();for(const z of [-tw,tw]){const m=new T.Mesh(wg,gm||metalMat());m.position.z=z;m.castShadow=!ghost;p.add(m);}root.add(p);return p;});
  let legs=[],drv=null,bonnet=null;
  if(!ghost){
    const sg=springGeo(),sm=new T.MeshStandardMaterial({color:'#ffd23c',roughness:.4,metalness:.3}),rod=new T.CylinderGeometry(.032,.032,1,7);rod.translate(0,-.5,0);const rm=new T.MeshStandardMaterial({color:'#c3cbd1',roughness:.3,metalness:.6});
    wheels.forEach((w,i)=>{for(const z of [-.47,.47]){const s=new T.Mesh(sg,sm),r=new T.Mesh(rod,rm),arm=new T.Mesh(rod,rm);body.add(s,r,arm);legs.push({i,z,s,r,arm});}
      const ax=new T.Mesh(new T.CylinderGeometry(.045,.045,tw*2,8),rm);ax.rotation.x=Math.PI/2;w.add(ax);});
    drv=driver();drv.position.set(...SEAT[id]);body.add(drv);
    const b=new Kit();b.add(profile([[-.3,-.03],[.32,-.06],[.3,.02],[-.3,.06]],.8,.02),{buggy:'#e8542c',mini:'#35a58c',pickup:'#3c76c4',monster:'#7a3fb0',bus:'#f4b02a'}[id]);bonnet=b.mesh(metalMat());bonnet.visible=false;bonnet.position.set(spec.hull[2][0]-.5,spec.hull[3][1]+.16,0);body.add(bonnet);
  }
  root.userData={spec,body,wheels,legs,drv,bonnet,main,lamps,head:{v:0,y:0,x:0,vx:0},last:null};return root;
}
const up=new T.Vector3(0,-1,0),d3=new T.Vector3();
const stretch=(m,x0,y0,z0,x1,y1,z1)=>{d3.set(x1-x0,y1-y0,z1-z0);const L=d3.length()||.01;m.position.set(x0,y0,z0);m.quaternion.setFromUnitVectors(up,d3.normalize());m.scale.set(1,L,1);};

/* s = sim, f = part of a step between the last two, z = sideways shift (looping) */
function sync(view,s,f,t,dt,z=0){
  const u=view.userData,car=s.car,L=(a,b)=>a+(b-a)*f,b=car.body,c=b.getPosition(),x=L(car.px0,c.x),y=L(car.py0,c.y),a=L(car.pa0,b.getAngle());
  u.body.position.set(x,y,z);u.body.rotation.z=a;
  const flat=s.state==='dead'&&s.reason==='press';u.body.scale.y=flat?.22:1;if(flat)u.body.position.y=y-.35;
  const ca=Math.cos(a),sa=Math.sin(a);
  car.wheels.forEach((w,i)=>{const q=w.body.getPosition(),wx=L(w.px0,q.x),wy=L(w.py0,q.y),v=u.wheels[i];v.position.set(wx,wy,z);v.rotation.z=L(w.pa0,w.body.getAngle());v.scale.y=flat?.5:1;
    const dx=wx-x,dy=wy-y,lx=dx*ca+dy*sa,ly=-dx*sa+dy*ca,on=s.state!=='dead',mx=i?u.spec.front-.16:u.spec.rear+.16,my=u.spec.hull[3][1]+.06;
    for(const e of u.legs)if(e.i===i){e.s.visible=e.r.visible=e.arm.visible=on;if(on){stretch(e.s,mx,my,e.z,lx,ly+.06,e.z);stretch(e.r,mx,my,e.z,lx,ly,e.z);stretch(e.arm,mx+(i?-.45:.45),-.08,e.z*.8,lx,ly,e.z);}}});
  if(u.drv){
    u.drv.visible=s.state!=='dead';const h=u.head,v=b.getLinearVelocity(),prev=u.last||{x:v.x,y:v.y};
    if(dt>0){const ax=C(( v.x-prev.x)/dt,40),ay=C((v.y-prev.y)/dt,60);const fx=-(ax*ca+ay*sa),fy=-(-ax*sa+ay*ca);h.vx+=(fx*.16-h.x*190-h.vx*13)*dt;h.v+=(fy*.1-h.y*240-h.v*14)*dt;h.x=C(h.x+h.vx*dt,.13);h.y=C(h.y+h.v*dt,.13);}u.last={x:v.x,y:v.y};
    const hd=u.drv.userData.head;hd.position.set(h.x,.4+h.y,0);hd.rotation.z=-h.x*2.4-a*.25;u.drv.rotation.z=-h.x*.8;
    const sc=u.drv.userData.scarf,p=sc.geometry.attributes.position,bs=u.drv.userData.base,sp=Math.min(1,Math.hypot(v.x,v.y)/9);for(let i=0;i<p.count;i++){const q=-bs[i*3];p.setY(i,bs[i*3+1]+Math.sin(t*15-q*9)*.1*q*(.25+sp)-q*q*(1-sp)*1.1);p.setX(i,bs[i*3]*(.5+.5*sp));p.setZ(i,Math.cos(t*11-q*7)*.07*q);}p.needsUpdate=true;
    const dm=s.damage;u.bonnet.visible=dm>.8&&s.state!=='dead';if(u.bonnet.visible)u.bonnet.rotation.z=.25+.25*Math.sin(t*17)*Math.min(1,Math.abs(v.x)/8)+dm*.16;
  }
}
const C=(v,m)=>Math.max(-m,Math.min(m,v));

/* loose pieces after a crash */
function pieces(s,id){
  const color={buggy:'#e8542c',mini:'#35a58c',pickup:'#3c76c4',monster:'#7a3fb0',bus:'#f4b02a'}[id];
  return s.debris.map(d=>{let m;if(d.kind==='driver'){m=driver();m.children[0].position.y=-.1;m.userData.head.position.y=.3;const k=new Kit();for(const z of [-.1,.1]){k.bar([0,-.2,z],[.1,-.52,z*1.6],.065,'#2d3340');k.box(.2,.09,.12,'#1f2228',{x:.14,y:-.56,z:z*1.6});}m.add(k.mesh(metalMat()));}else{const k=new Kit();k.box(d.w,d.h,d.kind==='bumper'?1.05:.8,d.kind==='bumper'?'#d8dee2':color);m=k.mesh(metalMat());}m.userData.d=d;return m;});
}
function syncPieces(list,f,z){for(const m of list){const d=m.userData.d,c=d.body.getPosition();m.position.set(d.px0+(c.x-d.px0)*f,d.py0+(c.y-d.py0)*f,z+(d.kind==='driver'?.25:0));m.rotation.z=d.pa0+(d.body.getAngle()-d.pa0)*f;}}
window.DriveMadCars={build,sync,pieces,syncPieces};
})();
