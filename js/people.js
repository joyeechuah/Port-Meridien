// Port Meridien: The HUD, on foot, the police, the pistol and health, pedestrians, and the harbour boat.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope (see docs/CODE_LAYOUT.md).
"use strict";
if(window.__gameOff)throw window.__gameOff;
/* ================================================================ HUD + MAIN LOOP */
let hudT=0,waterT=0;
// the on-screen brake also reverses when pressed again once the car has stopped, so its label says which it will do; the first time
// it reverses in a session, a message says so
let padRevShown=false;
// how long the ASSIST: SLOWING cue stays up after the assist lets go, so it doesn't flicker as the limit comes and goes
let assistCueT=0;
function assistCue(on){if($("assistCue").classList.contains("hide")===on){show("assistCue",on);$("bG").classList.toggle("held",on)}}
function updateHUD(dt){
  const damage=$("damageHud"),amount=damagePct(),label="DAMAGE "+amount+"% · REPAIR";
  // (shown or hidden every time, not only when the label changes: repaired and hit back to the same percentage before
  // the HUD caught up, the chip stayed hidden; Codex's audit)
  show("damageHud",amount>0);
  if(damage.textContent!==label){damage.textContent=label;
    damage.classList.toggle("high",amount>=60);damage.classList.toggle("critical",amount>=90);
    damage.setAttribute("aria-label","Vehicle damage "+amount+" percent. Open repair options.");}
  const cd=curCar(),vF=speedF(),kph=Math.abs(vF)*3.6,gi=gearInfo(kph,cd.top,vF<-.5);
  const bB=$("bB"),rev=vF<=REVERSE_STOP&&!(P.brkHold&&kB())&&!(kG()&&kB())&&!slidingAcross(),lbl=rev?"REVERSE":"BRAKE";if(bB.textContent!==lbl){bB.textContent=lbl;bB.classList.toggle("rev",rev)}
  if(rev&&pad.B&&vF<-.5&&!padRevShown&&!ev){padRevShown=true;toast("REVERSING","Stopped, press REVERSE again to back up. While you're moving forward the same button brakes")}
  // the gears go by the speed along its nose (kph), the dials by the speed over the ground
  drawSpeedo(carKph(),gi.rpm*8,gi.g);
  // the assist cutting the throttle or braking with GAS held: the car isn't broken, so the HUD says who is slowing it
  assistCueT=P.aCut?.6:Math.max(0,assistCueT-dt);
  assistCue(assistCueT>0);
  if(camMode===3)drawGauges(carKph(),gi.rpm*8,gi.g);
  const fr=$("streak");fr.classList.toggle("off",!(FR.pts>0&&!ev));
  if(FR.pts>0){$("frLab").textContent=FR.label;$("frPts").textContent=fmtCr(FR.pts);$("frMul").textContent="x"+FR.mult.toFixed(2).replace(/0$/,"");$("frBar").style.width=clamp(FR.timer/4,0,1)*100+"%"}
  hudT-=dt;if(hudT<=0){hudT=.4;$("zone").textContent=zoneAt(P.x,P.z);hudClock();if($("toasts").children.length)toastFit();
    if(testDrive){const t=Math.max(0,Math.ceil(testDrive.t)),mm=Math.floor(t/60),ss=t%60;$("tdT").textContent=mm+":"+(ss<10?"0":"")+ss}}
  $("mblur").style.opacity=clamp((kph-110)/170,0,1);
  $("vig").style.opacity=.35+Math.min(.4,kph/700);
  const vS=P.vx*-Math.cos(P.h)+P.vz*Math.sin(P.h),slip=Math.abs(vS)+(kB()&&vF>12?4:0)+(kH()&&Math.abs(vF)>8?5:0);
  // a brief red edge only for a real crash; none with FLASHES OFF, which promises no red flash when you're hit (it
  // used to cover only gunshots, and a crash still flashed the screen red)
  P.flashT=Math.max(0,(P.flashT||0)-dt);P.scrape=(P.scrape||0)*Math.exp(-dt*7);
  drawDamageEdge(P.flashT*.4);
  const surf=P.onRoad?0:P.nr&&P.nr.d<P.nr.e.half+2.2?1:2;
  audioUpd(gi.rpm,gi.n,P.thr>0?P.thr:kB()&&!P.brkHold&&!kG()&&vF<-.5?.45:0,slip,surf,Math.abs(vF),P.scrape);
}
/* ================================================================ ON FOOT */
// Getting out of the car and walking. The game stays in the DRIVE state: while FOOT.on, driveUpdate runs footUpdate
// in place of the car's physics, the car stays where it was left, and the camera follows the walker.
// Controls are the driving ones: gas walks, brake steps back, steering turns, the handbrake (or Shift) runs.
// stop: seconds left of braking to a stop before getting out (GET OUT pressed while the car was still rolling)
const FOOT={on:false,x:0,z:0,y:0,h:0,v:0,ph:0,m:null,cy:0,car:[0,0],hudT:0,stop:0,cp:new THREE.Vector3(),cl:new THREE.Vector3(),boom:0};
// exitMax: the fastest the car may be rolling as you get out. Up to stopMax, GET OUT stops the car for you first
const FOOT_V={walk:1.9,run:5.4,back:1.2,turn:2.5,r:.35,reach:3.4,exitMax:6,stopMax:60};
// on the stick you turn to face where it points by the shortest way round, at 630 degrees a second: quick, never a
// snap (you used to face the new way in the same frame)
const FOOT_TURN=11;
// the camera on foot, behind you and looking past you at the road ahead: dist and height (m) from your feet, pivot the
// chest height a lamp post or palm in between is measured from, pitch (rad) its look down, and how it follows you
// round: settle (s) the time constant it eases in with, maxRate (rad/s) the fastest it ever turns (120 degrees a second).
// At -0.13 rad (about 7 degrees down) someone you stop to talk to stands above the talk panel on a phone held
// sideways, as before playtest 3; at -0.07 their head slipped under its top on Linux's wider fallback font
const FOOT_CAM={dist:3.8,height:1.9,pivot:1.5,pitch:-.13,ahead:8,settle:.4,maxRate:2.1};
// the stride: hip to sole is 0.92 m. Each leg swings out at most 0.45 rad at a walk and 0.55 rad at a run, and the
// hips drop as the legs part, so the foot on the ground stays on it
const FOOT_LEG=.92,FOOT_STRIDE={walk:.45,run:.55};
const footStride=v=>v<.05?0:Math.min(1,v/.8)*lerp(FOOT_STRIDE.walk,FOOT_STRIDE.run,clamp((v-FOOT_V.walk)/(FOOT_V.run-FOOT_V.walk),0,1));
// one step's length at speed v: the stride cycle advances by it, so the planted foot doesn't skate
const footStep=v=>Math.max(.3,2*FOOT_LEG*Math.sin(footStride(v)));
const footTurn=(a,b,max)=>wrapA(a+clamp(wrapA(b-a),-max,max));
// The lowest point of one shoe's sole in the walker's own space, for a leg swung by `leg`, its knee bent by `knee`
// and the walker leaning by ax and rolling by az. footModel's shoe sits 0.475 m below the knee, its sole running
// from 0.087 m behind to 0.185 m ahead; the heel or the toe dips below the ankle as the leg swings, which a
// straight-leg hip drop missed (the soles sank up to 9 cm into the paving at a run)
const FOOT_SOLE={below:.475,heel:-.087,toe:.185,knee:.44};
function footSoleY(side,leg,knee,ax,az){
  const x=side*.092;let lo=Infinity;
  for(const z0 of [FOOT_SOLE.heel,FOOT_SOLE.toe]){
    const yk=-FOOT_SOLE.below*Math.cos(knee)-z0*Math.sin(knee)-FOOT_SOLE.knee,zk=-FOOT_SOLE.below*Math.sin(knee)+z0*Math.cos(knee);
    const y=yk*Math.cos(leg)-zk*Math.sin(leg)+FOOT_LEG,z=yk*Math.sin(leg)+zk*Math.cos(leg);
    const yr=x*Math.sin(az)+y*Math.cos(az);
    lo=Math.min(lo,yr*Math.cos(ax)-z*Math.sin(ax));
  }
  return lo;
}
const FOOT_SOLE_REST=footSoleY(1,0,0,0,0);
// a simple figure, 1.76 m tall, standing on the group's origin and facing +z; legs and arms swing from hip and shoulder
/* Faces: painted onto the front of the head, the eyes with whites, a coloured iris, a pupil and a catchlight, so a
   face reads as a person at phone size (built from tiny shapes it read as a mannequin: Jo Yee, 19 Nov). Stylized:
   eyes a little larger than life. Each face has an open and a closed (blinking) texture; they are made once per look
   and shared. The canvas is the head sphere's own UV layout (equirectangular), with the front of the face at u = 0.25 */
const FACES=new Map(),FACE_IRIS=[0x5a3a22,0x3b2616,0x7a6233,0x5f7f93];
function faceTex(skin,hair,iris,big){
  const key=[skin,hair,iris,big].join(",");if(FACES.has(key))return FACES.get(key);
  const W=big?512:256,H=W/2,k=W/512,hex=n=>"#"+n.toString(16).padStart(6,"0");
  const mix=(a,b,t)=>{const c=i=>Math.round(((a>>i)&255)*(1-t)+((b>>i)&255)*t);return(c(16)<<16)|(c(8)<<8)|c(0)};
  const draw=closed=>{
    const cv=document.createElement("canvas");cv.width=W;cv.height=H;const c=cv.getContext("2d");
    c.fillStyle=hex(skin);c.fillRect(0,0,W,H);
    const cx=W*.25,ey=H*.462,dx=W*.06,E=15.5*k;
    const glow=(x,y,r,col,a)=>{const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col.replace("A",a));g.addColorStop(1,col.replace("A",0));c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)};
    const shade="rgba(70,35,20,A)";
    // soft shading: brow socket depth, warm cheek blush, subtle nasal contour and jaw underside
    for(const s of[-1,1]){glow(cx+s*dx,ey-5*k,20*k,shade,.13);glow(cx+s*W*.09,H*.568,22*k,"rgba(218,98,86,A)",.18);glow(cx+s*dx,ey+E*.85,12*k,shade,.06)}
    glow(cx,H*.73,28*k,shade,.07);glow(cx,H*.39,24*k,"rgba(255,244,232,A)",.1);
    // the nose is mostly in the head's shape (faceGeometry); paint soft bridge depth, nostrils and a warm tip highlight
    glow(cx+4.5*k,H*.515,7.5*k,shade,.09);glow(cx-4.5*k,H*.515,7.5*k,shade,.06);glow(cx,H*.568,7.5*k,shade,.11);
    c.fillStyle="rgba(70,32,22,.22)";for(const s of[-1,1]){c.beginPath();c.ellipse(cx+s*3.4*k,H*.567,1.9*k,1.1*k,0,0,7);c.fill()}
    glow(cx-k,H*.545,5.5*k,"rgba(255,242,228,A)",.26);
    // eyebrows: natural tapered arch in the hair's colour
    c.lineCap="round";
    for(const s of[-1,1]){c.fillStyle=hex(mix(hair,skin,.12));c.beginPath();c.moveTo(cx+s*(dx-E*.88),ey-E*.96);c.quadraticCurveTo(cx+s*(dx+E*.08),ey-E*1.34,cx+s*(dx+E*1.08),ey-E*1.0);c.quadraticCurveTo(cx+s*(dx+E*.06),ey-E*1.62,cx+s*(dx-E*.84),ey-E*1.24);c.closePath();c.fill()}
    for(const s of[-1,1]){const x=cx+s*dx;
      if(closed){c.strokeStyle=hex(mix(skin,0x2a1810,.62));c.lineWidth=2.6*k;c.beginPath();c.moveTo(x+s*E,ey);c.quadraticCurveTo(x,ey+E*.45,x-s*E,ey);c.stroke();continue}
      // an almond eye, the inner corner a little lower: warm sclera, layered radial iris, pupil and dual catchlights
      const lid=()=>{c.beginPath();c.moveTo(x-s*E,ey+E*.1);c.quadraticCurveTo(x,ey-E*1.04,x+s*E,ey-E*.06)};
      c.save();lid();c.quadraticCurveTo(x,ey+E*.78,x-s*E,ey+E*.1);c.closePath();c.clip();
      c.fillStyle="#f5f0ea";c.fillRect(x-E,ey-E,2*E,2*E);
      const ig=c.createRadialGradient(x,ey+E*.14,E*.08,x,ey+E*.02,E*.52);
      ig.addColorStop(0,hex(mix(iris,0xffffff,.22)));ig.addColorStop(.68,hex(iris));ig.addColorStop(1,hex(mix(iris,0,.55)));
      c.fillStyle=ig;c.beginPath();c.arc(x,ey+E*.02,E*.51,0,7);c.fill();
      c.strokeStyle=hex(mix(iris,0,.62));c.lineWidth=1.4*k;c.stroke();
      c.fillStyle="#160e0a";c.beginPath();c.arc(x,ey+E*.02,E*.23,0,7);c.fill();
      c.fillStyle="#fff";c.beginPath();c.arc(x-E*.18,ey-E*.17,E*.13,0,7);c.fill();
      c.fillStyle="rgba(255,255,255,.65)";c.beginPath();c.arc(x+E*.16,ey+E*.14,E*.06,0,7);c.fill();
      // the upper lid's shadow on the eyeball
      const g=c.createLinearGradient(0,ey-E*.62,0,ey);g.addColorStop(0,"rgba(55,28,18,.34)");g.addColorStop(1,"rgba(55,28,18,0)");c.fillStyle=g;c.fillRect(x-E,ey-E,2*E,E);
      c.restore();
      // upper crease, defined lash line with subtle flick, and gentle lower lash contour
      c.strokeStyle="rgba(75,38,24,.28)";c.lineWidth=1.3*k;c.beginPath();c.moveTo(x-s*E*.82,ey-E*.38);c.quadraticCurveTo(x,ey-E*1.28,x+s*E*.88,ey-E*.42);c.stroke();
      c.strokeStyle="#261610";c.lineWidth=2.5*k;lid();c.stroke();
      c.lineWidth=1.6*k;c.beginPath();c.moveTo(x+s*E*.9,ey-E*.12);c.quadraticCurveTo(x+s*E*1.08,ey-E*.2,x+s*E*1.16,ey-E*.32);c.stroke();
      c.strokeStyle="rgba(90,46,35,.34)";c.lineWidth=k;c.beginPath();c.moveTo(x+s*E*.95,ey-E*.02);c.quadraticCurveTo(x,ey+E*.5,x-s*E*.8,ey+E*.12);c.stroke()}
    // lips: sculpted cupid's bow upper lip, warm fuller lower lip with soft highlight
    const ly=H*.635,lw=15*k,lip=mix(skin,0x9c4b45,.52);
    c.fillStyle=hex(mix(lip,0x3a1a14,.22));c.beginPath();c.moveTo(cx-lw,ly);c.quadraticCurveTo(cx-lw*.4,ly-4.6*k,cx,ly-2.1*k);c.quadraticCurveTo(cx+lw*.4,ly-4.6*k,cx+lw,ly);c.closePath();c.fill();
    c.fillStyle=hex(lip);c.beginPath();c.moveTo(cx-lw*.88,ly);c.quadraticCurveTo(cx,ly+5.8*k,cx+lw*.88,ly);c.closePath();c.fill();
    glow(cx,ly+2.8*k,4.2*k,"rgba(255,232,224,A)",.22);
    c.strokeStyle="rgba(60,22,18,.52)";c.lineWidth=1.2*k;c.beginPath();c.moveTo(cx-lw*1.04,ly-.8*k);c.quadraticCurveTo(cx,ly+2*k,cx+lw*1.04,ly-.8*k);c.stroke();
    const t=new THREE.CanvasTexture(cv);t.encoding=THREE.sRGBEncoding;t.anisotropy=4;return t};
  const f={open:draw(false),closed:draw(true)};FACES.set(key,f);return f;
}
// a head that blinks every 3 to 6 s, for about an eighth of a second
function faceBlink(F,dt){
  F.t-=dt;
  if(F.shut){if(F.t<=0){F.shut=false;F.m.map=F.tex.open;F.t=3+Math.random()*3}}
  else if(F.t<=0){F.shut=true;F.m.map=F.tex.closed;F.t=.12}
}
// Profiles run from the bottom up. Width and depth can vary independently. The
// vertical texture coordinate follows height so a narrow hem cannot stretch a print.
function tailoredShape(rows,segments=16){
  const g=new THREE.LatheGeometry(rows.map(([y,x])=>new THREE.Vector2(x,y)),segments);
  const p=g.attributes.position,uv=g.attributes.uv;
  for(let i=0;i<p.count;i++){
    const [y,x,depth,offset=0]=rows[i%rows.length];
    p.setXYZ(i,-p.getX(i),y,offset-(x?p.getZ(i)*depth/x:0));
    uv.setY(i,(y-rows[0][0])/(rows[rows.length-1][0]-rows[0][0]));
  }
  g.computeVertexNormals();
  // The duplicate UV seam runs down the back. Average its normals after shaping.
  const n=g.attributes.normal,last=segments*rows.length,v=new THREE.Vector3(),w=new THREE.Vector3();
  for(let j=0;j<rows.length;j++){
    v.fromBufferAttribute(n,j).add(w.fromBufferAttribute(n,last+j)).normalize();
    n.setXYZ(j,v.x,v.y,v.z);n.setXYZ(last+j,v.x,v.y,v.z);
  }
  return g;
}
// The shirt's profile from the hem up (height, half-width, half-depth, forward offset): refined athletic taper & collarbone slope
const SHIRT_ROWS=[[.902,0,0],[.902,.189,.137],[.92,.19,.136],[1.02,.175,.117],[1.12,.161,.106],[1.24,.178,.117,.006],[1.355,.203,.122,.007],[1.407,.204,.104],[1.448,.154,.082],[1.484,.064,.06]];
// The knee: the shin's top is as wide as the thigh's end and reaches a few centimetres up inside it, and the thigh
// tapers gently into the shin. A thigh wider than the shin, ending in a short cap, left a hard ring at every knee
function figureShapes(crowd){
  const profile=(rows,segments=16)=>tailoredShape(rows,crowd?8:segments);
  return {
  shirt:profile(SHIRT_ROWS,32),
  thigh:profile([[-.478,.059,.063],[-.445,.067,.074,.003],[-.38,.072,.079],[-.23,.084,.093],[-.09,.09,.099,-.004],[.026,.086,.094,-.005],[.047,.067,.071]]),
  shin:profile([[-.413,0,0],[-.413,.053,.06],[-.396,.057,.063],[-.33,.051,.057],[-.185,.064,.08,-.011],[-.1,.068,.08,-.011],[-.04,.065,.073,-.004],[0,.068,.076,.004],[.032,.066,.073,.004],[.052,.05,.052]]),
  shoe:profile([[-.475,0,0,.044],[-.475,.058,.132,.047],[-.462,.062,.136,.049],[-.436,.061,.132,.048],[-.41,.055,.106,.032],[-.386,.049,.067,.004],[-.38,.046,.06]],20),
  sleeve:profile([[-.19,0,0],[-.19,.058,.062],[-.173,.06,.065],[-.085,.063,.07],[-.018,.066,.071],[.014,.056,.062],[.035,.036,.045],[.042,0,0]]),
  upperArm:profile([[-.289,.041,.044],[-.256,.046,.049],[-.197,.049,.054],[-.124,.055,.06],[-.095,.049,.054]]),
  forearm:profile([[-.245,.026,.033],[-.215,.029,.036],[-.113,.038,.046],[-.061,.047,.051],[-.016,.044,.047],[.022,.038,.041]]),
  cuff:profile([[-.242,.034,.04],[-.224,.037,.042],[-.202,.04,.044],[-.192,.044,.05],[-.11,.05,.058],[-.025,.055,.06],[.024,.047,.05]]),
  jacketArm:profile([[-.294,.049,.052],[-.266,.053,.059],[-.18,.058,.063],[-.07,.066,.072],[-.015,.067,.072],[.02,.054,.059],[.042,0,0]]),
  // sculpted articulated hand (wrist -> palm -> tapered fingers), replacing bulbous spheres
  hand:profile([[-.332,0,0,.014],[-.33,.014,.022,.015],[-.312,.018,.027,.014],[-.288,.021,.031,.011],[-.26,.023,.033,.007],[-.238,.021,.028,.003],[-.232,0,0,.002]],12)
  };
}
const figureShape=figureShapes(false),crowdShape=figureShapes(true);
// Keep the sphere's UVs for the painted eyelids. Shape the lower jaw and give
// the bridge, nose tip, cheekbones, subtle brow ridge and chin a clean silhouette.
function faceGeometry(segments,rings){
  const geo=new THREE.SphereGeometry(1,segments,rings),p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),front=Math.max(0,z);
    const mound=(cx,cy,w,h)=>Math.exp(-(((x-cx)/w)**2+((y-cy)/h)**2));
    const nose=.048*mound(0,.0,.082,.2)+.09*mound(0,-.165,.108,.082);
    const brow=.024*mound(Math.sign(x)*.32,.28,.24,.09);
    const cheeks=.038*mound(Math.sign(x)*.45,-.12,.25,.2);
    const sockets=.038*mound(Math.sign(x)*.36,.11,.16,.09);
    const chin=.064*mound(0,-.8,.3,.14);
    p.setXYZ(i,x*(1-.14*Math.max(0,-y)**1.45),y,z+front*front*(nose+brow+cheeks-sockets+chin));
  }
  geo.computeVertexNormals();return geo;
}
const faceHeadGeo=faceGeometry(40,28),crowdHead=faceGeometry(20,14);
// A single swept hair mass follows the temples and nape. Its part and
// ridges are in the surface itself, so the silhouette works from behind too.
function hairGeometry(segments,rings,burns){
  const geo=new THREE.SphereGeometry(1,segments,rings,0,Math.PI*2,0,Math.PI*.65);
  const p=geo.attributes.position,uv=geo.attributes.uv;
  for(let i=0;i<p.count;i++){
    const t=1-uv.getY(i),phi=uv.getX(i)*2*Math.PI,side=-Math.cos(phi),front=Math.sin(phi);
    // where the hair stops, measured down from the crown: high on the forehead, a notch over each ear so the ears
    // show, lowest at the nape; a side part lets the fringe fall lower on one side
    const fringe=Math.exp(-(((side-.42)/.32)**2))*Math.max(0,front);
    // sideburns down in front of each ear (left off the crowd's coarser hair, where they would come out jagged)
    const line=1.45-.5*front-.15*Math.exp(-(((front-.05)/.28)**2))+.24*fringe+burns*Math.exp(-(((front-.3)/.12)**2));
    const angle=t*line,sin=Math.sin(angle),x=side*sin,y=Math.cos(angle),z=front*sin;
    // volume on top, swept up at the front and fuller at the back (a cap that sat on the skull read as a helmet), the
    // part on one side, fine ridges along the sweep. Toward its edge the hair lies flat on the head, so no rim stands off
    const top=Math.max(0,y),part=Math.exp(-(((x+.36-.12*z)/.09)**2)),hug=Math.min(1,(line-angle)/.45);
    const lift=top**1.5*(.16+.05*x+.05*Math.max(0,-z))+.07*top*Math.max(0,z)*(1-part);
    const ridge=.014*Math.cos(16*x+7*z)*top,grow=1.006+hug*(.044+ridge+.03*top);
    p.setXYZ(i,x*grow,y+lift*(1-.55*part),z*grow+hug*(.06*top*Math.max(0,z)+.04*y*y));
  }
  geo.computeVertexNormals();return geo;
}
const sweptHair=hairGeometry(64,18,.34),crowdHair=hairGeometry(16,8,0);
// A collar that stands off the shirt, so it has a shape from the side and catches the light, instead of two flaps
// painted on the print in different greens. One side's flap circles the neck from the back, lies on the shoulder and
// folds down beside the V to a point. Style 0 is the palm shirt's camp collar, 1 the jacket's longer lapel
function collarGeometry(s,style){
  const rowAt=y=>{let i=SHIRT_ROWS.length-1;while(i>2&&SHIRT_ROWS[i-1][0]>y)i--;
    const a=SHIRT_ROWS[i-1],b=SHIRT_ROWS[i],t=Math.min(1,Math.max(0,(y-a[0])/(b[0]-a[0])));
    return [a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,(a[3]||0)+((b[3]||0)-(a[3]||0))*t]};
  // a point just off the shirt at height y, a radians round from the front
  const onShirt=(y,a,lift)=>{const [rx,rz,off]=rowAt(y);return new THREE.Vector3(s*(rx+lift)*Math.sin(a),y,off+(rz+lift)*Math.cos(a))};
  const chest=(y,x,lift)=>onShirt(y,Math.asin(Math.min(.99,x/rowAt(y)[0])),lift);
  // the jacket's lapels start further round the neck and stay apart lower down, so the shirt shows between them
  const tipY=style?1.335:1.404,tipX=style?.1:.052,vY=style?1.285:1.394,vX=style?.016:.006,front=style?.62:.36;
  const edge=style?1.462:1.468,J=22,K=4,pos=[],idx=[];
  for(let j=0;j<=J;j++){
    const u=j/J,around=Math.min(1,u/.72),d=Math.max(0,(u-.72)/.28),e=d*d*(3-2*d),a=Math.PI-(Math.PI-front)*around;
    // the fold (inner edge) circles the neck, then runs down the V; the outer edge lies on the shoulder, then
    // comes down to the point
    const inner=new THREE.Vector3(s*.064*Math.sin(a),1.49,-.004+.064*Math.cos(a)).lerp(chest(vY,vX,.003),e);
    const outer=onShirt(edge,a,.004).lerp(chest(tipY,tipX,.004),e);
    for(let k=0;k<=K;k++){const t=k/K,p=inner.clone().lerp(outer,t),roll=.005*Math.sin(Math.PI*t)*(1-.6*e);
      // a straight line between two points on the chest runs inside it: below the neck, put each point back on the
      // shirt (just off it), so the lapel lies on the cloth all the way down
      const w=Math.min(1,Math.max(0,(1.478-p.y)/.02));
      if(w>0){const [rx,rz,off]=rowAt(p.y);p.lerp(onShirt(p.y,Math.atan2(Math.abs(p.x)/rx,(p.z-off)/rz),.004+roll),w)}
      else{p.y+=roll;p.x+=s*roll*.5*Math.sin(a);p.z+=roll*.5*Math.cos(a)}
      pos.push(p.x,p.y,p.z)}
  }
  for(let j=0;j<J;j++)for(let k=0;k<K;k++){const a=j*(K+1)+k,b=a+K+1;if(s>0)idx.push(a,b,a+1,b,b+1,a+1);else idx.push(a,a+1,b,b,a+1,b+1)}
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
const COLLARS=[0,1].map(style=>[-1,1].map(s=>collarGeometry(s,style)));
// Where a collar meets the shirt, in the shirt texture's pixels (512 x 256, the front at x 256, the shirt's top at
// y 0), traced from the collar itself: edge 0 is its fold, which bounds the opening at the neck; 1 its outer edge,
// where it casts a thin shadow on the shirt. Both sides, the right one mirrored (painted by hand, the opening ran out
// past the lapels as white slivers, and the flaps were two different greens)
function collarTrace(style,edge){
  const P=COLLARS[style][1].attributes.position,K=5,pts=[];
  const rowAt=y=>{let i=SHIRT_ROWS.length-1;while(i>2&&SHIRT_ROWS[i-1][0]>y)i--;
    const a=SHIRT_ROWS[i-1],b=SHIRT_ROWS[i],t=Math.min(1,Math.max(0,(y-a[0])/(b[0]-a[0])));
    return [a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,(a[3]||0)+((b[3]||0)-(a[3]||0))*t]};
  const top=SHIRT_ROWS[SHIRT_ROWS.length-1][0],bottom=SHIRT_ROWS[0][0];
  for(let i=edge?K-1:0;i<P.count;i+=K){const x=P.getX(i),y=Math.min(top,P.getY(i)),z=P.getZ(i),[rx,rz,off]=rowAt(y);
    const a=Math.atan2(x/rx,(z-off)/rz);pts.push([256+Math.max(0,a/(2*Math.PI)*512+(edge?1:-1)),(1-(y-bottom)/(top-bottom))*256+(edge?1.5:0)])}
  const half=pts.filter(([,r])=>r>=0);
  if(edge)return [half.slice().reverse().map(([x,r])=>[512-x,r]),half];
  half.sort((p,q)=>p[1]-q[1]);
  return [[half[0][0],0],...half,...half.slice().reverse().map(([x,r])=>[512-x,r]),[512-half[0][0],0]];
}
function footModel(){
  if(FOOT.m)return FOOT.m;
  const G=new THREE.Group(),mat=(c,r=.88)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:0});
  // turn first, then lean: footPlace's forward lean and stride sway are about the figure's own axes. With three.js's
  // default "XYZ" the lean was about the world's x axis, so running east or west slanted the figure to one side
  G.rotation.order="YXZ";
  const skin=mat(0xc49a7a),jacket=mat(0x327e76),trousers=mat(0xc3aa88),shoe=mat(0x44352b),hair=mat(0x2a1d16);
  const ball=new THREE.SphereGeometry(1,16,12);
  const part=(par,g,m,x,y,z,sx=1,sy=sx,sz=sx)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.scale.set(sx,sy,sz);o.castShadow=true;par.add(o);return o};
  const pivot=(par,x,y,z)=>{const p=new THREE.Group();p.position.set(x,y,z);par.add(p);return p};
  // the seat sits up under the shirt's hem: lower, it showed as a pale lump between the legs. Under it the trousers are
  // closed flat at the belt, a ring: a solid one looked like dark underwear from below (on the gym's bench). That flat
  // piece takes the light as the front of the thighs does, or it stood out as a darker patch between them
  const under=new THREE.CircleGeometry(.192,24).rotateX(Math.PI/2).scale(1,1,.72).translate(0,.894,0),lit=under.attributes.normal;
  for(let i=0;i<lit.count;i++)lit.setXYZ(i,0,-.2,.98);
  part(G,mergeGeos([ball.clone().scale(.168,.05,.089).translate(0,.955,-.009),under]),trousers,0,0,0);
  const cloth=document.createElement("canvas");cloth.width=512;cloth.height=256;
  const weave=new THREE.CanvasTexture(cloth);weave.encoding=THREE.sRGBEncoding;weave.anisotropy=4;
  const fabric=mat(0xffffff);fabric.map=weave;part(G,figureShape.shirt,fabric,0,0,0);
  part(G,new THREE.CylinderGeometry(.048,.059,.108,16),skin,0,1.518,-.004);
  const faceT=faceTex(0xc49a7a,0x2a1d16,FACE_IRIS[0],true),faceM=mat(0xffffff);faceM.map=faceT.open;
  part(G,faceHeadGeo,faceM,0,1.655,.005,.098,.118,.108);
  for(const s of [-1,1])part(G,ball,skin,s*.094,1.65,-.005,.016,.028,.017);
  part(G,sweptHair,hair,0,1.655,.003,.101,.12,.113);
  const beltM=mat(0x3a2c22,.65),buckleM=new THREE.MeshStandardMaterial({color:0xc8b896,roughness:.3,metalness:.85});
  const belt=part(G,new THREE.CylinderGeometry(.188,.192,.028,24,1,true),beltM,0,.908,0,1,1,.72);
  part(G,new THREE.BoxGeometry(.044,.032,.014),buckleM,0,.908,.138);
  const collarM=mat(0x327e76);collarM.side=THREE.DoubleSide;
  const collars=[0,1].map(i=>part(G,COLLARS[0][i],collarM,0,0,0));
  const legs=[],knees=[],arms=[],elbows=[],sleeves=[],lowerArms=[];
  function dress(o){
    const bomber=o.id==="club",c=cloth.getContext("2d"),hex=n=>"#"+n.toString(16).padStart(6,"0");
    jacket.color.setHex(o.shirt);collarM.color.setHex(o.shirt);trousers.color.setHex(o.pants);
    belt.visible=!bomber;beltM.color.setHex(o.id==="stripe"?0x4d433c:0x523b2b);
    collars.forEach((m,i)=>{m.visible=o.id!=="stripe";m.geometry=COLLARS[bomber?1:0][i]});shoe.color.setHex(bomber?0x302f36:o.id==="stripe"?0x504b48:0x624b39);
    c.fillStyle=hex(o.shirt);c.fillRect(0,0,512,256);
    const path=(color,points)=>{c.fillStyle=color;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill()};
    // the soft shadow a collar casts along its outer edge, so it reads as a collar at phone size, not just a V
    const shadow=style=>{c.strokeStyle="rgba(10,25,25,.28)";c.lineWidth=2.5;c.lineJoin=c.lineCap="round";
      for(const side of /** @type {number[][][]} */ (collarTrace(style,1))){c.beginPath();side.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke()}};
    if(o.id==="palms"){
      // Small tonal sprigs leave the placket and collar readable at wardrobe scale.
      for(let row=0;row<5;row++)for(let col=-1;col<9;col++){
        c.save();c.translate(22+col*64+(row%2)*32,40+row*47);c.rotate((row%2?.36:-.30));
        c.strokeStyle="#63988a";c.lineWidth=1.6;c.beginPath();c.moveTo(-4,9);c.quadraticCurveTo(-2,0,6,-11);c.stroke();
        for(let j=0;j<3;j++){
          const x=-3+2*j,y=6-j*4;
          for(const s of [-1,1]){c.fillStyle="#72a394";c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+6*s,y-1,x+8*s,y-7);c.quadraticCurveTo(x+2*s,y-6,x,y);c.fill()}
        }
        c.restore();
      }
      c.fillStyle="#2a6b64";c.fillRect(253,21,5,235);
      for(let y=52;y<256;y+=40){c.fillStyle="#cfccb0";c.beginPath();c.arc(255,y,1.65,0,Math.PI*2);c.fill()}
      // the open neck shows the same skin as the neck (it was a darker tan); the collar itself is modelled (collars)
      path("#c49a7a",collarTrace(0,0));shadow(0);
    }else if(o.id==="stripe"){
      c.fillStyle="#e7bba4";for(let y=74;y<226;y+=32){c.fillRect(0,y,512,6);c.fillRect(0,y+10,512,2)}
      c.fillStyle="#854740";c.fillRect(0,0,512,6);
    }else{
      path("#d9d5c7",collarTrace(1,0));shadow(1);
      path("#c49a7a",[[237,0],[275,0],[268,6],[256,9],[244,6]]);
      c.fillStyle="#262e45";c.fillRect(0,236,512,20);
      c.fillStyle="#ab957a";c.fillRect(255,95,2,143);
    }
    weave.needsUpdate=true;
    for(const mesh of sleeves)mesh.geometry=bomber?figureShape.jacketArm:figureShape.sleeve;
    for(const mesh of lowerArms){mesh.geometry=bomber?figureShape.cuff:figureShape.forearm;mesh.material=bomber?jacket:skin}
  }
  for(const s of[-1,1]){
    const hip=pivot(G,s*.092,.92,0);part(hip,figureShape.thigh,trousers,0,0,0);
    const knee=pivot(hip,0,-.44,0);part(knee,figureShape.shin,trousers,0,0,0);part(knee,figureShape.shoe,shoe,0,0,0);
    legs.push(hip);knees.push(knee);
    const sh=pivot(G,s*.181,1.407,0);sh.rotation.z=s*.105;
    sleeves.push(part(sh,figureShape.sleeve,jacket,0,0,0));part(sh,figureShape.upperArm,skin,0,0,0);
    const el=pivot(sh,0,-.278,0);el.rotation.x=-.18;lowerArms.push(part(el,figureShape.forearm,skin,0,0,0));
    // sculpted palm + fingers + opposable thumb
    const hand=part(el,figureShape.hand,skin,s*.002,0,0);hand.rotation.x=-.08;
    const thumb=part(el,new THREE.CylinderGeometry(.0085,.011,.046,8),skin,-s*.017,-.264,.028);thumb.rotation.set(-.45,0,s*.22);
    arms.push(sh);elbows.push(el);
  }
  G.visible=false;scene.add(G);
  // (with a rigged character worn, only it stays shown: dress() shows the collars and belt for the outfit, and the
  // fitting room's outfit list dressed the procedural figure's collars and belt back on round the prototype or a look)
  const dressAll=o=>{dress(o);charGlbDress(o);if(CHAR_GLB.ready)for(const ch of G.children)ch.visible=ch===CHAR_GLB.root};
  dressAll(OUTFITS.find(o=>o.id===save.outfit));
  const out=FOOT.m={G,legs,arms,knees,elbows,dress:dressAll,face:{m:faceM,tex:faceT,t:2+Math.random()*3,shut:false}};
  // Enhanced World: a saved Wardrobe 2.0 look if there is one (charLookTick), otherwise the prototype as before
  if(CHAR_GLB.on&&!charLookTick())charGlbInit();
  return out;
}
/* ---------- experimental rigged humanoid GLB prototype (?models=glb&char=glb, off by default) ---------- */
const CHAR_MODEL="assets/models/characters/humanoid-proto-1.glb";
// The rigged character in use (rig): the prototype, or a saved Wardrobe 2.0 look built by the fitting room's appearance
// builder (charLookTick, its actor). The fields below it are the rig's, copied by charGlbUse for the code that reads them.
const CHAR_GLB={on:MODEL_STATE.mode==="world",ready:false,root:null,mixer:null,
  actions:/** @type {Record<string, any>} */({}),active:"",topM:null,botM:null,clips:/** @type {string[]} */([]),
  handSocket:null,bones:/** @type {Record<string, any>} */({}),restQ:/** @type {Record<string, any>} */({}),
  rig:/** @type {any} */(null),actor:/** @type {any} */(null)};
