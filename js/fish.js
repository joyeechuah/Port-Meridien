// Port Meridien: what there is to do at sea, step 2: fishing, from the end of the harbour pier or from the boat, and the
// dolphins that sometimes come alongside. Step 1, the buoy runs and a friend aboard, is in js/sea.js.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope.
"use strict";
if(window.__gameOff)throw window.__gameOff;

// Released; false here takes it all back (tests: window.__life2Fish=false). Nothing is saved: the bucket lasts until the
// page is loaded again
const LIFE2_FISH=LIFE2_SEA&&window.__life2Fish!==false;

/* ---------- what bites, where and when ---------- */
// Times in seconds. A cast costs energy whether or not anything comes of it, and that is what ends a day's fishing.
// Landing a fish: holding tightens the line by `up` a second and letting go eases it by `down`, and the fish pulls as
// well. While the line is inside the band it comes in; at 1 the line snaps, and after `slack` seconds at 0 it's off the hook
const FISH_RULES={cast:1,wait:[9,16],bite:2.5,energy:3,fun:4,bucket:6,up:.55,down:.5,slack:1.5,away:8,still:.5};
const FISH_HARD=[{band:[.25,.85],secs:5,tug:.1},{band:[.32,.8],secs:6.5,tug:.2},{band:[.38,.77],secs:8,tug:.3}];
// pay: what the crate on the pier gives; eat: Hunger. at: the grounds, when: the parts of the day, w: how common, hard: which
// of the above
/** @type {{id:string,name:string,pay:number,eat:number,hard:number,w:number,at:string[],when:string[]}[]} */
const FISH_KINDS=[
  {id:"sprat",name:"Quay Sprat",pay:25,eat:10,hard:0,w:5,at:["shore","bay"],when:["dawn","day","dusk","night"]},
  {id:"mackerel",name:"Silver Mackerel",pay:45,eat:16,hard:0,w:4,at:["bay","open","rock"],when:["dawn","day","dusk"]},
  {id:"plaice",name:"Spotted Plaice",pay:55,eat:18,hard:0,w:4,at:["shore","bay"],when:["day"]},
  {id:"bream",name:"Harbour Bream",pay:70,eat:22,hard:1,w:3,at:["shore","bay"],when:["dawn","dusk"]},
  {id:"gurnard",name:"Copper Gurnard",pay:90,eat:24,hard:1,w:3,at:["open","rock"],when:["day"]},
  {id:"bass",name:"Sea Bass",pay:115,eat:28,hard:2,w:2,at:["shore","bay","open","rock"],when:["dusk","night"]},
  {id:"squid",name:"Lantern Squid",pay:135,eat:30,hard:2,w:3,at:["open","rock"],when:["dawn","night"]},
  {id:"kingfish",name:"Sentinel Kingfish",pay:170,eat:35,hard:2,w:3,at:["rock"],when:["dawn","day","dusk","night"]},
  {id:"boot",name:"Soggy Left Wellington",pay:5,eat:0,hard:0,w:.8,at:["shore","bay","open","rock"],when:["dawn","day","dusk","night"]}];
const SEA_ROCK={x:0,z:0};   // (found once the islets are built: buildFishing)
// the grounds: round Sentinel Rock, the shelving water near the shore, the bay beyond it, and the open sea (about 450 m
// out from the pier)
const fishPlace=(x,z)=>Math.hypot(x-SEA_ROCK.x,z-SEA_ROCK.z)<220?"rock":meshH(x,z)>-9?"shore":Math.hypot(x,z)<1700?"bay":"open";
const fishTime=h=>h>=5&&h<8?"dawn":h>=8&&h<17.5?"day":h>=17.5&&h<20.5?"dusk":"night";
const fishAbout=(place,h)=>FISH_KINDS.filter(f=>f.at.includes(place)&&f.when.includes(fishTime(h)));
function fishPick(place,h,r=Math.random()){const L=fishAbout(place,h);let k=r*L.reduce((s,f)=>s+f.w,0);return L.find(f=>(k-=f.w)<0)||L[0]}

/* ---------- a cast ---------- */
// st: ready, wait (the float is out), bite (it's under: strike), reel (on the line) or caught (keep it, eat it or let it
// go). pull is how tight the line is and land how far in the fish has come, both from 0 to 1
const FISH={on:false,st:"ready",t:0,boat:false,fish:/** @type {any} */ (null),dip:0,nib:0,pull:0,land:0,slack:0,held:false,by:"",auto:false,hp:0,seed:0,msg:"",label:"",
  x:0,z:0,fx:0,fz:0,bucket:/** @type {any[]} */ ([]),
  rod:/** @type {any} */ (null),float:/** @type {any} */ (null),prize:/** @type {any} */ (null),crate:/** @type {any} */ (null)};
