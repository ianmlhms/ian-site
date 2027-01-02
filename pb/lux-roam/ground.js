// Adapted from Lux Drive's ground-shader and paint-textures. The geometry
// supplies the surface class. One local mask carries the paths, the paving and
// the soft shade at the foot of walls and under trees, the sun shadow comes on top.
// The seasons and the snow are painted here as well: only uniforms change.
import { PAINT_LIGHT_GLSL } from './light-glsl.js';
import { STILL } from './sun-shadow.js';
const T = THREE;
const vertex = `
attribute vec4 paint;
varying vec4 vPaint;
varying vec3 vWorld,vRel;
varying vec2 vNear;
varying float vFog;
uniform float uFogDensity;
void main(){
 vWorld=position;
 vRel=position-cameraPosition;
 vNear=position.xz-floor(cameraPosition.xz/512.)*512.;      // small numbers for the fine joints
 vec4 mv=viewMatrix*vec4(position,1.);
 vFog=1.-exp2(-1.4427*uFogDensity*uFogDensity*dot(mv.xyz,mv.xyz));
 vPaint=paint;
 gl_Position=projectionMatrix*mv;
}`;
const fragment = `
uniform sampler2D uAsphalt,uPavement,uCobble,uGround,uNoise,uMask,uLeaves,uTracks;
uniform sampler2D uCampus;
uniform vec4 uBounds;
uniform vec3 uTrail;      // m from the middle of the track mask to the camera, and 1 / its width (snow.js)
uniform vec2 uCentre;
uniform vec4 uPools[12];  // street lamps against the camera, and how bright
varying vec4 vPaint;
varying vec3 vWorld,vRel;
varying vec2 vNear;
varying float vFog;
uniform vec3 uSkyTop,uSkyHorizon;
${PAINT_LIGHT_GLSL}
const vec3 ASPHALT=vec3(.445,.436,.425),SETTS=vec3(.50,.475,.445);
float hash(vec2 p){ return fract(sin(dot(mod(p,311.),vec2(12.99,78.23)))*43758.5); }
// The stands of spruce of landcover.js, the same whole numbers.
bool spruceStand(vec2 P){
 ivec2 c=ivec2(floor(P/90.));
 int k=(c.x*73856093)^(c.y*19349663);
 k=(k^int(uint(k)>>16))*0x7feb352d;
 k=(k^int(uint(k)>>15))*int(0x846ca68bu);
 return int(uint(k^int(uint(k)>>16))%100u)<(P.y<48000.?45:14);
}
// Fallen leaves, one here and there. How many of them lie at P.
vec3 litter(vec3 c,vec2 P,float many,float dist){
 vec2 q=P*7.5,cell=floor(q),f=fract(q)-.5;
 float h=hash(cell),t=hash(cell+7.);
 f-=(vec2(h,t)-.5)*.5;
 float on=step(h,many)*step(length(f*vec2(1.,1.5+t)),.36);
 vec3 leaf=t<.4?vec3(.80,.50,.16):t<.75?vec3(.72,.33,.13):vec3(.86,.69,.24);
 return mix(c,mix(leaf*(.8+.4*h),mix(c,vec3(.72,.46,.18),many*.55),smoothstep(14.,40.,dist)),mix(on,1.,smoothstep(14.,40.,dist)));
}
// Asphalt with a history: big soft tones, tracks polished by the wheels, a dirty gutter.
vec3 asphalt(vec3 c,vec2 P,vec3 lane,float dist,bool ribbon){
  vec3 wide=texture2D(uNoise,P*.0097).rgb,mid=texture2D(uNoise,P*.083).rgb;
  float close=1.-smoothstep(25.,75.,dist);
  c*=.90+.20*wide.r+.10*(mid.g-.5);
  c*=mix(vec3(1.03,1.,.96),vec3(1.0,1.,1.0),smoothstep(.35,.65,wide.g));
  if(ribbon){
    float across=lane.r*7.97,x=abs(abs(fract(across)-.5)-.235),main=lane.b;
    float blur=clamp(fwidth(across)*1.4,0.,1.);
    float rut=(1.-smoothstep(.03,.16,x+.05*(mid.r-.5)))*(1.-smoothstep(.2,.7,blur));
    float oil=1.-smoothstep(.0,.14,abs(fract(across)-.5));
    c*=1.-(.04+.07*main)*rut-.05*oil*main;
    float edge=min(lane.g,1.-lane.g);
    if(close>0.){
      // Bitumen in the cracks.
      vec4 vein=texture2D(uNoise,P*.021+vec2(mid.g,mid.b)*.012);
      c*=1.-.26*close*smoothstep(.975,.995,vein.a)*smoothstep(.45,.6,wide.b);
    }
    float dirt=1.-smoothstep(.012,.075,edge+.03*(mid.r-.5));
    c=mix(c,c*vec3(.74,.70,.62),dirt*.3);
  }
  float grain=texture2D(uAsphalt,P*.285).r;
  return c*(.44+2.25*grain);
}
// Stones in rows along the road: q in stones, the tone of each and a dark joint that fades with distance.
vec3 stonework(vec3 c,vec2 q,vec2 size,float tone,float dist){
  q.x+=.5*mod(floor(q.y),2.);
  vec2 f=abs(fract(q)-.5),cell=floor(q);
  vec2 w=fwidth(q)*.7+.012/size;
  float joint=max(smoothstep(.5-w.x,.5,f.x)*min(1.,.02/(size.x*w.x)),smoothstep(.5-w.y,.5,f.y)*min(1.,.02/(size.y*w.y)));
  float h=hash(cell);
  float seen=1.-smoothstep(18.,60.,dist);
  c*=1.+seen*tone*(h-.5);
  return c*(1.-.30*joint*seen);
}
// The river: dark and clear below, the sky on top, with slow ripples.
vec3 river(vec2 P,vec3 V,float dist){
  vec2 a=texture2D(uNoise,P*.031+vec2(.6,.25)*uTime*.006).gb,b=texture2D(uNoise,P.yx*.083-vec2(.3,.5)*uTime*.011).gb;
  vec2 tilt=(a+b-1.)*mix(.16,.05,smoothstep(15.,100.,dist));
  vec3 N=normalize(vec3(tilt.x,1.,tilt.y)),R=reflect(V,N);
  float up=clamp(R.y,0.,1.),fresnel=.16+.84*pow(1.-clamp(-dot(V,N),0.,1.),3.2);
  vec3 sky=mix(uSkyHorizon,uSkyTop,pow(up,.55));
  // Cooler than the sky: under an orange evening the river would look like bare ground.
  sky=mix(sky,dot(sky,vec3(.3,.6,.1))*vec3(.62,.98,1.30),.62)*(.86+.9*(a.y-.5)+.5*(b.x-.5));
  vec3 bed=mix(vec3(.11,.22,.25),vec3(.17,.30,.32),a.x)*uDay;
  vec3 glint=uSunColor*pow(max(0.,dot(R,uSunDir)),140.)*1.2;
  return mix(bed,sky*.86,clamp(fresnel,0.,.85))+glint;
}
void main(){
 vec2 P=vWorld.xz;
 vec3 c=vPaint.rgb;
 float kind=floor(vPaint.a*255.+.5),dist=length(vRel);
 vec3 lane=vPaint.rgb;
 bool ribbon=kind>=64.,road=ribbon||kind==1.;
 vec2 dir=vec2(1.,0.);
 float wide=lane.b*12.75;
 if(ribbon){
   float turn=mod(kind-64.,96.)*(3.14159/90.);
   dir=vec2(cos(turn),sin(turn));
   c=kind<160.?ASPHALT:SETTS; kind=kind<160.?1.:6.;
 } else if(kind==15.||kind==16.){
   float turn=lane.r*3.14159;
   dir=vec2(cos(turn),sin(turn));
   c=kind==15.?vec3(.655,.635,.595):vec3(.70,.685,.655);
 }
 vec2 m=(P-uCentre)/224.;
 float w=1.-smoothstep(.38,.5,max(abs(m.x),abs(m.y)));
 vec3 mask=texture2D(uMask,m+.5).rgb;
 float spring=uYear.x,autumn=uYear.y,winter=uYear.z;
 vec3 N=vec3(0.,1.,0.);
 float wood=0.,wetness=0.;
 { N=normalize(cross(dFdx(vRel),dFdy(vRel))); if(dot(N,vRel)>0.) N=-N; }
 float light=dot(c,vec3(.3,.59,.11));
 float close=1.-smoothstep(8.,30.,dist);
 // Each surface uses the same world coordinates in neighbouring cells.
 if (kind==1.) {
   c=asphalt(ASPHALT,P,lane,dist,ribbon);
 } else if(kind==14.) {
   // Paint that has been driven over.
   vec2 worn=vec2(texture2D(uNoise,P*.93).b,texture2D(uAsphalt,P*.285).r);
   float gone=smoothstep(.46,.80,worn.x*.8+(worn.y-.25)*3.4)*(1.-.6*smoothstep(15.,50.,dist));
   c=mix(vec3(.83,.82,.77)*(.92+.12*texture2D(uNoise,P*.09).r),ASPHALT*1.12,.08+.42*gone);
 } else if(kind==15.||kind==16.) {
   float along=dot(vNear,dir),mid=texture2D(uNoise,P*.11).g,broad=texture2D(uNoise,P*.017).r;
   c*=.88+.14*broad+.10*mid;
   if(kind==16.) c=stonework(c,vec2(along,.5),vec2(1.,9.),.10,dist);
   else {
     float a=lane.g*wide;
     c=stonework(c,vec2(along/.5,a/.32),vec2(.5,.32),.10,dist);
     c=mix(c,c*vec3(.80,.78,.72),.7*smoothstep(.45,.8,mid*.6+broad*.4)*(1.-smoothstep(.0,.5,min(a,wide-a))));
     if(autumn>.5) c=litter(c,P,.07*smoothstep(.35,.7,texture2D(uNoise,P*.021).r),dist);
   }
   c*=.72+1.1*texture2D(uAsphalt,P*.4).r;
 } else if (kind==2. || kind==3.) {
   c *= (.49 + .84*texture2D(uPavement,P*.28).rgb)*(.90+.16*texture2D(uNoise,P*.017).r);
   if(autumn>.5) c=litter(c,P,.07*smoothstep(.35,.7,texture2D(uNoise,P*.021).r),dist);
 } else if(kind==4.) {
   // Fields of corn are yellower than any meadow.
   float corn=smoothstep(.0,.025,c.r-c.g)*smoothstep(.14,.24,c.r-c.b);
   vec3 mid=texture2D(uNoise,P*.019).rgb;
   vec3 broad=texture2D(uNoise,P*.0037).rgb;
   // Yards, halls and railway land: old asphalt and trodden gravel in large patches, weeds along their seams.
   float yard=smoothstep(.84,.92,c.b/c.g),lit4=light;
   // The floor of a wood, and far away the wood itself.
   wood=1.-smoothstep(.66,.76,c.r/c.g);
   float rows=.5+.5*sin(dot(P,vec2(.80,.60))*7.4);
   rows=mix(rows,.5,smoothstep(30.,90.,dist));
   if(spring>.5) c=mix(c*vec3(.95,1.02,.80),mix(vec3(.52,.70,.33),vec3(.93,.84,.22),smoothstep(.5,.56,broad.b)),corn*.85);
   if(autumn>.5) c=mix(mix(c*vec3(1.05,.97,.80),light*vec3(1.12,1.06,.66),.3),vec3(.58,.45,.31)*(.86+.24*rows),corn);
   if(winter>.5) c=mix(mix(c,light*vec3(1.08,1.01,.80),.66)*.93,vec3(.50,.41,.32)*(.84+.26*rows),corn);
   if(wood>0.&&!spruceStand(P)){
     float who=hash(floor(P/9.+broad.rg)),k=light/.41;
     if(spring>.5) c*=mix(vec3(1.),vec3(1.2,1.15,.9),wood*who);
     if(autumn>.5) c=mix(c,k*(who<.3?vec3(.44,.46,.20):who<.6?vec3(.68,.50,.18):vec3(.62,.34,.15)),wood);
     if(winter>.5) c=mix(c,k*vec3(.45,.37,.31)*(.85+.3*who),wood);
   }
   c *= (.38 + texture2D(uGround,P*.085).rgb*vec3(1.,.98,1.16))*(.80+.40*mid.r);
   // Meadows are never one green: dry and lush patches, and blades close by.
   c = mix(vec3(dot(c,vec3(.3,.59,.11))),c,.90)*vec3(.80,.73,.72);
   c *= mix(vec3(1.04,.99,.88),vec3(.92,1.,.90),smoothstep(.35,.65,broad.g));
   c *= 1.+close*(texture2D(uLeaves,P*1.13).r-.58)*.15;
   if(autumn>.5) c=litter(c,P,.05+.30*mask.r*w+.16*smoothstep(.45,.75,mid.g),dist);
   if(yard>0.){
     float patch4=texture2D(uNoise,P*.0083).r*.6+mid.g*.4,stony=smoothstep(.46,.50,patch4),grit=texture2D(uAsphalt,P*.5).r;
     vec3 ground4=mix(vec3(.46,.46,.47)*(.62+1.5*grit),vec3(.63,.59,.52)*(.50+1.9*grit),stony)*(.86+.28*texture2D(uNoise,P*.061).b);
     float green=(1.-smoothstep(.0,.035,abs(patch4-.48)))*smoothstep(.42,.60,texture2D(uNoise,P*.13).g)*(1.-.6*winter);
     ground4=mix(ground4,vec3(.45,.52,.28)*(.6+.7*texture2D(uLeaves,P*.5).r),green*.8);
     c=mix(c,ground4*min(1.15,lit4/.68),yard);
   }
   c=mix(c,vec3(.69,.67,.61),mask.g*w*.9);
 } else if(kind==5.) {
   c=river(P,vRel/dist,dist);
 } else if(kind==6.) {
   c *= .5+texture2D(uCobble,P*.36).rgb;
 } else if(kind==7.||kind==10.) {
   // Hedges (10) and the roof of the forest: leaves, projected along the steepest axis.
   vec2 uv=N.y>=max(abs(N.x),abs(N.z))?P:abs(N.x)>abs(N.z)?vWorld.zy:vWorld.xy;
   float near=texture2D(uLeaves,uv*.26).r,clump=texture2D(uLeaves,uv*.047).r;
   float leaves=.42+.6*mix(near,.55,smoothstep(40.,140.,dist))+.5*clump;
   if(kind==7.){
     vec2 crown=P/8.+vec2(clump,near)*.5;
     float who=mix(hash(floor(crown)),texture2D(uNoise,P*.006).g,.35);
     if(!spruceStand(P)){
       float k=light/.36;
       if(spring>.5) c*=mix(vec3(1.18,1.22,.72),vec3(1.40,1.32,.92),who);
       if(autumn>.5) c=k*(who<.3?vec3(.40,.44,.17):who<.55?vec3(.70,.52,.17):who<.8?vec3(.66,.36,.14):vec3(.50,.25,.13));
       // Bare crowns from outside: a brown-grey mist of twigs with dark gaps.
       if(winter>.5){
         // Upright stems on the sides, a fine net of twigs on top.
         vec2 st=abs(N.y)<.35?uv*vec2(.62,.03):uv*vec2(.71,.53);
         near=mix(smoothstep(.36,.66,texture2D(uNoise,st).g*.65+texture2D(uNoise,st*3.1).r*.35),.5,smoothstep(40.,140.,dist));
         c=k*mix(vec3(.43,.385,.35),vec3(.50,.43,.39),who); leaves=.45+.6*near+.35*clump;
       }
     } else if(winter>.5) c*=vec3(.62,.78,.86);
   } else {
     float who=hash(floor(P/13.));
     c*=mix(vec3(1.22,1.10,.98),vec3(1.05,1.10,1.),who);
     if(spring>.5) c*=vec3(1.12,1.14,.80);
     if(autumn>.5) c=mix(c,light*(who<.5?vec3(1.5,.95,.36):vec3(1.25,1.0,.5)),step(.35,who)*.75);
     // Beech keeps its dry leaves, box and laurel stay green.
     if(winter>.5) c=mix(c*vec3(.80,.84,.86),light*vec3(1.35,.92,.62),step(.45,who)*.85);
   }
   c*=leaves;
   if(uSnow>0.){
     // The crowns of a wood stay dark from the side, only their tops are dusted.
     float lie=kind==7.?(.16+.42*smoothstep(.45,.75,mix(near,clump,smoothstep(40.,160.,dist))))*smoothstep(.2,.8,N.y):smoothstep(.45,.75,N.y+(near-.5)*.5)*.95+.18*smoothstep(.6,.75,near);
     c=mix(c,vec3(.84,.87,.90)*(.80+.26*near),lie);
   }
 } else if(kind==11.) {
   // Vines: leaves in summer, gold in autumn, bare shoots on the wires in winter.
   if(spring>.5) c*=vec3(1.1,1.15,.8);
   if(autumn>.5) c=light*mix(vec3(1.75,1.15,.32),vec3(1.7,.72,.28),step(.7,hash(floor(P/21.))))
     *mix(.55+.8*texture2D(uLeaves,vec2(P.x+P.y,vWorld.y*1.3)*.3).r,.92,smoothstep(30.,110.,dist));
   if(winter>.5){
     float along=(P.x+P.y)*3.1+vWorld.y*1.7;
     if(abs(fract(along)-.5)>.17&&abs(fract(vWorld.y*2.6)-.5)>.06&&dist<90.) discard;
     c=mix(vec3(.38,.30,.24),vec3(.84,.87,.90),uSnow*.45*step(.5,fract(along*.5)));
   }
 } else if(kind==17.) {
   // Concrete: the boards and the joints of the formwork, water marks under the edge.
   bool flat17=abs(N.y)>.6;
   vec2 uv=flat17?P:vec2(dot(vNear,normalize(vec2(N.z,-N.x)+1e-4)),vWorld.y);
   float tone=texture2D(uNoise,uv*.031).r,spot=texture2D(uNoise,uv*.19).g,near17=1.-smoothstep(30.,110.,dist);
   c*=.86+.18*tone+.14*spot;
   c*=.82+.6*texture2D(uAsphalt,uv*.5).r;
   if(!flat17) c*=1.-.24*smoothstep(.5,.74,texture2D(uNoise,vec2(uv.x*.27,uv.y*.035)).g);
   vec2 f=abs(fract(uv/vec2(3.,1.25))-.5),e=fwidth(uv)/vec2(3.,1.25)+vec2(.006,.014);
   if(!flat17) c*=1.-.24*near17*max(smoothstep(.5-e.x,.5,f.x),smoothstep(.5-e.y,.5,f.y));
 } else if(kind==18.) {
   // Gravel along the tracks: rusty and dark between the rails, green where nobody walks.
   vec3 spread=texture2D(uNoise,P*.043).rgb,broad18=texture2D(uNoise,P*.0071).rgb;
   c=mix(vec3(.55,.52,.48),vec3(.47,.40,.34),smoothstep(.35,.7,broad18.r))*(.84+.3*spread.g);
   c*=.55+1.75*texture2D(uAsphalt,P*.62).r;
   c*=1.+close*.5*(hash(floor(P*17.))-.5);
   float weeds=smoothstep(.56,.70,spread.b*.55+broad18.g*.5)*(1.-.5*winter);
   c=mix(c,mix(vec3(.43,.50,.27),vec3(.55,.52,.32),spread.r)*(.62+.66*texture2D(uLeaves,P*.5).r),weeds*.85);
 } else if(kind==8.||kind==9.) {
   // A flower bed, or the stones of an old garden wall.
   float close=1.-smoothstep(25.,60.,dist);
   vec2 uv=abs(N.y)>.6?P:vec2(dot(P,normalize(vec2(N.z,-N.x)+1e-4)),vWorld.y);
   if(kind==8.){
     float bloom=step(.52+.3*autumn+winter,hash(floor(uv*11.)));
     vec3 bed=mix(vec3(.27,.43,.18),vec3(.36,.29,.22),max(winter,autumn*.5));
     c=mix(bed*(.7+.6*texture2D(uLeaves,uv*.4).r),c,mix(.5*(1.-winter),bloom,close));
   } else {
     float row=floor(uv.y/.21);
     vec2 cell=vec2(uv.x/.46+fract(row*.37)*3.,uv.y/.21),f=fract(cell);
     float tone=fract(sin(dot(floor(cell),vec2(41.3,17.7)))*4758.5);
     float joint=max(step(f.x,.06),step(f.y,.12));
     c*=mix(1.,(.84+.3*tone)*(1.-.3*joint),close);
   }
 }
 bool yardRoad=ribbon&&lane.b<.12;                        // a delivery road over a painted square is not seen
 if(kind==2.||kind==4.||yardRoad){
   if(!yardRoad) c=mix(c,mask.b>.65?vec3(.62,.35,.30):vec3(.42,.44,.47),w*min(1.,mask.b*1.9));
   if(uBounds.z>0.){
     vec2 uv=(P-uBounds.xy)/uBounds.zw;
     if(min(uv.x,uv.y)>=0. && max(uv.x,uv.y)<=1.){
       vec4 area=texture2D(uCampus,uv);
       // Squares and yards are asphalt or small stones of their own colour, lawns stay as they are.
       vec3 tone=texture2D(uNoise,P*.013).rgb,spot=texture2D(uNoise,P*.11).rgb;
       float hard=step(area.g,max(area.r,area.b)*1.04);
       area.rgb*=mix(1.,(.87+.16*tone.r+.08*spot.g)*(.72+1.1*texture2D(uAsphalt,P*.4).r),hard);
       c=mix(c,area.rgb,area.a);
       if(hard*area.a>.5) kind=2.;                          // in rain and snow it is paving too, whatever lies below
     }
   }
 }
  if(uWet>.3&&(kind==1.||kind==6.||kind==2.||(kind>=14.&&kind<17.))){
   // Wet stone is darker and holds the sky, most of all in the hollows.
   float pool=smoothstep(.45,.70,texture2D(uNoise,P*.061).r*.6+texture2D(uNoise,P*.19).g*.4);
   float low=1.-clamp(-vRel.y/dist,0.,1.);
   wetness=uWet*(.25+.75*pool)*(.14+.86*pow(low,3.))*(kind==1.?1.:.55);
   c*=1.-.48*uWet;
 }
 if(uSnow>0.&&kind!=5.&&kind!=7.&&kind!=10.&&kind!=11.){
   vec3 n1=texture2D(uNoise,P*.043).rgb,n2=texture2D(uNoise,P*.31).rgb;
   float grain=mix(n2.r,.5,smoothstep(20.,60.,dist));
   vec3 snow=vec3(.775,.81,.845)*(.91+.12*n1.g+.08*grain);
   float deep=1.,slush=0.;
   if(kind==4.){
     // Dry stalks look through, the edge of a field shows, a wood keeps some snow off its floor.
     float stalks=texture2D(uLeaves,P*.83).r;
     deep=1.-smoothstep(.70,.86,stalks)*close*(.25+.5*n1.b);
     c=mix(c,vec3(.40,.36,.33),wood*.7);
     deep*=1.-wood*mix(.55*smoothstep(.42,.75,n2.g*.6+n1.g*.4),.55,smoothstep(40.,160.,dist));
     float path=mask.g*w;
     snow=mix(snow,vec3(.72,.76,.82),path*.5); deep-=path*.22*smoothstep(.4,.7,n2.g);
   } else if(kind==1.||kind==6.){
     if(ribbon){
       float across=lane.r*7.97+.07*(texture2D(uNoise,P*.013).g-.5),x=abs(abs(fract(across)-.5)-.235);
       float blur=clamp(fwidth(across)*1.4,0.,1.),main=lane.b;
       float wide=mix(.06,.135,main)+.07*(n1.r-.5)+.05*(n2.b-.5)*close;
       float rut=mix(1.-smoothstep(wide-.02,wide+.06,x),4.*wide,smoothstep(.15,.6,blur));
       // Along the edge the plough leaves a bank.
       float bank=1.-smoothstep(.02,.075,min(lane.g,1.-lane.g)+.06*(n1.g-.5));
       deep=mix(1.,mix(.95,.42,smoothstep(.2,.95,main)),1.-bank);
       deep*=.55+.9*mix(n2.g,n1.g,.35);
       deep*=1.-rut*mix(.60,.93,main);
       slush=main*(1.-bank)*.8+.1;
     } else { deep=.25+.5*smoothstep(.3,.7,n1.g*.6+n2.g*.4); slush=.55; }
     c*=.80;
   } else if(kind==14.){
     if(n2.g*.5+n1.r*.5>.56) discard;
     deep=.12;
   } else if(kind==2.||kind==3.||kind==15.||kind==16.){
     c*=vec3(.84,.89,.97); deep=.95-.4*smoothstep(.52,.74,n1.r*.45+n2.r*.55); slush=.15;
   } else {
     deep=snowCover(N,vWorld);
     c=mix(c,c*.93,1.-deep);
   }
   // The tracks of the player: pressed snow, or the road under it.
   vec2 tr=(vRel.xz+uTrail.xy)*uTrail.z;
   if(uTrail.z>0.&&max(abs(tr.x),abs(tr.y))<.49&&(kind==1.||kind==2.||kind==3.||kind==4.||kind==6.||kind>=14.)){
     float here=texture2D(uTracks,tr+.5).r;
     vec2 e=vec2(.09*uTrail.z,0.);
     vec2 slope=vec2(texture2D(uTracks,tr+.5+e).r-here,texture2D(uTracks,tr+.5+e.yx).r-here);
     float groove=smoothstep(.22,.55,here);
     snow*=1.+dot(slope,uSunDir.xz)*.42*uShade;
     snow=mix(snow,kind==4.?vec3(.60,.65,.76):vec3(.52,.55,.61),groove*.85);
     deep*=1.-groove*(kind==4.?.1:.55);
   }
   snow=mix(snow,vec3(.62,.63,.65),clamp(slush,0.,1.)*.75);
   c=mix(c,snow,clamp(deep,0.,1.));
 }
 vec3 dark=c;
 // The foot of a wall and the ground under a crown get less of the sky.
 float open=1.-.42*mask.r*w;
 vec3 up=vec3(0.,1.,0.);
 float steep=1.-smoothstep(.72,.90,N.y);
 float sunny=mix(1.,smoothstep(-.1,.75,dot(N,uSunDir)),steep);
 if(sunny>0.) sunny*=sunShadowAt(vRel,normalize(mix(up,N,steep)));
 vec3 lamps=lampLight(vWorld,N);
 // The pools of light under the street lamps.
 if(uNight>.05) for(int i=0;i<12;i++){
   vec3 d=(uPools[i].xyz-vRel)*vec3(1.,.6,1.);
   lamps+=vec3(1.,.72,.40)*uPools[i].w*uNight/(1.+dot(d,d)*dot(d,d)*.0011);
 }
 c=c*mix(uShadeDay*open*mix(1.,.86,steep),uDay*mix(1.,open,.35),sunny);
 c=mix(c,mix(uSkyHorizon,uSkyTop,.25)*.95,wetness);
 if(kind==5.) c=dark;
 c=grade(c)+dark*lamps;
 gl_FragColor=vec4(mix(c,uFogColor,vFog),1.);
}`;