// the prototype once loaded, kept (it belongs to the model cache) for when there's no saved look, or it can't be built
const CHAR_PROTO={rig:/** @type {any} */(null),loading:/** @type {Promise<void>|null} */(null)};
const CHAR_AIM_UPPER_Q=new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.48,0,0));
const CHAR_AIM_FORE_Q=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.08,0,0));
const CHAR_AIM_YAW_Q=new THREE.Quaternion(),CHAR_AIM_PARENT_Q=new THREE.Quaternion(),CHAR_AIM_UP=new V3();
const CHAR_AIM_ANIM={upper:new THREE.Quaternion(),fore:new THREE.Quaternion(),overridden:false};
function charGlbDress(o){
  if(!o||!CHAR_GLB.ready)return;
  if(CHAR_GLB.topM)CHAR_GLB.topM.color.setHex(o.shirt);
  if(CHAR_GLB.botM)CHAR_GLB.botM.color.setHex(o.pants);
}
function charGlbPlay(name,fade=.18){
  if(!CHAR_GLB.ready||!CHAR_GLB.actions[name]||CHAR_GLB.active===name)return;
  const next=CHAR_GLB.actions[name],prev=CHAR_GLB.actions[CHAR_GLB.active];
  next.reset().play();
  if(prev&&fade>0)prev.crossFadeTo(next,fade,false);
  else if(prev)prev.stop();
  CHAR_GLB.active=name;
}
function charGlbUpdate(dt,speed){
  if(!CHAR_GLB.ready||!CHAR_GLB.mixer)return;
  gymRigRest();
  if(CHAR_AIM_ANIM.overridden){
    // The mixer skips unchanged samples, so restore its pose before stepping a possibly static track.
    const {upperArmR,forearmR}=CHAR_GLB.bones;
    upperArmR.quaternion.copy(CHAR_AIM_ANIM.upper);
    if(forearmR)forearmR.quaternion.copy(CHAR_AIM_ANIM.fore);
    CHAR_AIM_ANIM.overridden=false;
  }
  const want=(SIT.on||BOAT.on)?"Sit":speed>=3.4?"Run":speed>=.35?"Walk":"Idle";
  charGlbPlay(want,.18);
  const step=Math.min(.05,Math.max(0,dt));
  // a Wardrobe look's actor steps its own mixer and blinks
  if(CHAR_GLB.actor)CHAR_GLB.actor.update(step);else CHAR_GLB.mixer.update(step);
}
function gunActiveHand(){return CHAR_GLB.ready&&CHAR_GLB.handSocket?CHAR_GLB.handSocket:GUN.hand}
function gunSyncTransform(){
  const h=gunActiveHand();if(!GUN.m||!h||!FOOT.m)return;
  FOOT.m.G.updateMatrixWorld(true);
  h.matrixWorld.decompose(GUN.m.position,GUN.m.quaternion,GUN.m.scale);
}
// A rig from a loaded character: its root, mixer and clips, the right arm's bones the pistol aims with, and the hand
// socket the pistol is held by. The prototype's garments take the legacy outfit's colours; a Wardrobe look keeps its own.
function charGlbRig(root,mixer,clipList,actor){
  /** @type {Record<string, any>} */ const bones={};
  /** @type {Record<string, any>} */ const restQ={};
  /** @type {Record<string, any>} */ const actions={};
  let topM=null,botM=null;const names=new Set(),clips=[];
  root.traverse(o=>{
    if(o.isBone||o.type==="Bone"){
      if(/^Hand\.?R$/.test(o.name))bones.handR=o;
      else if(/^Forearm\.?R$/.test(o.name)){bones.forearmR=o;restQ.forearmR=o.quaternion.clone()}
      else if(/^UpperArm\.?R$/.test(o.name)){bones.upperArmR=o;restQ.upperArmR=o.quaternion.clone()}
    }
    if(!o.isMesh)return;
    o.castShadow=o.receiveShadow=true;
    o.frustumCulled=false;
    names.add(o.name);
    if(!actor&&o.name==="TopGarment")topM=o.material;
    else if(!actor&&o.name==="BottomGarment")botM=o.material;
  });
  for(const clip of clipList){actions[clip.name]=mixer.clipAction(clip);clips.push(clip.name)}
  for(const req of ["Idle","Walk","Run","Sit"])if(!actions[req])throw new Error("missing animation clip: "+req);
  let handSocket=null;
  if(bones.handR){
    handSocket=new THREE.Object3D();
    handSocket.position.set(0,.06,.02);
    handSocket.rotation.set(-Math.PI/2,0,0);
    bones.handR.add(handSocket);
  }
  return {root,mixer,actions,clips,bones,restQ,handSocket,topM,botM,actor,names};
}
// Puts a rig on the player in place of the one shown (or the procedural figure), in the pose and with the pistol the
// player has now. The rig it replaces is taken down: a Wardrobe look's actor is disposed, the prototype kept.
function charGlbUse(rig){
  const m=FOOT.m||footModel(),cur=CHAR_GLB.rig;
  if(cur&&cur!==rig){
    cur.mixer.stopAllAction();cur.root.parent?.remove(cur.root);
    if(cur.actor)cur.actor.dispose();
  }
  for(const ch of m.G.children)ch.visible=false;
  m.G.add(rig.root);rig.root.visible=true;
  Object.assign(CHAR_GLB,{rig,root:rig.root,mixer:rig.mixer,actions:rig.actions,clips:rig.clips,bones:rig.bones,
    restQ:rig.restQ,handSocket:rig.handSocket,topM:rig.topM,botM:rig.botM,actor:rig.actor,active:"",ready:true});
  CHAR_AIM_ANIM.overridden=false;
  charGlbDress(OUTFITS.find(o=>o.id===save.outfit));
  charGlbPlay((SIT.on||BOAT.on)?"Sit":"Idle",0);
  rig.mixer.update(0);
  if(SIT.on)sitPose(0);
  else if(BOAT.on)boatSeatPose(0);
  if(FOOT.on&&save.armed&&GUN.m)gunSyncTransform();
}
// Back to the procedural figure: no rig could be shown.
function charGlbNone(){
  const cur=CHAR_GLB.rig,m=FOOT.m;
  if(cur){cur.mixer.stopAllAction();cur.root.parent?.remove(cur.root);if(cur.actor)cur.actor.dispose()}
  Object.assign(CHAR_GLB,{rig:null,root:null,mixer:null,actions:{},clips:[],bones:{},restQ:{},handSocket:null,
    topM:null,botM:null,actor:null,active:"",ready:false});
  CHAR_AIM_ANIM.overridden=false;
  if(m)for(const ch of m.G.children)ch.visible=true;
}
function charGlbInit(){
  if(!CHAR_GLB.on||CHAR_PROTO.rig||CHAR_GLB.ready&&!CHAR_GLB.actor)return CHAR_PROTO.loading;
  // (once: a second call while it loads, from a saved look that failed meanwhile, waits for the same one)
  if(CHAR_PROTO.loading)return CHAR_PROTO.loading;
  return CHAR_PROTO.loading=loadModel(CHAR_MODEL).then(g=>modelsReady().then(()=>{
    const f=MODELS.files.get(CHAR_MODEL);
    if(!g||!g.scene||!f||f.state!=="loaded")return;
    try{
      const rig=charGlbRig(g.scene,new THREE.AnimationMixer(g.scene),g.animations||[],null);
      if(!rig.names.has("SkinBody")||!rig.names.has("TopGarment"))throw new Error("expected SkinBody and TopGarment skinned meshes");
      CHAR_PROTO.rig=rig;
      // (a saved look that arrived first stays)
      if(!CHAR_GLB.actor)charGlbUse(rig);
      f.state="ready";
    }catch(err){modelFree(g.scene);modelFailed(CHAR_MODEL,err)}
  })).finally(()=>{CHAR_PROTO.loading=null});
}
/* ---------- the saved Wardrobe 2.0 look in the world (Enhanced World only) ----------
   The player wears the look saved in save.char2, built by the fitting room's own appearance builder
   (tools/character-preview/appearance.js) and resolved by the same rules (char2ResolveForRender, with the fitting room's
   fallback for what this build can't show). It is read, never written: nothing here changes save.char2 or saves.
   Classic and Enhanced Vehicles never load a character model and keep the procedural figure. Without a saved look, or
   when its models can't load, Enhanced World shows the prototype as before, and the procedural figure if that fails too.
   The look is checked whenever the figure is placed (charLookTick, from footModel, footPlace and boatSeatPose): a new
   save.char2 (a reload, the fitting room, a restore) builds a fresh character, swapped in once it's ready if it's still
   the look wanted, and the old one disposed. A look that failed is tried again, after CHAR_LOOK_RETRY and then twice as
   long each time, up to CHAR_LOOK_TRIES times; a new saved look starts the count again. */
const CHAR_LOOK={seen:/** @type {unknown} */(undefined),want:/** @type {string|null} */(null),key:"",req:0,
  lib:/** @type {Promise<any>|null} */(null),failed:"",failedAt:0,tries:0,retrying:false,complete:false,body:""};
const CHAR_LOOK_RETRY=30000,CHAR_LOOK_TRIES=5;
// what identifies the saved look: its cleaned v1 record ("" when there's none, or one this build can't read)
function charLookKey(){const r=char2Clean(save.char2);return r&&r.v===1?JSON.stringify(r):""}
// the fitting room's fallback for what can't be shown: the legacy outfit's shirt, foundation styles, default colours
function charLookFallback(){
  return {v:1,body:"masc",shirt:({palms:"light",stripe:"coral",club:"dark"})[save.outfit]||"default",
    outfit:Object.fromEntries(CHAR2_SLOTS.map(slot=>[slot,slot==="outer"?"none":"default"])),
    colors:Object.fromEntries(CHAR2_SLOTS.map(slot=>[slot,"default"]))};
}
// the appearance builder and its catalogue (the fitting room's own copy, js/wardrobe.js wardStudio), and one cache of
// the character models for the player, kept for the session
function charLookLib(){
  if(!CHAR_LOOK.lib)CHAR_LOOK.lib=(async()=>{
    // (js/wardrobe.js loads after this script, so it's called, not read, here)
    const [[{createAppearanceCache},{CATALOGUE,COASTAL_COLORS}],Loader]=await Promise.all([wardStudio(),modelLoader()]);
    const loader=modelReader(Loader);
    return {cache:createAppearanceCache(url=>loader.loadAsync(new URL(url.slice(1),document.baseURI).href)),
      styles:Object.fromEntries(CHAR2_SLOTS.map(slot=>[slot,new Set(Object.keys(CATALOGUE[slot]||{}))])),
      colors:new Set(Object.keys(COASTAL_COLORS))};
  })().catch(e=>{CHAR_LOOK.lib=null;throw e});
  return CHAR_LOOK.lib;
}
// Is a saved look wanted (being built or shown)? Starts building one when save.char2 has changed.
function charLookTick(){
  if(!CHAR_GLB.on)return false;
  if(CHAR_LOOK.failed&&CHAR_LOOK.tries<CHAR_LOOK_TRIES&&performance.now()-CHAR_LOOK.failedAt>CHAR_LOOK_RETRY*2**(CHAR_LOOK.tries-1)){
    CHAR_LOOK.failed="";CHAR_LOOK.want=null;CHAR_LOOK.retrying=true}
  else if(save.char2===CHAR_LOOK.seen&&CHAR_LOOK.want!==null)return CHAR_LOOK.want!=="";
  CHAR_LOOK.seen=save.char2;
  const want=charLookKey();
  if(want===CHAR_LOOK.want)return want!=="";
  if(!CHAR_LOOK.retrying)CHAR_LOOK.tries=0;
  CHAR_LOOK.want=want;CHAR_LOOK.failed="";CHAR_LOOK.retrying=false;
  if(!want){
    CHAR_LOOK.req++;CHAR_LOOK.key="";CHAR_LOOK.complete=false;CHAR_LOOK.body="";
    if(CHAR_GLB.actor){if(CHAR_PROTO.rig)charGlbUse(CHAR_PROTO.rig);else{charGlbNone();charGlbInit()}}
    return false;
  }
  void charLookBuild(want);
  return true;
}
async function charLookBuild(key){
  const req=++CHAR_LOOK.req;
  let actor=null;
  try{
    const lib=await charLookLib();
    if(req!==CHAR_LOOK.req)return;
    const look=char2ResolveForRender(save.char2,{styles:lib.styles,colors:lib.colors,fallback:charLookFallback()});
    if(!look)throw new Error("no saved look to show");
    actor=await lib.cache.create({body:look.body,shirt:look.shirt});
    if(!actor)throw new Error("character models unavailable");
    if(req!==CHAR_LOOK.req){actor.dispose();return}
    actor.setShirtPalette(look.shirt);
    const dressed=await actor.setOutfit(look.outfit,look.colors);
    if(req!==CHAR_LOOK.req){actor.dispose();return}
    if(!FOOT.m){actor.dispose();CHAR_LOOK.want=null;return}
    const rig=charGlbRig(actor.root,actor.mixer,actor.clips,actor);
    actor=null;
    charGlbUse(rig);
    CHAR_LOOK.key=key;CHAR_LOOK.body=rig.actor.body;
    // shown, but not all of it (the style pack, or the foundation body, didn't load): tried again later
    CHAR_LOOK.complete=dressed&&rig.actor.body!=="prototype";
    if(!CHAR_LOOK.complete){CHAR_LOOK.failed=key;CHAR_LOOK.failedAt=performance.now();CHAR_LOOK.tries++}
  }catch(_){
    actor?.dispose();
    if(req!==CHAR_LOOK.req)return;
    CHAR_LOOK.failed=key;CHAR_LOOK.failedAt=performance.now();CHAR_LOOK.tries++;
    // what's shown stays; with no rig yet, Enhanced World's prototype
    if(!CHAR_GLB.ready)charGlbInit();
  }
}
/* ---------- the house on foot: in through the garage door, round your cars, up the stairs to the room ----------
   In the garage's own frame (js/world.js buildHouse: x across, z from the door into the room, y up from its floor).
   The building stays one solid block for cars and the police; someone on foot goes in through the door while it's up
   (it opens as you come near), and what stops them inside depends on how high they are: on the floor, your cars and
   the aquarium; on the stairs, their open sides; in the room upstairs, its railing, its open edges and what you've
   put there. y is how high they stand now (the floor below the room upstairs is open to walk on) */
const houseLocal=(x,z)=>({x:HOUSE.z-z,z:x-HOUSE.x});
const houseIn=(x,z,m=0)=>{const l=houseLocal(x,z);return l.x>-23.6-m&&l.x<23.6+m&&l.z>-.6-m&&l.z<30.6+m};
// the floor's height under (lx,lz) above the garage floor, for someone h above it: the stairs climb 5 m over 9 m, and
// the room upstairs is 5.25 m up (for someone already up there; under it, the floor)
function houseFloor(lx,lz,h){
  if(lx>=-3.25&&lx<=0&&lz>=18.5&&lz<=27.95)return clamp((lz-18.5)*5/9,0,5);
  if(h>2.6&&lx>=-.05&&lx<=21.5&&lz>=19&&lz<=29.8)return 5.25;
  return 0;
}
// what someone on foot can't walk through: [x0,x1,z0,z1, from, to], the heights above the floor it stands between
const HOUSE_WALLS=[
  [-23.6,-22.75,-.6,30.6,-9,99],[22.75,23.6,-.6,30.6,-9,99],[-23.6,23.6,29.75,30.6,-9,99],   // the sides and the back
  [-23.6,-7,-.6,.25,-9,99],[7,23.6,-.6,.25,-9,99],                                              // the front, either side of the door
  [3,21,27.8,29.75,-9,2.6],                                                                     // the aquarium, under the room upstairs
  [-3.45,-3.2,19,28,.55,99],[-3.45,0,27.95,30,.55,99],[0,.5,18.8,27,.55,99],                 // the stairs' open sides (onto the room only from the last steps, where the step up is no taller than a kerb), and past the top step
  [.5,21.5,18.8,19.3,2.6,99],[21.5,22.75,19,29.75,2.6,99]];                                      // upstairs: the railing, the gap by the wall
