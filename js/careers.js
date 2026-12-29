// Port Meridien: careers with working hours (Life 2 steps 6 and 7): the Boatyard and its Dock Check shifts, and the Lifeguard and
// Tide Watch. Each career is a row of CAREERS: its own ranks, faults, words and drawing, not new rules (docs/CAREERS.md).
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope.
"use strict";
if(window.__gameOff)throw window.__gameOff;

// Released. It writes the Life 2 `careers` record, which the published Firestore rules accept; false here takes the jobs back, and
// a save that has the record keeps it and goes on backing up (tests: window.__life2Careers=false)
const LIFE2_CAREERS=window.__life2Careers!==false;
// wait: the seconds of play between shifts, longer with the clock stopped in the day, when the hours never close. bonus:
// for no mistakes, less miss for each. gap: between faults. hold, double: how long to hold, and how soon the second tap
const CAREER_RULES={wait:80,stoppedWait:120,bonus:.1,miss:.05,skill:.03,xp:25,gap:.4,hold:1.2,double:.7};
const CAREERS=/** @type {Object<string,any>} */ ({
  boatyard:{
    place:"Blue Keel Boatyard",short:"Boatyard",shift:"Dock Check",skill:"handiness",skillName:"Handiness",open:7,close:16,
    needs:{energy:-18,hygiene:-14,hunger:-8,fun:-4},tools:["Tighten","Patch","Clear"],
    how:["Spot the marked fault on the boat.","Tap Tighten, Patch or Clear to fix it.","Hold amber faults until the ring fills."],
    shut:"The slipway shuts at 16:00. Come back from 07:00.",hours:"The yard is open until 16:00.",pitch:"Fix up boats by day",top:"the yard",
    good:"Fixed",bad:"Slipped up",praise:"careful work",
    // where in the drawing (index.html) a fault can be, in its own units
    scene:"yaBoat",zones:[[258,58],[186,96],[112,100],[52,66]],
    // faults: how many a shift asks for, and the seconds for each. kinds: how they're fixed, in turn
    ranks:[
      {name:"Dock Hand",shifts:0,level:0,pay:270,faults:4,secs:5,kinds:["tap"]},
      {name:"Rigger",shifts:3,level:0,pay:330,faults:5,secs:4.5,kinds:["tap"]},
      {name:"Hull Tech",shifts:8,level:2,pay:410,faults:5,secs:4,kinds:["tap","hold"]},
      {name:"Slipway Lead",shifts:15,level:4,pay:500,faults:6,secs:3.5,kinds:["tap","hold","double"]},
      {name:"Yard Foreman",shifts:25,level:6,pay:610,faults:6,secs:3,kinds:["tap","hold","double"]},
    ],
    // a cue for each tool, in the tools' order
    versions:[
      {name:"Morning Mooring",cues:["Loose cleat","Frayed fender","Tangled line"]},
      {name:"Hull & Bilge",cues:["Loose bolt","Hull crack","Blocked drain"]},
      {name:"Slipway Haul-Out",cues:["Slack winch","Split plank","Weed on hull"]},
    ],
    remarks:["Tide waits for nobody, so check those cleats.","Good work. That hull will see another winter.","Mind the wet planks by the east slipway.",
      "A tight bolt saves a tow back to harbour.","Not bad at all. Kettle's on in the shed.","Salt eats everything here if you let it."],
  },
  lifeguard:{
    place:"Lifeguard Tower",short:"Lifeguard Tower",shift:"Tide Watch",skill:"fitness",skillName:"Fitness",open:8,close:18,
    needs:{energy:-14,hygiene:-6,hunger:-8,social:8},tools:["Whistle","Throw Buoy","All Clear"],
    how:["Watch for the marked swimmer in the bay.","Whistle at rule-breakers. Throw Buoy to anyone in trouble.","All Clear when a swimmer is safe."],
    shut:"The tower closes at 18:00. Back on duty at 08:00.",hours:"The tower is open until 18:00.",pitch:"Keep the bay safe by day",top:"the tower",
    good:"Good call",bad:"Wrong call",praise:"sharp eyes",
    // [x, y, lane]: in the shallows, over the reef and out in the deep
    scene:"yaBay",zones:[[96,117,0],[178,113,0],[262,118,0],[126,80,1],[218,84,1],[288,78,1],[104,42,2],[190,40,2],[270,43,2]],
    // calls: how many of the tools a rank is asked for, each at least once a shift. hint: the mark in the call's own colour
    ranks:[
      {name:"Beach Spotter",shifts:0,level:0,pay:260,faults:4,secs:5,kinds:["tap"],calls:2,hint:true},
      {name:"Shore Guard",shifts:3,level:1,pay:340,faults:5,secs:4.5,kinds:["tap"],calls:3,hint:true},
      {name:"Surf Rescuer",shifts:8,level:3,pay:440,faults:5,secs:3.8,kinds:["tap"],calls:3},
      {name:"Head Lifeguard",shifts:15,level:5,pay:540,faults:6,secs:3.2,kinds:["tap"],calls:3},
    ],
    // lanes: where each cue can be, so that the words agree with the water
    versions:[
      {name:"Calm Morning",cues:["Too far out","Leg cramp","Steady swim"],lanes:[[2],[1,2],[0,1]]},
      {name:"Choppy Tide",cues:["Past the buoys","Rip pull","Strong swim"],lanes:[[2],[1,2],[0,1]]},
      {name:"Busy Cove",cues:["Board drift","Tired float","Play splash"],lanes:[[0,1],[1,2],[0]]},
    ],
    remarks:["Calm eyes make a calm cove. Good shift.","Watch the reef edge when the afternoon breeze lifts.","Half the job is knowing when not to blow the whistle.",
      "Sun's fierce today. Grab water between shifts.","Swimmers barely notice us when we do it right.","Solid scan out there. The bay is in good hands."],
  },
});
const CAREER_KIND={tap:"",hold:"Hold: ",double:"Tap twice: "};

