// Port Meridien: Free-ride streaks, races and time trials, speed radars, the GPS, money and messages, the HUD canvases and the full map.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope (see docs/CODE_LAYOUT.md).
"use strict";
if(window.__gameOff)throw window.__gameOff;
/* ================================================================ STREAK
   Free-ride points: speed, near misses, oncoming lane and drifts
   build a chain. It banks as credits once you go 4 s without a new action,
   and a crash loses it. */
const FR={pts:0,mult:1,timer:0,label:"",flash:0};
function streakAction(label,pts,discrete){
  if(ev||testDrive||job||state!=="DRIVE")return;
  FR.pts+=pts*FR.mult;FR.label=label;FR.flash=1;
  if(discrete){FR.mult=Math.min(5,FR.mult+.25);FR.timer=4}else FR.timer=Math.max(FR.timer,3.2);
}
function streakReset(){FR.pts=0;FR.mult=1;FR.timer=0}
function streakCrash(){if(FR.pts>200)toast("STREAK LOST","Crashed with "+fmtCr(FR.pts)+" pts on the line","bad");streakReset()}
function updateStreak(dt){
  if(ev||job){streakReset();return}
  const kph=carKph();
  if(kph>150&&!P.air)streakAction("SPEED",(kph-150)*.9*dt,false);
  const nr=P.nr;
  if(nr&&P.onRoad&&nr.e.type!=="drive"&&kph>70){
    const f=fwdOf(P.h),al=f.x*nr.dx+f.z*nr.dz;
    const sd=nr.side*SIDE();if((al>.3&&sd<-.8)||(al<-.3&&sd>.8))streakAction("ONCOMING",kph*.55*dt,false);
  }
  const vF=speedF(),vS=P.vx*-Math.cos(P.h)+P.vz*Math.sin(P.h),ang=Math.abs(Math.atan2(vS,Math.abs(vF)))*57.3;
  if(ang>12&&kph>40&&!P.air)streakAction("DRIFT",ang*4*dt,false);
  if(FR.timer>0){FR.timer-=dt;if(FR.timer<=0&&FR.pts>0){const cr=Math.round(FR.pts);earn(cr);toast("STREAK BANKED","+"+fmtCr(cr)+" CR","gold");FR.pts=0;FR.mult=1}}
  FR.flash=Math.max(0,FR.flash-dt*2);
}
/* ================================================================ EVENTS (time trials and races with AI rivals) */
P.lat=0;
const EVENTS=[
  {id:"cubells",name:"South Bluff Coast",type:"tt",wp:()=>[ringPt(.25),ringPt(.7),ringPt(1.15),ringPt(1.6),ringPt(2.0)]},
  {id:"talaia",name:"Crown Ridge Climb",type:"race",wp:()=>[[-292,98],[-200,-200],[-120,-360],[-60,-560],[-20,-845]]},
  {id:"oldtown",name:"Old Quay Dash",type:"tt",wp:()=>[[566,-118],[757,-118],[757,186],[566,186],[566,60]]},
  {id:"highway",name:"Coastal Highway",type:"race",wp:()=>[[-690,8],[-300,110],[260,-10],[560,40],[930,10]]},
  {id:"south",name:"Cedar Heights Descent",type:"tt",wp:()=>[[62,-8],[110,260],[150,520],[24,795]]},
  {id:"antoni",name:"Westhaven Loop",type:"race",wp:()=>[ringPt(2.3),ringPt(2.8),ringPt(3.3),ringPt(3.8),ringPt(4.2)]},
];
// race difficulty: rivals' pace, their top speed and acceleration alike (HARD is how rivals drove before difficulty
// existed), and the reward multiplier
const DIFFS=[{n:"EASY",pace:.85,pay:.75},{n:"NORMAL",pace:.93,pay:1},{n:"HARD",pace:1,pay:1.3}];
const raceRewards=(E,d)=>E.rewards.map(r=>Math.round(r*DIFFS[d].pay/100)*100);
// a rival g metres behind car b (another rival, traffic b.tc, or you) closes on it no faster than lets it come down to
// b's speed at 8 m/s2 (it can brake at 11) by a gap of 9 m behind traffic, 7 m behind a rival or you; AHEAD_D is how far
// ahead it has to look to do that, at least the 30 m (traffic) and 16 m (rivals) it always looked
// (b.soon is what a traffic car's speed will be shortly, where it's about to slow for a junction: a rival that counted
// on its speed now found it braking harder than the rival could)
const SOON=b=>b.soon??b.v;
const AHEAD_V=(b,g)=>SOON(b)+Math.sqrt(16*Math.max(0,g-(b.tc?9:7)));
const AHEAD_D=(a,b)=>Math.max(b.tc?30:16,(b.tc?9:7)+4+Math.max(0,a.v-SOON(b))**2/16);
// ---- time trial ghost: your record run replayed as a see-through car, with the live gap to it
const GH={m:null,id:null,o:{}};
function ghostModel(id){
  if(GH.m&&GH.id===id&&GH.m.q===carQ())return GH.m;
  if(GH.m)disposeHeroCar(GH.m);
  const m=buildHeroCar(carById(id));
  // its own see-through copy of every material (some are shared with the other cars), and no shadow
  // one clone per material (a material used by several parts gets one clone); clones that reflect the sky are kept
  // up to date with it; the car's own originals are freed (the shared ones stay); no contact shadow
  const sh=carShared(),own=new Map();
  const drop=[];
  m.G.traverse(o=>{if(!o.isMesh)return;o.castShadow=false;if(o.material===shadowM){drop.push(o);return}
    o.material=(Array.isArray(o.material)?o.material:[o.material]).map(x=>{if(!own.has(x)){const c=x.clone();c.transparent=true;c.opacity=.36;c.depthWrite=false;own.set(x,c)}return own.get(x)});
    if(o.material.length===1)o.material=o.material[0]});
  for(const o of drop){if(o.geometry&&!sh.G.has(o.geometry))o.geometry.dispose();o.parent.remove(o)}
  for(const [x,c] of own){if(CAR_ENV.mats.has(x)){envMat(c);if(CAR_ENV.tex)c.envMap=curCarEnv()}if(!sh.M.has(x)){CAR_ENV.mats.delete(x);x.dispose()}}
  m.bodyM=own.get(m.bodyM)||m.bodyM;m.tailM=own.get(m.tailM)||m.tailM;
  if(m.inside)m.inside.visible=false;
  m.G.visible=false;scene.add(m.G);GH.m=m;GH.id=id;GH.o={};return m;
}
// the ghost's place at time t (seconds since GO), or null once it has finished
function ghostAt(g,t){
  const d=g.d,n=d.length/4,k=Math.max(0,t*10),i=Math.floor(k),f=k-i;
  if(i>=n-1)return null;
  const a=i*4,b=a+4;return{x:lerp(d[a],d[b],f),z:lerp(d[a+1],d[b+1],f),h:d[a+2]+wrapA(d[b+2]-d[a+2])*f,s:lerp(d[a+3],d[b+3],f)};
}
// when the ghost had driven s metres along the route
function ghostTimeAt(g,s){
  const d=g.d,n=d.length/4;if(s<=d[3])return 0;if(s>=d[(n-1)*4+3])return null;
  let lo=0,hi=n-1;while(hi-lo>1){const m=(lo+hi)>>1;if(d[m*4+3]<s)lo=m;else hi=m}
  const s0=d[lo*4+3],s1=d[hi*4+3];return (lo+(s1>s0?(s-s0)/(s1-s0):0))/10;
}
function ghostHide(){if(GH.m)GH.m.G.visible=false;show("evGhost",false)}
function routeTime(k,aLat,vTop,acc,brk){
  const n=k.length,v=new Array(n);
  for(let i=0;i<n;i++)v[i]=Math.min(vTop,Math.sqrt(aLat/k[i]));
  for(let i=n-2;i>=0;i--)v[i]=Math.min(v[i],Math.sqrt(v[i+1]**2+2*brk*4));
  v[0]=Math.min(v[0],3);for(let i=1;i<n;i++)v[i]=Math.min(v[i],Math.sqrt(v[i-1]**2+2*acc*4));
  let t=0;for(let i=0;i<n-1;i++)t+=8/(v[i]+v[i+1]);return t;
}
function buildEvents(){
  for(const E of EVENTS){
    const wp=E.wp();let pts=[];
    for(let i=0;i<wp.length-1;i++){const r=routeBetween(wp[i][0],wp[i][1],wp[i+1][0],wp[i+1][1]);if(r)pts=pts.concat(i?r.pts.slice(1):r.pts)}
    const R=resample(makePath(pts),4);E.route=R;
    const n=R.pts.length,ang=[],k=[],vp=[];
    for(let i=0;i<n;i++){const a=R.pts[Math.max(0,i-1)],b=R.pts[Math.min(n-1,i+1)];ang.push(Math.atan2(b.x-a.x,b.z-a.z))}
    for(let i=0;i<n;i++)k.push(Math.abs(wrapA(ang[Math.min(n-1,i+2)]-ang[Math.max(0,i-2)]))/16+1e-4);
    vp[n-1]=60;for(let i=n-1;i>=0;i--){const vc=Math.sqrt(11.5/k[i]);vp[i]=Math.min(vc,i<n-1?Math.sqrt(vp[i+1]**2+2*9*4):vc)}
    // medal times follow the route's own bends: a well driven lap in a quick
    // road car (about 13 m/s² through corners, 225 km/h top, brisk acceleration)
    E.tIdeal=routeTime(k,13,62,5.5*1.15,8);
    E.k=k;E.vp=vp;E.cps=[];for(let s=330;s<R.len-120;s+=330)E.cps.push(s);E.cps.push(R.len);
    const L=R.len;
    E.gold=E.tIdeal*1.02;E.silver=E.tIdeal*1.15;E.bronze=E.tIdeal*1.32;
    E.rewards=E.type==="tt"?[Math.round(L*16/100)*100,Math.round(L*9/100)*100,Math.round(L*5/100)*100]:[Math.round(L*22/100)*100,Math.round(L*11/100)*100,Math.round(L*5/100)*100];
    const s=R.pts[0];E.x=s.x;E.z=s.z;E.mk=marker(s.x,s.z,true,undefined,56);
  }
}
function updateEventBeacons(){
  const p=activePlayer();
  for(const e of EVENTS)if(e.mk){
    const beam=e.mk.children[1],fade=smooth(12,40,Math.hypot(e.x-p.x,e.z-p.z));
    beam.material.opacity=.2*fade;beam.visible=fade>0;
  }
}
// checkpoint gates (pooled)
const gates=[];
function buildGates(){
  const postM=new THREE.MeshLambertMaterial({color:0x1b1d21}),banM=new THREE.MeshBasicMaterial({color:0xffffff});
  const c=document.createElement("canvas");c.width=256;c.height=32;const x=c.getContext("2d");for(let i=0;i<32;i++)for(let j=0;j<4;j++){x.fillStyle=(i+j)%2?"#fff":"#111";x.fillRect(i*8,j*8,8,8)}
  const finM=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c)});
  for(let i=0;i<2;i++){
    const g=new THREE.Group(),pl=new THREE.Mesh(GEO.box,postM),pr=new THREE.Mesh(GEO.box,postM),bn=new THREE.Mesh(GEO.box,banM);
    g.add(pl,pr,bn);g.visible=false;scene.add(g);gates.push({g,pl,pr,bn,banM,finM});
  }
}
function placeGate(G,route,s,fin){
  const p=edgePos(route,s),nr=nearestRoad(p.x,p.z,20),hw=(nr?nr.e.half:6)+1.2,y=surfH(p.x,p.z,nr)-YO;
  G.g.visible=true;G.g.position.set(p.x,y,p.z);G.g.rotation.y=Math.atan2(p.dx,p.dz);
  G.pl.scale.set(.5,6,.5);G.pl.position.set(-hw,3,0);G.pr.scale.set(.5,6,.5);G.pr.position.set(hw,3,0);
  G.bn.scale.set(hw*2+.5,1.1,.2);G.bn.position.set(0,6,0);G.bn.material=fin?G.finM:G.banM;
}
const AIM=[];let ev=null;
function trackRoute(route,x,z,hint){
  const n=route.pts.length;let bi=hint,bd=1e9;
  for(let i=Math.max(0,hint-15);i<Math.min(n-1,hint+70);i++){const p=route.pts[i],d=(p.x-x)**2+(p.z-z)**2;if(d<bd){bd=d;bi=i}}
  const p=route.pts[bi],q=route.pts[Math.min(n-1,bi+1)],sx=q.x-p.x,sz=q.z-p.z,L=Math.hypot(sx,sz)||1;
  const t=clamp(((x-p.x)*sx+(z-p.z)*sz)/(L*L),0,1);
  return{i:bi,s:route.cum[bi]+t*L,d:Math.sqrt(bd),side:((x-p.x)*-sz+(z-p.z)*sx)/L};
}
// nearest point on the whole route (used when the car has strayed beyond the local search), not past maxS
// projected onto every segment up to maxS, the last one cut off at maxS, so the answer can never lie beyond it
function trackRouteFull(route,x,z,maxS){
  const P=route.pts,C=route.cum,n=P.length;let best=null;
  for(let i=0;i<n-1&&C[i]<=maxS;i++){
    const p=P[i],q=P[i+1],sx=q.x-p.x,sz=q.z-p.z,L=Math.hypot(sx,sz)||1;
    const tMax=clamp((maxS-C[i])/L,0,1),t=clamp(((x-p.x)*sx+(z-p.z)*sz)/(L*L),0,tMax);
    const px=p.x+sx*t,pz=p.z+sz*t,d=Math.hypot(x-px,z-pz);
    if(!best||d<best.d)best={i,s:C[i]+t*L,d,side:((x-p.x)*-sz+(z-p.z)*sx)/L};
  }
  return best;
}
// a checkpoint counts only when the car drives through its gate: forwards, between the posts
function gateOf(R,s){const p=edgePos(R,s),nr=nearestRoad(p.x,p.z,20);return{x:p.x,z:p.z,dx:p.dx,dz:p.dz,hw:(nr?nr.e.half:6)+1.2}}
// how far along the move from (x0,z0) to (x1,z1) the gate's line is crossed (0 to 1)
function crossAt(g,x0,z0,x1,z1){const a0=(x0-g.x)*g.dx+(z0-g.z)*g.dz,a1=(x1-g.x)*g.dx+(z1-g.z)*g.dz;return a0===a1?1:clamp(a0/(a0-a1),0,1)}
function crossedGate(g,x0,z0,x1,z1){
  const a0=(x0-g.x)*g.dx+(z0-g.z)*g.dz,a1=(x1-g.x)*g.dx+(z1-g.z)*g.dz;
  if(!(a0<0&&a1>=0))return false;
  const t=a0/(a0-a1),xi=x0+(x1-x0)*t,zi=z0+(z1-z0)*t;
  return Math.abs((xi-g.x)*-g.dz+(zi-g.z)*g.dx)<=g.hw+1;
}
const AIC=new Map();   // rival car models (by car id, and which copy when two rivals drive the same car), most recently used last; at most 6 kept
function rivalModel(cd,key){
  let m=AIC.get(key);
  if(m)AIC.delete(key);
  // one built before a graphics change is built again at the new level
  if(m&&m.q!==carQ()&&!AIM.includes(m)){disposeHeroCar(m);m=null}
  if(!m){m=buildHeroCar(cd);m.id=key;scene.add(m.G)}
  AIC.set(key,m);
  while(AIC.size>6){const[id,old]=AIC.entries().next().value;if(AIM.includes(old))break;AIC.delete(id);disposeHeroCar(old)}
  return m;
}
// a time trial's medal, as the times are shown, to the hundredth: a run shown equal to the target earns it (graded on
// the exact times, matching the Gold shown could earn Silver; Codex's audit)
const hund=v=>Math.round(v*100);
const medalOf=(t,G)=>hund(t)<=hund(G.gold)?0:hund(t)<=hund(G.silver)?1:hund(t)<=hund(G.bronze)?2:3;
// Time trial records and ghosts by car class: one ghost for every car was out of reach in a slower one (on Old Quay Dash
// an A7's lap is 3.5 s quicker than an A1's), and the A4 Cup's Old Quay round, driven in an A4 car, raced the ghost of
// a faster car (the owner never beat it). The overall best and its ghost stay at save.rec[id] and save.ghost[id], as
// before; each class's best and ghost are save.rec["<id>@<class>"] and save.ghost["<id>@<class>"], the ghost only
// where it isn't the overall one (a run that is the best overall and in its class is kept once)
const clsOf=id=>carById(id).cls;
const ttKey=(E,cls)=>E.id+"@"+cls;
// a class's best time: its own record, or (a save from before classes) the overall record when its ghost is this class's
function classBest(E,cls){const r=save.rec[ttKey(E,cls)];if(r>0)return r;const g=save.ghost&&save.ghost[E.id];
  return g&&clsOf(g.c)===cls&&Math.abs(g.t-save.rec[E.id])<.005?save.rec[E.id]:undefined}