// a point pushed clear of them, r round it, for someone standing at height y
function houseClear(x,z,y,r){
  const l=houseLocal(x,z),h=y-gY;let lx=l.x,lz=l.z;
  const push=(x0,x1,z0,z1)=>{const qx=clamp(lx,x0,x1),qz=clamp(lz,z0,z1),ex=lx-qx,ez=lz-qz,d=Math.hypot(ex,ez);if(d>=r)return;
    if(d<1e-6){const m=Math.min(lx-x0,x1-lx,lz-z0,z1-lz);if(m===lx-x0)lx=x0-r;else if(m===x1-lx)lx=x1+r;else if(m===lz-z0)lz=z0-r;else lz=z1+r}
    else{lx=qx+ex/d*r;lz=qz+ez/d*r}};
  for(const w of HOUSE_WALLS)if(h>=w[4]&&h<w[5])push(w[0],w[1],w[2],w[3]);
  // the door, until it's most of the way up
  if((typeof doorOpen==="undefined"?0:doorOpen)<.7)push(-7,7,-.55,.1);
  if(h>2.6&&typeof homeRect==="function"&&save.home)for(const p of save.home.items){const q=homeRect(p.id,p.x,p.z,p.r),x0=HOME_ORIGIN.x+q.x*HOME_CELL,z0=HOME_ORIGIN.z+q.z*HOME_CELL;
    push(x0,x0+q.w*HOME_CELL,z0,z0+q.d*HOME_CELL)}
  if(h>2.6&&typeof homeWallBoxes==="function")for(const b of homeWallBoxes(save.home))if(!b.y0)push(b.x0,b.x1,b.z0,b.z1);
  return[HOUSE.x+lz,HOUSE.z-lx];
}
// the way for someone following you about the house when you're on the other floor: by the stairs, up or down, a
// step at a time (straight at you, they pressed into the stairs' side below the room and stayed there)
function houseWay(x,z,y){
  if(!FOOT.on||!houseIn(x,z)||!houseIn(FOOT.x,FOOT.z))return null;
  const up=FOOT.y-gY>2.6,h=y-gY,l=houseLocal(x,z),stair=l.x>=-3.25&&l.x<=0&&l.z>=18.5&&l.z<=27.95,at=(lx,lz)=>{const p=gW(lx,lz);return{x:p.x,z:p.z,stop:.2}};
  // (from beside the stairs, first round to their foot: straight across, the treads were too tall a step there, and
  // an officer coming for you stood stuck against their side)
  if(up)return stair?(l.z<26.9?at(-1.6,27.5):at(1.6,27.4)):h>2.6?null:(l.x>0||l.x<-3.25)&&l.z>19.2?at(l.x<-1.6?-4.5:1.5,17.6):at(-1.6,19);
  return stair?at(-1.6,17.5):h>2.6?at(-1.2,27.4):null;
}
// what a piece of furniture does when you walk up to it: the prompt and its action (null for one that does nothing)
const HOUSE_SEATS=new WeakMap();
function houseUse(p,it){
  if(it.effect==="rest"){const e=needOf("energy"),{full,need}=restShows();
    // (Sleep only when you can: a friend waiting, a party on or the police after you left the bed offering a Sleep that
    // refused, with REST out of reach; Codex's audit)
    if(typeof sleepNight==="function"&&sleepNight()&&!sleepReason())return{t:"Sleep until 07:00 · energy "+e,a:needsSleep};
    return{t:full?"Energy full":(NS.t<NS.restAt?"Rested · ":"Rest · ")+need,a:needsRest}}
  if(it.effect==="snack"||it.effect==="play"){const k=it.effect==="snack"?"hunger":"fun",v=needOf(k),wait=NS.t<homeUntil[it.effect];
    return{t:v>=100?(k==="hunger"?"Not hungry":"Fun full"):wait?(it.effect==="snack"?"Snack again soon":"Play again soon"):(it.effect==="snack"?"Snack":"Play")+" · "+k+" "+v,a:()=>homeUse(it.effect)}}
  const body=HOME_BODY[p.id];
  if(homeBodyOn(body)){const why=homeBodyWhy(p.id);
    return{t:why||body.verb+(body.wash?" · hygiene "+needOf("hygiene"):" · energy "+needOf("energy")),a:()=>homeBodyUse(p.id)}}
  if(it.group==="seating"){
    // not a seat a friend is on: you used to sit down in their lap (theirs is the prompt there, HANG OUT or SEE THEM OFF)
    if(typeof GUEST!=="undefined"&&GUEST.m&&GUEST.m.G.visible&&!GUEST.done&&GUEST.seat===p)return null;
    if(typeof PARTY_M!=="undefined")for(const M of PARTY_M.values())if(M.G.visible&&M.seat===p)return null;
    // a seat to sit on, as on the fountain's benches: you face the way it faces, a little forward of its middle
    // (kept for the piece where it stands: moved or turned in DESIGN HOME it's the same piece, and you used to sit down
    // where it had been)
    let b=HOUSE_SEATS.get(p);const key=p.x+","+p.z+","+p.r;
    if(!b||b.key!==key){const q=homeRect(p.id,p.x,p.z,p.r),th=gYaw-p.r*Math.PI/2,c=gW(HOME_ORIGIN.x+(q.x+q.w/2)*HOME_CELL,HOME_ORIGIN.z+(q.z+q.d/2)*HOME_CELL);
      b={key,x:c.x-Math.sin(th)*.2,z:c.z-Math.cos(th)*.2,a:th,y:gY+HOME_ORIGIN.y+(GUEST_SEAT[p.id]||.48)};HOUSE_SEATS.set(p,b)}
    return{t:"Sit on the "+it.name.toLowerCase(),a:()=>sitDown(b)}}
  return null;
}
// the door opens for someone on foot near it, inside or out
const houseDoorNear=()=>FOOT.on&&!BOAT.on&&(state==="DRIVE"||state==="PAUSE")&&(()=>{const l=houseLocal(FOOT.x,FOOT.z);return Math.abs(l.x)<10&&l.z>-9&&l.z<9})();
// Clip the whole sight line, including the interpolated camera position on a turn.
const houseCamBoxes=[];
function houseCam(eye,lens,lift=true){
  if(!houseCamBoxes.length){
    // The shell, real stair treads, posts, handrail and slab are individual boxes.
    // The merged decorative trim spans the whole room and has no solid interior.
    for(const mesh of HOUSE_MESHES)if(mesh!==doorMesh&&mesh.geometry.type==="BoxGeometry"){
      mesh.updateMatrixWorld(true);
      houseCamBoxes.push(new THREE.Box3().setFromObject(mesh));
    }
  }
  const ray=new THREE.Ray(eye,lens.clone().sub(eye).normalize()),hit=new V3();
  let reach=eye.distanceTo(lens);
  const clip=(r,box)=>{
    if(r.intersectBox(box,hit)){
      const d=r.origin.distanceTo(hit);
      // Leave room for the near plane. With the walker close to a wall, keep
      // a fraction of the available length instead of collapsing onto the eye.
      reach=Math.min(reach,Math.max(d*.18,d-.5));
    }
  };
  for(const box of houseCamBoxes)clip(ray,box);
  const box=new THREE.Box3();
  // and the furniture upstairs, where it stands now (a fridge between you and the lens hid you; Codex's audit)
  if(typeof HV!=="undefined"&&HV.root&&HV.root.visible)for(const m of HV.meshes)clip(ray,box.setFromObject(m));
  // and the walls you've built, and what's over a doorway (js/home.js)
  if(typeof homeWallBoxes==="function"&&eye.y-gY>2.6)for(const b of homeWallBoxes(save.home)){
    const y=HOME_ORIGIN.y;clip(ray,box.setFromPoints([gW(b.x0,b.z0,y+b.y0),gW(b.x1,b.z1,y+b.y1)]))}
  doorMesh.updateMatrixWorld(true);clip(ray,box.setFromObject(doorMesh));
  // Work in each occupied bay's rotated frame. Its occupant (and shape)
  // can change when a player buys, sells or switches cars.
  for(const id of save.owned){
    const c=carMeshes[id];if(!c||!c.G.visible||c===pc)continue;
    const inverse=new THREE.Matrix4().makeRotationY(-c.G.rotation.y);
    const r=ray.clone();r.origin.sub(c.G.position).applyMatrix4(inverse);r.direction.transformDirection(inverse);
    const shape=PROF[c.shape];
    box.min.set(-shape.w/2-.12,0,shape.rear-.12);box.max.set(shape.w/2+.12,shape.roof+.12,shape.front+.12);
    clip(r,box);
  }
  ray.at(reach,lens);
  if(lift&&reach<1.6){
    // Beside a car or against the rail a very short horizontal boom would put
    // the lens inside the walker. Rise on this side of the obstruction instead.
    lens.y+=2.4*(1-reach/1.6);
    return houseCam(eye,lens,false);
  }
  return lens;
}
function footGround(x,z,y){
  if(houseIn(x,z)){const l=houseLocal(x,z);return gY+houseFloor(l.x,l.z,(y===undefined?gY:y)-gY)}
  if(onPier(x,z))return PIER.y;
  let g=Math.max(meshH(x,z),surfH(x,z));
  for(const f of QUAY.floors){
    if(Math.abs(x-f.x)<=f.hx&&Math.abs(z-f.z)<=f.hz)g=Math.max(g,f.top);
  }
  return g;
}
// pushes a point clear of buildings, walls and trees, of traffic, and of your own car; returns the cleared point
function footClear(x,z,y){
  const r=FOOT_V.r;
  const box=(ox,oz,hx,hz,cs,sn)=>{const dx=x-ox,dz=z-oz,lx=dx*cs-dz*sn,lz=dx*sn+dz*cs,qx=clamp(lx,-hx,hx),qz=clamp(lz,-hz,hz);let ex=lx-qx,ez=lz-qz;const d=Math.hypot(ex,ez);
    if(d>=r)return;let pen;
    if(d<1e-4){const px=hx-Math.abs(lx),pz=hz-Math.abs(lz);if(px<pz){ex=Math.sign(lx)||1;ez=0;pen=px+r}else{ex=0;ez=Math.sign(lz)||1;pen=pz+r}}else{ex/=d;ez/=d;pen=r-d}
    x+=(ex*cs+ez*sn)*pen;z+=(-ex*sn+ez*cs)*pen};
  obstaclesNear(x,z,r+1,o=>{if(o===HOUSE_BOX||o.walk)return;if(o.c){const dx=x-o.x,dz=z-o.z,d=Math.hypot(dx,dz),pen=r+o.r-d;if(pen>0&&d>1e-4){x+=dx/d*pen;z+=dz/d*pen}}else box(o.x,o.z,o.hx,o.hz,o.cs,o.sn)});
  for(const t of TRAFFIC){if(Math.abs(t.wx-x)>7||Math.abs(t.wz-z)>7)continue;box(t.wx,t.wz,.95,t.c.len,Math.cos(t.yaw),Math.sin(t.yaw))}
  box(P.x,P.z,.95,2.3,Math.cos(P.h),Math.sin(P.h));
  for(const l of LEFT)box(l.x,l.z,.95,2.3,Math.cos(l.h),Math.sin(l.h));
  if(houseIn(x,z,1)){const yy=y===undefined?gY:y;
    // your cars in their bays, on the floor
    if(yy-gY<2.6)save.owned.forEach((id,i)=>{const c=carMeshes[id];if(c&&c!==pc&&i<SPOTS.length&&c.G.visible){const q=c.G.position,t=c.G.rotation.y;box(q.x,q.z,1,2.35,Math.cos(t),Math.sin(t))}});
    [x,z]=houseClear(x,z,yy,r);
    // a friend standing in the room, or a party guest (one on a seat is inside the seat already)
    const stand=[];if(typeof GUEST!=="undefined"&&GUEST.m&&GUEST.m.G.visible&&!GUEST.seat)stand.push(GUEST.m.G.position);
    if(typeof PARTY_M!=="undefined")for(const M of PARTY_M.values())if(M.G.visible&&!M.seat)stand.push(M.G.position);
    for(const q of stand){const dx=x-q.x,dz=z-q.z,d=Math.hypot(dx,dz),pen=r+.3-d;
      if(Math.abs(q.y-yy)<1.5&&pen>0&&d>1e-4){x+=dx/d*pen;z+=dz/d*pen}}}
  return[x,z];
}
/* ---------- taking cars: any traffic car that has stopped, and the cars you've left standing ---------- */
// Cars standing in the world that nobody is driving: the ones you got out of and walked away from, yours or taken.
// The car you last drove (P, pc) isn't in this list. Each keeps its place, heading and damage.
const LEFT_MAX=3,STREET_BASE={hatch:["golf","mini"],sedan:["m3","challenger","mustang"]};
const isStreet=id=>STREET.has(id);
// the car you were driving stays where it is, as one of the cars left standing
function leaveCar(){
  LEFT.push({id:curId,x:P.x,z:P.z,h:P.h,damage:P.damage||0});
  // more than three: the taken car left longest ago goes (never one of yours)
  while(LEFT.length>LEFT_MAX){const i=LEFT.findIndex(l=>isStreet(l.id));if(i<0)break;streetFree(LEFT.splice(i,1)[0].id)}
}
// nothing is left standing any more: every taken car goes, except one you're driving (the dealer's BUY, DRIVE and
// SELL park your cars; they used to forget the taken ones without freeing them, and after a few visits there was
// no made-up id left to give the next car)
function leftClear(){LEFT.length=0;for(const id of[...STREET.keys()])if(id!==curId)streetFree(id)}
function streetFree(id){const c=carMeshes[id];if(c){disposeHeroCar(c);delete carMeshes[id]}STREET.delete(id)}
// puts you in the driving seat of a car standing at (x,z), facing h
function driveCar(id,x,z,h,damage){
  workCancel();
  FOOT.on=false;if(FOOT.m)FOOT.m.G.visible=false;if(GUN.m)GUN.m.visible=false;promptAct=null;show("prompt",false);footHud(false);
  attachCar(id,isStreet(id));
  P.x=x;P.z=z;P.h=h;P.vx=P.vz=P.vy=0;P.r=0;P.steer=P.steerS=0;P.thr=0;P.brkHold=false;P.air=false;P.y=P.ty=surfH(x,z);
  P.damage=damage||0;repairWarnLevel=damageWarnTier(P.damage);showDamageSmoke(pc,P.damage);
  autoHold=true;placeCarMesh(0);snapCam();
}
// a traffic car that has stopped beside you: it becomes a car you drive, and its place in traffic is filled elsewhere
function takeTraffic(t){
  if(!FOOT.on||!t.e||t.v>1.5||t.cop)return false;
  leaveCar();
  // a free made-up id: there is always one (at most three taken cars stand, plus the one you came from), and if
  // there somehow isn't, nothing is taken rather than a car being made under no id
  let id=null;for(let i=0;i<=LEFT_MAX+1;i++)if(!STREET.has("st"+i)){id="st"+i;break}
  if(!id){LEFT.pop();return false}
  if(t.c&&t.c.glbKind==="van"){
    const paint=t.c.glbPaint!==undefined?t.c.glbPaint:0xedece6;
    STREET.set(id,{base:"van",paint,car:Object.assign({},STREET_EXTRA.get("van"),{id,body:paint})});
  }else{
    const pool=STREET_BASE[t.shape]||STREET_BASE.sedan,base=pool[TRAFFIC.indexOf(t)%pool.length];
    STREET.set(id,{base,paint:t.col,car:Object.assign({},CARS.find(c=>c.id===base),{id})});
  }
  const x=t.wx,z=t.wz,h=t.yaw,dmg=t.damage||0;
  showDamageSmoke(t.c,0);t.damage=t.damageT=0;t.e=null;t.c.G.visible=false;t.wx=t.wz=1e6;t.v=0;t.lost=true;
  driveCar(id,x,z,h,dmg);
  toast("NOT YOUR CAR",carById(id).mk+" "+carById(id).md+" · it stays out here when you go home");
  crime("take",x,z);
  return true;
}
// a car you left standing: you drive it again, and the one you came from stays where it is
function takeLeft(l){
  const i=LEFT.indexOf(l);if(!FOOT.on||i<0)return false;
  LEFT.splice(i,1);leaveCar();driveCar(l.id,l.x,l.z,l.h,l.damage);return true;
}
// going home: your own car is the one you have, and taken cars are gone
function streetReset(){
  if(isStreet(curId))attachCar(save.cur);
  leftClear();
}
// the car within reach to get into, nearest first: the one you got out of, one left standing, or stopped traffic
function footTarget(){
  // sat on a bench (js/life.js): the one thing to do is get up
  if(SIT.on)return{t:sitText(),a:sitEnd};
  if(typeof FISH!=="undefined"&&FISH.on)return null;   // fishing off the pier (js/fish.js): its panel says what's next
  const gym=gymTarget();if(gymBusy())return gym;
  let best=null,bd=FOOT_V.reach;
  const see=(x,z,o)=>{const d=Math.hypot(FOOT.x-x,FOOT.z-z);if(d<=bd){bd=d;best=o}};
  see(P.x,P.z,{t:"Get in · "+carById(curId).mk+" "+carById(curId).md,a:footEnter});
  for(const l of LEFT)see(l.x,l.z,{t:"Get in · "+carById(l.id).mk+" "+carById(l.id).md,a:()=>takeLeft(l)});
  for(const t of TRAFFIC)if(t.e&&t.v<=1.5&&!t.cop)see(t.wx,t.wz,{t:"Take this car",a:()=>takeTraffic(t)});
  if(BOAT.m&&onPier(FOOT.x,FOOT.z))see(BOAT.x,BOAT.z,{t:"Board the boat",a:boatBoard});
  // the people of Old Quay (js/life.js): walk up to someone to talk
  for(const p of PEDS)if(talkable(p))see(p.x,p.z,{t:"Talk · "+personOf(p).name,a:()=>talkOpen(p)});
  // your needs (js/life.js): the benches round the fountain, and the Market Kitchen's counter. Not while the police
  // are after you
  for(const b of QUAY.benches)see(b.x,b.z,WANTED.lvl?{t:"Lose the police first",a:wantedBlock}:{t:"Sit on the bench",a:()=>sitDown(b)});
  const K=QUAY.kitchen;if(K)see(K.x,K.z,WANTED.lvl?{t:"Lose the police first",a:wantedBlock}:{t:kitchenText(),a:needsEat});
  // a career's place (js/careers.js)
  if(LIFE2_CAREERS)for(const id of Object.keys(CAREERS)){const at=careerAt(id);if(at)see(at.x,at.z,WANTED.lvl?{t:"Lose the police first",a:wantedBlock}:{t:careerText(id),a:()=>careerOpen(id)})}
  // the gym: its desk, and the machine beside you (js/life.js)
  if(gym&&(!best||gym.d<bd)){bd=gym.d;best=gym}
  // Olive Terrace Park: the jog's start, the picnic tables and the benches (js/park.js)
  const park=typeof parkTarget==="function"?parkTarget():null;if(park&&(!best||park.d<bd)){bd=park.d;best=park}
  // the end of the pier, and the crate that buys the catch (js/fish.js)
  const fish=typeof fishTarget==="function"?fishTarget():null;if(fish&&(!best||fish.d<bd)){bd=fish.d;best=fish}
  // in the room upstairs: what your furniture is for, within a metre of it, and a friend you've asked over
  if(typeof homeOnFoot==="function"&&homeOnFoot()&&FOOT.y-gY>2.6){
    const l=houseLocal(FOOT.x,FOOT.z),before=best;
    for(const p of save.home.items){const it=homeById.get(p.id),act=houseUse(p,it);if(!act)continue;
      const q=homeRect(p.id,p.x,p.z,p.r),x0=HOME_ORIGIN.x+q.x*HOME_CELL,z0=HOME_ORIGIN.z+q.z*HOME_CELL,
        d=Math.hypot(Math.max(x0-l.x,0,l.x-(x0+q.w*HOME_CELL)),Math.max(z0-l.z,0,l.z-(z0+q.d*HOME_CELL)));
      // (not through a wall: measured to a point 20 cm inside the piece, on its own side of a wall it stands against)
      if(d<=1&&d<bd&&!homeWallBetween(l.x,l.z,clamp(l.x,x0+.2,x0+q.w*HOME_CELL-.2),clamp(l.z,z0+.2,z0+q.d*HOME_CELL-.2))){bd=d;best=act}}
    if(typeof GUEST!=="undefined"&&GUEST.m&&GUEST.m.G.visible&&!GUEST.done){const q=GUEST.m.G.position,d=Math.hypot(FOOT.x-q.x,FOOT.z-q.z)-.6;
      const g=houseLocal(q.x,q.z);if(Math.abs(q.y-FOOT.y)<1.5&&d<=1.2&&d<bd&&!homeWallBetween(l.x,l.z,g.x,g.z)){bd=d;best={t:"Hang out · "+GUEST.who.name,a:()=>{guestHangOut()}}}}
    // a party: SEE THEM OFF beside any guest; with none on, THROW A PARTY wherever nothing else is in reach (as on
    // the garage screen, the two never show while a single friend is over)
    if(typeof PARTY!=="undefined"&&PARTY.active){for(const M of PARTY_M.values()){if(!M.G.visible)continue;const q=M.G.position,d=Math.hypot(FOOT.x-q.x,FOOT.z-q.z)-.6;
      if(Math.abs(q.y-FOOT.y)<1.5&&d<=1.2&&d<bd){bd=d;best={t:"See them off · party "+partyScore(),a:()=>{partyFinish()}}}}}
    else if(!best&&typeof partyCanHost==="function"&&partyCanHost()&&partyFriends().length&&!(GUEST.who&&!GUEST.done))best={t:"Throw a party",a:()=>{partyPanel()}};
    // with the police after you none of it works, as on the bench (the prompts used to show, and do nothing)
    if(WANTED.lvl&&best!==before)best={t:"Lose the police first",a:wantedBlock};
  }
  // in the house, with nothing else in reach: the garage screen (your cars, your home, rest)
  if(!best&&houseIn(FOOT.x,FOOT.z))best=WANTED.lvl?{t:"Lose the police first",a:wantedBlock}:{t:"Garage · your cars and your home"+(job?" · ends your contract":""),a:()=>goGarage(false)};   // bug hunt B07
  return best;
}
// why you can't get out just now, or null if you can
function footBlocked(){
  if(ev)return "Finish or quit the event first";
  if(testDrive)return "Return the test car first";
  if(carKph()>FOOT_V.exitMax)return carKph()>FOOT_V.stopMax?"Slow down first":"Stop the car first";
  if(P.water)return "Not in the water";
  // (off the ground, a jump or a fall: you got out 2 m up and landed on the road; Codex's audit)
  if(P.air)return "Wait until the car lands";
  return null;
}
// how fast the car is going, sideways included (kphNow is the forward part only: a 72 km/h slide read as stopped)
function carKph(){return Math.hypot(P.vx||0,P.vz||0)*3.6}
// GET OUT while the car is still rolling (up to stopMax): it brakes itself to a stop and you get out then. It used to
// say "Stop the car first" and do nothing, at 11 km/h too (Jo Yee's video, 24 Nov 2026)
function footStopTick(dt){
  FOOT.stop=Math.max(0,FOOT.stop-dt);
  if(state!=="DRIVE"||FOOT.on||BOAT.on){FOOT.stop=0;return}
  if(Math.hypot(P.vx||0,P.vz||0)*3.6<=FOOT_V.exitMax){FOOT.stop=0;footExit()}
}
function footExit(){
  if(state!=="DRIVE"||FOOT.on||BOAT.on)return false;
  const why=footBlocked();
  if(why==="Stop the car first"){if(!FOOT.stop)toast("GETTING OUT","Stopping the car");FOOT.stop=4;return false}
  if(why){toast("CAN'T GET OUT",why,"bad");return false}
  // beside the driver's door if there's room (the driver sits on the side nearest the middle of the road), otherwise
  // the other side, otherwise behind: wherever is clear of walls and out of the sea
  const rx=Math.cos(P.h),rz=-Math.sin(P.h),fx=Math.sin(P.h),fz=Math.cos(P.h),d=SIDE();let spot=null;
  for(const[a,b]of[[-1.75*d,0],[1.75*d,0],[0,-3.4],[0,3.4]]){const x=P.x+rx*a+fx*b,z=P.z+rz*a+fz*b,c=footClear(x,z);
    if(Math.hypot(c[0]-x,c[1]-z)<.25&&footGround(c[0],c[1])>-.4){spot=c;break}}
  if(!spot){toast("CAN'T GET OUT","No room to open the door here","bad");return false}
  const m=footModel();
  P.vx=P.vz=0;P.r=0;P.steer=P.steerS=0;P.thr=0;P.brkHold=false;autoHold=true;
  P.aCut=false;assistCueT=0;assistCue(false);   // (nothing updates the driving HUD on foot: ASSIST: SLOWING stayed up)
  FOOT.on=true;FOOT.x=spot[0];FOOT.z=spot[1];FOOT.y=footGround(FOOT.x,FOOT.z);FOOT.h=P.h;FOOT.v=0;FOOT.ph=0;FOOT.cy=P.h;FOOT.car=[P.x,P.z];
  if(RIDE.st==="ride"&&!(typeof parkAlong==="function"&&parkAlong()))rideEnd("out");   // (beside the park they come too, js/park.js)
  m.G.visible=true;footPlace(0);
  if(GUN.m&&(GUN.hand||(typeof CHAR_GLB!=="undefined"&&CHAR_GLB.handSocket))){GUN.m.visible=!!save.armed;if(save.armed){const h=(typeof CHAR_GLB!=="undefined"&&CHAR_GLB.ready&&CHAR_GLB.handSocket)?CHAR_GLB.handSocket:GUN.hand;m.G.updateMatrixWorld(true);h.matrixWorld.decompose(GUN.m.position,GUN.m.quaternion,GUN.m.scale)}}
  pc.inside.visible=false;pc.glass.visible=pc.shell.visible=true;
  placeCarMesh(0);footCam(0,true);footHud(true);
  footPrompt();   // at once, not on the next frame: E pressed straight after getting out did nothing until then
  return true;
}
function footEnter(){
  if(!FOOT.on)return false;
  if(Math.hypot(FOOT.x-P.x,FOOT.z-P.z)>FOOT_V.reach)return false;
  footEnd();return true;
}
// back in the driving seat (also when the car is moved from under you: map travel, back to road, the garage)
function footEnd(){
  if(!FOOT.on)return;workCancel();talkClose();sitEnd();gymStop();if(typeof fishStop==="function")fishStop();FOOT.on=false;if(FOOT.m)FOOT.m.G.visible=false;if(GUN.m)GUN.m.visible=false;
  if(FOOT_DEBUG.el)FOOT_DEBUG.el.style.display="none";
  promptAct=null;show("prompt",false);footHud(false);autoHold=true;if(pc)snapCam();
}
// On foot the touch HUD swaps the driving pads for the stick and keeps contextual controls.
// The keys along the bottom on a computer, for driving or for walking, with F to get out, and G whenever the pistol
// can fire. G was only in the README, so on a laptop there seemed to be no way to shoot (Jo Yee, 21 Nov)
const DRIVE_KEYS=$("keys").innerHTML+" &nbsp; <kbd>F</kbd> get out";
const FOOT_KEYS="<kbd>W</kbd><kbd>S</kbd> walk / back &nbsp; <kbd>A</kbd><kbd>D</kbd> turn &nbsp; <kbd>Shift</kbd> run &nbsp; <kbd>E</kbd> interact";
let keysShown="";
// not while sitting on a bench (js/life.js), which holds the pistol: FIRE was offered there (bug hunt B25)
const gunReady=()=>save.armed&&state==="DRIVE"&&!BOAT.on&&(FOOT.on||(!ev&&!testDrive))&&!(FOOT.on&&typeof SIT!=="undefined"&&(SIT.on||gymBusy()));
function keyHints(foot){const h=(foot?FOOT_KEYS:DRIVE_KEYS)+(gunReady()?" &nbsp; <kbd>G</kbd> fire":"");if(h!==keysShown){keysShown=h;$("keys").innerHTML=h}}
function footHud(on){
  keyHints(on);
  const walking=on&&FOOT.on;
  document.body.classList.toggle("outsideCar",on);
  document.body.classList.toggle("walking",walking);
  show("speedo",!on);show("streak",!on);show("chFoot",!on);show("chRear",!on);show("chCam",!on);
  if(walking){
    clearPads();GUN.aimT=0;GUN.lock=null;
    if(GUN.ring)GUN.ring.visible=false;
  }else footTouchReset();
  if(!on){$("bG").textContent="GAS";$("bH").innerHTML="HAND<br>BRAKE"}
  if(on)$("bB").classList.remove("rev");
  show("bH",true);
}
const footStick=$("footStick"),footStickThumb=$("footStickThumb"),footLookSurface=$("c");
/** @type {{stick: {id:number, angle:number, amount:number, x:number, y:number} | null, drag: {id:number, x:number, y:number} | null, yaw: number | null, pitch: number, walkTime: number, latch: number | null, holdTime: number}} */
const FOOT_TOUCH={stick:null,drag:null,yaw:null,pitch:0,walkTime:0,latch:null,holdTime:0};
const FOOT_STICK_DEAD=.16,FOOT_STICK_RUN=.82,FOOT_LOOK_DELAY=1.5,FOOT_SWING_DELAY=.5;
const footPanelOpen=()=>typeof WORK!=="undefined"&&WORK.panel||typeof SHIFT!=="undefined"&&SHIFT.panel||typeof partyOpen==="function"&&partyOpen();
const footTouchAllowed=()=>isTouch&&state==="DRIVE"&&FOOT.on&&!locked&&!TALK.p&&!footPanelOpen()&&!pageZoomed;
const footViewYaw=()=>Math.atan2(FOOT.cl.x-FOOT.cp.x,FOOT.cl.z-FOOT.cp.z);
function footStickEnd(){
  const id=FOOT_TOUCH.stick?.id;FOOT_TOUCH.stick=null;
  // A new press can arrive before footUpdate sees a neutral frame.
  FOOT_TOUCH.latch=null;FOOT_TOUCH.holdTime=0;
  if(FOOT_TOUCH.yaw===null)FOOT_TOUCH.walkTime=0;
  if(id!==undefined&&footStick.hasPointerCapture(id))footStick.releasePointerCapture(id);
  footStick.classList.remove("on");footStickThumb.style.transform="";
}
function footLookEnd(){
  const id=FOOT_TOUCH.drag?.id;FOOT_TOUCH.drag=null;
  if(id!==undefined&&footLookSurface.hasPointerCapture(id))footLookSurface.releasePointerCapture(id);
}
function footTouchReset(){
  footStickEnd();footLookEnd();FOOT_TOUCH.yaw=FOOT_TOUCH.latch=null;FOOT_TOUCH.pitch=FOOT_TOUCH.walkTime=FOOT_TOUCH.holdTime=0;
}
function footStickMove(e){
  const stick=FOOT_TOUCH.stick;
  if(stick?.id!==e.pointerId||!footTouchAllowed())return;
  const r=footStick.getBoundingClientRect(),radius=r.width/2;
  if(!radius)return;
  const x=(e.clientX-r.left-radius)/radius,y=(e.clientY-r.top-radius)/radius;
  const distance=Math.hypot(x,y),scale=r.width*.28/Math.max(1,distance);
  footStickThumb.style.transform=`translate(${x*scale}px,${y*scale}px)`;
  stick.angle=Math.atan2(x,-y);stick.x=x/Math.max(1,distance);stick.y=-y/Math.max(1,distance);
  stick.amount=Math.min(1,distance);
}
function footStickStart(e){
  if(e.pointerType!=="touch"||FOOT_TOUCH.stick||!footTouchAllowed())return;
  if(e.currentTarget===footLookSurface){
    // Touch hit testing can round the last half pixel of the ring onto
    // the canvas. Only reclaim presses inside the visible stick.
    if(e.clientX>=innerWidth/2)return;
    const r=footStick.getBoundingClientRect();
    if(!r.width||Math.hypot(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2)>r.width/2)return;
  }
  e.preventDefault();try{footStick.setPointerCapture(e.pointerId)}catch(_){}
  FOOT_TOUCH.stick={id:e.pointerId,angle:0,amount:0,x:0,y:0};
  footStick.classList.add("on");footStickMove(e);
}
footStick.addEventListener("pointerdown",footStickStart);
footLookSurface.addEventListener("pointerdown",footStickStart);
footStick.addEventListener("pointermove",footStickMove);
footStick.addEventListener("contextmenu",e=>e.preventDefault());
footLookSurface.addEventListener("pointerdown",e=>{
  if(e.pointerType!=="touch"||FOOT_TOUCH.drag||!footTouchAllowed()||e.clientX<innerWidth/2)return;
  e.preventDefault();try{footLookSurface.setPointerCapture(e.pointerId)}catch(_){}
  FOOT_TOUCH.drag={id:e.pointerId,x:e.clientX,y:e.clientY};
});
footLookSurface.addEventListener("pointermove",e=>{
  const drag=FOOT_TOUCH.drag;
  if(drag?.id!==e.pointerId||!footTouchAllowed())return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!dx&&!dy)return;
  drag.x=e.clientX;drag.y=e.clientY;
  FOOT_TOUCH.yaw=wrapA((FOOT_TOUCH.yaw??FOOT.cy)-dx*.007);
  FOOT_TOUCH.pitch=clamp(FOOT_TOUCH.pitch+dy*.006,-.24,.24);
  FOOT_TOUCH.walkTime=0;
});
for(const type of ["pointerup","pointercancel","lostpointercapture"]){
  footStick.addEventListener(type,e=>{if(FOOT_TOUCH.stick?.id===e.pointerId)footStickEnd()});
  footLookSurface.addEventListener(type,e=>{if(FOOT_TOUCH.drag?.id===e.pointerId)footLookEnd()});
}
// the prompt for whichever car is within reach: "Get in" for yours and those left standing, "Take this car" for traffic
function footPrompt(){const tg=TALK.p?null:footTarget();promptAct=tg?tg.a:null;show("prompt",!!tg);if(tg)$("promptTxt").textContent=tg.t}
let footIdleT=0;
function footPlace(dt,speed=Math.abs(FOOT.v)){
  // each leg swings out by footStride (at most 0.55 rad at a run) and the arms the other way. The swing used to grow
  // with speed up to 0.95 rad each way: seen from the side, a run was a leap into the splits with both feet in the
  // air and the hips held high (playtest 3)
  charLookTick();
  const m=FOOT.m,move=clamp(speed/.55,0,1),sw=Math.sin(FOOT.ph)*footStride(speed);
  footIdleT+=dt;
  const breath=Math.sin(footIdleT*2.1)*(1-move);
  m.G.position.set(FOOT.x,FOOT.y,FOOT.z);m.G.rotation.y=FOOT.h;
  // keep soles planted flat on the paving when idle; breathe smoothly through the arms & elbows
  m.legs[0].rotation.x=sw;m.legs[1].rotation.x=-sw;
  m.arms[0].rotation.x=-sw*1.1+(1-move)*(.05+breath*.022);m.arms[1].rotation.x=sw*1.1-(1-move)*(.04-breath*.022);
  m.arms[0].rotation.z=-.105-(1-move)*breath*.015;m.arms[1].rotation.z=.105+(1-move)*breath*.015;
  // each knee bends as its leg swings through, and the elbows bend more the faster you go
  const amp=Math.min(1,speed*.3),c=Math.cos(FOOT.ph);
  m.knees[0].rotation.x=amp*(.06+Math.max(0,-c)*1.15);
  m.knees[1].rotation.x=amp*(.06+Math.max(0,c)*1.15);
  m.elbows[0].rotation.x=-(.18+amp*.75)+(1-move)*(-.05+breath*.02);
  m.elbows[1].rotation.x=-(.18+amp*.75)+(1-move)*(-.09-breath*.02);
  // the hips rise and fall so the lower sole, heel or toe, stays on the ground as it does standing (they used to rise
  // with each step instead, lifting both feet off it), so they rise and fall twice a stride
  if(CHAR_GLB.ready){m.G.rotation.z=0;m.G.rotation.x=0;charGlbUpdate(dt,speed)}
  else{
    const ax=amp*.065,az=Math.sin(FOOT.ph)*amp*.028;m.G.rotation.z=az;m.G.rotation.x=ax;
    const lo=Math.min(footSoleY(-1,sw,m.knees[0].rotation.x,ax,az),footSoleY(1,-sw,m.knees[1].rotation.x,ax,az));
    m.G.position.y-=lo-FOOT_SOLE_REST;
  }
}
// the lowest the on-foot camera may be at (x,z) to stay clear of the cars standing there (yours, the ones you left,
// traffic): over a car, or within a metre of one, it rises above the roof. It used to swing down through your parked
// car as you turned beside it, and the screen filled with its bodywork from inside (Jo Yee's video, 24 Nov 2026)
function carClearY(x,z){
  let y=-1e9;
  const car=(ox,oz,h,hx,hz)=>{
    const dx=x-ox,dz=z-oz;if(Math.abs(dx)>hz+2||Math.abs(dz)>hz+2)return;
    const cs=Math.cos(h),sn=Math.sin(h),lx=Math.abs(dx*cs-dz*sn)-hx,lz=Math.abs(dx*sn+dz*cs)-hz,d=Math.hypot(Math.max(lx,0),Math.max(lz,0));
    if(d<1.2)y=Math.max(y,footGround(ox,oz)+2.75-d*.45)};
  car(P.x,P.z,P.h,.95,2.3);
  for(const l of LEFT)car(l.x,l.z,l.h,.95,2.3);
  for(const t of TRAFFIC)if(t.e)car(t.wx,t.wz,t.yaw,.95,t.c.len);
  return y;
}
// how far back along the view the on-foot camera can sit before something thin comes between it and you: lamp posts,
// palms, bollards and trees, as a 0.3 m sphere swept from you out to the camera. The boom check (js/screens.js
// boomClear) passes over anything as thin as a lamp post, so running past one it could fill the screen (playtest 3)
function footCamClear(px,pz,fx,fz,D){
  for(let d=.9;d<=D+.01;d+=.3){const x=px-fx*d,z=pz-fz*d;let hit=false;
    obstaclesNear(x,z,1,o=>{if(!hit&&o.c&&Math.hypot(x-o.x,z-o.z)<o.r+.3)hit=true});
    if(hit)return Math.max(1.2,d-.45)}
  return D;
}
// touch stick only: keep the boom out by stepping aside, so a backwards walk into a post does not drop the camera
// inside a metre of the walker and push the head off the top of the screen
function footCamClearTouch(px,pz,fx,fz,D){
  const clear=(sx,sz,d)=>{const x=px-sx*d,z=pz-sz*d;let hit=false;
    obstaclesNear(x,z,1,o=>{if(!hit&&o.c&&Math.hypot(x-o.x,z-o.z)<o.r+.3)hit=true});
    return !hit};
  const reach=(sx,sz)=>{
    for(let d=.9;d<=D+.01;d+=.3)if(!clear(sx,sz,d))return Math.max(2.35,d-.45);
    return D};
  let best=reach(fx,fz),bx=fx,bz=fz;
  if(best<D-.05){
    const rx=fz,rz=-fx;
    for(const side of [.7,-.7,1.15,-1.15]){
      const sx=fx+rx*side,sz=fz+rz*side,len=Math.hypot(sx,sz),nx=sx/len,nz=sz/len,got=reach(nx,nz);
      if(got>best+.05){best=got;bx=nx;bz=nz}
    }
  }
  return{dist:best,fx:bx,fz:bz};
}
// a solid wall or building at the camera, not a lamp post. HOUSE_BOX is the whole home, so a camera inside it
// while the walker is still outside has gone through the wall
function footCamWallHit(x,z,fromX,fromZ){
  if(!houseIn(fromX,fromZ)&&houseIn(x,z))return true;
  let hit=false;
  obstaclesNear(x,z,2.5,o=>{
    if(hit||o.c||o===HOUSE_BOX||Math.min(o.hx,o.hz)<.45)return;
    const dx=x-o.x,dz=z-o.z,lx=dx*o.cs-dz*o.sn,lz=dx*o.sn+dz*o.cs;
    if(Math.abs(lx)<o.hx+.2&&Math.abs(lz)<o.hz+.2)hit=true;
  });
  return hit;
}
// walls win over the 2.2 m touch minimum: step along the wall if that stays outside, otherwise come in until the
// camera is back on the walker's side. Posts keep their own longer boom
function footCamWallSafe(px,pz,fx,fz,back){
  if(!footCamWallHit(px-fx*back,pz-fz*back,px,pz))return{dist:back,fx,fz};
  // Shortening along the boom stays inside a wall the walker is already against. Stand the camera off to the side,
  // on the walker's side of the wall, and keep enough distance for the head to stay on screen
  const rx=fz,rz=-fx;
  let best=null;
  for(const side of [1.3,-1.3,1.9,-1.9,2.5,-2.5,3.1,-3.1]){
    // along can be negative: once the walker is against the wall, the camera has to stand on the open side
    for(const along of [-1.8,-1.0,-.3,.2,.8,1.4]){
      const x=px-fx*along+rx*side,z=pz-fz*along+rz*side;
      if(footCamWallHit(x,z,px,pz)||solidNear(x,z,.28))continue;
      const dist=Math.hypot(x-px,z-pz);
      if(dist<2)continue;
      const score=dist-Math.abs(side)*.08-along*.05;
      if(!best||score>best.score)best={x,z,dist,score};
    }
  }
  if(!best)return{dist:back,fx,fz};
  const dx=px-best.x,dz=pz-best.z;
  return{dist:best.dist,fx:dx/best.dist,fz:dz/best.dist};
}
// inside the Harbour Iron Gym (js/world.js buildIronGym), and on its doorstep
const inGym=(x,z)=>{const g=QUAY.gym;return !!g&&x>g.x0&&x<g.x1&&z>g.z0&&z<g.z1};
const atGymDoor=(x,z)=>{const g=QUAY.gym;return !!g&&x<=g.x0&&x>g.x0-5&&Math.abs(z-g.door.z)<g.door.half+.6};
// keeps the lens on the walker's side of the gym's walls, unless the line between them passes through the open door
function gymCam(eye,lens){
  const g=QUAY.gym,dx=lens.x-eye.x,dz=lens.z-eye.z,L=Math.hypot(dx,dz),inside=eye.x>g.x0,m=.35;
  if(L<1e-3)return;
  let t=1;const stop=(wall,from,d)=>{if(d)t=Math.min(t,Math.max(0,(wall-from)/d))};
  const door=dx&&Math.abs(eye.z+dz*(g.x0-eye.x)/dx-g.door.z)<g.door.half-.3;
  if(inside){
    if(lens.x<g.x0+m&&!door)stop(g.x0+m,eye.x,dx);
    if(lens.x>g.x1-m)stop(g.x1-m,eye.x,dx);
    if(lens.x>g.x0||!door){if(lens.z<g.z0+m)stop(g.z0+m,eye.z,dz);if(lens.z>g.z1-m)stop(g.z1-m,eye.z,dz)}
  }else if(lens.x>g.x0-.5-m&&!door)stop(Math.max(eye.x,g.x0-.5-m),eye.x,dx);
  // the ring, the racks and the lockers are as tall as the lens: it stays on the walker's side of them
  if(inside)for(const f of g.tall){
    const room=Math.max(f.x0-eye.x,eye.x-f.x1,f.z0-eye.z,eye.z-f.z1);if(room<=0)continue;
    const e=Math.min(.3,room*.9);let a=0,b=1;
    for(const[from,d,lo,hi]of[[eye.x,dx,f.x0-e,f.x1+e],[eye.z,dz,f.z0-e,f.z1+e]]){
      if(Math.abs(d)<1e-6){if(from<lo||from>hi)a=2}
      else{const p=(lo-from)/d,q=(hi-from)/d;a=Math.max(a,Math.min(p,q));b=Math.min(b,Math.max(p,q))}
    }
    if(a<b)t=Math.min(t,a);
  }
  if(t>=1)return;
  // against a wall there's no room behind: look down from above instead, as at home
  const reach=L*t;lens.x=eye.x+dx*t;lens.z=eye.z+dz*t;if(reach<1.6)lens.y+=2.2*(1-reach/1.6);
}
// behind and above the walker, coming in closer when a wall, tree or lamp post is in the way, and over a car standing
// there
const FOOT_FORWARD_CONE=4*Math.PI/180;
function footCam(dt,snap){
  const follow=snap?1:1-Math.exp(-dt*5),manual=FOOT_TOUCH.yaw!==null;
  if(snap)FOOT.cy+=wrapA((FOOT_TOUCH.yaw??FOOT.h)-FOOT.cy);
  else if(manual)FOOT.cy+=wrapA(/** @type {number} */(FOOT_TOUCH.yaw)-FOOT.cy)*follow;
  else{
    // A held stick keeps the view for half a second, so the first steps go the way the stick points on screen.
    // Then the camera swings round behind the walk. The walk itself stays on the heading latched at the press.
    const {latch,stick}=FOOT_TOUCH;
    const behind=FOOT.h+(typeof picnicView==="function"?picnicView():0);   // (or to the side, at a picnic: js/park.js)
    const walk=latch===null||!stick?behind:wrapA(latch-stick.angle);
    const target=latch===null||!stick||FOOT_TOUCH.holdTime<FOOT_SWING_DELAY? (latch===null||!stick?behind:latch) : walk;
    const r=FOOT_CAM.maxRate*dt;
    FOOT.cy+=clamp(wrapA(target-FOOT.cy)*(1-Math.exp(-dt/FOOT_CAM.settle)),-r,r);
  }
  if(!manual)FOOT_TOUCH.pitch*=1-follow;
  const fx=Math.sin(FOOT.cy),fz=Math.cos(FOOT.cy),p={x:FOOT.x,y:FOOT.y,z:FOOT.z};
  const l=houseLocal(p.x,p.z),edge=Math.max(Math.abs(l.x)-23.6,-l.z,l.z-30,0);
  // Across the driveway the same open doorway remains visible from either side.
  const outside=clamp((edge-1)/4,0,1),D=FOOT_CAM.dist;
  // something thin in the way outdoors: in front of it at once, then back out gently once it's passed
  // the touch stick keeps more room: a backwards walk into a post used to pull the boom to 1.2 m
  const stickCam=!!FOOT_TOUCH.stick;
  const thin=outside>0?(stickCam?footCamClearTouch(p.x,p.z,fx,fz,D):{dist:footCamClear(p.x,p.z,fx,fz,D),fx,fz}):{dist:D,fx,fz};
  const gym=inGym(p.x,p.z)||atGymDoor(p.x,p.z);
  const want=Math.min(D+((gym?D:boomClear(p.x,p.z,fx,fz,D))-D)*outside,thin.dist);
  const close=stickCam?5:30;
  if(snap||!(FOOT.boom>0))FOOT.boom=want;else FOOT.boom+=(want-FOOT.boom)*(1-Math.exp(-dt*(want<FOOT.boom?close:2.5)));
  let back=stickCam?Math.max(FOOT.boom,outside>0?2.2:FOOT.boom):FOOT.boom;
  let cx=stickCam&&outside>0?thin.fx:fx,cz=stickCam&&outside>0?thin.fz:fz;
  if(stickCam&&outside>0&&!gym){
    const safe=footCamWallSafe(p.x,p.z,cx,cz,back);
    back=safe.dist;cx=safe.fx;cz=safe.fz;
  }
  const px=p.x-cx*back,pz=p.z-cz*back,base=p.y+FOOT_CAM.height+(D-back)*(stickCam?.45:.2)+FOOT_TOUCH.pitch*back;
  const ground=outside?Math.max(base,camFloor(px,pz,p)):base;
  const py=Math.max(base+(ground-base)*outside,carClearY(px,pz));
  const gap=Math.hypot(FOOT.cp.x-p.x,FOOT.cp.z-p.z);
  const k=snap?1:1-Math.exp(-dt*(stickCam&&gap<2.3?16:10)),eye=new V3(p.x,p.y+1.1,p.z);
  FOOT.cp.lerp(new V3(px,py,pz),k);
  // never let the follow lag pull the touch camera inside about 2 m of the walker
  if(stickCam){
    const hx=FOOT.cp.x-p.x,hz=FOOT.cp.z-p.z,hd=Math.hypot(hx,hz);
    if(!snap&&hd<2&&hd>1e-4){
      const nx=p.x+hx/hd*2,nz=p.z+hz/hd*2;
      if(gym||!(outside>0&&footCamWallHit(nx,nz,p.x,p.z))){FOOT.cp.x=nx;FOOT.cp.z=nz}
    }
    // the follow must not drag the camera through a wall on the way to a safe spot
    if(outside>0&&!gym&&footCamWallHit(FOOT.cp.x,FOOT.cp.z,p.x,p.z)){FOOT.cp.x=px;FOOT.cp.z=pz}
  }
  if(gym)gymCam(eye,FOOT.cp);
  if(edge<5){
    // Preserve the chase lens's half-metre clearance along the side walls.
    // A fixed setback along an oblique ray leaves less room perpendicular to the wall.
    if(houseIn(p.x,p.z))FOOT.cp.z=HOUSE.z-clamp(houseLocal(FOOT.cp.x,FOOT.cp.z).x,-22.2,22.2);
    houseCam(eye,FOOT.cp);
  }
  // Outdoors it looks past you along the view, a little down, so you stand in the lower middle of a tall phone screen
  // with the road ahead above you (it looked down at a point 2.3 m ahead of your waist, and the near ground filled the
  // screen). Indoors it looks at you, as before. A drag up or down tilts it
  const lp=FOOT_CAM.pitch-FOOT_TOUCH.pitch,lc=Math.cos(lp)*FOOT_CAM.ahead,ly=FOOT.cp.y+Math.sin(lp)*FOOT_CAM.ahead;
  // a wall has stood the camera beside or in front of the walker: look at them, or they leave the screen
  const wallSide=stickCam&&outside>0&&(FOOT.cp.x-p.x)*fx+(FOOT.cp.z-p.z)*fz>-.4;
  // Two more ways to lose them: round a post the lens stands to one side, and a phone held upright shows only 15 degrees each
  // way, so the view turns towards them as far as it takes; and close up it passes over their head, so it tips down
  const tx=p.x-FOOT.cp.x,tz=p.z-FOOT.cp.z,away=Math.hypot(tx,tz),aside=away>.4?wrapA(Math.atan2(tx,tz)-FOOT.cy):0;
  const half=.8*Math.atan(Math.tan(camera.fov*Math.PI/360)*camera.aspect),look=FOOT.cy+aside-clamp(aside,-half,half);
  const to=new V3(FOOT.cp.x+Math.sin(look)*lc,ly,FOOT.cp.z+Math.cos(look)*lc).lerp(eye,1-Math.pow(Math.min(1,away/1.6),4));
  FOOT.cl.lerp(wallSide?eye:new V3(lerp(p.x,to.x,outside),lerp(eye.y,to.y,outside),lerp(p.z,to.z,outside)),wallSide?1:k);
  camera.position.copy(FOOT.cp);camera.lookAt(FOOT.cl);
  camera.near=.25;camera.fov+=(60-camera.fov)*(snap?1:1-Math.exp(-dt*5));camera.updateProjectionMatrix();
}
// how fast you run: a fifth faster while you're Pumped from a workout (js/life.js), unless a low need or the police
// have the better of you
const footRun=()=>FOOT_V.run*(FEEL.id==="pumped"&&needsMood()==="Pumped"?1.2:1);
function footUpdate(dt){
  // the car went somewhere without you (map travel, back to road): you're in it
  if(Math.hypot(P.x-FOOT.car[0],P.z-FOOT.car[1])>.5){footEnd();return}
  updateTraffic(dt);jobTick(dt);   // a timed delivery's clock runs while you're out of the car too (it used to stop)
  if(FOOT.m&&FOOT.m.face)faceBlink(FOOT.m.face,dt);
  if(state!=="DRIVE")return;
  // a panel open over you (the party's invitations, the kitchen's): no walking or turning behind it, tilt included (a
  // tilted phone turned you round behind the invitations; Codex's audit)
  const panel=footPanelOpen(),touchBlocked=panel||TALK.p||locked||pageZoomed;
  if(touchBlocked&&(FOOT_TOUCH.stick||FOOT_TOUCH.drag))footTouchReset();
  const stick=FOOT_TOUCH.stick?.amount>FOOT_STICK_DEAD?FOOT_TOUCH.stick:null;
  const go=panel?0:stick||gasIn()>0?1:brakeIn()>0?-1:0,run=!locked&&(stick?stick.amount>=FOOT_STICK_RUN:keys.shift||kH());
  // on a bench (js/life.js), walking or turning gets you up first
  // (steering by hand: with TILT STEERING on, a phone held a little askew ended the rest or the workout by itself)
  if(SIT.on&&!panel&&(go||Math.abs(steerHeld())>.3))sitEnd();
  if(gymBusy()&&!panel&&(go||Math.abs(steerHeld())>.3))gymStop();
  const fishing=typeof FISH!=="undefined"&&FISH.on;if(fishing&&!panel&&(go||Math.abs(steerHeld())>.3))fishStop();
  if(gymBusy()&&!document.hidden)gymTick(dt);
  if(SIT.on&&!document.hidden)sitTick(dt);   // movement and danger interrupt the final fraction of a rest interval too
  const still=TALK.p||SIT.on||gymBusy()||panel||typeof jogSet==="function"&&jogSet(),want=still?0:go>0?(run?footRun():FOOT_V.walk):go<0?-FOOT_V.back:0;
  // After looking around, steer against the visible view during its bounded
  // return. Keep the camera target independent of that changing reference.
  if(!stick){
    FOOT_TOUCH.latch=null;FOOT_TOUCH.holdTime=0;
    if(FOOT_TOUCH.yaw===null)FOOT_TOUCH.walkTime=0;
  }else{
    if(FOOT_TOUCH.latch===null||FOOT_TOUCH.yaw!==null)FOOT_TOUCH.latch=footViewYaw();
    // the swing waits out a look-drag, whose own hold is 1.5 s of walking
    if(FOOT_TOUCH.yaw===null)FOOT_TOUCH.holdTime+=dt;else FOOT_TOUCH.holdTime=0;
  }
  const reference=FOOT_TOUCH.walkTime>=FOOT_LOOK_DELAY?footViewYaw():FOOT_TOUCH.latch;
  const stickHeading=stick&&!still?wrapA((reference??footViewYaw())-stick.angle):null;
  if(stickHeading!==null)FOOT.v=Math.max(0,FOOT.v);
  FOOT.v+=clamp(want-FOOT.v,-18*dt,12*dt);
  if(stickHeading!==null)FOOT.h=footTurn(FOOT.h,stickHeading,FOOT_TURN*dt);
  else if(!still)FOOT.h=wrapA(FOOT.h-steerIn()*FOOT_V.turn*dt);
  let strideSpeed=0;
  if(SIT.on||gymBusy())FOOT.v=0;
  else if(Math.abs(FOOT.v)>.01){
    // Follow the stick immediately while the body turns. Stepping along the old facing
    // would take a forward step on a backward push and arc across the screen on turns.
    const travel=stickHeading??FOOT.h;
    let nx=FOOT.x+Math.sin(travel)*FOOT.v*dt,nz=FOOT.z+Math.cos(travel)*FOOT.v*dt;
    [nx,nz]=footClear(nx,nz,FOOT.y);
    // Pedestrians already yield when approaching a walker. Also stop the walker
    // from entering their space from behind, allowing a sideways step or retreat.
    for(const ped of PEDS){
      if(!ped.m.G.visible||ped.st==="down")continue;
      const gap=Math.hypot(nx-ped.x,nz-ped.z);
      if(gap<.48&&gap<Math.hypot(FOOT.x-ped.x,FOOT.z-ped.z)){
        nx=FOOT.x;nz=FOOT.z;break;
      }
    }
    // not into the sea, and not up a step taller than a kerb in one stride
    const g=footGround(nx,nz,FOOT.y);
    if(g>-.4&&g-FOOT.y<.6){
      strideSpeed=dt>0?Math.min(Math.abs(FOOT.v),Math.hypot(nx-FOOT.x,nz-FOOT.z)/dt):0;
      if(wantEvent("walk",strideSpeed*dt))persist();
      skillDistance("fitness",strideSpeed*dt*(run&&go>0?2:1));
      FOOT.x=nx;FOOT.z=nz;
      if(strideSpeed>0&&typeof postcardPickup==="function")postcardPickup();
    }
    if(strideSpeed<.01)FOOT.v=0;
  }else{const c=footClear(FOOT.x,FOOT.z,FOOT.y);FOOT.x=c[0];FOOT.z=c[1]}   // a passing car nudges you aside
  // Plant the feet immediately on a raised surface. Ease down when leaving it.
  const g=footGround(FOOT.x,FOOT.z,FOOT.y);
  FOOT.y=Math.max(g,FOOT.y+(g-FOOT.y)*Math.min(1,dt*14));
  FOOT.ph+=strideSpeed*dt*Math.PI/footStep(strideSpeed);if(strideSpeed<.05)FOOT.ph+=(Math.round(FOOT.ph/Math.PI)*Math.PI-FOOT.ph)*Math.min(1,dt*10);
  if(SIT.on)sitPose(dt);else if(gymBusy())gymPose(dt);else footPlace(dt,strideSpeed);
  if(fishing&&FISH.on){fishTick(dt);fishPose(dt)}
  gunFoot(dt,stickHeading!==null);
  footPrompt();
  // the car you left is switched off: its engine and tyres are silent (they used to hum on at whatever they were
  // doing when you got out, however far you walked), and the district and the clock keep up with you
  audioUpd(0,0,0,0,0,0,0,0);
  FOOT.hudT-=dt;if(FOOT.hudT<=0){FOOT.hudT=.4;$("zone").textContent=zoneAt(FOOT.x,FOOT.z);hudClock()}
  // the GPS follows you on foot too (it stood still while you walked: the drive's update never ran)
  if(FOOT_TOUCH.yaw!==null){
    FOOT_TOUCH.walkTime=strideSpeed>.05?FOOT_TOUCH.walkTime+dt:0;
    if(FOOT_TOUCH.walkTime>=FOOT_LOOK_DELAY){
      FOOT_TOUCH.yaw=null;
      // Aim once at the course at the end of the drag hold. Never chase a moving heading.
      // Leave reverse alone and let the forward cone handle small corrections.
      if(stick&&Math.abs(stick.angle)>FOOT_FORWARD_CONE&&Math.abs(stick.angle)<=Math.PI/2)
        FOOT_TOUCH.latch=wrapA(FOOT.cy-stick.angle);
    }
  }
  placeCarMesh(dt);showDamageSmoke(pc,P.damage||0,dt);footCam(dt,false);if(typeof updateGPS==="function")updateGPS(dt);drawMini();
  footDebug(dt);
}
/* ================================================================ POLICE
   Two patrol cars drive with the traffic. Commit a crime where one of them can see it and you are wanted: one star,
   or two for ramming a police car, and one more for each further crime. The crimes: crashing into a car, running
   into someone on foot, taking a car, speeding past a patrol, and hitting a police car. While you are wanted, police
   cars chase you along the roads (more of them the more stars you have) and the house, the dealership, races,
   contracts and map travel are closed to you. Stay out of their reach long enough and they lose you; let one pull up
   beside you while you're stopped and you're caught: a fine, and the stars are gone. Arrest, health and weapons
   come later (roadmap step 4). Nothing here is saved: a reload clears it. */
