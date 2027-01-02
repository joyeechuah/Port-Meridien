// Port Meridien: Shared helpers, the car list, the save, the renderer, the sky and the day and night.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope (see docs/CODE_LAYOUT.md).
"use strict";
/* ================================================================ UTIL */
// an element by its id. Typed loosely for the type check (npm run typecheck): the game uses it for every kind of
// element, from inputs to canvases, without casting each one
/** @type {(id: string) => any} */
const $=id=>document.getElementById(id);
const TAU=Math.PI*2;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(e0,e1,x)=>{const t=clamp((x-e0)/(e1-e0),0,1);return t*t*(3-2*t)};
const wrapA=a=>a-TAU*Math.round(a/TAU);
const rnd=(i,k)=>{const x=Math.sin(i*12.9898+k*78.233)*43758.5453;return x-Math.floor(x)};
const isTouch=matchMedia("(pointer:coarse)").matches;
if(isTouch){document.body.classList.add("touch");document.getElementById("ghint").textContent="Tap a car to select it, tap it again to drive · drag to look around"}
function loadFailed(message){
  $("lf").parentNode.classList.add("hide");
  $("lmsg").textContent=message;
  $("lretry").classList.remove("hide");
  $("lretry").onclick=()=>location.reload();
}
// If the game can't run here (no three.js, or no WebGL), it says so and goes no further. In one script that was a
// return; across scripts, gameOff() stops this one and every later script stops at its first line. The stop isn't
// an error, so nothing is reported for it
const GAME_OFF={toString:()=>"Port Meridien can't run in this browser"};
addEventListener("error",e=>{if(e.error===GAME_OFF)e.preventDefault()});
function gameOff(){window.__gameOff=GAME_OFF;throw GAME_OFF}
if(typeof THREE==="undefined"){loadFailed("The 3D engine didn't load. Check your connection and reload the page.");gameOff()}
{let gl=null;try{const t=document.createElement("canvas");gl=t.getContext("webgl2")||t.getContext("webgl");const lc=gl&&gl.getExtension("WEBGL_lose_context");if(lc)lc.loseContext()}catch(e){}
 if(!gl){loadFailed("This browser or device can't show 3D graphics (WebGL is off or not supported). Enable hardware acceleration or open the game in a browser with WebGL support.");gameOff()}}
const V3=THREE.Vector3;
const fmtCr=n=>Math.round(n).toLocaleString("en-US");
// rounded once to hundredths, then split, so 59.999 reads 1:00.00 rather than 0:60.00
const fmtT=t=>{const c=Math.round(Math.max(0,t)*100),m=Math.floor(c/6000),s=Math.floor(c/100)%60,h=c%100;return m+":"+String(s).padStart(2,"0")+"."+String(h).padStart(2,"0")};

/* ================================================================ CARS
   Classes run from A1 (slowest) to A7 (hypercars).
   shape picks the body silhouette, wing the rear spoiler. */
const CARS=[
 {id:"golf",mk:"Veltren",md:"Kest 25",yr:2009,cls:"A1",price:25000,top:238,acc:.42,grip:.78,body:0xf1f1ef,shape:"hatch",wing:"lip"},
 {id:"mini",mk:"Brindle",md:"Pip S",yr:2014,cls:"A1",price:28000,top:228,acc:.44,grip:.84,body:0x0d5a34,shape:"hatch",wing:"lip"},
 {id:"mx5",mk:"Aokira",md:"Yuzora 2",yr:2016,cls:"A1",price:30000,top:214,acc:.40,grip:.88,body:0xb3121a,shape:"roadster",wing:"none"},
 {id:"mustang",mk:"Rookwell",md:"Rangeback",yr:2015,cls:"A2",price:48000,top:250,acc:.56,grip:.72,body:0x1e3f8c,shape:"muscle",wing:"lip"},
 {id:"challenger",mk:"Darrow",md:"Brawler 8",yr:2010,cls:"A2",price:52000,top:274,acc:.60,grip:.68,body:0xe8761a,shape:"muscle",wing:"lip"},
 {id:"tt",mk:"Veltren",md:"Arc 6",yr:2010,cls:"A2",price:56000,top:250,acc:.58,grip:.84,body:0x2c6fd1,shape:"roadster",wing:"none"},
 {id:"m3",mk:"Veltren",md:"Vektor 4",yr:2021,cls:"A2",price:70000,top:290,acc:.66,grip:.84,body:0x5a6b7a,shape:"gt",wing:"lip"},
 {id:"rrsport",mk:"Brindle",md:"Moorland",yr:2018,cls:"A3",price:85000,top:283,acc:.60,grip:.70,body:0x2a2d31,shape:"suv",wing:"none"},
 {id:"gtr",mk:"Aokira",md:"Kazan 6",yr:2017,cls:"A3",price:95000,top:315,acc:.78,grip:.90,body:0x8d939a,shape:"gt",wing:"mid"},
 {id:"amggt",mk:"Veltren",md:"Strahl R",yr:2019,cls:"A3",price:120000,top:318,acc:.76,grip:.90,body:0x4f6b2a,shape:"gt",wing:"mid"},
 {id:"cayenne",mk:"Kessler Vale",md:"Cairn X",yr:2022,cls:"A3",price:130000,top:300,acc:.74,grip:.78,body:0xd8d8dc,shape:"suv",wing:"none"},
 {id:"viper",mk:"Darrow",md:"Fang 10",yr:2008,cls:"A4",price:140000,top:325,acc:.74,grip:.78,body:0xb3121a,shape:"gt",wing:"lip"},
 {id:"vantage",mk:"Wychford",md:"Linden R",yr:2021,cls:"A4",price:150000,top:314,acc:.74,grip:.88,body:0x00693a,shape:"gt",wing:"mid"},
 {id:"dbs",mk:"Wychford",md:"Ardley",yr:2009,cls:"A4",price:165000,top:307,acc:.72,grip:.86,body:0xa9aeb4,shape:"gt",wing:"none"},
 {id:"r8",mk:"Veltren",md:"Arc 10",yr:2020,cls:"A4",price:175000,top:324,acc:.82,grip:.92,body:0xf1f1ef,shape:"super",wing:"lip"},
 {id:"urus",mk:"Orsini Vale",md:"Torra",yr:2019,cls:"A5",price:210000,top:305,acc:.80,grip:.80,body:0xf0c419,shape:"suv",wing:"lip"},
 {id:"gt3",mk:"Kessler Vale",md:"Ridge RS",yr:2022,cls:"A5",price:220000,top:296,acc:.82,grip:1.00,body:0xd8d8dc,shape:"gt",wing:"big"},
 {id:"f488",mk:"Bellora",md:"Ventra S",yr:2016,cls:"A5",price:245000,top:325,acc:.86,grip:.92,body:0xc0141a,shape:"roadster",wing:"none"},
 {id:"huracan",mk:"Orsini Vale",md:"Lucciora",yr:2017,cls:"A6",price:280000,top:325,acc:.88,grip:.94,body:0xe8821a,shape:"super",wing:"big"},
 {id:"mclaren",mk:"Wychford",md:"Needle LT",yr:2021,cls:"A6",price:350000,top:330,acc:.92,grip:.95,body:0xff6a00,shape:"super",wing:"big"},
 {id:"apollo",mk:"Kessler Vale",md:"Erzhorn S",yr:2008,cls:"A6",price:390000,top:360,acc:.90,grip:.96,body:0xf0b81a,shape:"super",wing:"big"},
 {id:"ccx",mk:"Kjolvar",md:"Hvarn",yr:2006,cls:"A7",price:450000,top:395,acc:.94,grip:.90,body:0x232427,shape:"super",wing:"mid"},
 {id:"sf90",mk:"Bellora",md:"Fulmine H",yr:2020,cls:"A7",price:480000,top:340,acc:.96,grip:.92,body:0xcc1100,shape:"super",wing:"lip"},
 {id:"chiron",mk:"Valcresse",md:"Lumenne",yr:2021,cls:"A7",price:750000,top:440,acc:1.00,grip:.82,body:0x14267a,shape:"super",wing:"lip"},
];
// Cars taken from traffic aren't yours: each stands in under a made-up id ("st0"...) that borrows a model and its
// figures from one of the game's cars, in the traffic car's colour. They never reach the save or the garage.
const STREET_EXTRA=new Map([
  ["van",{id:"van",mk:"Meridien",md:"Cargo Van",yr:2022,cls:"C1",price:0,top:176,acc:.42,grip:.64,body:0xedece6,shape:"sedan",glbShape:"van",wing:null}]
]);
const LEFT=[];           // cars standing in the world that nobody is driving (see ON FOOT, taking cars)
const STREET=new Map();   // made-up id -> {base: the car it borrows from, paint, car: that car's data under the made-up id}
const carById=id=>{const st=STREET.get(id);return st?st.car:STREET_EXTRA.get(id)||CARS.find(c=>c.id===id)||CARS[0]};
/* car customisation: every option is an index into its list; a car's save keeps only what differs from stock */
const MOD_OPTS={
  fin:{n:"FINISH",p:4000,o:["METALLIC","GLOSS","MATTE","PEARL"]},
  roof:{n:"ROOF",p:2500,o:["BODY","BLACK","WHITE","GRAPHITE"]},
  rim:{n:"RIMS",p:5000,o:["STOCK","Y-SPOKE","10-SPOKE","5-SPOKE","SPLIT","7-SPOKE","6-SPOKE"]},
  rimC:{n:"RIM COLOUR",p:1500,o:["SILVER","BLACK","GUNMETAL","GOLD","WHITE","BRONZE","RED","BLUE"]},
  cal:{n:"BRAKE CALIPERS",p:1000,o:["STOCK","RED","YELLOW","BLACK","BLUE","GREEN","ORANGE"]},
  wing:{n:"SPOILER",p:6000,o:["STOCK","NONE","LIP","MID","BIG"]},
  exh:{n:"EXHAUST TIPS",p:3000,o:["STOCK","TWIN","QUAD","CENTRE"]},
  exhC:{n:"TIP FINISH",p:1000,o:["CHROME","BLACK","TITANIUM"]},
  exhS:{n:"EXHAUST SOUND",p:4500,o:["STOCK","SPORT"]},
  liv:{n:"LIVERY",p:3500,o:["NONE","TWIN STRIPES","SIDE STRIPE","RACE NUMBER"]},
  livC:{n:"LIVERY COLOUR",p:0,o:["WHITE","BLACK","RED","YELLOW","BLUE","GREEN"]},
  num:{n:"NUMBER",p:0},
  tint:{n:"WINDOW TINT",p:1500,o:["LIGHT","DARK","LIMO"]},
  plate:{n:"NUMBER PLATE",p:500}
};
const MOD_STOCK={fin:0,roof:0,rim:0,rimC:0,cal:0,wing:0,exh:0,exhC:0,exhS:0,liv:0,livC:0,num:7,tint:1,plate:"PM 2026"};
const MOD_ROOF=[null,0x0d0e10,0xf2f2f0,0x3a3d42],MOD_RIMS=[null,"y5","ten","five","split","seven","six"];
const MOD_RIMC=[0xc4c8cd,0x15161a,0x55595f,0xc9a14a,0xeceeee,0x8a5a3a,0xb3121a,0x1d4aa8];
const MOD_CAL=[null,0xc8141a,0xf2c200,0x18191c,0x1f5fd0,0x1f9a4a,0xf07a10],MOD_WING=[null,"none","lip","mid","big"];
const MOD_EXHC=[0xe6e8ea,0x1a1b1e,0x6c6fa6],MOD_LIVC=[0xf4f4f2,0x111214,0xc8141a,0xf2c200,0x1f5fd0,0x1f9a4a],MOD_TINT=[0x34424d,0x0c1115,0x020304];
// a car's customisation (stock where it has none), and what changing from one to another costs: each option changed
// is paid once; the livery's colour and number come with the livery
const modsOf=id=>Object.assign({},MOD_STOCK,save.mods[id]||{});
function modCost(a,b){let c=0;const liv=a.liv!==b.liv||(b.liv>0&&(a.livC!==b.livC||(b.liv===3&&a.num!==b.num)));
  for(const k in MOD_OPTS){if(k==="livC"||k==="num")continue;if(k==="liv"?liv:a[k]!==b[k])c+=MOD_OPTS[k].p}return c}
const PAINTS=[0xf1f1ef,0x141518,0xa9aeb4,0x5a6168,0xc0141a,0xe8761a,0xf0c419,0x1d4aa8,0x2c8ad8,0x0d6b3c];
const STARTERS=["golf","mx5","mustang","rrsport","gtr"];
const GARAGE_CAP=12;

/* ================================================================ SAVE */
const SAVE_KEY="port-meridien-v1";
const OUTFITS=[
  {id:"palms",name:"Harbour palms",detail:"Palm-print shirt · sand chinos",shirt:0x327e76,pants:0xc3aa88,trim:0xf1e0b4},
  {id:"stripe",name:"Boardwalk stripe",detail:"Coral striped tee · dark denim",shirt:0xaf5a53,pants:0x394c59,trim:0xffcfaa},
  {id:"club",name:"Night shift",detail:"Ink jacket · ivory trousers",shirt:0x323958,pants:0xd9ccae,trim:0xcaa57f}
];
// what each of the four needs (js/life.js) starts at, out of 100
const NEEDS_START={energy:80,hunger:75,fun:65,social:65};
// Active slots hold catalogue ids. Only completed wants count towards cloud progress.
const WANT_CATALOG=[
  {id:"meet",label:"Talk to someone new",cr:600},{id:"friendly",label:"Reach Friendly with someone",cr:1000},
  {id:"race",label:"Finish a race",cr:1200},{id:"shift",label:"Finish a kitchen shift",cr:1000},
  {id:"landmark",label:"Discover a landmark",cr:900},{id:"photo",label:"Take a photo",cr:400},
  {id:"place",label:"Place a new piece of furniture",cr:650},{id:"home",label:"Have a snack or play at home",cr:500},
  {id:"walk",label:"Walk 500 m",cr:750},{id:"level",label:"Gain a skill level",cr:1500},
  {id:"repair",label:"Repair real damage",cr:800},{id:"promote",label:"Get a promotion at the kitchen",cr:1500},
  {id:"gift",label:"Give someone a gift",cr:700},
  {id:"contractPromotion",label:"Earn a driving contract promotion",cr:1500}
];
const wantIds=WANT_CATALOG.map(w=>w.id);
function wantsClean(raw){
  const data=raw&&typeof raw==="object"&&!Array.isArray(raw)&&raw.v===1?raw:{};
  const active=[],completed={};
  if(Array.isArray(data.active))for(const id of data.active.slice(0,3)){
    if(wantIds.includes(id)&&!active.includes(id))active.push(id);
  }
  for(const id of ["meet","walk","friendly"])if(active.length<3&&!active.includes(id))active.push(id);
  for(const id of wantIds){
    const n=data.completed?.[id];
    if(Object.prototype.hasOwnProperty.call(data.completed||{},id)&&Number.isSafeInteger(n)&&n>0)completed[id]=Math.min(n,1e9);
  }
  const today=Math.floor(Date.now()/86400000);
  const day=Number.isSafeInteger(data.day)&&data.day>=0?Math.min(today,data.day):-1;
  const metres=active.includes("walk")&&Number.isFinite(data.metres)?clamp(data.metres,0,499.999):0;
  return {v:1,active,completed,day,metres,extra:day>=0&&data.extra===true};
}
// The day's rerolls, when the player chooses between two saves of the same account: those used on the side that's dropped
// count on the side that's kept (either choice gave them back: Codex's audit). Its three wants, and how far they've got,
// stay its own. Another account has its own day (other)
function wantsUsed(kept,dropped,other){
  const a=wantsClean(kept),b=wantsClean(dropped);
  if(a.day===b.day&&a.extra===b.extra||!other&&(a.day>b.day||a.day===b.day&&a.extra))return kept;
  return Object.assign({},kept,a,{day:b.day,extra:b.extra});
}
function wantsSync(remoteRaw){
  const local=save.wants,remote=wantsClean(remoteRaw);
  if(remote.day>local.day||remote.day===local.day&&remote.extra&&!local.extra){
    local.extra=remote.extra;
    local.day=remote.day;local.active=remote.active;local.metres=remote.metres;return true;
  }
  if(local.day===remote.day&&local.active.includes("walk")&&remote.active.includes("walk")&&remote.metres>local.metres){
    local.metres=remote.metres;return true;
  }
  return false;
}
// (no promotion to want once you're the kitchen's head chef)
// (a want that can't be done any more is never drawn, and one already on the list gives way: someone new to meet once
// all sixteen are met, a landmark once the passport is complete, a skill level once every skill is at 10; Codex's audit)
const wantOpen=id=>{
  if(id==="promote")return typeof workRank!=="function"||workRank()<WORK_RANKS.length-1;
  if(id==="contractPromotion")return typeof contractRank!=="function"||contractRank()<CONTRACT_RANKS.length-1;
  if(id==="meet")return typeof PEOPLE==="undefined"||PEOPLE.some(p=>!(save.rel&&save.rel[p.id]&&save.rel[p.id].n>0));
  // (it's earned as somebody becomes Friendly, so not once all sixteen are)
  if(id==="friendly")return typeof PEOPLE==="undefined"||PEOPLE.some(p=>!(save.rel&&save.rel[p.id]&&save.rel[p.id].f>=15));
  if(id==="landmark")return typeof foundCount!=="function"||typeof LANDMARKS==="undefined"||!LANDMARKS.length||foundCount()<LANDMARKS.length;
  if(id==="level")return typeof skillLevel!=="function"||!save.skills||Object.keys(save.skills).filter(k=>k!=="v").some(k=>skillLevel(k)<10);
  return true;
};
function wantDraw(exclude){
  const choices=wantIds.filter(id=>!exclude.includes(id)&&wantOpen(id));
  return choices[Math.floor(Math.random()*choices.length)];
}
// A want drawn to replace one just done can't be done by the same action, only by a later one: a shift that also
// levelled Cooking used to pay for a "Gain a skill level" drawn that instant, and a promotion could follow it. The new
// slot opens once the action's code has run (a microtask)
const wantFresh=new Set();
const wantFreshMark=slot=>{if(!wantFresh.size)Promise.resolve().then(()=>wantFresh.clear());wantFresh.add(slot)};
// a want that can't be done any more (a promotion, once you're head chef) gives way to another, drawn now
function wantsTidy(){const w=save.wants;let n=0;
  for(let i=0;i<w.active.length;i++)if(!wantOpen(w.active[i])){w.active[i]=wantDraw(w.active);wantFreshMark(i);n++}
  return n>0}