// the ghost to race: the record run of the class you're driving, and only that record's own run (a cloud restore brought
// a 70 s best and the device kept its 90 s run, which it raced; Codex's audit)
// (the class's own ghost matches the class's best, and the overall ghost the overall best too)
function ghostFor(E){
  const cls=curCar().cls,k=ttKey(E,cls),same=(g,r)=>!(r>0)||Math.abs(g.t-r)<.005;
  const a=save.ghost&&save.ghost[k],b=save.ghost&&save.ghost[E.id];
  if(a&&clsOf(a.c)===cls&&same(a,save.rec[k]))return a;
  return b&&clsOf(b.c)===cls&&same(b,save.rec[E.id])&&same(b,save.rec[k])?b:null}
function startEvent(E,cup){
  // the grid holds from the first frame of the countdown (one physics step ran with the controls free; Codex's audit)
  locked=true;
  // out of the boat or off your feet only now, as you agree to race: the intro used to end them as it opened, so
  // cancelling it from the room upstairs left you in the car outside (Codex's audit)
  if(BOAT.on&&typeof boatEnd==="function")boatEnd();
  if(FOOT.on&&typeof footEnd==="function")footEnd();
  // a cup played again begins afresh here, not as its intro opens: cancelling AGAIN wiped the last result
  if(cup&&cup.fresh){const c=champOf(cup.cls);c.r=0;c.pts=[];c.d=[];persist()}
  // a friend with you gets out here first, as one won't get in during a race or a time trial (js/life.js rideWhy). They
  // used to stay in the seat for the whole race, or, still walking to the car, be brought to the grid and get in there
  if(typeof RIDE!=="undefined"&&RIDE.p&&typeof rideEnd==="function")rideEnd("out");
  // the car starts as it is: an event used to repair it for free, so entering one was the way round paying for a repair
  // (damage costs power, js/cars.js damagePower, and the intro says so)
  const R=E.route,me=curCar(),idx=CARS.indexOf(me);
  ev={E,R,lanes:null,t:-3,phase:"count",cp:0,hint:0,s:14,sNow:14,d:99,ai:[],done:false,wrongT:0,last:4,px:null,pz:null,gate:gateOf(R,E.cps[0]),reT:0,missT:0,diff:E.type==="race"?save.diff:1,obs:[],cup:cup||null,tg:cup&&E.type==="tt"?cupTimes(E,cup.cls):E,rec:E.type==="tt"?[]:null,ghost:E.type==="tt"&&ghostFor(E)};
  const p=edgePos(R,14);
  // the grid: you on the outer side of the road, rivals beside and behind (mirrored when driving on the left)
  const S=SIDE(),L1=1.9*S,L2=-1.7*S;
  P.x=p.x-p.dz*L2;P.z=p.z+p.dx*L2;P.h=Math.atan2(p.dx,p.dz);P.vx=P.vz=0;P.r=0;P.steer=0;P.steerS=0;P.ty=surfH(P.x,P.z);P.y=P.ty;P.air=false;
  if(E.type==="race"){
    // second row far enough back that the chase camera is not inside the car behind you
    const grid=[[14,L1],[3,L2],[3,L1]],used=new Set();ev.lanes=[L1,L2];AIM.forEach(m=>m&&(m.G.visible=false));
    // in a championship the rivals drive cars of the cup's class
    // otherwise the three cars beside yours in the list (the next one up first), never your own: one rival always drove
    // your car, and two did in the first car, with the same paint and plate, so it was hard to tell which was you
    // (phone playtest)
    const pool=cup?CARS.filter(c=>c.cls===cup.cls&&c.id!==me.id):[];
    const near=CARS.map((c,i)=>({c,i})).filter(o=>o.c.id!==me.id).sort((a,b)=>Math.abs(a.i-idx)-Math.abs(b.i-idx)||b.i-a.i).map(o=>o.c);
    for(let i=0;i<3;i++){
      const pick=pool.length?pool[i%pool.length]:near[i];
      let key,k=0;do key=pick.id+"#"+(k++);while(used.has(key));used.add(key);
      const m=rivalModel(pick,key);AIM[i]=m;
      m.G.visible=true;showDamageSmoke(m,0);
      ev.ai.push({m,s:grid[i][0],lat:grid[i][1],lane:grid[i][1],v:0,sk:[.95,.91,.98][i],vmax:pick.top/3.6*[.91,.88,.94][i],acc:HD.pBase+pick.acc*HD.pAcc,fin:0,x:0,z:0,yaw:0,name:pick.mk+" "+pick.md});
    }
  }
  // (and none waiting on the grid or arriving at it: traffic drove through the rivals at the start of half the races)
  evDirs=routeDirs(R);clearOncoming();clearTrafficAt(p.x,p.z,60);
  // a confirmed event start is free of the Auto Gas hold a road reset left on: the countdown locks the car, then GO
  // uses Auto Gas like a start after the player had already touched the pedals (Codex's bug hunt)
  autoHold=false;
  streakReset();snapCam();
}
function endEvent(){ev=null;evDirs=null;ghostHide();AIM.forEach(m=>m&&(m.G.visible=false));gates.forEach(g=>g.g.visible=false);$("evhud").classList.add("hide");$("wrong").classList.add("hide");$("count").classList.add("hide");locked=false}
// a rival between the chase camera and your car (one cutting across right behind you) isn't drawn until it is clear of
// the view, and for a quarter of a second after: it filled the bottom of the screen for a second (phone playtest). It
// is still there to hit. Only the chase views; never one beside or ahead of you
function rivalsClearView(dt){
  const c=camera.position,p=pc.G.position,sx=p.x-c.x,sz=p.z-c.z,l2=sx*sx+sz*sz,chase=camMode<2&&!lookingBehind&&l2>1;
  for(const a of ev.ai){
    let block=false;
    if(chase){const t=((a.x-c.x)*sx+(a.z-c.z)*sz)/l2;
      block=t>-.15&&t<1&&Math.hypot(a.x-p.x,a.z-p.z)>2.5&&Math.hypot(a.x-c.x-sx*t,a.z-c.z-sz*t)<2.4}
    a.hideT=block?.25:Math.max(0,(a.hideT||0)-dt);
    a.m.G.visible=!(a.hideT>0);
  }
}
// have you gone more than m metres past the next checkpoint without driving through it? (The finish is the route's end, so
// progress can't run past it: there it's how far beyond the line you are)
const pastGate=m=>{const c=ev.E.cps,i=ev.cp;return i<c.length&&(ev.sNow>c[i]+m||(i===c.length-1&&ev.sNow>=c[i]-5&&(P.x-ev.gate.x)*ev.gate.dx+(P.z-ev.gate.z)*ev.gate.dz>m))};
function updateEvent(dt){
  const R=ev.R,E=ev.E;
  ev.t+=dt;
  // over the line: the car brakes to a stop (stepPlayer), then the result shows; at most 4 s
  // (stopped means stopped: sliding sideways read as 0 km/h; Codex's audit)
  if(ev.phase==="finish"){ev.fin.T+=dt;locked=true;if(Math.hypot(P.vx,P.vz)*3.6<5||ev.fin.T>4){showResult();return}}
  if(ev.phase==="count"){
    locked=true;P.vx*=.9;P.vz*=.9;
    const c=Math.ceil(-ev.t);$("count").classList.remove("hide");$("count").textContent=c>0?c:"GO";
    if(c!==ev.last){ev.last=c;beep(c>0?520:880)}
    // (this event's GO only: one ended and another started within the 600 ms hid the new countdown; Codex's audit)
    if(ev.t>=0){ev.phase="run";locked=false;const e=ev;setTimeout(()=>{if(ev===e||!ev)$("count").classList.add("hide")},600)}
  }
  let tr=trackRoute(R,P.x,P.z,ev.hint);
  // strayed beyond the local search (a long detour): look along the whole route, but never past the next
  // checkpoint still to be driven through, so a shortcut can't move you up the order
  ev.reT-=dt;
  if(tr.d>=40&&ev.reT<=0){ev.reT=.4;const f=trackRouteFull(R,P.x,P.z,E.cps[Math.min(ev.cp,E.cps.length-1)]+30);if(f&&f.d<tr.d)tr=f}
  ev.d=tr.d;ev.sNow=tr.s;
  // race position and rival pacing follow progress, which stops at the next gate until the car drives through it
  if(tr.d<40){ev.hint=tr.i;ev.s=Math.max(ev.s,Math.min(tr.s,E.cps[Math.min(ev.cp,E.cps.length-1)]+2));P.lat=tr.side}
  // wrong way
  const dir=edgePos(R,ev.s),along=(P.vx*dir.dx+P.vz*dir.dz);
  // (not while you drive back to a checkpoint you missed, as the game asks you to)
  ev.wrongT=along<-2&&!pastGate(2)?ev.wrongT+dt:0;$("wrong").classList.toggle("hide",ev.wrongT<1.2);
  // AI rivals. What they keep clear of, in route terms (metres along it, metres right of its centre, speed along it):
  // each other, and traffic cars on the route (found once a frame, near a rival)
  const obs=ev.obs;obs.length=0;
  if(ev.ai.length){for(const a of ev.ai)obs.push(a);
    // (out to 170 m: as far as a rival at full speed needs to see a slow car ahead, AHEAD_D below)
    for(const t of TRAFFIC){if(!t.e)continue;let near=null,nd=170;for(const a of ev.ai){const d=Math.hypot(t.wx-a.x,t.wz-a.z);if(d<nd){nd=d;near=a}}
      if(!near)continue;
      // (a rival that has rolled on past the finish is beyond the route's last point: search from the end)
      const tr=trackRoute(R,t.wx,t.wz,clamp(Math.floor(near.s/4),0,R.pts.length-1));if(tr.d>4.5)continue;
      const q=edgePos(R,tr.s),v=Math.max(0,t.v*(Math.sin(t.yaw)*q.dx+Math.cos(t.yaw)*q.dz));
      // (one near a junction that it doesn't hold yet slows to 11 m/s for it: js/cars.js updateTraffic)
      const jn=t.dir>0?t.e.b:t.e.a,out=t.dir>0?t.e.len-t.s:t.s;
      obs.push({s:tr.s,lat:tr.side,v,soon:jn.adj.length>2&&jn.res!==t&&out<60?Math.min(v,11):v,tc:t})}}
  const pace=DIFFS[ev.diff].pace;
  for(const a of ev.ai){
    tickDamage(a,dt);
    // Finished rivals coast to a stop without receiving racing acceleration.
    if(a.fin){a.v=Math.max(0,a.v-2.5*dt);a.s+=a.v*dt}
    else if(ev.phase!=="count"){
      const i=Math.min(E.vp.length-1,Math.floor(a.s/4));
      const lead=a.s-ev.s,rb=lead>120?.9:lead<-150?1.07:1;
      let vt=Math.min(a.vmax,E.vp[i]*a.sk)*rb*pace*damagePower(a);
      // room for the others: closing on a car in its lane (another rival, or traffic), a rival moves out to pass once
      // the other lane is clear beside it, and holds back behind until then (two of them start in the same lane, and
      // used to drive through each other)
      // It sees a car ahead as far out as it needs to slow to its speed (AHEAD_D), and slows on a curve it can follow
      // (AHEAD_V): it used to see traffic only 30 m ahead and another rival 16 m ahead, too late to stop from race speed,
      // and drove into the back of them
      // It counts every car ahead in its lane and in the one it's moving to, not only the nearest: the rival in front of
      // it hid a slow car beyond, which it ran into once that rival had moved over
      let ahead=null,ag=1e9,slower=false;
      for(const b of obs){const g=b.s-a.s;if(b===a||g<=0||g>=AHEAD_D(a,b)||Math.min(Math.abs(b.lat-a.lat),Math.abs(b.lat-a.lane))>=2.2)continue;
        vt=Math.min(vt,AHEAD_V(b,g));if(SOON(b)<a.v+1)slower=true;if(g<ag){ag=g;ahead=b}}
      if(ahead){const other=Math.abs(a.lane-ev.lanes[0])<.1?ev.lanes[1]:ev.lanes[0];
        if(slower&&obs.every(b=>b===a||Math.abs(b.lat-other)>2.2||b.s-a.s<-7||b.s-a.s>AHEAD_D(a,b)))a.lane=other;
        if(ag<(ahead.tc?22:10))vt=Math.min(vt,Math.max(0,SOON(ahead)-(ag<6.5?1.5:0))+(ahead.tc?Math.max(0,ag-8)*.6:0))}
      // and you, ahead in its lane: it slows behind you while it moves out to pass (it only moved aside, so a rival
      // with another rival beside it drove into the back of you; js/cars.js does the same for traffic)
      const pAhead=ev.s-a.s,pv=Math.max(0,P.vx*dir.dx+P.vz*dir.dz);
      if(ev.d<6&&pAhead>0&&pAhead<AHEAD_D(a,{v:pv,tc:null})&&Math.abs(P.lat-a.lat)<2.2)vt=Math.min(vt,AHEAD_V({v:pv,tc:null},pAhead));
      a.v+=clamp(vt-a.v,-11*dt,a.acc*pace*Math.max(.15,1-(a.v/a.vmax)**2)*dt);
      // its finish time is when it reached the line within this frame (two cars over the line in the same frame are
      // placed by who got there first, not both given the frame's end)
      a.s+=a.v*dt;if(a.s>=R.len)a.fin=ev.t-(a.v>0?Math.min(dt,(a.s-R.len)/a.v):0);
      // keep out of the player's way
      const ds=ev.s-a.s;
      let nl=a.lat;
      if(ds>-3&&ds<16&&Math.abs(P.lat-a.lat)<2.4){
        const side=Math.sign(a.lat-P.lat||1);
        // If the player is near the edge, that side can run out of space to pass.
        const pass=Math.abs(P.lat-side*3.2)>=2.4?side:-side;
        nl+=clamp(pass*3.2-a.lat,-3*dt,3*dt);
      }else nl+=clamp(a.lane-a.lat,-1.4*dt,1.4*dt);
      nl=clamp(nl,-3.2,3.2);
      // a sideways move never takes it closer to a car level with it along the road (that left one inside the other,
      // and the spacing below then made the one behind drop back)
      if(!obs.some(b=>b!==a&&Math.abs(b.s-a.s)<5.4&&Math.abs(b.lat-nl)<1.9&&Math.abs(b.lat-nl)<Math.abs(b.lat-a.lat)))a.lat=nl;
      // and never closer than a car length to a rival ahead that is still level with it across the road (it drops back
      // to that at most 0.3 m a frame, so it never moves backwards on screen); behind a traffic car that has only just
      // come onto the route that close, it brakes hard instead
      for(const b of obs){const g=b.s-a.s;if(b!==a&&g>=0&&g<5&&Math.abs(b.lat-a.lat)<1.8){
        const closing=a.v-b.v;damageVehicle(a,closing);damageVehicle(b.tc||b,closing);
        if(b.tc)a.v=Math.min(a.v,b.v*.7);else{a.s=Math.max(b.s-5,a.s-.3);a.v=Math.min(a.v,b.v*.9)}
      }}
      // note any traffic car this rival is inside (dealt with below, once every rival has been seen)
      for(const b of obs)if(b.tc&&Math.abs(b.s-a.s)<4.6&&Math.abs(b.lat-a.lat)<1.8)b.tc.ovHit=true;
    }
    const q=edgePos(R,Math.min(a.s,R.len)),over=Math.max(0,a.s-R.len);a.x=q.x-q.dz*a.lat+q.dx*over;a.z=q.z+q.dx*a.lat+q.dz*over;a.yaw=Math.atan2(q.dx,q.dz);
    // on all four wheels on hills and crests (they used to sit level, nose in the road and tail in the air)
    seatCar(a,a.m.G,a.x,a.z,a.yaw,a.m.wb||1.45,a.m.tr||.92,dt,0);
    showDamageSmoke(a.m,a.damage||0,dt);
    for(const w of a.m.wheels)w.rotation.x+=a.v*dt/.36;
  }
  // a traffic car that stays inside any rival for 0.3 s (it came onto the route right there) is taken off the road and
  // put back somewhere out of sight, rather than the two staying inside each other. The time counts while it is inside
  // one rival or another (it used to start again whenever a rival it wasn't touching was looked at, so with three
  // rivals it could stay inside one for a second or more)
  for(const b of obs){const t=b.tc;if(!t||!t.e)continue;t.ovT=t.ovHit?(t.ovT||0)+dt:0;t.ovHit=false;
    if(t.ovT>.3){t.ovT=0;t.e=null;t.c.G.visible=false;t.wx=t.wz=1e6;t.lost=!spawnTraffic(t,220,560,true)}}
  // checkpoints
  const cps=E.cps;
  if(ev.phase==="run"&&ev.cp<cps.length&&ev.px!==null&&crossedGate(ev.gate,ev.px,ev.pz,P.x,P.z)){
    ev.cp++;ev.missT=0;
    // your time is when you reached the line within this frame, as the rivals' are
    if(ev.cp>=cps.length){finishEvent(ev.t-dt*(1-crossAt(ev.gate,ev.px,ev.pz,P.x,P.z)));return}
    ev.gate=gateOf(R,cps[ev.cp]);beep(700);
  }else if(ev.phase==="run"&&pastGate(25)){
    // went past a gate without driving through it: say so, once every few seconds
    ev.missT-=dt;if(ev.missT<=0){ev.missT=5;toast("MISSED CHECKPOINT","Drive back through "+(ev.cp===cps.length-1?"the finish line":"gate "+(ev.cp+1))+" to continue","bad")}
  }
  ev.px=P.x;ev.pz=P.z;
  placeGate(gates[0],R,cps[Math.min(ev.cp,cps.length-1)],ev.cp>=cps.length-1);
  if(ev.cp+1<cps.length)placeGate(gates[1],R,cps[ev.cp+1],ev.cp+1===cps.length-1);else gates[1].g.visible=false;
  // HUD
  $("evhud").classList.remove("hide");
  const pos=1+ev.ai.filter(a=>a.s>ev.s).length;
  $("evL1").textContent=E.type==="race"?"POSITION":"TARGET";
  // time trials: record this run every 0.1 s (kept as the ghost if it's a record), and show the record's ghost
  if(ev.rec&&ev.phase==="run"&&ev.rec.length<12000&&ev.t>=ev.rec.length/40){ev.rec.push(+P.x.toFixed(1),+P.z.toFixed(1),+P.h.toFixed(2),+ev.s.toFixed(1))}
  const g=ev.ghost&&save.ghostOn?ev.ghost:null;
  if(g){const at=ghostAt(g,ev.phase==="count"?0:ev.t),m=ghostModel(g.c);m.G.visible=!!at;
    if(at)seatCar(GH.o,m.G,at.x,at.z,at.h,m.wb||1.45,m.tr||.92,dt,rideH(m));
    for(const w of m.wheels)w.rotation.x+=(at?30:0)*dt/.36;
    // the gap: how much later than the ghost you reached the point you're at (+ behind, − ahead)
    let gap=null;if(ev.fin)gap=ev.fin.t-g.t;else if(ev.phase==="run"){const tg=ghostTimeAt(g,ev.s);if(tg!==null)gap=ev.t-tg}
    // a player meeting the ghost for the first time is told what it is, once on this device (HINTS is checked first:
    // hint() reads the stored flags each call, too slow for every frame)
    if(at&&!HINTS.ghost)hint("ghost");
    show("evGhost",true);const el=$("evGap");el.textContent=gap===null?"--":(gap>=0?"+":"\u2212")+Math.abs(gap).toFixed(1);el.classList.toggle("ahead",gap!==null&&gap<0);el.classList.toggle("behind",gap!==null&&gap>0)}
  else ghostHide();
  // over the line, the panel holds the time and place you finished with
  const tt=ev.fin?ev.fin.t:ev.t;
  $("evPos").textContent=E.type==="race"?(ev.fin?ev.fin.pos:pos)+"/"+(ev.ai.length+1):["GOLD","SILVER","BRONZE","--"][medalOf(tt,ev.tg)];
  $("evTime").textContent=fmtT(Math.max(0,tt));
  $("evCp").textContent=ev.cp+"/"+cps.length;
}
function finishEvent(tx){
  const E=ev.E,t=tx!==undefined?tx:ev.t;let title,rew=0,rows=[],pos=0,medal=0;
  if(E.type==="race"){
    pos=1+ev.ai.filter(a=>a.fin&&a.fin<t).length;
    title=["1ST PLACE","2ND PLACE","3RD PLACE","4TH PLACE"][pos-1];rew=raceRewards(E,ev.diff)[pos-1]||0;
    rows.push(["Position",pos+" of 4"],["Difficulty",DIFFS[ev.diff].n]);
  }else{
    // (a time equal to the target shown earns it: it got the medal below; Codex's audit)
    const G=ev.tg,h=v=>Math.round(v*100);medal=h(t)<=h(G.gold)?0:h(t)<=h(G.silver)?1:h(t)<=h(G.bronze)?2:3;title=["GOLD","SILVER","BRONZE","NO MEDAL"][medal];rew=E.rewards[medal]||0;
    rows.push(["Gold time",fmtT(G.gold)]);
  }
  if(E.type==="race"){rew=Math.round(rew*skillFactor("driving"));wantEvent("race");skillAward("driving",30)}
  const cupRows=ev.cup?cupScore(ev.cup,E.type==="race"?pos-1:medal,E.type==="race"?ev.diff:null):null;
  // a time trial's best in the class you drove, read before the overall best changes (a save from before classes counts
  // the overall best as its ghost's class's)
  const cls=E.type==="tt"?curCar().cls:null,cBest=cls?classBest(E,cls):undefined,isCRec=!!cls&&(!cBest||t<cBest);
  const best=save.rec[E.id];const isRec=!best||t<best;if(isRec)save.rec[E.id]=t;
  if(isCRec){
    const k=ttKey(E,cls),old=save.ghost[E.id];save.rec[k]=t;
    // a new overall best in another class takes over save.ghost[id]: the run there stays its own class's ghost
    if(isRec&&old&&clsOf(old.c)!==cls){const ko=ttKey(E,clsOf(old.c));if(!(save.rec[ko]<old.t)){save.ghost[ko]=old;save.rec[ko]=old.t}}
    // the record run becomes the class's ghost, or the overall one (the last sample is the line itself)
    // (a taken car's ghost is kept as the model it borrows: its made-up id means nothing after a reload, and the ghost was dropped)
    const run=ev.rec&&ev.rec.length>=8&&ev.rec.length<12000?(ev.rec.push(+P.x.toFixed(1),+P.z.toFixed(1),+P.h.toFixed(2),+E.route.len.toFixed(1)),{c:curCar().id,t,d:ev.rec}):null;
    // a record with no recording to keep (the recorder full, a run of five minutes or more) takes the old ghost away: it
    // raced the slower record's line against the new best time (Codex's audit)
    if(isRec){if(run)save.ghost[E.id]=run;else delete save.ghost[E.id];delete save.ghost[k]}
    else if(run)save.ghost[k]=run;else delete save.ghost[k];
  }
  rows.unshift(["Your time",fmtT(t)]);
  // a time trial shows the best in the class you drove, and the best in any car when that's another
  if(cls){rows.push(["Best in "+cls,fmtT(save.rec[ttKey(E,cls)])+(isCRec?"  · new record":"")]);if(save.rec[E.id]<save.rec[ttKey(E,cls)])rows.push(["Best, any car",fmtT(save.rec[E.id])])}
  else rows.push(["Best",fmtT(save.rec[E.id])+(isRec?"  · new record":"")]);
  rows.push(["Reward",rew?"+"+fmtCr(rew)+" CR":"none"]);
  if(cupRows)rows.push(...cupRows.rows);
  // finishing is fun, wherever you came (js/life.js); quitting isn't
  needsRace();
  // winning, a gold time or a cup: Confident (js/life.js feel)
  const cupWon=!!cupRows&&cupRows.rows.some(r=>r[0]==="Cup won");
  if((cupWon||(E.type==="race"?pos===1:medal===0))&&typeof feel==="function")feel("confident",cupWon?"You won the cup":E.type==="race"?"You won the race":"A gold time");
  // the round's reward and a cup's prize in one write with the cup marked won: in two, a refused second write lost
  // the prize for good (the cup counted as won, so it never paid again; Codex's review)
  const pay=rew+(cupRows&&cupRows.prize||0);if(pay)earn(pay);else persist();
  // the result shows once the car has stopped past the line (updateEvent): it used to show at once, with the car
  // frozen at race speed, which carried on the moment you pressed OK
  ev.phase="finish";ev.fin={t,pos,title,rows,T:0,next:cupRows&&cupRows.next};locked=true;
  $("count").textContent="FINISH";$("count").classList.remove("hide");beep(990);
}
function showResult(){
  const f=ev.fin;
  $("rType").textContent=ev.E.name.toUpperCase();$("rTitle").textContent=f.title;
  $("rRows").innerHTML=f.rows.map(r=>`<div class="row"><span>${r[0]}</span><b>${r[1]}</b></div>`).join("");
  // in a championship with a round to go, NEXT ROUND opens it
  resNext=f.next||null;show("rNext",!!resNext);
  endEvent();P.vx=P.vz=0;P.r=0;autoHold=true;setState("RESULT");audioOn(false);$("result").classList.remove("hide");
}
let resNext=null;
function openIntro(E,cup){
  if(WORK.active){toast("LEAVE YOUR SHIFT FIRST");return}
  if(WANTED.lvl){wantedBlock();return}
  const rows=[["Distance",(E.route.len/1000).toFixed(1)+" km"]],G=cup&&E.type==="tt"?cupTimes(E,cup.cls):E;
  if(E.type==="tt")rows.push(["Gold / silver / bronze",fmtT(G.gold)+" / "+fmtT(G.silver)+" / "+fmtT(G.bronze)]);else rows.push(["Opponents",cup?"3 rivals in "+cup.cls+" cars":"3 rivals in cars near your class"]);
  if(cup)rows.push(["Cup points",E.type==="race"?"10 / 6 / 4 / 3 for 1st to 4th":"10 / 6 / 4 / 3 for gold to no medal"]);
  // a race pays the Driving skill bonus too, so the preview shows it (it read 10% low at level 5; bug hunt B19)
  rows.push(["Rewards",(E.type==="race"?raceRewards(E,save.diff).map(v=>Math.round(v*skillFactor("driving"))):E.rewards).map(fmtCr).join(" / ")+" CR"]);
  // a time trial: your best in this car's class, which its ghost is, and in any car when that's another
  if(E.type==="tt"){const c=curCar().cls,b=classBest(E,c);rows.push(["Your best in "+c,b?fmtT(b):"--"]);if(save.rec[E.id]&&!(b<=save.rec[E.id]))rows.push(["Your best, any car",fmtT(save.rec[E.id])])}
  else rows.push(["Your best",save.rec[E.id]?fmtT(save.rec[E.id]):"--"]);
  if(damagePct()>0)rows.push(["Your car",damagePct()+"% damaged · less power. Repair it first from the pause menu"]);
  $("iType").textContent=(cup?cup.cls+" CUP · ROUND "+(cup.round+1)+" OF 3 · ":"")+(E.type==="tt"?"TIME TRIAL":"RACE");$("iName").textContent=E.name;
  $("iRows").innerHTML=rows.map(r=>`<div class="row"><span>${r[0]}</span><b>${r[1]}</b></div>`).join("");
  // races: how fast the rivals drive, and what it pays
  const dz=$("iDiff");dz.innerHTML="";show("iDiff",E.type==="race");
  if(E.type==="race")DIFFS.forEach((d,k)=>{const b=document.createElement("button");b.className="mbtn"+(k===save.diff?" on":"");b.textContent=d.n;
    b.setAttribute("aria-pressed",k===save.diff?"true":"false");b.setAttribute("aria-label","Difficulty "+d.n+", rewards ×"+d.pay);b.onclick=()=>setDiff(k);dz.appendChild(b)});
  introE=E;introCup=cup||null;setState("INTRO");audioOn(false);$("intro").classList.remove("hide");
}
// (the one already chosen, or past either end, changes nothing and writes nothing; Codex's audit)
function setDiff(k){if(!introE||introE.type!=="race")return;const d=clamp(k,0,2);if(d===save.diff)return;save.diff=d;persist();openIntro(introE,introCup)}
let introE=null,introCup=null;

