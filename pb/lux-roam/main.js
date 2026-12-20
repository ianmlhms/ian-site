import {load,angle,distance,route,other} from './world.js'
import {landscape} from './scene.js'
import {traffic,vehicle,red} from './traffic.js'
import {createInput} from './input.js'
import {createCar} from './car.js'
import {drawMap} from './map.js'
const $=id=>document.getElementById(id)
const lang=new URLSearchParams(location.search).get('lang')==='en'?'en':'lb'
document.documentElement.lang=lang
const t={
 lb:{from:'Depart',to:'Zil',go:'Lassfueren',resume:'Weiderfueren',hint:'WASD / ↑ ↓ ← → · R Zeréck · M Kaart · Esc Paus',steer:'Steieren',throttle:'Gas',brake:'Brems',handbrake:'Handbrems',speed:'Ze séier',wrong:'Falsch Richtung',red:'Rout Luucht',done:'Ukomm',fines:'Strofen',error:'Plaz auswielen',fail:'Luede feelgeschloen',free:'Fräi Faart'},
 en:{from:'Start',to:'Destination',go:'Start driving',resume:'Resume',hint:'WASD / ↑ ↓ ← → · R Reset · M Map · Esc Pause',steer:'Steer',throttle:'Gas',brake:'Brake',handbrake:'Handbrake',speed:'Speeding',wrong:'Wrong way',red:'Red light',done:'Arrived',fines:'Fines',error:'Choose a place',fail:'Loading failed',free:'Free drive'}
}[lang]
for(const id of ['from','to','hint','resume'])$(id).textContent=t[id]
const T=THREE,renderer=new T.WebGLRenderer({canvas:$('view'),antialias:true}),scene=new T.Scene(),camera=new T.PerspectiveCamera(62,1,.25,1350)
scene.background=new T.Color(0xbde2ef);scene.fog=new T.FogExp2(0xcbe3ec,.0021)
scene.add(new T.HemisphereLight(0xfffaf0,0xcac1b2,1.8))
const sun=new T.DirectionalLight(0xffedd5,2.1);sun.position.set(45,70,25);scene.add(sun)
let quality=Math.min(1.5,devicePixelRatio)
function resize(){
 renderer.setPixelRatio(quality);renderer.setSize(innerWidth,innerHeight,false)
 camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()
}
resize();window.addEventListener('resize',resize)
const world=await load().catch(e=>{$('result').textContent=t.fail;throw e})
const land=landscape(scene,world),model=vehicle(scene,0xf79129),ai=traffic(scene,world)
const ground={
 height:(x,z)=>world.height(x,z,reference),
 normal(x,z,n){
  n.x=ground.height(x-.5,z)-ground.height(x+.5,z);n.z=ground.height(x,z-.5)-ground.height(x,z+.5);n.y=1
 }
}
let reference,path=[],remaining=[],index=1,playing=false,elapsed=0,metres=0,fines=0,cool={},lastSignal,fade=0,free=false
const car=createCar({ground,roadInfoAt(x,z,info){
 const q=world.near(x,z,reference)
 info.coverage=q&&q.dist<q.e.w+.7?1:0
}})
const s=car.state
function place(a,b){
 reference=a.y;car.reset(a.x,a.z,angle(a,b))
}
function plan(nodes){
 path=nodes;index=1;remaining=[];remaining[path.length-1]=0
 for(let i=path.length-2;i>=0;i--)remaining[i]=remaining[i+1]+distance(path[i],path[i+1])
}
function pause(value){
 playing=!value;input.setBlocked(value);$('menu').hidden=!value;$('hud').hidden=value
 $('resume').hidden=!path.length
 input.showTouchUi(playing&&matchMedia('(pointer:coarse)').matches)
}
function action(key){
 if(key==='menu'&&path.length)pause(playing)
 if(!playing)return
 if(key==='map')$('map').classList.toggle('big')
 if(key==='reset')place(path[index-1],path[index]||path[0].out[0].b)
}
const input=createInput({root:document.body,onAction:action,labels:t})
$('pause').onclick=()=>pause(true);$('resume').onclick=()=>pause(false);$('map').onclick=()=>action('map')
function start(nodes){
 free=nodes.length===1
 plan(nodes);place(nodes[0],nodes[1]||other(nodes[0].out[0],nodes[0]))
 elapsed=metres=fines=fade=0;cool={};lastSignal=null
 $('result').textContent='';pause(false)
}
const places=world.places
for(const name of Object.keys(places).sort())$('places').append(new Option(name,name))
for(const field of [$('start'),$('end')])field.onfocus=()=>field.select()
$('trip').onsubmit=e=>{
 e.preventDefault()
 const a=places[$('start').value],b=places[$('end').value]
 if(!a?.out||!b?.out){$('result').textContent=t.error;return}
 start(a===places.Niederanven&&b===places['Lycée Aline Mayrisch']?
 route(world,a,places.Kirchberg).slice(0,-1).concat(route(world,places.Kirchberg,b)):route(world,a,b))
}
function fine(key,amount){
 if(cool[key]>elapsed)return
 cool[key]=elapsed+10;fines+=amount;fade=elapsed+3
 $('fine').textContent=t[key]+' · '+amount+' €'
}
function rules(q,speed){
 if(!q||q.dist>q.e.w+2)return
 const {e}=q,forward=Math.cos(s.heading-e.h)*Math.sign(s.speed)
 if(speed>e.limit+5)fine('speed',49)
 if(e.one&&forward<-.55&&speed>8)fine('wrong',145)
 const n=forward>0?e.b:e.a
 if(lastSignal){
  const {node,h}=lastSignal
  if((s.x-node.x)*Math.cos(h)+(s.z-node.z)*Math.sin(h)>=0){
   if(red(node,elapsed)&&distance(s,node)<9)fine('red',145)
   lastSignal=null
  }else if(distance(s,node)>15)lastSignal=null
 }
 if(n.light&&distance(s,n)<10&&speed>1)lastSignal={node:n,h:forward>0?e.h:e.h+Math.PI}
}
function display(dt){
 const q=world.near(s.x,s.z,reference),speed=Math.round(Math.abs(s.speed)*3.6)
 rules(q,speed)
 $('fine').hidden=elapsed>fade||!fade
 $('limit').textContent=q?.e.limit||90;$('km').textContent=speed
 while(index<path.length-1&&distance(s,path[index])<15)index++
 const left=free?0:distance(s,path[index])+remaining[index]
 let next=index
 while(next<path.length-1&&distance(s,path[next])<32)next++
 $('arrow').style.transform='rotate('+((free?0:angle(s,path[next])-s.heading))+'rad)'
 $('road').textContent=q?.e.name||$('end').value
 $('info').textContent=(free?t.free:(left/1000).toFixed(2)+' km · '+Math.ceil(left/800)+' min')+' · '+fines+' €'
 drawMap($('map'),world,s,path,index)
 if(!free&&distance(s,path.at(-1))<22&&elapsed>1){
  $('result').textContent=t.done+' · '+Math.floor(elapsed/60)+' min '+Math.floor(elapsed%60)+' s · '+(metres/1000).toFixed(2)+' km · '+t.fines+' '+fines+' €'
  free=true;pause(true)
 }
}
function render(dt){
 land.update(s);ai.update(s,dt,elapsed)
 const dx=Math.cos(s.heading),dz=Math.sin(s.heading)
 model.position.set(s.x,s.y-.34,s.z)
 model.rotation.set(s.roll,-s.heading,s.pitch,'YZX')
 const x=s.x-dx*8,z=s.z-dz*8
 camera.position.set(x,Math.max(s.y+4.1,ground.height(x,z)+2.5),z)
 camera.lookAt(s.x+dx*8,s.y+1,s.z+dz*8)
 renderer.render(scene,camera)
}
let last=performance.now(),frames=0,stamp=last,fps=0
function frame(now){
 const dt=Math.max(.001,Math.min(.1,(now-last)/1000));last=now
 if(playing){
  reference=s.y-.42
  car.update(dt,input.read());elapsed+=dt;metres+=Math.abs(s.speed)*dt
  display(dt);render(dt)
  frames++
  if(now-stamp>1500){
   fps=frames*1000/(now-stamp)
   if(fps<38&&quality>.7){quality=Math.max(.7,quality*.8);resize()}
   stamp=now;frames=0
  }
 }else stamp=now
 requestAnimationFrame(frame)
}
place(places.Niederanven,places.Kirchberg)
render(0);$('go').textContent=t.go;$('go').disabled=false
if(location.search.includes('test'))window.roam={world,land,scene,car,ai,start,route,render,display,place,pause,get fps(){return fps},get fines(){return fines},get path(){return path}}
requestAnimationFrame(frame)
