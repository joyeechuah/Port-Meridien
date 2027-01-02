// Port Meridien: what there is to do at sea, step 1: two timed runs between pairs of buoys from the harbour pier, and a
// friend who comes aboard. The boat itself, and how it sails, is in js/people.js.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope.
"use strict";
if(window.__gameOff)throw window.__gameOff;

// Released; false here takes it all back (tests: window.__life2Sea=false). Nothing is saved: a best time lasts until the
// page is loaded again
const LIFE2_SEA=window.__life2Sea!==false;
// (on the pier's line of the map's key: a line more didn't fit a phone held sideways)
show("lgRun",LIFE2_SEA);if(LIFE2_SEA)$("lgPier").textContent="Harbour Pier: boat, buoy runs";

/* ---------- the two courses ---------- */
// Each is a line of points in deep water, clear of the moored boats and inside the lanes the others sail. Every point has a
// pair of buoys square to the way through: red to port, green to starboard. The first pair is the start, the last the finish.
// The pay is about half a road time trial's, metre for metre. Full power all the way with a steady hand just earns gold;
// 85% of it silver, 78% bronze
const SEA_RULES={set:3,hw:7,near:12,slow:3,stray:250,late:2,miss:45,fun:10};
/** @type {{id:string,name:string,gold:number,silver:number,bronze:number,pay:number[],at:number[][],gates:{x:number,z:number,dx:number,dz:number,hw:number}[],len:number}[]} */
const SEA_RUNS=[
  {id:"bay",name:"North Bay Run",gold:43.5,silver:49,bronze:59,pay:[5500,3000,1700],gates:[],len:0,
    at:[[1290,-30],[1305,-100],[1290,-165],[1240,-245],[1150,-275],[1090,-235],[1110,-170],[1180,-130],[1205,-80],[1262,-40]]},
  {id:"cape",name:"Cape Run",gold:87,silver:99,bronze:118,pay:[11000,6200,3500],gates:[],len:0,
    at:[[1300,25],[1335,100],[1325,185],[1350,270],[1335,350],[1275,415],[1195,460],[1150,530],[1165,600],[1225,575],[1285,500],[1350,420],[1405,325],[1440,220],[1420,110],[1340,35]]}];
for(const R of SEA_RUNS){
  R.gates=R.at.map(([x,z],i)=>{const a=R.at[i-1]||R.at[i],b=R.at[i+1]||R.at[i],L=Math.hypot(b[0]-a[0],b[1]-a[1]);return{x,z,dx:(b[0]-a[0])/L,dz:(b[1]-a[1])/L,hw:SEA_RULES.hw}});
  for(let i=1;i<R.at.length;i++)R.len+=Math.hypot(R.at[i][0]-R.at[i-1][0],R.at[i][1]-R.at[i-1][1]);
}
const seaMarks=()=>LIFE2_SEA?SEA_RUNS.map(R=>({x:R.at[0][0],z:R.at[0][1],name:R.name,desc:"Buoy run · "+Math.round(R.len/10)*10+" m · by the harbour boat, from the pier",kind:"run"})):[];

