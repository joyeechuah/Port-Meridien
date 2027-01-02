// Port Meridien: what there is to do in Olive Terrace Park (Life 2 step 5): a timed jog round the gravel loop, picnics,
// alone or with a friend, and the benches, with two small surprises. The place itself is buildOliveTerracePark, js/world.js.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope.
"use strict";
if(window.__gameOff)throw window.__gameOff;

// Released; false here takes it all back (tests: window.__life2Park=false). Nothing is saved: the lap times and what has
// paid out today last for this visit, by the needs' clock (NS.t, js/life.js), on which a day is twelve minutes of play
const LIFE2_PARK=window.__life2Park!==false;
show("lgPark",LIFE2_PARK);
const PARK_DAY=720;
/** @type {{jog:number[],charisma:number[],golden:number[],pebble:number[]}} */
const PARK_GOT={jog:[],charisma:[],golden:[],pebble:[]};
// takes one of today's n of something, if there's one left
const parkLeft=(k,n=1)=>PARK_GOT[k].filter(t=>NS.t-t<PARK_DAY).length<n;
function parkTake(k,n=1){if(!parkLeft(k,n))return false;PARK_GOT[k]=PARK_GOT[k].filter(t=>NS.t-t<PARK_DAY);PARK_GOT[k].push(NS.t);return true}
const parkMark=()=>LIFE2_PARK?[{x:852,z:34,name:"Olive Terrace Park",desc:"Jog a lap, have a picnic, or rest on a bench",kind:"park",act:"place"}]:[];

/* ---------- a jog: once round the loop, either way ---------- */
// From the two posts by the way in: three seconds to get set, then past nine points in order (so there's no short cut
// across the grass) and back over the line. Running brings its own Fitness as always; the lap adds a little, twice a day.
// Leaving the park, a car, a seat, the police or getting hurt ends it, and an unfinished lap costs nothing
const JOG_RULES={set:3,points:10,near:5,reach:2.4,limit:180,brisk:65,xp:6,briskXp:10,perDay:2,energy:8,fun:10,hygiene:10};
const JOG={on:false,set:0,t:0,dir:0,next:1,hp:0,best:0};
const jogSet=()=>JOG.on&&JOG.set>0;
// the point to pass next (the line itself, last of all), before you've chosen a way round the one you're facing
const jogPoint=(k=JOG.next,dir=JOG.dir||1)=>parkLoopAt(JOG_AT+dir*k*parkLoopAt(0).len/JOG_RULES.points);
const jogLeft=()=>{const p=jogPoint();return(JOG_RULES.points-JOG.next)*p.len/JOG_RULES.points+Math.hypot(FOOT.x-p.x,FOOT.z-p.z)};
// why you can't jog just now ("" when you can)
const jogWhy=()=>job||ev||testDrive?"Finish your contract first":needOf("energy")<JOG_RULES.energy?"Too tired to jog":"";
function jogStart(){
  if(!LIFE2_PARK||JOG.on||!FOOT.on||SIT.on||TALK.p||state!=="DRIVE")return false;
  if(WANTED.lvl){wantedBlock();return false}
  const why=jogWhy();if(why){toast("NOT YET",why);return false}
  const s=parkLoopAt(JOG_AT);
  Object.assign(JOG,{on:true,set:JOG_RULES.set,t:0,dir:0,next:1,hp:HEALTH.hp});
  FOOT.v=0;FOOT.x=s.x;FOOT.z=s.z;FOOT.h=Math.cos(FOOT.h-s.h)<-.2?wrapA(s.h+Math.PI):s.h;
  beep(520);jogHud();footPrompt();return true;
}
function jogStop(why=""){
  if(!JOG.on)return;JOG.on=false;JOG.set=0;jogHud();
  if(why)toast("JOG STOPPED",why);
  if(FOOT.on&&state==="DRIVE")footPrompt();
}
function jogDone(){
  const t=JOG.t,brisk=t<=JOG_RULES.brisk,first=!JOG.best,best=first||t<JOG.best,xp=parkTake("jog",JOG_RULES.perDay)?brisk?JOG_RULES.briskXp:JOG_RULES.xp:0;
  if(best)JOG.best=t;jogStop();
  if(xp)skillAward("fitness",xp);needsAdd("energy",-JOG_RULES.energy);needsAdd("fun",JOG_RULES.fun);if(LIFE2_HYGIENE)needsAdd("hygiene",-JOG_RULES.hygiene);
  persist();beep(880);
  toast("LAP "+fmtT(t),[brisk?"Brisk":"",xp?"Fitness +"+xp:"",best?first?"":"your best so far":"best "+fmtT(JOG.best)].filter(Boolean).join(" · ")||"Nicely done","gold");
}
function jogTick(dt){
  if(!FOOT.on||BOAT.on||SIT.on||WANTED.lvl||HEALTH.hp<JOG.hp){jogStop();return}
  if(!inPark(FOOT.x,FOOT.z,8)){jogStop("You left the park");return}
  JOG.hp=HEALTH.hp;
  if(JOG.set>0){const was=Math.ceil(JOG.set);JOG.set=Math.max(0,JOG.set-dt);if(Math.ceil(JOG.set)<was)beep(JOG.set?520:880);jogHud();return}
  if((JOG.t+=dt)>JOG_RULES.limit){jogStop("That was more of a stroll");return}
  const at=p=>Math.hypot(FOOT.x-p.x,FOOT.z-p.z)<JOG_RULES.near;
  if(!JOG.dir)for(const d of [1,-1])if(at(jogPoint(1,d)))JOG.dir=d;
  if(JOG.dir&&JOG.next<JOG_RULES.points){if(at(jogPoint()))JOG.next++}
  else if(JOG.dir){const s=parkLoopAt(JOG_AT);if(at(s)&&((FOOT.x-s.x)*Math.sin(s.h)+(FOOT.z-s.z)*Math.cos(s.h))*JOG.dir>=0){jogDone();return}}
  jogHud();
}
function jogHud(){
  show("jogHud",JOG.on);if(!JOG.on)return;
  $("jogL").textContent=JOG.set>0?"GET SET":"LAP";$("jogT").textContent=JOG.set>0?String(Math.ceil(JOG.set)):fmtT(JOG.t);$("jogLeft").textContent=Math.round(jogLeft())+" m";
}

