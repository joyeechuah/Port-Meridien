// Port Meridien: The Explorer Passport, contracts and class championships.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope (see docs/CODE_LAYOUT.md).
"use strict";
if(window.__gameOff)throw window.__gameOff;
/* ================================================================ EXPLORER PASSPORT
   Landmarks to find by driving to them. Each one is a point on a real road, picked when the island is built
   by a rule over the actual roads and terrain (the highest road, the road nearest Es Vedrà, the tightest bend,
   the road nearest each place the map names, ...), kept apart from each other and from the prompts at the
   house, the dealership and the event starts. Every landmark has a stable id; what has been found is saved
   by id (save.found), so renaming or reordering them later keeps a player's progress.
   A landmark counts only when the car is driven into it: within 26 m, after driving at least 25 m since it
   was last put anywhere (a reset, map travel, an event start, leaving the dealership), so opening the map,
   setting the GPS or being placed next to one never counts. Each pays once; finding them all pays a bonus once. */
const LANDMARK_REWARD=2500,PASSPORT_BONUS=30000,LM_R=26;
const LANDMARKS=[];
const PZ={driven:0,lx:null,lz:null,from:null};
function buildLandmarks(){
  LANDMARKS.length=0;
  const pts=[];
  for(const e of EDGES){if(e.type==="drive")continue;for(let s=6;s<=e.len-6;s+=6){const p=edgePos(e,s);pts.push({e,s,x:p.x,z:p.z,y:edgeY(e,s)})}}
  const hm=gW(0,-8),avoid=[...EVENTS.map(E=>[E.x,E.z]),[hm.x,hm.z],[DEALER_MARK.x,DEALER_MARK.z]];
  const free=q=>avoid.every(([x,z])=>Math.hypot(x-q.x,z-q.z)>=80)&&LANDMARKS.every(L=>Math.hypot(L.x-q.x,L.z-q.z)>=160);
  const best=(score,ok)=>{let b=null,bs=-Infinity;for(const q of pts){if(!free(q)||(ok&&!ok(q)))continue;const v=score(q);if(v>bs){bs=v;b=q}}return b};
  const add=(id,name,hint,q)=>{if(q)LANDMARKS.push({id,name,hint,x:+q.x.toFixed(1),z:+q.z.toFixed(1),road:q.e.type})};
  // bends: heading change over 20 m of road, away from junctions (where roads meet at an angle)
  const head=(e,s)=>{const p=edgePos(e,s);return Math.atan2(p.dx,p.dz)};
  const nearJn=q=>NODES.some(n=>n.adj.length>2&&Math.hypot(n.x-q.x,n.z-q.z)<35);
  const bend=q=>q.s<10||q.s>q.e.len-10?0:Math.abs(wrapA(head(q.e,q.s+10)-head(q.e,q.s-10)));
  const rock=ISLETS.reduce((a,b)=>!a||b.L>a.L?b:a,null);
  add("talaia_summit","Crown Ridge Summit","The highest point any road in the region reaches",best(q=>q.y));
  if(rock)add("vedra_lookout","Sentinel Rock Lookout","Where a road looks out to the great rock standing in the sea",best(q=>-Math.hypot(q.x-rock.cx,q.z-rock.cz)));
  add("sea_level_road","Sea-Level Road","The lowest stretch of road in the region, just above the waves",best(q=>-q.y));
  add("the_hairpin","The Hairpin","The tightest bend in the road network",best(bend,q=>!nearJn(q)));
  add("north_cape","North Cape","As far north as the roads go",best(q=>-q.z));
  add("south_cape","South Cape","As far south as the roads go",best(q=>q.z));
  add("east_cape","East Cape","As far east as the roads go",best(q=>q.x));
  add("west_cape","West Cape","As far west as the roads go",best(q=>-q.x));
  // the places the map names: the nearest road within 260 m of each
  const side=(x,z)=>{const ns=z<-250?"north":z>250?"south":"",ew=x<-250?"west":x>250?"east":"";return ns&&ew?ns+"-"+ew:ns||ew||"middle"};
  for(const[id,zn,name] of [["eivissa_town","OLD QUAY","Old Quay"],["santa_eularia","EASTBANK","Eastbank"],["sant_antoni","WESTHAVEN","Westhaven"],
      ["sant_josep","CEDAR HEIGHTS","Cedar Heights"],["sant_joan","NORTH COMMON","North Common"],["sant_llorenc","CENTRAL GROVE","Central Grove"],
      ["cala_llonga","EAST COVE","East Cove"],["portinatx","NORTH POINT","North Point"],["es_cubells","SOUTH BLUFF","South Bluff"],["sa_talaia_pass","CROWN RIDGE","Crown Ridge Pass"]]){
    const Z=ZONES.find(z=>z.n===zn);if(!Z)continue;
    add(id,name,"A place on the map, in the "+side(Z.x,Z.z)+" of the region",best(q=>-Math.hypot(q.x-Z.x,q.z-Z.z),q=>Math.hypot(q.x-Z.x,q.z-Z.z)<260));
  }
  // first visits only count from the next drive on, so a landmark next to wherever the car starts isn't found by standing still
  PZ.driven=0;PZ.lx=null;
}
const foundCount=(found=save.found)=>LANDMARKS.filter(L=>found&&(found[L.id]===1||found[L.id]===true)).length;
function discoverLandmark(L){
  if(!L||save.found[L.id])return false;
  save.found[L.id]=1;wantEvent("landmark");
  const n=foundCount(),done=n>=LANDMARKS.length&&!save.passBonus;if(done)save.passBonus=true;
  // the landmark's reward and the set bonus in one write with the passport marked complete (in two, a refused second
  // write lost the bonus for good: Codex's review)
  const reward=Math.round(LANDMARK_REWARD*skillFactor("photography"));earn(reward+(done?PASSPORT_BONUS:0));
  toast("LANDMARK DISCOVERED",L.name+" · +"+fmtCr(reward)+" CR · "+n+"/"+LANDMARKS.length,"gold");if(typeof feel==="function")feel("inspired","You found "+L.name);
  if(done)toast("EXPLORER PASSPORT COMPLETE","Every landmark found · +"+fmtCr(PASSPORT_BONUS)+" CR","gold");
  if(!$("passport").classList.contains("hide"))renderPassport();
  return true;
}
// once a frame while driving
function updatePassport(){
  // how far the car has been driven since it was last put somewhere: a jump of more than 15 m in one frame is a placement
  if(PZ.lx!==null){const d=Math.hypot(P.x-PZ.lx,P.z-PZ.lz);PZ.driven=d>15?0:Math.min(1e6,PZ.driven+d)}
  PZ.lx=P.x;PZ.lz=P.z;
  if(PZ.driven<25)return;
  for(const L of LANDMARKS)if(!save.found[L.id]&&(P.x-L.x)**2+(P.z-L.z)**2<LM_R*LM_R)discoverLandmark(L);
}
// ---- the passport screen (from the pause menu or the map): found ones by name with a GPS button, the rest as hints
function renderPassport(){
  const n=foundCount(),N=LANDMARKS.length,pct=N?Math.round(n/N*100):0;
  $("pzCount").textContent=n+" of "+N+" found · "+pct+"%";$("pzBar").style.width=pct+"%";
  $("pzNote").textContent=save.passBonus?"Complete. The "+fmtCr(PASSPORT_BONUS)+" CR bonus has been paid.":fmtCr(Math.round(LANDMARK_REWARD*skillFactor("photography")))+" CR for each new landmark, and "+fmtCr(PASSPORT_BONUS)+" CR for finding them all.";
  const list=$("pzList");list.innerHTML="";
  for(const L of LANDMARKS){
    const f=!!save.found[L.id],row=document.createElement("div");row.className="pzr"+(f?" found":"");
    const t=document.createElement("div"),b=document.createElement("b"),sp=document.createElement("span");
    // the description only: naming the nearest place on the map could give away another landmark's name
    b.textContent=f?L.name:"Not found yet";sp.textContent=L.hint;t.append(b,sp);row.appendChild(t);
    if(f){const g=document.createElement("button");g.className="mbtn";g.textContent="SET GPS";g.setAttribute("aria-label","Set the GPS to "+L.name);g.onclick=()=>passportGPS(L);row.appendChild(g)}
    list.appendChild(row);
  }
}
// a panel over the pause menu or the map leaves what is under it inert, so Tab can't reach RESUME behind it (Enter on it
// used to resume the drive with the panel still open). Closing gives the keys back to the button that opened it
function passportOpen(){if(state!=="PAUSE"&&state!=="MAP")return;PZ.from=state;$("pzMsg").textContent="";renderPassport();$(state==="MAP"?"map":"pause").inert=true;show("passport",true);try{$("pzClose").focus({preventScroll:true})}catch(e){}}
function passportClose(){show("passport",false);$("pause").inert=$("map").inert=false;try{$(PZ.from==="MAP"?"mapPass":"pPass").focus({preventScroll:true})}catch(e){}}
function passportGPS(L){
  if(typeof job!=="undefined"&&job){$("pzMsg").textContent="The GPS is following your contract. Finish or abandon it to set another destination.";return}
  setGPS(L.x,L.z,L.name);passportClose();
  if(state==="PAUSE")pauseOff();
}
$("pPass").onclick=passportOpen;$("mapPass").onclick=passportOpen;$("pzClose").onclick=passportClose;