const COP_V={patrol:2,pool:isTouch?4:5,see:90,reach:110,caught:8,caughtT:2.5,top:31,acc:6.5,brake:13,speedKph:110,speedNear:45,
  stars:[0,1,2,3,4,4],fine:500};
const WANTED={lvl:0,evadeT:0,seen:true,last:{x:0,z:0},caughtT:0,crimeAt:-99,why:""};
let copClock=0,copNavT=0,COPNAV=null,sirenAU=null;
// an officer on foot: out of a police car that has stopped near you but can't get beside you (you're off the road)
const OFFICER={on:false,x:0,z:0,y:0,h:0,v:0,ph:0,car:null,back:false,m:null,caughtT:0,detA:0,detT:0,detSide:0};
const OFF_V={run:4.4,walk:3,reach:45,giveUp:48,outT:25,grab:1.4,grabCar:2.9,grabT:1};
const copsChasing=()=>TRAFFIC.filter(t=>t.chase&&t.e);
function initCops(){
  for(let i=0;i<COP_V.pool;i++){
    const c=buildTrafficCar(0xf1f2f4,"sedan"),G=c.G,y=TPROF.sedan.b.reduce((m,q)=>Math.max(m,q[1]),0);
    // a blue band along each side and a light bar on the roof (red on the left, blue on the right)
    const band=new THREE.MeshLambertMaterial({color:0x1d4fa8}),red=new THREE.MeshBasicMaterial({color:0x4a1010}),blue=new THREE.MeshBasicMaterial({color:0x10204a});
    const copDecor=[],copBeacons=[];
    // (along the doors only: the body narrows towards the bonnet and the boot, where a band stood out from it)
    for(const sx of[-1,1]){const b=new THREE.Mesh(GEO.box,band);b.scale.set(.04,.18,2.3);b.position.set(sx*.9,.7,.05);G.add(b);copDecor.push(b)}
    const bar=new THREE.Mesh(GEO.box,new THREE.MeshLambertMaterial({color:0x22262b}));bar.scale.set(1.15,.1,.3);bar.position.set(0,y+.05,-.25);G.add(bar);copDecor.push(bar);
    for(const[sx,m]of[[-.3,red],[.3,blue]]){const l=new THREE.Mesh(GEO.box,m);l.scale.set(.5,.13,.24);l.position.set(sx,y+.15,-.25);G.add(l);copBeacons.push(l)}
    c.copDecor=copDecor;c.copBeacons=copBeacons;
    G.visible=false;scene.add(G);
    if(!OFFICER.m)OFFICER.m=pedModel(0,1,figureLook(0x1f2f4f,0x1a2233,0xc49a7a,0x151c2a,true));
    TRAFFIC.push({c,col:0xf1f2f4,shape:"sedan",e:null,lost:true,dir:1,s:0,lane:0,off:0,offCur:0,base:0,v:0,stopT:0,hitT:0,waitT:0,passT:0,pa:null,
      wx:1e6,wz:1e6,yaw:0,cop:true,patrol:i<COP_V.patrol,chase:false,offDuty:false,lights:[red,blue]});
  }
}
// a car out of service: off the road and out of sight until it is called on
// (repaired while out of service: one shot to a stop comes back whole the next time it is called)
function copStandDown(t){t.chase=false;t.free=false;t.offDuty=false;t.e=null;t.lost=true;t.c.G.visible=false;t.wx=t.wz=1e6;t.v=0;t.damage=t.damageT=0;t.stopT=0;showDamageSmoke(t.c,0)}
const copSees=(x,z)=>TRAFFIC.some(t=>t.cop&&t.e&&Math.hypot(t.wx-x,t.wz-z)<COP_V.see);
const wantedBlock=()=>toast("LOSE THE POLICE FIRST","They're still after you: get out of their reach for a while","bad");
const CRIME={crash:["Crashed into a car in front of the police",1],ped:["Ran into someone in front of the police",1],take:["Took a car in front of the police",1],
  speed:["Speeding past the police",1],cop:["Hit a police car",2],fire:["Fired a gun in front of the police",1],
  shoot:["Shot at a car in front of the police",1],shootPed:["Shot at someone in front of the police",1],shootCop:["Shot at the police",2],
  runCop:["Ran into a police officer",2]};