// where you stand at the end of the pier, clear of the mast, and the crate a few steps back that buys the catch
const FISH_SPOT={x:PIER.x1-1.3,z:2.2},FISH_CRATE={x:PIER.x1-8.5,z:PIER.z1-1.1};
const fishBand=()=>FISH_HARD[FISH.fish.hard].band;
const fishWorth=()=>FISH.bucket.reduce((s,f)=>s+f.pay,0);
// the float lands 8 m out: ahead and a little to the right, so neither you nor the bow is in the way of it
function fishOut(){const b=BOAT.on,h=(b?BOAT.h:Math.PI/2)-(b?.5:.28),x=b?BOAT.x:FISH_SPOT.x,z=b?BOAT.z:FISH_SPOT.z,d=b?9:8;return[x+Math.sin(h)*d,z+Math.cos(h)*d]}
// what can be done about fish from here, for the prompt: on foot with how far off it is (js/people.js footTarget)
function fishTarget(){
  if(!LIFE2_FISH||FISH.on)return null;
  if(BOAT.on){if(Math.abs(BOAT.v)>FISH_RULES.still||RUN.on||boatLandSpot()||seaTarget())return null;const[x,z]=fishOut();return meshH(x,z)<-1?{t:"Fish here",a:fishStart}:null}
  if(!onPier(FOOT.x,FOOT.z))return null;
  const d=Math.hypot(FOOT.x-FISH_SPOT.x,FOOT.z-FISH_SPOT.z),c=Math.hypot(FOOT.x-FISH_CRATE.x,FOOT.z-FISH_CRATE.z);
  if(FISH.bucket.length&&c<=FOOT_V.reach&&c<d)return{d:c,t:"Sell your catch · "+fmtCr(fishWorth())+" CR",a:fishSell};
  return d<=FOOT_V.reach?WANTED.lvl?{d,t:"Lose the police first",a:wantedBlock}:{d,t:"Fish from the pier",a:fishStart}:null;
}
function fishStart(){
  if(!LIFE2_FISH||FISH.on||state!=="DRIVE"||TALK.p||SIT.on)return false;
  if(WANTED.lvl){wantedBlock();return false}
  if(!fishTarget())return false;
  if(BOAT.on)BOAT.v=0;else{Object.assign(FOOT,{x:FISH_SPOT.x,z:FISH_SPOT.z,h:Math.PI/2,v:0});if(FOOT_TOUCH.stick)footTouchReset()}
  Object.assign(FISH,{on:true,st:"ready",t:0,boat:BOAT.on,x:BOAT.on?BOAT.x:FOOT.x,z:BOAT.on?BOAT.z:FOOT.z,held:false,auto:false,hp:HEALTH.hp,msg:"Cast when you’re ready.",label:""});
  if(GUN.m)GUN.m.visible=false;
  document.body.classList.add("fishing");show("fish",true);promptAct=null;show("prompt",false);fishRender();return true;
}
// the rod away. A fish you hadn't decided about goes in the bucket, if there's room
function fishStop(){
  if(!FISH.on)return;
  if(FISH.st==="caught"&&FISH.bucket.length<FISH_RULES.bucket)FISH.bucket.push(FISH.fish);
  Object.assign(FISH,{on:false,st:"ready",held:false,auto:false});
  for(const o of[FISH.rod,FISH.float,FISH.prize])if(o)o.visible=false;
  document.body.classList.remove("fishing");show("fish",false);
}
function fishNext(st,msg){Object.assign(FISH,{st,t:0,msg,held:false,auto:false});fishRender()}
// the one thing there is to do next
function fishPress(){
  if(!FISH.on)return;const R=FISH_RULES;
  if(FISH.st==="ready"){
    if(NEEDS.energy<R.energy){fishNext("ready","Too tired to cast. Rest first.");return}
    needsAdd("energy",-R.energy);[FISH.fx,FISH.fz]=fishOut();
    Object.assign(FISH,{fish:fishPick(fishPlace(FISH.fx,FISH.fz),save.tod),dip:R.cast+R.wait[0]+Math.random()*(R.wait[1]-R.wait[0]),nib:R.cast+2+Math.random()*4,pull:.3,land:0,slack:0,seed:Math.random()*6});
    playSplash(.25);fishNext("wait","Watch the float.");
  }else if(FISH.st==="wait")fishNext("ready","Too soon. Strike when the float goes under.");
  else if(FISH.st==="bite")fishNext("reel","Hold to reel in. Let go when the line turns red.");
  else if(FISH.st==="caught"&&FISH.bucket.length<R.bucket){FISH.bucket.push(FISH.fish);fishNext("ready",FISH.bucket.length<R.bucket?"In the bucket. The crate on the pier buys them.":"That’s a full bucket. Sell it at the crate on the pier.")}
}
function fishHold(on){FISH.held=!!on&&FISH.on&&FISH.st==="reel"}
function fishEat(){if(!FISH.on||FISH.st!=="caught"||!FISH.fish.eat)return;needsAdd("hunger",FISH.fish.eat);beep(660);fishNext("ready","Delicious. Hunger +"+FISH.fish.eat+".")}
function fishLetGo(){if(!FISH.on||FISH.st!=="caught")return;playSplash(.3);fishNext("ready",FISH.fish.eat?"Off it swims.":"Back where it came from.")}
function fishSell(){
  const n=FISH.bucket.length,cr=fishWorth();if(!n||FISH.on)return false;
  FISH.bucket=[];toast("CATCH SOLD","+"+fmtCr(cr)+" CR · "+n+(n===1?" item":" items"),"gold");earn(cr);return true;
}
// each step of play, after you or the boat have moved (js/people.js footUpdate and boatUpdate)
function fishTick(dt){
  if(!FISH.on)return;const R=FISH_RULES,f=FISH.fish;
  if(WANTED.lvl||HEALTH.hp<FISH.hp||FISH.boat!==BOAT.on||!BOAT.on&&!FOOT.on||Math.hypot((BOAT.on?BOAT:FOOT).x-FISH.x,(BOAT.on?BOAT:FOOT).z-FISH.z)>1.5){fishStop();return}
  FISH.t+=dt;FISH.hp=HEALTH.hp;
  if(FISH.st==="wait"&&FISH.t>=FISH.dip){playSplash(.5);beep(880);fishNext("bite","It’s under. Strike!")}
  else if(FISH.st==="bite"&&FISH.t>R.bite)fishNext("ready","It got away. Strike while the float is under.");
  else if(FISH.st==="reel"){
    const H=FISH_HARD[f.hard],[lo,hi]=H.band,q=FISH.t+FISH.seed;
    if(FISH.auto)FISH.held=FISH.pull<(lo+hi)/2;
    FISH.pull=Math.max(0,FISH.pull+(FISH.held?R.up:-R.down)*dt+H.tug*(Math.sin(q*2.1)+.6*Math.sin(q*3.7))/1.6*dt);
    FISH.land=clamp(FISH.land+(FISH.pull>=lo&&FISH.pull<=hi?1/H.secs:-.06)*dt,0,1);FISH.slack=FISH.pull>0?0:FISH.slack+dt;
    if(FISH.land>=1){
      needsAdd("fun",R.fun);beep(990);playSplash(.6);
      fishNext("caught",FISH.bucket.length>=R.bucket?"Your bucket is full. Eat it or let it go.":f.eat?"Worth "+f.pay+" CR, or "+f.eat+" Hunger if you eat it.":"Worth "+f.pay+" CR. Somebody has a wet foot.");
      if(f.hard>1&&RIDE.st==="boat")rideSay(SEA_LINES[RIDE.who.trait].medal,"laugh");
    }else if(FISH.pull>=1){beep(180);fishNext("ready","The line snapped. Let go when it turns red.")}
    else if(FISH.slack>=R.slack)fishNext("ready","It slipped the hook. Hold to keep the line tight.");
  }
  fishRender();
}