// The postcards out on the verges: a short post with a card turning on top of it, and a faint beam so the spot can be
// picked out from the road. A collected card's marker goes; only those within 320 m of the camera are drawn
const POSTCARD_MARKS=/** @type {Map<string,{G:any,card:any}>} */ (new Map());
let postcardT=0,postcardCalm=false;
function postcardFaces(){
  const tex=draw=>{const c=document.createElement("canvas");c.width=256;c.height=172;draw(c.getContext("2d"));const t=new THREE.CanvasTexture(c);t.anisotropy=4;return t};
  // the picture side: evening over the sea, with the island's ridge against it
  const front=tex(x=>{
    x.fillStyle="#f4ecd8";x.fillRect(0,0,256,172);
    const sky=x.createLinearGradient(0,10,0,110);sky.addColorStop(0,"#e9875a");sky.addColorStop(.6,"#f4b46e");sky.addColorStop(1,"#f8dca6");
    x.fillStyle=sky;x.fillRect(10,10,236,104);
    x.fillStyle="#fff3d2";x.beginPath();x.arc(176,92,20,0,Math.PI*2);x.fill();
    x.fillStyle="#3c4a55";x.beginPath();x.moveTo(10,114);x.lineTo(10,88);x.lineTo(48,66);x.lineTo(78,80);x.lineTo(112,58);x.lineTo(150,96);x.lineTo(150,114);x.fill();
    x.fillStyle="#2f6f8f";x.fillRect(10,104,236,58);
    x.fillStyle="rgba(255,236,190,.55)";for(let i=0;i<6;i++)x.fillRect(150+i*4-i*i,110+i*8,52-i*6+i*i*2,2);
    x.fillStyle="#f4ecd8";x.font="bold 15px sans-serif";x.fillText("PORT MERIDIEN",20,152)});
  // the back: a red stamp, a postmark and the lines for an address
  const back=tex(x=>{
    x.fillStyle="#f4ecd8";x.fillRect(0,0,256,172);
    x.fillStyle="#fff";x.fillRect(190,14,52,60);x.fillStyle="#c8372d";x.fillRect(195,19,42,50);
    x.fillStyle="#f4ecd8";x.font="bold 12px sans-serif";x.fillText("PM",205,50);
    x.strokeStyle="rgba(60,60,70,.55)";x.lineWidth=2;x.beginPath();x.arc(178,58,22,0,Math.PI*2);x.stroke();
    x.strokeStyle="#9a9286";x.lineWidth=1.5;for(const y of [100,124,148]){x.beginPath();x.moveTo(140,y);x.lineTo(240,y);x.stroke()}
    x.beginPath();x.moveTo(128,20);x.lineTo(128,156);x.stroke();
    x.fillStyle="#6b655c";x.font="13px sans-serif";x.fillText("Wish you",18,48);x.fillText("were here",18,68)});
  return {front,back};
}
function buildPostcards(){
  for(const m of POSTCARD_MARKS.values())scene.remove(m.G);POSTCARD_MARKS.clear();
  postcardCalm=matchMedia("(prefers-reduced-motion: reduce)").matches;
  const F=postcardFaces(),cardGeo=new THREE.PlaneGeometry(.56,.38),postGeo=new THREE.BoxGeometry(.07,1.14,.07).translate(0,.57,0);
  const frontM=new THREE.MeshBasicMaterial({map:F.front}),backM=new THREE.MeshBasicMaterial({map:F.back});
  const postM=new THREE.MeshLambertMaterial({color:0x7a5a3c});
  // the beam starts above the card, so it never washes over it, and fades out as it rises
  const fade=document.createElement("canvas");fade.width=4;fade.height=64;
  {const x=fade.getContext("2d"),g=x.createLinearGradient(0,0,0,64);g.addColorStop(0,"#000");g.addColorStop(.5,"#1a1a1a");g.addColorStop(1,"#fff");x.fillStyle=g;x.fillRect(0,0,4,64)}
  const beamM=new THREE.MeshBasicMaterial({color:0xffdc96,map:new THREE.CanvasTexture(fade),transparent:true,opacity:.3,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide});
  const beamGeo=new THREE.CylinderGeometry(.2,.2,8,10,1,true).translate(0,1.8+4,0);
  for(const c of POSTCARDS){
    const G=new THREE.Group();G.position.set(c.x,footGround(c.x,c.z),c.z);
    const post=new THREE.Mesh(postGeo,postM);post.castShadow=true;G.add(post);
    const card=new THREE.Group();card.position.y=1.38;
    const fr=new THREE.Mesh(cardGeo,frontM),bk=new THREE.Mesh(cardGeo,backM);bk.rotation.y=Math.PI;card.add(fr,bk);G.add(card);
    G.add(new THREE.Mesh(beamGeo,beamM));
    G.visible=false;scene.add(G);POSTCARD_MARKS.set(c.id,{G,card});
  }
}
function postcardTick(dt){
  postcardT+=dt;
  const got=save.postcards||[],cx=camera.position.x,cz=camera.position.z,me=FOOT.on?FOOT:P;
  let i=0;
  for(const[id,m] of POSTCARD_MARKS){
    const G=m.G;G.visible=!got.includes(id)&&(G.position.x-cx)**2+(G.position.z-cz)**2<320*320;
    if(G.visible&&!postcardCalm){m.card.rotation.y=postcardT*1.1+i;m.card.position.y=1.38+Math.sin(postcardT*1.8+i)*.04}
    // the first time you come near one in free ride: what it is, and that it's collected on foot (not in a race or a
    // test drive, which used it up: Codex's audit)
    if(G.visible&&state==="DRIVE"&&!HINTS.postcard&&!(typeof ev!=="undefined"&&ev)&&!(typeof testDrive!=="undefined"&&testDrive)&&
      (G.position.x-me.x)**2+(G.position.z-me.z)**2<45*45)hint("postcard");
    i++;
  }
}