// a crime at (x,z): it counts only where a police car can see it, never during a race or a test drive, and at most
// one star every 4 s (a crash is several contacts in a row). In tests the police look away unless a test asks
function crime(kind,x,z){
  if(window.__noCrime||ev||testDrive)return false;
  if(!copSees(x,z))return false;
  if(copClock-WANTED.crimeAt<4)return false;
  const[why,base]=CRIME[kind],lvl=WANTED.lvl?Math.min(5,WANTED.lvl+1):base;
  WANTED.crimeAt=copClock;if(lvl===WANTED.lvl)return false;
  const first=!WANTED.lvl;WANTED.lvl=lvl;WANTED.why=why;WANTED.evadeT=0;WANTED.seen=true;const me=copMe();WANTED.last={x:me.x,z:me.z};
  toast(first?"WANTED":"MORE POLICE",why+(first?" · get out of their reach to lose them":" · "+"★".repeat(lvl)),"bad");
  copDispatch();wantedHud();return true;
}
// you hit a car: a crash if you drove into it hard enough to do damage (a nudge isn't), a worse one if it was the police.
// rel is your own speed into it, m/s (js/cars.js): hit from behind while standing, or scraping along another car, was a
// crime, and driving into a standing one at 50 km/h wasn't
function copBump(t,rel){
  if(rel<4||copClock-(t.bumpAt||-9)<2)return;t.bumpAt=copClock;
  crime(t.cop?"cop":"crash",t.wx,t.wz);
}
const copMe=()=>BOAT.on?BOAT:FOOT.on?FOOT:P;
// as many police cars after you as your stars call for: the nearest patrol first, then cars from out of sight
function copDispatch(){
  const me=copMe(),want=COP_V.stars[WANTED.lvl];let have=copsChasing().length;
  // never one still standing wrecked where you stopped it (Codex's review of #31: it could be sent after you again)
  const free=TRAFFIC.filter(t=>t.cop&&!t.chase&&!(t.e&&(t.damage||0)>=100)).sort((a,b)=>(a.e?Math.hypot(a.wx-me.x,a.wz-me.z):1e9)-(b.e?Math.hypot(b.wx-me.x,b.wz-me.z):1e9));
  for(const t of free){if(have>=want)break;
    if(!t.e||Math.hypot(t.wx-me.x,t.wz-me.z)>400){if(!copPlace(t,170,340))continue}
    t.chase=true;t.offDuty=false;t.passT=0;have++}
  COPNAV=null;copNavT=0;
}
// a police car put on a road 170 to 340 m away, out of the camera's view, on no other car
function copPlace(t,dmin,dmax){
  const me=copMe(),cf=new V3();camera.getWorldDirection(cf);
  for(let k=0;k<80;k++){
    const e=pickEdge(),s=Math.random()*e.len,p=edgePos(e,s),dx=p.x-me.x,dz=p.z-me.z,d=Math.hypot(dx,dz);
    if(d<dmin||d>dmax||(dx*cf.x+dz*cf.z)/d>.2)continue;
    if(TRAFFIC.some(o=>o!==t&&o.e&&Math.abs(o.wx-p.x)<14&&Math.abs(o.wz-p.z)<14))continue;
    t.e=e;t.s=s;t.dir=Math.random()<.5?1:-1;t.lost=false;t.free=false;t.lane=0;setLane(t);t.v=8;t.offCur=t.off;
    const ux=p.dx*t.dir,uz=p.dz*t.dir;t.wx=p.x-uz*t.off;t.wz=p.z+ux*t.off;t.yaw=Math.atan2(ux,uz);return true;
  }
  return false;
}
// how far it is along the roads from every junction to where the police are heading (you, or where you were last seen)
function copNav(){
  const W=WANTED,me=copMe(),tx=W.seen?me.x:W.last.x,tz=W.seen?me.z:W.last.z,nr=nearestRoad(tx,tz,70)||nearestRoadGlobal(tx,tz,false);
  const dist=new Map();if(!nr)return null;
  const Q=[[nr.s,nr.e.a],[nr.e.len-nr.s,nr.e.b]];for(const[d,n]of Q)if(!dist.has(n)||d<dist.get(n))dist.set(n,d);
  // a plain search: the island has a few hundred junctions, worked out at most twice a second
  const open=[...dist.entries()];
  while(open.length){let bi=0;for(let i=1;i<open.length;i++)if(open[i][1]<open[bi][1])bi=i;const[n,d]=open.splice(bi,1)[0];if(d>dist.get(n))continue;
    for(const a of n.adj){const o=a.end==="a"?a.e.b:a.e.a,nd=d+a.e.len;if(!dist.has(o)||nd<dist.get(o)){dist.set(o,nd);open.push([o,nd])}}}
  return{dist,e:nr.e,s:nr.s,x:tx,z:tz,off:nr.d};
}
// the road a chasing car takes from a junction: the one that gets it nearest, soonest
function copPick(t,node){
  let best=null,bc=1e18;
  for(const a of node.adj){if(a.e===t.e&&node.adj.length>1)continue;
    const c=a.e===COPNAV.e?(a.end==="a"?COPNAV.s:a.e.len-COPNAV.s):a.e.len+(COPNAV.dist.get(a.end==="a"?a.e.b:a.e.a)??1e9);
    if(c<bc){bc=c;best=a}}
  return best;
}
// Off the road. A chasing car that has you in sight, within 160 m, leaves the road when you drive more than 12 m from
// any, and comes straight for you over open ground: round trees, rocks and walls, never into the sea, and slower than
// on the road. It pulls up a few metres short of you. With you back on a road, or out of its sight, it makes for the
// nearest road and carries on along the roads. (They used to keep to the roads whatever you did, so a car off the
// road shook them off.) On foot, as before, an officer gets out and comes for you
const COP_OFF={leave:12,back:8,reach:160,top:20,acc:5,turn:1.5,probe:7,stop:7};
function copOffRoad(){if(FOOT.on||BOAT.on)return false;const me=copMe();return !nearestRoad(me.x,me.z,COP_OFF.leave)}
// the sea (or a pool deep enough to drown a car), or something solid a car's width from (x,z)
function copBlocked(x,z){
  if(groundH(x,z)<-.4)return true;let hit=false;
  obstaclesNear(x,z,3,o=>{if(hit)return;
    if(o.c)hit=Math.hypot(x-o.x,z-o.z)<o.r+1.3;
    else{const dx=x-o.x,dz=z-o.z,lx=dx*o.cs-dz*o.sn,lz=dx*o.sn+dz*o.cs;hit=Math.abs(lx)<o.hx+1.2&&Math.abs(lz)<o.hz+1.2}});
  return hit;
}
// back onto the road nearest it, facing the way it was going
function copRejoin(t){
  t.free=false;const nr=nearestRoad(t.wx,t.wz,40)||nearestRoadGlobal(t.wx,t.wz,false);if(!nr)return;
  t.e=nr.e;t.s=nr.s;const q=edgePos(t.e,t.s);t.dir=Math.sin(t.yaw)*q.dx+Math.cos(t.yaw)*q.dz>=0?1:-1;t.lane=0;setLane(t);t.offCur=t.off;
}
function copFreeDrive(t,dt){
  tickDamage(t,dt);t.hitT-=dt;
  const me=copMe(),chasing=copOffRoad()&&WANTED.seen;let tx=me.x,tz=me.z,short=COP_OFF.stop;
  if(!chasing){const nr=nearestRoad(t.wx,t.wz,COP_OFF.back);if(nr){copRejoin(t);return copPose(t,dt)}
    const g=nearestRoadGlobal(t.wx,t.wz,false);if(!g){copRejoin(t);return copPose(t,dt)}tx=g.x;tz=g.z;short=0}
  const d=Math.hypot(tx-t.wx,tz-t.wz),want=Math.atan2(tx-t.wx,tz-t.wz);
  // the way ahead blocked: the nearest open heading, keeping to the side it last turned to
  const open=h=>!copBlocked(t.wx+Math.sin(h)*3,t.wz+Math.cos(h)*3)&&!copBlocked(t.wx+Math.sin(h)*COP_OFF.probe,t.wz+Math.cos(h)*COP_OFF.probe);
  let head=null;const side=t.freeSide||1;
  for(const k of[0,.4,.8,1.2,1.7,2.2])for(const sg of k?[side,-side]:[1]){const h=want+k*sg;if(head===null&&open(h)){head=h;if(k)t.freeSide=sg}}
  let target=head===null?0:Math.min(COP_OFF.top*damagePower(t),Math.sqrt(2*6*Math.max(0,d-short)));
  // boxed in (a wall's corner, trees): back up a little, then try the other side
  if(head===null){t.freeBack=(t.freeBack||0)+dt;if(t.freeBack<1.5)target=-4;else{t.freeSide=-side;t.freeBack=0}}else t.freeBack=0;
  if(head!==null){const dh=wrapA(head-t.yaw),rate=COP_OFF.turn*Math.min(1,.35+t.v/8);t.yaw+=clamp(dh,-rate*dt,rate*dt);if(Math.abs(dh)>1.2)target=Math.min(target,6)}
  t.v+=clamp(target-t.v,-COP_V.brake*dt,COP_OFF.acc*dt);
  const nx=t.wx+Math.sin(t.yaw)*t.v*dt,nz=t.wz+Math.cos(t.yaw)*t.v*dt;
  if(t.v>.05&&copBlocked(nx,nz)){t.v=0;t.freeStuck=(t.freeStuck||0)+dt}else{t.wx=nx;t.wz=nz;t.freeStuck=Math.max(0,(t.freeStuck||0)-dt)}
  // no way through for a while and you're further than an officer would run: back to the roads
  if(t.freeStuck>5&&d>OFF_V.reach){copRejoin(t);return copPose(t,dt)}
  copFreePose(t,dt);
}
function copFreePose(t,dt){
  const me=copMe(),d=Math.hypot(t.wx-me.x,t.wz-me.z);t.c.G.visible=d<560;
  if(t.c.G.visible){const fx=Math.sin(t.yaw)*1.3,fz=Math.cos(t.yaw)*1.3,yF=surfH(t.wx+fx,t.wz+fz),yB=surfH(t.wx-fx,t.wz-fz);
    t.c.G.position.set(t.wx,(yF+yB)/2,t.wz);t.c.G.rotation.set(-Math.atan((yF-yB)/2.6),t.yaw,0,"YXZ");showDamageSmoke(t.c,t.damage||0,dt)}
}
// a car stood down where it was off the road (wrecked, or the chase over): it rolls to a stop there, and once well out
// of sight it's gone, as any stood down
function copFreeIdle(t,dt){
  tickDamage(t,dt);t.v=Math.max(0,t.v-COP_V.brake*dt);t.wx+=Math.sin(t.yaw)*t.v*dt;t.wz+=Math.cos(t.yaw)*t.v*dt;copFreePose(t,dt);
  const me=copMe();if(Math.hypot(t.wx-me.x,t.wz-me.z)>400&&!t.c.G.visible){copStandDown(t)}
}
// a chasing police car: along the roads at up to about 110 km/h, round the slower traffic, straight at you once it is
// on your road, and it stops beside you
function copDrive(t,dt){
  // (its damage cooldown runs here too: it used to stay at a quarter of a second, and no hit after the first counted; PM-S4-10)
  if(!COPNAV||OFFICER.car===t){tickDamage(t,dt);t.v=Math.max(0,t.v-COP_V.brake*dt);return t.free?copFreePose(t,dt):copPose(t,dt)}
  if(t.free)return copFreeDrive(t,dt);
  if(WANTED.seen&&copOffRoad()&&Math.hypot(t.wx-copMe().x,t.wz-copMe().z)<COP_OFF.reach){t.free=true;t.freeStuck=0;return copFreeDrive(t,dt)}
  tickDamage(t,dt);t.hitT-=dt;
  const N=COPNAV,end=t.dir>0?t.e.b:t.e.a,back=t.dir>0?t.e.a:t.e.b,dEnd=t.dir>0?t.e.len-t.s:t.s;
  const top=Math.min(COP_V.top,RT[t.e.type].spd*2.1)*damagePower(t);let target=top,offT=t.off;
  if(t.e===N.e){
    // on the same road as you: head your way and pull up a few metres short
    const want=N.s>t.s?1:-1,gap=Math.abs(N.s-t.s);
    if(want!==t.dir){if(t.v<7){t.dir=want;t.offCur=-t.offCur;t.off=-t.off}else target=0}
    else{target=Math.min(top,Math.sqrt(2*7*Math.max(0,gap-6)));
      if(gap<30){const q=edgePos(t.e,t.s),ux=q.dx*t.dir,uz=q.dz*t.dir,me=copMe();offT=clamp((me.x-q.x)*-uz+(me.z-q.z)*ux,-t.e.half+1,t.e.half-1)}}
  }else{
    // the way it is facing against turning round: a U-turn if the other way is clearly shorter
    const ahead=dEnd+(N.dist.get(end)??1e9),behind=(t.e.len-dEnd)+(N.dist.get(back)??1e9);
    if(behind+40<ahead){if(t.v<7){t.dir=-t.dir;t.s=clamp(t.s,0,t.e.len);t.offCur=-t.offCur;t.off=-t.off}else target=0}
    else{const a=copPick(t,end);
      if(a){const p0=edgePos(t.e,t.dir>0?t.e.len:0),q=edgePos(a.e,a.end==="a"?0:a.e.len),inx=p0.dx*t.dir,inz=p0.dz*t.dir,od=a.end==="a"?1:-1,
          turn=Math.acos(clamp(inx*q.dx*od+inz*q.dz*od,-1,1));
        // slows for a corner: about 13 m/s through a right angle
        if(turn>.35)target=Math.min(target,Math.sqrt(13*13+2*8*Math.max(0,dEnd-4)))}}
  }
  // slower traffic in its lane ahead: round it on the other side of the road, or slow behind it if both are full
  {const p=edgePos(t.e,t.s),tx=p.dx*t.dir,tz=p.dz*t.dir;let blocked=false,other=false;
    for(const o of TRAFFIC){if(o===t||!o.e)continue;const ox=o.wx-t.wx,oz=o.wz-t.wz;if(Math.abs(ox)>24||Math.abs(oz)>24)continue;
      const gap=ox*tx+oz*tz,side=ox*-tz+oz*tx;if(gap<=0||gap>22)continue;
      if(Math.abs(side-(offT-t.offCur))<1.8)blocked=true;if(Math.abs(side-(-offT-t.offCur))<1.8)other=true}
    if(blocked){if(!other)offT=-offT;else target=Math.min(target,4)}}
  t.offCur+=clamp(offT-t.offCur,-3.5*dt,3.5*dt);
  t.v+=clamp(target-t.v,-COP_V.brake*dt,COP_V.acc*dt);
  t.s+=t.v*dt*t.dir;
  if(t.s>t.e.len||t.s<0){const node=t.s>t.e.len?t.e.b:t.e.a,over=t.s>t.e.len?t.s-t.e.len:-t.s,a=copPick(t,node);
    if(!a){t.dir=-t.dir;t.s=clamp(t.s,0,t.e.len);t.offCur=-t.offCur}
    else{t.e=a.e;if(a.end==="a"){t.dir=1;t.s=Math.min(over,t.e.len)}else{t.dir=-1;t.s=Math.max(0,t.e.len-over)}
      const ln=RT[t.e.type].lanes;t.lane=0;t.off=ln[0]*SIDE()}}
  copPose(t,dt);
}
// where a chasing car stands and how it is drawn (as updateTraffic does for the others)
function copPose(t,dt){
  const q=edgePos(t.e,t.s),ux=q.dx*t.dir,uz=q.dz*t.dir,me=copMe();
  t.wx=q.x-uz*t.offCur;t.wz=q.z+ux*t.offCur;t.yaw=Math.atan2(ux,uz);
  const d=Math.hypot(t.wx-me.x,t.wz-me.z);t.c.G.visible=d<560;
  if(t.c.G.visible){const yF=edgeY(t.e,t.s+1.3*t.dir),yB=edgeY(t.e,t.s-1.3*t.dir);t.c.G.position.set(t.wx,(yF+yB)/2+YO,t.wz);t.c.G.rotation.set(-Math.atan((yF-yB)/2.6),t.yaw,0,"YXZ");showDamageSmoke(t.c,t.damage||0,dt)}
}
function copUpdate(dt){
  copClock+=dt;const W=WANTED,me=copMe(),driving=!FOOT.on&&!BOAT.on;
  // speeding past a patrol, when you aren't wanted already
  if(!W.lvl&&driving&&carKph()>COP_V.speedKph&&TRAFFIC.some(t=>t.cop&&t.e&&Math.hypot(t.wx-P.x,t.wz-P.z)<COP_V.speedNear))crime("speed",P.x,P.z);
  // the light bars: flashing red and blue on a chase, dark otherwise
  const ph=copClock%.5<.25;
  for(const t of TRAFFIC)if(t.cop){t.lights[0].color.setHex(t.chase&&ph?0xff2a2a:0x4a1010);t.lights[1].color.setHex(t.chase&&!ph?0x2a6bff:0x10204a)}
  copSiren(dt);
  if(!W.lvl){if(OFFICER.on)copOfficer(dt,[],false);return}
  // twice a second: the way to you, and more cars if your stars call for them (a placement can fail: no road out of sight)
  copNavT-=dt;if(copNavT<=0||!COPNAV){copNavT=.5;if(copsChasing().length<COP_V.stars[W.lvl])copDispatch();COPNAV=copNav()}
  const ch=copsChasing();
  let near=1e9;for(const t of ch)near=Math.min(near,Math.hypot(t.wx-me.x,t.wz-me.z));
  // in reach of one of them, or of an officer coming for you on foot: they know where you are. Out of reach, they
  // head for where you were last seen
  W.seen=near<COP_V.reach||(OFFICER.on&&!OFFICER.back&&Math.hypot(OFFICER.x-me.x,OFFICER.z-me.z)<COP_V.reach);
  if(W.seen){W.evadeT=0;W.last={x:me.x,z:me.z}}
  else{W.evadeT+=dt;if(W.evadeT>=copLoseT()){copClear();toast("LOST THEM","The police have stopped looking for you","gold");return}}
  // caught: one beside you while you're stopped (or on foot); the boat is out of their reach
  const still=BOAT.on?false:FOOT.on?true:Math.hypot(P.vx,P.vz)<2;
  // (not through the house's walls: a patrol car outside the back wall arrested you in the room upstairs; an officer
  // on foot comes in for you. Codex's audit)
  const indoors=FOOT.on&&!BOAT.on&&typeof houseIn==="function"&&houseIn(FOOT.x,FOOT.z);
  if(still&&!indoors&&near<COP_V.caught)W.caughtT+=dt;else W.caughtT=Math.max(0,W.caughtT-dt);
  if(W.caughtT>=COP_V.caughtT){copCaught();return}
  if(copOfficer(dt,ch,still,indoors))return;
  copCarFire(dt,ch);
  // one that has fallen far behind is brought back nearer, out of sight
  // (not the car whose officer is out on foot: it was moved off with them still walking back to it; Gemini's audit)
  for(const t of ch)if(t!==OFFICER.car&&Math.hypot(t.wx-me.x,t.wz-me.z)>700&&!t.c.G.visible)copPlace(t,200,360);
  wantedHud();
}
// The officer: gets out of a chasing car that has stopped within 45 m of you when it can get no nearer (you're off
// the road), on foot or sitting still in a car. They run at you (a little slower than you run: you can get away), and
// you're caught when they reach you, on foot, or reach your door while you sit still. Get back on the move, get
// more than 48 m away, keep away for 25 s, or leave them going round walls for 15 s without getting nearer, and they go back to the car, which then carries on.
// One officer at a time
function copOfficer(dt,ch,still,indoors=false){
  if(OFFICER.m&&OFFICER.m.face)faceBlink(OFFICER.m.face,dt);
  const O=OFFICER,me=copMe(),car=O.car;
  if(!O.on){
    if(BOAT.on||!(FOOT.on||still)||!WANTED.seen)return false;
    const t=ch.find(t=>{const d=Math.hypot(t.wx-me.x,t.wz-me.z);return t.v<.4&&t.e&&copClock-(t.offAt??-99)>12&&(indoors||d>COP_V.caught)&&d<OFF_V.reach});
    if(!t)return false;
    // out of the door on the side nearer you
    const rx=Math.cos(t.yaw),rz=-Math.sin(t.yaw),sd=((me.x-t.wx)*rx+(me.z-t.wz)*rz)>=0?1:-1,c=footClear(t.wx+rx*sd*1.6,t.wz+rz*sd*1.6);
    Object.assign(O,{on:true,x:c[0],z:c[1],y:footGround(c[0],c[1]),h:t.yaw,v:0,car:t,back:false,caughtT:0,detA:0,detT:0,detSide:0,outT:0,best:1e9,down:0,fall:0,out:false,downT:0});O.m.G.rotation.set(0,t.yaw,0,"YXZ");O.m.G.visible=true;
    return false;
  }
  // shot, or run down: on LOW, where nobody falls, they stand still for 6 s, then go back to the car. Otherwise, as
  // anyone knocked down, they stay down while you're near or could see them (they used to get up after 6 s). Once
  // you can't, they're gone, and their car with them once that's out of view too; the chase calls another
  if(O.down>0){O.down-=dt;O.downT=(O.downT||0)+dt;O.caughtT=0;if(!save.violence)O.out=false;
    O.fall=Math.min(1,(O.fall||0)+dt*4*(save.violence?1:0));O.m.G.rotation.set(-Math.PI/2*O.fall,O.h,0,"YXZ");
    if(O.pool){const on=save.violence>1&&O.fall>.9&&O.m.G.visible;O.pool.visible=on;
      if(on){const r=Math.min(.85,.2+O.downT*.22);O.pool.scale.set(r,r,1);O.pool.position.set(O.x-Math.sin(O.h)*.75,O.y+.02,O.z-Math.cos(O.h)*.75)}}
    if(O.out){O.down=Math.max(O.down,.01);
      const carSeen=car&&car.e&&pedSeen({x:car.wx,z:car.wz,y:footGround(car.wx,car.wz)},me);
      if(O.downT>2&&!pedSeen(O,me)&&!carSeen){copOfficerIn();if(car&&car.e)copStandDown(car)}}
    else if(O.down<=0){O.back=true;if(car)car.offAt=copClock;O.fall=0;O.m.G.rotation.set(0,O.h,0,"YXZ")}
    return false}
  if(!car||!car.e){copOfficerIn();return false}
  // your car into them faster than about 20 km/h knocks them down, falling away from it (slower, they're only pushed
  // aside, as before); a crime the police in their car see
  if(save.violence&&!FOOT.on&&!BOAT.on){const dx=O.x-P.x,dz=O.z-P.z,cs=Math.cos(P.h),sn=Math.sin(P.h);
    if(Math.hypot(P.vx,P.vz)>PED_V.knock&&Math.abs(dx*cs-dz*sn)<1.25&&Math.abs(dx*sn+dz*cs)<2.6){
      Object.assign(O,{down:6,out:true,downT:0,caughtT:0,v:0,h:Math.atan2(P.x-O.x,P.z-O.z)});crime("runCop",O.x,O.z);return false}}
  const dMe=Math.hypot(me.x-O.x,me.z-O.z);O.outT+=dt;
  // once they turn back they go all the way to the car; it waits 12 s before sending anyone again
  if(!O.back&&(!WANTED.lvl||BOAT.on||(!FOOT.on&&!still)||dMe>OFF_V.giveUp||O.detT>15||O.outT>OFF_V.outT)){O.back=true;car.offAt=copClock}
  // in your house they go by the stairs to the floor you're on, as a friend following you does (straight at you,
  // they stood on the garage floor under the room and arrested you through it)
  const way=!O.back&&FOOT.on&&typeof houseWay==="function"?houseWay(O.x,O.z,O.y):null;
  const tx=way?way.x:O.back?car.wx:me.x,tz=way?way.z:O.back?car.wz:me.z,dx=tx-O.x,dz=tz-O.z,d=Math.hypot(dx,dz);
  if(O.back&&d<1.9){copOfficerIn();return false}
  // the chase over and you long gone: back in the car without the walk
  // (and while you're still wanted, once they're out of your sight: they walked all the way back, holding the car up;
  // Gemini's audit)
  if(O.back&&dMe>120&&(!WANTED.lvl||!pedSeen(O,me))){copOfficerIn();return false}
  const want=O.back&&!WANTED.lvl?OFF_V.walk:OFF_V.run;O.v+=clamp(want-O.v,-10*dt,6*dt);
  if(d>.05){
    // straight for you. A wall or fence in the way: round it, keeping to one side (the side with the way open
    // nearer the straight line), always taking the heading nearest straight that is open for the next metre and a half.
    // Straight is taken again as soon as it is open (one that only slid along a dry-stone wall stood there for good)
    const rot=(a)=>[dx/d*Math.cos(a)-dz/d*Math.sin(a),dx/d*Math.sin(a)+dz/d*Math.cos(a)];
    const open=(a)=>{const[vx,vz]=rot(a);for(const k of[.45,.9,1.35]){const px=O.x+vx*k,pz=O.z+vz*k,q=footClear(px,pz,O.y);if(Math.hypot(q[0]-px,q[1]-pz)>.05)return false}return true};
    if(d<1.4||open(0)){O.detA=0;O.detT=0;O.best=d}
    else{if(!O.detA)O.detSide=0;
      const sides=O.detSide?[O.detSide]:[1,-1];let best=null;
      for(const a of[.35,.7,1.05,1.4,1.75,2.1,2.45,2.8]){for(const k of sides)if(open(a*k)){best=a*k;break}if(best!==null)break}
      if(best===null)best=(O.detSide||1)*2.8;
      // the 15 s counts only while they get no nearer to where they are going: going round a long wall and gaining
      // ground starts it again (ChatGPT's review of #28)
      O.detA=best;O.detSide=Math.sign(best);if(d<O.best-2){O.best=d;O.detT=0}else O.detT+=dt}
    const[ux,uz]=rot(O.detA),st=Math.min(d,O.v*dt),c=footClear(O.x+ux*st,O.z+uz*st,O.y);
    // (at their own height, and up no step taller than a kerb in one stride)
    if(footGround(c[0],c[1],O.y)-O.y<=.6){O.x=c[0];O.z=c[1]}O.h+=wrapA(Math.atan2(ux,uz)-O.h)*Math.min(1,dt*10)}
  O.y+=(footGround(O.x,O.z,O.y)-O.y)*Math.min(1,dt*12);
  // on the same floor as you, to shoot or take hold of you
  const level=Math.abs((me.y===undefined?O.y:me.y)-O.y)<1.5;
  O.ph+=O.v*dt*3.3;const sw=Math.sin(O.ph)*Math.min(.9,O.v*.3),G=O.m.G;
  G.position.set(O.x,O.y,O.z);G.rotation.y=O.h;O.m.legs[0].rotation.x=sw;O.m.legs[1].rotation.x=-sw;O.m.arms[0].rotation.x=-sw*.8;O.m.arms[1].rotation.x=sw*.8;
  // (cover checked at their height, as the pistol's is: up in the room it was the ground floor's walls)
  // at three stars or more an officer fires at you while you're on foot, from within 20 m with a clear line: about
  // one shot in three hits at 10 m, fewer further off, 10 health a hit (the violence setting changes how hits look,
  // not the rules)
  O.shootT=(O.shootT||0)-dt;
  if(WANTED.lvl>=3&&FOOT.on&&level&&!O.back&&dMe>2&&dMe<20&&O.shootT<=0&&gunClear(O.x,O.z,me.x,me.z,.6,O.y)){
    O.shootT=1.2;gunMuzzle(O.x+Math.sin(O.h)*.5,O.y+1.35,O.z+Math.cos(O.h)*.5);gunSound();
    if(Math.random()<Math.max(.08,.45-dMe*.015))hurt(10)}
  // caught: they have hold of you (on foot), or are at your door while you sit still
  const grab=level&&(FOOT.on?dMe<OFF_V.grab:still&&dMe<OFF_V.grabCar);
  if(!O.back&&grab)O.caughtT+=dt;else O.caughtT=0;
  if(O.caughtT>=OFF_V.grabT){copOfficerIn();copCaught();return true}
  return false;
}
// the officer back in their car (or gone, if the car has been taken off the road), and the car free to drive again
function copOfficerIn(){const O=OFFICER;if(O.car&&(O.car.damage||0)<100)O.car.stopT=0;O.on=false;O.car=null;O.back=false;O.m.G.visible=false;O.down=0;O.out=false;if(O.pool)O.pool.visible=false}
// At four stars or more the two nearest chasing police cars within 30 m, with a clear line to you, fire every 1.5 s:
// in your car a hit damages the car (6), on foot it hurts you (8). Never at sea, never from a wrecked car
function copCarFire(dt,ch){
  if(WANTED.lvl<4||BOAT.on)return;
  const me=copMe(),near=ch.filter(t=>(t.damage||0)<100).map(t=>[t,Math.hypot(t.wx-me.x,t.wz-me.z)]).filter(a=>a[1]<30).sort((a,b)=>a[1]-b[1]).slice(0,2);
  for(const[t,d]of near){t.shootT=(t.shootT??.6)-dt;if(t.shootT>0)continue;t.shootT=1.5;
    // the line starts 3 m out of the police car's front, clear of its own body
    const stop=FOOT.on?.6:2.8,ux=(me.x-t.wx)/d,uz=(me.z-t.wz)/d;// (not at you on another floor: from the street they shot you up in the room through its floor; Gemini's audit)
    const cy=surfH(t.wx,t.wz);if(d<4||Math.abs((me.y??cy)-cy)>2.5||!gunClear(t.wx+ux*3,t.wz+uz*3,me.x,me.z,stop,cy))continue;
    gunMuzzle(t.wx+Math.sin(t.yaw)*2.2,1.3+footGround(t.wx,t.wz),t.wz+Math.cos(t.yaw)*2.2);gunSound();
    if(Math.random()<Math.max(.08,.45-d*.015)){if(FOOT.on)hurt(8);else{P.damageT=0;damageVehicle(P,4+6/1.4);HEALTH.hurtT=.35}}}
}
// how long out of reach it takes to lose them: longer with more stars
const copLoseT=()=>6+3*WANTED.lvl;
function copClear(){
  const W=WANTED;W.lvl=0;W.evadeT=0;W.caughtT=0;W.seen=true;COPNAV=null;
  // patrol cars go back to patrolling where they are; the others drive off and are stood down once out of sight
  // one off the road goes back onto it only if a road is right there: from further out it used to jump onto the nearest
  // road in one frame, in view (60 m in Antigravity's audit, PM-S4-03). It stays put, stood down (copFreeIdle)
  for(const t of TRAFFIC)if(t.cop&&t.chase){t.chase=false;if(t.free){if(!nearestRoad(t.wx,t.wz,COP_OFF.back)){t.offDuty=!t.patrol;continue}copRejoin(t)}if(t.e){t.lane=0;setLane(t);t.v=Math.min(t.v,t.base);t.offDuty=!t.patrol}}
  if(OFFICER.on){OFFICER.back=true;if(OFFICER.car)OFFICER.car.stopT=1e6}
  wantedHud();
}
function copCaught(){
  workCancel();
  const fine=Math.min(save.cr,COP_V.fine*WANTED.lvl),armed=save.armed;
  save.cr-=fine;if(armed)save.armed=false;persist();updateMoney();copClear();
  if(armed){gunArrest(fine);return}
  toast("CAUGHT",fine?"Fined "+fmtCr(fine)+" CR. Drive carefully near the police":"No fine: you have no credits","bad");
}
function wantedHud(){
  const el=$("wanted"),W=WANTED;show("wanted",!!W.lvl);if(!W.lvl)return;
  const key=W.lvl+(W.seen?"":"l");if(el.dataset.k===key)return;el.dataset.k=key;
  el.innerHTML="";for(let i=1;i<=5;i++){const s=document.createElement("i");s.textContent="★";if(i<=W.lvl)s.className="on";el.append(s)}
  el.classList.toggle("lost",!W.seen);el.setAttribute("aria-label","Wanted: "+W.lvl+" of 5 stars"+(W.seen?"":", out of their reach"));
}
// a two-tone siren from the nearest chasing car, louder as it comes closer
function copSiren(dt){
  if(!AU)return;
  if(!sirenAU){const o=AC.createOscillator(),g=AC.createGain();o.type="triangle";o.frequency.value=700;g.gain.value=0;o.connect(g);g.connect(AU.master);o.start();sirenAU={o,g}}
  const me=copMe();let d=1e9;for(const t of TRAFFIC)if(t.chase&&t.e)d=Math.min(d,Math.hypot(t.wx-me.x,t.wz-me.z));
  const now=AC.currentTime,v=save.sound?clamp(1-d/320,0,1)*.045:0;
  sirenAU.g.gain.setTargetAtTime(v,now,.15);sirenAU.o.frequency.setTargetAtTime(copClock%1.2<.6?660:880,now,.04);
}
/* ================================================================ PISTOL AND HEALTH (roadmap step 4, first part)
   Working decisions in docs/STEP4_DECISIONS.md. Take the pistol from the garage (GARAGE: PISTOL) and you carry it
   on foot: it locks onto the nearest target in front of you (a car, a police car, someone walking, an officer) and
   fires with G, the FIRE pad, or the controller's right shoulder. 48 rounds, refilled at the house. Cars and police
   cars stop when badly damaged; people are knocked down and get up again; officers go back to their car. What the
   police see counts towards the wanted level, as for any crime. Once you carry the pistol, being caught is an
   arrest: the fine, the pistol back to the garage, and you start outside the Harbour Hall.
   Health is yours only: 100, back to 50 slowly when nothing hurts you for 6 s, full at the house; at 0 you are
   knocked out and wake at home, 10% of your credits poorer (at most 5,000). The VIOLENCE setting: LOW nobody falls,
   STANDARD people fall, STRONG hits leave a red mark that fades. */