function wantPay(item){return Math.round(item.cr*(save.traits?.ids.includes("freeSpirit")?1.2:1))}
// (a day ahead of the clock, which was put back while playing, is today from then on, as on loading: kept, it held the
// rerolls back until that later day came, and the button said tomorrow every day until then. The traits' day too)
function rerollAvailable(w,today){if(w.day>today)w.day=today;return w.day<today||w.day===today&&!w.extra&&!!save.traits?.ids.includes("freeSpirit")}
function wantEvent(id,metres=0){
  const w=save.wants,slot=w.active.indexOf(id);
  if(slot<0||wantFresh.has(slot))return false;
  if(id==="walk"){
    if(!Number.isFinite(metres)||metres<=0)return false;
    w.metres+=metres;if(w.metres<500)return false;w.metres=0;
  }
  const item=WANT_CATALOG.find(it=>it.id===id);
  w.active[slot]=wantDraw(w.active);w.completed[id]=Math.min(1e9,(w.completed[id]||0)+1);
  wantFreshMark(slot);
  const pay=wantPay(item);save.cr+=pay;updateMoney();toast("WANT COMPLETE",item.label+" · +"+fmtCr(pay)+" CR","gold");
  return true;
}
function wantsReroll(){
  const w=save.wants,today=Math.floor(Date.now()/86400000);
  if(state!=="PAUSE"||tabIdle||document.hidden||!rerollAvailable(w,today))return false;
  const previous=w.active.slice(),next=[];
  while(next.length<3)next.push(wantDraw(previous.concat(next)));
  w.extra=w.day===today;w.active=next;w.day=today;w.metres=0;persist();return true;
}
const SKILL_RATE={driving:.02,cooking:.03,charisma:.04,fitness:-.03,photography:.02,handiness:-.03};
const TRAITS={
  foodie:["Foodie","Cooking XP +25%. Hunger falls 15% faster.","cooking"],
  gearhead:["Gearhead","Driving XP +25%. Roadside repairs cost 10% less.","driving"],
  athletic:["Athletic","Fitness XP +25%. Energy falls 10% slower on foot.","fitness"],
  outgoing:["Outgoing","Charisma XP +25%. Social falls 15% faster.","charisma"],
  homebody:["Homebody","Home activities restore 20% more. Fun falls 10% faster away from home.",""],
  shutterbug:["Shutterbug","Photography XP +25%. Six rewarded photos per day.","photography"],
  handy:["Handy","Handiness XP +25%. Home snacks give double Cooking XP.","handiness"],
  freeSpirit:["Free spirit","Wants pay 20% more. Two rerolls per day.",""]
};
function traitsClean(raw){
  const valid=raw?.v===1&&!Array.isArray(raw),ids=Object.keys(TRAITS).filter(id=>valid&&Array.isArray(raw.ids)&&raw.ids.includes(id)).slice(0,2);
  const day=valid&&Number.isSafeInteger(raw.day)&&raw.day>=0?Math.min(raw.day,Math.floor(Date.now()/86400000)):-1;
  return {v:1,ids,day};
}
function traitsLocked(today=Math.floor(Date.now()/86400000)){const t=save.traits;if(t.day>today)t.day=today;return t.day>=today}
function traitsApply(ids){
  const today=Math.floor(Date.now()/86400000),old=save.traits;
  if(state!=="PAUSE"||tabIdle||document.hidden||traitsLocked(today)||!Array.isArray(ids)||ids.length>2)return false;
  const next=traitsClean({v:1,ids,day:today});
  if(next.ids.length!==ids.length||next.ids.join()===old.ids.join())return false;
  save.traits=next;persist();return true;
}
function hasTrait(id){return !!save.traits?.ids.includes(id)}
const skillThreshold=level=>25*level*(level+1);
function skillsClean(raw){
  const valid=raw&&typeof raw==="object"&&!Array.isArray(raw)&&raw.v===1;
  const clean={v:1,driving:0,cooking:0,charisma:0,fitness:0,photography:0,handiness:0};
  for(const k of Object.keys(SKILL_RATE)){
    const xp=valid&&Object.prototype.hasOwnProperty.call(raw,k)?raw[k]:0;
    clean[k]=Number.isFinite(xp)?clamp(Math.floor(xp),0,skillThreshold(10)):0;
  }
  return clean;
}
function skillLevel(k){
  const xp=save.skills[k];let level=0;
  while(level<10&&xp>=skillThreshold(level+1))level++;
  return level;
}
function skillFactor(k){return 1+SKILL_RATE[k]*skillLevel(k)}
// Units of 1/400 XP stay in this session. Each skill carries its own change of mood.
const skillCarry={driving:0,cooking:0,charisma:0,fitness:0,photography:0,handiness:0};
// (Happy, Confident, Inspired, Energised and Pumped are feelings: something that has just happened, js/life.js feel.
// Pumped is for your legs, js/people.js footRun: it leaves the skills at their usual rate)
const MOOD_SKILL={Confident:"driving",Inspired:"photography",Energised:"fitness"};
function moodPercent(mood,k){
  if(mood==="Happy")return 125;
  if(mood==="Content"||mood==="Fresh")return 115;
  if(mood==="Lonely"&&k==="charisma")return 150;
  if(MOOD_SKILL[mood])return MOOD_SKILL[mood]===k?150:100;
  return mood==="Okay"||mood==="Pumped"?100:85;
}
function skillAward(k,xp){
  const before=skillLevel(k);
  const boosted=save.traits?.ids.some(id=>TRAITS[id][2]===k);
  const scaled=xp*moodPercent(needsMood(),k)*(boosted?5:4)+skillCarry[k];
  save.skills[k]=Math.min(skillThreshold(10),save.skills[k]+Math.floor(scaled/400));
  skillCarry[k]=save.skills[k]===skillThreshold(10)?0:scaled%400;
  const after=skillLevel(k);if(after>before)wantEvent("level");
  for(let level=before+1;level<=after;level++)toast("SKILL LEVEL UP",k[0].toUpperCase()+k.slice(1)+" · level "+level,"gold");
  // Cooking from anywhere (a snack at home too) can take you to the kitchen's next rank (js/work.js); a shift settles
  // its own promotion once its XP and its count are both in
  if(k==="cooking"&&typeof workRankCheck==="function"&&!WORK.batch&&workRankCheck())workPromotedToast();
}
// Distance remainders belong to this session. Teleports never enter the physics/footstep samples.
const skillMetres={driving:0,fitness:0};
function skillDistance(k,metres){
  if(!(metres>0)||!Number.isFinite(metres)||skillLevel(k)===10)return;
  const interval=k==="driving"?250:50;
  skillMetres[k]+=metres;
  if(skillMetres[k]>=interval){
    const xp=Math.floor(skillMetres[k]/interval);skillMetres[k]%=interval;skillAward(k,xp);persist();
  }
}
// the UTC day of the photos counted, and how many. A day still to come (the clock was set ahead, here or on another
// device) is taken as today with its count, on loading, from the account and at a capture: putting the clock right
// then neither blocks the photos until that day nor gives five more
// who has had a gift from you today (js/life.js talkGift), once a day each, by UTC day: another day's list is as good
// as none, and a day still to come (a clock put back) counts as today
// everyone who has ever had a gift from you (the Generous aspiration, js/progress.js): their ids, once each, in order
function giftedClean(raw){return Array.isArray(raw)?[...new Set(raw.slice(0,64).filter(id=>Number.isInteger(id)&&id>=0&&id<16))].sort((a,b)=>a-b):[]}
function giftClean(raw){
  const today=Math.floor(Date.now()/86400000),none={v:1,day:-1,ids:/** @type {number[]} */ ([])};
  if(!raw||typeof raw!=="object"||raw.v!==1||!Number.isSafeInteger(raw.day)||raw.day<0)return none;
  const ids=[];if(Array.isArray(raw.ids))for(const id of raw.ids.slice(0,32))if(Number.isInteger(id)&&id>=0&&id<16&&!ids.includes(id))ids.push(id);
  return {v:1,day:Math.min(raw.day,today),ids};
}
// Daily allowances from the same account travel across devices, even when progress compares equal.
function giftSync(local,remote,other){
  const a=giftClean(local),b=giftClean(remote);
  if(other||b.day>a.day)return b;
  if(a.day>b.day)return a;
  return {v:1,day:a.day,ids:[...new Set([...a.ids,...b.ids])].sort((x,y)=>x-y)};
}
function photoDayClean(raw){
  const today=Math.floor(Date.now()/86400000);
  return Number.isSafeInteger(raw?.day)&&raw.day>=0&&Number.isInteger(raw.count)?
    {day:Math.min(raw.day,today),count:clamp(raw.count,0,6)}:{day:0,count:0};
}
function skillPhoto(){
  const today=Math.floor(Date.now()/86400000),record=save.photoDay;
  if(today>record.day){record.day=today;record.count=0}else if(today<record.day)record.day=today;
  if(record.count>=(hasTrait("shutterbug")?6:5))return false;
  record.count++;skillAward("photography",10);persist();return true;
}
function workClean(w){
  const valid=w&&typeof w==="object"&&!Array.isArray(w)&&w.v===1;
  const value=(k,max)=>valid&&Number.isFinite(w[k])?clamp(w[k],0,max):0;
  return {v:1,completed:Math.floor(value("completed",9999)),cool:Math.ceil(value("cool",120))};
}
const POSTCARD_REWARD=12000, POSTCARD_RADIUS=2.5;
const POSTCARDS=[
  {id:"summit",title:"The Ridge Line",place:"Crown Ridge Summit",x:-229.7,z:-164.5},
  {id:"sentinel",title:"Rock at Dusk",place:"Sentinel Rock Lookout",x:-740.3,z:650.3},
  {id:"switchback",title:"One More Bend",place:"The Hairpin",x:-115.2,z:-355.9},
  {id:"north-cape",title:"North Wind",place:"North Cape",x:221.4,z:-911.2},
  {id:"south-cape",title:"Southern Light",place:"South Cape",x:28.7,z:795.7},
  {id:"east-cape",title:"First Light",place:"East Cape",x:998.7,z:175.9},
  {id:"west-cape",title:"Last Light",place:"West Cape",x:-851.0,z:250.3},
  {id:"eastbank",title:"Postmarked Eastbank",place:"Eastbank",x:461.8,z:-511.4},
  {id:"cedar",title:"The Cedar Road",place:"Cedar Heights",x:-506.7,z:456.2},
  {id:"common",title:"Common Ground",place:"North Common",x:-95.1,z:-677.5},
  {id:"cove",title:"Cove in Blue",place:"East Cove",x:603.1,z:-390.2},
  {id:"north-point",title:"The Long Way Home",place:"North Point",x:-23.6,z:-829.3}
];
function postcardsClean(raw){
  if(!Array.isArray(raw))return [];
  const ids=new Set(raw.slice(0,64));
  return POSTCARDS.filter(card=>ids.has(card.id)).map(card=>card.id);
}
const CHAR2_SLOTS = ["hair", "top", "outer", "bottom", "shoes"];
const CHAR2_SHIRTS = new Set(["default", "light", "dark", "coral"]);
const CHAR2_UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const CHAR2_MAX_BYTES = 2048;

/** @param {unknown} value */
function char2Object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Boot and both snapshot writers use only this envelope check. In particular, a v1
// record is as opaque to those callers as a record from a future version.
/** @param {any} raw */
function char2StorageJSON(raw) {
  if (!char2Object(raw) || !Object.prototype.hasOwnProperty.call(raw, "v") || !Number.isSafeInteger(raw.v) || raw.v < 1) return null;
  try {
    const json = JSON.stringify(raw, (key, value) => {
      if (CHAR2_UNSAFE_KEYS.has(key) || (typeof value === "number" && !Number.isFinite(value))) {
        throw new TypeError("Invalid appearance JSON");
      }
      return value;
    });
    if (!json || json.length > CHAR2_MAX_BYTES || new TextEncoder().encode(json).length > CHAR2_MAX_BYTES) return null;
    return json;
  } catch {
    return null;
  }
}

/** @param {unknown} value */
function char2Id(value) {
  return typeof value === "string" && /^[a-z][a-z0-9_-]{0,23}$/.test(value) && !CHAR2_UNSAFE_KEYS.has(value);
}

/** @param {any} raw */
function char2Clean(raw) {
  const json = char2StorageJSON(raw);
  if (json === null) return null;
  const record = JSON.parse(json);
  if (record.v !== 1) return record;
  if (record.body !== "masc" && record.body !== "fem") delete record.body;
  if (!CHAR2_SHIRTS.has(record.shirt)) delete record.shirt;
  if (!char2Object(record.outfit)) delete record.outfit;
  if (!char2Object(record.colors)) delete record.colors;
  for (const slot of CHAR2_SLOTS) {
    if (record.outfit) {
      const style = record.outfit[slot];
      if (!char2Id(style) || (slot === "outer" ? style === "default" : style === "none")) {
        delete record.outfit[slot];
      }
    }
    if (record.colors && !char2Id(record.colors[slot])) delete record.colors[slot];
  }
  return record;
}