/* ---------- the record ---------- */
// {v:1, active, jobs:{id:{shifts,cool,lastDay}}} in the save's Life 2 extension (js/core.js lifeExtra, lifeCheck). There's
// none until you take a new job: with none, you work at the kitchen. lastDay is kept for later; -1 is "not counted"
const careerRecord=()=>lifeExtra?.careers||{v:1,active:"kitchen",jobs:{}};
const careerActive=()=>LIFE2_CAREERS?careerRecord().active:"kitchen";
const careerJob=id=>careerRecord().jobs[id]||{shifts:0,cool:0,lastDay:-1};
// the whole extension with this career active and these details of its job, or null if the save can't take it
function careerWith(active,id,job){
  if(lifeBlocked)return null;
  const was=careerRecord(),extra=Object.assign(Object.create(null),lifeExtra);
  extra.careers={...was,active,jobs:id?{...was.jobs,[id]:{...careerJob(id),...job}}:was.jobs};
  try{return lifeCheck(JSON.parse(JSON.stringify(extra)))}catch(e){return null}
}
// (asked before a shift begins, with the longest numbers it could write, so a shift that is worked can always be saved)
const careerKeeps=id=>!!careerWith(id,id,{shifts:9999,cool:CAREER_RULES.stoppedWait});
// take a job, or go back to one: the other keeps its rank
function careerTake(id){
  if(!LIFE2_CAREERS||id!=="kitchen"&&!CAREERS[id]||SHIFT.on||WORK.active)return false;
  if(careerActive()===id)return true;
  if(id!=="kitchen"&&!careerKeeps(id)){SHIFT.note="Your save has no room for a new job.";careerRender();return false}
  const extra=careerWith(id,id==="kitchen"?"":id,{});if(!extra)return false;
  lifeExtra=extra;SHIFT.note="";persist();careerRender();
  toast("NEW JOB",id==="kitchen"?"Back at the Market Kitchen":CAREERS[id].ranks[careerRank(id)].name+" at the "+CAREERS[id].short,"gold");return true;
}
function careerRank(id,shifts=careerJob(id).shifts,level=skillLevel(CAREERS[id].skill)){
  const R=CAREERS[id].ranks;let r=0;while(r<R.length-1&&shifts>=R[r+1].shifts&&level>=R[r+1].level)r++;return r;
}
// Handiness makes repairs cheaper and Fitness saves energy (js/core.js SKILL_RATE), so what they add to a wage is counted here
const careerBonus=misses=>Math.max(0,CAREER_RULES.bonus-CAREER_RULES.miss*misses);
const careerPay=(id,misses=0,rank=careerRank(id))=>Math.round(CAREERS[id].ranks[rank].pay*(1+CAREER_RULES.skill*skillLevel(CAREERS[id].skill))*(1+careerBonus(misses)));
function careerRankText(id){
  const C=CAREERS[id],r=careerRank(id),R=C.ranks[r],N=C.ranks[r+1];if(!N)return R.name+": the top of "+C.top+".";
  const n=Math.max(0,N.shifts-careerJob(id).shifts),low=skillLevel(C.skill)<N.level;
  return R.name+". "+N.name+" after "+(n?n+" more shift"+(n===1?"":"s"):"")+(n&&low?" and ":"")+(low?C.skillName+" level "+N.level:"")+".";
}

