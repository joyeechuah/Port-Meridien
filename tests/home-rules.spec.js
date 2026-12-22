const {test,expect}=require("@playwright/test");
const vm=require("node:vm"), fs=require("node:fs"), path=require("node:path");
const read=file=>fs.readFileSync(path.join(__dirname,"../js",file+".js"),"utf8");
function section(text,start,end){
  const a=text.indexOf(start), b=text.indexOf(end,a);
  if(a<0||b<0)throw Error("Missing "+start);
  return text.slice(a,b);
}
function game(stored={}){
  const nodes=new Map(),writes=[];
  const $=id=>{
    if(!nodes.has(id))nodes.set(id,{appendChild(){},addEventListener(){},setAttribute(){}});
    return nodes.get(id);
  };
  const ctx=vm.createContext({window:{},document:{hidden:false,createElement:()=>({dataset:{}})},
    save:{cr:10000,...stored},state:"GARAGE",WANTED:{lvl:0},CL:{meta:{}},tabIdle:false,$,SAVE:{ok:true,gen:0,bootProg:""},
    STARTERS:["starter"],show(id,visible){$(id).visible=visible;},updateMoney(){},
    persist(){vm.runInContext("needsCommit()",ctx);writes.push(JSON.parse(JSON.stringify(ctx.save)));}});
  const core=read("core"),screens=read("screens");
  vm.runInContext([section(core,"const clamp=","\n"),section(core,"const NEEDS_START=","const save="),"save.skills=skillsClean(save.skills);save.wants=wantsClean(null);",
    section(core,"function needsClean(","\ntry{"),read("life"),read("home"),
    section(screens,"const CL_PREFS=","function clSummary("),
    section(screens,"function clNeeds(","// the account")].join("\n"),ctx);
  return {ctx,$,writes,run:code=>vm.runInContext(code,ctx)};
}
test("35 catalogue entries describe eight groups, positive prices, geometry, comfort and actions",()=>{
  const {run}=game(),items=run("HOME_ITEMS");
  expect(items).toHaveLength(35);
  expect(new Set(items.map(i=>i.id)).size).toBe(35);
  expect(new Set(items.map(i=>i.group)).size).toBe(8);
  for(const i of items){
    expect(i.name.length).toBeGreaterThan(0);
    for(const n of [i.w,i.d,i.price])expect(Number.isInteger(n)&&n>0).toBe(true);
    expect(i.height).toBeGreaterThan(0);expect(i.comfort).toBeGreaterThanOrEqual(0);
    expect([null,"rest","snack","play","wash","workout"]).toContain(i.effect);
  }
});
test("the postcard board unlocks on the first valid card and derives capped comfort from album order",()=>{
  const {run,writes}=game({postcards:["unknown"]});
  expect(run('homeItemUnlocked("postcard-board")')).toBe(false);
  expect(run('homePlace("postcard-board",5,4)')).toBe(false);
  expect(writes).toHaveLength(0);
  run('save.postcards=["cove"]');
  expect(run('homeItemUnlocked("postcard-board") && homePlace("postcard-board",5,4,1)')).toBe(true);
  expect(writes[0]).toMatchObject({cr:9560,home:{items:[{id:"postcard-board",x:5,z:4,r:1}]}});
  expect(run("homeComfort(save.home)")).toBe(4);
  run('save.postcards=["cove","summit","cove","unknown"]');
  expect(run("postcardBoardCards()")).toEqual(["summit","cove"]);
  expect(run("homeComfort(save.home)")).toBe(5);
  run("save.postcards=POSTCARDS.map(card=>card.id)");
  expect(run("homeComfort(save.home)")).toBe(11);
  expect(writes).toHaveLength(1);
});
test("the postcard board round-trips as an ordinary placed item and counts in layout progress",()=>{
  const first=game({postcards:["summit"]});
  first.run('homePlace("postcard-board",5,4);save.home.items[0].cards=["fake"];save.home.items[0].comfort=100;save.home=homeClean(save.home)');
  const payload=first.run("clPayload(save)");
  const reloaded=game(JSON.parse(JSON.stringify(payload)));
  expect(payload.home.items).toEqual([{id:"postcard-board",x:5,z:4,r:0}]);
  expect(payload.postcards).toEqual(["summit"]);
  expect(Object.keys(payload).sort()).toEqual(Object.keys(game({postcards:["summit"]}).run("clPayload(save)")).sort());
  expect(reloaded.run("homeComfort(save.home)")).toBe(4);
  expect(reloaded.run("clProg(save)")).toBe(first.run("clProg(save)"));
  expect(reloaded.run("clProg({...save,home:undefined})")).not.toBe(reloaded.run("clProg(save)"));
  expect(game({home:payload.home}).run("[save.home.items.length,homeComfort(save.home)]")).toEqual([1,3]);
});
test("half-metre grid reserves the railing and top landing, including rotated footprints",()=>{
  const {run}=game();
  expect(run("[HOME_ORIGIN,HOME_CELL,HOME_COLS,HOME_ROWS]")).toEqual([{x:.5,y:5.25,z:19},.5,42,21]);
  for(const [x,z,r,ok] of [[40,17,0,true],[40,18,0,false],[40,17,1,false],[38,19,1,true],[38,20,1,false],[0,1,0,false],
    [3,14,0,false],[4,15,0,true],[-1,4,0,false],[4,4,4,false],[1.5,4,0,false]])
    expect(run(`homeFits(save.home,"single",${x},${z},${r})`)).toBe(ok);
});
test("placement, move, turn and sale commit the layout and wallet together",()=>{
  const {run,writes,ctx}=game();
  expect(run('homePlace("single",5,4)')).toBe(true);
  expect(writes[0]).toMatchObject({cr:9200,home:{items:[{id:"single",x:5,z:4,r:0}]}});
  expect(run('homePlace("stool",7,4)')).toBe(true);
  expect(run("homeTurn(0)")).toBe(false);
  expect(run("homeMove(0,6,4)")).toBe(false);
  expect(run("homeMove(0,10,4) && homeTurn(0)")).toBe(true);
  expect(ctx.save.home.items[0]).toMatchObject({x:10,z:4,r:1});
  expect(run("homeSell(0)")).toBe(true);
  expect(ctx.save.cr).toBe(9640);expect(ctx.save.home.items).toHaveLength(1);
  ctx.save.cr=0;const count=writes.length;
  expect(run('homePlace("single",8,8)||homeSell(-1)')).toBe(false);
  ctx.tabIdle=true;expect(run("homeSell(0)")).toBe(false);
  expect(writes.length).toBe(count);
});
test("save cleaning rejects malformed fields, overlaps, unknown ids and unsafe coordinates",()=>{
  const {run}=game(),empty=run("homeClean(null)");
  for(const raw of ["null","[]","{v:2}","42"])expect(run("homeClean("+raw+")")).toEqual(empty);
  const plan=run(`homeClean({v:1,wall:"sage",floor:"invalid",items:[
    null,{id:"__proto__",x:3,z:3,r:0},{id:"single",x:4,z:4,r:0,junk:"bad"},
    {id:"stool",x:5,z:5,r:0},{id:"stool",x:Infinity,z:4,r:0},
    {id:"stool",x:0,z:0,r:0},{id:"stool",x:41,z:21,r:0}]})`);
  expect(run('const sparse=[];sparse[4000000000]={id:"lamp",x:4,z:4,r:0};homeClean({v:1,items:sparse}).items.length')).toBe(1);
  expect(plan).toEqual({v:1,wall:"sage",floor:"oak",items:[
    {id:"single",x:4,z:4,r:0},{id:"stool",x:41,z:20,r:0}]});
});
test("a 22nd row ran half into the back wall: an old layout's piece there moves forward past whatever is in its way, or is paid back",()=>{
  const {run}=game();
  const r=run(`const lost=[],plan=homeClean({v:1,items:[{id:"stool",x:41,z:21,r:0},{id:"stool",x:40,z:21,r:0},
    {id:"stool",x:40,z:20,r:0},{id:"single",x:6,z:18,r:0},{id:"stool",x:10,z:21,r:0},
    ...[17,18,19,20].map(z=>({id:"stool",x:10,z,r:0}))]},lost);({items:plan.items,lost})`);
  // the stool already in row 20 keeps its place, and the one behind it moves past it to row 19; the stool behind four
  // others has nowhere within four rows, and is paid back
  expect(r.items).toEqual(expect.arrayContaining([{id:"stool",x:41,z:20,r:0},{id:"stool",x:40,z:20,r:0},{id:"stool",x:40,z:19,r:0},
    {id:"single",x:6,z:17,r:0}]));
  expect(r.lost).toEqual(["stool"]);expect(r.items.length).toBe(8);
  expect(run('homeRefund(["stool","single"])')).toBe(960);
});
test("cleaning and purchasing enforce the same 60-piece cap and comfort caps at 100",()=>{
  const {run}=game();
  expect(run(`save.home=homeClean({v:1,items:Array.from({length:80},(_,i)=>(
    {id:"stool",x:i%40,z:2+Math.floor(i/40),r:0}))}); save.home.items.length`)).toBe(60);
  expect(run('homePlace("stool",41,9)')).toBe(false);
  expect(run("homeComfort(save.home)")).toBe(100);
});
test("cloud compares whole rooms, ignoring empty legacy layouts and insertion order",()=>{
  const {run}=game();
  expect(run('clProg({})===clProg({home:homeClean(null)})')).toBe(true);
  expect(run('clFresh({cr:120000,owned:STARTERS,home:homeClean(null)})')).toBe(true);
  expect(run('homePlace("vase",8,5);homePlace("lamp",7,4); const key=clProg(save);save.home.items.reverse();clProg(save)===key')).toBe(true);
  expect(run('clFresh({cr:120000,owned:STARTERS,home:save.home})')).toBe(false);
  expect(run('homeMove(0,12,8);clProg(save)===key')).toBe(false);
  expect(run('clProg({home:{v:1,wall:"sage"}})===clProg({})')).toBe(false);
});
test("REST retains its base gain and lock; a bed and comfort improve it at home only",()=>{
  const {run}=game();
  expect(run('NEEDS.energy=0; needsRest() && NEEDS.energy')).toBe(40);
  expect(run('homePlace("single",4,4);needsRest()')).toBe(false);
  expect(run('NS.t=30;NEEDS.energy=0;needsRest();NEEDS.energy')).toBeCloseTo(60.24);
  expect(run('state="DRIVE";NS.t=65;needsRest()')).toBe(false);
});
test("furniture gates each button and reward; TV and computer share PLAY",()=>{
  const {run,$}=game();
  run("restSync()");expect($("gPlay").visible).toBe(false);expect($("gSnack").visible).toBe(false);
  expect(run('homeUse("snack")||homeUse("play")')).toBe(false);
  run('homePlace("computer",5,4);homePlace("fridge",10,4);NEEDS.hunger=0;NEEDS.fun=0');
  expect($("gPlay").visible&&$("gSnack").visible).toBe(true);
  expect(run('homeUse("play") && homeUse("snack") && [NEEDS.fun,NEEDS.hunger]')).toEqual([25,30]);
  expect(run('homeUse("snack");save.skills.cooking')).toBe(4);
  expect(run('homeSell(0);homePlace("tv",5,4);homeUse("play")')).toBe(false);
  run("homeSell(0)");expect($("gSnack").visible).toBe(false);
});
test("home cooldowns survive saving and reloading at the remaining active-play time",()=>{
  const g=game();g.run('homePlace("fridge",6,3);homePlace("tv",10,3);NEEDS.hunger=0;NEEDS.fun=0;homeUse("snack");NS.t=60;homeUse("play")');
  const h=game(g.writes.at(-1));
  expect(h.run('NS.t=119.9;homeUse("snack")')).toBe(false);
  expect(h.run('NS.t=120;homeUse("snack")')).toBe(true);
  expect(h.run('homeUse("play")')).toBe(false);
  expect(h.run('NS.t=180;homeUse("play")')).toBe(true);
});
test("full needs, hidden tabs and wanted status do not consume rewards; comfort gains clamp",()=>{
  const {run}=game();
  run('homePlace("fridge",7,7);homePlace("sofa",10,7);NEEDS.hunger=100');
  expect(run('homeUse("snack")')).toBe(false);
  expect(run('NEEDS.hunger=80;document.hidden=true;homeUse("snack")')).toBe(false);
  expect(run('document.hidden=false;WANTED.lvl=1;homeUse("snack")')).toBe(false);
  expect(run('WANTED.lvl=0;homeUse("snack") && NEEDS.hunger')).toBe(100);
  expect(run('homeGain("snack")')).toBeCloseTo(30.3);
});
test("equal-progress cloud adoption keeps needs and their remaining waits together",()=>{
  const {run}=game();
  run('needsCommit();CL.meta.needs=needsKey(save);clNeeds({needs:save.needs,homeWait:{snack:90,play:2000}})');
  expect(run("save.homeWait")).toEqual({snack:90,play:180});
  expect(run('clProg({homeWait:{snack:1}})===clProg({})')).toBe(true);
});