/**
 * @param {any} raw
 * @param {{styles: Record<string, Set<string>>, colors: Set<string>, fallback: {body: string, shirt: string, outfit: Record<string, string>, colors: Record<string, string>}}} availability
 */
function char2ResolveForRender(raw, { styles, colors, fallback }) {
  const record = char2Clean(raw);
  if (record?.v !== 1) return null;
  const outfit = {}, resolvedColors = {};
  for (const slot of CHAR2_SLOTS) {
    const style = record.outfit?.[slot];
    const color = record.colors?.[slot];
    const baseStyle = slot === "outer" ? "none" : "default";
    outfit[slot] = style === baseStyle || styles[slot]?.has(style) ? style : fallback.outfit[slot];
    resolvedColors[slot] = color === "default" || colors.has(color) ? color : fallback.colors[slot];
  }
  return { v: 1, body: record.body ?? fallback.body, shirt: record.shirt ?? fallback.shirt, outfit, colors: resolvedColors };
}

/** @param {any} raw */
function char2Complete(raw) {
  const record = char2Clean(raw);
  if (record?.v !== 1 || !record.body || !record.shirt ||
      !CHAR2_SLOTS.every(slot => record.outfit?.[slot] && record.colors?.[slot])) return null;
  return record;
}

/**
 * @param {{outfit: string, char2?: unknown}} snapshot
 * @param {Record<string, unknown>} recipes
 */
function char2FromLegacy(snapshot, recipes) {
  const existing = char2Clean(snapshot.char2);
  if (existing) return existing;
  const outfit = snapshot.outfit;
  return OUTFITS.some(item => item.id === outfit) && Object.prototype.hasOwnProperty.call(recipes, outfit) ? char2Complete(recipes[outfit]) : null;
}

/**
 * @template {{char2?: unknown}} T
 * @param {T} snapshot
 * @param {unknown} appearance
 */
function buildChar2Candidate(snapshot, appearance) {
  const next = char2Complete(appearance);
  const existing = char2Clean(snapshot.char2);
  if (!next || (existing && existing.v !== 1)) return null;
  const char2 = {
    ...existing,
    ...next,
    outfit: { ...existing?.outfit, ...next.outfit },
    colors: { ...existing?.colors, ...next.colors },
  };
  return char2StorageJSON(char2) === null ? null : { ...snapshot, char2 };
}

/* 5B local appearance mirror (docs/CHARACTER_5B_PLAN.md, "Local mirror protocol"). Each owner keeps the last
   appearance it committed under a key no older build writes, so an older tab saving a whole save without char2 can't
   lose it. A commit stages the candidate in the mirror, writes the full main save with a receipt, then promotes the
   candidate in the mirror: promotion is the acknowledgement. Recovery on load trusts only a promoted (committed)
   appearance for the same owner. Apply stays off: nothing in the game calls commitChar2Appearance yet. */
const CHAR2_MIRROR_PREFIX = "port-meridien-char2:";
const CHAR2_TRANSFER_KEY = "port-meridien-char2-transfer";
const CHAR2_CLOUD_META_KEY = "port-meridien-cloud";
// signed-in accounts whose mirrors a browser keeps (the guest mirror comes on top). Owner decision on #194, 8 Dec 2026
const CHAR2_MIRROR_CAP = 4;

/** @param {unknown} owner */
function char2OwnerOk(owner) {
  return owner === "guest" || (typeof owner === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(owner));
}

// whose appearance this browser is keeping now: the signed-in account when this device's progress is its own,
// "guest" when signed out with unowned progress, and null while the progress belongs to another or signed-out account
/** @returns {string|null} */
function char2MirrorOwner() {
  const cl = /** @type {any} */ (CL), meta = cl && cl.meta;
  const uid = cl && cl.user ? cl.user.uid : meta ? meta.uid : null;
  if (!uid) return meta && meta.owner || cl && cl.other ? null : "guest";
  return meta && meta.owner === uid && !cl.other && char2OwnerOk(uid) ? uid : null;
}

/** @param {unknown} v */
function char2MirrorValueOk(v) {
  return v === null || char2StorageJSON(v) !== null;
}

/** @param {unknown} r */
function char2ReceiptOk(r) {
  const o = /** @type {any} */ (r);
  return char2Object(o) && char2OwnerOk(o.owner) && Number.isSafeInteger(o.rev) && o.rev >= 1 &&
    typeof o.id === "string" && o.id.length > 0 && o.id.length <= 64;
}

/**
 * A mirror as stored for owner: none, ok (with its value), foreign (another owner's record under this key: ignored),
 * or unknown (a format this build can't read, or a damaged one: left as it is, and Apply waits)
 * @param {string} owner
 * @param {string|null} text
 * @returns {{state: "none"|"foreign"|"unknown"}|{state: "ok", m: {v: 1, owner: string, rev: number, char2: any, pending: null|{id: string, base: number, rev: number, char2: any}, outfit?: string, lastCommittedAtMs?: number, cloudBase?: unknown}}}
 */
function char2MirrorParse(owner, text) {
  if (text === null) return { state: "none" };
  let m;
  try { m = JSON.parse(text); } catch { return { state: "unknown" }; }
  if (!char2Object(m)) return { state: "unknown" };
  if (m.owner !== owner) return { state: "foreign" };
  if (m.v !== 1) return { state: "unknown" };
  const p = m.pending;
  const ok = Number.isSafeInteger(m.rev) && m.rev >= 0 && char2MirrorValueOk(m.char2) &&
    (p === null || (char2Object(p) && typeof p.id === "string" && p.id.length > 0 && p.id.length <= 64 &&
      p.base === m.rev && p.rev === m.rev + 1 && char2MirrorValueOk(p.char2))) &&
    (m.lastCommittedAtMs === undefined || (Number.isSafeInteger(m.lastCommittedAtMs) && m.lastCommittedAtMs >= 0));
  return ok ? { state: "ok", m } : { state: "unknown" };
}

/** @param {string} owner */
function char2MirrorRead(owner) {
  return char2MirrorParse(owner, localStorage.getItem(CHAR2_MIRROR_PREFIX + owner));
}

// every mirror key in this browser, whatever its format
function char2MirrorList() {
  /** @type {{key: string, owner: string}[]} */
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(CHAR2_MIRROR_PREFIX)) out.push({ key, owner: key.slice(CHAR2_MIRROR_PREFIX.length) });
    }
  } catch {}
  return out;
}

// A past cloud confirmation is useful for conflict resolution after a local edit, but only the current
// committed revision and appearance can make this mirror eligible for eviction.
/** @param {{rev: number, char2: any, cloudBase?: unknown}} mirror */
function char2MirrorHasProtectedCopy(mirror) {
  const base = /** @type {any} */ (mirror.cloudBase);
  return char2Object(base) && base.protected === true && Number.isSafeInteger(base.rev) && base.rev > 0 &&
    (!("outfit" in mirror) || mirror.outfit === base.outfit) && base.mirrorRev === mirror.rev && OUTFITS.some(o => o.id === base.outfit) &&
    char2StorageJSON(base.char2) !== null && clCanon(base.char2) === clCanon(mirror.char2);
}

// The oldest mirror that may go to make room: keep active, guest, pending and unreadable mirrors.
// A committed appearance can go only with evidence of its protected cloud copy.
/**
 * @param {{key: string, owner: string}[]} list
 * @param {string} active
 */
function char2MirrorPrunable(list, active) {
  let best = null, bestAt = Infinity;
  for (const entry of list) {
    if (entry.owner === active || entry.owner === "guest") continue;
    let found;
    try { found = char2MirrorRead(entry.owner); } catch { continue; }
    if (found.state !== "ok" || found.m.pending) continue;
    if (found.m.char2 !== null && !char2MirrorHasProtectedCopy(found.m)) continue;
    const at = found.m.lastCommittedAtMs ?? 0;
    if (!best || at < bestAt || (at === bestAt && entry.key < best.key)) { best = entry; bestAt = at; }
  }
  return best;
}

// Retry interrupted cap cleanup: while signed-in mirrors exceed the cap, remove the oldest eligible one.
/** @param {string|null} active */
function char2MirrorTrim(active) {
  if (tabIdle) return;
  let signed = char2MirrorList().filter(e => e.owner !== "guest");
  while (signed.length > CHAR2_MIRROR_CAP) {
    const victim = char2MirrorPrunable(signed, active || "");
    if (!victim) break;
    try { localStorage.removeItem(victim.key); } catch { break; }
    signed = signed.filter(e => e.key !== victim.key);
  }
}

/** @param {string} key @param {string|null} value */
function char2TransferWrite(key, value) {
  if (localStorage.getItem(key) === value) return;
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
}

function char2TransferJournal(raw) {
  const j = JSON.parse(raw);
  if (!char2Object(j) || j.v !== 1 || !char2ReceiptOk(j.receipt) || j.receipt.owner === "guest" ||
      ![j.previousMain, j.previousMirror, j.previousMeta].every(v => v === null || typeof v === "string") ||
      ![j.nextMain, j.stagedMirror, j.promotedMirror, j.nextMeta].every(v => typeof v === "string")) return null;
  const owner = j.receipt.owner, key = CHAR2_MIRROR_PREFIX + owner;
  const nextMeta = JSON.parse(j.nextMeta), nextMain = JSON.parse(j.nextMain);
  const staged = char2MirrorParse(owner, j.stagedMirror), promoted = char2MirrorParse(owner, j.promotedMirror);
  if (!char2Object(nextMeta) || nextMeta.owner !== owner || nextMeta.uid !== owner ||
      !char2ReceiptOk(nextMain?.char2Receipt) || nextMain.char2Receipt.id !== j.receipt.id ||
      nextMain.char2Receipt.owner !== owner || nextMain.char2Receipt.rev !== j.receipt.rev ||
      staged.state !== "ok" || staged.m.pending?.id !== j.receipt.id ||
      promoted.state !== "ok" || promoted.m.pending !== null || promoted.m.rev !== j.receipt.rev ||
      JSON.parse(j.promotedMirror).transferId !== j.receipt.id) return null;
  const committed = JSON.parse(j.promotedMirror);
  const cloudBase = { rev: nextMeta.rev, mirrorRev: committed.rev, char2: committed.char2,
    outfit: committed.outfit, protected: j.protected === true };
  const confirmedMirror = !j.unconfirmed && Number.isSafeInteger(nextMeta.rev) && nextMeta.rev > 0 ?
    JSON.stringify({ ...committed, cloudBase }) : j.promotedMirror;
  return { j, key, confirmedMirror };
}

// Before loading the save, finish a promoted transfer or restore its exact prior bytes. If another writer
// changed any of these keys, leave the journal and both accounts' data available for recovery.
/** @param {string|null} [expected] */
function char2TransferRecover(expected = null) {
  try {
    const raw = localStorage.getItem(CHAR2_TRANSFER_KEY);
    if (expected !== null && raw !== expected) return false;
    if (raw === null) return true;
    const parsed = char2TransferJournal(raw);
    if (!parsed) return false;
    const { j, key, confirmedMirror } = parsed;
    const main = localStorage.getItem(SAVE_KEY), mirror = localStorage.getItem(key), meta = localStorage.getItem(CHAR2_CLOUD_META_KEY);
    if (meta !== j.previousMeta && meta !== j.nextMeta) return false;
    if (mirror === j.promotedMirror || mirror === confirmedMirror) {
      if (main !== j.nextMain) return false;
      char2TransferWrite(CHAR2_CLOUD_META_KEY, j.nextMeta);
      char2TransferWrite(key, confirmedMirror);
    } else {
      if ((main !== j.previousMain && main !== j.nextMain) ||
          (mirror !== j.previousMirror && mirror !== j.stagedMirror)) return false;
      char2TransferWrite(SAVE_KEY, j.previousMain);
      char2TransferWrite(key, j.previousMirror);
      char2TransferWrite(CHAR2_CLOUD_META_KEY, j.previousMeta);
    }
    localStorage.removeItem(CHAR2_TRANSFER_KEY);
    return true;
  } catch {
    return false;
  }
}

// Capture what the player actually sees. A malformed journal is still valuable as an archive,
// but cannot supply a destination key or authorize restoring anything from its contents.
function char2TransferChoice() {
  const raw = localStorage.getItem(CHAR2_TRANSFER_KEY);
  if (raw === null) return null;
  let parsed = null;
  try { parsed = char2TransferJournal(raw); } catch {}
  const key = parsed?.key, j = parsed?.j || null;
  return { raw, j, key, main: localStorage.getItem(SAVE_KEY), meta: localStorage.getItem(CHAR2_CLOUD_META_KEY),
    mirror: key ? localStorage.getItem(key) : null };
}

// Only called by an explicit choice. The automatic recovery path above never discards an ambiguous journal.
function char2TransferChoose(shown, before, withoutBackup = false) {
  if (!shown || tabIdle || (before && (!shown.j || withoutBackup))) return "changed";
  const { raw, j, key, main } = shown;
  let { meta, mirror } = shown, expected = raw;
  const pinned = () => !tabIdle && localStorage.getItem(CHAR2_TRANSFER_KEY) === expected &&
    localStorage.getItem(SAVE_KEY) === main && localStorage.getItem(CHAR2_CLOUD_META_KEY) === meta &&
    (!key || localStorage.getItem(key) === mirror);
  try {
    if (!pinned()) return "changed";
    if (!withoutBackup) {
      const archive = before ? JSON.stringify({ main, mirror, meta, journal: raw }) : raw;
      try { localStorage.setItem(CHAR2_TRANSFER_KEY + "-archive", archive); }
      catch { return "full"; }
      if (!pinned()) return "changed";
    }
    if (j) {
      let targetMirror = mirror, targetMeta = meta;
      if (before || main === j.previousMain) {
        targetMirror = j.previousMirror;
        targetMeta = j.previousMeta;
      } else {
        let receipt;
        try { receipt = JSON.parse(main)?.char2Receipt; } catch {}
        const candidate = char2ReceiptOk(receipt) && receipt.owner === j.receipt.owner &&
          receipt.rev === j.receipt.rev && receipt.id === j.receipt.id;
        if (candidate && (mirror === j.stagedMirror || mirror === j.promotedMirror || mirror === j.previousMirror) &&
            (meta === j.previousMeta || meta === j.nextMeta)) {
          // The receipt identifies the destination, not a cloud acknowledgement. Force a fresh comparison.
          targetMirror = j.promotedMirror;
          targetMeta = JSON.stringify({ uid: receipt.owner, owner: receipt.owner, rev: 0 });
          // At exact capacity even a new owner key can fail. After archiving or explicit opt-out,
          // reclaim the redundant candidate payload, keeping the receipt and rollback data pinned.
          // A reload mid-choice still sees a journal and cannot mistake the device save for nextMain.
          if (!meta || targetMeta.length > meta.length || !mirror || targetMirror.length > mirror.length) {
            const compact = JSON.stringify({ ...j, nextMain: JSON.stringify({ char2Receipt: j.receipt }) });
            if (!pinned()) return "changed";
            char2TransferWrite(CHAR2_TRANSFER_KEY, compact);
            expected = compact;
            if (!pinned()) return "changed";
          }
        } else if (mirror === j.stagedMirror) {
          targetMirror = j.previousMirror;
        }
      }
      char2TransferWrite(CHAR2_CLOUD_META_KEY, targetMeta);
      meta = targetMeta;
      if (!pinned()) return "changed";
      char2TransferWrite(key, targetMirror);
      mirror = targetMirror;
      if (!pinned()) return "changed";
      if (before) char2TransferWrite(SAVE_KEY, j.previousMain);
    }
    if (tabIdle || localStorage.getItem(CHAR2_TRANSFER_KEY) !== expected ||
        localStorage.getItem(SAVE_KEY) !== (before ? j.previousMain : main) ||
        localStorage.getItem(CHAR2_CLOUD_META_KEY) !== meta || (key && localStorage.getItem(key) !== mirror)) return "changed";
    localStorage.removeItem(CHAR2_TRANSFER_KEY);
    return "saved";
  } catch { return "storage"; }
}

