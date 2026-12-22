// node scripts/rules/ai-check.mjs : computer opponents act at the same speed at 30, 60 and 120 Hz; a falling fighter lands
import fs from 'node:fs';import assert from 'node:assert';
const read=f=>fs.readFileSync(new URL(`../../pb/${f}.html`,import.meta.url),'utf8'),fn=(s,n)=>s.match(new RegExp(`function ${n}\\([\\s\\S]*?\\n\\}`))[0];
// pong: the computer paddle travels the same distance in one second
const pong=read('pong'),travel=new Function(`const GH=500,PX1=30,PX2=758,PW=12;const ball={x:400,y:250,vx:-5,vy:0},p1={y:250},p2={y:40,h:80};${fn(pong,'foldY')}${fn(pong,'aiMove')}
  return hz=>{p2.y=40;for(let i=0;i<hz/2;i++)aiMove(60/hz);return p2.y}`)();
for(const hz of [30,120])assert(Math.abs(travel(hz)-travel(60))<12,`pong at ${hz} Hz: paddle at ${travel(hz)}, 60 Hz ${travel(60)}`);
console.log('ok pong');
// fighters: dropped from the top of the screen at 30 Hz the fighter still lands on the floor
const f=read('fighters'),drop=new Function(`${f.match(/const PLATS=\[[\s\S]*?\];/)[0]}const GW=800,GH=500,PAL={},addP=()=>{};${fn(f,'updatePlayer')}
  return m=>{const p={x:20,y:0,w:30,h:50,vx:0,vy:0,knockback:0,cooldown:0,attacking:0,special:0,hp:100,shakeX:0};for(let i=0;i<240/m;i++)updatePlayer(p,{},{},m);return p}`)();
for(const m of [0.5,1,2,2.5]){const p=drop(m);assert(p.onGround&&p.hp===100,`fighters m=${m}: fell through at y=${p.y}`);}
console.log('ok fighters');
for(const [g,a] of [['fighters','aiJumpT-=m'],['tank-wars','aiDirT-=m']])assert(read(g).includes(a),g+': AI timer counts frames again');
console.log('ok AI timers');
