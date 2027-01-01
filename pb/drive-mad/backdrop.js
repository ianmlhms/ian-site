/* Stunt-Foerer: colours and light of the six worlds, and the far distance: sky, far ridge and near ridge are painted once on
 * canvases and slide at their own speed behind the real 3D land (land.js). */
(function(){
'use strict';
const {T,canvas,texture,mix,strokes,rnd,reseed}=window.DriveMadPaint;
const TAU=Math.PI*2;
/* top/face/land: brush colours of road, cut edge and land. key = sun or moon */
const LOOKS={
  quarry:{sky:['#3f93c9','#8fcbe0','#fbe3b4'],fog:'#f0d9b0',fogNear:26,fogFar:78,key:['#fff0cc',3.1,[-7,13,10]],hemi:['#cfeaff','#b98a55',1.55],exposure:1.02,
    top:['#d9b57c','#cda468','#e5c793','#b98f58','#f0d8a8'],face:['#c98e52','#b87941','#dba868','#9c6233','#e6bd82'],land:['#cda66b','#b98f58','#dcbd86'],lip:'#8fa04c',dust:'#e2c391',hill:3.2},
  harbour:{sky:['#2f86cf','#79c0ea','#dff3f7'],fog:'#cfe9f2',fogNear:34,fogFar:110,key:['#fff6e0',3.2,[-6,14,9]],hemi:['#d8f0ff','#7a8f94',1.6],exposure:1,
    top:['#aeb4b3','#a2a9a9','#bcc1be','#959d9e','#c8ccc8'],face:['#6d8288','#5d7278','#7f939a','#50646b','#8b6a4e'],land:['#a9b0af','#9aa2a2','#b9bfbc'],lip:'#f2b632',dust:'#dfe6e6',hill:0,sea:true,water:['#1f86a8','#0b3f5e']},
  sawmill:{sky:['#6aa7b8','#b9d5b4','#ffe6a3'],fog:'#d9dcae',fogNear:20,fogFar:66,key:['#ffe2a0',3.3,[-9,10,8]],hemi:['#dff0d0','#4f5a2c',1.35],exposure:1,
    top:['#8d6a42','#7c5b37','#a07c50','#6c4d2d','#b5905f'],face:['#5f4327','#4e361f','#70512f','#3f2b18','#836040'],land:['#6f8a3c','#5f7a33','#839c49'],lip:'#6f9a38',dust:'#c7a878',hill:2.2,water:['#4c9a8f','#14433f']},
  snow:{sky:['#4d7fc4','#a8c6ea','#ffd9cf'],fog:'#dbe4f4',fogNear:24,fogFar:80,key:['#fff0dd',2.7,[-9,9,9]],hemi:['#dce9ff','#8fa4c9',1.7],exposure:.96,
    top:['#f2f6ff','#e4ecfb','#ffffff','#d6e2f7','#eaf1ff'],face:['#7d8799','#6d7688','#8f9aad','#5c6476','#a7b3c6'],land:['#edf3ff','#dfe9fb','#ffffff'],lip:'#ffffff',dust:'#ffffff',hill:4,water:['#3f8fb5','#123a5c']},
  scrap:{sky:['#0d1230','#2b2a5a','#a5543f'],fog:'#3a2c4c',fogNear:22,fogFar:76,key:['#b9c8ff',1.9,[-6,13,9]],hemi:['#7f8fd0','#5a3d3a',1.25],exposure:1.3,
    top:['#6b5f63','#5e5358','#7b6d6e','#51474d','#8a7a76'],face:['#6b4636','#573729','#80553f','#44291f','#93643f'],land:['#5a4f58','#4d434d','#695c62'],lip:'#a8683c',dust:'#9a8580',hill:2,night:true,water:['#46355e','#150f26']},
  fair:{sky:['#2a1f62','#a8477f','#ffb46b'],fog:'#a8587c',fogNear:26,fogFar:84,key:['#ffc59a',2.5,[-9,9,9]],hemi:['#c9a5e6','#7d4a50',1.5],exposure:1.06,
    top:['#b9824f','#a87343','#c99460','#95633a','#d8a873'],face:['#7d4a33','#693c2a','#915a3d','#552f22','#a66c48'],land:['#5d8a4c','#4f7a42','#6f9a57'],lip:'#f4d06a',dust:'#ffd9b0',hill:1.4,night:true,water:['#6a4b9c','#25154a']}
};

/* ---- canvas helpers ---- */
const ridgeAt=(u,base,amp,f)=>{let y=base;f.forEach(([k,a,p])=>{y-=amp*a*Math.sin(u*TAU*k+p);});return y;};
function ridge(ctx,w,h,base,amp,f,top,bottom,o={}){
  const g=ctx.createLinearGradient(0,base-amp*1.3,0,o.to??h);g.addColorStop(0,top);g.addColorStop(1,bottom);ctx.fillStyle=g;
  ctx.beginPath();ctx.moveTo(0,h);for(let x=0;x<=w;x+=4)ctx.lineTo(x,ridgeAt(x/w,base,amp,f));ctx.lineTo(w,h);ctx.fill();
}
const wrap=(w,x,r,draw)=>{for(const d of [-w,0,w])if(x+d>-r&&x+d<w+r)draw(x+d);};
function firC(ctx,x,y,h,c,c2){
  for(let i=0;i<5;i++){const t=i/5,y0=y-h*(1-t*.84),w=h*(.09+t*.17),b=y0+h*.3;ctx.fillStyle=i%2?c:c2;ctx.beginPath();ctx.moveTo(x,y0-h*.06);ctx.quadraticCurveTo(x+w*.4,y0+h*.16,x+w,b);ctx.quadraticCurveTo(x,b-h*.05,x-w,b);ctx.quadraticCurveTo(x-w*.4,y0+h*.16,x,y0-h*.06);ctx.fill();}
}
function cloudC(ctx,x,y,s,light,dark,a=1){
  const blobs=[[0,0,1],[-.9,.18,.7],[.95,.14,.78],[-1.7,.36,.45],[1.75,.34,.5],[.35,-.35,.72],[-.45,-.22,.7]];
  ctx.globalAlpha=a;for(const pass of [0,1])for(const [bx,by,r] of blobs){const g=ctx.createRadialGradient(x+bx*s-r*s*.25,y+by*s*.8-r*s*.4,r*s*.1,x+bx*s,y+by*s*.8,r*s);g.addColorStop(0,pass?light:dark);g.addColorStop(.72,pass?light:dark);g.addColorStop(1,light+'00');ctx.fillStyle=g;ctx.beginPath();ctx.ellipse(x+bx*s,y+by*s*.8+(pass?-.12:.16)*s,r*s*(pass?.92:1),r*s*.62,0,0,7);ctx.fill();}
  ctx.globalAlpha=1;
}
const glowC=(ctx,x,y,r,c,a=.8)=>{const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,c);g.addColorStop(1,c+'00');ctx.globalAlpha=a;ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);ctx.globalAlpha=1;};