/**
 * Persist one reconciled snapshot. Same-owner changes use the same rollback journal so the outfit,
 * gameplay and appearance cannot split across a crash. No network work can start between
 * staging and promotion. The journal reserves quota before touching either save and is cleared after metadata.
 * @param {any} candidate
 * @param {{uid: string, owner: string, rev: number}} nextMeta
 */
function char2TransferRestore(candidate, nextMeta, options = { protected: false, unconfirmed: false, archiveSource: false }) {
  if (tabIdle || CL?.transferBlocked || !char2OwnerOk(nextMeta.owner) || nextMeta.owner === "guest" ||
      nextMeta.uid !== nextMeta.owner || !OUTFITS.some(o => o.id === candidate.outfit) ||
      ('char2' in candidate && char2StorageJSON(candidate.char2) === null)) return "blocked";
  const owner = nextMeta.owner, key = CHAR2_MIRROR_PREFIX + owner;
  let journal = null, lifePending = null;
  try {
    if (localStorage.getItem(CHAR2_TRANSFER_KEY) !== null) return "pending";
    const previousMain = localStorage.getItem(SAVE_KEY), previousMeta = localStorage.getItem(CHAR2_CLOUD_META_KEY);
    const previousMirror = localStorage.getItem(key), found = char2MirrorParse(owner, previousMirror);
    if (found.state === "unknown" || found.state === "foreign" || (found.state === "ok" && found.m.pending)) return "blocked";
    const disk = previousMain === damagedSave ? null : JSON.parse(previousMain || "null");
    if (disk?.gen > SAVE.gen) return "blocked";
    const previous = JSON.parse(previousMeta || "null");
    const previousOwner = previous && !Object.prototype.hasOwnProperty.call(previous, "owner") ? previous.uid || null : previous?.owner || null;
    if (previousOwner !== (CL?.meta.owner || null)) return "blocked";
    const switching = previousOwner !== owner;
    if (switching && found.state === "ok" && found.m.char2 !== null) {
      const m = found.m, outfit = "outfit" in m ? m.outfit : null;
      const identical = outfit === candidate.outfit && clCanon(m.char2) === clCanon(candidate.char2);
      const base = /** @type {any} */ (m.cloudBase);
      const unchanged = outfit && char2Object(base) && Number.isSafeInteger(base.rev) && base.rev > 0 &&
        base.mirrorRev === m.rev && base.outfit === outfit && char2StorageJSON(base.char2) !== null &&
        clCanon(base.char2) === clCanon(m.char2);
      if (!identical && !unchanged) return "blocked";
    }
    const prior = found.state === "ok" ? found.m : { v: 1, owner, rev: 0, char2: null, pending: null };
    // A pre-mirror save may be the only copy of the previous player's look. Archive it under that
    // player's own key after reserving the journal, before touching the destination. The archive is
    // independently valid even if the transfer rolls back.
    const sourceOwner = previousOwner || "guest", sourceKey = CHAR2_MIRROR_PREFIX + sourceOwner;
    const sourceBytes = localStorage.getItem(sourceKey);
    let archive = null;
    if (switching && char2StorageJSON(save.char2) !== null) {
      if (!char2OwnerOk(sourceOwner)) return "blocked";
      const source = char2MirrorParse(sourceOwner, sourceBytes);
      if (source.state === "none" && options.archiveSource) {
        archive = JSON.stringify({ v: 1, owner: sourceOwner, rev: 1, char2: save.char2, outfit: save.outfit,
          pending: null, lastCommittedAtMs: Date.now() });
      } else if (source.state === "ok" && !source.m.pending && clCanon(source.m.char2) === clCanon(save.char2)) {
        if (source.m.outfit !== save.outfit) {
          if (!options.archiveSource) return "blocked";
          archive = JSON.stringify({ ...source.m, outfit: save.outfit });
        }
      } else return "blocked";
    }
    const otherMirrors = char2MirrorList().filter(e => e.owner !== owner && e.owner !== "guest");
    let prune = null;
    const addingSource = archive && sourceBytes === null && previousOwner ? 1 : 0;
    const count = otherMirrors.length + addingSource + 1;
    if ((previousMirror === null || addingSource) && count > CHAR2_MIRROR_CAP) {
      if (count > CHAR2_MIRROR_CAP + 1) return "full";
      prune = char2MirrorPrunable(otherMirrors.filter(e => e.owner !== previousOwner), owner);
      if (!prune) return "full";
    }
    const receipt = { owner, rev: prior.rev + 1, id: char2MirrorUuid() };
    if (!char2ReceiptOk(receipt)) return "blocked";
    const gen = Math.min(Number.MAX_SAFE_INTEGER, (SAVE.gen || 0) + 1);
    const next = { ...candidate, gen, char2Receipt: receipt };
    if (lifeBlocked) return "blocked";
    lifePending = lifeStage(next, owner, lifeRead(next));
    const main = JSON.stringify(next);
    const stagedMirror = JSON.stringify({ ...prior, pending: { id: receipt.id, base: prior.rev, rev: receipt.rev,
      char2: candidate.char2 ?? null, beforeOutfit: switching ? ('outfit' in prior ? prior.outfit : undefined) : save.outfit, outfit: candidate.outfit } });
    const promoted = { ...prior, rev: receipt.rev, char2: candidate.char2 ?? null, outfit: candidate.outfit,
      pending: null, transferId: receipt.id, lastCommittedAtMs: Date.now() };
    const promotedMirror = JSON.stringify(promoted);
    const pendingPair = /** @type {any} */ (nextMeta).pendingPair;
    if (pendingPair) Object.assign(pendingPair, { gen, id: receipt.id });
    const meta = JSON.stringify(nextMeta);
    journal = JSON.stringify({ v: 1, receipt, protected: options.protected, unconfirmed: options.unconfirmed, previousMain, previousMirror, previousMeta,
      nextMain: main, nextMeta: meta, stagedMirror, promotedMirror });
    // Promotion is the point of no return. Reserve any later growth of the owner metadata
    // and confirmed baseline while failure can still roll back. Trailing JSON whitespace
    // keeps the same journal readable by crash recovery, including older builds.
    const compact = journal;
    const parsed = char2TransferJournal(compact);
    if (!parsed) return "blocked";
    const extra = Math.max(promotedMirror.length,
      Math.max(promotedMirror.length, parsed.confirmedMirror.length) + meta.length - (previousMeta?.length || 0)) - stagedMirror.length;
    if (extra > 0) journal += " ".repeat(extra);
    const pinned = (mainBytes, mirrorBytes) => !tabIdle && localStorage.getItem(CHAR2_TRANSFER_KEY) === journal &&
      localStorage.getItem(SAVE_KEY) === mainBytes && localStorage.getItem(key) === mirrorBytes &&
      localStorage.getItem(CHAR2_CLOUD_META_KEY) === previousMeta;
    localStorage.setItem(CHAR2_TRANSFER_KEY, journal);
    if (!pinned(previousMain, previousMirror)) return "pending";
    if (archive) {
      if (localStorage.getItem(sourceKey) !== sourceBytes) return "pending";
      localStorage.setItem(sourceKey, archive);
      if (!pinned(previousMain, previousMirror)) return "pending";
    }
    localStorage.setItem(key, stagedMirror);
    if (!pinned(previousMain, stagedMirror)) return "pending";
    saveMainBytes(main);
    if (!pinned(main, stagedMirror)) return "pending";
    if (extra > 0) {
      localStorage.setItem(CHAR2_TRANSFER_KEY, compact);
      journal = compact;
      if (!pinned(main, stagedMirror)) return "pending";
    }
    localStorage.setItem(key, promotedMirror);
    if (!char2TransferRecover(journal)) return "pending";
    SAVE.gen = save.gen = gen;
    SAVE.liteUntil = 0;
    if (!tabIdle && prune && char2MirrorPrunable([prune], owner)) try { localStorage.removeItem(prune.key); } catch {}
    return "saved";
  } catch {
    try {
      const stored = localStorage.getItem(CHAR2_TRANSFER_KEY);
      if (stored === null) return "storage";
      return journal !== null && stored === journal && char2TransferRecover(journal) ? "storage" : "pending";
    } catch {
      return "pending";
    }
  } finally {
    // The existing appearance journal decides whether this main receipt wins.
    if (lifePending) try {
      if (!localStorage.getItem(CHAR2_TRANSFER_KEY)) {
        const disk = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
        lifeFinish(owner,lifePending,lifeTook(disk,lifePending.pending));
      }
    } catch {}
  }
}

function char2MirrorUuid() {
  try { if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID(); } catch {}
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}

// saved: committed and acknowledged. blocked: another tab, a restore, a newer save generation on disk,
// progress owned by another or signed-out account, or a mirror this build can't read. invalid: not a complete
// v1 appearance. full: the mirror cap is reached and none can go. storage: a write failed; the previous
// committed appearance stays
/** @param {unknown} appearance */
function commitChar2Appearance(appearance) {
  if (tabIdle || CL?.applying || CL?.transferBlocked) return "blocked";
  const owner = char2MirrorOwner();
  if (!owner) return "blocked";
  let diskRaw;
  try { diskRaw = localStorage.getItem(SAVE_KEY); } catch { return "storage"; }
  if (diskRaw !== null) {
    try {
      const disk = JSON.parse(diskRaw);
      const curGen = Number.isSafeInteger(SAVE.gen) && SAVE.gen > 0 ? SAVE.gen : 0;
      if (char2Object(disk) && Number.isSafeInteger(disk.gen) && disk.gen > curGen) return "blocked";
    } catch {}
  }
  const candidate = buildChar2Candidate(/** @type {typeof save & {char2?: unknown, char2Receipt?: unknown}} */ (save), appearance);
  if (!candidate) return "invalid";
  const key = CHAR2_MIRROR_PREFIX + owner;
  let prevText;
  try { prevText = localStorage.getItem(key); } catch { return "storage"; }
  const found = char2MirrorParse(owner, prevText);
  if (found.state === "unknown") return "blocked";
  const had = found.state === "ok";
  // the appearance committed before this one; with no mirror yet, the one the save holds (or none)
  const prior = found.state === "ok" ? { ...found.m, pending: null } :
    { v: 1, owner, rev: 0, char2: char2StorageJSON(save.char2) === null ? null : save.char2, pending: null, cloudBase: undefined };
  let prune = null;
  if (!had && owner !== "guest") {
    char2MirrorTrim(owner);
    const others = char2MirrorList().filter(e => e.owner !== owner && e.owner !== "guest");
    if (others.length > CHAR2_MIRROR_CAP) return "full";
    if (others.length === CHAR2_MIRROR_CAP) {
      prune = char2MirrorPrunable(others, owner);
      if (!prune) return "full";
    }
  }
  const id = char2MirrorUuid(), rev = prior.rev + 1;
  // 1. stage: the committed appearance stays as it was beside the candidate
  try { localStorage.setItem(key, JSON.stringify({ ...prior, pending: { id, base: prior.rev, rev, char2: candidate.char2 } })); }
  catch { return "storage"; }
  const unstage = () => {
    try { if (prevText !== null) localStorage.setItem(key, prevText); else localStorage.removeItem(key); } catch {}
  };
  // 2. the whole main save, ghost laps and all, with a receipt naming the attempt
  const prevGen = SAVE.gen, prevLite = SAVE.liteUntil;
  const receipt = { owner, rev, id };
  if (!saveWriteFull({ ...candidate, char2Receipt: receipt })) { unstage(); return "storage"; }
  // 3. promote
  try {
    localStorage.setItem(key, JSON.stringify({ v: 1, owner, rev, char2: candidate.char2, pending: null,
      lastCommittedAtMs: Date.now(), cloudBase: prior.cloudBase, outfit: "outfit" in prior ? candidate.outfit : undefined }));
  } catch {
    // Restore the previous appearance and generation while retaining the latest progress and ghost laps.
    // If rollback also fails, keep the generation of the candidate still on disk so another Apply can retry.
    // Loading recovers the prior appearance from the staged mirror.
    const rolledBack = saveWriteFull(save, prevGen);
    SAVE.liteUntil = prevLite;
    if (rolledBack) unstage();
    return "storage";
  }
  Object.assign(save, { char2: candidate.char2, char2Receipt: receipt });
  SAVE.ok = true;
  // make room only after the new mirror is committed, and only if the one picked may still go
  if (!tabIdle && prune && char2MirrorPrunable([prune], owner)) try { localStorage.removeItem(prune.key); } catch {}
  return "saved";
}

// On load: the appearance the save shows is the one this owner last committed. A commit interrupted before its
// promotion is dropped, whatever the main receipt says, and an appearance an older tab or a restore took out of the
// main save comes back. Gameplay progress and ghost laps stay as the main save has them. Only memory changes here:
// the next save writes it. Returns what it did (for the tests)
function char2MirrorRecover() {
  if (char2TransferBlocked || CL?.transferBlocked) return "none";
  const owner = char2MirrorOwner();
  if (!owner) return "none";
  let found;
  try { found = char2MirrorRead(owner); } catch { return "none"; }
  /** @type {"none"|"foreign"|"unknown"|"ok"|"discarded"|"restored"} */
  let result = found.state;
  if (found.state === "ok") {
    const m = found.m;
    if (m.pending && !tabIdle) try { localStorage.setItem(CHAR2_MIRROR_PREFIX + owner, JSON.stringify({ ...m, pending: null })); } catch {}
    const sv = /** @type {typeof save & {char2?: unknown, char2Receipt?: any}} */ (save);
    const want = m.char2 === null ? null : char2StorageJSON(m.char2), have = char2StorageJSON(sv.char2);
    if (sv.char2Receipt && (sv.char2Receipt.owner !== owner || sv.char2Receipt.rev !== m.rev)) delete sv.char2Receipt;
    if (want === have) result = m.pending ? "discarded" : "ok";
    else {
      if (want === null) delete sv.char2; else sv.char2 = JSON.parse(want);
      result = "restored";
    }
  }
  char2MirrorTrim(owner);
  return result;
}