/* ================================================================ SPEED RADARS */
const RADARS=[];
function buildRadars(){
  const pick=[[1,.3],[1,.72],[0,.12],[0,.55],[4,.5],[6,.45]];
  const poleM=new THREE.MeshLambertMaterial({color:0x6a6f76}),camM=new THREE.MeshLambertMaterial({color:0xe9e9e6});
  let i=0;
  for(const[ri,f] of pick){
    const es=EDGES.filter(e=>e.ri===ri).sort((a,b)=>b.len-a.len);const e=es[0];if(!e)continue;
    const s=e.len*f,p=edgePos(e,s),rx=-p.dz,rz=p.dx,o=e.half+1.6,x=p.x+rx*o,z=p.z+rz*o,y=edgeY(e,s);
    const g=new THREE.Group();g.position.set(x,y,z);
    const pole=new THREE.Mesh(GEO.pole,poleM);pole.scale.set(1,5,1);pole.position.y=2.5;g.add(pole);
    const cam=new THREE.Mesh(GEO.box,camM);cam.scale.set(.6,.5,.9);cam.position.y=5.2;g.add(cam);
    g.rotation.y=Math.atan2(-p.dx,-p.dz);g.traverse(m=>m.castShadow=true);scene.add(g);
    addCircle(x,z,.4);
    RADARS.push({id:"r"+(i++),x:p.x,z:p.z,dx:p.dx,dz:p.dz,half:e.half+2,prev:null});
  }
}
// where the car was at the last radar check: a jump since then (resetting to the road, map travel, the garage, the end
// of an event) isn't a drive past a radar, so every radar forgets which side the car was on. A radar used to count a
// "crossing" when the car was put down on its other side
let radLast=null;
function updateRadars(dt){
  if(ev){radLast=null;return}
  // a jump: further than the car could have driven since the last check (twice its speed over the frame, plus a metre)
  const v=Math.hypot(P.vx,P.vz),far=Math.max(v,radLast?radLast.v:0)*(dt||.05)*2+1;
  if(!radLast||Math.hypot(P.x-radLast.x,P.z-radLast.z)>far){for(const r of RADARS)r.prev=null;radLast={x:P.x,z:P.z,v}}
  radLast.x=P.x;radLast.z=P.z;radLast.v=v;
  for(const r of RADARS){
    const dx=P.x-r.x,dz=P.z-r.z,al=dx*r.dx+dz*r.dz,side=Math.abs(dx*-r.dz+dz*r.dx);
    if(r.prev!==null&&al*r.prev<0&&side<r.half&&Math.abs(al)<15){
      const kph=Math.round(Math.hypot(P.vx||0,P.vz||0)*3.6),best=save.radar[r.id]||0;   // ground speed: a sideways slide read 0 (bug hunt B12)
      if(testDrive)toast("SPEED RADAR · "+kph+" KM/H","Test drive · records count in your own cars");
      else if(kph>best){save.radar[r.id]=kph;const cr=Math.round(kph*(best?12:18));earn(cr);toast("SPEED RADAR · "+kph+" KM/H",(best?"New record, was "+best:"First record")+" · +"+fmtCr(cr)+" CR","gold")}
      else toast("SPEED RADAR · "+kph+" KM/H","Record "+best+" km/h");
    }
    if(al!==0)r.prev=Math.abs(al)<60?al:null;
  }
}