/* ---------- a picnic ---------- */
// At any of the six tables: you sit, the cloth and basket come out, and fifteen seconds on you've eaten, rested and had
// some fun. From five seconds you can pack up and still have all of it; before that, or if the police come or you're hurt,
// it's off and costs nothing. A friend who's walking with you (js/life.js RIDE) sits down opposite
const PICNIC_RULES={secs:15,pack:5,wait:30,friend:14,alone:45,pair:80,hunger:45,energy:20,fun:15,pairFun:20,social:35,charisma:15};
const PICNIC={on:false,t:0,pair:false,table:/** @type {any} */ (null),side:1};
const picnicFriend=()=>RIDE.p&&RIDE.st==="follow"&&Math.hypot(RIDE.p.x-FOOT.x,RIDE.p.z-FOOT.z)<PICNIC_RULES.friend?RIDE.who:null;
const picnicPrice=()=>picnicFriend()?PICNIC_RULES.pair:PICNIC_RULES.alone;
const picnicWhy=()=>NS.t<NS.mealAt?"You've just eaten":needOf("hunger")>=100?"Not hungry yet":"";
function picnicStart(table){
  if(!LIFE2_PARK||PICNIC.on||!FOOT.on||SIT.on||state!=="DRIVE")return false;
  if(WANTED.lvl){wantedBlock();return false}
  const why=picnicWhy(),price=picnicPrice();if(why){toast("NOT YET",why);return false}
  if(save.cr<price){toast("NOT ENOUGH CREDITS","A picnic is "+price+" CR","bad");return false}
  const pair=!!picnicFriend(),side=FOOT.z>=table.z?1:-1;
  if(!sitDown({x:table.x,z:table.z+side*.74,a:side>0?0:Math.PI,y:table.y,table:true}))return false;
  Object.assign(PICNIC,{on:true,t:0,pair,table,side});picnicSpread();footPrompt();return true;
}
// you're getting up (js/life.js sitEnd): true from a picnic, which is paid for and had if it lasted long enough
function picnicLeave(){
  if(!PICNIC.on)return false;
  const R=PICNIC_RULES,pair=PICNIC.pair&&!!RIDE.p,price=pair?R.pair:R.alone,had=PICNIC.t>=R.pack&&!WANTED.lvl&&HEALTH.hp>=SIT.hp&&save.cr>=price;
  PICNIC.on=false;if(picnicKit)picnicKit.visible=false;
  if(PICNIC.pair&&RIDE.p&&RIDE.st==="follow")[RIDE.p.x,RIDE.p.z]=footClear(PICNIC.table.x,PICNIC.table.z-PICNIC.side*1.75,RIDE.p.y);
  if(!had)return true;
  save.cr-=price;needsAdd("hunger",R.hunger);needsAdd("energy",R.energy);needsAdd("fun",pair?R.pairFun:R.fun);
  if(pair){needsAdd("social",R.social);if(parkTake("charisma"))skillAward("charisma",R.charisma);emote(RIDE.p,"smile",2.2)}
  NS.mealAt=NS.t+R.wait;persist();updateMoney();
  toast(pair?"A PICNIC WITH "+RIDE.who.name.toUpperCase():"A GOOD PICNIC","Hunger +"+R.hunger+" · Energy +"+R.energy+(pair?" · Social +"+R.social:""),"gold");
  return true;
}
// sat down in the park, each frame (js/life.js sitTick): true at a picnic, which has its own rewards
const GOLDEN={b:/** @type {any} */ (null),t:0};
function parkSit(dt){
  if(PICNIC.on){if((PICNIC.t+=dt)>=PICNIC_RULES.secs)sitEnd();return true}
  // golden hour: as the lanterns come on (18:30 to 19:30), ten seconds on a bench here does you good, once a day
  if(!LIFE2_PARK||!SIT.b||!SIT.b.park||save.tod<18.5||save.tod>=19.5)return false;
  if(GOLDEN.b!==SIT.b){GOLDEN.b=SIT.b;GOLDEN.t=0}
  if((GOLDEN.t+=dt)>=10&&parkTake("golden")){needsAdd("energy",15);needsAdd("fun",15);persist();toast("GOLDEN HOUR","The lanterns come on · Energy +15 · Fun +15","gold")}
  return false;
}
const picnicText=()=>PICNIC.t<PICNIC_RULES.pack?"Stop the picnic":"Pack up the picnic";
// seen from the side, both of you and the table between: straight behind you, in the court, stands a column of the
// pergola (js/people.js footCam)
const picnicView=()=>PICNIC.on?.95:0;
// the friend opposite, in place of following you (js/life.js rideTick)
function picnicSeat(p,dt){
  if(!PICNIC.on||!PICNIC.pair)return false;
  const q=PICNIC.table,G=p.m.G;
  p.x=q.x;p.z=q.z-PICNIC.side*.74;p.h=PICNIC.side>0?0:Math.PI;p.y=footGround(q.x,q.z-PICNIC.side*1.8,FOOT.y);p.v=0;RIDE.t=0;RIDE.stuck=0;
  G.visible=true;G.position.set(p.x,q.y+.08-.92*G.scale.x,p.z);G.rotation.set(0,p.h,0);
  for(const l of p.m.legs)l.rotation.x=-1;for(const a of p.m.arms)a.rotation.x=-.62;   // (their legs don't bend at the knee)
  faceBlink(p.m.face,dt);emoteTick(p,dt);return true;
}
// the cloth, the basket and what was in it: made at the first picnic, shown only during one
let picnicKit=/** @type {any} */ (null);
// shapes of several colours as one mesh
function parkToy(list){
  const C=[];for(const [g,hex] of list){const c=new THREE.Color(hex);for(let i=0;i<g.attributes.position.count;i++)C.push(c.r,c.g,c.b)}
  const g=mergeGeos(list.map(l=>l[0]));g.setAttribute("color",new THREE.Float32BufferAttribute(C,3));
  const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true}));m.castShadow=m.receiveShadow=true;scene.add(m);return m;
}
function picnicSpread(){
  if(!picnicKit){
    const at=(g,x,y,z)=>{g.translate(x,y,z);return g},box=(w,h,d,x,y,z)=>at(new THREE.BoxGeometry(w,h,d),x,y,z),can=(a,b,h,x,y,z)=>at(new THREE.CylinderGeometry(a,b,h,14),x,y,z);
    /** @type {[any,number][]} */
    const L=[[box(1.1,.008,.84,0,.004,0),0xf3ecdc]];
    for(const x of [-.44,-.22,0,.22,.44])L.push([box(.07,.004,.84,x,.01,0),0xb8453a]);
    for(const s of [-1,1])L.push([box(.008,.13,.84,s*.55,-.06,0),0xf3ecdc]);
    const loop=new THREE.TorusGeometry(.13,.011,6,14,Math.PI);
    L.push([box(.34,.17,.22,.33,.095,0),0xa9763f],[box(.36,.022,.24,.33,.186,0),0x8a5c2e],[at(loop,.33,.19,0),0x8a5c2e]);
    for(const s of [-1,1])L.push([can(.105,.085,.014,-.12,.019,s*.24),0xfafaf6],[can(.036,.03,.085,.06,.054,s*.3),0x3f8f96],[box(.11,.035,.09,-.12,.043,s*.24),0xd9a860]);
    for(const [x,z,c] of [[-.36,.04,0xc23b2e],[-.3,-.05,0x8fae3c],[-.42,-.06,0xc23b2e]])L.push([at(new THREE.SphereGeometry(.036,10,8),x,.048,z),c]);
    picnicKit=parkToy(L);
  }
  const q=PICNIC.table;picnicKit.position.set(q.x,q.y+.295,q.z);picnicKit.rotation.y=PICNIC.side>0?0:Math.PI;picnicKit.visible=true;
}

