/* Stunt-Foerer: every sound is made on the spot (no files): engine, landing, crash, splash, star, finish. */
(function(){
'use strict';
let ctx=null,master=null,eng=null,muted=false,noiseBuf=null;
const now=()=>ctx.currentTime;
function start(){
  if(ctx){if(ctx.state!=='running')ctx.resume().catch(()=>{});return;}
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  try{
    ctx=new AC();master=ctx.createGain();master.gain.value=muted?0:.8;const comp=ctx.createDynamicsCompressor();master.connect(comp);comp.connect(ctx.destination);
    noiseBuf=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);const d=noiseBuf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
    const a=ctx.createOscillator(),b=ctx.createOscillator(),f=ctx.createBiquadFilter(),g=ctx.createGain(),n=ctx.createBufferSource(),ng=ctx.createGain(),nf=ctx.createBiquadFilter();
    a.type='sawtooth';b.type='square';f.type='lowpass';f.Q.value=3;g.gain.value=0;const bg=ctx.createGain();bg.gain.value=.35;a.connect(f);b.connect(bg);bg.connect(f);f.connect(g);g.connect(master);
    n.buffer=noiseBuf;n.loop=true;nf.type='bandpass';nf.frequency.value=500;nf.Q.value=.6;ng.gain.value=0;n.connect(nf);nf.connect(ng);ng.connect(master);a.start();b.start();n.start();eng={a,b,f,g,ng,nf};
  }catch(error){console.warn('[stunt] no sound',error);ctx=null;}
}
/* rpm 0..1, load 0..1, roll = tyre noise 0..1 */
function engine(rpm,load,roll,pitch=1){if(!ctx||!eng)return;const t=now(),f=(44+rpm*118)*pitch;eng.a.frequency.setTargetAtTime(f,t,.05);eng.b.frequency.setTargetAtTime(f*.502,t,.05);eng.f.frequency.setTargetAtTime(240+rpm*900+load*700,t,.06);eng.g.gain.setTargetAtTime(rpm<0?0:.045+load*.06+rpm*.02,t,.06);eng.ng.gain.setTargetAtTime(roll*.06,t,.08);eng.nf.frequency.setTargetAtTime(350+roll*900,t,.1);}
function tone(f0,f1,len,vol=.2,type='sine',at=0){if(!ctx)return;const t=now()+at,o=ctx.createOscillator(),g=ctx.createGain();o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+len);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(vol,t+.008);g.gain.exponentialRampToValueAtTime(.0008,t+len);o.connect(g);g.connect(master);o.start(t);o.stop(t+len+.02);}
function noise(freq,len,vol=.3,q=.8,type='lowpass',at=0,to){if(!ctx)return;const t=now()+at,s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();s.buffer=noiseBuf;f.type=type;f.frequency.setValueAtTime(freq,t);if(to)f.frequency.exponentialRampToValueAtTime(to,t+len);f.Q.value=q;g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(.0008,t+len);s.connect(f);f.connect(g);g.connect(master);s.start(t,Math.random()*.5);s.stop(t+len+.02);}
const play={
  land(f){const v=Math.min(1,f/6);noise(260,.16+v*.1,.18+v*.4,.7);tone(95,45,.16,.14+v*.3);},
  bang(f){const v=Math.min(1,f/5);noise(1500,.12,.1+v*.25,1.2,'bandpass');tone(190,70,.12,.1+v*.2,'triangle');},
  crash(){noise(2600,.5,.6,.6,'lowpass',0,200);tone(150,38,.42,.5,'triangle');for(let i=0;i<5;i++)tone(700+Math.random()*1500,300,.12,.08,'square',.08+i*.08);},
  splash(){noise(900,.7,.6,.5,'bandpass',0,260);for(let i=0;i<5;i++)tone(240+Math.random()*300,700,.09,.09,'sine',.25+i*.09);},
  squash(){tone(300,50,.25,.5,'sawtooth');noise(700,.3,.5);tone(900,1500,.16,.12,'sine',.28);},
  coin(){[880,1175,1568].forEach((f,i)=>tone(f,f,.26,.16,'triangle',i*.07));},
  win(){[523,659,784,1047].forEach((f,i)=>tone(f,f,.34,.16,'triangle',i*.11));tone(262,262,.7,.12,'sawtooth',.33);},
  star(i){tone([784,988,1319][i]||784,[784,988,1319][i]||784,.35,.16,'triangle');},
  flip(){tone(420,1100,.2,.13,'triangle');},
  boing(){tone(150,520,.24,.3,'sine');tone(300,900,.18,.1,'triangle',.03);},
  crack(){noise(3200,.14,.28,1,'highpass');noise(700,.2,.2);},
  clack(){tone(130,80,.1,.35,'square');noise(1800,.08,.25);},
  fire(){noise(420,.6,.9,.6,'lowpass',0,90);tone(120,28,.5,.7,'sine');},
  launch(){noise(800,.3,.4,.6,'bandpass',0,2400);},
  rumble(){noise(160,2.4,.7,.5);tone(60,34,2,.4,'sawtooth');},
  click(){tone(520,420,.05,.08,'triangle');}
};
window.DriveMadSound={start,engine,play:(n,...a)=>{if(ctx&&!muted&&play[n])play[n](...a);},mute(v){muted=v;if(master)master.gain.setTargetAtTime(v?0:.8,now(),.02);},suspend(){if(ctx)ctx.suspend().catch(()=>{});}};
})();