/* ---------- a shift ---------- */
// cool: the live waits, in fractions of a second; the record keeps whole ones. held, taps: a hold or a double tap under way
const SHIFT={id:"boatyard",panel:false,on:false,rank:0,secs:0,version:0,list:/** @type {{tool:number,zone:number,kind:string}[]} */ ([]),i:0,t:0,gap:0,miss:0,
  held:-1,holdT:0,taps:0,tapT:0,hp:0,flash:"",note:"",done:/** @type {any} */ (null),remark:0,label:"",cool:/** @type {Object<string,number>} */ ({})};
for(const id of Object.keys(CAREERS))SHIFT.cool[id]=careerJob(id).cool;
const careerAt=id=>QUAY[id];
const careerNear=id=>{const at=careerAt(id);return FOOT.on&&!BOAT.on&&!!at&&Math.hypot(FOOT.x-at.x,FOOT.z-at.z)<=FOOT_V.reach};
const careerHours=id=>save.tod>=CAREERS[id].open&&save.tod<CAREERS[id].close;
// one wait for every job, or going round them all would skip it and pay far more than any one of them (0 while they're off)
const careerWait=()=>LIFE2_CAREERS?Math.max(...Object.values(SHIFT.cool)):0;
// why a shift can't start now ("" when it can)
function careerWhy(id){
  const C=CAREERS[id],w=Math.ceil(Math.max(WORK.cool,careerWait()));
  return WANTED.lvl?"Lose the police first":job?"Finish your contract first":ev||testDrive?"Finish what you're doing first":
    !careerHours(id)?(save.todMode===0?C.shut:C.shut+" Your clock is stopped: set TIME to AUTO in the pause menu."):
    w>0?"Next shift in "+w+" s":needOf("energy")<-C.needs.energy?"Too tired for a shift: rest first":"";
}
function careerOpen(id){
  if(!LIFE2_CAREERS||state!=="DRIVE"||!careerNear(id)||SHIFT.panel||TALK.p||SIT.on)return false;
  if(WANTED.lvl){wantedBlock();return false}
  clearInput();FOOT.v=0;TALK.fireHold=true;Object.assign(SHIFT,{id,panel:true,on:false,done:null,note:"",label:""});
  $("yaHow").replaceChildren(...CAREERS[id].how.map(t=>{const li=document.createElement("li");li.textContent=t;return li}));
  show("yard",true);careerRender();$("yaStart").focus();return true;
}
// closing the panel leaves the shift: it's a job to watch, unlike an order in the kitchen
function careerClose(){
  if(!SHIFT.panel)return;SHIFT.on=SHIFT.panel=false;SHIFT.held=-1;SHIFT.done=null;show("yard",false);
  if(state==="DRIVE"&&careerNear(SHIFT.id))$("prompt").focus({preventScroll:true});
}
function careerStart(id){
  if(!LIFE2_CAREERS||!SHIFT.panel||SHIFT.id!==id||SHIFT.on||state!=="DRIVE"||document.hidden||!careerNear(id)||careerActive()!==id)return false;
  if(careerWhy(id)||!careerKeeps(id)){SHIFT.note=careerWhy(id)||"Your save has no room for this job.";careerRender();return false}
  const C=CAREERS[id],rank=careerRank(id),R=C.ranks[rank],list=[],from=Math.floor(Math.random()*R.kinds.length),version=Math.floor(Math.random()*C.versions.length),lanes=C.versions[version].lanes;
  const tools=Array.from({length:R.faults},(_,i)=>i<R.calls?i:Math.floor(Math.random()*(R.calls||3)));
  // never the same place twice running, and every way of fixing one that the rank has comes up
  for(let i=0,zone=-1;i<R.faults;i++){
    const tool=tools.splice(Math.floor(Math.random()*tools.length),1)[0],ok=C.zones.map((_,z)=>z).filter(z=>z!==zone&&(!lanes||lanes[tool].includes(C.zones[z][2])));
    zone=ok[Math.floor(Math.random()*ok.length)];list.push({tool,zone,kind:R.kinds[(from+i)%R.kinds.length]});
  }
  Object.assign(SHIFT,{id,on:true,rank,secs:R.secs,version,list,i:0,t:0,gap:CAREER_RULES.gap,miss:0,
    held:-1,holdT:0,taps:0,tapT:0,hp:HEALTH.hp,flash:"",note:"",done:null,label:""});
  // (the panel takes the focus, not the first tool: its highlight looked like the answer)
  careerRender();$("yaGame").focus({preventScroll:true});return true;
}
function careerNext(ok){
  if(!ok)SHIFT.miss++;
  beep(ok?880:220);Object.assign(SHIFT,{flash:ok?"ok":"no",held:-1,holdT:0,taps:0,t:0,gap:CAREER_RULES.gap});
  if(++SHIFT.i>=SHIFT.list.length)careerFinish();else careerRender();
}
function careerPress(tool){
  if(!SHIFT.on||SHIFT.gap>0)return;const f=SHIFT.list[SHIFT.i];
  if(tool!==f.tool)careerNext(false);
  else if(f.kind==="tap"||f.kind==="double"&&SHIFT.taps)careerNext(true);
  else if(f.kind==="double"){SHIFT.taps=1;SHIFT.tapT=CAREER_RULES.double}
  else{SHIFT.held=tool;SHIFT.holdT=0}
}
function careerRelease(){SHIFT.held=-1;SHIFT.holdT=0}
function careerFinish(){
  const id=SHIFT.id,C=CAREERS[id],before=careerRank(id),pay=careerPay(id,SHIFT.miss,SHIFT.rank),wait=save.todMode===0?CAREER_RULES.wait:CAREER_RULES.stoppedWait;
  // the shift goes into the record before the wage is saved, so the two are kept together
  const extra=careerWith(id,id,{shifts:Math.min(9999,careerJob(id).shifts+1),cool:wait});
  SHIFT.on=false;if(!extra){SHIFT.note="This shift couldn't be saved.";careerRender();return}
  lifeExtra=extra;SHIFT.cool[id]=wait;
  skillAward(C.skill,CAREER_RULES.xp);for(const [k,n] of Object.entries(C.needs))if(NEED_ORDER.includes(k))needsAdd(k,n);
  const after=careerRank(id),bonus=Math.round(careerBonus(SHIFT.miss)*100);
  SHIFT.done={pay,bonus,up:after>before?C.ranks[after].name:"",remark:C.remarks[SHIFT.remark++%C.remarks.length]};
  earn(pay);toast("SHIFT COMPLETE","+"+pay+" CR","gold");if(SHIFT.done.up)toast("PROMOTED",SHIFT.done.up+" · "+careerPay(id,2)+" CR a shift","gold");
  careerRender();$("yaStart").focus();
}
// each step of play (js/life.js needsTick)
function careerTick(dt){
  if(!LIFE2_CAREERS||state!=="DRIVE"||document.hidden||!(dt>0))return;
  for(const id of Object.keys(CAREERS)){
    if(!(SHIFT.cool[id]>0))continue;
    SHIFT.cool[id]=SHIFT.cool[id]-dt<1e-8?0:SHIFT.cool[id]-dt;
    // into the save every ten seconds and at the end, as the kitchen's
    const whole=Math.ceil(SHIFT.cool[id]);
    if(whole%10===0&&whole!==careerJob(id).cool){const extra=careerWith(careerActive(),id,{cool:whole});if(extra){lifeExtra=extra;persist()}}
  }
  if(!SHIFT.panel)return;
  if(!careerNear(SHIFT.id)||WANTED.lvl||SHIFT.on&&HEALTH.hp<SHIFT.hp){careerClose();return}
  if(SHIFT.on){
    if(SHIFT.gap>0)SHIFT.gap=Math.max(0,SHIFT.gap-dt);
    else{
      SHIFT.t+=dt;if(SHIFT.taps&&(SHIFT.tapT-=dt)<=0)SHIFT.taps=0;
      if(SHIFT.held>=0&&(SHIFT.holdT+=dt)>=CAREER_RULES.hold)careerNext(true);
      else if(SHIFT.t>=SHIFT.secs)careerNext(false);
    }
  }
  careerRender();
}
const careerOpenText=C=>String(C.open).padStart(2,"0")+":00 to "+C.close+":00";
// where the jobs are, for the map (js/play.js mapMarkers)
const careerMarks=()=>LIFE2_CAREERS?Object.keys(CAREERS).filter(careerAt).map(id=>({x:careerAt(id).x,z:careerAt(id).z,name:CAREERS[id].place,desc:CAREERS[id].shift+" · "+careerOpenText(CAREERS[id]),kind:"job",act:"place"})):[];
const careerText=id=>CAREERS[id].place+(careerActive()===id?" · "+CAREERS[id].shift:" · a job going");