function paintSky(id,L){return texture(1024,512,(ctx,w,h)=>{
  const g=ctx.createLinearGradient(0,0,0,h*.86);g.addColorStop(0,L.sky[0]);g.addColorStop(.52,L.sky[1]);g.addColorStop(1,L.sky[2]);ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  strokes(ctx,w,h,150,[L.sky[1],mix(L.sky[0],L.sky[1],.5)],{y0:0,y1:.5,len:260,wide:26,alpha:.1,spread:.1,noY:true});
  strokes(ctx,w,h,90,[L.sky[2],mix(L.sky[1],L.sky[2],.5)],{y0:.5,y1:.9,len:300,wide:20,alpha:.16,spread:.06,noY:true});
  if(L.night){for(let i=0;i<220;i++){ctx.globalAlpha=(.25+rnd()*.75)*(1-i%7*.08);ctx.fillStyle=i%5?'#fff':'#ffe2b0';const r=.5+rnd()*1.3;ctx.beginPath();ctx.arc(rnd()*w,Math.pow(rnd(),1.5)*h*.55,r,0,7);ctx.fill();}ctx.globalAlpha=1;}
  if(id==='scrap'){glowC(ctx,w*.7,h*.2,150,'#c9d6ff',.45);ctx.fillStyle='#eef1ff';ctx.beginPath();ctx.arc(w*.7,h*.2,31,0,7);ctx.fill();ctx.fillStyle='#cdd4ee';for(const [x,y,r] of [[-9,-7,7],[9,5,9],[-5,12,5],[12,-13,4]]){ctx.beginPath();ctx.arc(w*.7+x,h*.2+y,r,0,7);ctx.fill();}}
  else if(id!=='fair'){const x=w*.24,y=h*(id==='sawmill'?.44:.2);glowC(ctx,x,y,id==='sawmill'?330:210,'#fff4cf',.75);if(id!=='sawmill'){ctx.fillStyle='#fffbe8';ctx.beginPath();ctx.arc(x,y,24,0,7);ctx.fill();}}
  else glowC(ctx,w*.3,h*.84,360,'#ffdf9a',.7);
},{clampT:true});}