/* ---------- the panel ---------- */
const FISH_GO={ready:"Cast line",wait:"Wait for the dip",bite:"Strike!",reel:"Hold to reel",caught:"Keep it"};
function fishRender(){
  if(!FISH.on)return;const st=FISH.st,f=FISH.fish,full=FISH.bucket.length>=FISH_RULES.bucket;
  if(st==="reel"){
    const[lo,hi]=fishBand();$("fishPull").style.left=clamp(FISH.pull,0,1)*100+"%";$("fishLand").style.width=FISH.land*100+"%";
    $("fish").classList.toggle("tight",FISH.pull>hi);$("fish").classList.toggle("loose",FISH.pull<lo);$("fish").classList.toggle("held",FISH.held);
  }
  const key=[st,FISH.msg,FISH.bucket.length,f&&f.id].join("|");if(key===FISH.label)return;FISH.label=key;
  $("fish").className=st;
  if(st==="reel"){const[lo,hi]=fishBand();$("fishOk").style.left=lo*100+"%";$("fishOk").style.right=(1-hi)*100+"%"}
  $("fishName").textContent=st==="caught"?f.name:st==="reel"?"Something’s on the line":st==="bite"?"A bite!":"Fishing";
  $("fishBucket").textContent=FISH.bucket.length?"Bucket "+FISH.bucket.length+"/"+FISH_RULES.bucket+" · "+fmtCr(fishWorth())+" CR":"";
  $("fishMsg").textContent=FISH.msg;$("fishGoTxt").textContent=FISH_GO[st];$("fishGo").disabled=st==="caught"&&full;
  show("fishBars",st==="reel");show("fishEat",st==="caught"&&f.eat>0);show("fishFree",st==="caught");show("fishEnd",st!=="reel"&&st!=="caught");
}
// pressed for real: a press that strikes goes on holding
function fishDown(by){fishPress();if(FISH.st==="reel"){FISH.held=true;FISH.by=by}}
function fishUp(by){if(FISH.held&&FISH.by===by)FISH.held=false}
// its keys (js/screens.js): E, Enter or Space does the next thing, 2 eats, 3 lets go, Escape packs up
function fishKey(e,k){
  if(!FISH.on||state!=="DRIVE"||e.ctrlKey||e.altKey||e.metaKey)return false;
  if(k==="e"||k==="enter"||k===" "){
    if(k!=="e"&&kbFocusedButton()&&document.activeElement!==$("fishGo"))return false;   // another button, reached with Tab
    e.preventDefault();if(!e.repeat)fishDown("key");return true}
  if(k==="escape"){e.preventDefault();if(!e.repeat)fishStop();return true}
  if(FISH.st==="caught"&&(k==="2"||k==="3")){if(k==="2")fishEat();else fishLetGo();return true}
  return false;
}
// and a controller's (js/cars.js): A or X does the next thing, B packs up, the D-pad chooses what to do with a catch
function fishPad(hit,down){
  if(hit(1)){fishStop();return}
  if(hit(9)){pauseOn();return}
  const at=/** @type {any} */ (document.activeElement);
  if(FISH.st==="caught"&&[12,13,14,15].some(hit)){padIn($("fish"),hit);return}
  if(hit(0)||hit(2)){if(FISH.st==="caught"&&(at===$("fishEat")||at===$("fishFree")))at.click();else fishDown("pad")}
  if(!down)fishUp("pad");
}
{const b=$("fishGo");let pressed=false;
  b.addEventListener("pointerdown",e=>{if(e.button)return;pressed=true;fishDown("ptr")});
  // a screen reader's click has no press before it and can't hold: the line is worked for it
  b.addEventListener("click",e=>{if(!pressed&&e.detail===0){fishPress();if(FISH.st==="reel")FISH.auto=true}pressed=false});
  for(const type of["pointerup","pointercancel","blur"])addEventListener(type,()=>{fishUp("ptr");if(type==="blur")FISH.held=false});
  addEventListener("keyup",e=>{if(/^(e|enter| )$/i.test(e.key))fishUp("key")});
  $("fishEat").onclick=fishEat;$("fishFree").onclick=fishLetGo;$("fishEnd").onclick=fishStop}

