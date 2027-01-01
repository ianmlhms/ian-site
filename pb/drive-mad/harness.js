/* Proof that every level can be done with the first car (node only, the page never loads this).
 *   node pb/drive-mad/harness.js                 replays the recorded runs (finish, time star, coin star) and lets clumsy players
 *                                                try levels 1-3; fails when a level, a star or a clumsy player does not make it
 *   node pb/drive-mad/harness.js solve [3 7 ..]  looks for runs again after a change of physics or levels and records them
 * A run is the list of pressed keys per step, so the page can replay exactly the same one (?dmTest=1, __driveMad.replay). */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const C=require('./core.js'),{LEVELS}=require('./levels.js');
const FILE=path.join(__dirname,'../../scripts/drivemad/runs.json');
const CHUNK=2.5,LIMIT=60*75;
const bits=i=>(i.gas?1:0)|(i.brake?2:0)|(i.back?4:0)|(i.fwd?8:0),keys=b=>({gas:!!(b&1),brake:!!(b&2),back:!!(b&4),fwd:!!(b&8)});
const pack=list=>{const out=[];for(const b of list){const l=out[out.length-1];if(l&&l[0]===b)l[1]++;else out.push([b,1]);}return out.map(([b,n])=>b.toString(16)+n).join(' ');};
const unpack=text=>text.split(' ').flatMap(q=>Array(+q.slice(1)).fill(parseInt(q[0],16)));
function rng(seed){let s=seed>>>0;return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

/* the searching player: a wanted speed, a pause and a nose angle per 2.5 m of track */
function bot(sim,g){
  const mem={k:null,at:0};
  return()=>{
    const b=sim.car.body,c=b.getPosition(),v=b.getLinearVelocity(),f=b.getWorldVector(C.V(1,0)),speed=v.x*f.x+v.y*f.y,a=b.getAngle(),av=b.getAngularVelocity();
    const k=Math.floor((c.x+14)/CHUNK);
    if(sim.held){const t=sim.t-sim.heldAt;return{gas:t>.35&&t>(g.h[k]??g.h0)};}
    if(mem.k==null||k>mem.k){mem.k=k;if(g.w[k]){mem.hold=sim.t+Math.abs(g.w[k]);mem.dir=Math.sign(g.w[k]);}}
    const grounded=sim.car.wheels[0].ground||sim.car.wheels[1].ground,out={};
    if(mem.hold>sim.t&&grounded){if(mem.dir<0)return{brake:true};if(Math.abs(speed)<.4)return{};return speed>0?{brake:true}:{gas:true};}
    const want=g.v[k]??99;
    if(grounded){out.gas=speed<want;out.brake=speed>want+1.5;if(!sim.inLoop){if(a+av*.2>.95)out.fwd=true;else if(a+av*.2<-.95)out.back=true;}}
    else{
      const x1=c.x+v.x*.45,h0=sim.heightAt(x1),h1=sim.heightAt(x1+1.5);let to=h0!=null&&h1!=null&&Math.abs(h1-h0)<2?Math.atan2(h1-h0,1.5):0;
      to+=g.a[k]||0;const e=a+av*.28-to;if(e>.09)out.fwd=true;else if(e<-.09)out.back=true;out.gas=!!(g.g[k]);
    }
    return out;
  };
}
function play(level,make,car){
  const sim=C.createSim(level,car),next=make(sim),list=[];let far=-99,farAt=0,near=99,nearX=0,lastX=0;
  while(sim.state!=='dead'&&sim.state!=='won'&&list.length<LIMIT){
    const input=next(list.length);if(!input)break;
    list.push(bits(input));sim.step(input);
    const c=sim.car.body.getPosition();lastX=c.x;if(c.x>far+.3){far=c.x;farAt=sim.ticks;}
    if(sim.coin&&!sim.coin.taken){const d=Math.hypot(c.x-sim.coin.x,c.y+.4-sim.coin.y);if(d<near){near=d;nearX=c.x;}}
    if(sim.ticks-farAt>60*9)break;
  }
  return{won:sim.state==='won',coin:!!sim.coin?.taken,ticks:sim.ticks,far,lastX,near,nearX,list,why:sim.reason||sim.state,coinX:sim.coin?.x??0};
}
const replay=(level,text,car)=>{const list=unpack(text);return play(level,()=>i=>i<list.length?keys(list[i]):null,car);};

const SPEEDS=[1.5,3,4.5,6,7.5,9,10.5,12,13.5,99,99];
function mutate(g,at,r){
  const n={v:{...g.v},w:{...g.w},a:{...g.a},g:{...g.g},h:{...g.h},h0:g.h0},k0=Math.floor((at+14)/CHUNK),near=()=>k0+1-Math.floor(Math.pow(r(),1.6)*11);
  for(let i=0,m=1+Math.floor(r()*3);i<m;i++){
    const k=near(),q=r();
    if(q<.42){const s=SPEEDS[Math.floor(r()*SPEEDS.length)];for(let j=0,l=1+Math.floor(r()*4);j<l;j++)n.v[k+j]=s;}
    else if(q<.66){if(r()<.3)delete n.w[k];else n.w[k]=r()<(at===0?.7:.12)?-(.3+r()*2):.1+r()*3.6;}
    else if(q<.82){const a=(r()-.5)*1.5;for(let j=0;j<4;j++)n.a[k+j]=a;}
    else if(q<.9){const on=r()<.5;for(let j=0;j<3;j++)n.g[k+j]=on;}
    else{n.h0=.4+r()*6;if(r()<.5)for(let j=0;j<8;j++)n.h[k+j]=.4+r()*6;}
  }
  return n;
}
/* goal: 'win', 'fast' or 'coin' */
function search(level,goal,{seed=1,from=null,budget=25000,car}={}){
  const r=rng(seed*7919+level.index*31),t0=Date.now();
  const value=q=>{
    if(goal==='fast')return q.won?1e6-q.ticks:q.far;
    if(goal==='coin')return q.coin?(q.won?2e6-q.ticks:1e6+q.far):-q.near*10+(q.near<6?0:Math.min(q.far,q.coinX))*.5;
    return q.won?1e6:q.far;
  };
  let g=from||{v:{},w:{},a:{},g:{},h:{},h0:1.2},best=play(level,s=>bot(s,g),car),bv=value(best),n=1,stale=0;
  while(Date.now()-t0<budget){
    if(goal==='win'&&best.won||goal==='coin'&&best.coin&&best.won)break;
    const at=goal==='fast'?r()*best.far:goal==='coin'&&!best.coin?(best.coinX<0?0:best.coinX-r()*6):best.won?r()*best.far:Math.min(best.far,best.lastX+6);
    const m=mutate(g,at+(stale>60?-r()*20:0),r),q=play(level,s=>bot(s,m),car),qv=value(q);n++;
    if(qv>bv-(stale>150?1.5:0)){if(qv>bv+.5)stale=0;g=m;best=q;bv=qv;}else stale++;
  }
  return{...best,g,n,ms:Date.now()-t0};
}

/* a clumsy new player: reacts late, lets go for no reason, sometimes brakes, hardly uses the nose */
function clumsy(sim,seed){
  const r=rng(seed);let until=0,now={gas:true};
  return i=>{
    if(i>=until){const q=r();now=q<.8?{gas:true}:q<.93?{}:{brake:true};until=i+Math.round(now.gas?25+r()*110:6+r()*22);}
    const a=sim.car.body.getAngle(),air=!sim.car.wheels[0].ground&&!sim.car.wheels[1].ground;
    return air&&Math.abs(a)>.5&&r()<.5?{...now,fwd:a>0,back:a<0}:now;
  };
}
module.exports={bot,play,replay,search,clumsy,unpack,pack,keys,FILE};
if(require.main===module)main();
function main(){

const runs=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):{};
if(process.argv[2]==='solve'){
  const pick=process.argv.slice(3).filter(a=>/^\d+$/.test(a)).map(Number),budget=1000*(+(process.env.SECONDS||25));
  for(const level of LEVELS.filter(l=>!pick.length||pick.includes(l.index+1))){
    const win=search(level,'win',{budget}),fast=win.won?search(level,'fast',{from:win.g,budget:budget/2}):win,coin=search(level,'coin',{from:fast.g,budget});
    const s=q=>(q.ticks/60).toFixed(1);
    console.log(`${level.index+1} ${level.en}: ${win.won?'finish '+s(fast)+' s':'NO FINISH, '+win.why+' at '+win.far.toFixed(1)} (${win.n} tries) | coin ${coin.coin&&coin.won?s(coin)+' s':'NO, nearest '+coin.near.toFixed(1)+' at '+coin.nearX.toFixed(1)+' / won '+coin.won} (${coin.n} tries)`);
    const entry={};if(fast.won)entry.fast=pack(fast.list);if(coin.coin&&coin.won)entry.coin=pack(coin.list);
    const now=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):{};now[level.index+1]=entry;fs.writeFileSync(FILE,JSON.stringify(now,null,1)+'\n');
  }
}else{
  const bad=[];
  console.log('level | finish | time star | coin run');
  LEVELS.forEach((level,i)=>{
    const e=runs[i+1]||{},fast=e.fast?replay(level,e.fast):{},coin=e.coin?replay(level,e.coin):{};
    const ok=[fast.won,fast.won&&fast.ticks/60<=level.par*.92,coin.won&&coin.coin];if(ok.includes(false)||ok.includes(undefined))bad.push(i+1);
    console.log(`${i+1} ${level.en}: ${fast.won?(fast.ticks/60).toFixed(1)+' s':'NO'} | ${ok[1]?'yes':'NO'} (${level.par} s) | ${ok[2]?(coin.ticks/60).toFixed(1)+' s':'NO'}`);
  });
  for(const i of [0,1,2]){let won=0;for(let s=1;s<=40;s++)won+=play(LEVELS[i],sim=>clumsy(sim,s*101+i)).won?1:0;console.log(`clumsy players, level ${i+1}: ${won} of 40 finish at the first try`);if(won<(i?16:30))bad.push('clumsy '+(i+1));}
  assert.ok(LEVELS.length>=30,'thirty levels');assert.deepEqual(bad,[],'every level: finish, time star and coin with the first car');
}
}