/* ---------- a painted pebble, afternoons ---------- */
// From 14:00 to 17:00 someone has left one on a bench, a different one each time, with a few words on the back
const PEBBLE={i:-1,line:-1},PEBBLE_LINES=["Slow down. The sea isn't going anywhere.","I painted this on my lunch break. Now I'm late.","Keep me, or pass me on.",
  "The best bench is the one in the shade.","Whoever finds me: have a good day.","My gran taught me to paint fish. This is a fish.","One lap done. I've earned this seat.","Hello from someone at the market."];
let pebbleM=/** @type {any} */ (null);
function pebbleTick(){
  const on=LIFE2_PARK&&save.tod>=14&&save.tod<17&&parkLeft("pebble");
  if(on===PEBBLE.i>=0)return;
  PEBBLE.i=on?Math.floor(Math.random()*QUAY.park.benches.length):-1;
  if(on&&!pebbleM){
    const stone=new THREE.SphereGeometry(1,14,10),dot=new THREE.SphereGeometry(1,10,8),eye=new THREE.SphereGeometry(1,8,6);
    stone.scale(.075,.034,.055);dot.scale(.046,.02,.032);dot.translate(0,.018,0);eye.scale(.014,.01,.014);eye.translate(.02,.034,0);
    pebbleM=parkToy([[stone,0x2f7f96],[dot,0xf2b33d],[eye,0xfafaf6]]);
  }
  if(pebbleM)pebbleM.visible=on;
  if(on){const b=QUAY.park.benches[PEBBLE.i];pebbleM.position.set(b.x+Math.cos(b.h)*.62,b.y+.03,b.z-Math.sin(b.h)*.62);pebbleM.rotation.y=b.h+.5}
}
function pebbleTake(){
  if(PEBBLE.i<0||!parkTake("pebble"))return false;
  PEBBLE.line=PEBBLE.line<0?Math.floor(Math.random()*PEBBLE_LINES.length):(PEBBLE.line+1)%PEBBLE_LINES.length;
  pebbleTick();needsAdd("fun",8);persist();toast("A PAINTED PEBBLE","“"+PEBBLE_LINES[PEBBLE.line]+"”");footPrompt();return true;
}