const GUN={max:48,ammo:0,cool:0,range:40,cone:.6,dmg:12,lock:null,flashT:0,m:null,flash:null,ring:null,sparks:[],marks:[],aimT:0,hudT:0,
  tracer:null,tracerT:0,ray:null};
// the pistol in the right hand: where the grip sits (from the elbow, down the forearm) and how it is turned there. The
// model's barrel runs along its +z with the slide on top (+y); turned a quarter round x, the barrel runs on along the
// forearm out of the fist and the slide faces the way the arm does. Unturned, the barrel stood square to the arm: it
// pointed up or down as the arm swung, and straight up when aiming (playtest 3). Tune these, not the model
const GUN_GRIP_OFFSET=new V3(0,-.3,.03),GUN_GRIP_ROTATION=new THREE.Euler(Math.PI/2,0,0);
// a low-poly pistol 0.19 m long, drawn a quarter larger than life so it reads as one on a phone; the muzzle in its own
// coordinates (before GUN_SCALE)
const GUN_SCALE=1.25,GUN_MUZZLE=new V3(0,.047,.16);
// slide and barrel, a grip raked back 17 degrees, a trigger and its guard, and sights; the slide a lighter grey so its
// outline shows against a dark road (it was two black blocks, read as a phone or a radio)
function pistolModel(){
  const dark=new THREE.MeshStandardMaterial({color:0x1d1f22,roughness:.55,metalness:.35}),
    light=new THREE.MeshStandardMaterial({color:0x5f646b,roughness:.4,metalness:.55});
  const G=new THREE.Group(),inner=new THREE.Group();inner.scale.setScalar(GUN_SCALE);G.add(inner);
  const box=(mat,w,h,l,x,y,z,rx=0)=>{const b=new THREE.Mesh(GEO.box,mat);b.scale.set(w,h,l);b.position.set(x,y,z);b.rotation.x=rx;inner.add(b)};
  box(light,.03,.03,.19,0,.047,.065);        // slide
  box(dark,.026,.02,.15,0,.024,.07);           // frame
  box(dark,.028,.105,.042,0,-.03,0,.3);        // grip, raked back
  box(dark,.007,.006,.05,0,-.004,.055);        // trigger guard
  box(dark,.007,.03,.006,0,.008,.08);
  box(dark,.005,.016,.005,0,.008,.05,-.25);    // trigger
  box(dark,.008,.008,.012,0,.066,.15);         // sights
  box(dark,.02,.008,.01,0,.066,-.022);
  const bore=new THREE.Mesh(new THREE.CylinderGeometry(.0075,.0075,.012,8),dark);bore.rotation.x=Math.PI/2;bore.position.set(0,.047,.158);inner.add(bore);
  return G;
}
const gunMuzzleAt=()=>{GUN.m.updateMatrixWorld(true);return GUN.m.localToWorld(GUN_MUZZLE.clone().multiplyScalar(GUN_SCALE))};
const FOOT_AIM_RELEASE=.5;
const HEALTH={hp:100,max:100,calm:99,hurtT:0};
function initGun(){
  // the pistol in the right hand (the walker's right is its arm on the -x side), a flash at the muzzle, a ring
  // over the locked target, and small pools of sparks and marks: all made now, so the graphics card has them ready
  const m=footModel();GUN.m=pistolModel();
  // in the scene, not in the walker's figure, following the right forearm each frame (as part of the figure it
  // changed the figure's size and shape)
  GUN.m.visible=false;scene.add(GUN.m);GUN.hand=new THREE.Object3D();GUN.hand.position.copy(GUN_GRIP_OFFSET);GUN.hand.rotation.copy(GUN_GRIP_ROTATION);m.elbows[0].add(GUN.hand);
  const hot=new THREE.MeshBasicMaterial({color:0xffd27a,transparent:true,opacity:.95,depthWrite:false,blending:THREE.AdditiveBlending});
  GUN.flash=new THREE.Mesh(GEO.ball,hot);GUN.flash.scale.setScalar(.09);GUN.flash.position.copy(GUN_MUZZLE).multiplyScalar(GUN_SCALE);GUN.m.add(GUN.flash);GUN.flash.visible=false;
  // each shot on foot: a streak from the muzzle to where it lands, for a twentieth of a second
  const line=(pts,color,op)=>{const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pts,3));
    const l=new THREE.Line(g,new THREE.LineBasicMaterial({color,transparent:true,opacity:op,depthWrite:false}));l.frustumCulled=false;l.visible=false;return l};
  GUN.tracer=line([0,0,0,0,0,1],0xffe2a0,.85);scene.add(GUN.tracer);
  // ?debug: a short red line out of the barrel, to see which way it points
  if(FOOT_DEBUG.on){const mz=GUN_MUZZLE.clone().multiplyScalar(GUN_SCALE);GUN.ray=line([mz.x,mz.y,mz.z,mz.x,mz.y,mz.z+1.2],0xff2a2a,1);GUN.m.add(GUN.ray)}
  GUN.ring=new THREE.Mesh(new THREE.TorusGeometry(.55,.05,6,24),new THREE.MeshBasicMaterial({color:0xe2483d,transparent:true,opacity:.85,depthWrite:false}));
  GUN.ring.rotation.x=Math.PI/2;GUN.ring.visible=false;scene.add(GUN.ring);
  for(let i=0;i<6;i++){const k=new THREE.Mesh(GEO.ball,hot.clone());k.scale.setScalar(.18);k.visible=false;scene.add(k);GUN.sparks.push({m:k,t:0})}
  const red=new THREE.MeshBasicMaterial({color:0x7a0d0d,transparent:true,opacity:0,depthWrite:false});
  for(let i=0;i<6;i++){const k=new THREE.Mesh(new THREE.CircleGeometry(.35,12),red.clone());k.rotation.x=-Math.PI/2;k.visible=false;scene.add(k);GUN.marks.push({m:k,t:0})}
  // on STRONG, a pool of blood spreads under someone lying knocked down: one for each person, made now with the rest.
  // An uneven edge, turned differently for each, so it doesn't read as a disc
  const pool=new THREE.CircleGeometry(1,18),at=pool.attributes.position;
  for(let i=1;i<at.count;i++){const a=Math.atan2(at.getY(i),at.getX(i)),r=.8+.13*Math.sin(a*3+1.3)+.07*Math.cos(a*5);at.setXY(i,Math.cos(a)*r,Math.sin(a)*r)}
  const blood=new THREE.MeshBasicMaterial({color:0x5a0909,transparent:true,opacity:.9,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  [...PEDS,...VERGE,OFFICER].forEach((p,i)=>{const k=new THREE.Mesh(pool,blood);k.rotation.set(-Math.PI/2,0,i*2.4);k.visible=false;scene.add(k);p.pool=k});
}
// knocked down, by a shot or a car. On STANDARD and STRONG they stay down until you've looked away (pedStep): nobody
// gets up again in front of you. On LOW, where nobody falls, they stand still for 6 s and walk on
function pedKnock(p){p.st="down";p.t=6;p.v=0;p.out=save.violence>0;p.downT=0}
const gunWant=()=>!locked&&(keys.g||pad.F||GP.fire);
// whether a shot from (x0,z0) gets to (x1,z1) without a wall in the way (cars count as cover too)
// (every 0.8 m up to the stop short of the target; closer than that, the point halfway: the first 0.8 m point could lie past
// the target, so a wall behind you counted as cover; Gemini's audit)
function gunClear(x0,z0,x1,z1,stop,y){
  const d=Math.hypot(x1-x0,z1-z0),n=Math.floor((d-stop)/.8),free=t=>{const x=x0+(x1-x0)*t,z=z0+(z1-z0)*t,c=footClear(x,z,y);return Math.hypot(c[0]-x,c[1]-z)<=.05};
  if(n<1)return d-stop<=.05||free((d-stop)/2/d);
  for(let k=1;k<=n;k++)if(!free(k*.8/d))return false;
  return true;
}
// the nearest target within 40 m and about 35 degrees of where you face, in a clear line. From the car, the shot
// starts 3 m ahead of its middle (clear of its own body: your car never blocks your shots)
function gunFrom(){if(FOOT.on)return{x:FOOT.x,z:FOOT.z,h:FOOT.h,y:FOOT.y+1.3};const f=fwdOf(P.h);return{x:P.x+f.x*3,z:P.z+f.z*3,h:P.h,y:P.y+1.1}}
function gunPick(){
  const F=gunFrom(),fx=Math.sin(F.h),fz=Math.cos(F.h),list=[];
  for(const t of TRAFFIC)if(t.e&&t.c.G.visible&&(t.damage||0)<100)list.push({k:t.cop?"cop":"car",x:t.wx,z:t.wz,y:1,o:t,stop:2.8});
  if(pedOn)for(const p of PEDS)if(p.m.G.visible&&p.st!=="down"&&p.st!=="ride")list.push({k:"ped",x:p.x,z:p.z,y:1.2,o:p,stop:.6});
  if(OFFICER.on&&!(OFFICER.down>0))list.push({k:"officer",x:OFFICER.x,z:OFFICER.z,y:1.2,o:OFFICER,stop:.6});
  for(const p of VERGE)if(p.m.G.visible&&p.st!=="down")list.push({k:"ped",x:p.x,z:p.z,y:1.2,o:p,stop:.6});
  let best=null,bs=1e9;
  // in the house, only on your own floor: up in the room you locked onto (and shot) an officer standing on the garage
  // floor below, through it. Where they stand: an officer or someone walking at their height, a car on the road
  const at=q=>q.o===OFFICER||q.k==="ped"?q.o.y:surfH(q.x,q.z),house=typeof FOOT!=="undefined"&&FOOT.on&&typeof houseIn==="function";
  for(const q of list){const dx=q.x-F.x,dz=q.z-F.z,d=Math.hypot(dx,dz);if(d<.8||d>GUN.range)continue;
    if(house&&(houseIn(F.x,F.z)||houseIn(q.x,q.z))){const y=at(q);if(Number.isFinite(y)&&Math.abs(y-(F.y-1.3))>2.5)continue}
    const a=Math.acos(clamp((dx*fx+dz*fz)/d,-1,1));if(a>GUN.cone)continue;
    const sc=d+a*25;if(sc<bs&&gunClear(F.x,F.z,q.x,q.z,q.stop,F.y-(typeof FOOT!=="undefined"&&FOOT.on?1.3:1.1))){bs=sc;best=q}}
  return best;
}
function gunSpark(x,y,z){const s=GUN.sparks.find(s=>s.t<=0)||GUN.sparks[0];s.t=.12;s.m.position.set(x,y,z);s.m.visible=true}
// on foot, the shot's streak from the pistol's muzzle to (x,y,z); none with FLASHES OFF
function gunTracer(x,y,z){
  if(!FOOT.on||!save.flash||!GUN.tracer||!GUN.m||!GUN.m.visible)return;
  const a=GUN.tracer.geometry.attributes.position,mz=gunMuzzleAt();a.setXYZ(0,mz.x,mz.y,mz.z);a.setXYZ(1,x,y,z);a.needsUpdate=true;GUN.tracer.visible=true;GUN.tracerT=.05;
}
// a flash at a gun's muzzle: none with FLASHES OFF (Codex's review of #35: police and car shots still flashed).
// Where a shot lands still shows; nothing else about the shot changes
function gunMuzzle(x,y,z){if(save.flash)gunSpark(x,y,z)}
// (on the floor they stand on: up in the room the mark was on the garage floor below; Gemini's audit)
function gunMark(x,z,y){if(save.violence<2)return;const k=GUN.marks.find(k=>k.t<=0)||GUN.marks[0];k.t=4;k.m.position.set(x,footGround(x,z,y)+.03,z);k.m.material.opacity=.7;k.m.visible=true}
function gunSound(){if(!AU||!save.sound)return;const s=AC.createBufferSource();s.buffer=AU.buf;const f=AC.createBiquadFilter();f.type="bandpass";f.frequency.value=1500;f.Q.value=.6;
  const g=AC.createGain(),t=AC.currentTime;g.gain.setValueAtTime(.45,t);g.gain.exponentialRampToValueAtTime(.001,t+.16);s.connect(f);f.connect(g);g.connect(AU.master);s.start(0,Math.random()*.5);s.stop(t+.18)}
function gunFire(){
  if(GUN.ammo<=0){toastOnce("gun",["OUT OF ROUNDS","Refill at your house"]);GUN.cool=.4;return false}
  GUN.ammo--;GUN.cool=.32;GUN.flashT=.06;gunSound();
  const F=gunFrom(),q=GUN.lock;
  if(!FOOT.on)gunMuzzle(F.x,F.y,F.z);   // from the car: the flash at the bonnet
  if(!q){const x=F.x+Math.sin(F.h)*25,z=F.z+Math.cos(F.h)*25,y=footGround(x,z)+.2;gunSpark(x,y,z);gunTracer(x,F.y,z);crime("fire",F.x,F.z);return true}
  const by=q.k==="car"||q.k==="cop"?surfH(q.x,q.z):q.o.y,hy=by+q.y+(q.k==="car"||q.k==="cop"?0:.1);
  gunSpark(q.x,hy,q.z);gunTracer(q.x,hy,q.z);
  // a hit counts where the police can see it happen, or see you fire (Codex's review of #31: a patrol beside you
  // could watch you shoot someone 40 m away and do nothing). One crime either way, never two
  const seen=(k,x,z)=>{if(!copSees(x,z)&&copSees(F.x,F.z))crime(k,F.x,F.z);else crime(k,x,z)};
  if(q.k==="car"||q.k==="cop"){const t=q.o;t.damageT=0;damageVehicle(t,4+GUN.dmg/1.4);
    // badly damaged: it stops where it is, out of the chase for good
    if((t.damage||0)>=100){t.stopT=1e6;t.v=0;if(t.cop){t.chase=false;t.offDuty=true}}
    seen(q.k==="cop"?"shootCop":"shoot",q.x,q.z)}
  else if(q.k==="ped"){const p=q.o;pedKnock(p);gunMark(p.x,p.z,p.y);seen("shootPed",p.x,p.z);lifeHurt(p,25)}
  else{const O=q.o;O.down=6;O.out=save.violence>0;O.downT=0;O.caughtT=0;gunMark(O.x,O.z,O.y);seen("shootCop",O.x,O.z)}
  return true;
}
// in the car, every frame: the lock ahead and firing (the pistol itself isn't seen). Not in a race or a test drive
function gunCar(dt){
  const on=save.armed&&!ev&&!testDrive;GUN.cool-=dt;GUN.flashT-=dt;GUN.m.visible=false;GUN.flash.visible=false;if(GUN.tracer)GUN.tracer.visible=false;
  GUN.lock=on?gunPick():null;
  if(on&&gunWant()&&GUN.cool<=0)gunFire();
  const q=GUN.lock;GUN.ring.visible=!!q;if(q){GUN.ring.position.set(q.x,footGround(q.x,q.z)+(q.k==="car"||q.k==="cop"?2.1:2.05),q.z);GUN.ring.rotation.z+=dt*2}
}
// on foot, every frame: the pistol in your hand, the lock, firing, the right arm raised to aim
function gunFoot(dt,followStick=false){
  const on=save.armed&&FOOT.on&&!gymBusy();GUN.m.visible=on;   // (put away while you work out: js/life.js)
  GUN.cool-=dt;GUN.flashT-=dt;GUN.flash.visible=GUN.flashT>0&&save.flash;
  GUN.tracerT-=dt;if(GUN.tracer)GUN.tracer.visible=on&&GUN.tracerT>0;
  // talking or sitting on a bench (js/life.js) holds the pistol: no aim and no fire, and a fire button still held at
  // goodbye (or on getting up) waits to be let go
  const talking=!!TALK.p||SIT.on||WORK.panel||SHIFT.panel,want=gunWant();
  if(TALK.fireHold&&!talking&&!want)TALK.fireHold=false;
  const canAim=on&&!talking&&!TALK.fireHold&&!locked,holdingFire=canAim&&want;
  GUN.aimT=canAim?(holdingFire?FOOT_AIM_RELEASE:Math.max(0,GUN.aimT-dt)):0;
  const aiming=GUN.aimT>0;
  GUN.lock=aiming?gunPick():null;
  const q=GUN.lock;GUN.ring.visible=!!q;if(q){const by=q.k==="car"||q.k==="cop"?surfH(q.x,q.z):q.o.y;GUN.ring.position.set(q.x,by+(q.k==="car"||q.k==="cop"?2.1:2.05),q.z);GUN.ring.rotation.z+=dt*2}
  const m=FOOT.m,arm=m?.arms[0];
  if(arm)arm.rotation.y=0;
  if(aiming){
    const yaw=q?wrapA(Math.atan2(q.x-FOOT.x,q.z-FOOT.z)-FOOT.h):0;
    const armYaw=followStick?yaw:0;
    if(CHAR_GLB.ready&&CHAR_GLB.bones.upperArmR&&CHAR_GLB.restQ.upperArmR){
      const {upperArmR:shoulder,forearmR}=CHAR_GLB.bones;
      if(!CHAR_AIM_ANIM.overridden){
        CHAR_AIM_ANIM.upper.copy(shoulder.quaternion);
        if(forearmR)CHAR_AIM_ANIM.fore.copy(forearmR.quaternion);
        CHAR_AIM_ANIM.overridden=true;
      }
      shoulder.quaternion.copy(CHAR_GLB.restQ.upperArmR).multiply(CHAR_AIM_UPPER_Q);
      if(armYaw){
        // The prototype's shoulder parent axes are rotated. Express world up in that parent's frame.
        const up=CHAR_AIM_UP.set(0,1,0).applyQuaternion(shoulder.parent.getWorldQuaternion(CHAR_AIM_PARENT_Q).invert());
        shoulder.quaternion.premultiply(CHAR_AIM_YAW_Q.setFromAxisAngle(up,armYaw));
      }
      if(forearmR&&CHAR_GLB.restQ.forearmR)forearmR.quaternion.copy(CHAR_GLB.restQ.forearmR).multiply(CHAR_AIM_FORE_Q);
    }else{arm.rotation.set(-1.52,armYaw,0,"YXZ");m.elbows[0].rotation.x=0}   // straight out, the barrel along it
    // With the stick engaged only the arm aims. Keyboard and controller keep the original body turn.
    if(q&&!followStick)FOOT.h+=yaw*Math.min(1,dt*6);
    m.G.rotation.y=FOOT.h;
  }else if(on&&arm&&!CHAR_GLB.ready){
    // carried, not aimed: the gun arm hangs relaxed and swings a little, the elbow bent so the barrel points at the
    // ground ahead of your feet. It swung through the whole run with the other arm, the barrel waving up and down
    arm.rotation.x*=.3;arm.rotation.z=-.16;m.elbows[0].rotation.x=-.45;
  }
  if(on)gunSyncTransform();
  // fired once the arm is up this frame, so even the first shot leaves from the muzzle where it is aimed
  if(holdingFire&&GUN.cool<=0)gunFire();
}
// ?debug in the address: on foot, a panel with the stick (x right, y up), the latched stick direction, the view's yaw,
// your heading, whether you're aiming and the camera's distance; and a short red line out of the pistol's barrel
const FOOT_DEBUG={on:/[?&]debug\b/.test(location.search),el:/** @type {HTMLElement|null} */(null),t:0};
function footDebug(dt){
  if(!FOOT_DEBUG.on)return;
  if(GUN.ray)GUN.ray.visible=!!GUN.m&&GUN.m.visible;
  if((FOOT_DEBUG.t-=dt)>0)return;FOOT_DEBUG.t=.1;
  if(!FOOT_DEBUG.el){const d=document.createElement("div");d.id="footDebug";
    d.style.cssText="position:fixed;left:8px;top:42%;z-index:99;pointer-events:none;background:rgba(0,0,0,.72);color:#fff;font:600 11px/1.4 ui-monospace,monospace;padding:4px 7px;border-radius:4px;white-space:pre";
    document.body.appendChild(d);FOOT_DEBUG.el=d}
  const deg=a=>a===null||a===undefined?"-":Math.round(wrapA(a)*180/Math.PI)+"°",s=FOOT_TOUCH.stick;
  FOOT_DEBUG.el.style.display="";
  FOOT_DEBUG.el.textContent="stick x "+(s?s.x.toFixed(2):"-")+" y "+(s?s.y.toFixed(2):"-")+"\ninput yaw "+deg(FOOT_TOUCH.latch)+
    "\ncamera yaw "+deg(FOOT.cy)+"\nyou "+deg(FOOT.h)+"\naiming "+(GUN.aimT>0?"yes":"no")+"\ncamera "+FOOT.boom.toFixed(2)+" m back";
}
// First-aid kits at four fixed places: walk or drive over one for +50 health (up to 100). Each comes back 2 minutes
// after it is taken; a kit isn't taken at full health. Shown on the minimap within 150 m
const KITS=[];
function initKits(){
  const hm=gW(0,-8),spots=[[QUAY.fountain[0]+13,QUAY.fountain[1]],[PIER.x0-18,4],[hm.x+6,hm.z+4],[DEALER_MARK.x-8,DEALER_MARK.z+3]];
  const white=new THREE.MeshLambertMaterial({color:0xf4f4f2}),red=new THREE.MeshBasicMaterial({color:0xd8322a});
  for(const[x0,z0]of spots){const c=footClear(x0,z0),G=new THREE.Group();
    const b=new THREE.Mesh(GEO.box,white);b.scale.set(.6,.42,.42);G.add(b);
    for(const[w,h]of[[.34,.1],[.1,.34]])for(const sz of[-1,1]){const r=new THREE.Mesh(GEO.box,red);r.scale.set(w,h,.02);r.position.z=sz*.215;G.add(r)}
    G.position.set(c[0],footGround(c[0],c[1])+.8,c[1]);scene.add(G);KITS.push({x:c[0],z:c[1],G,back:0})}
}
function kitTick(dt){
  const me=FOOT.on?FOOT:P,reach=FOOT.on?1.6:3,H=HEALTH;
  for(const k of KITS){
    if(k.back>0){k.back-=dt;k.G.visible=k.back<=0;continue}
    k.G.rotation.y+=dt*1.5;k.G.position.y=footGround(k.x,k.z)+.8+Math.sin(copClock*2+k.x)*.08;
    if(!BOAT.on&&state==="DRIVE"&&H.hp<H.max&&H.hp>0&&Math.hypot(me.x-k.x,me.z-k.z)<reach){const was=H.hp;H.hp=Math.min(H.max,H.hp+50);k.back=120;k.G.visible=false;
      // (what it gave: at 99 it said +50; Codex's audit)
      toast("FIRST AID","+"+Math.round(H.hp-was)+" health · this one is back in 2 minutes","gold")}}
}
function hurt(n){
  const H=HEALTH;if(H.hp<=0||n<=0)return;workCancel();H.hp=Math.max(0,H.hp-n);H.calm=0;H.hurtT=.5;
  if(H.hp<=0)knockedOut();
}
// out cold: home, a little poorer; nothing you were doing carries on (a chase, a contract, a taken car)
function knockedOut(){
  const fine=Math.min(Math.round(save.cr*.1),5000);save.cr-=fine;persist();updateMoney();
  if(OFFICER.on)copOfficerIn();copClear();
  toast("KNOCKED OUT","You came round at home"+(fine?" · "+fmtCr(fine)+" CR gone":""),"bad");
  goGarage(false);HEALTH.hp=HEALTH.max;
}
// arrested (caught while carrying the pistol): out of the car, the pistol taken back to the garage, and set down
// on the road outside the Harbour Hall
function gunArrest(fine){
  if(FOOT.on)footEnd();
  fadeThen(420,()=>{const nr=nearestRoadGlobal(QUAY.hall[0],QUAY.hall[1]+QUAY.hall[3]+14,true);if(nr){placeOnRoad(nr,1);snapCam()}});
  toast("ARRESTED",(fine?"Fined "+fmtCr(fine)+" CR. ":"")+"Your pistol is back in the garage","bad");
}
function drawDamageEdge(crash){
  const hit=save.flash?Math.max(crash,HEALTH.hurtT*.9,0):0;
  const opacity=hit+(HEALTH.hp<30?.15:0);
  $("edge").style.boxShadow=`inset 0 0 140px rgba(226,72,61,${opacity.toFixed(3)})`;
}
function healthTick(dt){
  const H=HEALTH;H.calm+=dt;H.hurtT-=dt;kitTick(dt);
  // the pistol and the lock ring go on the boat and whenever you aren't playing (the ring stayed over the target)
  if(BOAT.on||state!=="DRIVE"){GUN.ring.visible=false;GUN.m.visible=false;GUN.lock=null}
  if(H.calm>6&&H.hp<50&&H.hp>0)H.hp=Math.min(50,H.hp+4*dt);
  for(const s of GUN.sparks)if(s.t>0){s.t-=dt;if(s.t<=0)s.m.visible=false}
  for(const k of GUN.marks)if(k.t>0){k.t-=dt;k.m.material.opacity=Math.min(.7,k.t*.35);if(k.t<=0)k.m.visible=false}
  if(FOOT.on||BOAT.on)drawDamageEdge(0);
  GUN.hudT-=dt;if(GUN.hudT<=0){GUN.hudT=.1;
    const show1=(save.armed&&!BOAT.on)||H.hp<H.max;show("gunHud",show1);
    // the FIRE pad: whenever the pistol can be fired, kept up to date here rather than only on getting in or out
    // (Codex's review of #35: it was missing on the first drive after taking the pistol, and stayed in races)
    const ready=gunReady();show("bF",ready);if(!BOAT.on)keyHints(FOOT.on);
    if(show1){$("hpBar").style.width=Math.round(H.hp/H.max*100)+"%";$("gunHud").classList.toggle("low",H.hp<30);
      // on a computer the pill also says which key fires (on a phone the FIRE pad does)
      const t=save.armed?(GUN.ammo?"PISTOL "+GUN.ammo+(ready&&!isTouch?" · G TO FIRE":""):"PISTOL EMPTY"):"";$("gunTxt").textContent=t;$("gunHud").classList.toggle("empty",save.armed&&!GUN.ammo)}}
}
/* ================================================================ PEDESTRIANS
   People walking in Old Quay: round the blocks on the pavements, across the streets on the zebra crossings when no car is
   coming, standing a while now and then. They are scenery with manners, nothing more yet: a car can't hurt them
   (they hurry out of its way and are never left inside it), and traffic stops for one who is crossing. They are
   only worked out while you are near the town. */
// knock: a car hitting someone faster than this (m/s, about 20 km/h) knocks them down; slower, they stagger
const PED_V={walk:1.35,hurry:3.3,r:.3,line:6.3,cap:isTouch?6:10,near:420,see:260,knock:5.5};
const PEDS=[],PED_NODES=[],PED_EDGES=[];let pedOn=false;
// the avenue's centre line where it passes the blocks (it curves; the other streets are straight)
const avenueZ=x=>{const A=[[560,40],[640,38],[720,36],[800,32]];for(let i=1;i<A.length;i++)if(x<=A[i][0]||i===A.length-1){const[a,b]=[A[i-1],A[i]];return a[1]+(b[1]-a[1])*clamp((x-a[0])/(b[0]-a[0]),0,1)}};
// one shape per kind of limb and body for each mix of clothes, shared by everyone dressed that way
const PED_LOOKS=[],PED_MAT=new THREE.MeshLambertMaterial({vertexColors:true});
function pedLook(k){
  if(PED_LOOKS[k])return PED_LOOKS[k];
  const top=[0xb8452f,0x3d6b78,0xd8b23a,0x5a7a4a,0x7a5a8a,0xe9e2d2,0x2f4a6b][k%7],legs=[0x3b4658,0x6b5a45,0x2a2f33,0x8a8f96][k%4],
    skin=[0xc49a7a,0x8d5a3c,0xe0b89a,0x6b4a34][(k*3+1)%4],hair=[0x2a1d16,0x151210,0x6b4a2a,0x8a8a86][(k*5+2)%4];
  return PED_LOOKS[k]=figureLook(top,legs,skin,hair,false);
}
// a person's body, legs and arms as three shared shapes; cap adds a peaked cap's brim (the police)
function figureLook(top,legs,skin,hair,cap){
  const shoe=0x2a2320;
  const ball=new THREE.SphereGeometry(1,10,8),cyl=(a,b,l)=>new THREE.CylinderGeometry(a,b,l,8);
  const body=merge([{g:ball,m:mat(0,.955,-.009,0,.168,.05,.089),c:legs},{g:crowdShape.shirt,m:mat(0,0,0),c:top},
    {g:cyl(.048,.059,.108),m:mat(0,1.518,-.004),c:skin},
    {g:crowdHair,m:mat(0,1.655,.003,0,.101,.12,.113),c:hair},...(cap?[{g:new THREE.CylinderGeometry(.118,.118,.05,12),m:mat(0,1.745,0),c:hair},{g:GEO.box,m:mat(0,1.725,.1,0,.2,.02,.1),c:0x0b0f18}]:[])]);
  const leg=merge([{g:crowdShape.thigh,m:mat(0,0,0),c:legs},{g:crowdShape.shin,m:mat(0,-.44,0),c:legs},{g:crowdShape.shoe,m:mat(0,-.44,0),c:shoe}]);
  const arm=merge([{g:cap?crowdShape.jacketArm:crowdShape.sleeve,m:mat(0,0,0),c:top},
    ...(!cap?[{g:crowdShape.upperArm,m:mat(0,0,0),c:skin}]:[]),
    {g:cap?crowdShape.cuff:crowdShape.forearm,m:mat(0,-.278,0),c:cap?top:skin},
    {g:ball,m:mat(0,-.549,.008,0,.026,.068,.033),c:skin}]);
  // the head is its own mesh, with a painted face (faceTex); the eyes' colour follows the clothes, for variety
  return{body,leg,arm,face:faceTex(skin,hair,FACE_IRIS[(top^legs)%FACE_IRIS.length],false)};
}
function pedModel(k,h,look){
  const L=look||pedLook(k),G=new THREE.Group(),legs=[],arms=[];
  const b=new THREE.Mesh(L.body,PED_MAT);b.castShadow=true;G.add(b);
  const fm=new THREE.MeshLambertMaterial({map:L.face.open}),hd=new THREE.Mesh(crowdHead,fm);
  hd.position.set(0,1.655,.005);hd.scale.set(.098,.118,.108);hd.castShadow=true;G.add(hd);
  for(const s of[-1,1]){const l=new THREE.Mesh(L.leg,PED_MAT);l.position.set(s*.092,.92,0);G.add(l);legs.push(l);
    const a=new THREE.Mesh(L.arm,PED_MAT);a.position.set(s*.181,1.407,0);a.rotation.z=s*.105;G.add(a);arms.push(a)}
  G.scale.setScalar(h);G.visible=false;scene.add(G);return{G,legs,arms,face:{m:fm,tex:L.face,t:1+Math.random()*5,shut:false}};
}
// Who's about in Old Quay: there are fewer places for people (6 on a phone, 10 on a computer) than the sixteen who live
// there, so each time you leave, everyone but a friend with you makes way for the next in turn, and all sixteen come
// round (on a phone only the first six could ever be met: Codex's review of #114). Each looks and stands as always
// someone you knocked down still shows it the next time you meet them, even if they've made way meanwhile (js/life.js)
let pedTurn=0;const pedMad=new Set();
function pedRotate(){
  if(typeof PEOPLE==="undefined"||PEDS.length>=PEOPLE.length)return;
  if(!pedTurn)pedTurn=PEDS.length;
  const here=new Set(PEDS.filter(p=>p===RIDE.p||p===TALK.p).map(p=>p.pid));
  for(const p of PEDS){if(p===RIDE.p||p===TALK.p)continue;
    let id=pedTurn%PEOPLE.length;while(here.has(id))id=++pedTurn%PEOPLE.length;
    pedTurn++;here.add(id);if(id===p.pid)continue;
    if(p.mad)pedMad.add(p.pid);
    scene.remove(p.m.G);p.m.face.m.dispose();
    p.m=pedModel(id,.94+rnd(id,38)*.12);p.pid=id;p.mad=pedMad.delete(id);p.hitAt=undefined;
    // the bubble over their head moves to the newcomer, hidden till they've something to say: it stayed on the one who
    // left, out of the scene, so the newcomer's reactions never showed. Nor does the newcomer start knocked down, as the
    // one who left was (on LOW, where nobody lies down for long, they took it over; Codex's review)
    if(p.emo){p.m.G.add(p.emo.sp);p.emo.sp.visible=false;p.emo.t=p.emo.T}
    if(p.st==="down"){p.st="idle";p.t=1.5;p.v=0;p.out=false;p.downT=0}}
}
function buildPeds(){
  const xs=[560,620,690,760],o=PED_V.line,B=/** @type {any[]} */ ([]);
  const node=(x,z)=>{const n={x,z,adj:[]};PED_NODES.push(n);return n};
  // in: the unit direction from the pavement into the block (away from the road), for stepping aside. Crossings have none
  const link=(a,b,cross,inx=0,inz=0)=>{const e={a,b,cross,len:Math.hypot(b.x-a.x,b.z-a.z),inx,inz};a.adj.push(e);b.adj.push(e);PED_EDGES.push(e)};
  // how far from a junction's middle its zebra crossings are painted (see buildRoadMeshes: 0.8 m clear of the
  // junction, 3 m wide)
  const zebra=(x,z)=>{let b=null,bd=1e9;for(const n of NODES){const d=Math.hypot(n.x-x,n.z-z);if(d<bd){bd=d;b=n}}return(b.r||6)+2.3};
  const chain=(ns,inx,inz)=>{for(let k=1;k<ns.length;k++)link(ns[k-1],ns[k],false,inx,inz)};
  for(let i=0;i<3;i++){B[i]=[];for(let j=0;j<2;j++){
    const xa=xs[i],xb=xs[i+1],x0=xa+o,x1=xb-o,zT=x=>j?avenueZ(x):-120,zB=x=>j?190:avenueZ(x);
    // the four corners, and on each side the two places where a zebra crossing meets this pavement
    const nw=node(x0,zT(x0)+o),ne=node(x1,zT(x1)+o),se=node(x1,zB(x1)-o),sw=node(x0,zB(x0)-o);
    const top=x=>node(x,zT(x)+o),bot=x=>node(x,zB(x)-o);
    const N1=top(xa+zebra(xa,zT(xa))),N2=top(xb-zebra(xb,zT(xb))),S1=bot(xa+zebra(xa,zB(xa))),S2=bot(xb-zebra(xb,zB(xb))),
      W1=node(x0,zT(xa)+zebra(xa,zT(xa))),W2=node(x0,zB(xa)-zebra(xa,zB(xa))),E1=node(x1,zT(xb)+zebra(xb,zT(xb))),E2=node(x1,zB(xb)-zebra(xb,zB(xb)));
    chain([nw,N1,N2,ne],0,1);chain([ne,E1,E2,se],-1,0);chain([se,S2,S1,sw],0,-1);chain([sw,W2,W1,nw],1,0);
    B[i][j]={N1,N2,S1,S2,W1,W2,E1,E2}}}
  // on the zebra crossings: over the side streets between neighbouring blocks, and over the avenue
  for(let i=0;i<2;i++)for(let j=0;j<2;j++){link(B[i][j].E1,B[i+1][j].W1,true);link(B[i][j].E2,B[i+1][j].W2,true)}
  for(let i=0;i<3;i++){link(B[i][0].S1,B[i][1].N1,true);link(B[i][0].S2,B[i][1].N2,true)}
  const walks=PED_EDGES.filter(e=>!e.cross);
  for(let i=0;i<PED_V.cap;i++){
    const e=walks[Math.floor(rnd(i,31)*walks.length)],fwd=rnd(i,32)<.5;
    PEDS.push({e,from:fwd?e.a:e.b,s:rnd(i,33)*e.len,v:0,st:"walk",t:0,off:(rnd(i,34)-.5)*1.1,o:0,ph:rnd(i,35)*TAU,h:0,x:0,z:0,y:0,
      seed:1+Math.floor(rnd(i,36)*1e6),pace:.85+rnd(i,37)*.35,pid:i,m:pedModel(i,.94+rnd(i,38)*.12)});
  }
  buildVergeWalkers();
}

const VERGE=[],vergeSites=[],vergeView=new V3();
let vergeIndex=0,vergeWait=0;
function buildVergeWalkers(){
  for(let i=0;i<(isTouch?4:8);i++)VERGE.push({verge:true,e:null,m:pedModel(i,.94+rnd(i,38)*.12),pace:.9+rnd(i,37)*.2});
  for(const e of EDGES)if(e.type==="country"){
    for(let s=22;s+16<e.len-14;s+=12)for(const side of [-1,1]){
      const a=edgePos(e,s),b=edgePos(e,s+16),len=Math.hypot(b.x-a.x,b.z-a.z);
      if(len<15.9)continue;
      const inx=side*(b.z-a.z)/len,inz=side*(a.x-b.x)/len;
      const setback=e.half+4.5,offset=setback+.5;
      for(const q of [a,b]){q.x+=inx*offset;q.z+=inz*offset}
      // Exclude the district, junctions, other carriageways and verges that bend away.
      let clear=true,lastY=null;
      for(let j=0;j<=4;j++){
        const x=a.x+(b.x-a.x)*j/4,z=a.z+(b.z-a.z)*j/4,road=nearestRoad(x,z,offset+2),y=meshH(x,z);
        if(zoneAt(x,z)==="OLD QUAY"||road?.e!==e||road.d<setback||road.d>offset+.5||nearOther(x,z,e,4.5,true)||
            y<.5||lastY!==null&&Math.abs(y-lastY)>1||Math.abs(meshH(x+inx,z+inz)-meshH(x-inx,z-inz))>.6){clear=false;break}
        lastY=y;
      }
      if(clear&&vergeOpen(a,b,inx,inz,e,setback))vergeSites.push({a,b,len,inx,inz,cross:false});
    }
  }
}
// whether something solid is within pad of a point: a tree, rock or pole (a circle) or a wall, sign or building (a box)
function solidNear(x,z,pad){
  let hit=false;
  obstaclesNear(x,z,pad+.5,o=>{if(hit)return;
    if(o.c){hit=Math.hypot(x-o.x,z-o.z)<o.r+pad;return}
    const dx=x-o.x,dz=z-o.z,lx=dx*o.cs-dz*o.sn,lz=dx*o.sn+dz*o.cs;hit=Math.abs(lx)<o.hx+pad&&Math.abs(lz)<o.hz+pad});
  return hit;
}
// A verge walker's path a-b beside road e (in is the outward direction) must stay setback metres from the carriageway's
// edge, be free of anything solid, and have nothing solid between it and the road. The roadside walls stand inside the
// setback and the utility poles on it: without this, two thirds of the paths ran behind a wall and a sixth through a pole
// (review of #179). Checked every metre along the path (the road bends between the five points checked above) and every
// half metre across to the carriageway.
function vergeOpen(a,b,inx,inz,e,setback){
  const n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z));
  for(let j=0;j<=n;j++){
    const x=a.x+(b.x-a.x)*j/n,z=a.z+(b.z-a.z)*j/n,road=nearestRoad(x,z,setback+3);
    if(road?.e!==e||road.d<setback||solidNear(x,z,FOOT_V.r+.15))return false;
    for(let t=.5;t<road.d-e.half;t+=.5)if(solidNear(x-inx*t,z-inz*t,0))return false;
  }
  return true;
}
function vergeTick(dt,me=BOAT.on?BOAT:FOOT.on?FOOT:P){
  const driving=!FOOT.on&&!BOAT.on,psp=Math.hypot(P.vx,P.vz);
  for(const p of VERGE)if(p.e){
    if(Math.hypot(p.x-me.x,p.z-me.z)>300){p.e=null;p.m.G.visible=false;if(p.pool)p.pool.visible=false}
    else {if(p.m.G.visible)faceBlink(p.m.face,dt);pedStep(p,dt,me,driving,psp)}
  }
  vergeWait-=dt;if(vergeWait>0||!vergeSites.length)return;vergeWait=.35;
  const p=VERGE.find(w=>!w.e);if(!p)return;
  for(let i=0;i<Math.min(32,vergeSites.length);i++){
    const e=vergeSites[vergeIndex++%vergeSites.length],x=e.a.x,z=e.a.z,d=Math.hypot(x-me.x,z-me.z);
    if(d<=121||d>295||VERGE.some(w=>w.e&&Math.hypot(w.x-x,w.z-z)<24))continue;
    const view=vergeView.set(x,footGround(x,z)+1,z).project(camera);
    if(view.z>=-1&&view.z<=1&&Math.abs(view.x)<1.12&&Math.abs(view.y)<1.12)continue;
    Object.assign(p,{e,from:e.a,x,z,s:0,o:0,off:0,h:Math.atan2(e.b.x-x,e.b.z-z),ph:0,st:"walk",t:0,v:0,fall:0,hitAt:-9,out:false,downT:0});
    pedStep(p,0,me,driving,psp);break;
  }
}