test("different local and account finishes trigger a whole-save choice",()=>{
  const {run,ctx}=game({cr:120000,owned:["starter"]});
  expect(run('homeFinish("unknown","tile")')).toBe(false);
  expect(run('homeFinish("sage","tile")')).toBe(true);
  ctx.CL.user={uid:"home-owner"};
  ctx.CL.meta.owner=ctx.CL.user.uid;
  Object.assign(ctx,{SAVE_KEY:"main",CLOUD_KEY:"meta",localStorage:{getItem:()=>null}});
  ctx.clSet=st=>{ctx.CL.st=st;};ctx.clPickShow=()=>{};
  ctx.doc=run('({rev:7,save:JSON.stringify({...save,home:{...save.home,wall:"sand"}})})');
  vm.runInContext(section(read("screens"),"function clReconcile(","function clWork("),ctx);
  run("clReconcile(doc)");
  expect(ctx.CL.st).toBe("conflict");
  expect(ctx.CL.pick.cloud.home.wall).toBe("sand");
  expect(ctx.save.home.wall).toBe("sage");
  expect(ctx.CL.pick.current()).toBe(true);
  ctx.CL.user={uid:"other-owner"};
  expect(ctx.CL.pick.current()).toBe(false);
});
test("the cooldown clock advances during visible play and stops while paused or hidden",()=>{
  const {run,ctx}=game();
  Object.assign(ctx,{workTick(){},BOAT:{on:false},FOOT:{on:true}});
  run('needsHints=()=>{};homePlace("fridge",8,4);NEEDS.hunger=0;homeUse("snack");state="PAUSE";needsTick(180)');
  run('state="DRIVE";document.hidden=true;needsTick(180);document.hidden=false;state="GARAGE"');
  expect(run('homeUse("snack")')).toBe(false);
  run('state="DRIVE";for(let i=0;i<180;i++)needsTick(1);state="GARAGE"');
  expect(run('homeUse("snack")')).toBe(true);
});
test("an oversized old layout: only so many entries are looked at, and only a piece that fitted in the old layout is moved or paid back",()=>{
  const {run}=game();
  // 200 copies of one canopy bed against the old back wall, behind a stool that leaves it no room: one bed stood there
  const r=run(`const lost=[],plan=homeClean({v:1,items:[{id:"stool",x:10,z:17,r:0},
    ...Array.from({length:200},()=>({id:"canopy",x:10,z:18,r:0}))]},lost);({items:plan.items,lost})`);
  expect(r).toEqual({items:[{id:"stool",x:10,z:17,r:0}],lost:["canopy"]});
  // a piece over where an old back-row piece stood never stood there: it goes (unpaid), and the bed moves forward
  const s=run(`const lost2=[],plan2=homeClean({v:1,items:[{id:"canopy",x:10,z:18,r:0},{id:"lamp",x:11,z:19,r:0}]},lost2);({items:plan2.items,lost:lost2})`);
  expect(s).toEqual({items:[{id:"canopy",x:10,z:17,r:0}],lost:[]});
  // past twice the cap's worth of entries, nothing more is looked at
  expect(run(`homeClean({v:1,items:[...Array(120).fill(null),{id:"lamp",x:4,z:4,r:0}]}).items.length`)).toBe(0);
});