// Postcard collection. The last card and the album bonus enter the same save.
function postcardPickup(){
  const album=save.postcards;
  if(state!=="DRIVE"||!FOOT.on||BOAT.on||tabIdle||document.hidden||album.length===POSTCARDS.length)return false;
  const card=POSTCARDS.find(c=>(FOOT.x-c.x)**2+(FOOT.z-c.z)**2<=POSTCARD_RADIUS**2&&!album.includes(c.id));
  if(!card)return false;
  album.push(card.id);
  const full=album.length===POSTCARDS.length;
  if(full){save.cr+=POSTCARD_REWARD;updateMoney()}
  persist();
  toast(full?"POSTCARD SET COMPLETE":"POSTCARD FOUND",card.title+" · "+album.length+"/"+POSTCARDS.length+
    (full?" · +"+fmtCr(POSTCARD_REWARD)+" CR":""),"gold");
  if(typeof feel==="function")feel("inspired","A postcard: "+card.title);
  // a board at home shows the new card
  if(typeof homeBuild==="function"&&save.home.items.some(p=>p.id==="postcard-board"))homeBuild();
  return true;
}
function renderPostcards(){
  const n=save.postcards.length,N=POSTCARDS.length,pct=Math.round(n/N*100);
  $("cardCount").textContent=n+" of "+N+" found · "+pct+"%";$("cardBar").style.width=pct+"%";
  $("cardNote").textContent=n===N?"All twelve found. The set paid "+fmtCr(POSTCARD_REWARD)+" CR.":
    "Each card stands on a post by the road near the place named. Walk up to it. "+fmtCr(POSTCARD_REWARD)+" CR for all twelve.";
  const list=$("cardList");list.replaceChildren();
  for(const card of POSTCARDS){
    const f=save.postcards.includes(card.id),row=document.createElement("li");row.className="pzr"+(f?" found":"");
    const t=document.createElement("div"),b=document.createElement("b"),sp=document.createElement("span");
    b.textContent=f?card.title:"Not found yet";sp.textContent=card.place;t.append(b,sp);row.appendChild(t);
    list.appendChild(row);
  }
}
function collectionsOpen(){
  if(state!=="PAUSE")return;
  renderPostcards();$("cardList").scrollTop=0;
  $("pause").inert=true;show("collections",true);$("cardClose").focus();
}
function collectionsClose(){show("collections",false);$("pause").inert=false;$("pCollections").focus()}
$("pCollections").onclick=collectionsOpen;$("cardClose").onclick=collectionsClose;

/* ================================================================ CONTRACTS
   Optional, repeatable driving jobs between the island's towns: parcel deliveries, timed courier runs and
   scenic tours. Pickups, drop-offs and tour stops are points on real roads near each town the map names, kept
   clear of the landmarks (contracts don't lead you to undiscovered ones), of the prompts and of each other.
   (East Cove has no contract point: its only road is shared with two landmarks.)
   A contract is available -> active -> completed | failed | abandoned. Only one runs at a time; it pays once,
   on completion, inside a guard that ends the contract first, so nothing (arriving again, a second callback)
   can pay twice. While one runs it owns the GPS, races and test drives wait, map travel is off, and going home
   ends it. Its timer, like a race's, only runs while you drive (pause, the map, the dealership and photo mode
   stop it). A contract isn't kept across a reload: the page records that one was under way, and the next time
   the game starts it says so, pays nothing, and clears it. */
