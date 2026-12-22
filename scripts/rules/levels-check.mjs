// node scripts/rules/levels-check.mjs : every Gravity Ball level can be finished (search over the game's own physics)
import fs from 'node:fs';import assert from 'node:assert';
const read=f=>fs.readFileSync(new URL(`../../pb/${f}.html`,import.meta.url),'utf8');
const gb=read('gravity-ball'),grab=re=>{const m=gb.match(re);assert(m,'not found '+re);return m[0];};
const src=[grab(/const W=\d+,H=\d+;/),grab(/const [^\n]*GRAVITY_PULL[^\n]*;/),grab(/const DIRS=[\s\S]*?;/),grab(/const LEVELS=[\s\S]*?\n\];/)].join('\n');
const update=grab(/function update\(\)\{[\s\S]*?\n\}/);
const sim=new Function(`${src}
  let ball,goal,walls,gravDir,state,particles=[],keys={};const $=()=>({textContent:''}),gravArrow=()=>'',updateHud=()=>{},winLevel=()=>{state='won'};
  ${update}
  return{LEVELS,run(l,b,dir,n){ball={...b};goal=l.end;walls=l.walls;gravDir=DIRS[dir];state='playing';for(let i=0;i<n&&state==='playing';i++)update();return{ball:{...ball},won:state==='won'}}}`)();
sim.LEVELS.forEach((l,i)=>{
  let front=[{x:l.start.x,y:l.start.y,vx:0,vy:0,r:10}],won=0;const seen=new Set();
  for(let t=1;t<=400&&!won&&front.length;t++){const next=[];
    for(const b of front)for(const d of ['up','down','left','right']){const r=sim.run(l,b,d,6);if(r.won){won=t*6/60;break}
      const n=r.ball,key=[n.x>>3,n.y>>3,Math.round(n.vx/2),Math.round(n.vy/2)].join();if(!seen.has(key)){seen.add(key);next.push(n)}}
    front=next;}
  assert(won,`gravity-ball level ${i+1} cannot be finished`);console.log('gravity-ball level',i+1,'finishable in',won.toFixed(1),'s');
});

// Crossy Road: all 20 levels have a way through (the game's own lane generator, hops at most 10 a second)
const cr=read('crossy-road'),take=re=>{const m=cr.match(re);assert(m,'not found '+re);return m[0];};
const gen=new Function([take(/const SZ=\d+;/),take(/const N_LEVELS=\d+;/),take(/function mulberry\(.*/),take(/function diff\(\)\{[\s\S]*?\n\}/),take(/let hazardRun=0.*/),take(/function genLane\(y\)\{[\s\S]*?\n\}/),take(/const SALT=.*/)].join('\n')
  +`\nconst W=500,CAR_COLORS=[''];let mode='level',level=1,rows=0,rng;return n=>{level=n;rng=mulberry(987654+n*3131+SALT[n-1]*77777);hazardRun=0;lastType='grass';
  const lanes=new Map();for(let y=6;y>=-diff().len;y--)lanes.set(y,genLane(y));return{lanes,len:diff().len}}`)();
const W=500,HOP=6;   // frames between two hops
for(let n=1;n<=20;n++){
  const{lanes,len}=gen(n);let states=new Map([['250,0',{x:250,y:0,edge:0}]]),done=0;
  for(let f=0;f<60*60*3&&!done&&states.size;f++){
    for(const l of lanes.values()){
      for(const c of [...l.cars,...l.logs]){c.x+=l.spd;if(l.type==='road'){if(c.x>W+60)c.x=-c.w-10;if(c.x<-c.w-60)c.x=W+10}else{if(c.x>W+40)c.x=-c.w-10;if(c.x<-c.w-40)c.x=W+10}}
      if(l.type==='rail'){l.phase+=1/60;const cyc=l.phase%6;l.trainX=cyc>=5.4?(cyc-5.4)/0.6*(W+300)-300:null}
    }
    const next=new Map();
    for(const s of states.values()){
      const moves=f%HOP?[[0,0]]:[[0,0],[0,-1],[0,1],[-40,0],[40,0]];
      for(const [dx,dy] of moves){
        let x=Math.max(20,Math.min(W-20,s.x+dx)),y=Math.min(0,s.y+dy),edge=s.edge,air=dx||dy?4:Math.max(0,(s.air||0)-1);
        const l=lanes.get(y);
        if(l.type==='road'&&l.cars.some(c=>x>c.x-5&&x<c.x+c.w+5))continue;
        if(l.type==='rail'&&l.trainX!=null&&x>l.trainX-10&&x<l.trainX+290)continue;
        if(l.type==='river'){
          if(l.logs.some(g=>x>g.x-6&&x<g.x+g.w+6)){x+=l.spd;if(x<12||x>W-12){x=Math.max(12,Math.min(W-12,x));edge+=1/60;if(edge>0.7)continue}else edge=0}
          else if(!air)continue;
        }
        for(const t of l.trees)if(Math.abs(x-t.x-8)<15)x+=x>t.x+8?40:-40;
        if(l.type==='finish'){done=f/60;break}
        next.set(`${Math.round(x/4)},${y},${air}`,{x,y,edge,air});
      }
      if(done)break;
    }
    states=next;
  }
  assert(done,`crossy-road level ${n} has no way through`);console.log('crossy-road level',n,'of',len,'rows: through in',done.toFixed(1),'s');
}