/* ---------- people of Old Quay out for a walk ---------- */
// While you're at the park a few of the town's walkers (js/people.js PEDS) stroll its loop, and go back to town once you've
// left. They're the same people, to talk to as ever, so they cost no more models; they come and go only where you can't see
const PARK_PEOPLE={n:isTouch?2:3,near:45,gone:80,every:.5,wait:0};
// the loop as a ring of stretches, like the pavements of js/people.js (apart from them: no one walks here from town).
// nx, nz at each point: outwards, turning gently from one stretch to the next, so a walker to one side of the path
// doesn't skip sideways at each bend
const PARK_RING=/** @type {any[]} */ ([]);
function parkRing(){
  if(PARK_RING.length)return PARK_RING;
  const L=QUAY.park.loop.slice(0,-1),n=L.length,b=QUAY.park.bounds,cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2;
  const nodes=L.map((p,i)=>{const a=L[(i+n-1)%n],c=L[(i+1)%n],l=Math.hypot(c.x-a.x,c.z-a.z)||1,x=(c.z-a.z)/l,z=-(c.x-a.x)/l,s=x*(p.x-cx)+z*(p.z-cz)<0?-1:1;
    return{x:p.x,z:p.z,nx:x*s,nz:z*s,adj:/** @type {any[]} */ ([])}});
  nodes.forEach((a,i)=>{const c=nodes[(i+1)%n],e={a,b:c,cross:false,park:true,len:Math.hypot(c.x-a.x,c.z-a.z),inx:(a.nx+c.nx)/2,inz:(a.nz+c.nz)/2};a.adj.push(e);c.adj.push(e);PARK_RING.push(e)});
  return PARK_RING;
}
// puts someone on the loop from where they stand in the park, drifting back to the path as they walk; false anywhere else.
// Aside turns with the bend (js/people.js pedSpot), so the stretch is the one that puts them exactly where they are, a few
// steps closer at a time, and the nearest such: taking the nearest stretch alone moved them up to half a metre
function parkStroll(p){
  if(!LIFE2_PARK||!inPark(p.x,p.z,2))return false;
  const X=p.x,Z=p.z,q={e:/** @type {any} */ (null),from:null,s:0,o:0,off:p.off};let best=null,bd=1e9;
  for(const e of parkRing()){
    const ux=(e.b.x-e.a.x)/e.len,uz=(e.b.z-e.a.z)/e.len;let x=0,z=0;Object.assign(q,{e,from:e.a,s:e.len/2,o:0});
    for(let i=0;i<12;i++){[x,z]=pedSpot(q);q.s=clamp(q.s+(X-x)*ux+(Z-z)*uz,0,e.len);q.o+=(X-x)*e.inx+(Z-z)*e.inz}
    [x,z]=pedSpot(q);const d=Math.hypot(X-x,Z-z)*50+Math.abs(q.o);if(d<bd){bd=d;best={e,from:e.a,s:q.s,o:q.o}}
  }
  Object.assign(p,best);return true;
}
function parkPeople(dt){
  if((PARK_PEOPLE.wait-=dt)>0)return;PARK_PEOPLE.wait=PARK_PEOPLE.every;
  const me=BOAT.on?BOAT:FOOT.on?FOOT:P,out=PEDS.filter(p=>p.e.park&&p!==RIDE.p);
  if(!inPark(me.x,me.z,PARK_PEOPLE.gone)){for(const p of out)if(p!==TALK.p&&!pedSeen(p,me))pedRespawn(p,me);return}
  if(!inPark(me.x,me.z,PARK_PEOPLE.near)||out.length>=PARK_PEOPLE.n)return;
  const p=PEDS.find(p=>!p.e.park&&p!==RIDE.p&&p!==TALK.p&&!p.mad&&(p.st==="walk"||p.st==="idle")&&!pedSeen(p,me));if(!p)return;
  const ring=parkRing();
  for(let i=0;i<8;i++){
    const e=ring[Math.floor(pedRnd(p)*ring.length)],from=pedRnd(p)<.5?e.a:e.b,x=from.x+from.nx*p.off,z=from.z+from.nz*p.off;
    if(pedSeen({x,z,y:footGround(x,z)},me)||PEDS.some(q=>q.e.park&&Math.hypot(q.x-x,q.z-z)<18))continue;
    Object.assign(p,{e,from,s:0,o:p.off,st:"walk",t:0,v:0,fall:0,out:false,downT:0,hitAt:-9});
    [p.x,p.z]=pedSpot(p);if(p.pool)p.pool.visible=false;return;
  }
}