/* ================================================================ GPS */
const gps={t:null,route:null,label:"",timer:0,remain:0};
function setGPS(x,z,label,forJob){gps.t={x,z};gps.label=label;gps.job=!!forJob;gps.timer=0;recalcGPS();if(gps.route&&!forJob)toast("GPS SET",label+" · "+(gps.route.len/1000).toFixed(1)+" km")}
function clearGPS(){gps.t=null;gps.route=null;gps.job=false;$("gpsTxt").textContent=""}
// where the route starts: where you are, on foot too (a waypoint set while walking was routed from the parked car,
// half a kilometre away; Codex's audit). A contract's stays with the car, which does the driving
const gpsMe=()=>gps.job?P:typeof BOAT!=="undefined"&&BOAT.on?BOAT:typeof FOOT!=="undefined"&&FOOT.on?FOOT:P;
// (aboard, from the boat: a waypoint set at sea was routed from where the car was parked; Codex's audit)
// the line on the map: at sea straight there from the boat, as the distance is. It showed the roads' route from the last
// place on land
const gpsLine=()=>gps.t&&!gps.job&&typeof BOAT!=="undefined"&&BOAT.on?{pts:[BOAT,gps.t]}:gps.route;
function recalcGPS(){if(!gps.t)return;const me=gpsMe();gps.route=routeBetween(me.x,me.z,gps.t.x,gps.t.z)}
function updateGPS(dt){
  // at sea, straight there: the roads' route from out on the water was a point on the shore, so the boat was always
  // "off the route", the distance was never shown and a waypoint at sea was never reached (Gemini's audit)
  if(gps.t&&!gps.job&&typeof BOAT!=="undefined"&&BOAT.on){const d=Math.hypot(BOAT.x-gps.t.x,BOAT.z-gps.t.z);gps.remain=d;
    if(d<28){toast("ARRIVED",gps.label);clearGPS();return}
    $("gpsTxt").textContent="GPS · "+(d>=1000?(d/1000).toFixed(1)+" km":Math.round(d/10)*10+" m")+" · "+gps.label;return}
  if(!gps.t||!gps.route){$("gpsTxt").textContent="";return}
  gps.timer-=dt;
  const R=gps.route,n=R.pts.length,me=gpsMe();let bi=0,bd=1e9;
  for(let i=0;i<Math.min(n,90);i++){const p=R.pts[i],d=(p.x-me.x)**2+(p.z-me.z)**2;if(d<bd){bd=d;bi=i}}
  if(Math.sqrt(bd)>40&&gps.timer<=0){gps.timer=1.5;recalcGPS();return}
  if(bi>2){gps.route=makePath(R.pts.slice(bi))}
  // the road route ends at the nearest lane to the marker; the last walk (or a short cut) is the straight distance,
  // so "0 m" never shows with the marker still tens of metres away (Codex's bug hunt)
  const direct=Math.hypot(me.x-gps.t.x,me.z-gps.t.z);
  gps.remain=Math.max(gps.route.len,direct);
  if(!gps.job&&direct<28){toast("ARRIVED",gps.label);clearGPS();return}
  $("gpsTxt").textContent="GPS · "+(gps.remain>=1000?(gps.remain/1000).toFixed(1)+" km":Math.round(gps.remain/10)*10+" m")+" · "+gps.label;
}
/* ================================================================ MONEY, LEVEL, TOASTS */
const lvlOf=xp=>1+Math.floor(Math.sqrt(xp/3000));
function earn(cr){save.cr=Math.max(0,save.cr+cr);if(cr>0){const l0=lvlOf(save.xp);save.xp+=cr;const l1=lvlOf(save.xp);if(l1>l0)toast("LEVEL "+l1,"Your driver level went up","gold")}persist();updateMoney()}
function updateMoney(){
  $("crv").textContent=fmtCr(save.cr);$("gcrv").textContent=fmtCr(save.cr);$("dcr").textContent=fmtCr(save.cr);
  const l=lvlOf(save.xp),a=(l-1)**2*3000,b=l*l*3000;$("lvv").textContent=l;$("xpf").style.width=clamp((save.xp-a)/(b-a),0,1)*100+"%";
}
function toast(t,sub,kind){
  const box=$("toasts"),d=document.createElement("div");d.className="toast "+(kind||"");
  const b=document.createElement("b");b.textContent=t;d.appendChild(b);
  if(sub){const s=document.createElement("span");s.textContent=sub;d.appendChild(s)}
  box.querySelector(".needHint")?.remove();   // an incoming message takes priority over a needs hint
  box.prepend(d);while(box.children.length>4)box.lastChild.remove();toastFit();
  // the pause menu hides the messages (they covered its buttons; bug hunt B24): one that comes up while it's open
  // starts its time only once play resumes, so it isn't over before it's seen
  // (likewise one held through an event's countdown on a phone held sideways, or waiting for room on an upright one:
  // its time runs only while it can be seen. Of four together, three were over before they ever showed)
  let left=2800,last=performance.now();const tick=()=>{if(!d.isConnected)return;const now=performance.now();
    if($("pause").classList.contains("hide")&&!box.classList.contains("hold")&&d.style.display!=="none")left-=now-last;last=now;
    if(left>0){setTimeout(tick,Math.min(200,left));return}d.classList.add("out");setTimeout(()=>d.remove(),400)};setTimeout(tick,200);
}
// On a phone held upright the messages sit in the column under the speedometer. They start below the free-ride score,
// the race panel or the contract panel when one is showing, and only as many as fit above the car (and above the
// test drive time, the GPS line or a prompt, if one reaches into the column) are shown, newest first. While driving
// they also stop at 36% of the viewport. Anywhere else they keep their usual place. It runs when a message comes up, when one of those panels comes or
// goes, when the left column changes height, and on each HUD tick while a message is up
function toastFit(){
  const box=$("toasts"),r=document.documentElement,kids=[...box.children];
  for(const c of kids)c.style.display="";box.classList.remove("hold");
  // (the column under the speedometer only while the HUD is up: on the garage screen and the menus they keep their place)
  if(!kids.length||$("hud").classList.contains("hide")){r.style.setProperty("--tsx","0px");
    // in the garage, past the first, a message that would reach the car arrows waits (they moved down on an upright
    // phone to clear the Rest column; bug hunt B23)
    if(kids.length&&state==="GARAGE"){const a=$("gprev").getBoundingClientRect();if(a.height)kids.forEach((c,i)=>{if(i&&c.getBoundingClientRect().bottom>a.top-6)c.style.display="none"})}
    return}
  const on=e=>!e.classList.contains("hide")&&!e.classList.contains("off")&&e.getClientRects().length>0;
  if(!matchMedia("(max-width:560px)").matches){
    // on desktop/landscape while walking, keep toasts cleanly below the top-right interaction prompt
    const pr=$("prompt");
    if(document.body.classList.contains("walking")&&on(pr)){
      const pb=pr.getBoundingClientRect(),base=box.getBoundingClientRect().top-(parseFloat(r.style.getPropertyValue("--tsx"))||0);
      r.style.setProperty("--tsx",Math.max(0,Math.ceil(pb.bottom+8-base))+"px");
    }else r.style.setProperty("--tsx","0px");
    // a phone held sideways: the messages sit top centre, where an event's panel and its countdown are; they go just
    // below whatever starts above them, as in the upright column (bug hunt B24)
    if(document.body.classList.contains("touch")&&matchMedia("(max-height:520px)").matches){
      const col=box.getBoundingClientRect(),need=kids[0].getBoundingClientRect().height,tsx=parseFloat(r.style.getPropertyValue("--tsx"))||0;
      const items=["evhud","count","streak","jobhud","gunHud","chips"].map($).filter(e=>e&&on(e)).map(e=>e.getBoundingClientRect())
        .filter(b=>b.width&&b.right>col.left&&b.left<col.right).sort((p,q)=>p.top-q.top);
      const base=col.top-tsx;let below=base;for(const b of items)if(b.top<below+need&&b.bottom>below-1)below=Math.max(below,b.bottom+6);
      r.style.setProperty("--tsx",Math.ceil(below-base)+"px");
      // an event's countdown fills the middle of the screen, and the strip under it is too thin for a message: they
      // wait out the three seconds (their time doesn't run), and come up at GO
      box.classList.toggle("hold",on($("count")));
    }
    // past the first, a message that would cover the countdown or a control (the driving pads on a phone held
    // sideways, the minimap, the speedometer) waits off screen rather than over it (bug hunt B24)
    const obs=["count","evhud","mini","speedo","chips","gunHud","bL","bR","bH","bF","bG","bB"].map($).filter(e=>e&&on(e)).map(e=>e.getBoundingClientRect()).filter(b=>b.width&&b.height);
    let full=false;kids.forEach((c,i)=>{if(full){c.style.display="none";return}if(i===0)return;const t=c.getBoundingClientRect();
      if(obs.some(b=>t.left<b.right&&b.left<t.right&&t.top<b.bottom&&b.top<t.bottom)){full=true;c.style.display="none"}});
    return;
  }
  const base=box.getBoundingClientRect().top-(parseFloat(r.style.getPropertyValue("--tsx"))||0);
  const col=box.getBoundingClientRect(),need=kids[0].getBoundingClientRect().height;
  // what reaches into the column, top to bottom: the messages go under anything that starts above them (or too close
  // below for one to fit), and stop above the next thing down, or a little above the car
  const items=["streak","evhud","jobhud","tl","tdPill","gpsTxt","prompt"].map($).filter(on).map(e=>e.getBoundingClientRect())
    .filter(b=>b.right>col.left&&b.left<col.right).sort((a,b)=>a.top-b.top);
  const driving=state==="DRIVE"&&!FOOT.on&&!BOAT.on;
  let below=base,limit=innerHeight*(driving?.36:.52);
  for(const b of items){if(b.top<below+need)below=Math.max(below,b.bottom+6);else{limit=Math.min(limit,b.top-6);break}}
  r.style.setProperty("--tsx",Math.ceil(below-base)+"px");
  let full=false;kids.forEach((c,i)=>{if(full||i>=2||(i>0&&c.getBoundingClientRect().bottom>limit)){full=true;c.style.display="none"}});
}
addEventListener("resize",toastFit);
if(window.MutationObserver){const mo=new MutationObserver(toastFit);for(const id of ["streak","evhud","jobhud","tdPill","prompt"])mo.observe($(id),{attributes:true,attributeFilter:["class"]})}
const ZONES=[{n:"OLD QUAY",x:680,z:40,lz:-65},{n:"WESTHAVEN",x:-650,z:80,lz:150},{n:"CROWN RIDGE",x:-260,z:-160},{n:"NORTH POINT",x:0,z:-800},
  {n:"EASTBANK",x:450,z:-500},{n:"SOUTH BLUFF",x:60,z:680},{n:"CEDAR HEIGHTS",x:-480,z:470,lz:545},{n:"NORTH COMMON",x:-250,z:-650},{n:"CENTRAL GROVE",x:150,z:-250},{n:"EAST COVE",x:850,z:-420}];