const JOB_R=16,JOB_KPH=30;
const JOB_TYPES={parcel:"PARCEL DELIVERY",courier:"TIMED COURIER",tour:"SCENIC TOUR"};
// Parcel, courier and tour completions all advance the same driving career.
const CONTRACT_RANKS=[
  {name:"Trainee driver",completed:0,bonus:0},
  {name:"Local driver",completed:3,bonus:5},
  {name:"Trusted driver",completed:8,bonus:10},
  {name:"Senior driver",completed:15,bonus:15},
  {name:"Master driver",completed:25,bonus:20}
];
const contractCount=()=>save.jobs.parcel+save.jobs.courier+save.jobs.tour;
function contractRank(){
  const count=contractCount();
  let rank=0;
  while(rank+1<CONTRACT_RANKS.length&&count>=CONTRACT_RANKS[rank+1].completed)rank++;
  return rank;
}
const contractPay=(J,rank=contractRank())=>Math.round(J.reward*(100+CONTRACT_RANKS[rank].bonus)/100);
const JOB_TOWNS=[["eivissa","OLD QUAY","Old Quay"],["santa_eularia","EASTBANK","Eastbank"],["sant_antoni","WESTHAVEN","Westhaven"],["sant_josep","CEDAR HEIGHTS","Cedar Heights"],
  ["sant_joan","NORTH COMMON","North Common"],["sant_llorenc","CENTRAL GROVE","Central Grove"],["portinatx","NORTH POINT","North Point"],["es_cubells","SOUTH BLUFF","South Bluff"]];
// the curated set, by stable id; stops are town points. Courier limits are the route's ideal time (the same
// model the races' medal times use) times `slack`, plus 15 s
const JOB_DEFS=[
  {id:"parcel_eivissa_santaeularia",type:"parcel",stops:["eivissa","santa_eularia"]},
  {id:"parcel_santantoni_santjosep",type:"parcel",stops:["sant_antoni","sant_josep"]},
  {id:"parcel_santllorenc_portinatx",type:"parcel",stops:["sant_llorenc","portinatx"]},
  {id:"courier_eivissa_santantoni",type:"courier",stops:["eivissa","sant_antoni"],slack:2},
  {id:"courier_santaeularia_eivissa",type:"courier",stops:["santa_eularia","eivissa"],slack:1.6},
  {id:"courier_santjoan_escubells",type:"courier",stops:["sant_joan","es_cubells"],slack:1.35},
  {id:"tour_north",type:"tour",title:"Northern villages",stops:["sant_llorenc","sant_joan","portinatx","santa_eularia"]},
  {id:"tour_southwest",type:"tour",title:"South and west",stops:["sant_antoni","sant_josep","es_cubells"]},
  {id:"tour_eastside",type:"tour",title:"East side",stops:["eivissa","santa_eularia","sant_llorenc"]}];
