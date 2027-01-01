/* Stunt-Foerer: the page. Menu, one attempt after the other, camera, stars, saves, ghost of your own best run. */
(function(){
'use strict';
const T=window.THREE,C=window.DriveMadCore,Lv=window.DriveMadLevels,S=window.DriveMadSound,$=id=>document.getElementById(id),tr=(lb,en)=>window.L(lb,en);
const overlay=$('overlay'),play=$('play');
if(!T||!C){$('message').textContent=tr('Den 3D-Motor konnt net starten. Lued d\'Säit nei, wann s du online bass.','The 3D engine could not start. Reload this page while online.');document.title='STUNT_BOOT_ERROR';return;}
const {LEVELS,WORLDS}=Lv,{CARS,clamp,lerp,smooth}=C,P=window.DriveMadPaint,MAX_STARS=LEVELS.length*3;
const STAR='<svg class="star" viewBox="0 0 24 24"><path d="M12 2.2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.400l-6.100 3.400 1.400-6.800L2.200 9.300l6.900-.800z"/></svg>'.replace(/(\d)00\b/g,'$1');
const txt=o=>tr(o.lb,o.en);

/* ---- saves. Old format (24 levels): {v:1,done,bt}. Now also lv: {index:[best ticks or 0, star found]}; done = finished levels = score ---- */
const TEST_MODE=window.__pbTestMode===true,memory=new Map();
const get=k=>{if(TEST_MODE)return memory.get(k)??null;try{return localStorage.getItem(k);}catch{return null;}};
const put=(k,v)=>{if(TEST_MODE){memory.set(k,String(v));return;}try{localStorage.setItem(k,String(v));}catch(error){console.warn('[stunt] not saved',error);}};
const save={lv:{},car:'buggy'};
const count=()=>Object.keys(save.lv).length;
const isStar=(i,n)=>{const e=save.lv[i];return!!e&&(n===0||(n===1?e[0]>0&&e[0]<=LEVELS[i].par*60:!!e[1]));};
const stars=(a=0,b=LEVELS.length)=>{let n=0;for(let i=a;i<b;i++)for(let k=0;k<3;k++)n+=isStar(i,k)?1:0;return n;};
const isOpen=i=>TEST_MODE||i<=count()+1;          // one level may be left out and done later
const nextLevel=()=>{for(let i=0;i<LEVELS.length;i++)if(!save.lv[i])return i;return LEVELS.length-1;};
function merge(sv){
  if(!sv||sv.v!==1)return;
  if(sv.lv&&typeof sv.lv==='object'){for(const k in sv.lv){const i=+k,e=sv.lv[k];if(!LEVELS[i]||!Array.isArray(e))continue;const old=save.lv[i]||[0,0],t=Math.max(0,+e[0]||0);save.lv[i]=[old[0]&&t?Math.min(old[0],t):old[0]||t,old[1]||e[1]?1:0];}}
  else for(let i=0;i<Math.min(+sv.done||0,LEVELS.length);i++)save.lv[i]=save.lv[i]||[0,0];   // finished in the old game: stays finished
  if(CARS.some(c=>c.id===sv.car)&&!merge.car)save.car=sv.car;
}
const snapshot=()=>({v:1,done:count(),lv:save.lv,car:save.car});
function store(){put('pb_dm_v2',JSON.stringify(snapshot()));put('pb_dm_done',count());window.score=count();window.Arcade?.score(count());}
function push(){store();const d=snapshot();if(window.__pbSaveNow)window.__pbSaveNow(d);else if(window.parent!==window)window.parent.postMessage({__pbSave:1,data:d},'*');}
try{const own=get('pb_dm_v2');if(own){merge(JSON.parse(own));merge.car=true;}else merge({v:1,done:+(get('pb_dm_done')||0)});}catch(error){console.warn('[stunt] unreadable save ignored',error);}
merge(window.__pbSave);store();
window.addEventListener('message',e=>{const d=e.data;if(e.source!==window.parent||!d||d.__pbLoadSave!==1)return;const before=JSON.stringify(snapshot());merge(d.data);if(JSON.stringify(snapshot())!==JSON.stringify(d.data))push();else store();if(before!==JSON.stringify(snapshot())&&mode==='menu')showMenu();});
if(window.parent!==window)window.parent.postMessage({__pbWantSave:1},'*');

/* ---- picture ---- */
const ORDER=['low','medium','high'];let cap=null;
const gfx=()=>{const l=window.ArcadeGfx?window.ArcadeGfx.level():'high';return cap&&ORDER.indexOf(cap)<ORDER.indexOf(l)?cap:l;},low=()=>gfx()==='low';
const ratio=()=>Math.min(window.devicePixelRatio||1,{low:1.25,medium:1.5,high:2}[gfx()]);
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;
document.body.insertBefore(renderer.domElement,document.body.firstChild);
renderer.autoClear=false;
const scene=new T.Scene(),backScene=new T.Scene(),camera=new T.PerspectiveCamera(30,1,.5,170),hemi=new T.HemisphereLight(0xffffff,0x888888,1.5),sun=new T.DirectionalLight(0xffffff,3);
scene.add(hemi,sun,sun.target);sun.shadow.bias=-.0006;sun.shadow.normalBias=.03;
const fx=window.DriveMadFx.create();scene.add(fx.points);
const blob=new T.Mesh(new T.PlaneGeometry(3.2,1.9),new T.MeshBasicMaterial({transparent:true,depthWrite:false,opacity:.5,map:P.texture(64,64,(q,w)=>{const g=q.createRadialGradient(32,32,2,32,32,31);g.addColorStop(0,'#000');g.addColorStop(.45,'#000a');g.addColorStop(1,'#0000');q.fillStyle=g;q.fillRect(0,0,w,w);},{repeat:false})}));blob.rotation.x=-Math.PI/2;blob.renderOrder=2;scene.add(blob);
/* something to mirror in the paint: sky above, ground below, one bright window */
(function(){const s=new T.Scene(),d=new T.Mesh(new T.SphereGeometry(20,16,12),new T.MeshBasicMaterial({side:T.BackSide,map:P.texture(8,128,(q,w,h)=>{const g=q.createLinearGradient(0,0,0,h);g.addColorStop(0,'#eef6ff');g.addColorStop(.42,'#bcd3e4');g.addColorStop(.52,'#8d8678');g.addColorStop(1,'#4b443c');q.fillStyle=g;q.fillRect(0,0,w,h);},{repeat:false})})),l=new T.Mesh(new T.BoxGeometry(9,3,.2),new T.MeshBasicMaterial({color:0xffffff}));l.material.color.multiplyScalar(5);l.position.set(-4,11,9);l.lookAt(0,0,0);s.add(d,l);const pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromScene(s,.03).texture;pm.dispose();})();

let mode='menu',sim=null,level=LEVELS[0],view=null,carView=null,ghostView=null,bits=[],acc=0,last=0,clock=0,shake=0,deadAt=0,wonAt=0,menuCar=null,shownResult=false,trail=[],ghost=null,best=null;
const keys={gas:false,brake:false,back:false,fwd:false};
const dispose=o=>o.traverse(m=>{if(m.geometry)m.geometry.dispose();const ms=Array.isArray(m.material)?m.material:m.material?[m.material]:[];for(const x of ms)if(x!==P.paintMat()&&x!==P.metalMat()&&x!==P.glowMat()){if(x.map)x.map.dispose();x.dispose();}});

function freeArray(){this.array=null;}
/* builds the picture of a level; a new attempt at the same level keeps it */
function buildView(){
  const world=WORLDS[level.world].id,same=view&&view.world===world&&view.quality===gfx();
  if(view){scene.remove(view.root);dispose(view.root);if(!same){backScene.remove(view.back.group);view.back.dispose();}}
  const L=window.DriveMadBackdrop.LOOKS[world],root=new T.Group();
  const back=same?view.back:window.DriveMadBackdrop.create(world,low()),land=window.DriveMadLand.buildLand(sim,world,L,low()),water=window.DriveMadLand.buildWater(land.waters,L),props=window.DriveMadProps.build(sim,world,land,low()),decor=window.DriveMadDecor.build(sim,world,L,land,low());
  backScene.add(back.group);for(const g of [land.group,decor.group])g.traverse(m=>{if(m.geometry){m.geometry.computeBoundingSphere();for(const a of [m.geometry.index,...Object.values(m.geometry.attributes)])if(a)a.onUpload(freeArray);}});   // never changes again: no second copy beside the one on the graphics chip
  root.add(land.group,water.group,props.group,decor.group);scene.add(root);
  scene.fog=new T.Fog(L.fog,L.fogNear+22,L.fogFar+22);hemi.color.set(L.hemi[0]);hemi.groundColor.set(L.hemi[1]);hemi.intensity=L.hemi[2];sun.color.set(L.key[0]);sun.intensity=L.key[1];renderer.toneMappingExposure=L.exposure;
  view={root,back,land,water,props,decor,L,world,level,quality:gfx()};
}
function carModel(id,isGhost){const v=window.DriveMadCars.build(C.carById(id),isGhost);scene.add(v);return v;}
const drop=v=>{if(v){scene.remove(v);dispose(v);}return null;};
function startLevel(i,keepView){
  level=LEVELS[clamp(i,0,LEVELS.length-1)];sim=C.createSim(level,mode==='menu'&&menuCar?menuCar:save.car);
  if(!view||view.level!==level||view.quality!==gfx())buildView();
  if(!carView||carView.userData.spec!==sim.spec){carView=drop(carView);carView=carModel(sim.spec.id);}
  for(const b of bits){scene.remove(b);dispose(b);}bits=[];
  acc=0;deadAt=wonAt=0;shownResult=false;trail=[];fx.clear();camera.userData.ready=false;best=save.lv[level.index]?.[0]||0;
  ghostView=drop(ghostView);ghost=null;
  if(mode==='level'){ghost=readGhost(level.index);if(ghost){ghostView=carModel(ghost.car,true);ghostView.visible=false;}}
  return sim;
}
/* the ghost: place and angle every 4th step, in centimetres */
function readGhost(i){const q=get('pb_dm_ghost_'+i);if(!q)return null;try{const g=JSON.parse(q);return Array.isArray(g.p)&&CARS.some(c=>c.id===g.car)?g:null;}catch{return null;}}

/* ---- running ---- */
let tries=0,farX=0,farAt=0;
function begin(i){mode='level';tries=0;S.start();startLevel(i);overlay.classList.add('hidden');$('result').classList.add('hidden');ui();hint(tr(level.hintLb,level.hintEn));showKeys();}
function again(){
  if(mode!=='level')return;const failed=sim.state==='dead';$('result').classList.add('hidden');startLevel(level.index);ui();hideHint();
  if(!failed)return;tries++;
  if(tries===8&&!save.lv[level.index]&&level.index+1<LEVELS.length&&isOpen(level.index+1))hint(tr('Ze schwéier?','Too hard?'),tr(`Op der Kaart kanns du och Level ${level.index+2} probéieren.`,`You may also try level ${level.index+2} on the map.`),5000);
  else if(tries%3===0)hint(tr(level.hintLb,level.hintEn),'',3500);
}
/* gas for five seconds and not a step further: say how to start again */
function watchStuck(){
  const x=sim.car.body.getPosition().x;if(sim.state!=='play'||sim.held||!keys.gas||x>farX+.5||x<farX-6){farX=x;farAt=clock;return;}
  if(clock-farAt>5){farAt=clock+6;hint(tr('Hänks du?','Stuck?'),touchDevice()?tr('Mam ronne Feil uewe riets fänks du nei un.','The round arrow at the top right starts again.'):tr('Mat R fänks du nei un.','R starts again.'),4500);}
}
function ui(){
  const on=mode==='level';for(const id of ['hud','touch'])$(id).classList.toggle('hidden',!on);if(!on){$('keys').classList.add('hidden');$('hint').classList.add('hidden');return;}
  $('touch').classList.toggle('hidden',shownResult);
  $('lvlName').innerHTML=`${txt(level)}<small>${txt(WORLDS[level.world])} ${level.index%5+1}/5</small>`;
  $('parText').innerHTML=STAR+level.par+' s';$('parText').className='';$('coinMark').innerHTML=STAR;$('coinMark').className='';$('timeText').textContent='0.0';
}
let hintTimer=0;
function hint(text,sub='',ms=5200){const h=$('hint');h.innerHTML=text+(sub?`<small>${sub}</small>`:'');h.classList.remove('hidden','fade');clearTimeout(hintTimer);hintTimer=setTimeout(()=>h.classList.add('fade'),ms);}
function hideHint(){$('hint').classList.add('fade');}
const touchDevice=()=>matchMedia('(pointer:coarse)').matches&&!keyboardSeen;let keyboardSeen=false,padSeen=false;
function showKeys(){
  const k=$('keys'),show=!touchDevice()&&level.index<5;k.classList.toggle('hidden',!show);if(!show)return;
  k.innerHTML=(padSeen?[['RT',tr('Gas','Gas')],['LT',tr('Brems','Brake')],['◀▶',tr('Kippen','Tilt')],['Y',tr('Nei','Again')]]:[['→',tr('Gas','Gas')],['←',tr('Brems','Brake')],['↑ ↓',tr('Kippen','Tilt')],['R',tr('Nei','Again')]]).map(([a,b])=>`<span>${a.split(' ').map(q=>`<kbd>${q}</kbd>`).join('')}${b}</span>`).join('');
}
const WHY={press:['Plattgedréckt!','Flattened!'],water:['Naass Féiss!','Splash!'],icewater:['Brrr, kal!','Brrr, cold!'],pit:['Erofgefall!','Down you go!'],fire:['Ze waarm!','Too hot!'],saw:['Duerchgeseet!','Sawn in two!'],boulder:['Iwwerrullt!','Rolled over!'],roof:['Um Daach gelant!','Landed on the roof!'],stuck:['Hänke bliwwen!','Stuck!']};
function crashed(){
  deadAt=clock;shake=.5;const r=sim.reason;S.play(/water/.test(r)?'splash':r==='press'?'squash':'crash');
  const list=window.DriveMadCars.pieces(sim,sim.spec.id);for(const m of list){scene.add(m);bits.push(m);}
  const [a,b]=WHY[r]||WHY.roof;hint(tr(a,b),touchDevice()?tr('Tipp fir nach eng Kéier','Tap to try again'):tr('Gas oder Espace: nach eng Kéier','Gas or space: try again'),1e6);
}
function won(){
  wonAt=clock;S.play('win');const i=level.index,t=sim.ticks,old=save.lv[i],before=stars();
  const had=[0,1,2].map(n=>isStar(i,n)),record=!old||!old[0]||t<old[0];
  save.lv[i]=[old&&old[0]?Math.min(old[0],t):t,(old&&old[1])||sim.coin?.taken?1:0];
  if(record){trail.push(pose());put('pb_dm_ghost_'+i,JSON.stringify({car:sim.spec.id,p:trail.flat()}));}
  const now=stars(),fresh=CARS.filter(c=>c.stars>before&&c.stars<=now)[0]||null;
  push();window.Arcade?.gameOver(count());
  won.data={t,record,old:old?.[0]||0,had,fresh};hideHint();
  for(let k=0;k<5;k++)fx.emit({n:16,x:sim.finishX+(k-2)*.9,y:sim.car.body.getPosition().y+3.2,spread:1,vx:-1,vy:4.5,rv:4,g:5,drag:1.1,life:1.9,size:.24,grow:0,colors:['#ff5a6a','#ffd23c','#4fc3ff','#7be08a','#ffffff'],a:1,kind:2,sz:1.8});
}
function result(){
  shownResult=true;ui();const d=won.data,i=level.index,got=[true,d.t<=level.par*60,!!sim.coin?.taken],r=$('result'),lastOne=i===LEVELS.length-1;
  const names=[tr('Zil','Finish'),tr(`Ënner ${level.par} s`,`Under ${level.par} s`),tr('Stär fonnt','Star found')];
  const car=d.fresh;
  r.innerHTML=`<h2 id="resTitle">${txt(level)}</h2><div class="time"><b>${(d.t/60).toFixed(2)} s</b> ${d.record?(d.old?tr('neie Rekord','new best'):''):tr('Rekord ','Best ')+(d.old/60).toFixed(2)+' s'}</div>
    <div class="three">${names.map((n,k)=>`<div class="${got[k]||d.had[k]?'got':''}">${STAR}${n}</div>`).join('')}</div>
    ${car?`<div class="newcar"><img alt="" src="${picture(car.id)}"><span>${tr('Neien Auto','New car')}<b>${txt(car)}</b>${tr(car.infoLb,car.infoEn)}</span></div>`:''}
    <div class="btns"><button class="btn main" data-go="next">${lastOne?tr('Op d\'Kaart','To the map'):tr('Weider','Next')}</button><button class="btn" data-go="again">${tr('Nach eng Kéier','Once more')}</button><button class="btn" data-go="map">${tr('Kaart an Autoen','Map and cars')}</button></div>`;
  r.classList.remove('hidden');got.forEach((g,k)=>{if(g||d.had[k])setTimeout(()=>mode==='level'&&S.play('star',k),k*220+60);});
}
const goNext=()=>{const i=level.index;if(i===LEVELS.length-1)showMenu();else begin(i+1);};
$('result').addEventListener('click',e=>{const g=e.target.closest('[data-go]')?.dataset.go;if(!g)return;S.play('click');if(g==='next')goNext();else if(g==='again')again();else showMenu();});
const pose=()=>{const b=sim.car.body,c=b.getPosition();return[Math.round(c.x*100),Math.round(c.y*100),Math.round(b.getAngle()*100)];};

/* ---- sparks, dust and noise from what the physics reports ---- */
function effects(){
  const L=view.L,c=sim.car.body.getPosition(),v=sim.car.body.getLinearVelocity(),half=low()?.55:1,N=n=>Math.max(1,Math.round(n*half));
  for(const e of sim.events){
    if(e.type==='land'){const f=Math.min(6,e.force);fx.emit({n:N(3+f*3),x:e.x,y:e.y+.1,spread:.35,vx:v.x*.15,vy:.5+f*.18,rv:1+f*.35,life:.75,size:.42+f*.06,grow:2.2,color:L.dust,a:.5});if(f>1.6)S.play('land',f);if(f>3.5)shake=Math.max(shake,f*.03);}
    else if(e.type==='bang'){S.play('bang',e.force);fx.emit({n:N(7),x:e.x,y:e.y,vx:v.x*.3,vy:2,rv:4,g:12,drag:.6,life:.5,size:.11,grow:-.5,colors:['#fff3b0','#ffb02e'],a:1,kind:1});}
    else if(e.type==='scrape')fx.emit({n:N(3),x:e.x,y:e.y,vx:-v.x*.2,vy:1.5,rv:2.5,g:12,drag:.4,life:.4,size:.1,grow:-.5,colors:['#fff3b0','#ffb02e'],a:1,kind:1});
    else if(e.type==='coin'){S.play('coin');$('coinMark').className='got';fx.emit({n:N(26),x:e.x,y:e.y,rv:5,drag:2.4,life:.7,size:.3,grow:-.6,colors:['#fff6c8','#ffd23c'],a:1,kind:1});}
    else if(e.type==='crash'){const wet=/water/.test(e.reason);if(wet){fx.emit({n:N(60),x:e.x,y:e.y+.3,spread:.9,vy:6.5,rv:4,g:13,drag:.5,life:1.1,size:.3,grow:.3,colors:['#ffffff','#bfe8f2','#8fd0e2'],a:.9});}
      else{fx.emit({n:N(26),x:e.x,y:e.y+.2,rv:5,vy:2,life:1,size:.8,grow:1.8,colors:['#5a5550','#8a8378','#3b3835'],a:.6});fx.emit({n:N(34),x:e.x,y:e.y+.2,rv:9,vy:4,g:13,drag:.5,life:.8,size:.16,grow:-.4,colors:['#fff3b0','#ffb02e','#ff7a2a'],a:1,kind:1});}}
    else if(e.type==='boing'){S.play('boing');}
    else if(e.type==='flip'){S.play('flip');hint(e.n>1?tr(`${e.n}x Salto!`,`${e.n}x flip!`):'Salto!','',1300);}
    else if(e.type==='crack'){S.play('crack');fx.emit({n:N(7),x:e.x,y:e.y,spread:.5,rv:2.2,vy:1,g:9,life:.7,size:.16,grow:0,colors:view.world==='snow'?['#e8f6ff','#a9d8f2']:['#c08a4f','#8f6334'],a:1,kind:2});}
    else if(e.type==='smash'){S.play('crack');S.play('bang',2);const q={crate:['#c08a4f','#8f6334','#e0b075'],rock:['#d9b27d','#a9773f','#e9cc9c'],iceblock:['#ffffff','#bfe0f7','#96c6ea']}[e.kind];fx.emit({n:N(13),x:e.x,y:e.y,spread:.4,vx:v.x*.55,vy:3,rv:4.5,g:13,drag:.3,life:.9,size:.3,grow:-.1,colors:q,a:1,kind:2});fx.emit({n:N(3),x:e.x,y:e.y,vx:v.x*.3,rv:1.5,life:.6,size:.7,grow:1.6,color:L.dust,a:.45});}
    else if(e.type==='fire'){S.play('fire');shake=.45;fx.emit({n:N(40),x:e.x,y:e.y,vx:Math.cos(e.a)*9,vy:Math.sin(e.a)*9,rv:4,drag:3,life:1.1,size:1,grow:2,colors:['#ffffff','#d9d2c8'],a:.7});fx.emit({n:N(20),x:e.x,y:e.y,vx:Math.cos(e.a)*12,vy:Math.sin(e.a)*12,rv:5,drag:2,life:.4,size:.6,colors:['#fff3b0','#ff9a2e'],a:1,kind:1});}
    else if(e.type==='launch'){S.play('launch');S.play('land',5);}
    else if(e.type==='win')won();
    else if(S.play)S.play(e.type);
  }
  // wheel dust, boost flame, smoke of a damaged engine
  const slip=w=>{const q=w.body.getAngularVelocity()*-sim.spec.r-v.x;return Math.abs(q);};
  if(sim.state==='play'&&sim.ticks%(low()?4:2)===0)for(const w of sim.car.wheels)if(w.ground&&(slip(w)>2.5||Math.abs(v.x)>7)){const q=w.body.getPosition();fx.emit({n:1,x:q.x-.2,y:q.y-sim.spec.r+.06,z:carZ,sz:.75,vx:v.x*.12-.6,vy:.55,rv:.5,life:.55,size:.3+Math.min(.25,slip(w)*.02),grow:2.4,color:L.dust,a:view.world==='snow'?.75:.34});}
  if(sim.boosting&&sim.ticks%2===0)fx.emit({n:2,x:c.x-1.1,y:c.y,vx:-3,rv:1.2,life:.3,size:.4,colors:['#fff3b0','#ff9a2e'],a:.9,kind:1});
  if(sim.damage>1.3&&sim.state==='play'&&sim.ticks%5===0)fx.emit({n:1,x:c.x+.6,y:c.y+.5,vx:v.x*.3,vy:1.6,rv:.4,life:1,size:.4,grow:2.5,color:sim.damage>2.2?'#3c3a38':'#9a958e',a:.5});
}
function ambient(dt){   // snow, leaves, fires
  const x=camera.userData.x||0,y=camera.userData.y||0,r=Math.random;
  if(view.world==='snow'&&r()<dt*(low()?14:30))fx.emit({n:1,x:x+(r()*30-13),y:y+8,sz:5,spread:1,vx:-1.2,vy:-1.4,rv:.5,drag:0,life:6,size:.13,grow:0,color:'#ffffff',a:.95});
  if(view.world==='sawmill'&&r()<dt*3)fx.emit({n:1,x:x+(r()*28-10),y:y+7,z:-2,sz:4,vx:-.9,vy:-.9,rv:.6,drag:0,life:6,size:.2,grow:0,colors:['#d9a83c','#b9c04a','#c97a35'],a:.95,kind:2});
  for(const f of view.decor.fires)if(Math.abs(f[0]-x)<22&&r()<dt*16)fx.emit({n:1,x:f[0],y:f[1],z:f[2],sz:.2,spread:.22,vy:1.9,rv:.35,drag:.6,life:.7,size:.75,grow:-.7,colors:['#ffdf70','#ff9a2e','#ff5a1f'],a:.9,kind:1});
  for(const q of view.land.areas)if(q.kind==='fire'&&q.x1>x-16&&q.x0<x+22&&r()<dt*26){fx.emit({n:1,x:q.x0+r()*(q.x1-q.x0),y:q.floor+.3,z:0,sz:1.5,spread:.1,vy:2.3,rv:.4,drag:.5,life:1,size:1.25,grow:-.6,colors:['#ffdf70','#ff9a2e','#ff4a1a'],a:.85,kind:1});}
}

/* ---- camera and frame ---- */
let carZ=0;
function loopShift(x){let z=0;for(const L of sim.loops){const d=x-L.x;if(L.z>=.999&&d>-1)z=-.85*(1-smooth((d-1.5)/6));else if(L.z>0&&Math.abs(d)<L.r+1)z=.85-1.7*L.z;else if(L.z<.999&&d<1)z=Math.max(z,.85*smooth((d+9)/6));}return z;}
function groundBelow(x,y){let g=sim.heightAt(x);for(const p of sim.props){const q=p.body.getPosition();if(p.w>3&&Math.abs(q.x-x)<p.w/2&&q.y<y&&(g==null||q.y>g))g=q.y+(p.path?0:p.h/2);}return g;}
function moveCamera(dt,f){
  const b=sim.car.body,c=b.getPosition(),v=b.getLinearVelocity(),x=lerp(sim.car.px0,c.x,f),y=lerp(sim.car.py0,c.y,f),u=camera.userData,menu=mode==='menu',g=groundBelow(x,y);
  const air=g==null?clamp(Math.abs(v.y)*.3,0,3):clamp(y-g-1.2,0,9),wantD=(menu?(stageRect().narrow?15.5*Math.max(1,innerHeight/560):15.5):(22+clamp(Math.abs(v.x)*.28,0,4.5)+air*1.15)*(level.zoom||1));
  const aspect=camera.aspect,wide=Math.max(wantD,(menu?8.5:13.5)/(2*Math.tan(camera.fov*Math.PI/360)*aspect));
  const tx=menu?x+(stageRect().narrow?.2:aspect<1?1.5:2.6):x+clamp(v.x*.3,-1.5,4.2)+(aspect>1?1.6:.8),ty=(menu?y+.9:Math.max(y,g==null?-99:g+.6)+.9)-(menu?0:air*.25);
  if(!u.ready){u.x=tx;u.y=ty;u.d=wide;u.ready=true;}
  const k=1-Math.exp(-dt*5.5),ky=1-Math.exp(-dt*(Math.abs(ty-u.y)>3.5?6:3.4));u.x+=(tx-u.x)*k;u.y+=(ty-u.y)*ky;u.d+=(wide-u.d)*(1-Math.exp(-dt*1.9));
  shake*=Math.exp(-dt*7);const sx=shake*Math.sin(clock*71),sy=shake*Math.cos(clock*63),yaw=menu?.3+Math.sin(clock*.25)*.07:.15,lift=menu?.16:.2,ex=-Math.sin(yaw)*u.d,ez=Math.cos(yaw)*u.d;
  // the menu covers the lower part of the screen: the car stands in the middle of what is left
  const r=menu?stageRect():null;if(r)camera.setViewOffset(innerWidth,innerHeight,innerWidth/2-(r.left+r.width/2),innerHeight/2-r.mid,innerWidth,innerHeight);else if(camera.view?.enabled)camera.clearViewOffset();
  camera.position.set(u.x+ex+sx,u.y+u.d*lift+sy,ez);camera.lookAt(u.x+sx,u.y+(menu?-.2:1.5),0);
  const s=sun,key=view.L.key[2];s.target.position.set(u.x+2,u.y,-1);s.position.set(u.x+2+key[0]*1.8,u.y+key[1]*1.8,key[2]*1.8);
  return{x,y,g};
}
let rectCache=null;const stageRect=()=>{
  if(rectCache)return rectCache;const r=document.querySelector('.stage').getBoundingClientRect(),go=document.querySelector('.go').getBoundingClientRect(),narrow=go.width>r.width*.6;   // on a phone the car stands between title and button
  return rectCache={left:r.left,width:r.width,narrow,mid:narrow?(document.querySelector('.title').getBoundingClientRect().bottom+go.top)/2+6:r.top+r.height*.56};
};
function applyQuality(){
  renderer.setPixelRatio(ratio());const on=!low();renderer.shadowMap.enabled=on;renderer.shadowMap.type=gfx()==='high'?T.PCFSoftShadowMap:T.PCFShadowMap;sun.castShadow=on;
  const n=gfx()==='high'?2048:1024,c=sun.shadow.camera;sun.shadow.mapSize.set(n,n);c.left=-21;c.right=21;c.top=15;c.bottom=-15;c.near=1;c.far=60;c.updateProjectionMatrix();if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}
  blob.visible=!on;for(const m of [P.paintMat(),P.metalMat(),P.glowMat()])m.needsUpdate=true;resize();
}
function resize(){rectCache=null;const bar=document.querySelector('.arcade-bar');document.documentElement.style.setProperty('--bar',(bar&&getComputedStyle(bar).position==='fixed'?bar.offsetHeight:bar?bar.getBoundingClientRect().bottom:0)+'px');renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();}
function tick(){
  sim.step(keys);effects();
  if(sim.state==='play'&&sim.ticks%4===1)trail.push(pose());
  if(sim.state==='dead'&&!deadAt)crashed();
}
let manual=false;
function frame(now){
  requestAnimationFrame(frame);if(manual)return;
  const dt=last?Math.min(.05,(now-last)/1000):1/60;last=now;watch(dt);advance(dt);draw(dt);
}
function advance(dt){
  clock+=dt;pollPad();
  if(mode==='level'){
    const slow=deadAt&&clock-deadAt<.5?.35:1;acc+=dt*slow;let n=0;while(acc>=C.DT&&n++<5){acc-=C.DT;tick();}
    if(sim.state==='play'||sim.state==='won')$('timeText').textContent=(sim.ticks&&sim.state==='won'?won.data.t/60:sim.ticks/60).toFixed(1);
    watchStuck();
    if(sim.ticks>level.par*60)$('parText').className='late';
    if(wonAt&&!shownResult&&clock-wonAt>1.1)result();
    if(deadAt&&clock-deadAt>3.2)again();
  }else S.engine(0,0,0);
}
function draw(dt){
  const f=mode==='level'?clamp(acc/C.DT,0,1):1;
  view.props.sync(sim,f,clock,dt);view.water.update(clock);
  const q=moveCamera(dt,f);carZ=loopShift(q.x);window.DriveMadCars.sync(carView,sim,f,clock,dt,carZ);window.DriveMadCars.syncPieces(bits,f,carZ);
  const hidden=sim.held&&sim.held.kind==='cannon';carView.visible=!hidden;
  if(ghostView&&ghost){const i=sim.ticks/4,k=Math.floor(i)*3,p=ghost.p,on=sim.state==='play'&&p[k+5]!=null;ghostView.visible=on;if(on){const t=i%1,G=ghostView.userData,x=lerp(p[k],p[k+3],t)/100,y=lerp(p[k+1],p[k+4],t)/100,a=lerp(p[k+2],p[k+5],t)/100,s=G.spec;G.body.position.set(x,y,-.3);G.body.rotation.z=a;G.wheels.forEach((w,j)=>{const wx=j?s.front:s.rear;w.position.set(x+wx*Math.cos(a)-s.axle*Math.sin(a),y+wx*Math.sin(a)+s.axle*Math.cos(a),-.3);w.rotation.z=-x/s.r;});}}
  if(blob.visible!==(low()&&q.g!=null))blob.visible=low()&&q.g!=null;if(blob.visible){const h=q.y-q.g;blob.position.set(q.x,q.g+.04,carZ);blob.scale.setScalar(clamp(1.15-h*.06,.4,1.1));blob.material.opacity=clamp(.62-h*.07,.1,.55);const g2=sim.heightAt(q.x+.5),g1=sim.heightAt(q.x-.5);blob.rotation.set(-Math.PI/2,g1!=null&&g2!=null?-Math.atan(g2-g1):0,0);}
  ambient(dt);fx.update(dt,renderer.getDrawingBufferSize(size2).y/(2*Math.tan(camera.fov*Math.PI/360)));
  view.back.update(camera,clock);
  if(mode==='level'){const w=sim.car.wheels[0],v=sim.car.body.getLinearVelocity();S.engine(sim.state==='dead'?-1:clamp(Math.abs(w.body.getAngularVelocity())*sim.spec.r/19,0,1),keys.gas?1:0,w.ground?clamp(Math.abs(v.x)/15,0,1):0,10/Math.max(6,Math.min(20,sim.spec.mass))*.5+.6);}
  renderer.clear();renderer.render(backScene,camera);renderer.clearDepth();renderer.render(scene,camera);   // the painted distance first, everything real over it
}
const size2=new T.Vector2();
/* slow frames for two seconds: one quality step down, never above what the player chose */
let wn=0,ws=0;function watch(dt){if(mode!=='level'||dt>=.05){wn=ws=0;return;}wn++;ws+=dt;if(wn<120)return;if(ws/wn>1/38&&!low()){cap=ORDER[ORDER.indexOf(gfx())-1];applyQuality();buildView();}wn=ws=0;}

/* ---- menu ---- */
const pics={};
function picture(id){return pics[id]||'';}
/* small pictures of the cars for the map and the "new car" note, taken with the same renderer */
function shootCars(){
  const s=new T.Scene();s.environment=scene.environment;s.add(new T.HemisphereLight(0xffffff,0x998877,1.4));const l=new T.DirectionalLight(0xfff2dd,2.6);l.position.set(-3,6,7);s.add(l);
  const cam=new T.PerspectiveCamera(24,1.6,.1,50),W=240,H=150,was=renderer.getPixelRatio(),out=document.createElement('canvas');out.width=W;out.height=H;renderer.setPixelRatio(1);renderer.setSize(W,H,false);renderer.setClearColor(0,0);renderer.toneMappingExposure=1.05;
  for(const c of CARS){const fake=C.createSim(LEVELS[0],c.id),v=window.DriveMadCars.build(c);window.DriveMadCars.sync(v,fake,1,0,0,0);s.add(v);renderer.clear();const wd=c.hull[1][0]-c.hull[0][0],b=fake.car.body.getPosition();cam.position.set(b.x+2.2,b.y+2,wd*2.15+2.5);cam.lookAt(b.x+.05,b.y+.18,0);renderer.render(s,cam);const q=out.getContext('2d');q.clearRect(0,0,W,H);q.drawImage(renderer.domElement,0,0,W,H);pics[c.id]=out.toDataURL('image/png');s.remove(v);dispose(v);}
  renderer.setPixelRatio(was);
}
function showMenu(){
  mode='menu';S.engine(-1,0,0);menuCar=null;keys.gas=keys.brake=keys.back=keys.fwd=false;$('result').classList.add('hidden');overlay.classList.remove('hidden');rectCache=null;ui();
  startLevel(nextLevel());renderMenu();
}
function renderMenu(){
  const n=nextLevel(),all=count()===LEVELS.length,id=menuCar||save.car,car=C.carById(id),have=stars(),missing=car.stars-have,shut=missing>0&&!TEST_MODE;
  $('message').innerHTML=`${STAR}${have} ${tr('vun','of')} ${MAX_STARS}`;
  const arrow=d=>`<svg viewBox="0 0 24 24"><path d="${d<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7'}"/></svg>`;
  $('carPick').innerHTML=`<button type="button" data-car="-1" aria-label="${tr('Auto virdrun','Previous car')}">${arrow(-1)}</button><div aria-live="polite"><b>${txt(car)}</b><small>${shut?tr(`Nach ${missing} Stären`,`${missing} more stars`):tr(car.infoLb,car.infoEn)}</small></div><button type="button" data-car="1" aria-label="${tr('Nächsten Auto','Next car')}">${arrow(1)}</button>`;
  play.disabled=shut;play.textContent=shut?tr('Nach zou','Still locked'):count()===0?tr('Fueren','Drive'):all?tr('Nach eng Kéier fueren','Drive again'):tr(`Weider: Level ${n+1}`,`Go on: level ${n+1}`);
  $('levels').innerHTML=WORLDS.map((w,k)=>{const a=k*5,open=isOpen(a);return`<div class="world${open?'':' shut'}" style="--pic:url(/pb/drive-mad/img/${w.id}.webp?v=1)"><h3>${txt(w)}<span>${STAR}${stars(a,a+5)}/15</span></h3><div class="row">${[0,1,2,3,4].map(j=>{const i=a+j,nx=i===n&&!all;return`<button type="button" data-level="${i}" class="${nx?'next':''}" ${isOpen(i)?'':'disabled'} aria-label="${i+1}. ${txt(LEVELS[i])}" title="${txt(LEVELS[i])}">${nx?`<img alt="" src="${picture(save.car)}">`:''}${i+1}<i>${isOpen(i)?[0,1,2].map(q=>STAR.replace('class="star"',`class="star${isStar(i,q)?' got':''}"`)).join(''):''}</i></button>`;}).join('')}</div></div>`;}).join('');
  paintGfx();
}
overlay.addEventListener('click',e=>{
  const l=e.target.closest('[data-level]'),c=e.target.closest('[data-car]');S.start();
  if(l&&!l.disabled){S.play('click');if(play.disabled)menuCar=null;commitCar();begin(+l.dataset.level);}
  else if(c){S.play('click');const i=(CARS.findIndex(q=>q.id===(menuCar||save.car))+ +c.dataset.car+CARS.length)%CARS.length;menuCar=CARS[i].id;startLevel(level.index);commitCar();renderMenu();}
});
function commitCar(){const c=menuCar&&C.carById(menuCar);if(c&&(TEST_MODE||c.stars<=stars())&&save.car!==c.id){save.car=c.id;merge.car=true;push();}}
play.addEventListener('click',()=>{S.start();S.play('click');begin(count()===LEVELS.length?0:nextLevel());});
$('restart').addEventListener('click',again);$('toMap').addEventListener('click',showMenu);

/* ---- keys, touch, gamepad ---- */
const MAP={ArrowRight:'gas',KeyD:'gas',ArrowLeft:'brake',KeyA:'brake',ArrowUp:'back',KeyW:'back',ArrowDown:'fwd',KeyS:'fwd'};
/* after a crash any fresh press starts again; true = the press was used up for something else */
function press(key){S.start();if(mode!=='level')return;if(sim.state==='dead'&&clock-deadAt>.18)again();if(key&&!shownResult)keys[key]=true;}
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return;const k=MAP[e.code];if(!keyboardSeen){keyboardSeen=true;if(mode==='level')showKeys();}
  if(k){if(mode==='level'){e.preventDefault();if(!e.repeat)press(k);}return;}
  if(e.repeat)return;
  if(e.code==='KeyR'||e.code==='Backspace'){again();e.preventDefault();}
  else if(e.code==='Escape'||e.code==='KeyM'){if(mode==='level')showMenu();e.preventDefault();}
  else if(e.code==='Space'||e.code==='Enter'){if(e.target.closest?.('button')&&mode==='menu')return;e.preventDefault();confirm();}
});
function confirm(){S.start();if(mode==='menu'){if(!play.disabled)play.click();}else if(shownResult)goNext();else if(sim.state==='dead')again();}
window.addEventListener('keyup',e=>{const k=MAP[e.code];if(k)keys[k]=false;});
const release=()=>{for(const k in keys)keys[k]=false;document.querySelectorAll('.pedal.on').forEach(n=>n.classList.remove('on'));};
window.addEventListener('blur',release);document.addEventListener('visibilitychange',()=>{if(document.hidden){release();S.suspend();}else last=0;});
document.addEventListener('gesturestart',e=>e.preventDefault());document.querySelectorAll('.pedal').forEach(n=>n.addEventListener('touchstart',e=>e.preventDefault(),{passive:false}));document.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('touchmove',e=>{if(e.touches.length>1&&e.cancelable)e.preventDefault();},{passive:false});
for(const [id,key] of [['gas','gas'],['brake','brake'],['tiltL','back'],['tiltR','fwd']]){
  const el=$(id),off=()=>{keys[key]=false;el.classList.remove('on');};
  el.addEventListener('pointerdown',e=>{e.preventDefault();keyboardSeen=false;$('touch').classList.add('show');try{el.setPointerCapture(e.pointerId);}catch{/* a made-up pointer in a test */}el.classList.add('on');press(key);});
  el.addEventListener('pointerup',off);el.addEventListener('pointercancel',off);el.addEventListener('lostpointercapture',off);
}
renderer.domElement.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!$('touch').classList.contains('show')){$('touch').classList.add('show');keyboardSeen=false;if(mode==='level')$('keys').classList.add('hidden');}if(mode==='level'&&sim.state==='dead')press();});
let padWas={};
function pollPad(){
  const p=[...(navigator.getGamepads?.()||[])].find(q=>q?.connected);if(!p)return;
  const b=i=>!!p.buttons[i]?.pressed||(p.buttons[i]?.value||0)>.3,x=p.axes[0]||0,now={gas:b(7)||b(0),brake:b(6)||b(2),back:b(14)||x<-.35,fwd:b(15)||x>.35,again:b(3),map:b(9)||b(1)};
  if(!padSeen&&Object.values(now).some(Boolean)){padSeen=true;if(mode==='level')showKeys();}
  for(const k of ['gas','brake','back','fwd']){if(now[k]&&!padWas[k]){if(k==='gas'&&(mode==='menu'||shownResult))confirm();else press(k);}else if(!now[k]&&padWas[k])keys[k]=false;}
  if(now.again&&!padWas.again)again();if(now.map&&!padWas.map&&mode==='level')showMenu();padWas=now;
}