const zoneAt=(x,z)=>{let b=ZONES[0],bd=1e18;for(const Z of ZONES){const d=(Z.x-x)**2+(Z.z-z)**2;if(d<bd){bd=d;b=Z}}return b.n};

/* ================================================================ HUD CANVASES */
const spc=$("speedo"),spx=spc.getContext("2d"),mm=$("mini"),mmx=mm.getContext("2d");
let SPS=220,MMS=184;
function fitCanvas(cv,css){const d=Math.min(devicePixelRatio,2);cv.width=css*d;cv.height=css*d;cv.style.width=css+"px";cv.style.height=css+"px";return d}
let spD=1,mmD=1;
// very short touch screens (a phone held sideways, 360 px tall on many Androids) get a smaller dial and minimap,
// so neither runs into the pedals and steering buttons below them
// On a phone the minimap sits under the money, level and place. When that block grows (the damage pill, the stars,
// the pistol) the minimap, and everything below it, moves down by as much: it used to cover the place and the clock
// The event panel (time, lap, the ghost gap) sits top centre, and on a phone held sideways, or on a laptop once the
// ghost column widens it, it ran into the left column (the pistol, the damage tag, the district level) or the chips:
// it now drops just below whatever it would cover (bug hunt B22)
function evhudFit(){
  const e=$("evhud");if(!e)return;e.style.top="";if(e.classList.contains("hide"))return;
  const a=e.getBoundingClientRect();if(!a.width)return;
  const obs=[...$("tl").querySelectorAll(":scope>*,.lvl"),$("chips"),$("speedo"),$("mini")].filter(o=>o&&!o.classList.contains("hide")).map(o=>o.getBoundingClientRect()).filter(b=>b.width&&b.height);
  let top=a.top;
  for(let i=0;i<4;i++){let t=top;for(const b of obs)if(a.left<b.right&&b.left<a.right&&t<b.bottom&&b.top<t+a.height)t=Math.max(t,b.bottom+6);if(t===top)break;top=t}
  if(top!==a.top)e.style.top=Math.ceil(top)+"px";
}
// The garage's Rest / Sleep / Snack column sits top right beside the MY GARAGE title. On a phone held upright the
// two don't fit side by side, and the buttons covered the title and its hint: then the column starts below the
// title (bug hunt B23)
function garageOptsFit(){
  const o=$("garageOptions"),t=$("gtitle"),root=document.documentElement;if(!o||!t)return;o.style.top="";root.style.setProperty("--gopt-b","0px");
  const tb=t.getBoundingClientRect();if(!tb.width||!tb.height)return;
  const hit=[...o.querySelectorAll(".pill")].some(p=>{const b=p.getBoundingClientRect();return b.width&&b.height&&b.left<tb.right&&tb.left<b.right&&b.top<tb.bottom&&tb.top<b.bottom});
  // and the garage's messages, which sit under the title on a phone, start below the column instead of over its
  // buttons (toastFit keeps them above the car arrows)
  if(hit){o.style.top=Math.ceil(tb.bottom+8)+"px";root.style.setProperty("--gopt-b",Math.ceil(o.getBoundingClientRect().bottom+8)+"px");toastFit()}
}
if(window.ResizeObserver){const ro=new ResizeObserver(garageOptsFit);ro.observe($("gtitle"));ro.observe($("garageOptions"));for(const e of $("garageOptions").querySelectorAll(".pill,#gBedActions"))ro.observe(e)}addEventListener("resize",garageOptsFit);
function hudStack(){
  const r=document.documentElement;r.style.setProperty("--tlx","0px");evhudFit();
  if(!isTouch)return;
  const tl=$("tl").getBoundingClientRect(),mw=$("minWrap").getBoundingClientRect();if(!tl.height||!mw.height)return;
  // The district clock stretches to the width of the damage label in this column.
  r.style.setProperty("--hud-left-clear",Math.ceil(tl.right+6)+"px");
  // and how far right what sits beside it at the free-ride score's height reaches (the stars, the pistol, a friend
  // aboard: landscape phones), for the score to keep clear of
  let side=tl.right;for(const id of ["wanted","gunHud","ride"]){const e=$(id);if(e&&getComputedStyle(e).position==="absolute"&&!e.classList.contains("hide")){const b=e.getBoundingClientRect();if(b.width)side=Math.max(side,b.right)}}
  r.style.setProperty("--hud-side-right",Math.ceil(side+8)+"px");
  r.style.setProperty("--tlx",Math.max(0,Math.ceil(tl.bottom+6-mw.top))+"px");toastFit();
}
// (each part too: the ones beside the column don't change the column's size when they come and go)
if(window.ResizeObserver){const ro=new ResizeObserver(hudStack);ro.observe($("tl"));for(const e of $("tl").children)ro.observe(e);ro.observe($("evhud"));ro.observe($("chips"))}addEventListener("resize",hudStack);
function layoutHUD(){const small=isTouch||W<700,short=isTouch&&H<=400;SPS=small?(short?104:128):220;MMS=small?(short?100:118):184;spD=fitCanvas(spc,SPS);mmD=fitCanvas(mm,MMS);
  document.documentElement.style.setProperty("--speedo-w",SPS+"px")}