/* ---------- where you stand, and who's with you ---------- */
// what there is to do where you stand, on foot: the start line, the nearest table or bench, or the pebble on it
function parkTarget(){
  if(!LIFE2_PARK||!inPark(FOOT.x,FOOT.z,3))return null;
  /** @type {{d:number,t:string,a:()=>any}|null} */
  let best=null;const wanted=!!WANTED.lvl,see=(d,reach,t,a)=>{if(d<=reach&&(!best||d<best.d))best=wanted?{d,t:"Lose the police first",a:wantedBlock}:{d,t,a}};
  const s=parkLoopAt(JOG_AT),r=Math.hypot(FOOT.x-s.x,FOOT.z-s.z);
  if(!JOG.on)see(r,JOG_RULES.reach,jogWhy()||"Jog a lap · "+Math.round(s.len)+" m",jogStart);
  else if(JOG.next===1)see(r,JOG_RULES.reach,"Stop the jog",()=>jogStop());
  if(JOG.on)return best;   // (nothing else gets in the way of a lap)
  for(const q of QUAY.park.picnic){const w=picnicFriend();
    see(Math.hypot(Math.max(0,Math.abs(FOOT.x-q.x)-1),Math.max(0,Math.abs(FOOT.z-q.z)-.86)),2,picnicWhy()||(w?"Picnic with "+w.name:"Have a picnic")+" · "+picnicPrice()+" CR",()=>picnicStart(q))}
  QUAY.park.benches.forEach((b,i)=>{const d=Math.hypot(FOOT.x-b.x,FOOT.z-b.z);
    if(i===PEBBLE.i)see(d,2,"Look at the painted pebble",pebbleTake);else see(d,2,"Sit on the bench",()=>sitDown(b))});
  return best;
}
function parkTick(dt){if(!LIFE2_PARK)return;if(JOG.on)jogTick(dt);pebbleTick();parkPeople(dt)}
const parkBeside=(x,z)=>LIFE2_PARK&&inPark(x,z,26);
// asked along in the park, a friend needs no car nearby: they walk with you (js/life.js talkRide)
const parkWalk=()=>LIFE2_PARK&&FOOT.on&&inPark(FOOT.x,FOOT.z,2);
const PARK_YES={grumpy:"Fine. A short walk.",joker:"Only if there's cake."};
// a friend walking with you (js/life.js rideTick) is in no hurry while you're in the park: they used to have enough of
// waiting after a minute and a half
// (on the pier as well: they're coming out in the boat, js/sea.js)
const alongAt=(x,z)=>parkBeside(x,z)||typeof seaBeside==="function"&&seaBeside(x,z);
function parkWait(){if(FOOT.on&&alongAt(FOOT.x,FOOT.z))RIDE.t=Math.min(RIDE.t,RIDE_V.wait-25)}
// getting out of the car beside the park, or by the pier (js/people.js footExit), the friend with you gets out too and comes along; a lift
// you were giving them waits until you're both back in the car. False anywhere else: there they go their own way
function parkAlong(){
  const p=RIDE.p;if(!p||RIDE.st!=="ride"||!alongAt(P.x,P.z))return false;
  const G=p.m.G;if(G.parent!==scene){if(G.parent)G.parent.remove(G);scene.add(G)}
  G.userData.rider=false;for(const l of p.m.legs)l.rotation.x=0;for(const a of p.m.arms)a.rotation.x=0;
  p.h=P.h;[p.x,p.z]=footClear(P.x-Math.cos(P.h)*RIDE_V.door,P.z+Math.sin(P.h)*RIDE_V.door);p.y=footGround(p.x,p.z);
  p.st="follow";p.v=0;Object.assign(RIDE,{st:"follow",t:0,stuck:0});rideHud();return true;
}