// each person's own run of chances: the same every time the game is loaded, so what they do can be tested
const pedRnd=p=>{p.seed=(p.seed*16807+11)%2147483647;return p.seed/2147483647};
// where a person is on their stretch of pavement or crossing, before anything pushes them aside
function pedSpot(p){
  const e=p.e,a=p.from,b=a===e.a?e.b:e.a,k=clamp(p.s/e.len,0,1);
  // on the park's loop (js/park.js) aside follows the bend, and someone well off the path walks back to it at a slant
  if(e.park){const ix=lerp(a.nx,b.nx,k),iz=lerp(a.nz,b.nz,k),d=p.off-p.o,w=Math.abs(d)>.3?Math.sign(d)*.9:0,ux=(b.x-a.x)/e.len,uz=(b.z-a.z)/e.len;
    return[a.x+(b.x-a.x)*k+ix*p.o,a.z+(b.z-a.z)*k+iz*p.o,Math.atan2(ux+ix*w,uz+iz*w)]}
  return[a.x+(b.x-a.x)*k+e.inx*p.o,a.z+(b.z-a.z)*k+e.inz*p.o,Math.atan2(b.x-a.x,b.z-a.z)];
}
// whether it is safe to step out onto a crossing: no car standing on it (moving or not: traffic waiting there, your
// car, one you left), none close by and moving, and none heading for it from further off. "Heading for it" follows
// the car's actual motion, so a car reversing towards the crossing counts and one driving away doesn't. Traffic
// stops for someone crossing, so it only needs its stopping distance; your car doesn't, so it gets about 5 s
function pedClear(e){
  const ax=e.a.x,az=e.a.z,bx=e.b.x-ax,bz=e.b.z-az,L2=bx*bx+bz*bz,mx=ax+bx/2,mz=az+bz/2,half=e.len/2+2.6;
  const risk=(x,z,vx,vz,yields)=>{
    const k=clamp(((x-ax)*bx+(z-az)*bz)/L2,0,1);
    if(Math.hypot(ax+bx*k-x,az+bz*k-z)<3.6)return true;   // on the stripes: half a car's length plus half the zebra
    const v=Math.hypot(vx,vz);if(v<.5)return false;
    const dx=mx-x,dz=mz-z;if(Math.hypot(dx,dz)<24)return true;
    const ux=vx/v,uz=vz/v,along=dx*ux+dz*uz,side=Math.abs(dx*-uz+dz*ux);
    return along>0&&side<half&&along<(yields?v*v/14+12:Math.min(120,v*5+10));
  };
  for(const t of TRAFFIC)if(t.e&&risk(t.wx,t.wz,Math.sin(t.yaw)*t.v,Math.cos(t.yaw)*t.v,true))return false;
  // your car, wherever you are: driving it, or standing where you left it
  if(risk(P.x,P.z,FOOT.on||BOAT.on?0:P.vx,FOOT.on||BOAT.on?0:P.vz,false))return false;
  for(const l of LEFT)if(risk(l.x,l.z,0,0,false))return false;
  return true;
}
// the next stretch from the corner a person has reached: mostly on round the block, sometimes across the street
function pedNext(p,node){
  const walk=node.adj.filter(e=>!e.cross&&e!==p.e),cross=node.adj.filter(e=>e.cross&&e!==p.e);
  let e;
  if(p.e.cross)e=walk[Math.floor(pedRnd(p)*walk.length)];              // just crossed: carry on along a pavement
  else if(cross.length&&pedRnd(p)<.3)e=cross[Math.floor(pedRnd(p)*cross.length)];
  else e=walk[0];
  p.e=e;p.from=node;p.s=0;
  if(e.cross){p.st="wait";p.t=0}
  else if(pedRnd(p)<(e.park?.03:.15)){p.st="idle";p.t=2+pedRnd(p)*5}
  else p.st="walk";
}
function pedUpdate(dt){
  vergeTick(dt);
  if(!PEDS.length)return;
  const me=BOAT.on?BOAT:FOOT.on?FOOT:P,on=Math.hypot(me.x-660,me.z-36)<PED_V.near;
  if(on!==pedOn){pedOn=on;if(!on){for(const p of PEDS)if(p!==RIDE.p){p.m.G.visible=false;if(p.pool)p.pool.visible=false;if(p.st==="down"&&p.out)pedRespawn(p,me)}if(typeof pedRotate==="function")pedRotate()}}
  if(!on){if(typeof talkTick==="function")talkTick(dt);if(typeof emoteTick==="function")for(const p of PEDS)if(p.m.G.visible)emoteTick(p,dt);return}
  const driving=!FOOT.on&&!BOAT.on,psp=Math.hypot(P.vx,P.vz);
  for(const p of PEDS){
    if(p===RIDE.p)continue;   // a friend with you, following or riding (js/life.js: rideTick)
    if(p.m.G.visible)faceBlink(p.m.face,dt);
    pedStep(p,dt,me,driving,psp);
  }
  lifeUpdate(dt);
}
function pedStep(p,dt,me,driving,psp){
    const e=p.e;let want=0,hurry=false;
    // a car coming at them (yours, or traffic): step in towards the buildings, or hurry off the crossing
    let danger=driving&&psp>2.5&&Math.hypot(P.x-p.x,P.z-p.z)<4+psp*.9&&((p.x-P.x)*P.vx+(p.z-P.z)*P.vz)/psp>0&&Math.abs((p.x-P.x)*-P.vz+(p.z-P.z)*P.vx)/psp<2.2;
    if(p.verge&&!danger)danger=TRAFFIC.some(t=>{
      if(!t.e||t.v<=2.5)return false;
      const dx=p.x-t.wx,dz=p.z-t.wz;
      if(Math.abs(dx)+Math.abs(dz)>2*(4+t.v*.9))return false;
      const sn=Math.sin(t.yaw),cs=Math.cos(t.yaw),ahead=dx*sn+dz*cs;
      return ahead>0&&ahead<4+t.v*.9&&Math.abs(dx*cs-dz*sn)<2.2;
    });
    if(p.st==="down")danger=false;
    if(p.st==="walk"||p.st==="cross"){
      want=PED_V.walk*p.pace;
      // you, on foot, standing in the way just ahead: wait for you (other walkers pass through each other for now)
      const fx=Math.sin(p.h),fz=Math.cos(p.h);
      const ahead=(X,Z)=>{const dx=X-p.x,dz=Z-p.z,a=dx*fx+dz*fz;return a>0&&a<1.1&&Math.abs(dx*-fz+dz*fx)<.55};
      if(FOOT.on&&ahead(FOOT.x,FOOT.z))want=0;
      if(p.st==="cross"&&(danger||p.t>0)){hurry=true;want=PED_V.hurry}
    }
    if(p.st==="wait"){p.t+=dt;
      if(pedClear(e)){p.st="cross";p.t=0}
      else if(p.t>10){   // tired of waiting: back along the pavement instead
        const walk=p.from.adj.filter(a=>!a.cross);p.e=walk[Math.floor(pedRnd(p)*walk.length)];p.s=0;p.st="walk"}
    }else if(p.st==="idle"){p.t-=dt;if(p.t<=0)p.st="walk"}
    else if(p.st==="down"){p.t-=dt;p.downT=(p.downT||0)+dt;if(!save.violence)p.out=false;
      // back on their feet after 6 s on LOW. Knocked down otherwise: still lying there while you're near or looking
      // their way, and once you aren't, gone, to walk the town again later from somewhere you can't see. A country
      // walker lies there until you're 300 m off (vergeTick)
      if(p.t<=0){if(!p.out){p.st="idle";p.t=1.5}else if(p.verge||pedSeen(p,me)||!pedRespawn(p,me))p.t=1}}
    else if(p.st==="cross"&&danger)p.t=1;   // keeps hurrying to the far side once startled
    // on the pavement, step aside from a car and drift back afterwards
    if(p.st!=="down")p.o+=clamp((!e.cross&&danger?2.1:p.off)-p.o,-1.2*dt,(danger?4:1.2)*dt);
    p.v+=clamp(want-p.v,-8*dt,(hurry?9:3)*dt);
    p.s+=p.v*dt;
    if(p.s>=e.len){
      const end=p.from===e.a?e.b:e.a;
      if(p.verge){p.from=end;p.s=0}else pedNext(p,end);
    }
    const[sx,sz,sh]=pedSpot(p);
    // your car running into someone: a bump makes them stagger and stand a while; faster than about 20 km/h it knocks
    // them down, falling away from the car (on LOW, where nobody falls, they stagger). Someone already lying there
    // stays down: the car used to stand them up. Either way a crime if the police see it
    if(driving&&psp>3&&p.st!=="down"&&copClock-(p.hitAt??-9)>3){const dx=sx-P.x,dz=sz-P.z,cs=Math.cos(P.h),sn=Math.sin(P.h);
      if(Math.abs(dx*cs-dz*sn)<1.25&&Math.abs(dx*sn+dz*cs)<2.6){p.hitAt=copClock;p.v=0;crime("ped",sx,sz);
        if(save.violence&&psp>PED_V.knock){pedKnock(p);p.h=Math.atan2(P.x-sx,P.z-sz);lifeHurt(p,25)}else{p.st="idle";p.t=4;lifeHurt(p,15)}}}
    // never inside a wall, a post or a car: whatever is there pushes them out, as it does you
    const c=footClear(sx,sz);p.x=c[0];p.z=c[1];
    if(p.st!=="down")p.h+=wrapA((p.st==="talk"?Math.atan2(FOOT.x-p.x,FOOT.z-p.z):sh)-p.h)*Math.min(1,dt*8);p.y=footGround(p.x,p.z);
    const G=p.m.G,vis=Math.hypot(p.x-me.x,p.z-me.z)<(p.verge?300:PED_V.see);G.visible=vis;
    if(vis){p.ph+=p.v*dt*3.3;if(p.v<.05)p.ph+=(Math.round(p.ph/Math.PI)*Math.PI-p.ph)*Math.min(1,dt*10);
      const sw=Math.sin(p.ph)*Math.min(.8,p.v*.42);
      // lying down after being shot, and getting up again
      p.fall=clamp((p.fall||0)+(p.st==="down"&&save.violence?dt*4:-dt*1.6),0,1);
      G.position.set(p.x,p.y+Math.abs(Math.cos(p.ph))*Math.min(.04,p.v*.012)+p.fall*.12,p.z);G.rotation.set(-Math.PI/2*p.fall,p.h,0,"YXZ");
      p.m.legs[0].rotation.x=sw;p.m.legs[1].rotation.x=-sw;p.m.arms[0].rotation.x=-sw*.7;p.m.arms[1].rotation.x=sw*.7}
    // the pool spreads from under the chest (the head falls away from the way they face) over about 3 s
    if(p.pool){const on=vis&&p.st==="down"&&save.violence>1&&p.fall>.9;p.pool.visible=on;
      if(on){const r=Math.min(.85,.2+p.downT*.22);p.pool.scale.set(r,r,1);p.pool.position.set(p.x-Math.sin(p.h)*.75,p.y+.02,p.z-Math.cos(p.h)*.75)}}
}
// whether you could see someone: near you, or in front of the camera
function pedSeen(p,me){
  if(Math.hypot(p.x-me.x,p.z-me.z)<50)return true;
  const v=vergeView.set(p.x,p.y+.4,p.z).project(camera);
  return v.z>=-1&&v.z<=1&&Math.abs(v.x)<1.15&&Math.abs(v.y)<1.15;
}
// someone knocked down, once you've looked away: walking again, on a pavement at least 60 m from you and out of view.
// False if there's no such place yet (they stay down and it's tried again in a second)
function pedRespawn(p,me){
  const walks=PED_EDGES.filter(e=>!e.cross);
  for(let i=0;i<24;i++){
    const e=walks[Math.floor(pedRnd(p)*walks.length)],x=(e.a.x+e.b.x)/2,z=(e.a.z+e.b.z)/2;
    if(Math.hypot(x-me.x,z-me.z)<60||pedSeen({x,z,y:footGround(x,z)},me))continue;
    Object.assign(p,{e,from:pedRnd(p)<.5?e.a:e.b,s:pedRnd(p)*e.len,st:"walk",t:0,v:0,o:0,fall:0,out:false,downT:0,hitAt:-9});
    if(p.pool)p.pool.visible=false;
    return true;
  }
  return false;
}
/* ================================================================ HARBOUR + BOAT */
// A pier on the east coast, out from the town, and a motorboat moored beside it. Walk onto the pier and board; the
// driving controls sail (gas, brake for reverse, steering). Back beside the pier, step off. The game stays in the
// DRIVE state, as on foot: while BOAT.on, driveUpdate runs boatUpdate.
const PIER={x0:1176,x1:1252,z0:-4,z1:4,y:1.95};   // the deck stands a step above the beach at the lane's end (1.8 m there)
const onPier=(x,z)=>x>=PIER.x0&&x<=PIER.x1&&z>=PIER.z0&&z<=PIER.z1;
const BOAT={on:false,x:1236,z:-5.6,y:0,h:Math.PI/2,v:0,steer:0,m:null,wake:null,skin:/** @type {any} */(null),warm:/** @type {any} */(null),cy:0,cp:new THREE.Vector3(),cl:new THREE.Vector3(),car:[0,0],home:[1236,-5.6,Math.PI/2],hudT:0};
// top speed 17 m/s (33 knots); it needs 1.3 m of water under it; 2.7 km from the island's middle the open sea turns it back
const BOAT_V={top:17,rev:4,acc:5.5,turn:.85,r:1.25,half:2.6,depth:-1.3,land:4.4,edge:2700};
function buildHarbour(){
  const wood=new THREE.MeshStandardMaterial({color:0x8a6a48,roughness:.9}),dark=new THREE.MeshStandardMaterial({color:0x4a3a2a,roughness:.95}),
    metal=new THREE.MeshStandardMaterial({color:0x2b3138,roughness:.6,metalness:.3});
  const L=PIER.x1-PIER.x0,Wd=PIER.z1-PIER.z0,cx=(PIER.x0+PIER.x1)/2,G=new THREE.Group();
  const add=(g,m,x,y,z)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;G.add(o);return o};
  add(new THREE.BoxGeometry(L,.22,Wd),wood,cx,PIER.y-.11,0);
  // a low kerb along both sides and across the far end, and posts down into the sea bed
  for(const z of[PIER.z0+.1,PIER.z1-.1])add(new THREE.BoxGeometry(L,.2,.2),dark,cx,PIER.y+.1,z);
  add(new THREE.BoxGeometry(.2,.2,Wd),dark,PIER.x1-.1,PIER.y+.1,0);
  for(let x=PIER.x0+4;x<PIER.x1;x+=9)for(const z of[PIER.z0+.4,PIER.z1-.4])add(new THREE.CylinderGeometry(.22,.22,9,8),dark,x,PIER.y-4.6,z);
  // bollards across the landward end: people walk between them, cars don't fit (with warm solar cap rings)
  const capM=new THREE.MeshBasicMaterial({color:0xffd996});
  for(const z of[-3,-1.5,0,1.5,3]){add(new THREE.CylinderGeometry(.14,.16,.9,10),metal,PIER.x0+1,PIER.y+.45,z);add(new THREE.CylinderGeometry(.15,.15,.08,10),capM,PIER.x0+1,PIER.y+.92,z);addCircle(PIER.x0+1,z,.14)}
  // timber quay apron bridging the 16 m beach gap from the harbour lane end (x=1160) up to the pier's deck
  for(let i=0;i<8;i++){const x0=1159.5+i*2.08,x1=x0+2.12,xm=(x0+x1)/2,y0=Math.max(meshH(x0,0),1.55),y1=i===7?PIER.y-.04:Math.max(meshH(x1,0),1.55);
    const plank=add(new THREE.BoxGeometry(x1-x0+.06,.14,Wd-.4),wood,xm,(y0+y1)/2-.02,0);plank.rotation.z=Math.atan2(y1-y0,x1-x0)}
  // mooring cleats along the pier edges
  for(let x=PIER.x0+8;x<PIER.x1-4;x+=14)for(const z of[PIER.z0+.28,PIER.z1-.28])add(new THREE.BoxGeometry(.55,.1,.14),metal,x,PIER.y+.24,z);
  // a mast with a marker at the far end, to find the pier from the road
  add(new THREE.CylinderGeometry(.09,.12,7,8),metal,PIER.x1-1,PIER.y+3.5,0);add(new THREE.BoxGeometry(.9,.9,.9),new THREE.MeshBasicMaterial({color:0xe2483d}),PIER.x1-1,PIER.y+7.3,0);
  // The pier never moves. Batch its planks, posts and fittings into one
  // reflection draw while keeping the normal view's individual materials.
  const pierMirror=new THREE.Mesh(merge(G.children.map(o=>{
    o.updateMatrix();
    return {g:o.geometry,m:o.matrix,c:o.material.color.clone().convertLinearToSRGB().getHex()};
  })),new THREE.MeshLambertMaterial({vertexColors:true}));
  pierMirror.layers.set(SEA_LAYER);G.add(pierMirror);
  scene.add(G);
  // the kerbs are solid: nothing drives onto the deck from the side, and you step off only at the landward end
  addBox(cx,PIER.z0+.1,L/2,.12,0);addBox(cx,PIER.z1-.1,L/2,.12,0);addBox(PIER.x1-.1,0,.12,Wd/2,0);
  // the boat: a 6.4 m open motorboat, bow towards +z
  const B=new THREE.Group(),hull=new THREE.MeshStandardMaterial({color:0xf2f2ee,roughness:.5}),navy=new THREE.MeshStandardMaterial({color:0x1d3a5c,roughness:.6}),
    glass=new THREE.MeshStandardMaterial({color:0x9fc4d8,roughness:.2,transparent:true,opacity:.55});
  const bp=(g,m,x,y,z)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;B.add(o);return o};
  // (hullGeo points its bow towards -z, as the harbour's other boats are turned to sail: turned round here, or the
  // pointed end was at the motor and the boat went blunt end first)
  const H=g=>g.rotateY(Math.PI),red=new THREE.MeshBasicMaterial({color:0xe2483d}),green=new THREE.MeshBasicMaterial({color:0x35c46a});
  // the hull with a navy stripe at the waterline, and a white gunwale round a teak deck set below it (a navy strip down
  // the cockpit used to be wider than the hull, and stuck out of its sides)
  bp(H(hullGeo(6.4,2.3,.9)),hull,0,-.45,0);bp(H(hullGeo(6.43,2.33,.16)),navy,0,-.12,0);
  bp(H(hullGeo(6.1,2.05,.04)),wood,0,.44,0);bp(H(hullGeo(6.46,2.36,.24,.13)),hull,0,.4,0);
  // the console and its windscreen, the helm seat behind it, and a bench across the stern
  bp(new THREE.BoxGeometry(1.3,.75,.7),hull,0,.84,.5);bp(new THREE.BoxGeometry(1.4,.5,.06),glass,0,1.46,.85).rotation.x=-.35;
  bp(new THREE.BoxGeometry(.5,.08,.32),metal,0,1.24,.3);
  bp(new THREE.BoxGeometry(1.5,.4,.6),hull,0,.66,-.9);bp(new THREE.BoxGeometry(1.46,.1,.56),navy,0,.91,-.9);
  bp(new THREE.BoxGeometry(1.9,.4,.5),hull,0,.66,-2.6);bp(new THREE.BoxGeometry(1.86,.1,.46),navy,0,.91,-2.6);
  // the outboard: its cowling over the transom and its leg down into the water
  bp(new THREE.BoxGeometry(.5,.62,.55),metal,0,.86,-3.42);bp(new THREE.BoxGeometry(.52,.12,.57),navy,0,1.18,-3.42);
  bp(new THREE.BoxGeometry(.16,.9,.22),metal,0,.15,-3.5);
  // port and starboard lights at the bow: the bow is +z, so port (red) is +x and starboard (green) is -x
  bp(new THREE.BoxGeometry(.08,.06,.14),red,.55,.66,1.95);bp(new THREE.BoxGeometry(.08,.06,.14),green,-.55,.66,1.95);
  const wk=new THREE.BufferGeometry();wk.setAttribute("position",new THREE.Float32BufferAttribute([0,0,-2.6, 3.4,0,-24, -3.4,0,-24],3));wk.computeVertexNormals();
  wk.setAttribute("uv",new THREE.Float32BufferAttribute([.5,1, 1,0, 0,0],2));
  // strongest at the stern, gone by the far end (a flat wedge read as a beam of light on a phone)
  const fade=document.createElement("canvas");fade.width=4;fade.height=64;{const x=fade.getContext("2d"),g=x.createLinearGradient(0,0,0,64);g.addColorStop(0,"#fff");g.addColorStop(.55,"#555");g.addColorStop(1,"#000");x.fillStyle=g;x.fillRect(0,0,4,64)}
  BOAT.wake=new THREE.Mesh(wk,new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide,alphaMap:new THREE.CanvasTexture(fade)}));// just above the water and drawn after it, or the sea's surface hides it
  BOAT.wake.renderOrder=10;BOAT.wake.position.y=.1;B.add(BOAT.wake);
  B.children.forEach(o=>{if(o!==BOAT.wake)o.layers.enable(SEA_LAYER)});
  scene.add(B);BOAT.m=B;boatPlace(0);
  if(MODELS.on){boatWarm();boatModel()}
  if(typeof LIFE2_CAREERS!=="undefined"&&LIFE2_CAREERS)buildTideTower();
}
// The Lifeguard's tower (js/careers.js), on the sand south of the pier, facing the sea: a boarded cabin on splayed legs, with steps
// at the back, where you report for a shift. One mesh: the sign is in the same small picture whose first corner is plain white
const TIDE_TOWER={x:1170,z:17};
function buildTideTower(){
  const {x:X,z:Z}=TIDE_TOWER,Y=Math.min(groundH(X-2,Z),groundH(X+2,Z))-.25,D=2.55,parts=[],board=0xf1ece0,teal=0x2c8c8a,wood=0xb08a5c,coral=0xdf5a43;
  const cv=document.createElement("canvas");cv.width=256;cv.height=64;const c=cv.getContext("2d");c.fillStyle="#fff";c.fillRect(0,0,256,64);
  c.fillStyle="#1f6f70";c.font="800 38px Barlow,Arial";c.textAlign="center";c.textBaseline="middle";c.fillText("LIFEGUARD",132,34,226);
  // plain: every corner on the picture's white; else the whole picture, on the box's two broad faces
  const put=(g,col,x,y,z,ry=0,rx=0,rz=0,sign=false)=>{const u=g.attributes.uv;for(let i=0;i<u.count;i++)if(!sign||Math.abs(g.attributes.normal.getZ(i))<.5)u.setXY(i,.008,.97);
    parts.push({g,m:mat(X+x,Y+y,Z+z,ry,1,1,1,rx,rz),c:col})};
  const box=(w,h,d,col,x,y,z,ry,rx,rz)=>put(new THREE.BoxGeometry(w,h,d),col,x,y,z,ry,rx,rz);
  // four legs that splay outwards, braced on each side, under the deck
  for(const sx of[-1,1])for(const sz of[-1,1])box(.17,D+.15,.17,wood,sx*1.38,D/2,sz*1.38,0,-sz*.09,sx*.09);
  for(const s of[-1,1]){box(3.1,.1,.08,wood,0,D*.52,s*1.42,0,0,.62);box(3.1,.1,.08,wood,0,D*.52,s*1.45,0,0,-.62);box(.08,.1,3.1,wood,s*1.42,D*.52,0,0,.62)}
  box(3.5,.16,3.3,wood,0,D+.08,0);
  // the cabin: open to the sea above a low wall, a window each side, the doorway at the back
  const f=D+.16,wall=(w,h,d,x,y,z)=>{box(w,h,d,board,x,f+y+h/2,z)};
  wall(.08,.85,2.3,1.05,0,0);for(const s of[-1,1]){wall(2.1,.85,.08,0,0,s*1.15);wall(.5,.95,.08,-.8,.85,s*1.15);wall(.12,.95,.08,1,.85,s*1.15);box(2.16,.09,.1,teal,0,f+.88,s*1.15)}
  for(const s of[-1,1])wall(.08,1.8,.72,-1.05,0,s*.8);box(.1,.09,2.36,teal,1.05,f+.88,0);
  box(2.2,.14,2.4,teal,0,f+1.87,0);
  // boards show as darker lines round the walls, and a coral band at the foot
  for(const s of[-1,1]){for(const y of[.32,.56])box(2.12,.02,.09,0xd3cbb9,0,f+y,s*1.152);box(2.12,.16,.092,coral,0,f+.1,s*1.152)}box(.092,.16,2.32,coral,1.052,f+.1,0);
  // a shallow hipped roof with deep eaves
  {const r=new THREE.ConeGeometry(2.42,.85,4,1).toNonIndexed();r.rotateY(Math.PI/4);r.computeVertexNormals();put(r,teal,0,f+2.36,0)}
  // steps up the back, with a handrail
  for(let i=0;i<7;i++)box(.3,.07,1.05,wood,-1.9-i*.24,f-.2-i*.36,0);
  for(const s of[-1,1]){box(3.15,.13,.07,wood,-2.62,f-1.28,s*.55,0,0,.983);box(3.05,.07,.06,board,-2.62,f-.35,s*.55,0,0,.983);box(.07,.95,.07,board,-1.72,f+.4,s*.55)}
  // the sign hangs from the eaves towards the lane and over the steps; the ring on the wall; a rescue board against the legs; the flag
  put(new THREE.BoxGeometry(2.1,.5,.06),0xffffff,0,f+1.78,-1.7,0,0,0,true);put(new THREE.BoxGeometry(2.1,.5,.06),0xffffff,-1.7,f+1.78,0,Math.PI/2,0,0,true);
  for(const s of[-1,1])put(new THREE.TorusGeometry(.27,.075,6,14),coral,.25,f+.5,s*1.24);
  {const b=new THREE.CylinderGeometry(.3,.3,.07,14);b.scale(1,1,4.2);put(b,0xf4d35e,1.95,1.32,-.85,0,-Math.PI/2+.02,.28)}
  box(.06,2.2,.06,board,.9,f+3,.95);box(.03,.3,.85,coral,.9,f+3.92,1.4);box(.03,.3,.85,0xf4d35e,.9,f+3.62,1.4);
  const m=new THREE.Mesh(merge(parts),new THREE.MeshLambertMaterial({vertexColors:true,map:new THREE.CanvasTexture(cv)}));
  m.material.map.encoding=THREE.sRGBEncoding;m.name="tide tower";m.castShadow=m.receiveShadow=true;scene.add(m);
  addBox(X-.55,Z,2.25,1.62,0);QUAY.lifeguard={x:X-4.1,z:Z};
}
// ?models=glb: the boat drawn from the Blender model (tools/blender/harbour_boat.py). Only its look changes: BOAT.m
// stays the same group, placed by boatPlace, with the same wake, footprint and physics. It arrives whenever it
// arrives (while you sail it, too); until then, and for good if it fails, the boat keeps the shapes built above
const BOAT_MODEL="assets/models/harbour-boat-1.glb";
function boatModel(){
  return loadModel(BOAT_MODEL).then(g=>modelsReady().then(()=>{if(MODELS.files.get(BOAT_MODEL).state==="loaded")boatSkin(g)}))
    .catch(e=>modelFailed(BOAT_MODEL,e)).then(boatWarmEnd)}