const JOB_PTS={},JOBS=[];
let job=null,jobMk=null;const jobNotices=[];
function idealTime(R){
  const Q=resample(R,4),n=Q.pts.length,ang=[],k=[];
  for(let i=0;i<n;i++){const a=Q.pts[Math.max(0,i-1)],b=Q.pts[Math.min(n-1,i+1)];ang.push(Math.atan2(b.x-a.x,b.z-a.z))}
  for(let i=0;i<n;i++)k.push(Math.abs(wrapA(ang[Math.min(n-1,i+2)]-ang[Math.max(0,i-2)]))/16+1e-4);
  return routeTime(k,13,62,5.5,8);
}
const fmtSecs=t=>{t=Math.max(0,Math.ceil(t));return Math.floor(t/60)+":"+String(t%60).padStart(2,"0")};
const round100=v=>Math.round(v/100)*100;
function buildJobs(){
  const pts=[];for(const e of EDGES){if(e.type==="drive")continue;for(let s=6;s<=e.len-6;s+=6){const p=edgePos(e,s);pts.push({x:p.x,z:p.z})}}
  const hm=gW(0,-8),avoid=[...EVENTS.map(E=>[E.x,E.z,80]),[hm.x,hm.z,80],[DEALER_MARK.x,DEALER_MARK.z,80],...LANDMARKS.map(L=>[L.x,L.z,120])];
  for(const[id,zn,name] of JOB_TOWNS){const Z=ZONES.find(z=>z.n===zn);if(!Z)continue;let b=null,bd=1e9;
    // within 300 m, and nearer this town than any other the map names, so a contract never says one town and means another
    for(const q of pts){const d=Math.hypot(q.x-Z.x,q.z-Z.z);if(d>=bd||d>300||zoneAt(q.x,q.z)!==zn)continue;
      if(avoid.some(([x,z,r])=>Math.hypot(x-q.x,z-q.z)<r))continue;if(Object.values(JOB_PTS).some(o=>Math.hypot(o.x-q.x,o.z-q.z)<150))continue;bd=d;b=q}
    if(b)JOB_PTS[id]={id,name,x:+b.x.toFixed(1),z:+b.z.toFixed(1)}}
  JOBS.length=0;
  for(const d of JOB_DEFS){
    const stops=d.stops.map(k=>JOB_PTS[k]);if(stops.some(s=>!s))continue;
    const legs=[];for(let i=1;i<stops.length;i++){const r=routeBetween(stops[i-1].x,stops[i-1].z,stops[i].x,stops[i].z);if(!r){legs.length=0;break}legs.push(r)}
    if(legs.length!==stops.length-1)continue;
    const len=legs.reduce((a,r)=>a+r.len,0),J={id:d.id,type:d.type,stops,len};
    if(d.type==="parcel"){J.title=stops[0].name+" to "+stops[1].name;J.reward=round100(900+len*3.2);J.diff=len<1300?"Easy":len<2300?"Medium":"Hard"}
    else if(d.type==="courier"){J.title=stops[0].name+" to "+stops[1].name;J.limit=Math.ceil(idealTime(legs[0])*d.slack+15);J.reward=round100(1500+len*5.5);J.diff=d.slack>=1.9?"Easy":d.slack>=1.5?"Medium":"Hard"}
    else{J.title=d.title;J.reward=round100(800+len*2.4+400*stops.length);J.diff=len<2500?"Easy":len<4200?"Medium":"Hard"}
    JOBS.push(J);
  }
  // a contract under way when the page was closed is cancelled now, unpaid, and you're told so when you next drive
  if(save.jobActive){const J=JOBS.find(j=>j.id===save.jobActive.id);
    jobNotices.push(["CONTRACT CANCELLED",(J?J.title+": t":"T")+"he game was closed during the contract, so it ended without a reward"]);
    save.jobActive=null;save.jobs.abandoned++;persist()}
}
function jobTarget(){if(!job)return null;return job.def.stops[job.stop]}
function jobObjective(){
  if(!job)return "";const J=job.def,t=jobTarget();
  if(J.type==="tour")return "Stop "+(job.stop+1)+" of "+J.stops.length+": "+t.name;
  return job.stop===0?"Pick up the parcel in "+t.name:"Deliver it to "+t.name;
}
function jobMarker(on){
  if(!jobMk){jobMk=marker(0,0,true,0xf2b33d);jobMk.visible=false}
  if(!on||!job){jobMk.visible=false;return}
  const t=jobTarget(),y=surfH(t.x,t.z)+.2;jobMk.children[0].position.set(t.x,y,t.z);if(jobMk.children[1])jobMk.children[1].position.set(t.x,y+35,t.z);jobMk.visible=true;
}
function jobAim(){const t=jobTarget();setGPS(t.x,t.z,t.name,true);jobMarker(true);jobHUD()}
// can a contract start now? the reason if not
function jobBlocked(){if(WORK.active)return "Leave your kitchen shift first";if(WANTED.lvl)return "Lose the police first";if(job)return "Finish or abandon your current contract first";if(ev)return "Not during a race";if(testDrive)return "Not during a test drive";return ""}
function jobStart(J){
  if(!J||jobBlocked()||(state!=="DRIVE"&&state!=="PAUSE"))return false;
  // a free-ride streak in progress is paid out now (streaks don't score during a contract, as in a race)
  if(FR.pts>0){const cr=Math.round(FR.pts);earn(cr);toast("STREAK BANKED","+"+fmtCr(cr)+" CR","gold")}streakReset();
  job={def:J,stop:0,left:J.type==="courier"?J.limit:null,timing:false,ended:false,t:0};
  save.jobActive={id:J.id};persist();
  jobAim();show("jobhud",true);
  toast(JOB_TYPES[J.type],jobObjective()+(J.type==="courier"?" · the clock starts at pickup":""));
  return true;
}
// the one way a contract ends: completed (pays, once), failed or abandoned (never pays)
function jobEnd(how,why){
  if(!job||job.ended)return false;
  const J=job.def;job.ended=true;job=null;
  save.jobActive=null;
  let pay=0,promoted=0;
  if(how==="completed"){
    const before=contractRank();
    pay=contractPay(J,before);
    save.jobs[J.type]++;save.jobs.runs[J.id]=(save.jobs.runs[J.id]||0)+1;save.jobs.earned+=pay;
    const rank=contractRank();
    // (the want is paid with the contract, in the same save)
    if(rank>before){promoted=rank;wantEvent("contractPromotion");if(rank===CONTRACT_RANKS.length-1)wantsTidy()}
    earn(pay);
  }else{save.jobs[how==="failed"?"failed":"abandoned"]++;persist()}
  clearGPS();jobMarker(false);show("jobhud",false);
  // a friend's lift still under way gets its directions back (the contract had taken the GPS; Codex's audit)
  if(typeof RIDE!=="undefined"&&RIDE.p&&RIDE.st==="ride"&&RIDE.dest)setGPS(RIDE.dest.x,RIDE.dest.z,RIDE.dest.name);
  // the contract's pay first, then the promotion it earned: the next one pays the new rate
  if(how==="completed"){toast("CONTRACT COMPLETE",J.title+" · +"+fmtCr(pay)+" CR","gold");
    if(promoted)toast("CONTRACT PROMOTION",CONTRACT_RANKS[promoted].name+" · +"+CONTRACT_RANKS[promoted].bonus+"% on contracts from now","gold")}
  else if(how==="failed")toast("CONTRACT FAILED",why||"No reward","bad");
  else if(why)toast("CONTRACT ABANDONED",why,"bad");
  if(!$("jobs").classList.contains("hide"))renderJobs();
  return true;
}
// the same contract again from the start. Nothing changes if it couldn't start again now (the police after you): the
// delivery under way and its clock carry on. It used to end the contract first and then fail to start the new one,
// so it counted as abandoned and the route was gone (Codex's audit, 24 Nov)
const jobRestartWhy=()=>WANTED.lvl?"Lose the police first":ev?"Not during a race":testDrive?"Not during a test drive":state!=="DRIVE"&&state!=="PAUSE"?"Not now":"";
function jobRestart(){if(!job||jobRestartWhy())return false;const J=job.def;jobEnd("abandoned");return jobStart(J)}
// once a frame while driving
function jobTick(dt){
  if(!job)return;
  // Subtracting frame times can leave a few trillionths of a second at the deadline.
  if(job.timing){job.left-=dt;if(job.left<=1e-8){jobEnd("failed","Out of time: "+job.def.title);return}}
  // Walking and sailing must keep a courier's deadline running, but the parked car is not
  // making a delivery by itself. P stays at the car while FOOT/BOAT are elsewhere.
  if(FOOT.on||BOAT.on){job.near=false;jobHUD();return}
  // (the car's whole speed: kphNow is the forward part, so sliding sideways at 70 km/h counted as stopped; Codex's audit)
  const t=jobTarget(),d=Math.hypot(P.x-t.x,P.z-t.z),kph=Math.hypot(P.vx,P.vz)*3.6;
  if(d<JOB_R&&kph<JOB_KPH){
    const J=job.def;job.stop++;
    if(job.stop>=J.stops.length){jobEnd("completed");return}
    if(J.type==="courier"&&job.stop===1){job.timing=true;toast("PARCEL COLLECTED","Deliver it to "+jobTarget().name+" within "+fmtSecs(job.left))}
    else if(J.type==="parcel")toast("PARCEL COLLECTED","Deliver it to "+jobTarget().name);
    else toast("STOP "+job.stop+" OF "+J.stops.length,t.name+" · next: "+jobTarget().name);
    beep(760);jobAim();return;
  }
  job.near=d<45&&kph>=JOB_KPH;
  jobHUD();
}
function jobHUD(){
  if(!job)return;const J=job.def;
  $("jbType").textContent=JOB_TYPES[J.type];$("jbObj").textContent=job.near?"Slow down to stop at "+jobTarget().name:jobObjective();
  $("jbTime").textContent=J.type==="courier"?(job.timing?fmtSecs(job.left):"Limit "+fmtSecs(J.limit)):"";
  $("jbTime").classList.toggle("low",!!(job.timing&&job.left<15));
  $("jbPay").textContent="+"+fmtCr(contractPay(J))+" CR";
}
// ---- the contracts screen, from the pause menu
function renderJobs(){
  const s=save.jobs,why=jobBlocked(),rank=contractRank(),current=CONTRACT_RANKS[rank],next=CONTRACT_RANKS[rank+1];
  // your rank and its pay, then how far the next is: "Local driver · +5% pay · 5 more contracts for Trusted driver (+10%)"
  const left=next?next.completed-contractCount():0;
  $("jbStats").textContent=current.name+(current.bonus?" · +"+current.bonus+"% pay":"")+(next?" · "+left+" more contract"+(left===1?"":"s")+" for "+next.name+" (+"+next.bonus+"%)":"")+
    " · Completed: "+s.parcel+" parcel · "+s.courier+" courier · "+s.tour+" tour"+(s.tour===1?"":"s")+" · earned "+fmtCr(s.earned)+" CR";
  const cur=$("jbCur");cur.innerHTML="";
  if(job){const J=job.def,b=document.createElement("b"),sp=document.createElement("span");b.textContent="Under way: "+JOB_TYPES[J.type]+" · "+J.title;sp.textContent=jobObjective()+(job.timing?" · "+fmtSecs(job.left)+" left":"");
    const r=document.createElement("button"),a=document.createElement("button");r.className="mbtn";r.id="jbRestart";r.textContent="RESTART";r.onclick=()=>{const why=jobRestartWhy();if(why){$("jbNote").textContent=why+" to restart: this contract carries on.";return}jobRestart();jobsClose();if(state==="PAUSE")pauseOff()};
    a.className="mbtn";a.id="jbAbandon";a.textContent="ABANDON";a.onclick=()=>{jobEnd("abandoned","No reward");renderJobs()};
    const acts=document.createElement("div");acts.className="jbacts";acts.append(r,a);cur.append(b,sp,acts)}
  show("jbCur",!!job);
  $("jbNote").textContent=why&&!job?why+": contracts can start once it's over.":"";
  const list=$("jbList");list.innerHTML="";
  for(const J of JOBS){
    const row=document.createElement("div");row.className="jbr";
    const t=document.createElement("div"),k=document.createElement("i"),b=document.createElement("b"),sp=document.createElement("span");
    k.textContent=JOB_TYPES[J.type];b.textContent=J.title;
    const extra=J.type==="courier"?" · "+fmtSecs(J.limit)+" from pickup":J.type==="tour"?" · "+J.stops.length+" stops: "+J.stops.map(s=>s.name).join(", "):"";
    sp.textContent=J.diff+" · "+(J.len/1000).toFixed(1)+" km"+extra+" · +"+fmtCr(contractPay(J))+" CR"+(save.jobs.runs[J.id]?" · done "+save.jobs.runs[J.id]+"×":"");
    t.append(k,b,sp);row.appendChild(t);
    const g=document.createElement("button");g.className="mbtn"+(job&&job.def===J?"":" pri");g.textContent=job&&job.def===J?"UNDER WAY":"START";g.disabled=!!why;g.setAttribute("aria-label","Start "+J.title);
    g.onclick=()=>{if(jobStart(J)){jobsClose();if(state==="PAUSE")pauseOff()}};row.appendChild(g);list.appendChild(row);
  }
}
function jobsOpen(){if(state!=="PAUSE")return;renderJobs();$("pause").inert=true;show("jobs",true);try{$("jbClose").focus({preventScroll:true})}catch(e){}}
function jobsClose(){show("jobs",false);$("pause").inert=false;if(typeof pauseLabels==="function")pauseLabels();try{$("pJobs").focus({preventScroll:true})}catch(e){}}
$("pJobs").onclick=jobsOpen;$("jbClose").onclick=jobsClose;
/* ================================================================ CLASS CHAMPIONSHIPS
   Seven cups, A1 to A7, in the style of Test Drive Unlimited 2. Each is three of the island's events, entered in a car
   of the cup's class (a cup opens once you own one). Rounds score 10, 6, 4 or 3 points (1st to 4th in a race, gold to
   no medal in a time trial); 22 of the 30 points wins the cup, which pays its prize the first time, scaled by the
   easiest difficulty its races were driven at. Each round also
   pays its event's own reward. A cup's time trial has medal times for its class, from the class's cars, the same way
   the usual medal times come from a quick road car (A3, the usual times). In a cup race the rivals drive cars of the
   class. Quitting a round leaves the cup where it was; after the third round the next start begins it afresh. */