const RATIOS=[0,.2,.36,.52,.68,.84,1.05];
// the gearbox is only for show (speedo and engine note): each gear's band ends at a share of top speed. Slowing, the
// gear is held until the one below would sit at or under GEAR_DOWN of its band, so a downshift lands mid-band; it used to
// drop as soon as speed left the band and the needle jumped to the redline (slowdown report, 11 Dec 2026)
const GEAR_DOWN=.75;let gearHeld=0;
function gearRpm(g,kph,top){const hi=top*RATIOS[g],lo=g===1?0:top*RATIOS[g-1]*.72;return(kph-lo)/(hi-lo)}
function gearInfo(kph,top,rev){
  if(rev){gearHeld=0;return{g:"R",n:1,rpm:clamp(kph/40,.12,.9)}}
  if(kph<3){gearHeld=0;return{g:"N",n:0,rpm:.11}}
  let g=1;while(g<6&&kph>top*RATIOS[g])g++;
  if(g<gearHeld){g=gearHeld;while(g>1&&gearRpm(g-1,kph,top)<=GEAR_DOWN)g--}
  gearHeld=g;
  return{g:String(g),n:g,rpm:clamp(gearRpm(g,kph,top),.12,1)};
}
function drawSpeedo(kph,rpm,gear){
  const S=SPS,c=spx,cx=S/2,cy=S/2,R=S*.42;c.setTransform(spD,0,0,spD,0,0);c.clearRect(0,0,S,S);
  const bg=c.createRadialGradient(cx,cy-S*.08,S*.04,cx,cy,S*.48);
  bg.addColorStop(0,"rgba(20,29,37,.84)");bg.addColorStop(1,"rgba(8,13,18,.88)");
  c.fillStyle=bg;c.beginPath();c.arc(cx,cy,S*.48,0,TAU);c.fill();
  c.strokeStyle="rgba(176,210,214,.22)";c.lineWidth=1.5;c.beginPath();c.arc(cx,cy,S*.475,0,TAU);c.stroke();
  const a0=Math.PI*.75,sw=Math.PI*1.5;
  for(let i=0;i<=40;i++){const a=a0+sw*i/40,maj=i%5===0,red=i>=34,r2=R-(maj?S*.072:S*.035);
    c.strokeStyle=red?"#e2483d":maj?"rgba(255,255,255,.95)":"rgba(255,255,255,.38)";c.lineWidth=maj?2:1;
    c.beginPath();c.moveTo(cx+Math.cos(a)*R,cy+Math.sin(a)*R);c.lineTo(cx+Math.cos(a)*r2,cy+Math.sin(a)*r2);c.stroke();
    if(maj&&S>150){c.fillStyle=red?"#ff8a7a":"rgba(255,255,255,.78)";c.font=`600 ${S*.055}px Barlow,Arial`;c.textAlign="center";c.textBaseline="middle";c.fillText(i/5,cx+Math.cos(a)*(R-S*.13),cy+Math.sin(a)*(R-S*.13))}}
  const t=clamp(rpm/8,0,1),an=a0+sw*t;
  c.strokeStyle="rgba(255,255,255,.14)";c.lineWidth=S*.03;c.beginPath();c.arc(cx,cy,R+S*.036,a0,a0+sw);c.stroke();
  c.strokeStyle=t>.86?"#e2483d":t>.72?"#f2b33d":"#f4f6f8";c.beginPath();c.arc(cx,cy,R+S*.036,a0,an);c.stroke();
  c.strokeStyle=t>.86?"#ff6c5e":"#f2b33d";c.lineWidth=S*.016;c.lineCap="round";c.beginPath();c.moveTo(cx+Math.cos(an)*S*.05,cy+Math.sin(an)*S*.05);c.lineTo(cx+Math.cos(an)*(R-S*.015),cy+Math.sin(an)*(R-S*.015));c.stroke();c.lineCap="butt";
  c.fillStyle="#f4f6f8";c.beginPath();c.arc(cx,cy,S*.032,0,TAU);c.fill();
  c.textAlign="center";c.textBaseline="alphabetic";
  c.fillStyle="#f4f6f8";c.font=`800 ${S*.21}px "Barlow Condensed","Arial Narrow",sans-serif`;c.fillText(Math.round(kph),cx,cy+S*.27);
  c.fillStyle="#b4bec7";c.font=`700 ${S*.05}px Barlow,Arial`;c.fillText("KM/H",cx,cy+S*.355);
  c.fillStyle="rgba(255,255,255,.1)";c.fillRect(cx-S*.065,cy-S*.255,S*.13,S*.13);
  c.strokeStyle=t>.85?"rgba(242,179,61,.7)":"rgba(176,210,214,.28)";c.lineWidth=1;c.strokeRect(cx-S*.065,cy-S*.255,S*.13,S*.13);
  c.fillStyle=t>.85?"#ffd27a":"#fff";c.font=`800 ${S*.1}px "Barlow Condensed",sans-serif`;c.fillText(gear,cx,cy-S*.155);
}
let mapImg=null;const MAPX=1350;
// muted, hill-shaded island for both maps
function buildMapImage(){
  const N=isTouch?400:560;mapImg=document.createElement("canvas");mapImg.width=mapImg.height=N;const x=mapImg.getContext("2d"),im=x.createImageData(N,N);
  const st=MAPX*2/N;
  for(let j=0;j<N;j++)for(let i=0;i<N;i++){
    const wx=(i/N*2-1)*MAPX,wz=(j/N*2-1)*MAPX,h=groundH(wx,wz),k=(j*N+i)*4;let r,g,b;
    if(h<0){const t=smooth(0,-10,h);r=lerp(58,22,t);g=lerp(118,52,t);b=lerp(140,80,t)}
    else if(h<3.2){r=200;g=188;b=152}
    else{const n=vegN(wx,wz),t=clamp(h/90,0,1);
      r=lerp(132,150,t);g=lerp(132,140,t);b=lerp(100,112,t);
      if(n>.55){r-=34;g-=16;b-=26}else if(n>.05){r-=12;g-=6;b-=12}
      const sh=clamp((groundH(wx-st*1.5,wz-st*1.5)-h)*.09,-.22,.28);r*=1+sh;g*=1+sh;b*=1+sh}
    im.data[k]=r;im.data[k+1]=g;im.data[k+2]=b;im.data[k+3]=255;
  }
  x.putImageData(im,0,0);
  // the rock islets offshore (Es Vedrà, Es Vedranell) are separate meshes, so draw them in too
  const sc=N/(MAPX*2);
  for(const I of ISLETS){x.save();x.translate((I.cx/MAPX+1)/2*N,(I.cz/MAPX+1)/2*N);x.rotate(-I.yaw);
    x.fillStyle="#9a917c";x.strokeStyle="#6d6658";x.lineWidth=1;x.beginPath();x.ellipse(I.L*.08*sc,0,I.L*.5*sc,I.Wd*.5*sc,0,0,TAU);x.fill();x.stroke();
    x.fillStyle="rgba(255,255,255,.18)";x.beginPath();x.ellipse(I.L*.08*sc-I.L*.08*sc,-I.Wd*.1*sc,I.L*.25*sc,I.Wd*.2*sc,0,0,TAU);x.fill();x.restore()}
}
const RSTYLE={highway:[18,"#ffffff"],coast:[12,"#f4f4f0"],country:[10,"#ebebe6"],town:[10,"#e2e2dc"],drive:[7,"#d4d4ce"]};
// roads keep a minimum on-screen width so they stay readable when zoomed out
function strokeRoads(c,scale,min){
  c.lineCap="round";c.lineJoin="round";
  for(const t in ROAD_PATHS){const[w]=RSTYLE[t];c.strokeStyle="rgba(10,14,18,.55)";c.lineWidth=Math.max(w+4,(min+2.5)/scale);c.stroke(ROAD_PATHS[t])}
  for(const t in ROAD_PATHS){const[w,col]=RSTYLE[t];c.strokeStyle=col;c.lineWidth=Math.max(w,min/scale);c.stroke(ROAD_PATHS[t])}
}
function drawRoute(c,R,scale,col,w){if(!R||R.pts.length<2)return;c.beginPath();c.moveTo(R.pts[0].x,R.pts[0].z);for(let i=1;i<R.pts.length;i++)c.lineTo(R.pts[i].x,R.pts[i].z);c.strokeStyle="rgba(0,0,0,.55)";c.lineWidth=(w+3)/scale;c.stroke();c.strokeStyle=col;c.lineWidth=w/scale;c.stroke()}
function dotAt(c,x,z,r,col,scale,ring){c.beginPath();c.arc(x,z,r/scale,0,TAU);c.fillStyle=col;c.fill();if(ring){c.lineWidth=2/scale;c.strokeStyle="#0d1a22";c.stroke()}}
// map icons drawn at a fixed screen size: house, dealership, event, radar
function icon(c,kind,x,z,scale,big){
  const u=(big?1.25:1)/scale;c.save();c.translate(x,z);c.scale(u,u);
  c.lineWidth=2;c.strokeStyle="#0d1a22";
  if(kind==="home"){c.fillStyle="#fff";c.beginPath();c.moveTo(0,-8);c.lineTo(8,0);c.lineTo(6,0);c.lineTo(6,7);c.lineTo(-6,7);c.lineTo(-6,0);c.lineTo(-8,0);c.closePath();c.stroke();c.fill()}
  else if(kind==="dealer"){c.fillStyle="#f2b33d";c.beginPath();c.arc(0,0,7.5,0,TAU);c.stroke();c.fill();c.fillStyle="#0d1a22";c.font="800 9px Barlow,Arial";c.textAlign="center";c.textBaseline="middle";c.fillText("$",0,.5)}
  else if(kind==="event"){c.fillStyle="#fff";c.beginPath();c.arc(0,0,7.5,0,TAU);c.stroke();c.fill();c.fillStyle="#0d1a22";c.beginPath();c.arc(0,0,3.2,0,TAU);c.fill()}
  else if(kind==="radar"){c.fillStyle="#c9ced4";c.fillRect(-4.5,-4.5,9,9);c.strokeRect(-4.5,-4.5,9,9)}
  else if(kind==="landmark"){c.fillStyle="#7fd1c7";c.beginPath();c.moveTo(0,-6.5);c.lineTo(6.5,0);c.lineTo(0,6.5);c.lineTo(-6.5,0);c.closePath();c.stroke();c.fill()}
  // your needs (js/life.js): the Market Kitchen, a bowl; the benches round the fountain, a bench
  else if(kind==="kitchen"){c.fillStyle="#e8846b";c.beginPath();c.arc(0,0,7.5,0,TAU);c.stroke();c.fill();c.fillStyle="#fff";c.beginPath();c.arc(0,-.5,4.6,0,Math.PI);c.closePath();c.fill();c.fillRect(-2.2,3.6,4.4,1.3)}
  else if(kind==="rest"){c.fillStyle="#8fc7e8";c.beginPath();c.arc(0,0,7.5,0,TAU);c.stroke();c.fill();c.fillStyle="#0d1a22";c.fillRect(-4.6,-1.4,9.2,2);c.fillRect(-3.8,.6,1.4,3.2);c.fillRect(2.4,.6,1.4,3.2)}
  // the gym: a dumbbell; a job: a briefcase
  else if(kind==="gym"){c.fillStyle="#a9d25f";c.beginPath();c.arc(0,0,7.5,0,TAU);c.stroke();c.fill();c.fillStyle="#0d1a22";c.fillRect(-3,-.8,6,1.6);for(const x of [-4.8,2.9])c.fillRect(x,-2.9,1.9,5.8)}
  else if(kind==="job"){c.fillStyle="#b9a3e3";c.beginPath();c.arc(0,0,7.5,0,TAU);c.stroke();c.fill();c.fillStyle="#0d1a22";c.fillRect(-5.2,-2.2,10.4,6.2);c.lineWidth=1.2;c.strokeRect(-1.9,-3.7,3.8,1.6);c.fillStyle="#b9a3e3";c.fillRect(-5.2,.3,3.9,.9);c.fillRect(1.3,.3,3.9,.9)}
  // the park: a tree
  else if(kind==="park"){c.fillStyle="#4f9a5f";c.beginPath();c.arc(0,0,7.5,0,TAU);c.stroke();c.fill();c.fillStyle="#fff";c.beginPath();c.arc(0,-1.6,3.5,0,TAU);c.fill();c.fillRect(-.8,1,1.6,3.8)}
  else if(kind==="pier"){c.fillStyle="#46c4b8";c.beginPath();c.arc(0,0,7.5,0,TAU);c.stroke();c.fill();c.fillStyle="#0d1a22";c.beginPath();c.moveTo(-4.8,1);c.lineTo(4.8,1);c.lineTo(3,4.2);c.lineTo(-3,4.2);c.closePath();c.fill();c.beginPath();c.moveTo(0,-4.8);c.lineTo(3.4,.2);c.lineTo(0,.2);c.closePath();c.fill()}
  // a buoy run: a buoy
  else if(kind==="run"){c.fillStyle="#e8846b";c.beginPath();c.arc(0,0,7.5,0,TAU);c.stroke();c.fillStyle="#f4f1ea";c.fill();c.fillStyle="#d23a31";c.beginPath();c.moveTo(0,-5);c.lineTo(3,2);c.lineTo(-3,2);c.closePath();c.fill();c.fillStyle="#0d1a22";c.fillRect(-4.4,2,8.8,1.8)}
  else if(kind==="flag"){c.fillStyle="#f2b33d";c.beginPath();c.moveTo(0,0);c.lineTo(0,-14);c.lineTo(9,-10);c.lineTo(0,-6);c.stroke();c.fill();c.fillRect(-1,-14,2,14)}
  c.restore();
}
function carArrow(c,x,z,h,scale,big){
  c.save();c.translate(x,z);c.rotate(-h+Math.PI);const u=(big?1.2:1)/scale;c.scale(u,u);
  c.fillStyle="#fff";c.strokeStyle="#0d1a22";c.lineWidth=2;
  c.beginPath();c.moveTo(0,-10);c.lineTo(7,8);c.lineTo(0,3);c.lineTo(-7,8);c.closePath();c.fill();c.stroke();c.restore();
}
let miniZoom=2.4;
function drawMini(){
  const P=activePlayer();   // the map follows the walker or the boat when you're out of the car
  const S=MMS,c=mmx,R=S/2,py=R+S*.16;c.setTransform(mmD,0,0,mmD,0,0);c.clearRect(0,0,S,S);
  c.save();c.beginPath();c.arc(R,R,R-1,0,TAU);c.clip();
  c.fillStyle="#163450";c.fillRect(0,0,S,S);
  // zooms out as you go faster: about 250 m ahead when parked, 520 m at full speed
  const want=lerp(2.2,4.6,clamp(kphNow()/260,0,1))*(184/S);miniZoom+=(want-miniZoom)*.04;
  const sc=1/miniZoom,rot=-Math.PI/2-Math.atan2(Math.cos(P.h),Math.sin(P.h));
  c.translate(R,py);c.rotate(rot);c.scale(sc,sc);c.translate(-P.x,-P.z);
  c.globalAlpha=.78;c.imageSmoothingEnabled=true;c.drawImage(mapImg,-MAPX,-MAPX,MAPX*2,MAPX*2);c.globalAlpha=1;
  strokeRoads(c,sc,3);
  const route=ev?ev.R:gpsLine();if(route)drawRoute(c,route,sc,"#f2b33d",5);
  for(const t of TRAFFIC)if(t.c.G.visible&&!t.cop)dotAt(c,t.wx,t.wz,2,"rgba(255,255,255,.6)",sc);
  // the police, on top: blue on patrol, flashing red and blue when they're after you
  for(const t of TRAFFIC)if(t.cop&&t.e&&(t.c.G.visible||t.chase))dotAt(c,t.wx,t.wz,3.4,t.chase?(copClock%.5<.25?"#e2483d":"#3d7bf2"):"#3d7bf2",sc,true);
  if(ev)for(const a of ev.ai)dotAt(c,a.x,a.z,3.6,"#e2483d",sc,true);
  if(typeof JOG!=="undefined"&&JOG.on){const g=jogPoint();drawRoute(c,{pts:QUAY.park.loop},sc,"#f2b33d",2);dotAt(c,g.x,g.z,3.4,"#fff",sc,true)}   // the way round on a jog (js/park.js)
  if(NET.room)netMini(c,sc);   // friends, when playing together
  // first-aid kits within 150 m, as a small green cross
  for(const k of KITS)if(k.back<=0&&Math.hypot(k.x-P.x,k.z-P.z)<150){c.fillStyle="#3fbf6a";const u=3/sc;c.fillRect(k.x-u,k.z-u*3,u*2,u*6);c.fillRect(k.x-u*3,k.z-u,u*6,u*2)}
  const hm=gW(0,-8);
  // icons stay upright: undo the map rotation around each one
  const up=(fn,x,z)=>{c.save();c.translate(x,z);c.rotate(-rot);fn();c.restore()};
  up(()=>icon(c,"home",0,0,sc),hm.x,hm.z);up(()=>icon(c,"dealer",0,0,sc),DEALER_MARK.x,DEALER_MARK.z);
  if(!ev)for(const E of EVENTS)up(()=>icon(c,"event",0,0,sc),E.x,E.z);
  if(typeof seaMini==="function")seaMini(c,sc,up);   // the buoy runs, out in the boat (js/sea.js)
  if(gps.t&&!ev)up(()=>icon(c,"flag",0,0,sc),gps.t.x,gps.t.z);
  c.restore();c.setTransform(mmD,0,0,mmD,0,0);
  // destination beyond the edge: a marker on the rim pointing at it
  const tgt=ev?null:gps.t;
  if(tgt){const dx=tgt.x-P.x,dz=tgt.z-P.z,d=Math.hypot(dx,dz);
    if(d*sc>R-14){const a=Math.atan2(dz,dx)+rot,mx=R+Math.cos(a)*(R-9),my=R+Math.sin(a)*(R-9);c.fillStyle="#f2b33d";c.strokeStyle="#0d1a22";c.lineWidth=1.5;c.beginPath();c.arc(mx,my,5,0,TAU);c.fill();c.stroke()}}
  c.fillStyle="#fff";c.strokeStyle="#0d1a22";c.lineWidth=1.5;
  c.beginPath();c.moveTo(R,py-9);c.lineTo(R+7,py+7);c.lineTo(R,py+2);c.lineTo(R-7,py+7);c.closePath();c.fill();c.stroke();
  const na=rot-Math.PI/2,nx=R+Math.cos(na)*(R-12),ny=R+Math.sin(na)*(R-12);
  c.fillStyle="rgba(13,26,34,.85)";c.beginPath();c.arc(nx,ny,8,0,TAU);c.fill();
  c.fillStyle="#fff";c.font="700 11px Barlow,Arial";c.textAlign="center";c.textBaseline="middle";c.fillText("N",nx,ny+.5);
  c.strokeStyle="rgba(255,255,255,.4)";c.lineWidth=1.5;c.beginPath();c.arc(R,R,R-1,0,TAU);c.stroke();
}

