// node scripts/rules/speed-check.mjs : the fixed-step games run 60 steps a second at 30, 60, 90, 120 and 144 Hz
import fs from 'node:fs';import assert from 'node:assert';
const GAMES='flappy doodle-jump space-invaders breakout asteroids tower-stack fruit-slash bubble-shooter gravity-ball'.split(' ');
for(const g of GAMES){
  const s=fs.readFileSync(new URL(`../../pb/${g}.html`,import.meta.url),'utf8');
  const loop=s.match(/function \w+\(ts\)\{\n\s*requestAnimationFrame\(\w+\);\n\s*frameAcc=[\s\S]*?\n\}/)?.[0];assert(loop,g+': loop not found');
  const consts=s.match(/const FRAME_MS=[^;]*;/)[0];
  for(const hz of [30,60,90,120,144]){
    const steps=new Function(`${consts}let frameAcc=FRAME_MS,lastTs=0,n=0;const requestAnimationFrame=()=>{},runFrame=()=>n++,update=()=>n++,draw=()=>{};${loop};
      const step=${loop.match(/function (\w+)/)[1]};for(let i=1;i<=${hz}*10;i++)step(i*1000/${hz});return n;`)();
    assert(Math.abs(steps-600)<=6,`${g} at ${hz} Hz: ${steps} steps in 10 s, not 600`);
  }
  console.log('ok',g);
}