const CUP_PTS=[10,6,4,3],CUP_WIN=22;
const CUPS=[
  {cls:"A1",ev:["oldtown","talaia","antoni"],prize:25000},{cls:"A2",ev:["cubells","highway","talaia"],prize:40000},
  {cls:"A3",ev:["south","antoni","highway"],prize:60000},{cls:"A4",ev:["oldtown","highway","antoni"],prize:85000},
  {cls:"A5",ev:["cubells","talaia","antoni"],prize:110000},{cls:"A6",ev:["south","talaia","highway"],prize:140000},
  {cls:"A7",ev:["cubells","antoni","highway"],prize:180000}];
const cupOf=cls=>CUPS.find(c=>c.cls===cls);
const evById=id=>EVENTS.find(E=>E.id===id);
// medal times for a class: the route's ideal time for the class's average car, scaled from the usual (A3) times
const CUPT={};
function cupTimes(E,cls){
  const key=E.id+cls;if(CUPT[key])return CUPT[key];
  const avg=c=>{const L=CARS.filter(x=>x.cls===c);return{top:L.reduce((a,x)=>a+x.top,0)/L.length,acc:L.reduce((a,x)=>a+x.acc,0)/L.length,grip:L.reduce((a,x)=>a+x.grip,0)/L.length}};
  const a=avg(cls),r=avg("A3"),pw=x=>HD.pBase+x*HD.pAcc,gr=x=>HD.latBase+x*HD.latGrip;
  const t=routeTime(E.k,13*gr(a.grip)/gr(r.grip),62*a.top/r.top,5.5*1.15*pw(a.acc)/pw(r.acc),8);
  return CUPT[key]={gold:t*1.02,silver:t*1.15,bronze:t*1.32};
}
const champOf=cls=>save.champ[cls]||(save.champ[cls]={r:0,pts:[],d:[],won:false});
const cupTotal=c=>c.pts.reduce((a,x)=>a+x,0);
// can a cup start now? the reason if not
// (the police first: a won cup played AGAIN during a chase used to wipe its rounds and points, then be refused)
function cupBlocked(cls){
  if(WORK.active)return "Leave your kitchen shift first";
  if(WANTED.lvl)return "Lose the police first";if(job)return "Finish or abandon your contract first";if(testDrive)return "Not during a test drive";if(ev)return "Finish or quit this event first";
  const own=save.owned.map(carById).filter(c=>c.cls===cls);
  if(!own.length)return "Opens once you own an "+cls+" car";
  if(curCar().cls!==cls)return "Drive an "+cls+" car to enter: your "+own.map(c=>c.md).join(", ")+(own.length>1?" are":" is")+" at home";
  return "";
}
function cupStart(cls){
  const C=cupOf(cls);if(!C||cupBlocked(cls))return false;
  // (a finished cup's last result stays until its first round starts: js/play.js startEvent)
  // (read, not made: opening the intro and backing out wrote an empty cup into the save, so a new game no longer
  // counted as new to the cloud save; Gemini's audit)
  const c=save.champ[cls],r=c?c.r:0,fresh=r>=3;
  openIntro(evById(C.ev[fresh?0:r]),{cls,round:fresh?0:r,fresh});return true;
}
// after a cup round: its points, and at the third round whether the cup is won (the prize is paid the first time)
// The prize scales with the easiest race round, as each round's own reward does (a cup won on EASY used to pay
// its full prize). Time trials have no difficulty and don't count.
function cupScore(cup,place,diff){
  const C=cupOf(cup.cls),c=champOf(cup.cls),pts=CUP_PTS[place]||0;
  if(cup.round!==c.r)return{rows:[["Cup points","+"+pts+" (this round was already scored)"]]};
  if(!c.d)c.d=[];c.pts.push(pts);c.d.push(diff===undefined?null:diff);c.r++;const total=cupTotal(c),rows=[["Cup points","+"+pts+" · "+total+" of "+c.r*10]];let prize=0,next=null;
  if(c.r<3)next={cls:cup.cls};
  else if(total>=CUP_WIN){if(!c.won){prize=Math.round(C.prize*cupPay(c)/100)*100;rows.push(["Cup won",cup.cls+" Cup · +"+fmtCr(prize)+" CR"])}else rows.push(["Cup won","again · the prize was paid the first time"]);c.won=true;toast(cup.cls+" CUP WON",total+" of 30 points","gold")}
  else rows.push(["Cup over",total+" points, "+CUP_WIN+" needed to win"]);
  return{rows,prize,next};
}
// the prize the cups screen shows: at the easiest of the races driven so far and the difficulty set now (a fresh cup on
// HARD showed the NORMAL prize, as no round had been scored yet; Codex's audit)
function cupPreview(c,C){const p=(c.r<3?c.d||[]:[]).filter(x=>x!==null&&x!==undefined).map(x=>DIFFS[x].pay);p.push(DIFFS[save.diff].pay);
  return Math.round(C.prize*Math.min(...p)/100)*100}