/* ================================================================ FULL MAP (drag to pan, wheel / pinch / buttons to zoom) */
const mapc=$("mapc"),mpx=mapc.getContext("2d");
const MV={z:1,cx:0,cz:0,s:1,ox:0,oy:0};
function mapBase(){const w=innerWidth,h=innerHeight,side=w>700?250:0;return{w,h,side,s0:Math.min((w-side)/(MAPX*1.7),h/(MAPX*1.7)),ox:side+(w-side)/2,oy:h/2}}
// the scale and offsets mapToWorld reads, for the screen as it is now. Set when the map opens as well as on each frame:
// they were only set by the first frame, so a click before it (a slow CI runner's test) landed by the starting scale,
// out at sea (main CI, 5 Dec 2026)
function mapLayout(){const b=mapBase();MV.s=b.s0*MV.z;MV.ox=b.ox;MV.oy=b.oy;return b}
function mapToWorld(sx,sy){return{x:(sx-MV.ox)/MV.s+MV.cx,z:(sy-MV.oy)/MV.s+MV.cz}}
function mapZoomAt(f,sx,sy){const before=mapToWorld(sx,sy);MV.z=clamp(MV.z*f,1,10);const b=mapBase();MV.s=b.s0*MV.z;const after=mapToWorld(sx,sy);MV.cx+=before.x-after.x;MV.cz+=before.z-after.z;clampMap()}
// as far out as the boat can go, not just the island: ME on a boat in the outer water centred the map over a kilometre
// short of it, off screen (Codex's audit)
function clampMap(){const lim=Math.max(MAPX*.95,typeof BOAT_V!=="undefined"?BOAT_V.edge:0);MV.cx=clamp(MV.cx,-lim,lim);MV.cz=clamp(MV.cz,-lim,lim);
  // a zoom or a recentre moves the popup with its marker at once, not a frame later (bug hunt B21)
  mapLayout();mapPopFollow()}