/* ---------- the rod, the line, the float and the fish ---------- */
// The rod and its line are one mesh whose points are moved as the line runs out and the rod bends; the float carries its
// own ring on the water. With the crate that is three draw calls, and what comes up on the line takes the float's place
const TACKLE={long:2.5,line:12,base:/** @type {any} */ (null),ring:0,was:"",v:/** @type {any[]} */ ([])};
const fishMesh=(items,opts={})=>{const o=new THREE.Mesh(merge(items),new THREE.MeshLambertMaterial({vertexColors:true,...opts}));o.visible=false;o.frustumCulled=false;scene.add(o);return o};
function buildFishing(){
  if(!LIFE2_FISH)return;
  const r=ISLETS.reduce((a,b)=>a.L>=b.L?a:b);SEA_ROCK.x=r.cx;SEA_ROCK.z=r.cz;
  // the crate: slats, ice, three fish on top, and a small board on a post so it can be found from along the pier
  const box=(w,h,d,x,y,z,c,ry=0)=>({g:new THREE.BoxGeometry(w,h,d),m:mat(x,y,z,ry),c}),fish=(x,z,ry,c)=>({g:new THREE.SphereGeometry(1,8,6),m:mat(x,.62,z,ry,.3,.07,.1),c}),
    tail=(x,z,ry,c)=>({g:new THREE.ConeGeometry(.1,.16,4).rotateZ(-Math.PI/2),m:mat(x-Math.cos(ry)*.34,.62,z+Math.sin(ry)*.34,ry,1,.5,1),c});
  const items=[box(1.3,.1,.86,0,.06,0,0x5f452b),box(1.2,.34,.76,0,.33,0,0xdcebf0)];
  for(const y of[.18,.36,.52])for(const s of[-1,1])items.push(box(1.3,.12,.05,0,y,s*.41,0xa98356),box(.05,.12,.86,s*.63,y,0,0x9a7549));
  [[-.25,-.16,.3,0x9db4c0],[.22,.05,-.25,0xc98a55],[-.1,.2,.1,0x8aa3b2]].forEach(([x,z,ry,c])=>items.push(fish(x,z,ry,c),tail(x,z,ry,c)));
  items.push(box(.07,1.7,.07,.62,.9,.36,0x5f452b),box(.05,.42,.74,.62,1.62,.36,0x1d4a63));
  for(const s of[-1,1])items.push({g:new THREE.SphereGeometry(1,8,6),m:mat(.62+s*.03,1.62,.33,0,.02,.09,.2),c:0xf2efe6},{g:new THREE.ConeGeometry(.1,.14,4).rotateX(-Math.PI/2),m:mat(.62+s*.03,1.62,.56,0,.2,1,1),c:0xf2efe6});
  const o=new THREE.Mesh(merge(items),new THREE.MeshLambertMaterial({vertexColors:true}));o.position.set(FISH_CRATE.x,PIER.y,FISH_CRATE.z);o.rotation.y=Math.PI;o.castShadow=o.receiveShadow=true;scene.add(o);
  FISH.crate=o;addCircle(FISH_CRATE.x,FISH_CRATE.z,.6);
  // (the rest now too, out of sight: made at the first cast, its shaders would be built on that frame)
  buildTackle();fishPrize(FISH_KINDS[0]);buildPod();
}
function buildTackle(){
  const L=TACKLE.long,cyl=(a,b,h,z,c)=>({g:new THREE.CylinderGeometry(a,b,h,6,Math.max(1,Math.round(h*4))).rotateX(Math.PI/2),m:mat(0,0,z),c});
  // the rod lies along +z from the butt; the line's points come after the rod's own, two strips crossed so it shows from any side
  const g=merge([cyl(.019,.022,.42,.05,0x3b2a1c),cyl(.007,.017,L-.26,.26+(L-.26)/2,0x6d4b2c),{g:new THREE.CylinderGeometry(.05,.05,.06,10).rotateZ(Math.PI/2),m:mat(0,-.06,.3),c:0x2b3136}]);
  const p=Array.from(g.attributes.position.array),n=Array.from(g.attributes.normal.array),c=Array.from(g.attributes.color.array),idx=g.index?Array.from(g.index.array):p.map((_,i)=>i).slice(0,p.length/3),N=TACKLE.line;
  TACKLE.base=p.slice();
  for(let s=0;s<2;s++)for(let i=0;i<=N;i++){const k=p.length/3;p.push(0,0,0,0,0,0);n.push(0,1,0,0,1,0);c.push(.93,.95,.96,.93,.95,.96);if(i<N)idx.push(k,k+1,k+2,k+1,k+3,k+2)}
  const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(p,3));geo.setAttribute("normal",new THREE.Float32BufferAttribute(n,3));geo.setAttribute("color",new THREE.Float32BufferAttribute(c,3));geo.setIndex(idx);
  FISH.rod=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,emissive:0xffffff,emissiveIntensity:.06}));FISH.rod.frustumCulled=false;FISH.rod.visible=false;FISH.rod.castShadow=true;scene.add(FISH.rod);
  const ball=(y0,c,a,b)=>({g:new THREE.SphereGeometry(.17,12,6,0,Math.PI*2,a,b),m:mat(0,y0,0),c});
  FISH.float=fishMesh([ball(0,0xe2483d,0,Math.PI/2),ball(0,0xf6f4ee,Math.PI/2,Math.PI/2),{g:new THREE.CylinderGeometry(.022,.022,.5,6),m:mat(0,.38,0),c:0xf2b33d},{g:new THREE.SphereGeometry(.05,8,6),m:mat(0,.64,0),c:0xf2b33d},
    {g:new THREE.RingGeometry(.93,1,28).rotateX(-Math.PI/2),m:mat(0,0,0),c:0xe9f4f6}],{side:THREE.DoubleSide});
  const q=FISH.float.geometry.attributes.position;TACKLE.ring=q.count-58;FISH.float.userData.at=Array.from(q.array);
  TACKLE.v=Array.from({length:6},()=>new THREE.Vector3());
}
// what comes up: a fish in its own colour, a squid or a boot, hanging by the head from the end of the line
const FISH_LOOK=/** @type {Object<string,[number,number,number]>} */ ({sprat:[0xb9cbd3,0x5d7f92,.5],mackerel:[0xcfdadd,0x2f6f86,.72],plaice:[0xc9a06a,0x7a5a36,.7],bream:[0xd9cfc4,0xb06a5a,.8],gurnard:[0xe0a06b,0xc0562f,.85],bass:[0xc3cdd0,0x59676e,1],kingfish:[0xd8dfe0,0x2c5f7a,1.2]});
function fishPrize(f){
  if(TACKLE.was===f.id&&FISH.prize)return;TACKLE.was=f.id;
  if(FISH.prize){scene.remove(FISH.prize);FISH.prize.geometry.dispose();FISH.prize.material.dispose()}
  const ball=(x,y,z,sx,sy,sz,c)=>({g:new THREE.SphereGeometry(1,10,8),m:mat(x,y,z,0,sx,sy,sz),c}),cone=(x,y,z,r,h,c,sz,rx=0)=>({g:new THREE.ConeGeometry(r,h,5),m:mat(x,y,z,0,1,1,sz,rx),c});
  let items;
  if(f.id==="boot"){const c=0x3f6a4a;items=[{g:new THREE.CylinderGeometry(.13,.12,.42,10),m:mat(0,-.3,0),c},ball(0,-.53,.1,.13,.09,.25,c),{g:new THREE.BoxGeometry(.25,.05,.48),m:mat(0,-.61,.09),c:0x23291f},{g:new THREE.CylinderGeometry(.14,.14,.05,10),m:mat(0,-.1,0),c:0xd9cfae}]}
  else if(f.id==="squid"){const c=0xe58f8a;items=[cone(0,-.28,0,.14,.55,c,1),ball(0,-.6,0,.11,.1,.11,0xf0b3a8),cone(0,-.16,0,.24,.2,0xd97770,.2)];for(let i=0;i<7;i++){const a=i/7*Math.PI*2;items.push({g:new THREE.CylinderGeometry(.012,.022,.4,4),m:mat(Math.cos(a)*.07,-.85,Math.sin(a)*.07),c:0xd97770})}for(const s of[-1,1])items.push(ball(s*.1,-.58,.03,.03,.035,.03,0x1c1c22))}
  else{const[side,back,k]=FISH_LOOK[f.id],flat=f.id==="plaice"?1.7:1;
    items=[ball(0,-.34*k,0,.055*k,.3*k,.11*k*flat,side),ball(0,-.33*k,.035*k*flat,.046*k,.27*k,.085*k*flat,back),cone(0,-.68*k,0,.15*k,.2*k,back,.16),cone(0,-.33*k,.15*k*flat,.09*k,.2*k,back,.2),ball(.045*k,-.14*k,.02*k,.018*k,.02*k,.02*k,0x15181b),ball(-.045*k,-.14*k,.02*k,.018*k,.02*k,.02*k,0x15181b)];
    items.forEach((it,i)=>{if(i===2||i===3)it.m.multiply(new THREE.Matrix4().makeRotationY(Math.PI/2))})}
  FISH.prize=fishMesh(items);
}
// both arms out to the rod, after you've been stood or seated for the frame (js/people.js), and the tackle to your hands
function fishPose(dt=0){
  const m=FOOT.m;if(!FISH.on||!m)return;
  const st=FISH.st,out=st==="wait"||st==="bite"||st==="reel",reel=st==="reel",boat=BOAT.on,glb=CHAR_GLB.ready,V=TACKLE.v,
    [tx,tz]=out?[FISH.fx,FISH.fz]:fishOut(),cast=st==="wait"?smooth(0,FISH_RULES.cast,FISH.t):1,bend=reel?.12+FISH.pull*.5:st==="caught"?.2:.02;
  const lift=reel?.15*FISH.pull:0;
  if(glb){
    gymTools();const b=gymRig(),h=boat?BOAT.h:FOOT.h,q=new THREE.Quaternion().setFromAxisAngle(V[5].set(0,1,0),h),dir=V[4];m.G.updateMatrixWorld(true);
    for(const[s,side]of/** @type {[string,number][]} */ ([["R",-1],["L",1]])){
      gymAim(b["UpperArm"+s],b["Forearm"+s],dir.set(side*(s==="R"?.25:.1),-.8,.55+lift).normalize().applyQuaternion(q));
      gymAim(b["Forearm"+s],b["Hand"+s],dir.set(s==="R"?.28:-.42,.1+lift,1).normalize().applyQuaternion(q))}
  }else{m.arms[0].rotation.set(-.62-lift,0,.12);m.arms[1].rotation.set(-.72-lift,0,-.2);m.elbows[0].rotation.x=-.95;m.elbows[1].rotation.x=-.85}
  m.G.updateMatrixWorld(true);
  const hand=glb?gymRig().HandR||CHAR_GLB.handSocket:GUN.hand||m.elbows[0],R=FISH.rod,at=hand.getWorldPosition(V[0]);
  if(!glb&&hand===m.elbows[0])at.y-=.28;
  // pointing at the float and up, thrown back and brought over as you cast
  const yaw=Math.atan2(tx-at.x,tz-at.z),up=st==="caught"?.95:st==="wait"?lerp(1.9,.5,Math.min(1,cast*1.6)):reel?.62+FISH.pull*.18:.5;
  R.position.copy(at);R.rotation.set(-up,yaw,0,"YXZ");R.updateMatrixWorld(true);R.visible=true;
  const p=R.geometry.attributes.position,B=TACKLE.base,L=TACKLE.long,drop=z=>z>0?bend*(z/L)*(z/L)*L*.55:0;
  for(let i=0;i<B.length;i+=3){p.array[i]=B[i];p.array[i+1]=B[i+1]-drop(B[i+2]);p.array[i+2]=B[i+2]}
  const tip=V[1].set(0,-drop(L),L).applyMatrix4(R.matrixWorld),end=V[2],wave=Math.sin(seaT*1.7)*.035;
  // the float: bobbing, nibbled at, dragged under, then fought in towards you
  const nib=st==="wait"?Math.max(0,1-Math.abs(FISH.t-FISH.nib)/.25):0,near=reel?lerp(1,.45,FISH.land):1,sway=reel?Math.sin(FISH.t*1.9+FISH.seed)*.8*(1-FISH.land*.6):0,fx=tx-at.x,fz=tz-at.z,d=Math.hypot(fx,fz)||1;
  const x=at.x+fx*near-fz/d*sway,z=at.z+fz*near+fx/d*sway,y=st==="bite"?-.5+Math.sin(FISH.t*17)*.09:reel?-.24+wave-FISH.pull*.12:wave-nib*.22;
  if(out)end.set(lerp(tip.x,x,cast),st==="wait"&&cast<1?lerp(tip.y,y,cast)+Math.sin(cast*Math.PI)*1.6:y,lerp(tip.z,z,cast));else end.set(tip.x,tip.y-(st==="caught"?.75:.9),tip.z);
  const F=FISH.float;F.visible=st!=="caught";F.position.copy(end);F.rotation.set(wave*2,0,out?nib*.5:0);
  // the ring on the water round it: one at a nibble, and more while it's under or being fought
  {const q=F.geometry.attributes.position,A=F.userData.at,rip=st==="bite"||reel?(FISH.t*1.6)%1:nib?1-nib:0,r=cast<1||!out?0:rip*1.5;
    for(let i=TACKLE.ring;i<q.count;i++){q.array[i*3]=A[i*3]*(r+.01);q.array[i*3+1]=.04-end.y;q.array[i*3+2]=A[i*3+2]*(r+.01)}q.needsUpdate=true}
  if(st==="caught"){fishPrize(FISH.fish);FISH.prize.position.copy(end);FISH.prize.rotation.set(0,yaw+Math.PI/2+Math.sin(FISH.t*2.2)*.5,Math.sin(FISH.t*9)*.12*Math.exp(-FISH.t*.6));FISH.prize.visible=true}else if(FISH.prize)FISH.prize.visible=false;
  // the line, from the tip to the float's stick, hanging slack while nothing pulls
  const e=V[3].copy(end);if(out)e.y+=.4;const to=R.worldToLocal(e),from=V[1].set(0,-drop(L),L),sag=st==="wait"?.55*cast:st==="bite"?.12:reel?.3*Math.max(0,.35-FISH.pull):0,w=.007,N=TACKLE.line,g=V[4].set(0,-1,0).applyQuaternion(R.quaternion.clone().invert());
  let k=B.length;
  for(let s=0;s<2;s++)for(let i=0;i<=N;i++){const u=i/N,h=sag*4*u*(1-u),px=lerp(from.x,to.x,u)+g.x*h,py=lerp(from.y,to.y,u)+g.y*h,pz=lerp(from.z,to.z,u)+g.z*h;
    p.array[k++]=px-(s?0:w);p.array[k++]=py-(s?w:0);p.array[k++]=pz;p.array[k++]=px+(s?0:w);p.array[k++]=py+(s?w:0);p.array[k++]=pz}
  p.needsUpdate=true;
}