/* ---------- a run ---------- */
// Slow down between the first two buoys and you're offered it: three seconds to get set, then through every pair in turn.
// One passed on the wrong side has to be gone back for. Leaving the boat, the police, wandering off or taking twice the
// bronze time ends it, and an unfinished run costs nothing
const RUN={on:false,run:/** @type {any} */ (null),set:0,t:0,next:1,px:/** @type {number|null} */ (null),pz:0,miss:0,last:0,medal:3,best:/** @type {Object<string,number>} */ ({})};
const runSet=()=>RUN.on&&RUN.set>0;
function seaTarget(){
  if(!LIFE2_SEA||RUN.on||Math.abs(BOAT.v)>SEA_RULES.slow)return null;
  const R=SEA_RUNS.find(R=>Math.hypot(BOAT.x-R.at[0][0],BOAT.z-R.at[0][1])<SEA_RULES.near);
  return R?{t:"Start the "+R.name,a:()=>runStart(R)}:null;
}
function runStart(R){
  if(!LIFE2_SEA||RUN.on||!BOAT.on||state!=="DRIVE")return false;
  if(WANTED.lvl){wantedBlock();return false}
  if(job||ev||testDrive){toast("NOT YET","Finish your contract first");return false}
  const g=R.gates[0];
  Object.assign(RUN,{on:true,run:R,set:SEA_RULES.set,t:0,next:1,px:null,miss:0});
  Object.assign(BOAT,{x:g.x,z:g.z,h:Math.atan2(g.dx,g.dz),v:0,steer:0});
  beep(520);runHud();return true;
}
function runStop(why=""){
  if(!RUN.on)return;RUN.on=false;RUN.set=0;runHud();
  if(why)toast("RUN STOPPED",why);
}
function runDone(){
  const R=RUN.run,t=RUN.t,m=medalOf(t,R),had=RUN.best[R.id],best=had===undefined||t<had,pay=R.pay[m]||0;
  RUN.last=t;RUN.medal=m;if(best)RUN.best[R.id]=t;
  runStop();needsAdd("fun",SEA_RULES.fun);if(!m)feel("confident","Gold on the "+R.name);
  toast(["GOLD","SILVER","BRONZE","NO MEDAL"][m]+" · "+fmtT(t),[pay?"+"+fmtCr(pay)+" CR":"",m?"gold is "+fmtT(R.gold):"",had===undefined?"":best?"your best so far":"best "+fmtT(RUN.best[R.id])].filter(Boolean).join(" · "),m<3?"gold":"");
  if(m<2&&RIDE.st==="boat")rideSay(SEA_LINES[RIDE.who.trait].medal,"laugh");
  if(pay)earn(pay);else persist();
}
// after the boat has moved (js/people.js boatUpdate), so the time and the place belong together
function runTick(dt){
  if(!RUN.on)return;
  const S=SEA_RULES,R=RUN.run,x=BOAT.x,z=BOAT.z,g=R.gates[RUN.next],px=RUN.px,pz=RUN.pz;
  if(WANTED.lvl){runStop();return}
  if(RUN.set>0){const was=Math.ceil(RUN.set);RUN.set=Math.max(0,RUN.set-dt);if(Math.ceil(RUN.set)<was)beep(RUN.set?520:880);RUN.px=x;RUN.pz=z;runHud();return}
  RUN.t+=dt;RUN.miss-=dt;RUN.px=x;RUN.pz=z;
  if(px!==null){
    if(crossedGate(g,px,pz,x,z)){
      if(RUN.next===R.gates.length-1){RUN.t-=dt*(1-crossAt(g,px,pz,x,z));runDone();return}
      RUN.next++;RUN.miss=0;beep(700);
    }else if(RUN.miss<=0&&crossedGate({...g,hw:S.miss},px,pz,x,z)){RUN.miss=5;toast("MISSED BUOYS","Go back between the red and the green","bad")}
  }
  const n=R.gates[RUN.next];
  if(Math.hypot(n.x-x,n.z-z)>S.stray){runStop("You left the course");return}
  if(RUN.t>R.bronze*S.late){runStop("Out of time");return}
  runHud();
}
// how far is still to go: to the next pair, then along the course
const runLeft=()=>{const G=RUN.run.gates;let d=Math.hypot(G[RUN.next].x-BOAT.x,G[RUN.next].z-BOAT.z);for(let i=RUN.next+1;i<G.length;i++)d+=Math.hypot(G[i].x-G[i-1].x,G[i].z-G[i-1].z);return d};
// (the jog's two boxes, js/park.js: you're never doing both)
function runHud(){
  show("jogHud",RUN.on);if(!RUN.on)return;
  $("jogL").textContent=RUN.set>0?"GET SET":"BUOYS "+RUN.next+"/"+(RUN.run.gates.length-1);$("jogT").textContent=RUN.set>0?String(Math.ceil(RUN.set)):fmtT(RUN.t);$("jogLeft").textContent=Math.round(runLeft())+" m";
}
// on the small map (js/play.js drawMini): the way still to go, or where the runs start while you're out in the boat
function seaMini(c,sc,up){
  if(!LIFE2_SEA||!BOAT.on)return;
  if(!RUN.on){for(const R of SEA_RUNS)up(()=>icon(c,"run",0,0,sc),R.at[0][0],R.at[0][1]);return}
  const G=RUN.run.gates.slice(RUN.next);
  drawRoute(c,{pts:[BOAT,...G]},sc,"#f2b33d",2);dotAt(c,G[0].x,G[0].z,3.4,"#fff",sc,true);
}

