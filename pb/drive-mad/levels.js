/* Stunt-Foerer: six worlds, thirty levels. Every level is one idea, laid out with the pen from core.js (left to right).
 * par = seconds for the time star, measured with the recorded runs in scripts/drivemad/runs.json (see harness.js). */
(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./core.js'));
  else root.DriveMadLevels=factory(root.DriveMadCore);
})(typeof globalThis!=='undefined'?globalThis:this,function(C){
'use strict';
const {V,smooth,grab,release,throwCar}=C;

const WORLDS=[
  {id:'quarry',lb:'Steebroch',en:'Quarry'},
  {id:'harbour',lb:'Hafen',en:'Harbour'},
  {id:'sawmill',lb:'Seeërei',en:'Sawmill'},
  {id:'snow',lb:'Schnéi',en:'Snow'},
  {id:'scrap',lb:'Schrottplaz',en:'Scrapyard'},
  {id:'fair',lb:'Kiermes',en:'Fairground'}
];

const LEVELS=[
/* ---------------- 1 quarry ---------------- */
{lb:'Éischt Gas',en:'First gear',hintLb:'Gas ginn an drop lass!',hintEn:'Step on the gas!',par:12,build(p){
  p.start(10);p.coin(-15,1.1);
  p.bumps(3,5,.55).flat(5);p.pyramid(0,4);p.flat(10).slope(7,-1.6).flat(6).ramp(5,1.1).gap(3,{dh:-.9}).slope(6,-1).flat(4);
  p.crates(0,2,3);p.flat(8).hill(8,1).finish();}},
{lb:'Iwwer d\'Lach',en:'Mind the gap',hintLb:'Mat Schwong iwwer d\'Lächer.',hintEn:'Take a run-up for the gaps.',par:11,build(p){
  p.start(10).boost(6).ramp(6,1.7).gap(6.5,{dh:-1}).slope(9,-1.6).flat(6).boost(5).ramp(6,2.2);
  p.coin(8.2,-.1);
  p.gap(9.5,{dh:-1.2}).slope(10,-2.2).flat(5).bumps(2,4.5,.5).finish();}},
{lb:'D\'Wipp',en:'See-saw',hintLb:'Se kippt, soubal s du iwwer d\'Mëtt bass.',hintEn:'It tips once you pass the middle.',par:10,build(p){
  p.start(12).seesaw(8.5,1.5);p.flat(5);p.barrels(0,4,1);p.flat(8).slope(8,2.2).flat(3);
  p.seesaw(9,1.2,{over:true});p.gap(8.9,{depth:4});
  p.flat(4);p.coin(1.5,4.1);p.slope(9,-2.4).flat(6).finish();}},
{lb:'D\'Lafbänner',en:'Conveyors',hintLb:'D\'Bänner dréie mat dir oder géint dech.',hintEn:'Belts pull with you or against you.',par:10,build(p){
  p.start(10).belt(9,-5).flat(4).belt(9,-4,{dh:2.6}).flat(5);p.belt(7,9).ramp(4,.9);p.coin(3.6,3.1);p.gap(7.5,{dh:-1.6,depth:4}).slope(7,-1.2).flat(3);
  p.belt(8,-6,{over:true,depth:3.6}).flat(3).finish();}},
{lb:'De Fielsbrach',en:'Rockfall',hintLb:'Net stoe bleiwen, hannert dir kënnt eppes!',hintEn:'Do not stop. Something is coming!',par:15,build(p){
  p.start(14);p.boulder(-15,1.7,{speed:8.5,dy:2.5});
  p.flat(2).slope(14,-3.4).bumps(3,5,.6).slope(12,-3).flat(4);p.pyramid(0,3,.8,{kind:'rock'});p.flat(7).ramp(5,1).gap(5,{dh:-.8}).slope(12,-3).bumps(2,6,.8);
  p.flat(4).ramp(5,1.5);p.coin(4.2,3.4);p.gap(8,{dh:-1.4,depth:5}).slope(8,-1.6).flat(6).finish();}},
/* ---------------- 2 harbour ---------------- */
{lb:'Pontonen',en:'Pontoons',hintLb:'Si schwammen. Fuer iwwer, ier se kippen.',hintEn:'They float. Cross before they tip.',par:11,build(p){
  p.start(10).slope(5,-.6).flat(2);p.pontoon(5.4,{off:.5});p.pontoon(5.4,{off:6.6});p.pontoon(5.4,{off:12.7});p.gap(18.6,{depth:1.5});
  p.flat(7).ramp(4,.8);p.pontoon(7,{off:8,low:.7});p.coin(4.5,3);p.gap(15.8,{dh:-.8,depth:1.5}).flat(8).finish();}},
{lb:'Um Hoken',en:'On the hook',hintLb:'Waart, bis de Container bei dir ass.',hintEn:'Wait until the container swings to you.',par:23,build(p){
  p.start(12).flat(2);p.hook(6.5,7,9,{swing:.36,period:6,phase:.5,y:-.1});p.gap(14,{depth:3});
  p.flat(9).slope(6,1.2).flat(2).ramp(3,.6);p.hook(6.5,7.6,8,{swing:.42,period:5,y:-.5,skin:1});p.coin(5,2.6);p.gap(15.2,{depth:4});p.flat(8).finish();}},
{lb:'D\'Klappbréck',en:'Drawbridge',hintLb:'Op ass se eng Ramp. Zou ass se eng Bréck.',hintEn:'Open it is a ramp, closed it is a bridge.',par:15,build(p){
  p.start(14);bascule(p,7,.62,6.4,.1);p.flat(12);p.barrels(0,3,1.1);p.flat(9);bascule(p,7.5,.8,5.6,.45);p.coin(-7.5,6.3);p.flat(8).slope(6,-1).finish();}},
{lb:'D\'Fär schaukelt',en:'Rocking ferry',hintLb:'D\'Deck kippt hin an hier, d\'Fässer rullen.',hintEn:'The deck rocks, the barrels roll.',par:13,build(p){
  p.start(12);const x=p.x+12.6,y=p.y-.15;
  p.mover('ferry',23.4,1.2,t=>({x,y,a:.15*Math.sin(t*1.15)}),{});
  for(let i=0;i<4;i++)p.ball('barrel',9+i*2.6,.3,.45,{density:.5,drag:.1});
  p.gap(25.2,{depth:2.6});p.flat(7).ramp(4.5,1.1);p.coin(3.2,2.9);p.gap(5.6,{dh:-.6,depth:3.4}).slope(6,-.8).flat(5).finish();}},
{lb:'Mam Lift erop',en:'Going up',hintLb:'Op d\'Containeren an uewe weidersprangen.',hintEn:'Ride up, drive across, leap off.',par:17,build(p){
  p.start(12);p.lift(6,0,5.2,{off:.3,move:2.4,wait:1.4,phase:.42,kind:'lift',mast:true});p.gap(6.6,{dh:5.2,depth:7.4});
  p.deco('stack',0,{w:13,h:5.2});p.flat(13);p.gap(3.4,{dh:-.4,depth:7});p.deco('stack',0,{w:9,h:4.8});p.flat(9);
  p.gap(3,{dh:-.4,depth:7});p.deco('stack',0,{w:8,h:4.4,ramp:[4,4,.8]});p.flat(4).ramp(4,.8);p.coin(8.4,-1.6);
  p.gap(9.5,{dh:-4,depth:3.6}).slope(9,-2).flat(6).finish();}},
/* ---------------- 3 sawmill ---------------- */
{lb:'D\'Hängebréck',en:'Rope bridge',hintLb:'D\'Briet falen hannert dir erof. Weiderfueren!',hintEn:'The boards drop behind you. Keep going!',par:11,build(p){
  p.start(12).bridge(16,{sag:1.1,depth:6}).flat(6).slope(5,1).flat(2);p.bridge(19,{sag:1.6,breakAfter:.9,depth:7}).flat(5).ramp(4,.8);p.coin(4.3,-.3);p.gap(5,{dh:-.6,depth:5}).slope(6,-.8).finish();}},
{lb:'Stämm an der Kaul',en:'Log pit',hintLb:'D\'Stämm dréie sech ënner dir. Hal de Gas dran.',hintEn:'The logs spin under you. Keep the power on.',par:12,build(p){
  p.start(12).step(-.98);for(let i=0;i<7;i++)p.ball('log',.55+i*1.05,0,.5,{density:.7,drag:.3});p.flat(7.45).step(.98).flat(6).slope(6,1.4).flat(4).step(-1.9);
  for(let i=0;i<10;i++)p.ball('log',.55+i*1.04,0,.5,{density:.7,drag:.2});for(let i=0;i<9;i++)p.ball('log',1.07+i*1.04,.9,.5,{density:.7,drag:.2});
  p.coin(5.3,4.4);p.flat(10.5).step(1.9).flat(5).slope(6,-1).flat(2).ramp(4,1).gap(6.4,{dh:-.4,depth:3}).flat(6).ramp(2.6,.5).gap(4,{dh:-.4,depth:3}).slope(6,-1.3).finish();}},
{lb:'D\'Kreesseeën',en:'Circular saws',hintLb:'Kucken, waarden, duerch. Eng no där anerer.',hintEn:'Look, wait, go. One after the other.',par:22,build(p){
  p.start(14);p.saw(3,{period:3.2,phase:.2});p.flat(9);p.saw(3,{period:2.8,phase:.5});p.flat(10);p.saw(2.5,{period:3,phase:0});p.saw(8.5,{period:3,phase:.5});p.flat(14).ramp(4,.7).gap(4,{dh:-.5}).flat(7);
  p.saw(4,{still:true,up:.45,r:1});p.coin(4,2.9);p.step(0).ramp(2.6,.95).flat(.4);p.gap(2.6,{depth:2}).flat(.4).line(2.6,-.95).flat(5).finish();}},
{lb:'De Katapult',en:'Catapult',hintLb:'Op d\'Wipp fueren a gedëlleg sinn.',hintEn:'Drive on the see-saw and be patient.',par:17,build(p){
  p.start(13);catapult(p,8,1.1,{up:13.4,fwd:6.2});p.flat(1);p.step(4.6).flat(9).slope(5,-1).flat(5);p.coin(8.4,7.6);catapult(p,8,1.1,{up:13.4,fwd:6.2});p.flat(1.4);p.step(3.8).flat(7).slope(8,-3.4).flat(3).finish();}},
{lb:'D\'Waasserrad',en:'Water wheels',hintLb:'Eent hëlleft dir, eent dréit géint dech.',hintEn:'One helps you, one turns against you.',fluid:'water',par:11,build(p){
  p.start(13).drum(3.4,11,1.3,{kind:'waterwheel',rise:.45,drop:.3}).flat(6).slope(5,.8).flat(3);p.drum(3.8,12,-2,{kind:'waterwheel',rise:.5,drop:.3});p.flat(5).ramp(3.4,.7);p.coin(3.1,2.9);p.drum(2.9,10,2.4,{kind:'waterwheel',rise:.2,drop:1,dh:-.4});p.flat(6);p.saw(3,{period:3.2,phase:.3});p.flat(9).ramp(4,1.1).gap(7,{dh:-.5,depth:3}).flat(3);p.drum(3.4,11,1.6,{kind:'waterwheel',rise:.45,drop:.3});p.flat(5).finish();}},
/* ---------------- 4 snow ---------------- */
{lb:'Spigelglat',en:'Black ice',hintLb:'Schwong huelen: um Äis gräifen d\'Rieder kaum.',hintEn:'Get a run-up. Tyres hardly grip on ice.',par:15,friction:.16,build(p){
  p.start(16).slope(9,-2.2).flat(4).slope(9,2).flat(2);p.press(4,{period:3.2,phase:.2});p.flat(8).slope(12,-3.4).bumps(2,5,.5).slope(9,3.6);p.coin(1.2,2.9);p.flat(5);p.pyramid(0,3,.8,{kind:'iceblock'});p.flat(6).slope(9,-2).ramp(4,.7).gap(5,{dh:-.4}).hill(5,.7).flat(1).ramp(3,.6).gap(4.4,{dh:-.4}).slope(7,-1.4).finish();}},
{lb:'De Schanzesprong',en:'Ski jump',hintLb:'Gas bis un de Rand, dann d\'Auto riicht halen.',hintEn:'Full throttle to the lip, then keep it level.',par:14,friction:.55,build(p){
  p.start(9).slope(6,1).flat(3).line(2,-.4).line(20,-10).slope(5,-1).ramp(4,.9);p.coin(13,2);p.gap(20,{dh:-7,depth:9}).line(16,-7.6).slope(8,-1.6).flat(3).ramp(4.4,2).gap(11,{dh:-1,depth:4}).slope(8,-1.6).finish();}},
{lb:'D\'Gondelen',en:'Gondolas',hintLb:'Vu Gondel zu Gondel an d\'Luucht.',hintEn:'From gondola to gondola, up the hill.',par:26,friction:.6,build(p){
  p.start(13);p.deco('ropeway',0,{dx:27,dy:6.4});
  p.lift(6.6,1.6,2,{off:.3,move:2.2,wait:1.3,kind:'gondola'});
  p.lift(6.6,1.6,1.9,{off:9.2,y0:2,move:2.2,wait:1.3,phase:.5,kind:'gondola'});
  p.lift(6.6,.9,2.5,{off:18.2,y0:3.9,move:2.2,wait:1.3,kind:'gondola'});p.coin(18.3,6.2);
  p.gap(26.4,{dh:6.4,depth:9});p.flat(8).slope(12,-3.6).flat(3).ramp(4,1).gap(6,{dh:-1}).slope(8,-2).finish();}},
{lb:'De Schnéiball',en:'Snowball',hintLb:'Dréck de Ball an d\'Lach, da fuer driwwer.',hintEn:'Push the ball into the hole, then drive over it.',par:16,friction:.5,build(p){
  p.start(9);p.ball('snowball',2,0,1.25,{density:.5,drag:.5,friction:.5});p.flat(13).step(-2.5).flat(2.62).step(2.5).flat(8).slope(8,-2);
  p.ball('snowball',2,0,1.25,{density:.5,drag:.5});p.ball('snowball',5.4,0,1.25,{density:.5,drag:.5});p.flat(16).step(-2.5).flat(5.2).step(2.5);p.coin(-2.6,2.1);p.flat(8).slope(6,-1).finish();}},
{lb:'Dënnt Äis',en:'Thin ice',hintLb:'Et brécht, soubal s du drop bass.',hintEn:'It breaks as soon as you touch it.',par:12,friction:.5,fluid:'icewater',build(p){
  p.start(12).plates(12,6,{depth:2.2,breakAfter:.2}).flat(5).ramp(3.5,.6);p.coin(2.6,2.9);p.gap(2.4,{dh:.2,depth:2.6}).plates(9,3,{depth:3,rise:.1}).flat(4).slope(5,-1.2).flat(3);
  p.plates(6,3,{depth:2.4,breakAfter:.2}).flat(2.5).ramp(3,.7).gap(5,{dh:-.3,depth:2.4}).plates(10,5,{depth:2.4,rise:.12,breakAfter:.2}).flat(4).ramp(3,.6).gap(5.5,{dh:-.4,depth:2.4}).flat(6).finish();}},
/* ---------------- 5 scrapyard ---------------- */
{lb:'D\'Stolkugelen',en:'Wrecking balls',hintLb:'Fuer hannert der Kugel duerch.',hintEn:'Slip through behind the ball.',par:10,build(p){
  p.start(14);p.wreck(3,5.4,{period:3.4});p.flat(10);p.wreck(3,5.4,{period:2.8,phase:.4});p.flat(8).slope(5,1.2).flat(3);p.wreck(3.4,5,{period:2.5,phase:.1,r:1});p.coin(3.4,1.4);p.flat(8).slope(5,-1.2);p.crates(0,3,3,.8,{kind:'scrapcube'});p.flat(8).finish();}},
{lb:'D\'Press',en:'The press',hintLb:'Tëscht de Pressen ass Plaz. Setz de Gas gutt.',hintEn:'There is room between the presses.',par:11,build(p){
  p.start(14);p.press(2,{period:3});p.flat(8);p.press(2,{period:2.6,phase:.3});p.flat(8);p.press(1.6,{period:3.4,phase:0});p.press(6.8,{period:3.4,phase:.42});p.flat(11).ramp(4,.8);p.coin(3,2.8);p.gap(5,{kind:'fire',dh:-.6}).flat(6);p.press(1,{period:2,phase:.5,w:2.6});p.flat(6).finish();}},
{lb:'De Magnéit',en:'The magnet',hintLb:'Um Magnéit: Gas = lassloossen.',hintEn:'On the magnet: gas lets go.',par:23,build(p){
  p.start(13);magnet(p,3,17,5);p.flat(7);p.step(3.4).flat(3).step(-3.4);p.coin(-1.5,4.7);p.flat(.5);p.gap(5,{kind:'fire',depth:2});p.flat(10);p.crates(0,2,3,.9,{kind:'scrapcube'});p.flat(8).slope(6,1).flat(3);
  magnet(p,3,15.5,4.6);p.flat(5);p.gap(11,{kind:'fire',depth:2.4});p.flat(8).finish();}},
{lb:'Den Autosbierg',en:'Wreck mountain',hintLb:'Iwwer d\'Wracken klammen, d\'Nues erof.',hintEn:'Climb the wrecks and keep the nose down.',par:16,build(p){
  p.start(12);p.line(4.5,1.5).flat(.6).step(-1.5);for(let i=0;i<4;i++)p.box('wreckcar',1.95+i*3.72,0,3.6,1.1,{density:.7,skin:i});for(let i=0;i<3;i++)p.box('wreckcar',3.8+i*3.72,1.12,3.4,1,{density:.35,skin:(i+2)%4});
  p.flat(15.2).step(.6);p.tramp(3,9.5,{kind:'tyres',push:.4});p.flat(1);p.step(2.4).flat(9).ramp(3,.6).gap(4,{kind:'fire',dh:-2.2,depth:4}).flat(5);
  for(let i=0;i<7;i++)p.ball('tyre',i*1.02,0,.5,{density:.35,bounce:.5});for(let i=0;i<4;i++)p.ball('tyre',1.5+i*1.02,.95,.5,{density:.35,bounce:.5});p.coin(3.5,3.4);p.flat(12).finish();}},
{lb:'De Schredder',en:'The shredder',hintLb:'D\'Walze schaffe géint dech. Looss net no!',hintEn:'The rollers fight you. Do not let up!',par:12,build(p){
  p.start(14);rollers(p,5,3.2);p.flat(8).slope(5,1.2).flat(3);rollers(p,7,3.8);p.press(4.4,{period:2.8,phase:.3});p.press(9.6,{period:2.8,phase:.75});p.flat(14).slope(4,-.8).flat(3);p.coin(5.6,2.7);rollers(p,4,-4);p.ramp(3.4,.8).gap(8,{kind:'fire',dh:-.6}).flat(6).finish();}},
/* ---------------- 6 fairground ---------------- */
{lb:'De Looping',en:'The loop',hintLb:'Mat vollem Gas eran an um Gas bleiwen.',hintEn:'Full throttle in, and stay on it.',par:15,build(p){
  p.start(8).boost(8,110).flat(3).loop(3.2).flat(12).bumps(2,5,.6).flat(3).boost(8,130).flat(3).loop(4.1);p.coin(0,5.2);p.flat(10).ramp(4,1).gap(6,{dh:-1}).slope(6,-.8).finish();}},
{lb:'D\'Riserad',en:'Ferris wheel',hintLb:'Eng Gondel huelen an uewen erausfueren.',hintEn:'Catch a cabin and get off higher up.',par:20,build(p){
  p.start(13);ferris(p,6.2,8,.34);p.gap(18.6,{dh:3.4,depth:7});p.coin(-9.3,8.1);p.flat(8).slope(9,-3).flat(4).ramp(4,1).gap(6,{dh:-.8}).slope(6,-1).finish();}},
{lb:'D\'Sprangschlass',en:'Bouncy castle',hintLb:'An der Loft d\'Auto riicht halen.',hintEn:'Keep the car level in the air.',par:13,build(p){
  p.start(12).boost(4,60);p.tramp(5,10);p.gap(4,{depth:3});p.tramp(5,10.5);p.gap(4.5,{dh:1.4,depth:5});p.tramp(5,11);p.coin(7,5.6);p.step(3).flat(8).slope(7,-3).flat(4);p.tramp(4,12.5,{push:.5});p.flat(.5);p.step(4.2).flat(6).slope(9,-4.6).finish();}},
{lb:'D\'Pirateschëff',en:'Pirate ship',hintLb:'Eran, matschaukelen, op der anerer Säit eraus.',hintEn:'Get in, swing along, get off on the far side.',par:14,build(p){
  p.start(13);ship(p,8.4,.42,5.4,.25);p.flat(9).slope(5,1).flat(3);p.rotor(4.5,4.6,3.5,3,-.95);p.flat(12);p.coin(-7.5,1.2);p.ramp(4,.7).gap(5,{dh:-.7}).slope(6,-1).finish();}},
{lb:'D\'Kanoun',en:'The cannon',hintLb:'An der Kanoun: lassloossen, zilen, Gas!',hintEn:'In the cannon: let go, aim, gas!',par:16,build(p){
  p.start(10).boost(6,120).loop(3.2).flat(10);p.tramp(4,10.5,{push:.6});p.flat(.5);p.step(3).flat(8);p.seesaw(8,1,{over:true});p.gap(7.9,{depth:5});p.flat(8);
  cannon(p,4,{lo:.25,hi:1.15,period:3.2,speed:21});p.flat(6);p.gap(16,{dh:-1,depth:6});p.deco('firework',4);p.coin(-4,9.4);p.flat(14).slope(8,-1.4).finish();}}
];

/* ---- machines used by only one or two levels ---- */
function bascule(p,leaf,open,period,phase){
  const x0=p.x,y=p.y,f=t=>{const u=((t/period+phase)%1+1)%1;return open*(u<.35?0:u<.5?smooth((u-.35)/.15):u<.85?1:1-smooth((u-.85)/.15));};
  for(const s of [1,-1]){
    const x=s>0?x0:x0+2*leaf+.2;
    p.mover('leaf',leaf,.3,t=>({x,y,a:s*f(t)}),{dir:s,ground:y,fixtures:[{shape:new C.PL.Box(leaf/2,.15,V(s*leaf/2,-.15),0),friction:1.1}]});
  }
  p.gap(2*leaf+.2,{depth:3});
}
function catapult(p,len,h,o){
  const x0=p.x;p.seesaw(len,h,{spring:16,skin:'cat'});const s=propOf(p),hx=x0+len*.97-.9,y=p.y;
  const w=p.mover('weight',1.5,1.5,t=>({x:hx,y:y+8.5-Math.min(7.2,t*t*9)}),{fixtures:[{shape:new C.PL.Box(.75,.75,V(0,-.1),0),friction:.5}],top:y+8.5});w.t0=1e9;w.shut=true;
  const tick=w.tick;w.tick=dt=>{if(w.t0<1e8)tick(dt);};
  p.sim.zones.push({x0:x0-.2,x1:x0+len*.42,y0:y-.5,y1:y+3,done:false,fn(sim,z){
    const v=sim.car.body.getLinearVelocity();if(Math.abs(v.x)>2.2)return false;
    w.t0=sim.t;sim.emit('clack',{x:hx,y:y+8});
    p.sim.zones.push({x0:x0-1,x1:x0+len*.55,y0:y-1,y1:y+4,done:false,fn(sm){if(sm.t-w.t0<.86)return false;
      const c=sm.car;for(const b of [c.body,...c.wheels.map(q=>q.body)])b.setLinearVelocity(V(o.fwd,o.up));c.body.setAngularVelocity(-.35);sm.emit('launch',c.body.getPosition());return true;}});
    return true;}});
  return s;
}
function propOf(p){return p.sim.props[p.sim.props.length-1];}
function magnet(p,dx,run,up){
  const x0=p.x+dx,y=p.y+4.6,f=t=>{const k=t<.5?0:smooth((t-.5)/1.4),m=t<1.6?0:smooth((t-1.6)/(run/4.2)),e=t-1.6-run/4.2;return{x:x0+run*m,y:y-2.5*(1-smooth(t/.01)*1)+(up-2.1)*k-(e>0?smooth(e/1.2)*(up-2.3):0)};};
  const end=1.6+run/4.2+1.4,g=p.mover('magnet',2,.5,t=>t<0?{x:x0,y:y-2.5}:f(t),{run,x0,top:y+up-1.4,fixtures:[{shape:new C.PL.Box(1,.2,V(0,.3),0),friction:.5}]});
  const tick=g.tick;g.t0=1e9;g.tick=dt=>{if(g.t0<1e8&&!g.done)tick(dt);else g.body.setLinearVelocity(V(0,0));};
  p.sim.zones.push({x0:x0-.7,x1:x0+.9,y0:p.y-.5,y1:p.y+3,done:false,fn(sim){
    grab(sim,g);g.free=false;sim.emit('clack',{x:x0,y});
    p.sim.zones.push({x0:-1e9,x1:1e9,y0:-1e9,y1:1e9,done:false,fn(sm){if(sm.held!==g)return true;if(!sm.input.gas)g.free=true;
      if((g.free&&sm.input.gas&&sm.t-g.t0>1.2)||sm.t-g.t0>end){g.done=true;release(sm);sm.emit('clack',sm.car.body.getPosition());return true;}return false;}});
    return true;}});
}
function rollers(p,n,w){
  const r=.62,pitch=1.5,x0=p.x+.85,y=p.y-r+.04;
  for(let i=0;i<n;i++){const x=x0+i*pitch,fx=[{shape:new C.PL.Circle(r-.06),friction:1.3}];for(let k=0;k<3;k++)fx.push({shape:new C.PL.Box(r,.1,V(0,0),k*Math.PI/3),friction:1.3});p.mover('roller',0,0,t=>({x,y,a:w*t+i}),{r,fixtures:fx});}
  p.gap((n-1)*pitch+1.7,{depth:3.2,kind:'fire'});
}
function ferris(p,R,n,w){
  const cx=p.x+9.3,cy=p.y+R*.62,len=4;
  for(let i=0;i<n;i++)p.mover('cabin',len,.3,t=>{const a=Math.PI*2*i/n-w*t+Math.PI;return{x:cx+Math.cos(a)*R,y:cy+Math.sin(a)*R};},{i,cx,cy,R,n});
  p.deco('ferris',9.3,{cy,R,n,w});
}
function ship(p,L,swing,period,phase){
  const W=9.6,cx=p.x+W/2+.6,cy=p.y+L-1.45,half=Math.asin(W/2/L),pts=[];
  for(let i=0;i<=12;i++){const a=-half+2*half*i/12;pts.push(V(Math.sin(a)*L,-Math.cos(a)*L));}
  const fx=[];for(let i=0;i<12;i++){const a=pts[i],b=pts[i+1];fx.push({shape:new C.PL.Polygon([a,b,V(b.x*1.05,b.y*1.05),V(a.x*1.05,a.y*1.05)]),friction:1.1});}
  p.mover('ship',0,0,t=>({x:cx,y:cy,a:swing*Math.sin((t/period+phase)*Math.PI*2)}),{fixtures:fx,L,half,ground:p.y});
  p.gap(W+1.2,{depth:4.5});
}
function cannon(p,dx,o){
  const x=p.x+dx,y=p.y+1.5,ang=t=>{const u=(t/o.period)%1;return o.lo+(o.hi-o.lo)*(.5-.5*Math.cos(u*Math.PI*2));};
  const g=p.mover('cannon',0,0,t=>({x,y,a:t<=0?.12:ang(t)}),{ground:p.y,fixtures:[{shape:new C.PL.Box(.01,.01,V(0,-1),0),isSensor:true}]});
  const tick=g.tick;g.t0=1e9;g.tick=dt=>{if(g.t0<1e8&&!g.done)tick(dt);else g.body.setAngularVelocity(0);};
  p.sim.zones.push({x0:x-1.2,x1:x+1,y0:p.y-.5,y1:p.y+3,done:false,fn(sim){
    grab(sim,g,{hide:true});g.free=false;sim.emit('clack',{x,y});
    p.sim.zones.push({x0:-1e9,x1:1e9,y0:-1e9,y1:1e9,done:false,fn(sm){
      const a=g.body.getAngle();throwCar(sm,x,y,a,0);if(!sm.input.gas)g.free=true;
      if(g.free&&sm.input.gas&&sm.t-g.t0>.5){g.done=true;release(sm);throwCar(sm,x+Math.cos(a)*2.6,y+Math.sin(a)*2.6,a,o.speed);sm.emit('fire',{x:x+Math.cos(a)*3,y:y+Math.sin(a)*3},{a});return true;}return false;}});
    return true;}});
}
LEVELS.forEach((level,i)=>{level.index=i;level.world=Math.floor(i/5);if(level.world===1)level.fluid='water';});
return{WORLDS,LEVELS};
});
