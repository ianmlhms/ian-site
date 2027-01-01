/* Stunt-Foerer: the physics, without any DOM (runs in the page and in node, see harness.js). Metres, seconds, y up.
 * planck (Box2D) moves real bodies; this file adds the car, the level pen (P) that lays out ground and obstacles, and the rules:
 * crash, coin, finish. Fixed steps and no random numbers, so the same key presses always give the same run. */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('../../assets/vendor/planck/planck-1.5.1.min.js'));
  else root.DriveMadCore=factory(root.planck);
})(typeof globalThis!=='undefined'?globalThis:this,function(PL){
'use strict';
const V=(x,y)=>new PL.Vec2(x,y);
const DT=1/60,SUB=2,G=14,START_X=0,WALL_DEPTH=16;
const CAT={GROUND:1,CAR:2,PROP:4,DEBRIS:8,LOOP_UP:16,LOOP_DOWN:32};
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t,smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};

const BREAKS=new Set(['crate','rock','iceblock']);   // these burst when the car hits them, so nothing can pile up in its way

/* ---- cars: every one drives differently. hull/roof are the collision shapes, view data lives in car-view.js ---- */
const CARS=[
  {id:'buggy',stars:0,lb:'Buggy',en:'Buggy',infoLb:'Brav an allem gutt',infoEn:'Good at everything',
    mass:10,wheelMass:1.1,r:.43,rear:-.82,front:.88,axle:-.3,hz:3.6,damp:.62,power:92,top:16,air:11,grip:1.5,
    hull:[[-1.12,-.1],[1.12,-.12],[1.24,.1],[1.05,.3],[-1.16,.34]],roof:[[-.7,.34],[.42,.3],[.12,.94],[-.5,.94]]},
  {id:'mini',stars:10,lb:'Mini',en:'Mini',infoLb:'Liicht a flénk, kippt séier',infoEn:'Light and nimble, tips over fast',
    mass:6.5,wheelMass:.8,r:.34,rear:-.62,front:.64,axle:-.26,hz:4.2,damp:.6,power:70,top:17.5,air:15,grip:1.5,
    hull:[[-.92,-.12],[.92,-.12],[1,.08],[.9,.28],[-.94,.3]],roof:[[-.84,.3],[.5,.28],[.26,.82],[-.76,.82]]},
  {id:'pickup',stars:24,lb:'Camionnette',en:'Pickup',infoLb:'Schwéier, dréckt alles ewech',infoEn:'Heavy, shoves everything aside',
    mass:17,wheelMass:1.6,r:.46,rear:-1.02,front:1.04,axle:-.3,hz:3.2,damp:.7,power:150,top:15.5,air:8.5,grip:1.6,
    hull:[[-1.5,-.1],[1.4,-.1],[1.5,.12],[1.4,.38],[-1.5,.4]],roof:[[-.42,.38],[.72,.38],[.44,1],[-.36,1]]},
  {id:'monster',stars:42,lb:'Monstertruck',en:'Monster truck',infoLb:'Riseg Rieder, klëmmt iwwer alles',infoEn:'Huge wheels, climbs over anything',
    mass:14,wheelMass:2.6,r:.72,rear:-.98,front:1.02,axle:-.5,hz:2.3,damp:.55,power:165,top:15,air:10,grip:1.9,
    hull:[[-1.3,-.02],[1.25,-.02],[1.38,.2],[1.25,.44],[-1.32,.46]],roof:[[-.6,.46],[.5,.44],[.22,1.06],[-.5,1.06]]},
  {id:'bus',stars:62,lb:'Schoulbus',en:'School bus',infoLb:'Laang a gemittlech. Vill Gléck!',infoEn:'Long and comfy. Good luck!',
    mass:24,wheelMass:1.8,r:.46,rear:-1.25,front:1.35,axle:-.34,hz:3,damp:.75,power:200,top:15.5,air:9,grip:1.6,
    hull:[[-2.05,-.12],[1.95,-.12],[2.05,.1],[1.95,.5],[-2.05,.5]],roof:[[-2,.5],[1.3,.5],[1.2,1.3],[-1.96,1.3]]}
];
const carById=id=>CARS.find(c=>c.id===id)||CARS[0];

/* ---- the pen: levels.js calls it from left to right ---- */
function createPen(sim){
  const {world}=sim;
  let run=[V(-14,0)];
  const p={sim,
    x:-14,y:0,
    to(x,y){const last=run[run.length-1];if(Math.abs(last.x-x)+Math.abs(last.y-y)>.02)run.push(V(x,y));p.x=x;p.y=y;return p;},
    curve(len,f){const n=Math.max(2,Math.ceil(len/.5)),x0=p.x,y0=p.y;for(let i=1;i<=n;i++)p.to(x0+len*i/n,y0+f(i/n));return p;},
    start(len=12){return p.flat(len-p.x);},
    flat(len){return p.to(p.x+len,p.y);},
    slope(len,dh){return p.curve(len,t=>dh*smooth(t));},
    line(len,dh){return p.to(p.x+len,p.y+dh);},
    ramp(len,h){return p.curve(len,t=>h*t*t);},
    hill(len,h){return p.curve(len,t=>h*.5*(1-Math.cos(t*Math.PI*2)));},
    bumps(n,len,h){for(let i=0;i<n;i++)p.hill(len,h);return p;},
    step(dh){return p.to(p.x+.001,p.y+dh);},
    stairs(n,w,h){for(let i=0;i<n;i++)p.step(h).flat(w);return p;},
    endRun(){if(run.length>1)sim.runs.push(run);run=[];},
    gap(len,o={}){
      const x0=p.x,y0=p.y,y1=y0+(o.dh||0);p.endRun();
      sim.pits.push({x0,x1:x0+len,y:Math.min(y0,y1)-(o.depth||3.4),kind:o.kind||sim.level.fluid||'pit'});
      p.x=x0+len;p.y=y1;run=[V(p.x,p.y)];return p;
    },
    deco(kind,dx=0,o={}){if(kind==='stack')run.skin=kind;   // containers carry this piece, no soil is drawn there
      sim.deco.push({kind,x:p.x+dx,y:p.y,...o});return p;},
    coin(dx,dy){sim.coin={x:p.x+dx,y:p.y+dy,taken:false};return p;},
    sign(dx,icon){return p.deco('sign',dx,{icon});},
    finish(){p.flat(9);sim.finishX=p.x;p.flat(26);p.to(p.x+.01,p.y+7);p.endRun();return p;},

    /* ---- obstacles; each stands at the pen (dx in front of it) ---- */
    add(kind,def,fixtures,o={}){
      const body=world.createBody(def);
      for(const f of fixtures)body.createFixture({friction:.7,restitution:.05,filterCategoryBits:CAT.PROP,...f});
      const prop={kind,body,...o};body.setUserData(prop);sim.props.push(prop);return prop;
    },
    box(kind,dx,dy,w,h,o={}){
      return p.add(kind,{type:'dynamic',position:V(p.x+dx,p.y+dy+h/2),angle:o.angle||0},[{shape:new PL.Box(w/2,h/2),density:o.density??.9,friction:o.friction??.6}],{w,h,loose:true,fragile:BREAKS.has(kind)?.12:0,...o});
    },
    ball(kind,dx,dy,r,o={}){
      return p.add(kind,{type:'dynamic',position:V(p.x+dx,p.y+dy+r),angularDamping:o.drag??.4},[{shape:new PL.Circle(r),density:o.density??.8,friction:o.friction??.7,restitution:o.bounce??.1}],{r,loose:true,...o});
    },
    crates(dx,cols,rows,s=.8,o={}){for(let c=0;c<cols;c++)for(let r=0;r<rows;r++)p.box(o.kind||'crate',dx+c*(s+.02)+s/2,r*s,s,s,{density:.45,skin:(c*3+r*5)%4,...o});return p;},
    pyramid(dx,n,s=.8,o={}){for(let r=0;r<n;r++)for(let c=0;c<n-r;c++)p.box(o.kind||'crate',dx+(c+r/2)*(s+.02)+s/2,r*s,s,s,{density:.4,skin:(c+r*3)%4,...o});return p;},
    barrels(dx,n,gap=1.1,o={}){for(let i=0;i<n;i++)p.ball(o.kind||'barrel',dx+i*gap,0,o.r||.42,{density:.5,...o});return p;},

    seesaw(len,h,o={}){
      const x=p.x+len/2*.97,y=p.y+h,a=-Math.asin(clamp((h-.09)/(len/2),-1,1))*(o.flip?-1:1)*-1;
      const prop=p.add('seesaw',{type:'dynamic',position:V(x,y),angle:a,angularDamping:1.2},[{shape:new PL.Box(len/2,.09),density:o.density??1.5,friction:1}],{w:len,h:.18,px:x,py:y,ground:p.y,rest:a,spring:o.spring??9,skin:o.skin});
      world.createJoint(new PL.RevoluteJoint({enableLimit:true,lowerAngle:-Math.abs(a)-.02-a,upperAngle:Math.abs(a)+.02-a},sim.ground,prop.body,V(x,y)));
      prop.tick=()=>prop.body.applyTorque(-(prop.body.getAngle()-prop.rest)*prop.spring,true);
      if(!o.over)p.flat(len*.97);return p;
    },
    /* planks hanging between two posts; breakAfter: a plank falls that many seconds after a wheel touched it */
    bridge(len,o={}){
      const n=o.n||Math.round(len/1.05),w=len/n,x0=p.x,y0=p.y,sag=o.sag||0,dh=o.dh||0;let prev=sim.ground;
      const at=t=>V(x0+len*t,y0+dh*t-sag*4*t*(1-t)-.09);
      const planks=[];
      for(let i=0;i<n;i++){
        const a=at(i/n),b=at((i+1)/n),ang=Math.atan2(b.y-a.y,b.x-a.x);
        const q=p.add('plank',{type:'dynamic',position:V((a.x+b.x)/2,(a.y+b.y)/2),angle:ang,angularDamping:2,linearDamping:.3},[{shape:new PL.Box(w/2-.02,.09),density:5,friction:1}],{w:w-.04,h:.18,i,skin:o.skin,rope:!o.noRope});
        q.joint=world.createJoint(new PL.RevoluteJoint({},prev,q.body,a));
        if(o.breakAfter)q.breakAfter=o.breakAfter;
        planks.push(q);prev=q.body;
      }
      const last=world.createJoint(new PL.RevoluteJoint({},prev,sim.ground,at(1)));
      if(o.breakAfter)for(const q of planks)q.tick=()=>{if(q.touched==null||q.gone||sim.t-q.touched<q.breakAfter)return;q.gone=true;if(q.joint)world.destroyJoint(q.joint);q.joint=null;if(q===planks[n-1])world.destroyJoint(last);sim.emit('crack',q.body.getPosition());};
      p.gap(len,{dh,...o});sim.deco.push({kind:'bridgeposts',x:x0,y:y0,x1:x0+len,y1:y0+dh,skin:o.skin});return p;
    },
    /* thin plates lying side by side: each one breaks away on its own */
    plates(len,n,o={}){
      const w=len/n,x0=p.x,y0=p.y;
      for(let i=0;i<n;i++){
        const q=p.add(o.kind||'iceplate',{type:'static',position:V(x0+w*(i+.5),y0-.14+(o.rise||0)*i)},[{shape:new PL.Box(w/2-.03,.14),density:2,friction:o.friction??sim.friction}],{w:w-.06,h:.28,i,breakAfter:o.breakAfter??.3});
        q.tick=()=>{if(q.touched==null||q.gone||sim.t-q.touched<q.breakAfter)return;q.gone=true;q.body.setDynamic();q.body.setAngularVelocity((i%2?1:-1)*.6);sim.emit('crack',q.body.getPosition());};
      }
      return p.gap(len,{dh:(o.rise||0)*n,...o});
    },
    /* a platform that follows path(t) -> {x,y,a}; the car rides on it. Shape: w x h, its top is the path point */
    mover(kind,w,h,path,o={}){
      const at=t=>{const q=path(t);return{x:q.x,y:q.y,a:q.a||0};},s=at(0);
      const prop=p.add(kind,{type:'kinematic',position:V(s.x,s.y),angle:s.a},o.fixtures||[{shape:new PL.Box(w/2,h/2,V(0,-h/2),0),friction:o.friction??1}],{w,h,path:at,...o});
      prop.tick=dt=>{const n=at(sim.clock(prop)+dt),b=prop.body,c=b.getPosition();b.setLinearVelocity(V((n.x-c.x)/dt,(n.y-c.y)/dt));b.setAngularVelocity((n.a-b.getAngle())/dt);};
      return prop;
    },
    /* goes back and forth between the pen and (+dx,+dy); waits at both ends */
    lift(w,dx,dy,o={}){
      const x0=p.x+w/2+(o.off||0),y0=p.y+(o.y0||0),move=o.move||2.4,wait=o.wait??1.4,T=2*(move+wait),ph=o.phase||0;
      const f=t=>{const u=((t+ph*T)%T+T)%T;return u<wait?0:u<wait+move?smooth((u-wait)/move):u<2*wait+move?1:1-smooth((u-2*wait-move)/move);};
      return p.mover(o.kind||'lift',w,o.h||.4,t=>{const k=f(t);return{x:x0+dx*k,y:y0+dy*k};},{x0,y0,dx,dy,ground:p.y,...o});
    },
    /* platform on a hook, swinging under a crane */
    hook(w,dx,arm,o={}){
      const px=p.x+dx,top=p.y+(o.y||0),py=top+arm,A=o.swing??.5,T=o.period||5,ph=o.phase||0;
      return p.mover('hook',w,o.h||1.3,t=>{const a=A*Math.sin((t/T+ph)*Math.PI*2);return{x:px+Math.sin(a)*arm,y:py-Math.cos(a)*arm,a:a*.35};},{px,py,arm,skin:o.skin});
    },
    /* wrecking ball on a chain: it pushes, it does not kill by itself */
    wreck(dx,arm,o={}){
      const px=p.x+dx,r=o.r||.85,py=p.y+arm+r+.25,A=o.swing??1.05,T=o.period||3.4,ph=o.phase||0;
      return p.mover('wreck',0,0,t=>({x:px,y:py,a:A*Math.sin((t/T+ph)*Math.PI*2)}),{px,py,arm,r,ground:p.y,hits:true,fixtures:[{shape:new PL.Circle(V(0,-arm),r),friction:.3}]});
    },
    /* press in a frame: up, slam, hold, up again. Only the way down crushes */
    press(dx,o={}){
      const w=o.w||2.2,h=1.5,T=o.period||3.2,ph=o.phase||0,open=o.open||3.6,x=p.x+dx,y=p.y;
      return p.mover('press',w,h,t=>{const u=((t/T+ph)%1+1)%1;const k=u<.5?0:u<.57?Math.pow((u-.5)/.07,2):u<.7?1:1-smooth((u-.7)/.3);return{x,y:y+lerp(open,.12,k)};},{fixtures:[{shape:new PL.Box(w/2,h/2,V(0,h/2),0),friction:.4}],ground:y,open,crush:true});
    },
    /* saw blade that comes up out of a slot */
    saw(dx,o={}){
      const r=o.r||1.15,T=o.period||3,ph=o.phase||0,x=p.x+dx,y=p.y,up=o.up??.55,still=o.still;
      const prop=p.mover('saw',0,0,t=>{const u=((t/T+ph)%1+1)%1,k=still?1:u<.42?0:u<.55?smooth((u-.42)/.13):u<.85?1:1-smooth((u-.85)/.15);return{x:x+(o.dx||0)*Math.sin((t/T+ph)*Math.PI*2),y:y-r-.2+k*(r*up+.35)};},{r,ground:y,deadly:true,slotDx:o.dx||0,fixtures:[{shape:new PL.Circle(r),friction:.2}]});
      return prop;
    },
    /* powered belt, speed > 0 carries the car forward */
    belt(len,speed,o={}){
      const a=Math.atan2(o.dh||0,len),L=Math.hypot(len,o.dh||0),h=.5;
      p.add('belt',{type:'static',position:V(p.x+len/2,p.y+(o.dh||0)/2),angle:a},[{shape:new PL.Polygon([V(-L/2+.1,-h/2),V(-L/2,-.05),V(-L/2+.18,.1),V(L/2-.18,.1),V(L/2,-.05),V(L/2-.1,-h/2)]),friction:1.2}],{w:L,h,speed});
      if(o.over)return p.gap(len,{dh:o.dh||0,...o});
      return p.line(len,o.dh||0);
    },
    /* spring ground: throws the car up with a fixed speed */
    tramp(len,up,o={}){
      p.add(o.kind||'tramp',{type:'static',position:V(p.x+len/2,p.y-.25)},[{shape:new PL.Box(len/2,.3),friction:.9}],{w:len,h:.6,up,push:o.push||0});
      return p.flat(len);
    },
    boost(len,force=90){const x0=p.x,y0=p.y;p.flat(len);sim.boosts.push({x0,x1:p.x,y:y0,force});return p;},
    /* floats: two springs push it up to the water line */
    pontoon(w,o={}){
      const x=p.x+w/2+(o.off||0),y=p.y-(o.low??.1),h=.55;
      const prop=p.add(o.kind||'pontoon',{type:'dynamic',position:V(x,y-h/2),linearDamping:.6,angularDamping:1.6},[{shape:new PL.Box(w/2,h/2),density:o.density??3.2,friction:1}],{w,h,x0:x});
      const m=prop.body.getMass(),k=o.k||190,c=3.2*m;
      prop.tick=()=>{const b=prop.body;b.applyForceToCenter(V(-(b.getPosition().x-x)*m*14-b.getLinearVelocity().x*m*3,0),true);for(const s of [-1,1]){const q=b.getWorldPoint(V(s*w*.42,0)),v=b.getLinearVelocityFromWorldPoint(q),d=y-h/2-q.y;b.applyForce(V(0,m*G/2+clamp(d,-.6,2)*k*2-v.y*c),q,true);}};
      return prop;
    },
    /* a full loop: first the rising half is solid, after the top the falling half */
    loop(r){
      const cx=p.x,cy=p.y+r,N=40,up=[],down=[];
      for(let i=0;i<=N/2+2;i++){const a=-Math.PI/2+i*Math.PI*2/N;up.push(V(cx+Math.cos(a)*r,cy+Math.sin(a)*r));}
      for(let i=N/2-2;i<=N;i++){const a=-Math.PI/2+i*Math.PI*2/N;down.push(V(cx+Math.cos(a)*r,cy+Math.sin(a)*r));}
      const body=world.createBody();
      body.createFixture({shape:new PL.Chain(up),friction:1.2,filterCategoryBits:CAT.LOOP_UP});
      body.createFixture({shape:new PL.Chain(down),friction:1.2,filterCategoryBits:CAT.LOOP_DOWN});
      sim.loops.push({x:cx,y:cy,r,phase:0,z:0});return p;
    },
    /* rolls after the car once it has passed the pen; touching it is the end */
    boulder(dx,r,o={}){
      const at=p.x,prop=p.ball('boulder',dx,o.dy||0,r,{density:2.2,deadly:true,drag:.05});prop.body.setActive(false);prop.loose=false;
      prop.tick=()=>{const b=prop.body;if(!prop.on){if(sim.car.body.getPosition().x<at)return;prop.on=true;b.setActive(true);sim.emit('rumble',b.getPosition());}
        const gapX=sim.car.body.getPosition().x-b.getPosition().x,want=clamp((o.speed||8)+(gapX-6)*.45,4,o.max||13),v=b.getLinearVelocity();
        if(v.x<want&&b.getPosition().x<(o.stop??1e9))b.applyForceToCenter(V((want-v.x)*b.getMass()*2.2,0),true);};
      return prop;
    },
    /* slowly turning drum with paddles. o.drop: only its top looks out of the ground, that much lower at the edges; else the whole drum hangs in the pit */
    drum(r,n,w,o={}){
      const half=o.drop?Math.sqrt(r*r-(r-(o.rise||0)-o.drop)**2):r+(o.pad||.25),x=p.x+half,y=p.y-r+(o.rise||0),fx=[{shape:new PL.Circle(r-.35),friction:1.2}];
      for(let i=0;i<n;i++)fx.push({shape:new PL.Box(.11,.22,V(-Math.sin(i*2*Math.PI/n)*(r-.28),Math.cos(i*2*Math.PI/n)*(r-.28)),i*2*Math.PI/n),friction:1.2});
      p.mover(o.kind||'drum',0,0,t=>({x,y,a:-w*t}),{r,n,fixtures:fx,ground:p.y,spin:w});
      return p.gap(2*half,{depth:o.depth||r*1.25,dh:o.dh||0,...o});
    },
    rotor(dx,dy,arm,n,w,o={}){
      const x=p.x+dx,y=p.y+dy,fx=[];
      for(let i=0;i<n;i++){const a=i*Math.PI*2/n;fx.push({shape:new PL.Box(arm/2,.14,V(Math.cos(a)*arm/2,Math.sin(a)*arm/2),a),friction:.5});}
      return p.mover('rotor',0,0,t=>({x,y,a:(o.a0||0)-w*t}),{arm,n,fixtures:fx,ground:p.y,hits:true});
    },
    trigger(dx,w,h,fn){sim.zones.push({x0:p.x+dx,x1:p.x+dx+w,y0:p.y-.5,y1:p.y+h,fn,done:false});return p;}
  };
  return p;
}

/* ---- one attempt at a level ---- */
function createSim(level,carId='buggy'){
  const world=new PL.World({gravity:V(0,-G)});
  const spec=typeof carId==='string'?carById(carId):carId;
  const sim={level,world,spec,t:0,ticks:0,props:[],runs:[],pits:[],deco:[],boosts:[],loops:[],zones:[],coin:null,finishX:1e9,
    state:'ready',events:[],friction:level.friction??1,slow:1,held:null,input:{gas:false,brake:false,back:false,fwd:false},damage:0};
  sim.emit=(type,pos,data)=>{sim.events.push({type,x:pos?.x,y:pos?.y,...data});};
  sim.clock=prop=>prop.t0==null?sim.t:sim.t-prop.t0;
  sim.ground=world.createBody();sim.ground.setUserData({kind:'ground'});
  const pen=createPen(sim);level.build(pen,sim);
  for(const run of sim.runs){
    const a=run[0],b=run[run.length-1],pts=[V(a.x,a.y-WALL_DEPTH),...run,V(b.x,b.y-WALL_DEPTH)];
    sim.ground.createFixture({shape:new PL.Chain(pts),friction:sim.friction,restitution:0,filterCategoryBits:CAT.GROUND});
  }
  sim.ground.createFixture({shape:new PL.Edge(V(-6,-2),V(-6,9)),friction:0,filterCategoryBits:CAT.GROUND});
  sim.car=createCar(sim,spec,START_X,sim.heightAt?.(START_X)??0);
  wireContacts(sim);
  sim.heightAt=x=>heightAt(sim,x);
  sim.step=input=>step(sim,input);
  sim.crash=reason=>crash(sim,reason);
  savePrev(sim);
  for(let i=0;i<30;i++)physics(sim,DT/SUB,true);   // the car sinks into its springs before anybody sees it
  savePrev(sim);sim.events.length=0;
  return sim;
}

function heightAt(sim,x){
  for(const run of sim.runs){
    if(x<run[0].x||x>run[run.length-1].x)continue;
    for(let i=1;i<run.length;i++)if(x<=run[i].x){const a=run[i-1],b=run[i],d=b.x-a.x;return d<1e-6?b.y:lerp(a.y,b.y,(x-a.x)/d);}
  }
  return null;
}

function createCar(sim,s,x,y){
  const {world}=sim,mask=0xffff&~CAT.LOOP_DOWN,f={filterCategoryBits:CAT.CAR,filterMaskBits:mask,filterGroupIndex:-1};
  const body=world.createBody({type:'dynamic',position:V(x,y+s.r-s.axle),angularDamping:.4,bullet:true});
  const poly=pts=>new PL.Polygon(pts.map(q=>V(q[0],q[1])));
  body.createFixture({shape:poly(s.hull),density:1,friction:.35,restitution:.05,...f,userData:'hull'});
  body.createFixture({shape:poly(s.roof),density:.1,friction:.35,restitution:.05,...f,userData:'roof'});
  const len=s.hull[1][0]-s.hull[0][0];
  const com=V((s.rear+s.front)/2,s.axle*.45);
  body.setMassData({mass:s.mass,center:com,I:s.mass*(len*len*.11+.1)+s.mass*(com.x*com.x+com.y*com.y)});
  const wheels=[s.rear,s.front].map((wx,i)=>{
    const w=world.createBody({type:'dynamic',position:V(x+wx,y+s.r),bullet:true,angularDamping:.15});
    w.createFixture({shape:new PL.Circle(s.r),density:s.wheelMass/(Math.PI*s.r*s.r),friction:s.grip,restitution:.02,...f,userData:'wheel'});
    w.setUserData({kind:'wheel',i});
    const joint=world.createJoint(new PL.WheelJoint({enableMotor:true,motorSpeed:0,maxMotorTorque:0,frequencyHz:s.hz,dampingRatio:s.damp},body,w,w.getPosition(),V(0,1)));
    return{body:w,joint,ground:0,prop:null};
  });
  body.setUserData({kind:'car'});
  return{body,wheels,spec:s,airTime:0,turn:0,flips:0,roofTime:0,stuck:0,wet:false,mask};
}

function setCarMask(car,mask){
  car.mask=mask;
  for(const b of [car.body,...car.wheels.map(w=>w.body)])for(let f=b.getFixtureList();f;f=f.getNext())f.setFilterData({groupIndex:-1,categoryBits:CAT.CAR,maskBits:mask});
}

function wireContacts(sim){
  const carOf=f=>{const k=f.getBody().getUserData()?.kind;return k==='car'||k==='wheel';};
  const split=c=>{const a=c.getFixtureA(),b=c.getFixtureB();if(carOf(a))return[a,b];if(carOf(b))return[b,a];return null;};
  const {world}=sim;
  world.on('pre-solve',c=>{
    const s=split(c);
    const other=s?s[1]:null,prop=other?.getBody().getUserData();
    if(prop?.kind==='belt')c.setTangentSpeed(c.getFixtureA()===other?-prop.speed:prop.speed);
    else for(const f of [c.getFixtureA(),c.getFixtureB()]){const q=f.getBody().getUserData();if(q?.kind==='belt')c.setTangentSpeed(c.getFixtureA()===f?-q.speed:q.speed);}
  });
  world.on('post-solve',(c,imp)=>{
    const s=split(c);if(!s||sim.state!=='play')return;
    const [mine,other]=s,prop=other.getBody().getUserData()||{},part=mine.getUserData();
    let n=0;for(let i=0;i<imp.count;i++)n+=imp.normalImpulses[i];
    const wm=c.getWorldManifold(null),pt=wm?.points?.[0];
    const force=n/(sim.spec.mass+2*sim.spec.wheelMass);
    if(part==='wheel'){const w=sim.car.wheels[mine.getBody().getUserData().i];w.ground=3;w.prop=prop;}
    if(prop.touched==null&&prop.breakAfter&&part)prop.touched=sim.t;
    if(prop.deadly&&(!prop.on||force>.02))sim.pending=prop.kind;
    else if(prop.crush&&prop.body.getLinearVelocity().y<-1.5&&sim.car.body.getPosition().y<prop.body.getPosition().y)sim.pending='press';
    if(part==='roof'&&(prop.kind==='ground'||!prop.loose))sim.car.roofHit=3;
    if(prop.fragile&&(force>prop.fragile||(prop.pushed=(prop.pushed||0)+1)>30))prop.burst=true;
    if(prop.up&&part!=='roof')sim.bounce=prop;
    if(force>1.1&&pt)sim.emit(part==='wheel'?'land':'bang',pt,{force});
    else if(part!=='wheel'&&force>.03&&pt&&sim.ticks%3===0)sim.emit('scrape',pt,{force});
    if(part!=='wheel'&&force>2.2)sim.damage=Math.min(3,sim.damage+force*.16);
    else if(force>3.4)sim.damage=Math.min(3,sim.damage+force*.05);
  });
}

function drive(sim,input){
  const car=sim.car,s=car.spec,b=car.body,fwd=b.getWorldVector(V(1,0)),v=b.getLinearVelocity(),speed=v.x*fwd.x+v.y*fwd.y;
  let torque=0,target=0;
  if(input.gas){target=-s.top/s.r;torque=s.power*s.r*(input.brake?0:1);}
  else if(input.brake){if(speed>1.2){target=0;torque=s.power*s.r*2.1;}else{target=7/s.r;torque=s.power*s.r*.8;}}
  else torque=s.mass*.05;
  car.wheels.forEach((w,i)=>{w.joint.setMotorSpeed(target);w.joint.setMaxMotorTorque(torque*(i?.42:.58)*(w.ground?1:.45));});
  const grounded=car.wheels[0].ground||car.wheels[1].ground,I=b.getInertia()-0,av=b.getAngularVelocity();
  const tilt=(input.back?1:0)-(input.fwd?1:0);
  let acc=0;
  if(!grounded){acc+=tilt*s.air+(input.gas?1.6:0)-(input.brake?3:0);if(!tilt)acc-=av*.9;if(Math.sign(acc)===Math.sign(av)&&Math.abs(av)>5.2)acc=0;}
  else{
    acc+=tilt*s.air*.55;
    // gas alone never throws the car on its back: the nose is held down against the ground direction
    if(input.gas&&!tilt&&car.wheels[0].ground&&!car.wheels[1].ground&&!sim.inLoop)acc-=clamp(av,0,6)*3.2+1.2;
  }
  if(acc)b.applyTorque(acc*I,true);
  for(const z of sim.boosts){const c=b.getPosition();if(input.gas&&grounded&&c.x>z.x0-.4&&c.x<z.x1+.4&&Math.abs(c.y-z.y)<2){b.applyForceToCenter(V(fwd.x*z.force*s.mass/10,fwd.y*z.force*s.mass/10),true);sim.boosting=4;}}
  if(sim.inLoop&&grounded){const L=sim.inLoop,c=b.getPosition(),dx=c.x-L.x,dy=c.y-L.y,d=Math.hypot(dx,dy)||1;b.applyForceToCenter(V(dx/d*s.mass*7,dy/d*s.mass*7),true);}
}

function loops(sim){
  const car=sim.car,c=car.body.getPosition();sim.inLoop=null;
  for(const L of sim.loops){
    const dx=c.x-L.x,dy=c.y-L.y,near=Math.hypot(dx,dy)<L.r+.6;
    if(!near){if(L.phase){L.phase=0;setCarMask(car,0xffff&~CAT.LOOP_DOWN);}continue;}
    if(L.phase===0&&dy>L.r*.35&&dx<L.r*.45)L.phase=1,setCarMask(car,0xffff&~CAT.LOOP_UP);
    else if(L.phase===1&&dy>L.r*.2&&dx>L.r*.6)L.phase=0,setCarMask(car,0xffff&~CAT.LOOP_DOWN);
    if(dx>-L.r&&(L.phase||dy>-L.r*.75))sim.inLoop=L;
    // L.z: 0 at the way in (near side) to 1 at the way out (far side), for the picture
    const a=Math.atan2(dx,-dy);L.z=L.phase&&dx>0&&dy<0?1:clamp((L.phase?(a<0?a+2*Math.PI:a):Math.max(0,a))/(2*Math.PI),0,1);
  }
}

function physics(sim,h,quiet){
  const car=sim.car;
  for(const w of car.wheels){if(w.ground)w.ground--;if(!w.ground)w.prop=null;}
  if(car.roofHit)car.roofHit--;
  if(!quiet){for(const p of sim.props)if(p.tick)p.tick(h);
    if(sim.hold){const b=car.body,t=(sim.input.back?.5:0)-(sim.input.fwd?.5:0);b.applyTorque(((t-b.getAngle())*26-b.getAngularVelocity()*7)*b.getInertia(),true);}   // hangs level, the nose keys still tip it
    if(sim.state==='play'&&!sim.held)drive(sim,sim.input);else if(car.whole!==false)for(const w of car.wheels){w.joint.setMotorSpeed(0);w.joint.setMaxMotorTorque(sim.state==='won'?car.spec.power*.35:2);}}
  sim.world.step(h,10,6);
}

function savePrev(sim){
  const keep=o=>{const c=o.body.getPosition();o.px0=c.x;o.py0=c.y;o.pa0=o.body.getAngle();};
  for(const p of sim.props)keep(p);keep(sim.car);for(const w of sim.car.wheels)keep(w);if(sim.debris)for(const d of sim.debris)keep(d);
}

function step(sim,input){
  sim.events.length=0;savePrev(sim);
  if(sim.state==='ready'){if(!(input.gas||input.brake||input.back||input.fwd))return sim.events;sim.state='play';}
  sim.input=input;
  const car=sim.car,b=car.body,wasAir=car.airTime;
  for(let i=0;i<SUB;i++){sim.bounce=null;physics(sim,DT/SUB);sim.t+=DT/SUB;if(sim.bounce&&sim.state==='play')bounce(sim,sim.bounce);if(sim.state==='play')loops(sim);}
  for(const p of sim.props)if(p.burst&&!p.dead){p.dead=true;sim.emit('smash',p.body.getPosition(),{kind:p.kind});p.body.setActive(false);}
  sim.ticks++;if(sim.boosting)sim.boosting--;
  if(sim.state!=='play')return sim.events;
  const c=b.getPosition(),a=b.getAngle(),grounded=car.wheels[0].ground||car.wheels[1].ground;
  if(grounded){if(car.flips&&car.wheels[0].ground&&car.wheels[1].ground){sim.emit('flip',c,{n:car.flips});car.flips=0;}car.airTime=0;car.turn=0;car.lastA=a;}
  else{car.airTime+=DT;if(!sim.inLoop&&!sim.held){car.turn+=a-(car.lastA??a);if(Math.abs(car.turn)>5.4){car.flips++;car.turn=0;}}car.lastA=a;}
  if(sim.coin&&!sim.coin.taken){const hit=q=>Math.hypot(q.x-sim.coin.x,q.y-sim.coin.y);if(Math.min(hit(c),hit(b.getWorldPoint(V(0,.8))))<1.15){sim.coin.taken=true;sim.emit('coin',sim.coin);}}
  for(const z of sim.zones)if(!z.done&&c.x>z.x0&&c.x<z.x1&&c.y>z.y0&&c.y<z.y1){if(z.fn(sim,z)!==false)z.done=true;}
  if(sim.pending){const r=sim.pending;sim.pending=null;crash(sim,r);return sim.events;}
  for(const q of sim.pits)if(c.x>q.x0-1&&c.x<q.x1+1&&c.y<q.y+.25){crash(sim,q.kind);return sim.events;}
  if(c.y<-40){crash(sim,'pit');return sim.events;}
  const upside=Math.cos(a)<.15;
  car.roofTime=car.roofHit&&upside?car.roofTime+DT:0;
  if(car.roofTime>.16){crash(sim,'roof');return sim.events;}
  const v=b.getLinearVelocity();
  car.stuck=!sim.held&&!grounded&&Math.hypot(v.x,v.y)<.5?car.stuck+DT:0;
  if(car.stuck>1.6){crash(sim,'stuck');return sim.events;}
  if(c.x>sim.finishX){sim.state='won';sim.emit('win',c);}
  return sim.events;
}

function bounce(sim,prop){
  const car=sim.car,v=car.body.getLinearVelocity(),top=prop.body.getPosition().y+prop.h/2;
  if(v.y>prop.up*.6||car.body.getPosition().y<top)return;
  for(const b of [car.body,...car.wheels.map(w=>w.body)]){const q=b.getLinearVelocity();b.setLinearVelocity(V(clamp(q.x,-4,11)+prop.push,prop.up));}
  car.body.setAngularVelocity(car.body.getAngularVelocity()*.35-clamp(car.body.getAngle(),-1,1)*1.2);
  prop.hit=sim.t;sim.emit('boing',car.body.getPosition());
}

/* the car comes apart: wheels roll away, the driver flies out. Only for the eyes, the run is over */
function crash(sim,reason){
  if(sim.state!=='play')return;
  sim.state='dead';sim.reason=reason;
  const car=sim.car,b=car.body,c=b.getPosition(),v=b.getLinearVelocity(),{world}=sim;
  if(sim.hold){world.destroyJoint(sim.hold);sim.hold=null;}sim.held=null;
  sim.emit('crash',c,{reason});
  const wet=reason==='water'||reason==='icewater',flat=reason==='press';
  const mask=CAT.GROUND|CAT.PROP|CAT.DEBRIS|CAT.CAR;
  for(const w of car.wheels){world.destroyJoint(w.joint);w.joint=null;for(let f=w.body.getFixtureList();f;f=f.getNext())f.setFilterData({groupIndex:0,categoryBits:CAT.DEBRIS,maskBits:mask&~CAT.CAR});}
  for(let f=b.getFixtureList();f;f=f.getNext()){f.setFilterData({groupIndex:0,categoryBits:CAT.DEBRIS,maskBits:mask&~CAT.CAR});}
  car.whole=false;
  if(!flat&&!wet){car.wheels[0].body.setLinearVelocity(V(v.x*.6-3.5,5.5));car.wheels[1].body.setLinearVelocity(V(v.x*.6+4,6.5));b.setAngularVelocity(b.getAngularVelocity()+2.5);}
  const piece=(kind,x,y,w,h,vx,vy,av)=>{
    const d=world.createBody({type:'dynamic',position:b.getWorldPoint(V(x,y)),angle:b.getAngle(),linearDamping:wet?1.5:0});
    d.createFixture({shape:kind==='driver'?new PL.Circle(.3):new PL.Box(w/2,h/2),density:.5,friction:.6,restitution:.35,filterCategoryBits:CAT.DEBRIS,filterMaskBits:mask&~CAT.CAR});
    d.setLinearVelocity(V(v.x*.5+vx,Math.max(v.y*.2,0)+vy));d.setAngularVelocity(av);d.setUserData({kind:'debris'});
    return{kind,body:d,w,h};
  };
  sim.debris=[piece('driver',-.1,.9,.5,.9,1.6,flat?6:9.5,-7),piece('bonnet',.8,.4,.7,.1,3,7,9),piece('bumper',1.1,.1,.12,.35,5,4,-11)];
  for(const d of sim.debris){const q=d.body.getPosition();d.px0=q.x;d.py0=q.y;d.pa0=d.body.getAngle();}
}

/* hold the car on something that moves (magnet, cannon): a fixed joint until release() */
function grab(sim,prop,o={}){
  const b=sim.car.body;
  sim.held=prop;prop.t0=sim.t;sim.heldAt=sim.t;
  if(!o.hide)sim.hold=sim.world.createJoint(new PL.RevoluteJoint({},prop.body,b,b.getWorldPoint(V(0,.9))));
}
function release(sim){if(sim.hold)sim.world.destroyJoint(sim.hold);sim.hold=null;sim.held=null;}
function throwCar(sim,x,y,a,speed){
  const car=sim.car,s=car.spec,c=Math.cos(a),n=Math.sin(a),place=(b,dx,dy,an)=>{b.setTransform(V(x+dx*c-dy*n,y+dx*n+dy*c),an);b.setLinearVelocity(V(c*speed,n*speed));b.setAngularVelocity(0);};
  place(car.body,0,0,a);place(car.wheels[0].body,s.rear,s.axle,0);place(car.wheels[1].body,s.front,s.axle,0);
}

return{PL,V,DT,G,CAT,CARS,carById,createSim,grab,release,throwCar,clamp,lerp,smooth};
});