/* ---------- the buoys ---------- */
// A red can and a green cone, each drawn as many times as needed in one call, and a band of light between the pair to make
// for next: three draw calls in all. Only the two starts are out until a run begins, and none of it is drawn from the town
const SEA={can:/** @type {any} */ (null),cone:/** @type {any} */ (null),next:/** @type {any} */ (null),see:420,o:new THREE.Object3D()};
function buildBuoys(){
  const cyl=(a,b,h,y,c)=>({g:new THREE.CylinderGeometry(a,b,h,12),m:mat(0,y,0),c}),most=Math.max(...SEA_RUNS.map(R=>R.gates.length))+1,
    // the float, the body with a pale band round it, and what tells the two apart from a distance: a can or a cone on top
    shape=(c,pale,top)=>merge([cyl(.86,.92,.5,0,0x2b3136),cyl(.44,.62,1.3,.9,c),cyl(.405,.44,.3,1.68,pale),cyl(.36,.405,.3,1.98,c),cyl(.05,.05,.3,2.25,0x2b3136),top]),
    make=(geo,glow)=>{const o=new THREE.InstancedMesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,emissive:glow,emissiveIntensity:0}),most);o.frustumCulled=false;o.visible=false;scene.add(o);return o};
  SEA.can=make(shape(0xd23a31,0xf0d9d2,cyl(.27,.27,.5,2.6,0xd23a31)),0xd23a31);
  SEA.cone=make(shape(0x1f9a57,0xd3ecdc,cyl(.01,.36,.62,2.66,0x1f9a57)),0x1f9a57);
  // the light: a low band from buoy to buoy and a tall thin beam at each, fading out upwards
  const p=[],col=[],idx=[],W=SEA_RULES.hw+1,quad=(x0,z0,x1,z1,h,a)=>{const n=p.length/3;p.push(x0,.15,z0,x1,.15,z1,x1,h,z1,x0,h,z0);for(const k of[a,a,0,0])col.push(1,1,1,k);idx.push(n,n+1,n+2,n,n+2,n+3)};
  quad(-W,0,W,0,2.2,.75);for(const s of[-W,W]){quad(s-.35,0,s+.35,0,13,.85);quad(s,-.35,s,.35,13,.85)}
  const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(p,3));geo.setAttribute("color",new THREE.Float32BufferAttribute(col,4));geo.setIndex(idx);
  SEA.next=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide}));SEA.next.renderOrder=11;SEA.next.visible=false;scene.add(SEA.next);
}
// every frame, with the sea (js/world.js updateSea): out on the pier you see them too
function buoyDraw(){
  if(!LIFE2_SEA)return;
  const on=RUN.on||Math.hypot(camera.position.x-PIER.x1,camera.position.z)<SEA.see;
  if(on&&!SEA.can)buildBuoys();if(!SEA.can)return;
  SEA.can.visible=SEA.cone.visible=on;SEA.next.visible=RUN.on;if(!on)return;
  const G=[...SEA_RUNS.filter(R=>!RUN.on||R!==RUN.run).map(R=>R.gates[0]),...(RUN.on?RUN.run.gates:[])],W=SEA_RULES.hw+1,o=SEA.o;
  G.forEach((g,i)=>{for(const s of[-1,1]){
    const k=i*2+s;o.position.set(g.x-g.dz*W*s,Math.sin(seaT*.9+k)*.07,g.z+g.dx*W*s);o.rotation.set(Math.sin(seaT*.8+k*1.7)*.07,k,Math.sin(seaT*.7+k*2.3)*.07);o.updateMatrix();(s<0?SEA.can:SEA.cone).setMatrixAt(i,o.matrix)}});
  for(const b of[SEA.can,SEA.cone]){b.count=G.length;b.instanceMatrix.needsUpdate=true;b.material.emissiveIntensity=night*.55}
  if(RUN.on){const g=RUN.run.gates[RUN.next];SEA.next.position.set(g.x,0,g.z);SEA.next.rotation.y=Math.atan2(g.dx,g.dz);SEA.next.material.color.setHex(RUN.next===RUN.run.gates.length-1?0xffffff:0xffc247)}
}

/* ---------- a friend aboard ---------- */
// A friend walking with you (js/life.js RIDE) boards when you do, sits beside you, and steps off with you. The company is
// worth what a drive together is. Parked by the pier, a friend in the car gets out and comes along too (js/park.js parkAlong)
const SEA_LINES={
  cheerful:{yes:"A boat! I've got the best seat.",chat:["Look how small the town is from here.","Smell that sea air!"],medal:"Yes! Do it again!"},
  grumpy:{yes:"If I get wet, you're paying.",chat:["It's colder out here.","Fine. The view isn't bad."],medal:"Hm. Not bad at all."},
  joker:{yes:"Permission to come aboard?",chat:["I'd tell you a joke about the sea, but it's too deep.","Which way to the pirates?"],medal:"Three cheers for the captain!"},
  chatty:{yes:"Ooh, my uncle had a boat just like this.",chat:["He sank it, mind you.","You can see my window from here. Well, nearly."],medal:"Wait until I tell everyone!"},
  shy:{yes:"Is it deep? Okay... I'll hold on.",chat:["It's so quiet out here.","I like this better than the road."],medal:"That was... really good."},
  busy:{yes:"Ten minutes, no more.",chat:["No signal out here. Bliss.","I should do this more often."],medal:"Quick. I like it."}
};
// what anyone would remark on: another boat within 14 m at speed, the sun going down, and ten seconds adrift
const SEA_SIGHTS={
  close:["Too close! My heart just skipped a beat.","Whoa! We nearly painted their hull!"],
  sunset:["Look at that gold on the water. Worth the trip.","The harbour lights are coming on. Best view there is."],
  drift:["Quiet out here, isn't it? Just the waves.","Good spot to drift. Mind if we stay a minute?"]};