const CLOUDS={quarry:['#fffaf0','#d9c9bb',5],harbour:['#ffffff','#b9d3e2',8],sawmill:['#fff3cf','#c9cfae',4],snow:['#fff4f0','#c0cbe6',5],scrap:['#51456f','#2e2a52',6],fair:['#ffb9a0','#8c4a86',7]};
function paintClouds(id){const [l,d,n]=CLOUDS[id];return texture(1024,256,(ctx,w,h)=>{for(let i=0;i<n;i++){const x=(i+.2+rnd()*.5)*w/n,y=h*(.22+rnd()*.5),s=20+rnd()*26;wrap(w,x,s*3,q=>cloudC(ctx,q,y,s,l,d,.92));}},{clampT:true});}

/* far ridge (0) and near ridge (1); both fade into the fog colour at their foot */
const RIDGES={
  quarry:[(ctx,w,h,L)=>{
    ridge(ctx,w,h,h*.5,h*.16,[[2,.8,0],[5,.3,1.3],[9,.12,.4]],'#8fb4bd','#e8d8b8');
    // stepped quarry walls
    for(let k=0;k<3;k++){const c=['#d7b88a','#d3a874','#cb9a62'][k];for(let i=0;i<4;i++){const x=(i*.27+k*.11+.03)*w,ww=w*(.16-.02*k),y=h*(.5+k*.12);wrap(w,x,ww*1.3,q=>{for(let s=0;s<5;s++){const a=q-ww*(1-s*.17)/2,b=ww*(1-s*.17),yy=y-s*h*.052;ctx.fillStyle=mix(c,'#f3dfb9',.34-s*.03);ctx.fillRect(a,yy,b,h);ctx.fillStyle='#fff2cf66';ctx.fillRect(a,yy,b,3);ctx.fillStyle='#8a5b3a22';for(let j=0;j<b/16;j++)ctx.fillRect(a+j*16+((s*7+j*5)%9),yy+6,2,h*.05);}});}}
  },(ctx,w,h,L)=>{
    ridge(ctx,w,h,h*.56,h*.11,[[3,.8,1],[7,.35,2.3],[13,.12,0]],'#c9935a','#e6c796');strokes(ctx,w,h,160,['#b27c48','#dcb37a','#9f6a3b'],{y0:.5,y1:1,len:70,wide:7,alpha:.2,spread:.2,noY:true});
    for(let i=0;i<26;i++){const u=rnd(),x=u*w,y=ridgeAt(u,h*.56,h*.11,[[3,.8,1],[7,.35,2.3],[13,.12,0]])+10,s=34+rnd()*40;wrap(w,x,60,q=>firC(ctx,q,y+4,s,'#5f7440','#728a4c'));}
    ridge(ctx,w,h,h*.84,h*.05,[[4,.8,2],[11,.3,1]],'#dfbb84',L.fog);}],
  harbour:[(ctx,w,h,L)=>{
    ridge(ctx,w,h,h*.66,h*.05,[[1,.8,0],[3,.5,2],[8,.15,1]],'#9fc3cf','#cfe6ec');
    for(let i=0;i<46;i++){const x=i/46*w+rnd()*12,b=14+rnd()*52,ww=14+rnd()*24;ctx.fillStyle=mix('#a9c6d2','#d6e6ea',rnd()*.7);ctx.fillRect(x,h*.69-b,ww,b+40);ctx.fillStyle='#ffffff55';for(let y=h*.69-b+6;y<h*.69;y+=9)for(let q=3;q<ww-4;q+=7)ctx.fillRect(x+q,y,3,4);}
    const g=ctx.createLinearGradient(0,h*.7,0,h);g.addColorStop(0,'#9fd0df');g.addColorStop(1,'#62aecb');ctx.fillStyle=g;ctx.fillRect(0,h*.7,w,h);strokes(ctx,w,h,110,['#ffffff','#4a9abb'],{y0:.71,y1:1,len:70,wide:3,alpha:.3,spread:.02,noY:true});
  },(ctx,w,h,L)=>{
    const ship=(x,y,s,hull)=>{ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.fillStyle=hull;ctx.beginPath();ctx.moveTo(-210,-30);ctx.lineTo(214,-38);ctx.lineTo(190,8);ctx.lineTo(-196,8);ctx.fill();ctx.fillStyle='#b5463a';ctx.fillRect(-196,0,386,9);const cs=['#c9503f','#e0a13c','#3f7fa8','#4f9a78','#d8d2c4','#7c5a8a'];for(let c=0;c<13;c++)for(let r=0;r<3+(c*7)%3;r++){ctx.fillStyle=cs[(c*5+r*3)%6];ctx.fillRect(-120+c*23,-50-r*15,21,13.5);ctx.fillStyle='#0002';ctx.fillRect(-120+c*23,-40-r*15,21,3);}ctx.fillStyle='#f4f1e8';ctx.fillRect(-188,-98,44,70);ctx.fillRect(-196,-108,60,14);ctx.fillStyle='#3c5a68';ctx.fillRect(-192,-104,52,6);ctx.fillStyle='#e07b39';ctx.fillRect(-180,-132,20,26);ctx.restore();};
    const crane=(x,y,s)=>{ctx.save();ctx.translate(x,y);ctx.scale(s,s);ctx.strokeStyle='#d8654a';ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(-26,0);ctx.lineTo(-20,-150);ctx.moveTo(30,0);ctx.lineTo(24,-150);ctx.moveTo(-90,-122);ctx.lineTo(150,-122);ctx.moveTo(-20,-150);ctx.lineTo(24,-150);ctx.lineTo(4,-196);ctx.lineTo(-20,-150);ctx.stroke();ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(4,-196);ctx.lineTo(146,-122);ctx.moveTo(4,-196);ctx.lineTo(-88,-122);ctx.moveTo(-23,-60);ctx.lineTo(27,-60);ctx.moveTo(-23,-60);ctx.lineTo(25,-118);ctx.stroke();ctx.restore();};
    wrap(w,w*.2,330,q=>ship(q,h*.88,1.25,'#2e4d63'));wrap(w,w*.72,330,q=>ship(q,h*.86,.95,'#7a3836'));
    for(const [u,s] of [[.44,1.2],[.5,1.1],[.93,1.25]])wrap(w,w*u,240,q=>crane(q,h*.9,s));
    const g=ctx.createLinearGradient(0,h*.87,0,h);g.addColorStop(0,'#3f9dbb');g.addColorStop(1,'#2f8fb0');ctx.fillStyle=g;ctx.fillRect(0,h*.875,w,h);strokes(ctx,w,h,60,['#d8f3f7'],{y0:.88,y1:1,len:80,wide:3,alpha:.3,spread:.02,noY:true});}],
  sawmill:[(ctx,w,h,L)=>{
    ridge(ctx,w,h,h*.46,h*.14,[[2,.8,.6],[5,.3,1]],'#93b6a4','#d5dcb0');ridge(ctx,w,h,h*.6,h*.09,[[3,.8,2],[7,.3,0]],'#7ba083','#cdd6a4');
    for(let i=0;i<120;i++){const u=rnd(),y=ridgeAt(u,h*.6,h*.09,[[3,.8,2],[7,.3,0]])+8;firC(ctx,u*w,y,22+rnd()*26,'#7a9f82','#86a98a');}
    for(let i=0;i<7;i++){const x=(i+.3)*w/7;const g=ctx.createLinearGradient(x,0,x+90,h);g.addColorStop(0,'#fff3c055');g.addColorStop(1,'#fff3c000');ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+46,0);ctx.lineTo(x+190,h);ctx.lineTo(x+70,h);ctx.fill();}
  },(ctx,w,h,L)=>{
    const f=[[2,.8,1],[5,.3,2]];for(let i=0;i<78;i++){const u=i/78+rnd()*.01,y=ridgeAt(u,h*.72,h*.05,f)+24,s=120+rnd()*110;wrap(w,u*w,80,q=>firC(ctx,q,y,s,i%3?'#4f7a4a':'#5d8a4e',i%2?'#5f8d52':'#6c9a57'));}
    ridge(ctx,w,h,h*.76,h*.04,f,'#7d9a50',L.fog);strokes(ctx,w,h,90,['#98b05c','#6f8f45'],{y0:.78,y1:1,len:60,wide:6,alpha:.25,spread:.1,noY:true});}],
  snow:[(ctx,w,h,L)=>{
    const peaks=[[.08,.2,.2],[.24,.34,.15],[.4,.12,.22],[.58,.3,.16],[.74,.16,.21],[.92,.32,.15]];
    for(const [u,t,r] of peaks)wrap(w,u*w,r*w,x=>{const top=h*t,b=h*.95,W=r*w;const g=ctx.createLinearGradient(0,top,0,b);g.addColorStop(0,'#ffffff');g.addColorStop(.5,'#d9e4f6');g.addColorStop(1,L.fog);ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(x-W,b);ctx.lineTo(x-W*.45,top+(b-top)*.42);ctx.lineTo(x-W*.3,top+(b-top)*.36);ctx.lineTo(x,top);ctx.lineTo(x+W*.22,top+(b-top)*.24);ctx.lineTo(x+W*.4,top+(b-top)*.34);ctx.lineTo(x+W,b);ctx.fill();
      const g2=ctx.createLinearGradient(0,top,0,b);g2.addColorStop(0,'#7f9cc9');g2.addColorStop(.7,'#b4c6e4');g2.addColorStop(1,L.fog);ctx.fillStyle=g2;ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x+W*.22,top+(b-top)*.24);ctx.lineTo(x+W*.4,top+(b-top)*.34);ctx.lineTo(x+W,b);ctx.lineTo(x+W*.3,b);ctx.lineTo(x+W*.12,top+(b-top)*.6);ctx.lineTo(x+W*.16,top+(b-top)*.34);ctx.lineTo(x+W*.03,top+(b-top)*.2);ctx.fill();
      ctx.fillStyle='#6a83ad88';for(let i=0;i<9;i++){const a=rnd(),y=top+(b-top)*(.2+a*.5),xx=x-W*a*.5*rnd();ctx.beginPath();ctx.moveTo(xx,y);ctx.lineTo(xx+12+rnd()*16,y+26);ctx.lineTo(xx-4,y+20);ctx.fill();}});
  },(ctx,w,h,L)=>{
    const f=[[2,.8,0],[5,.25,1]];ridge(ctx,w,h,h*.6,h*.1,f,'#f3f7ff','#d9e4f6');
    for(let i=0;i<64;i++){const u=rnd(),y=ridgeAt(u,h*.6,h*.1,f)+14+rnd()*70,s=40+rnd()*56;wrap(w,u*w,60,q=>{firC(ctx,q,y,s,'#5d7d9c','#6f8fae');ctx.globalAlpha=.75;firC(ctx,q-s*.05,y-s*.07,s*.86,'#e9f0fc','#8fabc8');ctx.globalAlpha=1;});}
    ridge(ctx,w,h,h*.86,h*.04,[[3,.8,2]],'#eaf1fd',L.fog);}],
  scrap:[(ctx,w,h,L)=>{
    glowC(ctx,w*.3,h*.8,420,'#ff9a5a',.5);glowC(ctx,w*.8,h*.8,380,'#ff8a5a',.45);
    for(let i=0;i<60;i++){const x=i/60*w,b=h*(.14+rnd()*.26),ww=w/60*(1+rnd()*.5);ctx.fillStyle=mix('#2b2850','#4a3a62',rnd());ctx.fillRect(x,h*.82-b,ww,h);for(let y=h*.82-b+8;y<h*.8;y+=11)for(let q=4;q<ww-5;q+=9)if(rnd()<.35){ctx.fillStyle=rnd()<.7?'#ffcf80':'#9fc4ff';ctx.globalAlpha=.35+rnd()*.5;ctx.fillRect(x+q,y,4,5);}ctx.globalAlpha=1;}
    for(const u of [.18,.55,.88]){const x=u*w;ctx.fillStyle='#37304f';ctx.beginPath();ctx.moveTo(x-13,h*.82);ctx.lineTo(x-8,h*.3);ctx.lineTo(x+8,h*.3);ctx.lineTo(x+13,h*.82);ctx.fill();ctx.fillStyle='#ff5a4a';ctx.fillRect(x-3,h*.3-6,6,6);glowC(ctx,x,h*.3-3,22,'#ff5a4a',.7);cloudC(ctx,x+36,h*.22,20,'#584a72','#433a60',.7);}
  },(ctx,w,h,L)=>{
    const f=[[3,.6,0],[7,.4,2],[17,.2,1]];ridge(ctx,w,h,h*.66,h*.1,f,'#3d2f45','#4a3550');
    for(let i=0;i<150;i++){const u=rnd(),y=ridgeAt(u,h*.66,h*.1,f)+rnd()*h*.22,s=10+rnd()*20;ctx.save();ctx.translate(u*w,y);ctx.rotate((rnd()-.5)*1.4);ctx.fillStyle=['#5a3b45','#46415f','#6e4a3c','#37324d','#58605f'][i%5];ctx.fillRect(-s,-s*.35,s*2,s*.7);ctx.fillRect(-s*.5,-s*.7,s,s*.5);ctx.fillStyle='#ffffff14';ctx.fillRect(-s,-s*.35,s*2,2);ctx.restore();}
    ridge(ctx,w,h,h*.9,h*.03,[[4,.8,0]],'#45324d',L.fog);}],
  fair:[(ctx,w,h,L)=>{
    ridge(ctx,w,h,h*.62,h*.08,[[2,.8,0],[5,.3,2]],'#7c3f78','#c4647c');
    for(let i=0;i<46;i++){const x=rnd()*w,b=18+rnd()*30,y=h*.72;ctx.fillStyle=mix('#5f3068','#7c4076',rnd());ctx.fillRect(x,y-b,24,b+60);ctx.beginPath();ctx.moveTo(x-3,y-b);ctx.lineTo(x+12,y-b-16);ctx.lineTo(x+27,y-b);ctx.fill();ctx.fillStyle='#ffd48a';if(i%2)ctx.fillRect(x+6,y-b+8,5,6);if(i%3)ctx.fillRect(x+14,y-b+18,5,6);}
    const wheel=(x,y,r)=>{ctx.strokeStyle='#4a2760';ctx.lineWidth=5;ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.stroke();ctx.lineWidth=2.5;for(let i=0;i<12;i++){const a=i*TAU/12;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);ctx.stroke();}ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(x-r*.5,h);ctx.lineTo(x,y);ctx.lineTo(x+r*.5,h);ctx.stroke();for(let i=0;i<36;i++){const a=i*TAU/36,c=['#ffe08a','#ff8fb0','#8fe0ff'][i%3];glowC(ctx,x+Math.cos(a)*r,y+Math.sin(a)*r,9,c,.9);ctx.fillStyle='#fff6dd';ctx.fillRect(x+Math.cos(a)*r-1.5,y+Math.sin(a)*r-1.5,3,3);}};
    wheel(w*.28,h*.42,130);
    const x=w*.74;ctx.strokeStyle='#4a2760';ctx.lineWidth=5;ctx.beginPath();for(let i=0;i<=80;i++){const u=i/80,xx=x-230+u*460,yy=h*(.56-.2*Math.sin(u*9)*(1-u*.5));i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy);}ctx.stroke();ctx.lineWidth=2;for(let i=0;i<=40;i++){const u=i/40,xx=x-230+u*460,yy=h*(.56-.2*Math.sin(u*9)*(1-u*.5));ctx.beginPath();ctx.moveTo(xx,yy);ctx.lineTo(xx,h);ctx.stroke();if(i%2)glowC(ctx,xx,yy,7,'#ffe08a',.9);}
  },(ctx,w,h,L)=>{
    const tent=(x,y,s,a,b)=>{ctx.save();ctx.translate(x,y);ctx.scale(s,s);for(let i=0;i<8;i++){ctx.fillStyle=i%2?a:b;ctx.beginPath();ctx.moveTo(0,-96);ctx.quadraticCurveTo(-70+i*17.5,-52,-88+i*22,-44);ctx.lineTo(-66+i*22,-44);ctx.quadraticCurveTo(-52+i*17.5,-52,0,-96);ctx.fill();ctx.fillRect(-82+i*20.5,-44,20.6,70);}ctx.fillStyle='#ffe9b0';for(let i=0;i<9;i++)glowC(ctx,-86+i*21.5,-44,9,'#ffe08a',.95);ctx.strokeStyle='#4a2340';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,-96);ctx.lineTo(0,-118);ctx.stroke();ctx.fillStyle='#ffd24a';ctx.beginPath();ctx.moveTo(0,-118);ctx.lineTo(18,-112);ctx.lineTo(0,-105);ctx.fill();ctx.restore();};
    const cs=[['#c94a5a','#f2d9b8'],['#4a6fb0','#f2dcc0'],['#4f9a86','#f4e0bf'],['#b65a94','#f4dcc4'],['#d98a3c','#f6e2c0']];
    for(let i=0;i<9;i++)wrap(w,(i+.35+rnd()*.3)*w/9,150,q=>tent(q,h*.84,1+((i*37)%10)/16,...cs[i%5]));
    ridge(ctx,w,h,h*.88,h*.02,[[4,.8,0]],'#8a5070',L.fog);
    ctx.strokeStyle='#5a2a50';ctx.lineWidth=2;for(let i=0;i<8;i++){const x0=i*w/8,x1=(i+1)*w/8;ctx.beginPath();ctx.moveTo(x0,h*.5);ctx.quadraticCurveTo((x0+x1)/2,h*.62,x1,h*.5);ctx.stroke();for(let k=1;k<12;k++){const t=k/12,x=x0+(x1-x0)*t,y=h*.5+h*.12*2*t*(1-t);glowC(ctx,x,y,8,['#ffe08a','#ff9fb5','#9fe6ff'][k%3],.95);}ctx.fillStyle='#5a2a50';ctx.fillRect(x0-2,h*.48,4,h*.42);}}]
};