const save={gen:0,postcards:/** @type {string[]} */ ([]),gift:giftClean(null),gifted:/** @type {number[]} */ ([]),traits:traitsClean(null),aspire:{v:1,claimed:{}},wants:wantsClean(null),home:{v:1,wall:"plaster",floor:"oak",items:[]},homeWait:{snack:0,play:0},work:workClean(null),v:2,outfit:"palms",nick:"",cr:120000,xp:0,owned:STARTERS.slice(),cur:"golf",paint:{},rec:{},radar:{},auto:false,assist:true,sound:true,music:true,gfx:0,cam:0,todMode:0,tod:16.6,found:{},passBonus:false,jobs:{},jobActive:null,diff:1,ghost:{},ghostOn:true,steer:1,tilt:false,champ:{},side:"L",armed:false,flash:true,violence:1,mods:{},rel:{},skills:skillsClean(null),photoDay:photoDayClean(null),needs:Object.assign({v:1},NEEDS_START)};
// Life 2 step 0. Only the serializer sees extensions. Gameplay still uses the
// existing allowlist and cleaners. Capturing before cleaning also covers records
// rebuilt from scratch (for example needsCommit and work cooldown updates).
const LIFE_LIMIT = 32768, LIFE_DEPTH = 8;
// Fields the game writes only once a player changes them are known too, not extensions:
// speedAssist (js/screens.js pSpeed) has no default so a save that never touched it keeps its bytes.
const lifeKnown = new Set([...Object.keys(save), "speedAssist", "char2", "char2Receipt", "lifeReceipt"]);
const lifeFields = {
  needs: Object.keys(save.needs), skills: Object.keys(save.skills),
  work: Object.keys(save.work), home: Object.keys(save.home),
};
let lifeDiskOwner = /** @type {string|null} */ (null);
let lifeExtra = /** @type {any} */ (null), lifeBlocked = false;
function lifeRequire(ok) {
  if (!ok) throw new Error("Unsupported save extension");
}
function lifeValidate(value, depth) {
  lifeRequire(depth <= LIFE_DEPTH);
  if (value && typeof value === "object") {
    for (const k of Object.keys(value)) {
      lifeRequire(!CHAR2_UNSAFE_KEYS.has(k));
      lifeValidate(value[k], depth + 1);
    }
  } else lifeRequire(value === null || typeof value === "string" || typeof value === "boolean" || Number.isFinite(value));
}
function lifeInt(x, max) {
  return Number.isSafeInteger(x) && x >= 0 && x <= max;
}
function lifeHomeCheck(h) {
  const { homeId = "mezzanine", walls = [], stored = [], items = [] } = h;
  lifeRequire(homeId === "mezzanine" || homeId === "loft");
  lifeRequire(Array.isArray(walls) && walls.length <= 128 && Array.isArray(stored) &&
    Array.isArray(items) && stored.length + items.length <= 60);
  // Step 0 reserves the current 42 x 21 grid. A future footprint must be
  // agreed before publishing it. Never run the mezzanine refund on a loft.
  let cells = 0;
  for (const w of walls) {
    lifeRequire(char2Object(w) && ["wall","door","arch"].includes(w.kind) &&
      ["x","z"].includes(w.dir) && lifeInt(w.x,41) && lifeInt(w.z,20) &&
      lifeInt(w.len,42) && w.len > 0 && (w.dir === "x" ? w.x + w.len <= 42 : w.z + w.len <= 21));
    cells += w.len;
  }
  lifeRequire(cells <= 512);
  for (const piece of [...stored, ...items]) {
    lifeRequire(char2Object(piece) && typeof piece.id === "string" && /^[a-z0-9_-]{1,48}$/.test(piece.id));
  }
  for (const p of items) lifeRequire(lifeInt(p.x,41) && lifeInt(p.z,20) && lifeInt(p.r,3));
}
function lifeCheck(extra) {
  for (const key of Object.keys(extra)) {
    lifeRequire(!CHAR2_UNSAFE_KEYS.has(key));
    lifeValidate(extra[key], 1);
  }
  const json = JSON.stringify(extra);
  lifeRequire(json.length <= LIFE_LIMIT && new TextEncoder().encode(json).length <= LIFE_LIMIT);
  if (extra.needs && "hygiene" in extra.needs) lifeRequire(lifeInt(extra.needs.hygiene,100));
  if (extra.skills && "creativity" in extra.skills) lifeRequire(lifeInt(extra.skills.creativity,skillThreshold(10)));
  if (extra.home) lifeHomeCheck(extra.home);
  if ("careers" in extra) {
    const c = extra.careers, names = ["boatyard","lifeguard"];
    lifeRequire(char2Object(c) && c.v === 1 && ["kitchen",...names].includes(c.active) && char2Object(c.jobs));
    for (const [id, j] of Object.entries(c.jobs)) {
      lifeRequire(names.includes(id) && char2Object(j) && lifeInt(j.shifts,9999) &&
        lifeInt(j.cool,86400) && (j.lastDay === -1 || lifeInt(j.lastDay,Number.MAX_SAFE_INTEGER)));
    }
  }
  return extra;
}
// The save reader runs before the furniture catalogue loads. Freeze the IDs that
// shipped without a marker so an unfamiliar layout never reaches the legacy cleaner.
const lifeUnmarkedPieces = new Set([
  "single","double","daybed","canopy","stool","armchair","sofa","bench","side","coffee","dining","desk","fridge","icebox",
  "counter","pantry","tv","computer","records","books","palm","lamp","vase","screen","postcard-board",
  "shower","tub","washbasin","toilet","towels","treadmill","bike","weights","dumbbells","yoga-mat",
]);
function lifeRead(raw) {
  const extra = Object.create(null);
  for (const key of Object.keys(raw)) if (!lifeKnown.has(key)) extra[key] = raw[key];
  for (const [name, fields] of Object.entries(lifeFields)) {
    const record = raw[name];
    if (!char2Object(record)) continue;
    // Do not mistake malformed legacy values for a new version.
    if (Number.isInteger(record.v) && record.v > 1) lifeRequire(false);
    for (const k of Object.keys(record)) {
      if (fields.includes(k)) continue;
      lifeRequire(!CHAR2_UNSAFE_KEYS.has(k));
      (extra[name] ??= Object.create(null))[k] = record[k];
    }
  }
  // Keep the complete layout together. Old geometry cannot safely validate it.
  const h = raw.home;
  if (extra.home || (h?.v === 1 && Array.isArray(h.items) && h.items.length <= 60 &&
      h.items.some(p => typeof p?.id === "string" && /^[a-z0-9_-]{1,48}$/.test(p.id) && !lifeUnmarkedPieces.has(p.id)))) extra.home = h;
  return Object.keys(extra).length ? lifeCheck(extra) : null;
}
function lifePack(snapshot, extra = lifeExtra) {
  if (!extra) return snapshot;
  const out = { ...snapshot };
  for (const [key, v] of Object.entries(extra)) {
    out[key] = key !== "home" && Object.prototype.hasOwnProperty.call(lifeFields,key) ?
      { ...out[key], ...v } : v;
  }
  return out;
}
function lifeOf(snapshot) {
  return snapshot === save ? lifeExtra : lifeRead(snapshot);
}
// Only comparison copies are normalized. Do not reorder a stored list or
// manufacture a default when an older client saves the game.
function lifeComparison(sv) {
  const e = lifeOf(sv);
  if (!e) return null;
  const copy = JSON.parse(JSON.stringify(e));
  // With Hygiene on it is a need like the other four, merged by clNeeds (js/screens.js), not progress to choose
  // between; off, a value from a newer build is still protected as unknown data
  if (copy.needs && "hygiene" in copy.needs &&
      (copy.needs.hygiene === 80 || typeof LIFE2_HYGIENE !== "undefined" && LIFE2_HYGIENE)) delete copy.needs.hygiene;
  if (copy.skills?.creativity === 0) delete copy.skills.creativity;
  for (const k of ["needs","skills"]) if (copy[k] && !Object.keys(copy[k]).length) delete copy[k];
  const h = copy.home;
  if (h) {
    if (h.homeId === "mezzanine") delete h.homeId;
    if (h.kit === 1) delete h.kit;   // the marker of new furniture (js/home.js): the pieces themselves are compared
    for (const key of ["walls","stored","items"]) {
      if (!Array.isArray(h[key])) continue;
      if (h[key].length) h[key].sort((a,b) => {
        const x=clCanon(a), y=clCanon(b);
        return x < y ? -1 : x > y ? 1 : 0;
      });
      else if (key !== "items") delete h[key];
    }
    // Only hand the layout to the ordinary home comparison if it can represent
    // every piece. An unfamiliar piece would otherwise look like empty space.
    if (Object.keys(h).every(k => lifeFields.home.includes(k)) &&
        (!h.items?.length || clCanon(homeClean(h).items) === clCanon(h.items))) delete copy.home;
  }
  const c = copy.careers;
  // a wait between shifts runs down by itself: like the kitchen's, it isn't progress to choose between
  if (c && c.jobs) for (const j of Object.values(c.jobs)) delete j.cool;
  if (c && c.active === "kitchen" && !Object.keys(c.jobs).length && Object.keys(c).length === 3) delete copy.careers;
  return Object.keys(copy).length ? copy : null;
}
// Each owner has a separate last committed copy. Its pending successor is
// promoted on recovery by receipt, or by the matching bare save for a removal.
const LIFE_PREFIX = "port-meridien-life2:";
// Whose progress the disk holds. The cloud metadata names the owner, but it is written last: where a save (raw) belongs to
// an account by its own record, the metadata is behind. A tab was closed in between, or the browser wouldn't store it
function lifeOwner(raw = null) {
  const m = JSON.parse(localStorage.getItem(CHAR2_CLOUD_META_KEY) || "null");
  const owner = m && "owner" in m ? m.owner : m?.uid;
  lifeRequire(owner == null || (owner !== "guest" && char2OwnerOk(owner)));
  return lifeHolder(raw, owner) || owner || "guest";
}
// The account whose record bears out that this save is its own: by the receipt they share or, for a save whose Life 2 data
// went and which has none, by the generation and the progress it went at. Null when no account's does
function lifeHolder(raw, named) {
  if (!char2Object(raw)) return null;
  const receipt = raw.lifeReceipt, owners = [receipt ? receipt.owner : named];
  if (!receipt) for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(LIFE_PREFIX)) owners.push(key.slice(LIFE_PREFIX.length));
  }
  return owners.find(owner => {
    if (owner === "guest" || !char2OwnerOk(owner)) return false;
    const m = lifeMirror(owner);
    return [m?.pending, m?.committed].some(e => e && e.base === lifeBase(raw) &&
      (e.extra === null ? lifeTook(raw, e) : receipt?.id === e.id && raw.gen >= e.gen));
  }) || null;
}
// Compare the actual dependent records, not an untrusted generation alone.
// Never guess whether a changed balance or a different layout is compatible.
function lifeBase(s) {
  const base = [s.cr,s.xp,s.owned];
  for (const [name, keys] of Object.entries(lifeFields)) {
    base.push(keys.map(k => s[name]?.[k]));
  }
  return JSON.stringify(base);
}
function lifeMirror(owner) {
  const raw = localStorage.getItem(LIFE_PREFIX + owner);
  if (raw === null) return null;
  const m = JSON.parse(raw);
  lifeRequire(m.v === 1 && m.owner === owner);
  for (const entry of [m.committed,m.pending]) {
    if (entry === null) continue;
    lifeRequire(char2Object(entry) && typeof entry.id === "string" && entry.id &&
      typeof entry.base === "string" && Number.isSafeInteger(entry.gen));
    if (entry.extra !== null) {
      lifeRequire(char2Object(entry.extra));
      // Mirror keys may never overwrite known fields (including char2).
      lifeRequire(JSON.stringify(lifeRead(entry.extra)) === JSON.stringify(entry.extra));
    }
  }
  return m;
}
// Is this the save an entry was staged for? Clearing the last extension also removes the receipt, so then the generation
// and the progress it was staged with must match
function lifeTook(raw, entry) {
  return raw?.gen === entry.gen && (entry.extra === null
    ? !raw.lifeReceipt && !lifeRead(raw) && lifeBase(raw) === entry.base
    : raw.lifeReceipt?.id === entry.id);
}
function lifeFinish(owner, m, accept) {
  const committed = accept ? m.pending : m.committed;
  if (committed) localStorage.setItem(LIFE_PREFIX + owner, JSON.stringify({v:1,owner,committed,pending:null}));
  else localStorage.removeItem(LIFE_PREFIX + owner);
}
const lifeOnlyHygiene = extra => Object.keys(extra).join() === "needs" && Object.keys(extra.needs).join() === "hygiene";
function lifeRecover(raw, extra) {
  const owner = lifeOwner(raw), receipt = raw?.lifeReceipt;
  lifeDiskOwner = owner;
  if (receipt) lifeRequire(receipt.owner === owner);
  const m = lifeMirror(owner);
  if (!m) {
    lifeRequire(!receipt);
    if (extra) {
      // Protect an imported save before the first autosave. No new main fields.
      const committed = {id:char2MirrorUuid(), gen:Number.isSafeInteger(raw.gen)?raw.gen:0, base:lifeBase(raw), extra};
      localStorage.setItem(LIFE_PREFIX + owner, JSON.stringify({v:1,owner,committed,pending:null}));
    }
    return extra;
  }
  let entry = m.committed;
  if (m.pending) {
    // A write, or a fresh start, can stop between the main save and promoting what was staged for it.
    const accepted = lifeTook(raw, m.pending);
    if (accepted) entry = m.pending;
    lifeFinish(owner,m,accepted);
  }
  if (!entry) return extra;
  if (entry.extra === null) {
    lifeRequire(!extra && !receipt);
    return null;
  }
  // Hygiene alone is a need, not progress. A tab from before Life 2 saves (18 Dec 2026), still open, drops it and plays on:
  // keep what it earned and the last Hygiene known, where refusing left the player unable to save for good
  if (raw && !("lifeReceipt" in raw) && !extra && lifeOnlyHygiene(entry.extra)) {
    // Only a later write can explain changed progress. A surviving appearance receipt
    // must also agree with the owner whose Hygiene we would restore.
    lifeRequire(Number.isSafeInteger(raw.gen) && raw.gen >= entry.gen &&
      (raw.gen > entry.gen || entry.base === lifeBase(raw)));
    lifeRequire(!("char2Receipt" in raw) || (char2ReceiptOk(raw.char2Receipt) && raw.char2Receipt.owner === owner));
    return entry.extra;
  }
  lifeRequire(raw && (raw.gen || 0) >= entry.gen && (!receipt || receipt.id === entry.id));
  lifeRequire(entry.base === lifeBase(raw));
  if (extra) lifeRequire(JSON.stringify(extra) === JSON.stringify(entry.extra));
  return entry.extra;
}
function lifeStage(stored, owner, extra) {
  let old = lifeMirror(owner);
  // (progress without Life 2 data that replaces some with it is recorded too: nothing in the save itself says whose it is)
  if (!extra && !old && !lifeExtra) return null;
  if (old?.pending) {
    // Left by a write that was cut off. The save on the disk says whether it got there; an appearance transfer settles its own
    lifeRequire(localStorage.getItem(CHAR2_TRANSFER_KEY) === null);
    lifeFinish(owner,old,lifeTook(JSON.parse(localStorage.getItem(SAVE_KEY) || "null"),old.pending));
    old = lifeMirror(owner);
  }
  const id = char2MirrorUuid();
  lifeRequire(id);
  if (extra) stored.lifeReceipt = { owner, id };
  else delete stored.lifeReceipt;
  const pending = { id, gen: stored.gen, base: lifeBase(stored), extra };
  const m = { v:1, owner, committed:old?.committed ?? null, pending };
  localStorage.setItem(LIFE_PREFIX + owner, JSON.stringify(m));
  return m;
}
// This checkpoint is expendable. Never trade a full main save for a second copy.
const LAST_GOOD_KEY = SAVE_KEY + "-last-good";
const LAST_GOOD_INTERVAL = 5 * 60 * 1000;
let nextCheckpoint = Infinity;
let damagedSave = /** @type {string|null} */ (null);
function lastGoodOwner() {
  const owner = lifeOwner();
  if (CL.other || CL.signingOut || (CL.meta.owner || "guest") !== owner) return null;
  if (owner === "guest") return !CL.user && !CL.meta.uid ? owner : null;
  return CL.user?.uid === owner && CL.meta.uid === owner ? owner : null;
}
function lastGoodValid(data, owner) {
  if (!char2Object(data) || data.v !== 3 || !Number.isFinite(data.cr) || data.cr < 0 || data.cr > 1e12 ||
      !Array.isArray(data.owned) || !data.owned.length || data.owned.length > GARAGE_CAP ||
      !data.owned.every(id => CARS.some(c => c.id === id)) || "ghost" in data ||
      ("char2" in data && char2StorageJSON(data.char2) === null) ||
      (data.char2Receipt && (!char2ReceiptOk(data.char2Receipt) || data.char2Receipt.owner !== owner))) return false;
  lifeRead(data); // Also validate unknown fields and Life 2 records before replacing any bytes.
  return true;
}
function lastGoodRefresh() {
  if (tabIdle || lifeBlocked || !SAVE.ok || !CL || CL.transferBlocked || CL.applying || CL.pick || CL.other ||
      CL.st === "connecting" || CL.busy || CL.mustRead || clockWaits(nextCheckpoint, LAST_GOOD_INTERVAL)) return;
  try {
    const owner = lastGoodOwner();
    if (!owner || localStorage.getItem(CHAR2_TRANSFER_KEY) !== null) return;
    const at = Date.now();
    nextCheckpoint = at + LAST_GOOD_INTERVAL;
    const data = { ...lifePack(save) };
    delete data.ghost;
    if (lastGoodValid(data, owner))
      localStorage.setItem(LAST_GOOD_KEY, JSON.stringify({ owner, at, data }));
  } catch {} // A full origin, disabled storage or an invalid copy never changes SAVE.ok.
}
function lastGoodStart() {
  // Boot calls this after the loader, all field cleaners, saveTrim and the tab check.
  // Give new games and restored accounts a grace period before replacing a copy.
  nextCheckpoint = loadedProgress && !CL.meta.rehash && !clFresh(save) ? 0 : Date.now() + LAST_GOOD_INTERVAL;
  lastGoodRefresh();
}
function lastGoodRead() {
  try {
    const raw = localStorage.getItem(LAST_GOOD_KEY);
    if (raw === null) return null;
    const copy = JSON.parse(raw), owner = lastGoodOwner();
    if (!owner || copy?.owner !== owner) return { error: "The local copy’s owner could not be verified. Check the signed-in account." };
    if (Number.isSafeInteger(copy.at) && copy.at > 0 && Number.isFinite(new Date(copy.at).getTime()) &&
        lastGoodValid(copy.data, owner)) return { ...copy, raw };
  } catch {}
  return { error: "The local recovery copy could not be read." };
}
// The extension mirror can also run out of room before the main write.
function saveWithRoom(write) {
  try { return write(); }
  catch (e) {
    if (e.name !== "QuotaExceededError") throw e;
    const copy = localStorage.getItem(LAST_GOOD_KEY);
    if (copy === null) throw e;
    localStorage.removeItem(LAST_GOOD_KEY);
    nextCheckpoint = Date.now() + LAST_GOOD_INTERVAL;
    try { return write(); }
    catch (retry) {
      // If even the retry fails, keep the player's remaining recovery option if possible.
      try { if (localStorage.getItem(LAST_GOOD_KEY) === null) localStorage.setItem(LAST_GOOD_KEY, copy); } catch {}
      throw retry;
    }
  }
}
function saveMainBytes(bytes) {
  saveWithRoom(() => localStorage.setItem(SAVE_KEY, bytes));
}
function lifeStore(stored, restoring, owner = restoring && CL?.user ? CL.user.uid : lifeOwner()) {
  const extra = restoring ? lifeRead(stored) : lifeExtra;
  if (!extra && !lifeExtra && !localStorage.getItem(LIFE_PREFIX + owner)) {
    saveMainBytes(JSON.stringify(stored));
    return;
  }
  lifeRequire(char2OwnerOk(owner));
  const previous = localStorage.getItem(SAVE_KEY);
  if (!restoring) {
    const prior = JSON.parse(previous || "null");
    owner = lifeOwner(prior);
    lifeRequire(!lifeDiskOwner || lifeDiskOwner === owner);
    lifeRequire(!prior?.lifeReceipt || prior.lifeReceipt.owner === owner);
    lifeRequire(!prior?.gen || prior.gen <= SAVE.gen);
    lifeRequire(!lifeMirror(owner)?.committed?.extra || extra);
  }
  const m = saveWithRoom(() => lifeStage(stored, owner, extra));
  try {
    lifeRequire(previous === localStorage.getItem(SAVE_KEY));
    saveMainBytes(JSON.stringify(stored));
  } catch (e) {
    if (m) lifeFinish(owner,m,false);
    throw e;
  }
  // The main receipt is durable. Promotion can safely finish at next boot.
  if (m) try { lifeFinish(owner,m,true); } catch {}
  lifeDiskOwner = owner;
}
// A confirmed ownership change binds the durable snapshot to its new owner.
function lifeAdopt(uid) {
  if (lifeDiskOwner === uid || CL.applying) return;
  const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
  if (!lifeExtra) {
    // Nothing to move yet, but the first extension written this session (a Hygiene change, say) belongs to the
    // confirmed owner: bind it now, with the same receipt and owner checks (Codex's review of #264)
    lifeRequire(!raw?.lifeReceipt && (!lifeDiskOwner || lifeDiskOwner === lifeOwner(raw)) &&
      !lifeMirror(lifeDiskOwner || "guest")?.committed?.extra);
    lifeDiskOwner = uid;
    return;
  }
  lifeRequire(raw && raw.gen === SAVE.gen && lifeDiskOwner === lifeOwner(raw));
  lifeStore(lifePack(raw),true);
}
function lifeReset(owner) {
  if (!lifeMirror(owner)) { localStorage.removeItem(SAVE_KEY); return; }
  const empty = { id:char2MirrorUuid(), gen:0, base:"", extra:null };
  const key = LIFE_PREFIX + owner, previous = localStorage.getItem(key);
  localStorage.setItem(key,JSON.stringify({v:1,owner,committed:empty,pending:null}));
  try { localStorage.removeItem(SAVE_KEY); }
  catch (e) { char2TransferWrite(key,previous); throw e; }
}
function lifeRefuse() {
  lifeBlocked = true;
  return false;
}