const SIGHT={close:-99,sunset:false,still:0,n:0};
function seaSight(dt){
  const v=Math.abs(BOAT.v),say=(k,kind)=>{RIDE.chat=Math.max(RIDE.chat,12);rideSay(SEA_SIGHTS[k][SIGHT.n++%2],kind)};
  if(v>3)SIGHT.still=0;
  if(v>8&&RIDE.t-SIGHT.close>40&&BOATS.some(b=>Math.hypot(b.x-BOAT.x,b.z-BOAT.z)<14)){SIGHT.close=RIDE.t;say("close","frown");return}
  if(RUN.on)return;
  if(!SIGHT.sunset&&save.tod>=18.5&&save.tod<19.5){SIGHT.sunset=true;say("sunset","smile");return}
  const was=SIGHT.still;if(v<1&&!boatLandSpot())SIGHT.still+=dt;if(was<10&&SIGHT.still>=10)say("drift","smile");
}
// beside you: on the same bench in the plain boat, in the other front seat of the modelled one (js/people.js BOAT_HELM)
const SEA_SEAT={plain:{x:.5,y:BOAT_PROC_BENCH_TOP,z:BOAT_HELM_PROC.z},model:{x:.45,y:BOAT_CUSHION_TOP,z:BOAT_HELM_SKIN.z}};
const seaBeside=(x,z)=>LIFE2_SEA&&x>PIER.x0-70&&x<PIER.x1+6&&Math.abs(z)<45;
// each frame (js/life.js rideTick): true while they're at sea with you
function seaRide(p,dt){
  if(!LIFE2_SEA||!BOAT.on)return false;
  const L=SEA_LINES[RIDE.who.trait];
  if(RIDE.st==="follow"){Object.assign(RIDE,{st:"boat",t:0,stuck:0,chat:12});Object.assign(SIGHT,{close:-99,sunset:false,still:0});p.v=0;rideSay(L.yes,"smile");rideHud()}
  if(RIDE.st!=="boat")return false;
  faceBlink(p.m.face,dt);emoteTick(p,dt);rideCompany(dt);seaSight(dt);
  if(!RUN.on&&(RIDE.chat-=dt)<=0){RIDE.chat=RIDE_V.chat[0]+Math.random()*(RIDE_V.chat[1]-RIDE_V.chat[0]);rideSay(L.chat[Math.floor(RIDE.t/7)%L.chat.length])}
  return true;
}
// in their seat, as the boat moves (js/people.js boatPlace)
function seaSeat(){
  if(RIDE.st!=="boat"||!BOAT.on)return;
  const p=RIDE.p,G=p.m.G,q=BOAT.skin?SEA_SEAT.model:SEA_SEAT.plain;
  BOAT.m.updateMatrix();G.position.set(q.x,q.y-.84*G.scale.x,q.z).applyMatrix4(BOAT.m.matrix);G.quaternion.copy(BOAT.m.quaternion);G.visible=true;
  for(const l of p.m.legs)l.rotation.x=-1;for(const a of p.m.arms)a.rotation.x=-.5;
  p.x=G.position.x;p.y=G.position.y;p.z=G.position.z;p.h=BOAT.h;
}
// off the boat: beside you on the pier, or on it by themselves if you've been taken home, and walking with you again
function seaAshore(){
  if(RIDE.st!=="boat")return;
  const p=RIDE.p,G=p.m.G,x=FOOT.on?FOOT.x+(FOOT.x>PIER.x1-3?-1.3:1.3):PIER.x0+6,z=FOOT.on?FOOT.z:0;
  for(const l of p.m.legs)l.rotation.x=0;for(const a of p.m.arms)a.rotation.x=0;
  [p.x,p.z]=footClear(x,z,PIER.y);p.y=PIER.y;p.h=FOOT.on?FOOT.h:-Math.PI/2;p.v=0;G.position.set(p.x,p.y,p.z);G.rotation.set(0,p.h,0);
  Object.assign(RIDE,{st:"follow",t:0,stuck:0});rideHud();
}