/* ---- graphics setting, language, sound switch ---- */
function paintGfx(){const box=$('gfx'),A=window.ArcadeGfx;if(!A){box.classList.add('hidden');return;}box.innerHTML=`<span>${A.LABELS.title}</span>`+['auto','low','medium','high'].map(c=>`<button type="button" data-g="${c}" aria-pressed="${c===A.choice()}" class="${c===A.choice()?'on':''}">${A.LABELS[c]}</button>`).join('');}
$('gfx').addEventListener('click',e=>{const g=e.target.dataset?.g;if(g)window.ArcadeGfx.set(g);});
window.ArcadeGfx?.onChange(()=>{cap=null;applyQuality();if(sim)buildView();paintGfx();});
window.addEventListener('langdom',()=>{if(!sim)return;if(mode==='menu')renderMenu();else{ui();showKeys();if(shownResult)result();}});
window.Arcade?.onMute?.(m=>S.mute(m));window.Arcade?.onRestart?.(()=>{if(mode==='level')again();});
window.addEventListener('resize',resize,{passive:true});window.addEventListener('load',resize);   // the arcade bar is put in after this script

shootCars();applyQuality();showMenu();resize();
document.documentElement.dataset.threeReady='1';
if(new URLSearchParams(location.search).has('probe'))document.title='ROAD_RAGE_BOOT_OK_THREE';
/* only with ?dmTest=1, for the tests: in normal play this would be a ready-made cheat for the leaderboard */
if(new URLSearchParams(location.search).get('dmTest')==='1')window.__driveMad=Object.freeze({
  startLevel:begin,levels:()=>LEVELS.length,getState:()=>({state:mode==='menu'?'menu':sim.state,ticks:sim.ticks,levelIndex:level.index,reason:sim.reason,x:sim.car.body.getPosition().x,coin:!!sim.coin?.taken,result:shownResult}),
  setKeys:o=>Object.assign(keys,o),snapshot,stars,again,showMenu,sim:()=>sim,scene,camera,renderer,view:()=>view,gfx,
  unlock(n){save.lv={};for(let i=0;i<n;i++)save.lv[i]=[0,0];store();if(mode==='menu')showMenu();},setSave(o){Object.assign(save,o);store();if(mode==='menu')showMenu();},
  setCar(id){save.car=id;},
  /* steps by hand: bits per step as recorded by harness.js, then gas for up to 2 s (browsers round sin and cos a little differently, the car may reach the line some steps later); draws only the last frame */
  replay(list,to){manual=true;let i=0;for(;i<list.length+120&&sim.state!=='dead'&&!(to&&i>=to);i++){const b=list[i]??1;Object.assign(keys,{gas:!!(b&1),brake:!!(b&2),back:!!(b&4),fwd:!!(b&8)});clock+=C.DT;tick();moveCamera(C.DT,1);if(wonAt)break;}acc=C.DT;draw(C.DT);return sim.state;},
  manual(v){manual=v;last=0;},advance(n){for(let i=0;i<n;i++){advance(C.DT);draw(C.DT);}},draw
});
requestAnimationFrame(frame);
})();