export function groundPaint(day, world) {
  const mask = document.createElement('canvas');
  mask.width = mask.height = 512;
  const g = mask.getContext('2d', { alpha: false }),
    texture = new T.CanvasTexture(mask);
  texture.flipY = false;
  texture.generateMipmaps = false;
  texture.minFilter = T.LinearFilter;
  const centre = new T.Vector2(-10000, -10000);
  const { asphalt, pavement, cobble, ground, noise } = day.textures;
  const material = new T.ShaderMaterial({
    uniforms: {
      ...day.env.uniforms,
      uAsphalt: { value: asphalt },
      uPavement: { value: pavement },
      uGround: { value: ground },
      uNoise: { value: noise },
      uCobble: { value: cobble },
      uLeaves: { value: day.leaves },
      uCentre: { value: centre },
      uMask: { value: texture },
      uCampus: { value: null },
      uBounds: { value: new T.Vector4(0, 0, 0, 0) },
    },
    side: T.DoubleSide,
    vertexShader: vertex,
    fragmentShader: fragment,
  });
  let total = 0;
  function update(s, town, blocks, campus) {
    material.uniforms.uCampus.value = campus?.userData.paint || null;
    const bounds = material.uniforms.uBounds.value;
    if (campus) bounds.copy(campus.userData.bounds);
    else bounds.set(0, 0, 0, 0);
    for (const b of blocks.values()) if (b.detail) b.meshes[0].layers.enable(STILL);
    const known = town.all.size + [...blocks.values()].filter((b) => b.life).length;
    if (total === known && Math.hypot(s.x - centre.x, s.z - centre.y) < 26) return;
    total = known;
    centre.set(Math.floor(s.x), Math.floor(s.z));
    const k = mask.width / 224;
    g.setTransform(k, 0, 0, k, k * (112 - centre.x), k * (112 - centre.y));
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'black';
    g.fillRect(centre.x - 113, centre.y - 113, 226, 226);
    g.globalCompositeOperation = 'lighten';
    g.lineJoin = g.lineCap = 'round';
    function line(color, width) {
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    }
    function crown(x, z, h, width) {
      if (Math.abs(x - centre.x) > 122 || Math.abs(z - centre.y) > 122) return;
      const r = width ? width * 0.5 : h * 0.34;
      for (const [k, tone] of [[1.25, '#380000'], [1, '#6c0000'], [0.62, '#a00000']]) {
        g.beginPath();
        g.arc(x, z, r * k, 0, Math.PI * 2);
        g.fillStyle = tone;
        g.fill();
      }
    }
    // Continue the paving around the clipped ends of footways at junctions.
    for (const e of world.area(s.x, s.z, 120)) {
      if (!(e.flags & 3) || e.tube || e.bridge) continue;
      g.beginPath();
      g.moveTo(e.a.x, e.a.z);
      g.lineTo(e.b.x, e.b.z);
      line('#00e800', e.w * 2 + 3.26);
    }
    world.verges.paint(g, s);
    for (const c of town.all) {
      if (Math.abs(c.x - centre.x) > 225 || Math.abs(c.z - centre.y) > 225) continue;
      for (const b of c.items) {
        const p = b.pts;
        g.beginPath();
        for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
        g.closePath();
        line('#005b00', 6.8);
        line('#00ad00', 4.7);
        line('#40d400', 3);
        line('#7cd400', 1.7);
        line('#c4d400', 0.8);
      }
      for (const t of c.trees) crown(...t);
    }
    for (const b of blocks.values()) {
      if (!b.detail || Math.abs(b.x + 125 - s.x) > 258 || Math.abs(b.z + 125 - s.z) > 258) continue;
      g.fillStyle = '#00f400';
      for (const ring of b.life?.paving || []) {
        g.beginPath();
        for (const p of ring) g.lineTo(...p);
        g.fill();
      }
      for (const [x, y, z, h] of b.grove || []) crown(x, z, h || 8);
    }
    texture.needsUpdate = true;
  }
  return { material, update };
}