function cupPay(c){const p=(c.d||[]).filter(x=>x!==null&&x!==undefined).map(x=>DIFFS[x].pay);return p.length?Math.min(...p):1}
// ---- the championships screen, from the pause menu
function renderCups(){
  const list=$("cpList");list.innerHTML="";const busy=job?"Finish or abandon your contract first":testDrive?"Not during a test drive":ev?"Finish or quit this event first":"";
  $("cpNote").textContent=busy?busy+": cups can start once it's over.":"";
  for(const C of CUPS){
    const c=save.champ[C.cls]||{r:0,pts:[],won:false},why=cupBlocked(C.cls),row=document.createElement("div");row.className="jbr";
    const t=document.createElement("div"),k=document.createElement("i"),b=document.createElement("b"),sp=document.createElement("span");
    k.textContent=C.cls+" CUP"+(c.won?" · WON":"");b.textContent=C.ev.map(id=>evById(id).name).join(" · ");
    const st=c.r>0&&c.r<3?"Round "+(c.r+1)+" of 3 · "+cupTotal(c)+" points so far":c.r>=3?"Last time: "+cupTotal(c)+" points"+(cupTotal(c)>=CUP_WIN?", won":", "+CUP_WIN+" needed"):"Win with "+CUP_WIN+" of 30 points";
    sp.textContent=(why&&!busy?why+" · ":"")+st+" · prize "+fmtCr(cupPreview(c,C))+" CR at "+DIFFS[save.diff].n+(c.won?" (paid)":"");
    t.append(k,b,sp);row.appendChild(t);
    const g=document.createElement("button");g.className="mbtn"+(why?"":" pri");g.textContent=c.r>0&&c.r<3?"ROUND "+(c.r+1):c.r>=3?"AGAIN":"START";g.disabled=!!why;g.setAttribute("aria-label",g.textContent+" "+C.cls+" Cup");
    g.onclick=()=>{if(cupBlocked(C.cls))return;cupsClose();show("pause",false);cupStart(C.cls)};row.appendChild(g);list.appendChild(row);
  }
}
function cupsOpen(){if(state!=="PAUSE")return;renderCups();$("pause").inert=true;show("cups",true);try{$("cpClose").focus({preventScroll:true})}catch(e){}}
function cupsClose(){show("cups",false);$("pause").inert=false;try{$("pCups").focus({preventScroll:true})}catch(e){}}
$("pCups").onclick=cupsOpen;$("cpClose").onclick=cupsClose;