const initialProgress=JSON.stringify(save);
function clNewProgress(){return JSON.parse(initialProgress)}
let loadedV=0, loadedProgress=false;
const char2TransferBlocked = !char2TransferRecover();
// Keep the original save for the legacy cloud fingerprint, even if a checkpoint rewrites the disk before reconciliation.
let saveRaw=/** @type {string|null} */ (null);
// the needs as a save holds them: version 1, each a whole number from 0 to 100. Anything but a plain object of this
// version starts again from the starting values; a missing or broken number is put back to its own starting value,
// and keys the game doesn't know are left out. Used on loading, and on a save from the account (js/screens.js)
/** @returns {{v:number,energy:number,hunger:number,fun:number,social:number}} */
function needsClean(n){
  const ok=!!n&&typeof n==="object"&&!Array.isArray(n)&&n.v===1,o=/** @type {any} */ ({v:1});
  for(const k in NEEDS_START){const x=ok?n[k]:undefined;o[k]=typeof x==="number"&&Number.isFinite(x)?Math.round(clamp(x,0,100)):NEEDS_START[k]}
  return o;
}
try{
  saveRaw=localStorage.getItem(SAVE_KEY);
  // Only a missing key is a fresh start. Keep unreadable data in place and
  // use the same write protection and warning as an unrecognized save.
  let s=null;
  if(saveRaw!==null)try{s=JSON.parse(saveRaw)}catch{}
  if(s&&typeof s==="object"&&!Array.isArray(s)){
    loadedProgress=Number.isFinite(s.cr)&&Array.isArray(s.owned)&&s.owned.some(id=>CARS.some(c=>c.id===id));
    try { lifeExtra=lifeRecover(s,lifeRead(s)); } catch { lifeRefuse(); }
    // Only known fields enter gameplay. Opaque extensions remain separate.
    const old=!s.v;loadedV=+s.v||0;for(const k of Object.keys(save))if(Object.prototype.hasOwnProperty.call(s,k))save[k]=s[k];
    // SPEED ASSIST has no default (written only once changed), so it isn't in the copy above; the checks below keep a boolean
    if(Object.prototype.hasOwnProperty.call(s,"speedAssist"))Object.assign(save,{speedAssist:s.speedAssist});
    if(Object.prototype.hasOwnProperty.call(s,"char2")&&char2StorageJSON(s.char2)!==null)Object.assign(save,{char2:s.char2});
    // and the receipt of the last appearance commit (5B), when it's whole
    if(Object.prototype.hasOwnProperty.call(s,"char2Receipt")&&char2ReceiptOk(s.char2Receipt))Object.assign(save,{char2Receipt:{owner:s.char2Receipt.owner,rev:s.char2Receipt.rev,id:s.char2Receipt.id}});
    if(old&&Array.isArray(save.owned)){save.v=2;STARTERS.forEach(id=>{if(!save.owned.includes(id))save.owned.push(id)});save.cr=Math.max(+save.cr||0,60000)}
  }else if(saveRaw!==null){damagedSave=saveRaw;lifeRefuse()}
}catch(e){lifeRefuse()}
// whatever came out of storage, every field ends up with the right type and a sane value
{
  const num=(v,d,lo,hi)=>typeof v==="number"&&Number.isFinite(v)?clamp(v,lo,hi):d;
  const dict=(v,ok)=>{const o={};if(v&&typeof v==="object"&&!Array.isArray(v))for(const k of Object.keys(v))if(k!=="__proto__"&&ok(v[k]))o[k]=v[k];return o};
  save.v=3;
  if(!OUTFITS.some(o=>o.id===save.outfit))save.outfit=OUTFITS[0].id;
  // the name friends see when playing together (js/net.js): letters, digits, spaces and . ' _ -, at most 12
  // (cut at a whole character, as js/net.js netName does)
  save.nick=typeof save.nick==="string"?(()=>{let o="";for(const ch of save.nick.normalize("NFC").replace(/[^\p{L}\p{N} .'_-]/gu,"").replace(/\s+/g," ").trim()){if(o.length+ch.length>12)break;o+=ch}return o})():"";
  save.cr=num(save.cr,120000,0,1e12);save.xp=num(save.xp,0,0,1e12);
  save.todMode=Math.round(num(save.todMode,0,0,4));save.tod=num(save.tod,16.6,0,23.99);
  save.paint=dict(save.paint,c=>Number.isInteger(c)&&c>=0&&c<=0xffffff);
  save.rec=dict(save.rec,t=>typeof t==="number"&&t>0&&Number.isFinite(t));
  save.radar=dict(save.radar,v=>typeof v==="number"&&v>0&&Number.isFinite(v));
  // auto gas starts off on every device; saves from before version 3 had it on by default on touch screens
  if(typeof save.auto!=="boolean"||loadedV<3)save.auto=false;
  if(typeof save.assist!=="boolean")save.assist=true;
  // the assist's slowing for bends and junctions, on its own switch under DRIVING ASSIST (Dec 2026). Missing means on, and it
  // is only written once a player changes it, so a save that never touched it keeps the same bytes (golden save tests)
  if("speedAssist" in save&&typeof save.speedAssist!=="boolean")delete save.speedAssist;
  if(typeof save.sound!=="boolean")save.sound=true;
  if(typeof save.music!=="boolean")save.music=true;
  save.gfx=Math.round(num(save.gfx,0,0,2));save.cam=Math.round(num(save.cam,0,0,3));
  // race difficulty: 0 EASY, 1 NORMAL, 2 HARD
  save.diff=Math.round(num(save.diff,1,0,2));
  // time trial ghosts: the record run of each, by event id: the car, the time, and every 0.1 s [x, z, heading, metres
  // along the route]. Anything malformed is dropped whole
  save.ghost=dict(save.ghost,g=>!!g&&typeof g==="object"&&typeof g.c==="string"&&(STREET_EXTRA.has(g.c)||CARS.some(c=>c.id===g.c))&&typeof g.t==="number"&&g.t>0&&Number.isFinite(g.t)&&
    Array.isArray(g.d)&&g.d.length>=8&&g.d.length%4===0&&g.d.length<=12000&&g.d.every(v=>typeof v==="number"&&Number.isFinite(v)));
  for(const k of Object.keys(save.ghost)){const g=save.ghost[k];save.ghost[k]={c:g.c,t:g.t,d:g.d}}
  if(typeof save.ghostOn!=="boolean")save.ghostOn=true;
  // steering sensitivity (0 LOW, 1 NORMAL, 2 HIGH) and tilt-to-steer on phones (off unless switched on)
  save.steer=Math.round(num(save.steer,1,0,2));if(typeof save.tilt!=="boolean")save.tilt=false;
  // which side of the road traffic keeps to: L (the default, as in Malaysia or the UK) or R (as in Spain)
  save.side=save.side==="R"?"R":"L";
  // the pistol: whether you took it from the garage, and how violence is shown (0 LOW, 1 STANDARD, 2 STRONG)
  if(typeof save.armed!=="boolean")save.armed=false;if(typeof save.flash!=="boolean")save.flash=true;save.violence=Math.round(num(save.violence,1,0,2));
  // customisation, by car: only cars that exist, only known options with values in range; the rest is dropped
  {const m=save.mods&&typeof save.mods==="object"&&!Array.isArray(save.mods)?save.mods:{},o={};
   for(const id of Object.keys(m)){if(!CARS.some(c=>c.id===id)||!m[id]||typeof m[id]!=="object")continue;const v=m[id],c={};
     for(const k in MOD_STOCK){const x=v[k];if(x===undefined)continue;
       // modsCompact never stores stock text. An explicit plate is a customisation, even "WID 2026".
       if(k==="plate"){if(typeof x==="string"&&/^[A-Z0-9 ]{1,8}$/.test(x)&&x.trim())c[k]=x}
       else if(k==="num"){if(Number.isInteger(x)&&x>=1&&x<=99)c[k]=x}
       else if(Number.isInteger(x)&&x>=0&&x<MOD_OPTS[k].o.length)c[k]=x}
     if(Object.keys(c).length)o[id]=c}
   save.mods=o}
  // friendships with the people of Old Quay (js/life.js), by person 0 to 15: between -100 and 100, and how many times
  // you've talked
  {const r=save.rel&&typeof save.rel==="object"&&!Array.isArray(save.rel)?save.rel:{},o={};
   for(const k of Object.keys(r)){const v=r[k];if(!/^(1[0-5]|[0-9])$/.test(k)||!v||typeof v!=="object")continue;
     o[k]={f:Math.round(num(v.f,0,-100,100)),n:Math.round(num(v.n,0,0,9999))}}
   save.rel=o}
  save.gen=Number.isSafeInteger(save.gen)&&save.gen>0?save.gen:0;
  if(save.gen)saveRaw=null;
  save.postcards=postcardsClean(save.postcards);
  save.gift=giftClean(save.gift);save.gifted=giftedClean(save.gifted);
  // a save from before everyone given a gift was kept: the day's list it kept is that much of it (Codex's review)
  if(!save.gifted.length&&save.gift.ids.length)save.gifted=save.gift.ids.slice().sort((a,b)=>a-b);save.traits=traitsClean(save.traits);save.wants=wantsClean(save.wants);save.skills=skillsClean(save.skills);save.photoDay=photoDayClean(save.photoDay);
  save.needs=needsClean(save.needs);save.work=workClean(save.work);
  // class championships, by class: rounds driven (0 to 3), the points from each, and whether the cup was ever won
  {const c=save.champ&&typeof save.champ==="object"&&!Array.isArray(save.champ)?save.champ:{},o={};
   for(const k of ["A1","A2","A3","A4","A5","A6","A7"]){const v=c[k];if(!v||typeof v!=="object")continue;
     // each round's points with the difficulty of its race (null for a time trial), which scales the prize: kept as
     // pairs, so a round dropped as damaged takes its own difficulty with it (the next round was given it; Codex's audit)
     const pts=[],d=[],raw=Array.isArray(v.pts)?v.pts:[],rd=Array.isArray(v.d)?v.d:[];
     for(let i=0;i<raw.length&&pts.length<3;i++){if(![0,3,4,6,10].includes(raw[i]))continue;pts.push(raw[i]);const x=rd[i];d.push(x===0||x===1||x===2?x:null)}
     o[k]={r:pts.length,pts,d,won:v.won===true}}
   save.champ=o}
  // Island Passport: landmarks found, by stable id (ids not in this version are kept, so nothing is lost), and the one-time bonus
  save.found=dict(save.found,v=>v===1||v===true);for(const k in save.found)save.found[k]=1;
  if(typeof save.passBonus!=="boolean")save.passBonus=false;
  // Contracts: completed runs by type and by contract id, failed and abandoned runs, credits earned; and a note
  // that one was under way (so a reload can say it was cancelled)
  {const j=/** @type {any} */ (save.jobs&&typeof save.jobs==="object"&&!Array.isArray(save.jobs)?save.jobs:{}),n=v=>Math.round(num(v,0,0,1e9));
   save.jobs={parcel:n(j.parcel),courier:n(j.courier),tour:n(j.tour),failed:n(j.failed),abandoned:n(j.abandoned),earned:n(j.earned),runs:dict(j.runs,v=>Number.isInteger(v)&&v>0)}}
  save.jobActive=save.jobActive&&typeof save.jobActive==="object"&&typeof save.jobActive.id==="string"?{id:save.jobActive.id}:null;
  if(!Array.isArray(save.owned))save.owned=[];
}
save.owned=[...new Set(save.owned.filter(id=>CARS.some(c=>c.id===id)))].slice(0,GARAGE_CAP);
if(!save.owned.length)save.owned=STARTERS.slice();
if(!save.owned.includes(save.cur))save.cur=save.owned[0];
// if the browser refuses to store the save (private mode, storage full) the game carries on, and says so once (see
// saveWrite for what it tries)
let saveWarned=false,CL=null,tabIdle=false;   // tabIdle: the game is open in a newer tab, and this one has stopped   // CL: the cloud save's state, set up with it below (null until then, or with no cloud)
// (the needs are kept with fractions while you play, js/life.js; the save gets them as whole numbers, here)
function persist(){if(tabIdle)return 0;if(typeof lifeBlocked!=="undefined"&&lifeBlocked){SAVE.ok=false;if(typeof saveMark==="function")saveMark();return 0}if(typeof needsCommit==="function")needsCommit();if(CL){if(CL.applying||CL.transferBlocked)return 0;clChanged()}if(typeof aspireCheck==="function")aspireCheck();
  const r=saveWrite();SAVE.ok=r>0&&!(typeof hygieneUnsaved!=="undefined"&&hygieneUnsaved)&&!(typeof homeUnsaved!=="undefined"&&homeUnsaved);
  if(r&&typeof lastGoodRefresh==="function")lastGoodRefresh();
  // Keep the disk comparison valid through a second restart before the server answers.
  // Never advance it across earned progress, or when this disk was already ahead of the last backup.
  if(r&&CL?.st==="connecting"&&CL.meta?.diskGen>0&&CL.meta.diskGen===SAVE.bootGen&&
      SAVE.bootProg&&SAVE.bootProg===clProg(save)){
    CL.meta.diskGen=SAVE.gen;clSaveMeta();
  }
  if(typeof toast==="function"){
    if(!r&&!saveWarned){saveWarned=true;toast("PROGRESS NOT SAVED","This browser isn't letting the game store your progress","bad")}
    if(r===1&&!SAVE.liteWarned){SAVE.liteWarned=true;toast("GHOST LAPS NOT SAVED","Storage is full: your progress is saved, but not your time trial ghost laps","bad")}}
  if(typeof saveMark==="function")saveMark();return r}
// The whole save; if that won't go in, the same without the time trial ghost laps (replays, not progress), and for
// five minutes only that (each try writes the whole save). If neither goes in, what's stored stays as it was: the last
// save that went in, never removed to make room. 2: the whole save went in, 1: all but the ghost laps, 0: nothing
// Every save written here is numbered (gen), one more than the last that went in: the number of the save stored is
// gen, and a backup notes it (js/screens.js clUpload), so the next start can tell that very save from a newer one, even
// one that has come back to an earlier state, whatever loading has tidied in it since
// (whole numbers as far as a number can count exactly: "|0" made 2,147,483,648 negative on the next save, and a negative
// number reads as no number; Codex's review. At the very top the number stays there rather than wrapping round)
const SAVE={ok:Boolean(typeof lifeBlocked==="undefined"||!lifeBlocked),liteUntil:0,liteWarned:false,gen:save.gen,bootGen:save.gen,bootProg:""};
// (an account's progress being restored, js/screens.js clApply, is tried whole first whatever the five minutes say,
// and doesn't start them: it isn't the save the game goes on writing)
function saveWrite(snapshot=save, restoring=false){
  if(typeof lifeBlocked!=="undefined"&&lifeBlocked)return 0;
  if(!restoring&&typeof lifePack==="function")snapshot=lifePack(snapshot);
  const was=Number.isSafeInteger(SAVE.gen)&&SAVE.gen>0?SAVE.gen:0,gen=Math.min(Number.MAX_SAFE_INTEGER,was+1);
  const put=o=>{
    const stored=Object.assign({},o,{gen});
    if(Object.prototype.hasOwnProperty.call(stored,"char2")&&char2StorageJSON(stored.char2)===null)delete stored.char2;
    if(Object.prototype.hasOwnProperty.call(stored,"char2Receipt")&&!char2ReceiptOk(stored.char2Receipt))delete stored.char2Receipt;
    if(typeof lifeStore==='function')lifeStore(stored,restoring);else localStorage.setItem(SAVE_KEY,JSON.stringify(stored));SAVE.gen=save.gen=gen;
  };
  if(restoring||!clockWaits(SAVE.liteUntil,300000))try{put(snapshot);SAVE.liteUntil=0;return 2}catch(e){
    // (anything but a full storage may be over already: the whole save is tried once more before the ghost laps go)
    if(!restoring&&e?.code!==22&&!/quota/i.test(e?.name+" "+e?.message))try{put(snapshot);SAVE.liteUntil=0;return 2}catch{}
    if(!restoring)SAVE.liteUntil=Date.now()+300000}
  try{put(Object.assign({},snapshot,{ghost:{}}));return 1}catch(e){}
  return 0}
// still waiting for `until`, at most `span` ahead? Further off than that the device's clock was put back: don't wait
function clockWaits(until,span){const left=until-Date.now();return until===Infinity||left>0&&left<=span}
const paintOf=id=>STREET.has(id)?STREET.get(id).paint:save.paint[id]!==undefined?save.paint[id]:carById(id).body;
// Full-only save helpers (kept outside the function persist()..const paintOf VM slice): never strip on-disk ghosts or schedule cloud sync on failure.
/**
 * @param {any} [snapshot]
 * @param {number|null} [fixedGen]
 */
function saveWriteFull(snapshot=save, fixedGen=null){
  if(typeof lifeBlocked!=="undefined"&&lifeBlocked)return 0;
  if(typeof lifePack==="function"&&!CL?.applying)snapshot=lifePack(snapshot);
  const was=Number.isSafeInteger(SAVE.gen)&&SAVE.gen>0?SAVE.gen:0;
  const gen=fixedGen===null?Math.min(Number.MAX_SAFE_INTEGER,was+1):fixedGen;
  try{
    const stored=/** @type {typeof save & {char2?: unknown, char2Receipt?: unknown}} */ (Object.assign({},snapshot,{gen}));
    if(Object.prototype.hasOwnProperty.call(stored,"char2")&&char2StorageJSON(stored.char2)===null)delete stored.char2;
    if(Object.prototype.hasOwnProperty.call(stored,"char2Receipt")&&!char2ReceiptOk(stored.char2Receipt))delete stored.char2Receipt;
    if(typeof lifeStore==='function')lifeStore(stored,!!CL?.applying);else localStorage.setItem(SAVE_KEY,JSON.stringify(stored));SAVE.gen=save.gen=gen;if(fixedGen===null)SAVE.liteUntil=0;return 2;
  }
  catch{return 0}
}
function persistFull(){
  if(tabIdle)return 0;
  if(typeof needsCommit==="function")needsCommit();
  if(CL&&(CL.applying||CL.transferBlocked))return 0;
  if(typeof aspireCheck==="function")aspireCheck();
  const r=saveWriteFull(save);
  if(!r)return 0;
  SAVE.ok=!(typeof hygieneUnsaved!=="undefined"&&hygieneUnsaved)&&!(typeof homeUnsaved!=="undefined"&&homeUnsaved);
  if(typeof lastGoodRefresh==="function")lastGoodRefresh();
  if(CL)clChanged();
  if(typeof saveMark==="function")saveMark();
  return 2;
}

/* ================================================================ RENDERER */
let W=innerWidth,H=innerHeight;
// sharp on high-density phone screens too: up to 2 rendered pixels per CSS pixel, with edge smoothing
// (multisampling is cheap on the tile-based GPUs in phones). adaptRes lowers this if frames run slow.
// GRAPHICS setting: AUTO starts sharp and can lower the render scale even on a 1x display when frames stay slow;
// SHARP always renders at the screen's full sharpness; SMOOTH renders at 1 for weak phones and long battery
let PR_DEV=Math.min(devicePixelRatio||1,2),PR_MAX=PR_DEV,PR_MIN=PR_DEV;
// Diagnostic switches, for measuring on a phone what the picture costs (nothing changes without them):
// ?scale=N holds the render scale at N (up to the screen's), whatever the GRAPHICS setting; ?shadows=off draws no
// shadows; ?far=near draws trees and rocks out to about 400 m instead of up to 1.7 km
const DIAG=(()=>{const q=location.search,sc=/[?&]scale=([\d.]+)/.exec(q);
  return{scale:sc?Math.max(.5,Math.min(2,+sc[1]||1)):null,shadows:!/[?&]shadows=off/.test(q),near:/[?&]far=near/.test(q)}})();
function gfxLimits(){const g=save.gfx;PR_MAX=g===2?Math.min(PR_DEV,1):PR_DEV;PR_MIN=g===0?Math.min(PR_MAX,.75):PR_MAX;
  if(DIAG.scale)PR_MAX=PR_MIN=Math.min(PR_DEV,DIAG.scale)}
gfxLimits();
let prNow=PR_MAX;
let glLost=false;   // the browser has taken the graphics away for now (js/screens.js, "the picture has stopped")
const renderer=new THREE.WebGLRenderer({canvas:$("c"),antialias:true,powerPreference:"high-performance"});
renderer.setPixelRatio(prNow);
renderer.setSize(W,H,false);
renderer.shadowMap.enabled=DIAG.shadows;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
// Light in linear space, filmic tone mapping, sRGB on screen. Colours in this
// code are written as ordinary sRGB hex values, so they are converted to
// linear as they are set; canvas textures are marked as sRGB images.
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.92;
{const sh=THREE.Color.prototype.setHex;THREE.Color.prototype.setHex=function(h){sh.call(this,h);return this.convertSRGBToLinear()}}
{const CT=THREE.CanvasTexture;THREE.CanvasTexture=class extends CT{constructor(...a){super(...a);this.encoding=THREE.sRGBEncoding}}}
const scene=new THREE.Scene();
scene.fog=new THREE.Fog(0xcfe0ea,260,1700);
const camera=new THREE.PerspectiveCamera(60,W/H,.25,4400);
// fov is vertical, so a tall portrait screen would see only a narrow slice of the road; widen it there
const fitZoom=()=>{camera.zoom=W<H?Math.sqrt(W/H):1};fitZoom();
/* ================================================================ MODEL FILES (?models=glb, experimental) */
// With ?models=glb some things are drawn from a model file made in Blender (tools/blender) instead of being built in
// code: so far only the harbour boat (js/people.js boatModel). Without the switch nothing here is fetched. A model
// is loaded once; one that fails (offline, a broken file, no loader) or takes longer than MODELS.wait ms is given up,
// the thing keeps the look it was built with, and an answer that comes after that is thrown away (and freed).
// Plain GLB only: the page's security policy allows no blob: workers or WebAssembly, so no Draco or meshopt.
// The download starts while the island is still being built, but the time limit only runs once it is (modelsStart,
// from boot() in js/main.js): the loading steps are long tasks that hold the loader's callbacks back, and on a slow
// device a clock started earlier gave up on a model that had already arrived
const MODEL_PREF_KEY="port-meridien-models";
const MODEL_MODES={
  classic:{id:"classic",short:"CLASSIC",title:"Classic",badge:"RECOMMENDED",
    desc:"Procedural vehicles and characters. Fastest startup and broadest device compatibility."},
  vehicles:{id:"vehicles",short:"VEHICLES (EXP)",title:"Enhanced Vehicles",badge:"EXPERIMENTAL",
    desc:"Blender 3D vehicles and harbour boat with procedural characters. Liveries and contrast roofs use Classic bodies."},
  world:{id:"world",short:"WORLD (EXP)",title:"Enhanced World",badge:"EXPERIMENTAL",
    desc:"Blender vehicles, harbour boat, rigged player, Harbour Hall and fountain. NPCs, cops and multiplayer peers remain Classic."},
};
/** @returns {"classic"|"vehicles"|"world"} */
function modelPrefGet(){
  try{const v=localStorage.getItem(MODEL_PREF_KEY);return v==="vehicles"||v==="world"||v==="classic"?v:"classic"}catch{return"classic"}
}
/** @param {string} mode @returns {{ok:boolean,mode:"classic"|"vehicles"|"world"}} */
function modelPrefSet(mode){
  const m=mode==="vehicles"||mode==="world"?mode:"classic";
  try{localStorage.setItem(MODEL_PREF_KEY,m);return{ok:true,mode:m}}catch{return{ok:false,mode:m}}
}
/** @param {string} [search] @param {string} [stored] @returns {{mode:"classic"|"vehicles"|"world",source:"url"|"pref"}} */
function modelModeResolve(search=location.search,stored=modelPrefGet()){
  const params=new URLSearchParams(search);
  const mVals=params.getAll("models").map(v=>v.trim().toLowerCase());
  if(mVals.length){
    const isClassic=v=>v==="classic"||v==="off"||v==="0";
    if(mVals.some(v=>!isClassic(v)&&v!=="glb")||mVals.some(isClassic))return{mode:"classic",source:"url"};
    const cVals=params.getAll("char").map(v=>v.trim().toLowerCase());
    if(cVals.length&&cVals.every(v=>v==="glb"))return{mode:"world",source:"url"};
    return{mode:"vehicles",source:"url"};
  }
  return{mode:stored==="vehicles"||stored==="world"?stored:"classic",source:"pref"};
}
const MODEL_STATE=modelModeResolve();
const MODELS={on:MODEL_STATE.mode!=="classic",wait:window.__modelWait||20000,files:new Map(),loader:null,
  started:false,startedAt:0,failedCount:0,failureNotified:false,failureToastCount:0,pending:/** @type {(() => void)[]} */([])};
function modelNotifyFailure(){
  if(!MODELS.on)return;
  MODELS.failedCount++;
  if(MODELS.started&&!MODELS.failureNotified&&typeof toast==="function"){
    MODELS.failureNotified=true;MODELS.failureToastCount++;
    toast("CLASSIC FALLBACK ACTIVE","Some experimental 3D models couldn't load · procedural models remain in use","bad");
  }
  const el=typeof $==="function"?$("models"):null;
  if(el&&!el.classList.contains("hide")&&typeof modelsRender==="function")modelsRender();
}
function modelsStart(){
  if(MODELS.started)return;
  MODELS.started=true;MODELS.startedAt=performance.now();
  for(const go of MODELS.pending.splice(0))go();
  if(MODELS.failedCount>0&&!MODELS.failureNotified&&typeof toast==="function"){
    MODELS.failureNotified=true;MODELS.failureToastCount++;
    toast("CLASSIC FALLBACK ACTIVE","Some experimental 3D models couldn't load · procedural models remain in use","bad");
  }
}
// once the game has loaded: a model is put in only then. The island's lights aren't all there before (js/screens.js
// carLights), and how many there are is part of every lit shader program
const modelsReady=()=>new Promise(go=>{if(MODELS.started)go();else MODELS.pending.push(()=>go())});
// three.js r128's own GLTFLoader (vendor/, from the same npm package as three.min.js), checked against its hash
const MODEL_LOADER={src:"vendor/GLTFLoader.js",sri:"sha512-7ceL/jbmqBN0LhulOMl+WpzZrUN0FJMpU74JPAnD34pXpP8ZcFwG07TAAS7t9UzYzqEJR0rFGVcc4ptwceXslA=="};
/** @returns {Promise<any>} the GLTFLoader class, its script added to the page the first time it's asked for */
function modelLoader(){
  if(MODELS.loader)return MODELS.loader;
  return MODELS.loader=new Promise((ok,no)=>{
    if(THREE.GLTFLoader)return ok(THREE.GLTFLoader);
    const s=document.createElement("script");s.src=MODEL_LOADER.src;s.integrity=MODEL_LOADER.sri;
    s.onload=()=>THREE.GLTFLoader?ok(THREE.GLTFLoader):no(new Error("the loader script has no GLTFLoader"));
    s.onerror=()=>no(new Error("couldn't load "+MODEL_LOADER.src));
    document.head.appendChild(s)});
}
// a GLTFLoader whose pictures come through an <img> (THREE.TextureLoader). r128 otherwise uses ImageBitmapLoader in
// Chrome, which fetch()es each picture from a blob: address, and the page's connect-src (rightly) refuses those: the
// pictures never arrived and the load hung. An image from a blob: address is allowed (img-src blob:), so the policy
// stays as it is
function modelReader(L){
  const ld=new L();
  ld.register(p=>({name:"pm_img_textures",loadTexture:i=>{const t=p.json.textures[i];
    return p.loadTextureImage(i,p.json.images[t.source],new THREE.TextureLoader(p.options.manager))}}));
  return ld}
// the pictures a material uses, each once (one can be both the roughness and the metalness)
const matPictures=m=>new Set(Object.values(m).filter(t=>t&&t.isTexture));
// frees a model nothing draws: its shapes, materials and pictures. Says how many there were
function modelFree(root){
  const own=new Set();
  if(root)root.traverse(o=>{if(o.isMesh){own.add(o.geometry);for(const m of [].concat(o.material)){own.add(m);for(const t of matPictures(m))own.add(t)}}});
  for(const r of own)r.dispose();
  return own.size}
// why a model didn't load: an error's message, or what a failed request (r128 passes on its event) says
const modelWhy=e=>e&&e.message||(e&&e.target&&e.target.status?"HTTP "+e.target.status:"it couldn't be fetched");
const modelWarn=(url,f)=>console.warn("Model "+url+" not used ("+f.state+"): "+f.error+". Keeping the look built in code.");
/** one model file, loaded once: the parsed glTF, or null if it failed or came too late. Its state goes from "loading"
 * to "loaded", "failed" or "timeout"; whoever puts a loaded one in makes it "ready", or calls modelFailed
 * @param {string} url @returns {Promise<any>} */
function loadModel(url){
  let f=MODELS.files.get(url);if(f)return f.p;
  f={state:"loading",error:"",late:false,freed:0,ms:0,t0:0,at:0,p:/** @type {Promise<any>|null} */(null)};MODELS.files.set(url,f);
  const F=f,t0=F.t0=performance.now();
  F.p=new Promise(done=>{
    let timer=0;
    const give=(state,why,g)=>{if(F.state!=="loading")return;clearTimeout(timer);F.state=state;F.error=why;F.at=performance.now();F.ms=Math.round(F.at-t0);
      if(why){modelWarn(url,F);modelNotifyFailure()}done(g)};
    const arm=()=>{if(F.state==="loading")timer=setTimeout(()=>give("timeout","no answer in "+MODELS.wait+" ms after loading",null),MODELS.wait)};
    if(MODELS.started)arm();else MODELS.pending.push(arm);
    const fail=e=>give("failed",modelWhy(e),null);
    modelLoader().then(L=>{
      // given up on while its loader was on the way: there is no use in downloading it
      if(F.state!=="loading")return;
      modelReader(L).load(url,g=>{
        // too late: the thing has carried on without it, so what was parsed is let go
        if(F.state!=="loading"){F.late=true;F.freed=modelFree(g.scene);return}
        if(g.scene)give("loaded","",g);else fail(new Error("there is no scene in it"))},undefined,fail)}).catch(fail)});
  return F.p;
}
// a model that loaded but couldn't be put in
function modelFailed(url,e){
  const f=MODELS.files.get(url);
  if(!f||f.state!=="loaded"){console.error(e);return}
  f.state="failed";f.error=modelWhy(e);modelWarn(url,f);modelNotifyFailure()}
addEventListener("resize",()=>{
  W=innerWidth;H=innerHeight;
  // Browser zoom and moving the window between screens can change the pixel density during play.
  const density=Math.min(devicePixelRatio||1,2);
  // A phone can resize the page while the later scripts are still loading, as its viewport settles: resolution sampling
  // (js/main.js) and the HUD layout (js/play.js) join in once they exist. This threw before the canvas was resized,
  // which left it at the old size until the next resize
  if(typeof resetResolutionSample==="function"){if(RES.baseline){prNow=RES.previous;renderer.setPixelRatio(prNow)}resetResolutionSample()}
  if(density!==PR_DEV){const atMax=prNow===PR_MAX;PR_DEV=density;gfxLimits();
    prNow=atMax?PR_MAX:clamp(prNow,PR_MIN,PR_MAX);renderer.setPixelRatio(prNow)}
  renderer.setSize(W,H,false);camera.aspect=W/H;fitZoom();camera.updateProjectionMatrix();if(typeof layoutHUD==="function")layoutHUD()
});

/* ================================================================ SKY + DAY/NIGHT */
// tileable cloud noise (periodic value-noise fbm), linear data
function cloudTex(){
  const N=256,img=new ImageData(N,N),hs=(x,y,p)=>{x=((x%p)+p)%p;y=((y%p)+p)%p;return hash2(x+p*7.1,y+p*3.3)};
  const vn=(x,y,p)=>{const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
    const a=hs(xi,yi,p),b=hs(xi+1,yi,p),c=hs(xi,yi+1,p),d=hs(xi+1,yi+1,p);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v};
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){let v=0,amp=.5,tot=0;for(let o=0,p=6;o<5;o++,p*=2){v+=vn(x/N*p,y/N*p,p)*amp;tot+=amp;amp*=.5}
    v/=tot;const i=(y*N+x)*4;img.data[i]=img.data[i+1]=img.data[i+2]=v*255;img.data[i+3]=255}
  const c=document.createElement("canvas");c.width=c.height=N;c.getContext("2d").putImageData(img,0,0);
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.LinearEncoding;t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;
}
const skyU={top:{value:new THREE.Color()},hor:{value:new THREE.Color()},bot:{value:new THREE.Color(0x163e55)},
  sunDir:{value:new V3(0,1,0)},sunCol:{value:new THREE.Color()},sunVis:{value:1},
  cloudT:{value:null},cT:{value:0},cLit:{value:new THREE.Color()},cShade:{value:new THREE.Color()}};
// hash2 is needed before the terrain section defines the noise helpers
function hash2(x,z){const s=Math.sin(x*127.1+z*311.7)*43758.5453;return s-Math.floor(s)}
skyU.cloudT.value=cloudTex();
const sky=new THREE.Mesh(new THREE.SphereGeometry(3800,32,16),new THREE.ShaderMaterial({uniforms:skyU,side:THREE.BackSide,depthWrite:false,fog:false,
  vertexShader:"varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader:"uniform vec3 top,hor,bot,sunCol,sunDir,cLit,cShade;uniform float sunVis,cT;uniform sampler2D cloudT;varying vec3 vD;"+
  "void main(){vec3 d=normalize(vD);float y=d.y;vec3 c=y>0.?mix(hor,top,pow(smoothstep(0.,.5,y),.75)):mix(hor,bot,smoothstep(0.,.06,-y));"+
  "float s=max(dot(d,normalize(sunDir)),0.);c+=sunCol*(pow(s,1400.)*5.+pow(s,90.)*.3+pow(s,7.)*.16)*sunVis;"+
  // clouds: a flat layer seen in perspective, drifting slowly, lit on the sun side and fading into the haze
  "if(y>0.){vec2 p=d.xz/(y+.09)*.16+vec2(cT*.0025,cT*.0011);float n=texture2D(cloudT,p).r*.65+texture2D(cloudT,p*2.7+.31).r*.35;"+
  "float cov=smoothstep(.5,.78,n)*smoothstep(.0,.16,y);float th=smoothstep(.5,.95,n);"+
  "vec3 cc=mix(cLit,cShade,th*.75)+sunCol*pow(s,6.)*.5*sunVis;c=mix(c,cc,cov*.92);}"+
  "gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}"}));
sky.renderOrder=-10;sky.frustumCulled=false;scene.add(sky);

const stars=(()=>{const n=1400,p=new Float32Array(n*3);for(let i=0;i<n;i++){const u=Math.random()*TAU,v=Math.acos(Math.random()*.95);p[i*3]=Math.sin(v)*Math.cos(u)*3500;p[i*3+1]=Math.cos(v)*3500;p[i*3+2]=Math.sin(v)*Math.sin(u)*3500}
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(p,3));
  const m=new THREE.Points(g,new THREE.PointsMaterial({color:0xffffff,size:1.6,sizeAttenuation:false,transparent:true,opacity:0,fog:false,depthWrite:false}));
  m.frustumCulled=false;m.renderOrder=-9;scene.add(m);return m})();

const hemi=new THREE.HemisphereLight(0xd6e4f0,0x6b5a40,1);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xfff2dc,2.3);
sun.castShadow=true;sun.shadow.mapSize.set(isTouch?1024:2048,isTouch?1024:2048);
sun.shadow.camera.near=30;sun.shadow.camera.far=440;
sun.shadow.camera.left=-95;sun.shadow.camera.right=95;sun.shadow.camera.top=95;sun.shadow.camera.bottom=-95;
// Express the depth offset in metres so it does not grow with the shadow camera range.
sun.shadow.bias=-.035/(sun.shadow.camera.far-sun.shadow.camera.near);
sun.shadow.normalBias=isTouch?.045:.028;
scene.add(sun);scene.add(sun.target);

// keyframes by sun elevation (sine of the sun's angle above the horizon)
const SKYK=[
 // night: a bright moon and a blue sky glow, so the land stays readable without losing the night look
 {e:-.3, top:0x07102a,hor:0x1a2848,sun:0x000000,lc:0x9fb4e6,li:.95,hi:1.05,hs:0x4a6296,hg:0x23252f,fog:0x16223c,sea:0x2e3d5c,cl:0x26304a,cs:0x111827},
 {e:-.05,top:0x1d2d52,hor:0xc77b55,sun:0xff6a30,lc:0xff9a62,li:.8, hi:.45,hs:0x7a6e86,hg:0x2c2220,fog:0x6f5a5a,sea:0x8a7f92,cl:0xd38a6a,cs:0x4a4058},
 {e:.06, top:0x3d6aa6,hor:0xf0b07a,sun:0xffaa5a,lc:0xffbf80,li:2.4,hi:.6, hs:0xb8bccb,hg:0x5a4a38,fog:0xdcb592,sea:0xe6d6c8,cl:0xffd2a8,cs:0x8d7f8c},
 {e:.28, top:0x2c6cc0,hor:0xb9d2e4,sun:0xfff0d0,lc:0xfff1da,li:3.2,hi:.62,hs:0xc4d8ee,hg:0x5e4f38,fog:0xbcd2e2,sea:0xffffff,cl:0xffffff,cs:0xaab4c2},
 {e:1,   top:0x1f5fb6,hor:0xaac8e0,sun:0xfff6e0,lc:0xfff8ee,li:3.4,hi:.62,hs:0xc4d8ee,hg:0x5e4f38,fog:0xb4cde0,sea:0xffffff,cl:0xffffff,cs:0xa9b3c1}];
SKYK.forEach(k=>{for(const f of ["top","hor","sun","lc","hs","hg","fog","sea","cl","cs"])k[f]=new THREE.Color(k[f])});
const SUN=new V3(),MOON=new V3();let night=0;
function mixKey(f,a,b,t,out){return out.copy(a[f]).lerp(b[f],t)}
let water=null,lampMat=null,winGlowMat=null,poolMat=null;
// a photo-mode look: lights the scene as at its own hour, with a little exposure and colour of its own, without
// changing save.tod. Everything below is worked out afresh every frame, so the island's own light is back the
// moment the look is cleared
let photoLook=null;
// the clouds' clock: real time since the page opened, less the time spent in photo mode (frame() advances it)
let skyClock=0;
function applyDayNight(){
  const L=photoLook,th=((L&&L.tod!==undefined?L.tod:save.tod)-6)/24*TAU;
  SUN.set(Math.cos(th),Math.sin(th),.42).normalize();
  const e=SUN.y;
  let i=0;while(i<SKYK.length-2&&e>SKYK[i+1].e)i++;
  const a=SKYK[i],b=SKYK[i+1],t=clamp((e-a.e)/(b.e-a.e),0,1);
  mixKey("top",a,b,t,skyU.top.value);mixKey("hor",a,b,t,skyU.hor.value);mixKey("sun",a,b,t,skyU.sunCol.value);
  skyU.sunDir.value.copy(SUN);skyU.sunVis.value=smooth(-.12,.02,e);
  mixKey("cl",a,b,t,skyU.cLit.value);mixKey("cs",a,b,t,skyU.cShade.value);skyU.cT.value=skyClock;
  mixKey("lc",a,b,t,sun.color);sun.intensity=lerp(a.li,b.li,t);
  hemi.intensity=lerp(a.hi,b.hi,t);mixKey("hs",a,b,t,hemi.color);mixKey("hg",a,b,t,hemi.groundColor);
  // Rebalance daylight towards sky fill so paint stays readable in deep shade.
  // Follow direct light through weather changes and leave dusk and night alone.
  const fill=sun.intensity*.17*smooth(.06,.32,e);
  hemi.intensity+=fill;sun.intensity-=fill*.66;
  mixKey("fog",a,b,t,scene.fog.color);
  night=smooth(.04,-.12,e);
  scene.fog.near=lerp(260,140,night);scene.fog.far=lerp(1700,900,night);
  if(water)mixKey("sea",a,b,t,water.material.color);
  stars.material.opacity=night*.9;
  renderer.toneMappingExposure=.92+.2*night;
  if(poolMat){poolMat.opacity=night*.5;poolMat.visible=night>.02}
  if(lampMat)setLampGlow(lampMat,lampHalo,night);
  if(winGlowMat)winGlowMat.emissiveIntensity=night*1.15;
  if(e>-.06)MOON.copy(SUN);else MOON.copy(SUN).negate();
  if(MOON.y<.25){MOON.y=.25;MOON.normalize()}
  if(L&&L.col){renderer.toneMappingExposure*=L.exp;scene.fog.color.lerp(L.col,L.k);sun.color.lerp(L.col,L.k*.5)}
  if(CAR_ENV.tex)updateCarEnv(false);
  for(const m of TRAFFIC_MATS)m.emissiveIntensity=.35+night*1.1;
}