/* ---------- dolphins ---------- */
// Three of them, out past the harbour, when you've been sailing at a fair pace: most mornings and evenings, now and then
// by day or night. They keep up off the bow for the better part of a minute, and leave when you stop, race or near land
const POD_RULES={far:250,pace:6,every:20,likely:.5,seldom:.12,wait:300,stay:[36,48],slow:4,idle:6,go:3,fun:15,xp:20,leap:3,air:1.15};
const POD={on:false,t:0,stay:0,idle:0,going:0,wait:0,sail:0,met:false,shot:false,splash:/** @type {number[]} */ ([9,9,9]),mesh:/** @type {any} */ (null),foam:/** @type {any} */ (null),
  at:[[-5.6,5.5,1.5],[6.2,3.4,1.2],[-8.6,-.5,1.05]].map(([side,ahead,high],i)=>({side,ahead,high,x:0,y:-1,z:0,h:0,p:0,n:i}))};
const podDeep=(x,z)=>meshH(x,z)<-5&&!BOATS.some(b=>Math.hypot(b.x-x,b.z-z)<16);
const podCan=()=>LIFE2_FISH&&BOAT.on&&!RUN.on&&!FISH.on&&BOAT.v>POD_RULES.pace&&Math.hypot(BOAT.x-PIER.x1,BOAT.z)>POD_RULES.far;
const podSpot=d=>{const s=Math.sin(BOAT.h),c=Math.cos(BOAT.h);return[BOAT.x+s*d.ahead+c*d.side,BOAT.z+c*d.ahead-s*d.side]};
function podCome(){
  if(POD.on||POD.wait>0||!podCan()||!POD.at.every(d=>podDeep(...podSpot(d))))return false;
  const R=POD_RULES;Object.assign(POD,{on:true,t:0,stay:R.stay[0]+Math.random()*(R.stay[1]-R.stay[0]),idle:0,going:0,sail:0});
  for(const d of POD.at){[d.x,d.z]=podSpot(d);d.h=BOAT.h;d.y=-1.2}
  if(!POD.met){POD.met=true;needsAdd("fun",R.fun)}
  toast("DOLPHINS","They’re swimming with you. Catch one in Photo Mode","gold");if(RIDE.st==="boat"){RIDE.chat=Math.max(RIDE.chat,12);rideSay("Dolphins! Look, right beside us!","laugh")}
  return true;
}
// (the boat's tied up, or you've gone home from it)
function podLeft(){if(POD.on)podGone()}
function podGone(){POD.on=false;POD.wait=POD_RULES.wait;POD.mesh.visible=POD.foam.visible=false}
function podTick(dt){
  if(!LIFE2_FISH||!(dt>0))return;const R=POD_RULES;
  if(!POD.on){
    POD.wait=Math.max(0,POD.wait-dt);if(POD.wait>0||!podCan())return;
    if((POD.sail+=dt)>=R.every){POD.sail=0;const t=fishTime(save.tod);if(Math.random()<(t==="dawn"||t==="dusk"?R.likely:R.seldom))podCome()}
    return;
  }
  POD.t+=dt;POD.idle=BOAT.v<R.slow?POD.idle+dt:0;
  if(!POD.going&&(POD.t>POD.stay||POD.idle>R.idle||RUN.on||FISH.on||Math.hypot(BOAT.x-PIER.x1,BOAT.z)<R.far-80||!POD.at.every(d=>podDeep(...podSpot(d)))))POD.going=dt;
  if(POD.going&&(POD.going+=dt)>R.go){podGone();return}
  POD.at.forEach((d,i)=>{
    // keeping station off the bow, or falling behind and going deep
    if(POD.going){d.x+=Math.sin(d.h)*5*dt;d.z+=Math.cos(d.h)*5*dt}
    else{const[x,z]=podSpot(d),k=1-Math.exp(-dt*1.6),v=BOAT.v*dt;d.x+=Math.sin(BOAT.h)*v;d.z+=Math.cos(BOAT.h)*v;d.x+=(x-d.x)*k;d.z+=(z-d.z)*k;d.h+=wrapA(BOAT.h-d.h)*Math.min(1,dt*3)}
    // one of the three is out of the water nearly all the time
    const u=(POD.t/R.leap+i/3)%1,a=R.air/R.leap,up=u<a&&!POD.going,q=up?u/a:(u-a)/(1-a),was=d.y;
    d.y=up?Math.sin(q*Math.PI)*d.high:POD.going?d.y-1.6*dt:-1.15*Math.sin(clamp(q,0,1)*Math.PI);
    d.p=up?Math.cos(q*Math.PI)*.85:POD.going?-.35:-Math.cos(q*Math.PI)*.4;
    if(was>0&&d.y<=0||was<=0&&d.y>0){POD.splash[i]=0;if(d.y<=0)playSplash(.35)}else POD.splash[i]+=dt;
  });
  podDraw();
}
function buildPod(){
  const top=0x51626d,low=0xc9d3d6,ball=(x,y,z,sx,sy,sz,c)=>({g:new THREE.SphereGeometry(1,12,8),m:mat(x,y,z,0,sx,sy,sz),c}),fin=(w,h,t)=>new THREE.ConeGeometry(w,h,4).scale(t,1,1);
  const body=new THREE.LatheGeometry([[0,-1.18],[.07,-1.1],[.15,-.8],[.25,-.35],[.285,.1],[.26,.5],[.19,.8],[.1,.95],[.075,1.02],[.06,1.18],[0,1.22]].map(([r,y])=>new THREE.Vector2(r,y)),12).rotateX(Math.PI/2);
  const geo=merge([{g:body,m:mat(0,0,0),c:top},ball(0,-.07,.18,.235,.225,.78,low),
    {g:fin(.2,.42,.22).rotateX(-.55),m:mat(0,.36,-.16),c:top},{g:fin(.14,.5,.3).rotateZ(2.1).rotateX(-.35),m:mat(.34,-.17,.28),c:top},{g:fin(.14,.5,.3).rotateZ(-2.1).rotateX(-.35),m:mat(-.34,-.17,.28),c:top},
    {g:new THREE.ConeGeometry(.17,.5,4).scale(1,1,.24).rotateX(Math.PI/2).rotateY(2.2),m:mat(.2,0,-1.24),c:top},{g:new THREE.ConeGeometry(.17,.5,4).scale(1,1,.24).rotateX(Math.PI/2).rotateY(-2.2),m:mat(-.2,0,-1.24),c:top},
    ball(.15,.05,.82,.025,.03,.03,0x14181b),ball(-.15,.05,.82,.025,.03,.03,0x14181b)]);
  POD.mesh=new THREE.InstancedMesh(geo,new THREE.MeshPhongMaterial({vertexColors:true,shininess:70,specular:0x556068,emissive:0x6b8088,emissiveIntensity:0}),3);
  // foam where each goes in and comes out: a ring on the water and a ragged crown of spray, added to the sea and faded out
  const P=[],I=[],C=[],pt=(x,y,z,a)=>{P.push(x,y,z);C.push(a,a,a);return P.length/3-1};
  for(let i=0;i<20;i++){const a=i/20*Math.PI*2,b=(i+1)/20*Math.PI*2,r=(q,y,w,c)=>pt(Math.sin(q)*w,y,Math.cos(q)*w,c);
    const k=r(a,.05,.72,.1);r(b,.05,.72,.1);r(a,.05,.95,.75);r(b,.05,.95,.75);r(a,.05,1.15,0);r(b,.05,1.15,0);I.push(k,k+2,k+1,k+1,k+2,k+3,k+2,k+4,k+3,k+3,k+4,k+5);
    if(i%2){const h=.5+.35*Math.sin(i*2.7),m=(a+b)/2,j=r(a-.06,.04,.34,.7);r(b+.06,.04,.34,.7);r(m,h,.62,.05);I.push(j,j+1,j+2)}}
  const fg=new THREE.BufferGeometry();fg.setAttribute("position",new THREE.Float32BufferAttribute(P,3));fg.setAttribute("color",new THREE.Float32BufferAttribute(C,3));fg.setIndex(I);
  POD.foam=new THREE.InstancedMesh(fg,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide}),3);POD.foam.renderOrder=11;
  for(let i=0;i<3;i++)POD.foam.setColorAt(i,new THREE.Color(1,1,1));
  for(const o of[POD.mesh,POD.foam]){o.frustumCulled=o.visible=false;scene.add(o)}
}
function podDraw(){
  const o=SEA.o,c=new THREE.Color();POD.mesh.visible=POD.foam.visible=true;
  POD.mesh.material.emissiveIntensity=night*.42;   // they come mostly at dawn and dusk, and were lost against the dark sea
  POD.at.forEach((d,i)=>{
    o.scale.setScalar(1);o.position.set(d.x,d.y,d.z);o.rotation.set(-d.p,d.h,0,"YXZ");o.updateMatrix();POD.mesh.setMatrixAt(i,o.matrix);
    const s=Math.min(1,POD.splash[i]/1.1),w=.5+s*1.5;o.position.set(d.x-Math.sin(d.h)*BOAT.v*Math.min(1.1,POD.splash[i]),0,d.z-Math.cos(d.h)*BOAT.v*Math.min(1.1,POD.splash[i]));o.rotation.set(0,i*2,0);o.scale.set(w,Math.max(.05,Math.sin(Math.min(1,s*1.6)*Math.PI)*1.1),w);o.updateMatrix();POD.foam.setMatrixAt(i,o.matrix);
    POD.foam.setColorAt(i,c.setScalar((1-s)*(1-s)*(1-night*.45)));
  });
  o.scale.setScalar(1);POD.mesh.instanceMatrix.needsUpdate=POD.foam.instanceMatrix.needsUpdate=POD.foam.instanceColor.needsUpdate=true;
}
// a photo with one in it, out of the water (js/media.js photoCapture): a lesson in Photography once a visit
function podSeen(){
  const v=new THREE.Vector3();
  return POD.on&&POD.at.some(d=>{if(d.y<-.1||Math.hypot(d.x-camera.position.x,d.z-camera.position.z)>70)return false;v.set(d.x,d.y,d.z).project(camera);return v.z<1&&Math.abs(v.x)<.94&&Math.abs(v.y)<.94});
}
function podPhoto(seen=podSeen()){
  if(!seen||POD.shot)return false;
  POD.shot=true;skillAward("photography",POD_RULES.xp);toast("WHAT A SHOT","A dolphin in the frame · Photography +"+POD_RULES.xp,"gold");return true;
}