/* ---------- aspirations: eight long goals of three steps each, worked out from what you've done, each step paid once ---------- */
const ASPIRE_PAY=[1500,4000,10000];
const friendsAt=f=>Object.values(save.rel).filter(r=>r&&r.n>0&&r.f>=f).length;
const cupsWon=()=>CUPS.filter(C=>save.champ[C.cls]&&save.champ[C.cls].won).length;
const skillsAt=l=>Object.keys(SKILL_RATE).filter(k=>skillLevel(k)>=l).length;
const wantsDone=()=>Object.values(save.wants.completed).reduce((a,b)=>a+b,0);
// (the kitchen and the home are js/work.js's and js/home.js's, which load later: until then their steps can't be met)
const rankAt=r=>typeof workRank==="function"&&workRank()>=r;
// the driving contracts' rank (above), and how many people have ever had a gift from you (js/life.js)
const driverAt=r=>typeof contractRank==="function"&&contractRank()>=r;
const giftedTo=()=>Array.isArray(save.gifted)?save.gifted.length:0;
/** @type {{id:string,name:string,steps:[string,()=>boolean][]}[]} */
const ASPIRATIONS=[
  {id:"chef",name:"Master chef",steps:[["Prep cook at the kitchen",()=>rankAt(1)],["Sous chef",()=>rankAt(3)],["Head chef",()=>rankAt(4)]]},
  {id:"home",name:"Home maker",steps:[["5 pieces in your home",()=>save.home.items.length>=5],["15 pieces",()=>save.home.items.length>=15],
    ["Home comfort 100",()=>typeof homeComfort==="function"&&homeComfort(save.home)>=100]]},
  {id:"social",name:"Social butterfly",steps:[["Someone Friendly",()=>friendsAt(15)>=1],["Three Friends",()=>friendsAt(40)>=3],["A Best friend",()=>friendsAt(90)>=1]]},
  {id:"racer",name:"Speed demon",steps:[["Win a cup",()=>cupsWon()>=1],["Win three cups",()=>cupsWon()>=3],["Win every cup",()=>cupsWon()>=CUPS.length]]},
  {id:"skills",name:"Renaissance",steps:[["A skill at level 3",()=>skillsAt(3)>=1],["Three skills at level 5",()=>skillsAt(5)>=3],["A skill at level 10",()=>skillsAt(10)>=1]]},
  {id:"wants",name:"Go-getter",steps:[["10 wants done",()=>wantsDone()>=10],["30 wants done",()=>wantsDone()>=30],["100 wants done",()=>wantsDone()>=100]]},
  {id:"driver",name:"Road warrior",steps:[["Local driver on contracts",()=>driverAt(1)],["Senior driver",()=>driverAt(3)],["Master driver",()=>driverAt(4)]]},
  {id:"generous",name:"Generous",steps:[["Gifts for 3 people",()=>giftedTo()>=3],["Gifts for 8 people",()=>giftedTo()>=8],["A gift for everyone in Old Quay",()=>giftedTo()>=16]]}
];
// the save's record: version 1, how many steps of each have been paid (0 to 3); anything else counts as none
function aspireClean(raw){
  const ok=raw&&typeof raw==="object"&&!Array.isArray(raw)&&raw.v===1&&raw.claimed&&typeof raw.claimed==="object",o={v:1,claimed:/** @type {Object<string,number>} */ ({})};
  for(const A of ASPIRATIONS){const n=ok&&Object.prototype.hasOwnProperty.call(raw.claimed,A.id)?raw.claimed[A.id]:0;if(Number.isInteger(n)&&n>0)o.claimed[A.id]=Math.min(3,n)}
  return o;
}
save.aspire=aspireClean(save.aspire);
// a step reached is paid, in order, and only once; persist (js/core.js), which follows almost every change of progress,
// asks after each one
function aspireCheck(){
  let paid=false;
  for(const A of ASPIRATIONS){let n=save.aspire.claimed[A.id]||0;
    while(n<3&&A.steps[n][1]()){n++;save.aspire.claimed[A.id]=n;const pay=ASPIRE_PAY[n-1];save.cr+=pay;paid=true;
      toast("ASPIRATION · "+A.name.toUpperCase(),A.steps[n-1][0]+" · +"+fmtCr(pay)+" CR","gold")}}
  if(paid)updateMoney();
}
// in the Skills panel, under the skills: each aspiration, its steps done and the next one with its reward
function aspireRender(){
  const box=$("skAsp");box.replaceChildren();
  for(const A of ASPIRATIONS){const n=save.aspire.claimed[A.id]||0;
    const row=document.createElement("div"),label=document.createElement("span"),bar=document.createElement("div"),
      fill=document.createElement("i"),num=document.createElement("b"),note=document.createElement("small");
    row.className="skr";label.className="ndl";label.textContent=A.name;
    bar.className="ndb";bar.setAttribute("role","progressbar");bar.setAttribute("aria-label",A.name+": "+n+" of 3 steps");
    bar.setAttribute("aria-valuemin","0");bar.setAttribute("aria-valuemax","3");bar.setAttribute("aria-valuenow",String(n));
    fill.style.width=Math.round(n/3*100)+"%";bar.appendChild(fill);
    num.className="num"+(n===3?" top":"");num.textContent=n+"/3";
    note.textContent=n<3?"Next: "+A.steps[n][0]+" · "+fmtCr(ASPIRE_PAY[n])+" CR":"Complete";
    row.append(label,bar,num,note);box.appendChild(row);
  }
}

// What a save keeps by id, once the lists exist (js/core.js reads the save before them; js/main.js calls this when
// loaded): every record, discovery, colour and contract count for a race, radar, landmark, car or contract in this
// version, and at most 64 others (from an older or a newer version) with ids of up to 64 characters; a ghost lap only
// for a time trial in this version. So a save can't grow without end with entries nothing reads
function saveTrim(){
  const keep=(o,ids)=>{let n=0;for(const k of Object.keys(o))if(!ids.has(k)&&(k.length>64||++n>64))delete o[k]};
  // (a time trial's best and ghost in each car class are kept under "<id>@<class>", js/play.js ttKey)
  const classes=[...new Set([...CARS,...STREET_EXTRA.values()].map(c=>c.cls))],tts=EVENTS.filter(E=>E.type==="tt");
  const trials=new Set(tts.flatMap(E=>[E.id,...classes.map(c=>ttKey(E,c))]));
  keep(save.rec,new Set([...EVENTS.map(E=>E.id),...trials]));keep(save.radar,new Set(RADARS.map(r=>r.id)));
  keep(save.found,new Set(LANDMARKS.map(l=>l.id)));keep(save.paint,new Set(CARS.map(c=>c.id)));
  keep(save.jobs.runs,new Set(JOBS.map(J=>J.id)));
  for(const k of Object.keys(save.ghost))if(!trials.has(k))delete save.ghost[k];
}