/* one wide screen-filling plane per layer, fixed to the camera; only the picture slides */
function create(id,low){
  const L=LOOKS[id];reseed(id.length*13+id.charCodeAt(1));
  const group=new T.Group(),layers=[];
  const add=(tex,dist,hgt,y,slide,drift,order,repeat)=>{
    const m=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:tex,transparent:order>0,depthWrite:false,depthTest:false,fog:false,toneMapped:false}));
    m.renderOrder=-100+order;m.frustumCulled=false;group.add(m);layers.push({m,tex,dist,hgt,y,slide,drift,repeat});
  };
  const W=low?1024:2048,H=low?256:512,paint=i=>texture(W,H,(ctx)=>{ctx.scale(W/2048,H/512);RIDGES[id][i](ctx,2048,512,L);},{clampT:true});
  add(paintSky(id,L),90,1.5,.18,.0004,0,0,2.4);add(paintClouds(id),88,.42,.52,.0011,.0022,1,4);
  add(paint(0),80,.62,.2,.0032,0,2,4);add(paint(1),70,.5,.05,.0075,0,3,4);
  return{group,look:L,
    update(cam,t){
      const fov=cam.fov*Math.PI/180,q=cam.quaternion;group.position.copy(cam.position);group.quaternion.copy(q);
      const pitch=-Math.asin(Math.max(-1,Math.min(1,new T.Vector3(0,0,-1).applyQuaternion(q).y)));
      for(const l of layers){
        const h=2*Math.tan(fov/2)*l.dist,w=h*Math.max(cam.aspect,1.2)*1.05,hh=h*l.hgt;
        const deep=l===layers[3]?3:1;   // the nearest ridge goes on downwards in the colour of its foot, for tracks that lead downhill
        l.m.scale.set(w,hh*deep,1);l.tex.repeat.y=deep;l.tex.offset.y=1-deep;l.m.position.set(0,h*l.y-hh*(deep-1)/2+(Math.tan(pitch)-.2)*l.dist*.55-cam.position.y*l.slide*9,-l.dist);
        l.tex.repeat.x=w/hh/l.repeat;l.tex.offset.x=cam.position.x*l.slide+t*l.drift;
      }
    },
    dispose(){for(const l of layers){l.tex.dispose();l.m.material.dispose();l.m.geometry.dispose();}}};
}
window.DriveMadBackdrop={LOOKS,create};
})();