/* ---------- the panel ---------- */
function careerRender(){
  if(!SHIFT.panel)return;
  const id=SHIFT.id,C=CAREERS[id],mine=careerActive()===id,f=SHIFT.on&&SHIFT.gap<=0?SHIFT.list[SHIFT.i]:null,d=SHIFT.done,why=mine&&!SHIFT.on?careerWhy(id):"";
  // the ring closes in as the time runs out, and fills while an amber fault is held
  if(SHIFT.on){
    const ring=$("yaRing"),left=f?(SHIFT.held>=0?SHIFT.holdT/CAREER_RULES.hold:1-SHIFT.t/SHIFT.secs):0;
    ring.style.strokeDashoffset=String(145*(1-clamp(left,0,1)));
  }
  const cue=f?CAREER_KIND[f.kind]+C.versions[SHIFT.version].cues[f.tool]:SHIFT.on?(SHIFT.flash==="ok"?C.good:SHIFT.flash==="no"?C.bad:"Ready"):"";
  const key=[id,mine,SHIFT.on,SHIFT.i,cue,SHIFT.miss,SHIFT.taps,why,SHIFT.note,!!d,careerRankText(id)].join("|");if(key===SHIFT.label)return;SHIFT.label=key;
  $("yaPlace").textContent=C.place.toUpperCase();$("yaTitle").textContent=SHIFT.on?C.versions[SHIFT.version].name:d?"Shift complete":C.shift;
  $("yaStatus").textContent=SHIFT.on?"":d?"+"+d.pay+" CR"+(d.bonus?", with "+d.bonus+"% for "+C.praise:"")+" · "+C.skillName+" +"+CAREER_RULES.xp:SHIFT.note||why||(mine?C.hours:C.pitch+", "+careerOpenText(C)+". You keep your rank in any job you leave.");
  $("yaRank").textContent=SHIFT.on||d?"":careerRankText(id);
  $("yaDone").textContent=d?(d.up?"Promoted to "+d.up+"! ":"")+"“"+d.remark+"”":"";
  show("yaStatus",!SHIFT.on);show("yaRank",!SHIFT.on&&!d);show("yaHow",!SHIFT.on&&!d&&mine);show("yaDone",!!d);show("yaGame",SHIFT.on);show("yaStart",!SHIFT.on);
  const b=$("yaStart");b.disabled=!!why;
  b.textContent=!mine?"Take the job · "+C.ranks[careerRank(id)].name:/^Next shift/.test(why)?why:"Start "+C.shift+" · "+careerPay(id,2)+" CR";
  $("yaClose").textContent=SHIFT.on?"Leave shift":"Close";
  if(!SHIFT.on)return;
  $("yaCount").textContent=Math.min(SHIFT.i+1,SHIFT.list.length)+" of "+SHIFT.list.length;$("yaCue").textContent=cue;$("yaBonus").textContent="Bonus +"+Math.round(careerBonus(SHIFT.miss)*100)+"%";
  const mark=$("yaMark"),z=C.zones[f?f.zone:0],hint=C.ranks[SHIFT.rank].hint;mark.setAttribute("transform","translate("+z[0]+" "+z[1]+")");
  $("yaGame").className=C.scene+(f?" live "+f.kind:" "+SHIFT.flash)+(f&&SHIFT.taps?" once":"")+(hint?" hints":"")+(hint&&f?" call"+f.tool:"");
  $("yaBay").querySelectorAll(".yaLane").forEach((l,i)=>l.classList.toggle("on",!!f&&z[2]===i));
  C.tools.forEach((t,i)=>{$("ya"+i).textContent=t});
}
const careerButtons=()=>Array.from($("yard").querySelectorAll("button")).filter(b=>b.offsetParent&&!b.disabled);
function careerKey(e,k){
  if(!SHIFT.panel)return false;
  if(e.ctrlKey||e.altKey||e.metaKey||/^f\d+$/.test(k))return true;   // the browser's own keys (as js/work.js workKey)
  const bs=careerButtons(),at=/** @type {any} */ (document.activeElement);
  if(k==="tab"){if(bs.length)bs[(bs.indexOf(at)+(e.shiftKey?-1:1)+bs.length)%bs.length].focus()}
  else if(!e.repeat){
    const tool=/^[1-3]$/.test(k)?Number(k)-1:(k==="enter"||k===" ")?["ya0","ya1","ya2"].indexOf(at?.id):-1;
    if(tool>=0)careerPress(tool);
    else if((k==="enter"||k===" ")&&bs.includes(at))at.click();
    else if(k==="escape"||k==="e")careerClose();
    else if(k==="p"){careerClose();pauseOn()}
  }
  e.preventDefault();return true;
}
// (down: whether A is held, for the amber faults)
function careerPad(hit,down){
  if(hit(1)){careerClose();return}
  if(hit(9)){careerClose();pauseOn();return}
  const bs=careerButtons(),i=bs.indexOf(/** @type {any} */ (document.activeElement)),d=hit(12)||hit(14)?-1:hit(13)||hit(15)?1:0;
  if(bs.length&&d)bs[(i+d+bs.length)%bs.length].focus();
  else if(hit(0)&&i>=0){const tool=["ya0","ya1","ya2"].indexOf(bs[i].id);if(tool>=0)careerPress(tool);else bs[i].click()}
  if(!down&&SHIFT.held>=0)careerRelease();
}
show("lgJobs",LIFE2_CAREERS);
$("yaStart").onclick=()=>{const id=SHIFT.id;if(careerActive()!==id)careerTake(id);else{SHIFT.done=null;careerStart(id)}};
$("yaClose").onclick=careerClose;
// the tools answer to the press, not the click, so that one can be held. A screen reader's own click has no press before it
[0,1,2].forEach(i=>{
  const b=$("ya"+i);let pressed=false;
  b.addEventListener("pointerdown",e=>{if(e.button)return;pressed=true;careerPress(i)});
  b.addEventListener("click",e=>{if(!pressed&&e.detail===0){careerPress(i);if(SHIFT.on&&SHIFT.held===i)careerNext(true)}pressed=false});
});
for(const type of["pointerup","pointercancel","blur"])addEventListener(type,()=>{if(SHIFT.held>=0)careerRelease()});
addEventListener("keyup",e=>{if(SHIFT.held>=0&&/^([1-3]|Enter| )$/.test(e.key))careerRelease()});
