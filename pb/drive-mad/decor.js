/* Stunt-Foerer: the things standing around in each world (trees, cranes, tents ...). They are all collected into one mesh
 * (plus one for everything that glows); what moves gets its own. k = painted Kit, g = glowing Kit, both already moved to the spot. */
(function(){
'use strict';
const {T,Kit,rnd,reseed,softBox,tube,profile,glowMat,paintMat,mix}=window.DriveMadPaint;
const pick=a=>a[Math.floor(rnd()*a.length)],R=(a,b)=>a+rnd()*(b-a);

/* ---- shared ---- */
function fir(k,h,snow){
  k.cyl(h*.035,h*.3,'#6b4a31',{y:h*.12,r2:h*.028,seg:7});
  const n=5;for(let i=0;i<n;i++){const t=i/n,r=h*(.27-.2*t),hh=h*(.36-.13*t),y=h*(.2+t*.62)+hh/2,c=pick(['#3f6b3a','#477540','#386235','#50803f']);
    const g=new T.ConeGeometry(r,hh,9,2,true),p=g.attributes.position;for(let j=0;j<p.count;j++){const yy=p.getY(j);if(yy<-hh*.45){const a=Math.atan2(p.getZ(j),p.getX(j)),f=1+.16*Math.sin(a*9/2*2+i);p.setXYZ(j,p.getX(j)*f,yy-.05*h*Math.abs(Math.sin(a*4.5)),p.getZ(j)*f);}}g.computeVertexNormals();
    k.add(g,c,{y,ry:i*1.1,shade:.5,top:snow?'#f5f9ff':'#7da455'});
    if(snow){const g2=new T.ConeGeometry(r*.86,hh*.62,9,1,true);k.add(g2,'#f3f8ff',{y:y+hh*.2,ry:i*1.1+.3,shade:.16});}}
}
function leafTree(k,h,cs){
  k.cyl(h*.05,h*.5,'#6f4f35',{y:h*.25,r2:h*.032,seg:8});k.bar([0,h*.4,0],[h*.16,h*.62,.05],h*.018,'#6f4f35');k.bar([0,h*.36,0],[-h*.15,h*.6,0],h*.018,'#6f4f35');
  for(const [x,y,z,r] of [[0,.78,0,.25],[.2,.64,.06,.18],[-.2,.63,.02,.19],[.04,.62,.16,.17],[-.06,.93,-.03,.15]])k.rock(r*h,pick(cs),{x:x*h,y:y*h,z:z*h,k:.22,shade:.42});
}
function bush(k,s,cs){for(let i=0;i<3;i++)k.rock(s*R(.5,.8),pick(cs),{x:(i-1)*s*.7,y:s*.35,z:R(-.2,.2),k:.25,shade:.45});}
const grassTuft=(k,c,s=1)=>{for(let i=0;i<5;i++){const g=new T.ConeGeometry(.035*s,R(.22,.42)*s,3);k.add(g,c,{x:(i-2)*.06*s,y:.13*s,rz:-(i-2)*.22,rx:R(-.2,.2),shade:.4});}};

const D={
  /* ---------------- quarry ---------------- */
  pine(k){leafTree(k,R(3.2,5),['#7f9448','#6f863e','#92a556']);},
  boulders(k){for(let i=0;i<5;i++){const r=R(.4,1.3);k.rock(r,pick(['#d2a873','#c0935c','#e0bd8c','#b58550']),{x:R(-2,2),y:r*.55,z:R(-1,1),shade:.4});}},
  blocks(k){for(let r=0;r<3;r++)for(let c=0;c<4-r;c++)k.box(1.5,.9,1.3,pick(['#e3c390','#d6b17b','#ecd2a5']),{x:(c+r/2)*1.56-2.3,y:.46+r*.92,ry:R(-.05,.05),r:.06,jitter:.08});},
  excavator(k){
    const Y='#eeb02b',G='#3b3f44';for(const z of [-.75,.75]){k.add(profile([[-1.5,.1],[1.5,.1],[1.75,.42],[1.5,.78],[-1.5,.78],[-1.75,.42]],.5,.06),G,{z});for(let i=0;i<5;i++)k.cyl(.17,.56,'#777c80',{x:-1.2+i*.6,y:.42,z,rx:Math.PI/2,seg:10});}
    k.cyl(.6,.25,'#555a60',{y:.95});k.add(profile([[-1.9,1.05],[1,1.05],[1,1.9],[.4,2],[-1.7,2],[-1.95,1.7]],1.9,.1),Y);k.add(profile([[.05,1.9],[1,1.9],[.92,2.95],[.25,3.05],[0,2.9]],1.1,.07),Y,{z:.35});k.box(.72,.72,1.14,'#a9d3df',{x:.55,y:2.45,z:.35});k.box(.12,.5,.3,G,{x:-1.3,y:2.3,z:-.4});
    k.bar([.7,1.7,-.4],[2.9,4.3,-.4],.2,Y,{square:true});k.bar([2.9,4.3,-.4],[4.9,2.6,-.4],.16,Y,{square:true});k.bar([1.1,1.8,-.4],[2.3,3.2,-.4],.07,'#d9dde0');k.bar([2.5,3.9,-.4],[4,3.5,-.4],.06,'#d9dde0');
    k.add(profile([[0,0],[.9,-.15],[1.05,-.75],[.5,-1.05],[-.1,-.6]],.95,.05),G,{x:4.5,y:2.7,z:-.4,rz:-.3});},
  dumper(k){
    for(const [x,z] of [[-1.5,1],[-1.5,-1],[1.35,1],[1.35,-1]]){k.cyl(.72,.55,'#2b2d31',{x,y:.72,z,rx:Math.PI/2,seg:18,shade:.1});k.cyl(.32,.6,'#e0a72e',{x,y:.72,z,rx:Math.PI/2,seg:12});}
    k.box(4.2,.35,1.5,'#3c4046',{y:1.05});k.add(profile([[-2.6,1.5],[1,1.3],[2.3,2.75],[2.2,2.95],[.9,2.9],[-2.9,2.7]],2.2,.08),'#f0ae2c');k.add(profile([[1.05,1.15],[2.3,1.15],[2.35,1.8],[2,2.55],[1.15,2.55]],1.5,.07),'#e9a325');k.box(.5,.5,1.54,'#a9d3df',{x:1.95,y:2.15});for(let i=0;i<7;i++)k.rock(R(.3,.6),'#caa16c',{x:R(-2,.6),y:2.75,z:R(-.6,.6)});},
  screener(k){k.lattice([-2.6,0,0],[-2.6,3.4,0],.7,'#8a6b45');k.lattice([1.6,0,0],[1.6,1.6,0],.7,'#8a6b45');k.add(softBox(6,.28,1,.06),'#5e6266',{x:-.3,y:2.85,rz:.42});k.add(softBox(6,.1,.8,.03),'#33363a',{x:-.36,y:3.03,rz:.42});k.add(profile([[-.9,0],[.9,0],[.45,-1.2],[-.45,-1.2]],1.4,.05),'#d5933a',{x:2.5,y:1.9});const c=new T.ConeGeometry(1.9,1.7,14);k.add(c,'#dcb682',{x:-4.3,y:.85,shade:.35});},
  hut(k){k.box(2.6,1.9,2,'#c98d4e',{y:.95});for(let i=0;i<8;i++)k.box(.04,1.86,2.04,'#a06c38',{x:-1.15+i*.33,y:.95,r:.01});k.add(profile([[-1.6,1.85],[1.6,1.85],[1.4,2.5],[-1.4,2.3]],2.4,.05),'#7a8a8e');k.box(.7,1.3,.06,'#5a4630',{x:-.4,y:.66,z:1.02});k.box(.6,.55,.06,'#bfe2e8',{x:.7,y:1.15,z:1.02});},
  cones(k){for(let i=0;i<3;i++){k.add(new T.ConeGeometry(.2,.6,10),'#f0703a',{x:i*.9-.9,y:.33,shade:.1});k.cyl(.13,.12,'#fff4e0',{x:i*.9-.9,y:.34,r2:.105});k.box(.5,.06,.5,'#d85c2b',{x:i*.9-.9,y:.03});}},
  drygrass(k){for(let i=0;i<6;i++){k.at(k.px+R(-1.2,1.2),k.py,k.pz+R(-.5,.5));grassTuft(k,pick(['#a8a555','#8f9a48','#c2b56a']),1.5);}},
  /* ---------------- harbour ---------------- */
  containers(k){const cs=['#c84b3c','#2f7fa8','#e2a03a','#4b9a7a','#d9d4c6','#6b5a8e'];const n=1+Math.floor(rnd()*3);for(let r=0;r<n;r++)for(let c=0;c<2-(r===2);c++)container(k,pick(cs),{x:c*4.3-2+(r%2)*.3,y:r*1.75,ry:0});},
  portcrane(k){const c='#e0553d';for(const x of [-2.4,2.4])for(const z of [-1.8,1.4])k.bar([x,0,z],[x*.8,8.6,z],.16,c,{square:true});for(const z of [-1.8,1.4])k.bar([-2.2,3.2,z],[2.2,3.2,z],.13,c,{square:true});k.box(5.6,.55,4,'#c84a34',{y:8.7});k.bar([-5,9.1,0],[11,9.1,0],.24,c,{square:true});k.bar([-.6,9,0],[.4,12.2,0],.16,c,{square:true});k.bar([.4,12.2,0],[10.4,9.2,0],.05,'#dfe6e8');k.bar([.4,12.2,0],[-4.8,9.2,0],.05,'#dfe6e8');k.box(1.4,1.2,1.4,'#f2efe6',{x:2.2,y:8,z:1.2});k.box(1.2,.5,1.44,'#4b7488',{x:2.3,y:8.1,z:1.2});k.bar([7,9,0],[7,5.6,0],.04,'#33393c');k.box(1.6,.3,1.3,'#e2b23a',{x:7,y:5.5});for(const x of [-2.4,2.4])k.box(1.2,.5,4,'#40484c',{x,y:.25});},
  forklift(k){for(const [x,z] of [[-.6,.45],[-.6,-.45],[.6,.45],[.6,-.45]])k.cyl(.3,.24,'#26282b',{x,y:.3,z,rx:Math.PI/2});k.add(profile([[-1,.3],[.9,.3],[.9,.85],[.2,.95],[-.3,1.25],[-1,1.2]],1,.07),'#f0b02e');for(const [x,z] of [[-.8,.42],[-.8,-.42],[.55,.42],[.55,-.42]])k.bar([x,1,z],[x*.8,2.1,z],.04,'#33383c');k.box(1.4,.07,1,'#33383c',{x:-.1,y:2.12});for(const z of [-.3,.3]){k.bar([1.05,.1,z],[1.05,2.6,z],.06,'#4a5156',{square:true});k.box(1.1,.07,.14,'#70787d',{x:1.6,y:.75,z});}k.box(.95,.8,.95,'#c9975a',{x:1.65,y:1.2});},
  harbourlamp(k,g){k.bar([0,0,0],[0,5,0],.07,'#5a676d');k.bar([0,5,0],[1,5.3,0],.05,'#5a676d');k.box(.6,.12,.3,'#d7dde0',{x:1.2,y:5.3});},
  buoys(k){for(let i=0;i<3;i++)k.ball(.34,pick(['#e0553d','#f0b02e','#f4f1e8']),{x:i*.75-.7,y:.33,z:R(-.2,.2)});k.add(new T.TorusGeometry(.42,.13,8,18),'#f4f1e8',{x:1.7,y:.5,rx:.2,ry:.5});},
  pallets(k){for(let i=0;i<5;i++)for(const z of [-.4,0,.4]){k.box(1.5,.05,.28,'#c49a63',{y:.16+i*.19,z,x:R(-.05,.05),r:.012});}for(let i=0;i<5;i++)for(const x of [-.65,0,.65])k.box(.12,.11,1.1,'#a67d4b',{x,y:.07+i*.19,r:.012});},
  sailboat(k){const c=pick(['#f4f1e8','#2f6f95','#c84b3c']);k.add(profile([[-2.2,.5],[2.6,.7],[1.9,-.25],[-1.8,-.25]],1.1,.12),c,{y:.1});k.box(3,.08,.9,'#c49a63',{y:.66});k.bar([.2,.6,0],[.2,6.2,0],.05,'#d8c9a8');k.add(profile([[.08,1],[.08,6],[-2,1.05]],.04,.01),'#fff8ea',{shade:.1});k.add(profile([[.35,1],[.35,5.4],[2.3,.95]],.04,.01),'#f3dcc0',{shade:.1});},
  tug(k){k.add(profile([[-2.8,.7],[3.2,1],[2.5,-.3],[-2.4,-.3]],1.9,.15),'#2f4f68',{y:.1});k.box(5.4,.14,1.8,'#c84b3c',{y:.05});k.box(2.4,1.2,1.3,'#f4f1e8',{x:.3,y:1.4});k.box(1.4,.8,1.1,'#f4f1e8',{x:.7,y:2.4});k.box(1.44,.4,1.14,'#3f6679',{x:.72,y:2.45});k.cyl(.28,1,'#e07b39',{x:-.6,y:2.5});k.bar([.6,2.8,0],[.6,4.4,0],.04,'#8a9296');},
  /* ---------------- sawmill ---------------- */
  fir(k){fir(k,R(4.5,8.5));},firs(k){for(let i=0;i<3;i++){k.at(k.px+R(-1.8,1.8),k.py,k.pz+R(-1.6,1));fir(k,R(3,7.5));}},
  broad(k){leafTree(k,R(4,6),['#7f9f3d','#93ad48','#6c8d36','#c9a33f']);},
  logpile(k){const n=4;for(let r=0;r<n;r++)for(let c=0;c<n-r;c++)log(k,(c+r/2)*.78-1.2,.38+r*.66,0,.38,3.4);for(const x of [-1.75,1.75])k.bar([x,0,1.2],[x,1.3,1.2],.07,'#7c5836');},
  mill(k){k.box(5.4,2.8,3,'#9a6b3f',{y:1.5});for(let i=0;i<7;i++)k.box(5.46,.05,3.06,'#6f4b2b',{y:.35+i*.4,r:.01});k.add(profile([[-3.2,2.8],[0,4.6],[3.2,2.8],[3.2,3.05],[0,4.9],[-3.2,3.05]],3.8,.05),'#7b3f32');k.add(profile([[-2.6,2.8],[0,4.5],[2.6,2.8]],3,.02),'#a77648');k.box(1.6,2,.08,'#4f3722',{x:-1,y:1.1,z:1.52});k.box(.9,.8,.08,'#ffe2a0',{x:1.4,y:1.6,z:1.52,shade:.05});k.box(1,.08,.14,'#5a3f28',{x:1.4,y:2.04,z:1.54});k.cyl(.9,.06,'#cfd6d8',{x:1.4,y:3.5,z:1.56,rx:Math.PI/2,seg:20});},
  stump(k){k.cyl(.5,.55,'#7a5636',{y:.28,r2:.42,seg:11});k.cyl(.4,.03,'#e0bd85',{y:.57,seg:14});k.cyl(.22,.035,'#c99d62',{y:.575,seg:14});k.bar([-.1,.6,0],[.55,1.35,.1],.035,'#a87a48');k.box(.34,.2,.06,'#aeb7bb',{x:-.05,y:.68,rz:.8});},
  fence(k){for(let i=0;i<5;i++)k.bar([i*1.1-2.2,0,0],[i*1.1-2.2+R(-.05,.05),1.05,0],.06,'#9b7347');for(const y of [.45,.85])k.bar([-2.5,y,.05],[2.5,y+.04,.05],.045,'#a98050');},
  ferns(k){for(let i=0;i<5;i++){k.at(k.px+R(-1,1),k.py,k.pz+R(-.5,.6));grassTuft(k,pick(['#6f9a38','#8bb04a','#5c8a30']),1.9);}bush(k,.5,['#5f8a36','#77a044']);},
  mushrooms(k){for(let i=0;i<4;i++){const s=R(.5,1.1),x=i*.5-.8;k.cyl(.07*s,.3*s,'#f2e6cf',{x,y:.15*s});k.add(new T.SphereGeometry(.22*s,10,6,0,7,0,1.6),'#d2402f',{x,y:.27*s});for(let j=0;j<3;j++)k.ball(.035*s,'#fff',{x:x+Math.cos(j*2)*.13*s,y:.41*s,z:Math.sin(j*2)*.12*s,seg:5,seg2:4});}},
  tractor(k){for(const z of [-.75,.75]){k.cyl(.78,.34,'#2a2c2e',{x:-.8,y:.78,z,rx:Math.PI/2,seg:20});k.cyl(.4,.38,'#e6b43a',{x:-.8,y:.78,z,rx:Math.PI/2});k.cyl(.42,.26,'#2a2c2e',{x:1.1,y:.42,z:z*.85,rx:Math.PI/2});}k.add(profile([[-1,.8],[1.5,.7],[1.55,1.35],[.1,1.5],[-1,1.4]],.8,.1),'#4a8a3c');for(const [x,z] of [[-1,.55],[-1,-.55],[.05,.55],[.05,-.55]])k.bar([x,1.3,z],[x,2.5,z],.045,'#2d3a2a');k.box(1.4,.1,1.3,'#4a8a3c',{x:-.45,y:2.55});k.bar([.9,1.4,.2],[.9,2.3,.2],.05,'#44494b');},
  /* ---------------- snow ---------------- */
  snowfir(k){fir(k,R(3.5,7.5),true);},snowfirs(k){for(let i=0;i<3;i++){k.at(k.px+R(-2,2),k.py,k.pz+R(-1.6,1));fir(k,R(2.5,6.5),true);}},
  chalet(k,g){k.box(4.2,1.2,3,'#efe6da',{y:.6});k.box(4.3,1.7,3.1,'#8c5a37',{y:2});for(let i=0;i<5;i++)k.box(4.34,.04,3.14,'#6a4128',{y:1.35+i*.34,r:.01});k.add(profile([[-2.9,2.7],[0,4.5],[2.9,2.7]],3,.03),'#8c5a37');k.add(profile([[-3.2,2.55],[0,4.5],[3.2,2.55],[3.2,2.95],[0,4.95],[-3.2,2.95]],4,.12),'#f6faff',{shade:.1});for(const [x,y] of [[-1.3,2.1],[0,2.1],[1.3,2.1],[-1.2,.7],[1.2,.7],[0,3.3]]){g.box(.62,.62,.06,'#ffcf7a',{x,y,z:1.6});k.bar([x,y-.31,1.64],[x,y+.31,1.64],.025,'#5b3824');k.bar([x-.31,y,1.64],[x+.31,y,1.64],.025,'#5b3824');}k.box(4.5,.12,.5,'#7a4c2e',{y:1.25,z:1.75});for(let i=0;i<10;i++)k.box(.06,.45,.05,'#7a4c2e',{x:-2.1+i*.47,y:1.5,z:1.95});k.box(.5,1.1,.5,'#a5897a',{x:-1.3,y:4.2,z:-.4});k.box(.6,.16,.6,'#fff',{x:-1.3,y:4.8,z:-.4});},
  snowman(k){k.ball(.62,'#fbfdff',{y:.52});k.ball(.44,'#fbfdff',{y:1.32});k.ball(.32,'#fbfdff',{y:1.95});k.add(new T.ConeGeometry(.06,.38,7),'#f0803a',{x:.1,y:1.95,z:.42,rx:Math.PI/2});for(const x of [-.1,.12])k.ball(.04,'#22262b',{x,y:2.05,z:.3});k.cyl(.3,.05,'#2b2f36',{y:2.2});k.cyl(.2,.34,'#2b2f36',{y:2.38});k.add(new T.TorusGeometry(.33,.08,7,16),'#d8433a',{y:1.66,rx:Math.PI/2});k.bar([.4,1.4,0],[1.1,1.9,.1],.03,'#6b4a31');k.bar([-.4,1.4,0],[-1.1,1.75,.1],.03,'#6b4a31');},
  pylon(k){k.lattice([0,0,0],[0,7,0],.6,'#8795a8');k.bar([-1.6,7,0],[1.6,7,0],.1,'#6f7d90',{square:true});for(const x of [-1.5,1.5])k.cyl(.3,.1,'#4f5b6b',{x,y:6.85,rx:Math.PI/2});k.box(1.4,.3,1.2,'#fff',{y:.05});},
  snowrocks(k){for(let i=0;i<4;i++){const r=R(.5,1.2);k.rock(r,'#8296b4',{x:R(-1.8,1.8),y:r*.4,z:R(-.8,.8),top:'#ffffff',shade:.3});}},
  skis(k){k.bar([-1.4,.9,0],[1.4,.9,0],.06,'#8c5a37');for(const x of [-1.3,1.3])k.bar([x,0,.2],[x,.95,0],.06,'#8c5a37');['#d8433a','#2f7fc0','#f0b02e','#3f9a6a'].forEach((c,i)=>{for(const d of [0,.13])k.add(softBox(.1,2.1,.03,.012),c,{x:-.95+i*.6+d,y:1.02,z:.12,rx:-.12});});},
  drift(k){for(let i=0;i<3;i++)k.ball(R(.7,1.5),'#ffffff',{x:(i-1)*1.3,y:-.15,z:R(-.4,.4),sy:.45,shade:.2});},
  /* ---------------- scrapyard ---------------- */
  heap(k){const cs=['#8a4a38','#4f6a78','#a87436','#6a6f72','#7a3c44','#4d7a62','#b0a48c'];for(let i=0;i<16;i++){const t=i/16,y=t*3.3;wreck(k,pick(cs),{x:R(-2.6,2.6)*(1-t*.8),y:y*.8,z:R(-1.2,1)*(1-t),rz:R(-.5,.5),ry:R(-.6,.6)});}for(let i=0;i<8;i++)tyreK(k,R(-3,3),R(0,1.4),R(.6,1.5),R(0,1.5));},
  flood(k,g){k.lattice([0,0,0],[0,8,0],.55,'#5c6274');k.box(2.2,.16,.5,'#4a5060',{y:8.1});for(let i=0;i<4;i++){k.box(.44,.4,.3,'#3a3f4c',{x:-.78+i*.52,y:7.9,z:.25});g.box(.36,.32,.05,'#fff6d8',{x:-.78+i*.52,y:7.9,z:.42});}const c=new T.ConeGeometry(4.2,9,18,1,true);c.translate(0,-4.5,0);k.cones.push({geo:c,x:k.px,y:k.py+7.9,z:k.pz+.5});},
  firebarrel(k,g){k.cyl(.42,1,'#7a4a34',{y:.5,seg:14});for(const y of [.25,.75])k.add(new T.TorusGeometry(.43,.03,6,18),'#4a3026',{y,rx:Math.PI/2});k.fires.push([k.px,k.py+1.05,k.pz]);},
  tyres(k){for(const [x,n] of [[-1.1,4],[0,6],[1.1,3]])for(let i=0;i<n;i++)k.add(new T.TorusGeometry(.38,.17,8,16),'#34353b',{x:x+R(-.06,.06),y:.17+i*.32,rx:Math.PI/2});},
  sheetfence(k){for(let i=0;i<9;i++){const h=R(1.9,2.3);k.box(.74,h,.08,pick(['#7a5a4a','#8a6650','#5f6670','#70505a']),{x:i*.72-2.9,y:h/2,z:(i%2)*.06,rz:R(-.02,.02)});}for(let i=0;i<4;i++)k.bar([i*1.9-2.9,0,-.1],[i*1.9-2.9,2.2,-.1],.06,'#3f3a44');},
  washers(k){for(let i=0;i<4;i++){const x=i%3*1-1,y=i===3?1.05:0;k.box(.85,1,.8,pick(['#b9bec6','#a7adb8','#c8c2b4']),{x,y:y+.5,rz:R(-.06,.06),ry:R(-.3,.3)});k.cyl(.26,.06,'#3d4757',{x,y:y+.45,z:.42,rx:Math.PI/2,seg:16});}},
  scrapcrane(k){k.box(2.6,1.3,2,'#a3552f',{y:1.5});for(const z of [-.8,.8])k.add(profile([[-1.5,.1],[1.5,.1],[1.7,.42],[1.5,.75],[-1.5,.75],[-1.7,.42]],.5,.06),'#2e2f36',{z});k.box(1,1,1,'#8fb0c4',{x:.9,y:2.6,z:.3});k.lattice([.6,2,-.3],[6,8.5,-.3],.5,'#b8653a');k.bar([6,8.4,-.3],[6,5,-.3],.035,'#22242a');for(let i=0;i<4;i++){const a=i*Math.PI/2+.4;k.bar([6,5,-.3],[6+Math.cos(a)*.7,4.5,-.3+Math.sin(a)*.7],.08,'#6a6f78');k.bar([6+Math.cos(a)*.7,4.5,-.3+Math.sin(a)*.7],[6+Math.cos(a)*.35,3.9,-.3+Math.sin(a)*.35],.07,'#6a6f78');}},
  /* ---------------- fairground ---------------- */
  tent(k,g){const [a,b]=pick([['#cf3f4f','#fbe9cc'],['#2f6fb5','#fbe9cc'],['#3d9a82','#fff0d4'],['#a84a92','#ffe6cf']]),n=16,Ra=3,h=2.2;for(let i=0;i<n;i++){const s=new T.CylinderGeometry(Ra,Ra,h,1,1,true,i*Math.PI*2/n,Math.PI*2/n);k.add(s,i%2?a:b,{y:h/2,jitter:.01});const c=new T.CylinderGeometry(.12,Ra*1.12,2.3,1,3,true,i*Math.PI*2/n,Math.PI*2/n),p=c.attributes.position;for(let j=0;j<p.count;j++){const t=(p.getY(j)+1.15)/2.3;p.setY(j,p.getY(j)-.45*Math.sin(t*Math.PI));}c.computeVertexNormals();k.add(c,i%2?a:b,{y:h+1.12,jitter:.01,shade:.1});g.ball(.07,pick(['#ffe79a','#ffb0c0','#a8e8ff']),{x:Math.sin((i+.5)*Math.PI*2/n)*Ra*1.13,y:h-.02,z:Math.cos((i+.5)*Math.PI*2/n)*Ra*1.13,seg:6,seg2:5,shade:0});}k.bar([0,h+2.2,0],[0,h+3.3,0],.04,'#5a3a3a');k.add(profile([[0,0],[.9,-.22],[0,-.45]],.03,.008),'#ffd24a',{y:h+3.25});},
  stall(k,g){const a=pick(['#d8434f','#2f7fb5','#3d9a72','#e08a2e']);k.box(3,1.05,1.4,'#8a5a3a',{y:.52});for(let i=0;i<9;i++)k.box(.3,.98,.06,i%2?a:'#fff0d8',{x:-1.34+i*.335,y:.52,z:.71,r:.01});for(const x of [-1.4,1.4])k.bar([x,1,.6],[x,2.6,.6],.05,'#6a4630');k.box(3,1.5,.1,'#6b3c4a',{y:1.8,z:-.65});for(let i=0;i<10;i++)k.add(softBox(.33,.06,1.7,.02),i%2?a:'#fff0d8',{x:-1.5+i*.333,y:2.65,z:.2,rx:.28});for(let i=0;i<9;i++)g.ball(.065,i%2?'#ffe79a':'#ffc0a0',{x:-1.5+i*.375,y:2.36,z:1.05,seg:6,seg2:5,shade:0});for(let i=0;i<5;i++)k.ball(.2,pick(['#f4b6c8','#ffd24a','#8fd0e8','#c98a5a']),{x:-1+i*.5,y:1.25,z:.2});g.box(1.7,.4,.06,'#ffe08a',{y:3.1,z:.3,shade:0});},
  lampchain(k,g){k.bar([-3,0,0],[-3,3.6,0],.05,'#5a3648');k.bar([3,0,0],[3,3.6,0],.05,'#5a3648');const pts=[];for(let i=0;i<=12;i++){const t=i/12,y=3.55-1.1*4*t*(1-t)*.6;pts.push([-3+6*t,y,0]);g.ball(.075,pick(['#ffe79a','#ffb0c0','#a8e8ff','#c8ffb0']),{x:-3+6*t,y:y-.1,seg:6,seg2:5,shade:0});}k.add(tube(pts,.015,4),'#3a2432');},
  balloons(k){const cs=['#e84a5f','#ffd24a','#4fb0e0','#6fcf7a','#b67ae0'];k.box(.5,.7,.5,'#8a5a3a',{y:.35});for(let i=0;i<7;i++){const x=R(-.8,.8),y=R(2.3,3.5),z=R(-.4,.4);k.bar([0,.7,0],[x,y-.34,z],.01,'#ffffff');k.add(new T.SphereGeometry(.3,12,9),cs[i%5],{x,y,z,sy:1.18,shade:.2});}},
  booth(k,g){k.cyl(.9,1.9,'#fbe4c0',{y:.95,seg:8});for(let i=0;i<8;i+=2){const a=(i+.5)*Math.PI/4;k.box(.64,1.86,.04,'#d8434f',{x:Math.sin(a)*.82,z:Math.cos(a)*.82,y:.95,ry:a,r:.01});}k.add(new T.ConeGeometry(1.35,1.1,8),'#d8434f',{y:2.45});k.ball(.14,'#ffd24a',{y:3.05});g.box(.62,.5,.05,'#ffe7a8',{y:1.25,z:.86,shade:0});},
  hightree(k){leafTree(k,R(4,5.5),['#4f7a42','#5f8a4a','#446b3c']);},
  swings(k,g){k.cyl(.3,4.6,'#c94a5a',{y:2.3,r2:.22});k.cyl(1.9,.5,'#fbe4c0',{y:4.7,r2:1.5,seg:16});for(let i=0;i<16;i++)g.ball(.07,i%2?'#ffe79a':'#ff9fb5',{x:Math.sin(i*.3927)*1.92,y:4.5,z:Math.cos(i*.3927)*1.92,seg:6,seg2:5,shade:0});for(let i=0;i<8;i++){const a=i*Math.PI/4,r=2.9;k.bar([Math.sin(a)*1.7,4.5,Math.cos(a)*1.7],[Math.sin(a)*r,2.3,Math.cos(a)*r],.012,'#e8dcd0');k.box(.34,.08,.3,'#4f8ac0',{x:Math.sin(a)*r,y:2.25,z:Math.cos(a)*r});k.ball(.13,'#f0c8a0',{x:Math.sin(a)*r,y:2.72,z:Math.cos(a)*r,seg:7,seg2:6});k.box(.24,.36,.2,pick(['#e0a13c','#5f9a78','#c9503f','#7c5a8a']),{x:Math.sin(a)*r,y:2.45,z:Math.cos(a)*r});}}
};
function container(k,c,o){k.box(4,1.7,1.7,c,{x:o.x,y:o.y+.86,z:o.z||0,r:.05,jitter:.06});const d=mix(c,'#000000',.22);for(let i=0;i<13;i++)k.box(.09,1.42,1.74,d,{x:o.x-1.8+i*.3,y:o.y+.86,z:o.z||0,r:.02,shade:.1});}
function log(k,x,y,z,r,len){const c=pick(['#8a6440','#7a5636','#95704a']);k.cyl(r,len,c,{x,y,z,rx:Math.PI/2,seg:12});k.cyl(r*.86,len+.02,'#e2c08a',{x,y,z,rx:Math.PI/2,seg:12});k.cyl(r*.45,len+.035,'#cfa368',{x,y,z,rx:Math.PI/2,seg:10});}
function wreck(k,c,o){const g=profile([[-1.3,.1],[1.3,.1],[1.35,.42],[.75,.5],[.4,.88],[-.6,.88],[-.95,.5],[-1.35,.46]],1.1,.07);k.add(g,c,{...o,y:o.y+.1});}
function tyreK(k,x,y,z,a){k.add(new T.TorusGeometry(.32,.14,7,14),'#33343a',{x,y:y+.2,z,rx:a});}

/* what stands where: near row (just behind the track), middle, far; each world repeats as little as possible */
const SETS={
  quarry:{near:['drygrass','cones','boulders','drygrass'],mid:['blocks','excavator','hut','pine','dumper','boulders','screener'],far:['pine','screener','pine','boulders']},
  harbour:{near:['buoys','pallets','harbourlamp','buoys'],mid:['forklift','containers','pallets','containers'],far:['sailboat','tug','portcrane','sailboat']},
  sawmill:{near:['ferns','stump','mushrooms','ferns','fence'],mid:['logpile','fir','tractor','broad','mill','firs'],far:['firs','fir','firs','broad']},
  snow:{near:['drift','snowrocks','skis','drift'],mid:['snowfir','chalet','snowman','snowfirs','snowrocks','pylon'],far:['snowfirs','snowfir','snowfirs','chalet']},
  scrap:{near:['tyres','firebarrel','washers','sheetfence'],mid:['heap','flood','scrapcrane','sheetfence','heap'],far:['heap','scrapcrane','heap','flood']},
  fair:{near:['balloons','lampchain','booth','lampchain'],mid:['stall','tent','swings','stall','hightree'],far:['tent','hightree','swings','tent']}
};

function build(sim,id,L,land,low){
  reseed(sim.level.index*37+11);const k=new Kit(),g=new Kit(),x1=sim.finishX+26;k.cones=[];k.fires=[];
  const put=(name,x,y,z,ry,s)=>{k.px=x;k.py=y;k.pz=z;k.at(x,y,z,ry,s);g.at(x,y,z,ry,s);D[name](k,g);k.end();g.end();};
  const S=SETS[id],o=sim.level.index%5,dry=x=>!land.areas.some(a=>x>a.x0-1.8&&x<a.x1+1.8);
  let n=o;for(let x=-9;x<x1;x+=R(5.5,8.5)){const y=sim.heightAt(x);if(dry(x)&&y!=null){const z=R(-3,-2.5),t=z/BACKZ;put(S.near[n%S.near.length],x,y*(1-.35)+land.B(x)*.35-.05,z,0,1);}n++;}
  n=o*2;for(let x=-12;x<x1;x+=R(7.5,11)){const z=L.sea?-4.9:R(-9,-7.5);if(!L.sea||dry(x))put(S.mid[n%S.mid.length],x,land.height(x,z)-.06,z,L.sea?0:R(-.35,.35),1);n++;}
  n=o;const seaY=land.waters.find(w=>w.open)?.y??0;
  for(let x=-22;x<x1+16;x+=L.sea?R(13,20):R(4.5,7.5)){const z=L.sea?R(-34,-15):R(-20,-12.5),name=S.far[n%S.far.length];if(L.sea&&name==='portcrane'){if(dry(x))put(name,x,land.B(x)-.1,-5,0,1);}else put(name,x,L.sea?seaY+.05:land.height(x,z)-.1,z,R(-.5,.5),L.sea?1.2:1.05);n++;}
  // along the front edge: tufts, stones or planks, so that the cut edge is not a ruler line
  for(const run of sim.runs.filter(r=>!r.skin))for(let x=run[0].x+.4;x<run[run.length-1].x-.3;x+=R(.5,1.5)){
    const y=sim.heightAt(x);if(y==null)continue;k.px=x;
    for(const z of rnd()<.5?[1.74]:[1.74,-1.9]){k.at(x,y-.07,z);
      if(id==='quarry'){if(rnd()<.55)grassTuft(k,pick(['#93a04a','#aab35a','#7f9040']),1.15);else k.rock(R(.07,.17),pick(['#e0bb86','#c4955c']),{y:.03});}
      else if(id==='sawmill')grassTuft(k,pick(['#6f9a38','#86ac48','#5d8a30']),R(1,1.5));
      else if(id==='snow'){k.ball(R(.1,.24),'#ffffff',{y:-.01,sy:.6,sx:1.5,seg:8,seg2:6});if(z>0&&rnd()<.35)k.add(new T.ConeGeometry(.05,R(.3,.8),6),'#cfe6ff',{y:-.35,z:.05,rx:Math.PI});}
      else if(id==='scrap'){if(rnd()<.5)k.box(R(.15,.4),.05,.1,pick(['#9a5a38','#70707a','#58606a']),{rz:R(-.5,.5),y:.03});}
      else if(id==='harbour'){if(z>0&&x-(k.lastBol||-9)>4.2){k.lastBol=x;k.cyl(.13,.34,'#3a4246',{y:.2,z:-.16});k.cyl(.2,.1,'#3a4246',{y:.38,z:-.16});k.add(new T.TorusGeometry(.36,.13,7,16),'#26292c',{y:-.75,z:.16});}}
      else if(z>0&&x-(k.lastBol||-9)>1.5){const c=['#e84a5f','#ffd24a','#4fb0e0','#6fcf7a'][k.cnt=((k.cnt||0)+1)%4];k.lastBol=x;k.add(profile([[-.32,0],[.32,0],[0,-.55]],.03,.008),c,{y:-.16,z:.12});}
    }k.end();
  }
  const group=new T.Group(),mesh=k.mesh(paintMat(),!low);group.add(mesh);if(!g.empty)group.add(g.mesh(glowMat(),false));
  // light cones of the flood lights
  const coneMat=new T.MeshBasicMaterial({color:'#ffe9b8',transparent:true,opacity:.055,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,fog:false});
  for(const c of k.cones){const m=new T.Mesh(c.geo,coneMat);m.position.set(c.x,c.y,c.z);m.rotation.x=-.18;group.add(m);}
  return{group,fires:k.fires};
}
const BACKZ=-6.5;
window.DriveMadDecor={build,container,log,wreck,grassTuft,fir};
})();
