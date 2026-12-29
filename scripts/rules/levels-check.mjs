// node scripts/rules/levels-check.mjs : every Gravity Ball level can be finished (search over the game's own physics)
import fs from 'node:fs';import assert from 'node:assert';
const read=f=>fs.readFileSync(new URL(`../../pb/${f}.html`,import.meta.url),'utf8');
const gb=read('gravity-ball'),grab=re=>{const m=gb.match(re);assert(m,'not found '+re);return m[0];};
const src=[grab(/let W=\d+,H=\d+;/),grab(/const GRAVITY_PULL[^\n]*;/),grab(/const DIRS=[\s\S]*?;/),grab(/const LEVELS=[\s\S]*?\n\];/)].join('\n');
const update=grab(/function update\(\)\{[\s\S]*?\n\}/);
const sim=new Function(`${src}
  let ball,goal,walls,holes,gravDir,state,keys={};const wallHit=()=>{},winLevel=()=>{state='won'},fallIn=()=>{state='fallen'};
  ${update}
  return{LEVELS,run(l,b,dir,n){ball={...b};goal=l.end;walls=l.walls;holes=l.holes||[];gravDir=DIRS[dir];state='playing';for(let i=0;i<n&&state==='playing';i++)update();return{ball:{...ball},won:state==='won',fallen:state==='fallen'}}}`)();
// big steps with a coarse map first (fast), then fine ones; a win is always a real run through the game's own physics
const solve=(l,step,grid)=>{
  let front=[{x:l.start.x,y:l.start.y,vx:0,vy:0,r:10}];const seen=new Set();
  for(let t=1;t<=2400/step&&front.length;t++){const next=[];
    for(const b of front)for(const d of ['up','down','left','right']){const r=sim.run(l,b,d,step);if(r.won)return t*step/60;if(r.fallen)continue;
      const n=r.ball,key=[n.x>>grid,n.y>>grid,Math.round(n.vx/2),Math.round(n.vy/2)].join();if(!seen.has(key)){seen.add(key);next.push(n)}}
    front=next;}
  return 0;};
sim.LEVELS.forEach((l,i)=>{const won=solve(l,15,4)||solve(l,6,3);
  assert(won,`gravity-ball level ${i+1} cannot be finished`);console.log('gravity-ball level',i+1,'finishable in',won.toFixed(1),'s');
});

// Crossy Road has its own solver: scripts/tests/crossy-sim.test.mjs