function mapMarkers(){
  const hm=gW(0,-8);
  /** @type {any[]} */
  const list=[{x:hm.x,z:hm.z,name:"Your house",desc:"Change car, paint it, or pick another",kind:"home",act:"home"},{x:DEALER_MARK.x,z:DEALER_MARK.z,name:"Auto Gallery",desc:"Buy, sell and test drive cars",kind:"dealer",act:"dealer"}];
  for(const E of EVENTS)list.push({x:E.x,z:E.z,name:E.name,desc:(E.type==="tt"?"Time trial":"Race")+" · "+(E.route.len/1000).toFixed(1)+" km"+(save.rec[E.id]?" · best "+fmtT(save.rec[E.id]):""),kind:"event",act:"event",E});
  for(const r of RADARS)list.push({x:r.x,z:r.z,name:"Speed radar",desc:save.radar[r.id]?"Record "+save.radar[r.id]+" km/h":"No record yet",kind:"radar"});
  // where your needs are seen to (js/life.js)
  if(QUAY.kitchen)list.push({x:QUAY.kitchen.sx,z:QUAY.kitchen.sz,name:"Market Kitchen",desc:"A free meal · hunger +35",kind:"kitchen"});
  list.push({x:QUAY.fountain[0],z:QUAY.fountain[1],name:"Benches by the fountain",desc:"Sit down to rest · energy up to +15",kind:"rest"});
  if(typeof LIFE2_GYM!=="undefined"&&LIFE2_GYM&&QUAY.gym)list.push({x:QUAY.gym.door.x-3,z:QUAY.gym.door.z,name:"Harbour Iron Gym",desc:"Work out · Fitness, and a faster run",kind:"gym",act:"place"});
  if(typeof PIER!=="undefined")list.push({x:PIER.x0+20,z:0,name:"Harbour Pier",desc:"Walk onto the pier to board the harbour boat",kind:"pier"});
  if(typeof parkMark==="function")list.push(...parkMark());   // Olive Terrace Park (js/park.js)
  if(typeof careerMarks==="function")list.push(...careerMarks());   // the jobs with working hours (js/careers.js)
  if(typeof seaMarks==="function")list.push(...seaMarks());   // the buoy runs (js/sea.js)
  // landmarks show once found (the passport keeps the rest a secret)
  for(const L of LANDMARKS)if(save.found[L.id])list.push({x:L.x,z:L.z,name:L.name,desc:"Landmark · found",kind:"landmark"});
  return list;
}
function drawMap(){
  const d=Math.min(devicePixelRatio,2),b=mapLayout(),s=MV.s;
  if(mapc.width!==Math.round(b.w*d)||mapc.height!==Math.round(b.h*d)){mapc.width=Math.round(b.w*d);mapc.height=Math.round(b.h*d)}
  const c=mpx;c.setTransform(d,0,0,d,0,0);c.fillStyle="#163450";c.fillRect(0,0,b.w,b.h);
  c.save();c.translate(MV.ox,MV.oy);c.scale(s,s);c.translate(-MV.cx,-MV.cz);
  c.imageSmoothingEnabled=true;c.drawImage(mapImg,-MAPX,-MAPX,MAPX*2,MAPX*2);
  strokeRoads(c,s,MV.z>3?3:2);
  const route=ev?ev.R:gpsLine();if(route)drawRoute(c,route,s,"#f2b33d",5);
  c.font=`700 ${12/s}px Barlow,Arial`;c.textAlign="center";c.textBaseline="middle";
  for(const Z of ZONES){const lx=Z.lx??Z.x,lz=Z.lz??Z.z;c.fillStyle="rgba(13,26,34,.6)";const tw=c.measureText(Z.n).width;c.fillRect(lx-tw/2-5/s,lz-26/s,tw+10/s,16/s);c.fillStyle="#fff";c.fillText(Z.n,lx,lz-18/s)}
  for(const m of mapMarkers())icon(c,m.kind,m.x,m.z,s,true);
  if(gps.t)icon(c,"flag",gps.t.x,gps.t.z,s,true);
  if(NET.room)netMap(c,s);
  const player=activePlayer();
  carArrow(c,player.x,player.z,player.h,s,true);
  c.restore();
  // scale bar
  const m=MV.z<2?500:MV.z<5?200:100,px=m*s,x0=16;c.fillStyle="rgba(13,26,34,.8)";c.fillRect(x0,b.h-40,px+20,24);
  c.fillStyle="#fff";c.fillRect(x0+10,b.h-24,px,2);c.font="700 11px Barlow,Arial";c.textAlign="center";c.fillText(m+" m",x0+10+px/2,b.h-31);
  mapPopFollow();
}
function openMapPopup(sx,sy){
  const w=mapToWorld(sx,sy),pop=$("mapPop");
  let best=null,bd=20/MV.s;for(const m of mapMarkers()){const d=Math.hypot(m.x-w.x,m.z-w.z);if(d<bd){bd=d;best=m}}
  pop.innerHTML="";
  if(!best){
    const nr=nearestRoadGlobal(w.x,w.z,true);
    if(nr&&nr.d<40/MV.s+15){if(job){mapPopNote(sx,sy,"The GPS is following your contract. Finish or abandon it to set a waypoint.");return}setGPS(nr.x,nr.z,"Waypoint")}
    pop.classList.add("hide");return;
  }
  const b=document.createElement("b");b.textContent=best.name;const sp=document.createElement("span");sp.textContent=best.desc;pop.append(b,sp);
  if(job){const n=document.createElement("span");n.className="note";n.textContent="The GPS is following your contract.";pop.append(n)}
  else{const g=document.createElement("button");g.className="mbtn pri";g.textContent="SET GPS";g.onclick=()=>{setGPS(best.x,best.z,best.name);pop.classList.add("hide")};pop.append(g)}
  if(best.act&&!ev&&!testDrive&&!job&&!WANTED.lvl){const t=document.createElement("button");t.className="mbtn";t.textContent="TRAVEL THERE";t.onclick=()=>{pop.classList.add("hide");fastTravel(best)};pop.append(t)}
  mapPopShow(sx,sy);
}
// The popup stays with the place it's about (bug hunt B21): it moves with its marker when the map zooms, recentres
// or the window changes size, and goes once the marker is off the screen. And it sits clear of the zoom rail and the
// map's other controls, which it used to cover (B16): of the four corners round the marker, the first that is clear,
// else the one that covers least
let mapPopAt=null,mapPopXY=null;
function mapPopShow(sx,sy){const w=mapToWorld(sx,sy);mapPopAt={x:w.x,z:w.z};mapPopXY=null;$("mapPop").classList.remove("hide");mapPopPlace(sx,sy)}
function mapPopPlace(sx,sy){
  const pop=$("mapPop"),pw=pop.offsetWidth||236,ph=pop.offsetHeight||170,W=innerWidth,H=innerHeight;
  const rs=["mapZoom","mapClose","mapKey","mapSide"].map(id=>document.getElementById(id)).filter(e=>e&&e.offsetParent&&!e.classList.contains("hide")).map(e=>e.getBoundingClientRect()).filter(r=>r.width&&r.height);
  const fit=(x,y)=>/** @type {[number,number]} */([Math.max(8,Math.min(W-pw-8,x)),Math.max(8,Math.min(H-ph-8,y))]);
  const cover=([x,y])=>rs.reduce((a,r)=>a+Math.max(0,Math.min(x+pw,r.right)-Math.max(x,r.left))*Math.max(0,Math.min(y+ph,r.bottom)-Math.max(y,r.top)),0);
  let best=null,bc=Infinity;
  for(const c of [fit(sx+12,sy+12),fit(sx-12-pw,sy+12),fit(sx+12,sy-12-ph),fit(sx-12-pw,sy-12-ph)]){const v=cover(c);if(v<bc){bc=v;best=c}if(!v)break}
  // nowhere clear round the marker (a narrow phone): the free strip beside the zoom rail
  if(bc>0){const z=document.getElementById("mapZoom")?.getBoundingClientRect();if(z&&z.width){const c=fit(z.left-pw-10,sy-ph/2);const v=cover(c);if(v<bc){bc=v;best=c}}}
  pop.style.left=best[0]+"px";pop.style.top=best[1]+"px";mapPopXY=[sx,sy];
}
// called each map frame, after the layout is worked out
function mapPopFollow(){
  const pop=$("mapPop");if(!mapPopAt||pop.classList.contains("hide"))return;
  const sx=MV.ox+(mapPopAt.x-MV.cx)*MV.s,sy=MV.oy+(mapPopAt.z-MV.cz)*MV.s;
  if(sx<0||sy<0||sx>innerWidth||sy>innerHeight){pop.classList.add("hide");return}
  if(!mapPopXY||Math.abs(sx-mapPopXY[0])>.5||Math.abs(sy-mapPopXY[1])>.5)mapPopPlace(sx,sy);
}
function mapPopNote(sx,sy,text){const pop=$("mapPop");pop.innerHTML="";const n=document.createElement("span");n.className="note";n.textContent=text;pop.append(n);
  mapPopShow(sx,sy)}
const mptr=new Map();let mDrag=null,mPinch=null;
// a pinch belongs to two particular fingers (the first two down). Its starting spread and zoom are only ever
// compared with those same two fingers: when one of them lifts and two or more are still down, the pinch starts
// afresh from the fingers now on the glass, so the zoom can't jump by comparing one pair's spread with another's
function pinchStart(){const it=[...mptr.entries()];if(it.length<2){mPinch=null;return}const[[ia,a],[ib,b]]=it;mPinch={ia,ib,d:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)),z:MV.z};mDrag=null}
mapc.addEventListener("pointerdown",e=>{if(e.button!==0)return;try{mapc.setPointerCapture(e.pointerId)}catch(err){}mptr.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(mptr.size===1)mDrag={x:e.clientX,y:e.clientY,cx:MV.cx,cz:MV.cz,moved:0};
  else if(!mPinch)pinchStart()});
mapc.addEventListener("pointermove",e=>{if(!mptr.has(e.pointerId))return;mptr.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(mPinch){const a=mptr.get(mPinch.ia),b=mptr.get(mPinch.ib);if(a&&b){const d=Math.max(8,Math.hypot(a.x-b.x,a.y-b.y));mapZoomAt(mPinch.z*d/mPinch.d/MV.z,(a.x+b.x)/2,(a.y+b.y)/2)}return}
  if(mDrag){const dx=e.clientX-mDrag.x,dy=e.clientY-mDrag.y;mDrag.moved=Math.max(mDrag.moved,Math.hypot(dx,dy));if(mDrag.moved>5){MV.cx=mDrag.cx-dx/MV.s;MV.cz=mDrag.cz-dy/MV.s;clampMap();$("mapPop").classList.add("hide")}}});
const mapUp=e=>{const id=e.pointerId;if(!mptr.delete(id))return;
  if(mDrag&&mDrag.moved<=5&&e.type==="pointerup")openMapPopup(e.clientX,e.clientY);
  if(mPinch){
    // pinch ended with one finger still down: that finger pans from here (marked as moved, so lifting it is not a tap)
    if(mptr.size===1){const[r]=[...mptr.values()];mDrag={x:r.x,y:r.y,cx:MV.cx,cz:MV.cz,moved:6};mPinch=null}
    else if(mptr.size>=2&&(id===mPinch.ia||id===mPinch.ib))pinchStart();
    else if(!mptr.size)mPinch=null;
  }
  if(!mptr.size)mDrag=null};
["pointerup","pointercancel","lostpointercapture"].forEach(type=>mapc.addEventListener(type,mapUp));
mapc.addEventListener("wheel",e=>{e.preventDefault();mapZoomAt(Math.exp(-e.deltaY*.0015),e.clientX,e.clientY)},{passive:false});
$("mapIn").onclick=()=>mapZoomAt(1.6,MV.ox,MV.oy);
$("mapOut").onclick=()=>mapZoomAt(1/1.6,MV.ox,MV.oy);
$("mapMe").onclick=()=>{const player=activePlayer();MV.cx=player.x;MV.cz=player.z;if(MV.z<2.5)MV.z=2.5;clampMap()};