// Nothing else in the game is drawn with the shader program the model's hull needs, and building it took 0.4 to 0.7 s
// on a laptop's GPU: a freeze, if the model arrives while you sail. So stand-ins for its hull and its windscreen, never
// drawn, are in the scene when warmUp (js/main.js) builds the programs behind the loading bar. What decides the program
// must be as in the model: the kinds of pictures, colours of three parts (no alpha), and glass seen from both sides.
// The model then takes the stand-ins' materials, programs and all. (Freed instead, they would take their programs with
// them: r128 deletes one when the last material using it goes, and the model's hadn't been drawn yet)
function boatWarm(){
  const tex=()=>new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1),mr=tex(),em=tex(),G=new THREE.Group();em.encoding=THREE.sRGBEncoding;
  const g=new THREE.BufferGeometry();g.setAttribute("color",new THREE.Float32BufferAttribute([1,1,1],3));
  G.add(new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughnessMap:mr,metalnessMap:mr,emissive:0xffffff,emissiveMap:em})),
    new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshStandardMaterial({transparent:true,side:THREE.DoubleSide})));
  G.name="boat model warm-up";G.visible=false;scene.add(G);BOAT.warm=G;
}
// no model is coming: the stand-ins go (boatSkin has already used them up if one came)
function boatWarmEnd(){const G=BOAT.warm;if(!G)return;BOAT.warm=null;scene.remove(G);modelFree(G)}
// the model takes the place of the shapes built in code. Everything that could be wrong with it is checked first, so
// it goes in whole or not at all
function boatSkin(g){
  const hull=g.scene.getObjectByName("Boat"),glass=g.scene.getObjectByName("Windscreen");
  if(!hull||!hull.isMesh||!glass||!glass.isMesh){modelFree(g.scene);throw new Error("there are no Boat and Windscreen meshes in it")}
  const t0=performance.now(),B=BOAT.m,warm=BOAT.warm,old=B.children.filter(c=>c!==BOAT.wake);
  [hull,glass].forEach((o,i)=>{
    const s=warm.children[i],m=s.material,blank=matPictures(m);
    m.copy(o.material);o.material.dispose();o.material=m;
    for(const t of blank)t.dispose();s.geometry.dispose()});
  scene.remove(warm);BOAT.warm=null;
  hull.castShadow=true;glass.castShadow=false;
  hull.layers.enable(SEA_LAYER);glass.layers.enable(SEA_LAYER);
  B.remove(...old);B.add(hull,glass);
  BOAT.skin={hull,glass,at:t0,ms:0};MODELS.files.get(BOAT_MODEL).state="ready";
  // friends' copies of the boat change with it, so nothing draws the old shapes now. They are freed, with the
  // materials only they used: the boat shares its wood and its metal with the pier
  netBoatChanged();
  const used=new Set();scene.traverse(o=>{const d=/** @type {any} */(o);used.add(d.geometry);for(const m of [].concat(d.material))used.add(m)});
  for(const r of new Set(old.flatMap(o=>[o.geometry,o.material])))if(!used.has(r))r.dispose();
  BOAT.skin.ms=Math.round(performance.now()-t0);
}
const BOAT_HELM=new THREE.Vector3();
// Helm seat in the boat's local frame. The procedural boat (Classic) builds a centre-line bench: navy pad at
// (0, .91, −.9) size 1.46×.1×.56 → top .96. The Blender model (harbour_boat.py seat(−0.45)) puts the helm
// bucket under the wheel; cushion top SOLE+0.41+0.065 = 0.635. Root height matches sitPose: GLB top−0.44,
// procedural hip at +0.92 so root = top−0.84. Classic z sits on the pad (was −.82 / y .22, hips high and forward).
const BOAT_CUSHION_TOP=.635,BOAT_PROC_BENCH_TOP=.96;
const BOAT_HELM_PROC={x:0,z:-.95},BOAT_HELM_SKIN={x:-.45,z:-.36};
function boatSeatPose(dt=0){
  const m=FOOT.m;if(!m||!BOAT.m)return;
  charLookTick();
  if(!BOAT.on){if(!FOOT.on)m.G.visible=false;return}
  // seat the player avatar at the helm bench in world space (without adding to BOAT.m.children)
  BOAT.m.updateMatrixWorld();
  const helm=BOAT.skin?BOAT_HELM_SKIN:BOAT_HELM_PROC;
  const y=BOAT.skin?(CHAR_GLB.ready?BOAT_CUSHION_TOP-.44:BOAT_CUSHION_TOP-.84):(CHAR_GLB.ready?.58:BOAT_PROC_BENCH_TOP-.84);
  BOAT_HELM.set(helm.x,y,helm.z).applyMatrix4(BOAT.m.matrixWorld);
  m.G.position.copy(BOAT_HELM);m.G.quaternion.copy(BOAT.m.quaternion);m.G.visible=true;
  if(CHAR_GLB.ready){charGlbUpdate(dt,0);return}
  m.legs[0].rotation.x=m.legs[1].rotation.x=-1.42;m.knees[0].rotation.x=m.knees[1].rotation.x=1.42;
  const st=BOAT.steer*.22;
  m.arms[0].rotation.x=-.88-st;m.arms[1].rotation.x=-.88+st;
  m.elbows[0].rotation.x=m.elbows[1].rotation.x=-.42;
}
function boatPlace(dt){
  const m=BOAT.m,sp=Math.abs(BOAT.v);
  BOAT.y=.05+Math.sin(seaT*.9)*.06+Math.min(.07,sp*.006);
  m.position.set(BOAT.x,BOAT.y,BOAT.z);const pitch=Math.min(.1,sp*.007),roll=BOAT.steer*Math.min(.16,sp*.012);m.rotation.set(-pitch,BOAT.h,-roll,"YXZ");
  // the wake lies flat on the water whatever the hull does: tilted with the bow up, its far end was 2 m under the sea
  BOAT.wake.rotation.set(pitch,0,roll,"ZXY");
  BOAT.wake.material.opacity=Math.min(.22,sp*.016);BOAT.wake.visible=sp>.6&&BOAT.v>0;
  boatSeatPose(dt);if(typeof fishPose==="function"&&BOAT.on)fishPose(dt);if(typeof seaSeat==="function")seaSeat();
}
// what keeps the boat from floating with its middle at (x,z) facing h, or "" if nothing: "edge" (out past the edge of
// the map), "pier", "shallow" (not deep enough somewhere from bow to stern) or "boat" (within 9 m of another, and nearer
// it than you are now). The boats cruising round the island sail their loop through anything in the way: one passing
// through yours used to leave it unable to move or even turn until it had gone, as every spot within 9 m was refused,
// the one you were in included. Now you can always move away from a boat, never closer
// (and its hull, outboard included, never further into the pier or another boat's hull than it already is: three points
// down the middle and 9 m between centres let the square stern 5 cm into the deck, touch a 17 m yacht's stern at
// 11.7 m, and swing through a yacht's side on the spot; Codex's review of #140. Already in contact, it can still
// move or turn out)
function boatBlock(x,z,h){
  if(Math.hypot(x,z)>BOAT_V.edge)return "edge";
  const me=boatFoot(x,z,h),now=boatFoot(BOAT.x,BOAT.z,BOAT.h),deeper=f=>{const p=footPen(me,f);return p>1e-6&&p>footPen(now,f)+1e-6};
  if(deeper(PIER_FOOT))return "pier";
  const fx=Math.sin(h),fz=Math.cos(h),r=BOAT_V.r;
  // down the middle and along both gunwales (the middle alone let a side run over a shallow edge; Codex's audit)
  for(const k of[-BOAT_V.half+r,0,BOAT_V.half-r])for(const s of[0,-.95,.95])if(meshH(x+fx*k+fz*s,z+fz*k-fx*s)>BOAT_V.depth)return "shallow";
  for(const b of BOATS){const d=Math.hypot(b.x-x,b.z-z);if(d<9&&d<Math.hypot(b.x-BOAT.x,b.z-BOAT.z)-1e-6)return "boat";
    if(d<30&&deeper(harbourFoot(b)))return "boat"}
  return "";
}
// footprints on the water, as rectangles: a centre, two unit axes and their half-lengths. The motorboat's runs from the
// outboard's leg (3.61 m aft) to the bow (3.23 m ahead) and 1.18 m either side of its gunwale
function boatFoot(x,z,h){const fx=Math.sin(h),fz=Math.cos(h),off=-.19;return{x:x+fx*off,z:z+fz*off,a:[[fx,fz,3.42],[fz,-fx,1.18]]}}
const PIER_FOOT={x:(PIER.x0+PIER.x1)/2,z:(PIER.z0+PIER.z1)/2,a:[[1,0,(PIER.x1-PIER.x0)/2],[0,1,(PIER.z1-PIER.z0)/2]]};
// a harbour boat's: its hull's bounds as drawn (turned to its heading, as js/world.js updateSea turns it), the pointed
// bow taken as square
function harbourFoot(b){const g=b.m.geometry;if(!g.boundingBox)g.computeBoundingBox();const bb=g.boundingBox,t=b.yaw+Math.PI,s=Math.sin(t),c=Math.cos(t),
  lx=(bb.min.x+bb.max.x)/2,lz=(bb.min.z+bb.max.z)/2;
  return{x:b.x+c*lx+s*lz,z:b.z-s*lx+c*lz,a:[[s,c,(bb.max.z-bb.min.z)/2],[c,-s,(bb.max.x-bb.min.x)/2]]}}
// how far two footprints overlap (0 apart): the least overlap along any of their four sides' directions
function footPen(A,B){let pen=Infinity;
  for(const[ux,uz]of[...A.a,...B.a]){const span=F=>F.a.reduce((s,[ax,az,hl])=>s+Math.abs(ax*ux+az*uz)*hl,0),d=Math.abs((B.x-A.x)*ux+(B.z-A.z)*uz),o=span(A)+span(B)-d;
    if(o<=0)return 0;if(o<pen)pen=o}
  return pen}
const boatFree=(x,z,h)=>!boatBlock(x,z,h);
// what you're told on running into each (the pier and other boats used to be "too shallow" too)
const BOAT_SAY=/** @type {Object<string,[string,string]>} */ ({edge:["OPEN SEA","Nothing out there: turn back towards the island"],shallow:["TOO SHALLOW","The boat needs deeper water"],
  pier:["THE PIER","Steer round it, or come alongside slowly to step off"],boat:["ANOTHER BOAT","Steer round it"]});
// the spot on the pier's deck you'd step onto from where the boat is, or null if it's too far or still moving
function boatLandSpot(){
  if(Math.abs(BOAT.v)>1.5)return null;
  const x=clamp(BOAT.x,PIER.x0+2.2,PIER.x1-1),z=BOAT.z<0?PIER.z0+.75:PIER.z1-.75;
  return Math.hypot(BOAT.x-x,BOAT.z-z)<=BOAT_V.land?[x,z]:null;
}
function boatHud(){footHud(true);keysShown="";$("keys").innerHTML="<kbd>W</kbd><kbd>S</kbd> power / reverse &nbsp; <kbd>A</kbd><kbd>D</kbd> steer &nbsp; <kbd>E</kbd> land";$("bG").textContent="POWER";$("bB").textContent="REVERSE";$("bH").innerHTML="";show("bH",false)}
function boatBoard(){
  if(!FOOT.on||BOAT.on||!BOAT.m)return false;
  workCancel();
  FOOT.on=false;BOAT.on=true;BOAT.v=0;BOAT.steer=0;BOAT.car=[P.x,P.z];BOAT.cy=BOAT.h;
  if(GUN.m)GUN.m.visible=false;
  boatPlace(0);
  promptAct=null;show("prompt",false);boatHud();boatCam(0,true);
  toast("ABOARD",isTouch?"POWER to sail, REVERSE to back up. Come back beside the pier to step off.":"W sails, S reverses, A and D steer. Come back beside the pier to step off.");
  return true;
}
// stepping off: the boat stays where you leave it, and you stand on the deck
function boatLand(){
  const sp=BOAT.on?boatLandSpot():null;if(!sp)return false;
  BOAT.on=false;BOAT.v=0;BOAT.steer=0;boatPlace(0);if(typeof podLeft==="function")podLeft();
  const m=footModel();m.G.rotation.set(0,0,0);FOOT.on=true;FOOT.x=sp[0];FOOT.z=sp[1];FOOT.y=PIER.y;FOOT.h=BOAT.z<0?0:Math.PI;FOOT.v=0;FOOT.ph=0;FOOT.cy=FOOT.h;FOOT.car=[P.x,P.z];
  m.G.visible=true;footPlace(0);footHud(true);footCam(0,true);footPrompt();
  if(typeof runStop==="function"){runStop();seaAshore()}   // a friend aboard steps off too (js/sea.js)
  return true;
}
// back in the driving seat without stepping off (the car was moved from under you, or you went home): the boat goes
// back to its mooring
function boatEnd(){
  if(!BOAT.on)return;BOAT.on=false;BOAT.v=0;BOAT.steer=0;[BOAT.x,BOAT.z,BOAT.h]=BOAT.home;boatPlace(0);
  if(typeof runStop==="function"){runStop();if(RIDE.st==="boat")rideEnd("home")}
  if(typeof fishStop==="function"){fishStop();podLeft()}
  if(FOOT.m){FOOT.m.G.visible=false;FOOT.m.G.rotation.set(0,0,0)}
  promptAct=null;show("prompt",false);footHud(false);autoHold=true;if(pc)snapCam();
}
function boatCam(dt,snap){
  BOAT.cy+=wrapA(BOAT.h-BOAT.cy)*(snap?1:1-Math.exp(-dt*3.5));
  const fx=Math.sin(BOAT.cy),fz=Math.cos(BOAT.cy),sp=Math.abs(BOAT.v),back=9.5+sp*.14,k=snap?1:1-Math.exp(-dt*8);
  BOAT.cp.lerp(new V3(BOAT.x-fx*back,4.6+sp*.06,BOAT.z-fz*back),k);BOAT.cl.lerp(new V3(BOAT.x+fx*9,1.2,BOAT.z+fz*9),k);
  camera.near=.25;camera.position.copy(BOAT.cp);camera.lookAt(BOAT.cl);camera.fov+=(60+Math.min(10,sp*.5)-camera.fov)*(snap?1:1-Math.exp(-dt*5));camera.updateProjectionMatrix();
}
function boatUpdate(dt){
  if(Math.hypot(P.x-BOAT.car[0],P.z-BOAT.car[1])>.5){boatEnd();return}
  updateTraffic(dt);jobTick(dt);
  if(state!=="DRIVE")return;
  // (held at the line while a buoy run counts you in, js/sea.js)
  if(typeof FISH!=="undefined"&&FISH.on&&(gasIn()>0||brakeIn()>0||Math.abs(steerHeld())>.3))fishStop();
  const set=typeof runSet==="function"&&runSet(),go=set?0:gasIn(),bk=set?0:brakeIn(),want=go>0?BOAT_V.top*go:bk>0?-BOAT_V.rev*bk:0;
  // power builds the speed up; with the throttle shut the water slows it
  BOAT.v+=clamp(want-BOAT.v,-(want===0?2.2:6)*dt,BOAT_V.acc*dt);
  BOAT.steer+=clamp(steerIn()-BOAT.steer,-3*dt,3*dt);
  // it only turns while moving, and the wrong way round in reverse, like a boat
  const nh=wrapA(BOAT.h-BOAT.steer*BOAT_V.turn*clamp(BOAT.v/5,-1,1)*dt);
  const nx=BOAT.x+Math.sin(nh)*BOAT.v*dt,nz=BOAT.z+Math.cos(nh)*BOAT.v*dt;
  const why=boatBlock(nx,nz,nh);
  if(!why){BOAT.x=nx;BOAT.z=nz;BOAT.h=nh}
  else if(boatFree(BOAT.x,BOAT.z,nh)){BOAT.h=nh;if(Math.abs(BOAT.v)>3)toastOnce("boat",BOAT_SAY[why]);BOAT.v*=-.2}
  else BOAT.v*=-.2;
  boatPlace(dt);
  if(typeof runTick==="function")runTick(dt);
  if(typeof fishTick==="function"){fishTick(dt);podTick(dt)}
  const tg=boatLandSpot()?{t:"Step onto the pier",a:boatLand}:(typeof seaTarget==="function"?seaTarget():null)||(typeof fishTarget==="function"?fishTarget():null);promptAct=tg?tg.a:null;show("prompt",!!tg);if(tg)$("promptTxt").textContent=tg.t;
  BOAT.hudT-=dt;if(BOAT.hudT<=0){BOAT.hudT=.25;$("zone").textContent="AT SEA · "+Math.round(Math.abs(BOAT.v)*1.944)+" KN";hudClock()}
  // the outboard: it idles at the mooring, rises with speed and throttle, and the hull washes through the water
  {const sp=Math.abs(BOAT.v);audioUpd(.1+sp/BOAT_V.top*.5,1,Math.max(go,bk*.5),0,0,0,0,.8,sp)}
  // the route and the arrival at sea too (it was only kept up in the car and on foot; Gemini's audit)
  if(typeof updateGPS==="function")updateGPS(dt);
  boatCam(dt);drawMini();
}
