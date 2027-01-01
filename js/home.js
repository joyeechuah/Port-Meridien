// Port Meridien: home furniture, placement and comfort rules.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope.
"use strict";
if(window.__gameOff)throw window.__gameOff;

// Garage-local metres. Cell (0,0) starts at the slab's front-left corner.
// 21 rows: the back wall's inner face is 10.75 m from the railing (a 22nd row ran half into the wall; homeClean moves
// what a save has there)
const HOME_ORIGIN={x:.5,y:5.25,z:19}, HOME_CELL=.5, HOME_COLS=42, HOME_ROWS=21, HOME_CAP=60;
// Half-open rectangles in cells: the front railing, and the landing beside the top stair.
const HOME_CLEAR=[{x:0,z:0,w:42,d:2},{x:0,z:15,w:4,d:4}];
const HOME_WALLS=["plaster","sage","sand","slate"], HOME_FLOORS=["oak","tile","concrete","walnut"];
const homeItem=(id,name,group,price,w,d,height,comfort,effect=null)=>({id,name,group,price,w,d,height,comfort,effect});
const HOME_ITEMS=[
  homeItem("single","Single bed","beds",800,2,4,.65,4,"rest"),
  homeItem("double","Double bed","beds",1600,3,4,.7,8,"rest"),
  homeItem("daybed","Linen daybed","beds",1200,2,4,.8,6,"rest"),
  homeItem("canopy","Canopy bed","beds",3000,4,4,2.3,12,"rest"),
  homeItem("stool","Woven stool","seating",160,1,1,.5,2),
  homeItem("armchair","Reading chair","seating",640,2,2,.95,6),
  homeItem("sofa","Harbour sofa","seating",1200,4,2,.9,10),
  homeItem("bench","Window bench","seating",400,3,1,.55,4),
  homeItem("side","Side table","tables",200,1,1,.55,1),
  homeItem("coffee","Coffee table","tables",360,2,1,.45,2),
  homeItem("dining","Dining table","tables",800,3,2,.75,4),
  homeItem("desk","Writing desk","tables",600,3,2,.75,3),
  homeItem("fridge","Kitchen fridge","kitchen",1400,2,2,1.8,0,"snack"),
  homeItem("icebox","Compact fridge","kitchen",800,1,2,.85,0,"snack"),
  homeItem("counter","Prep counter","kitchen",520,2,1,.9,2),
  homeItem("pantry","Pantry cabinet","kitchen",720,2,1,1.9,3),
  homeItem("tv","Television stand","fun",1600,3,1,1.2,0,"play"),
  homeItem("computer","Computer workstation","fun",2000,3,2,1.4,0,"play"),
  homeItem("records","Record cabinet","fun",640,2,1,.95,5),
  homeItem("books","Library shelf","fun",560,2,1,1.7,5),
  homeItem("palm","Potted palm","decor",320,2,2,1.5,5),
  homeItem("lamp","Floor lamp","decor",200,1,1,1.6,3),
  homeItem("vase","Stoneware vase","decor",120,1,1,.6,2),
  homeItem("screen","Folding screen","decor",480,3,1,1.7,4),
  homeItem("postcard-board","Postcard board","decor",440,2,1,1.45,3),
  // Life 2 step 2: bathroom and fitness. Always in the catalogue, whatever the switches say, because homeClean drops a
  // piece it doesn't know: a build that didn't list them would lose what a save has placed. homeSold decides what's sold
  homeItem("shower","Walk-in shower","bath",1800,2,2,2.1,4,"wash"),
  homeItem("tub","Soaking tub","bath",2600,2,4,.65,10,"wash"),
  homeItem("washbasin","Washbasin and mirror","bath",900,2,1,1.85,3,"wash"),
  homeItem("toilet","Toilet","bath",480,1,2,.85,2),
  homeItem("towels","Towel ladder","bath",240,1,1,1.6,3),
  homeItem("treadmill","Treadmill","fitness",2200,2,4,1.35,0,"workout"),
  homeItem("bike","Exercise bike","fitness",1500,1,3,1.2,0,"workout"),
  homeItem("weights","Weight bench","fitness",1800,3,3,1.15,0,"workout"),
  homeItem("dumbbells","Dumbbell rack","fitness",720,3,1,.9,1,"workout"),
  homeItem("yoga-mat","Yoga mat","fitness",200,2,4,.3,2,"workout")
];
const homeById=new Map(HOME_ITEMS.map(item=>[item.id,item]));
// The marker of a home with new furniture: every kind added since the first 25 pieces (a new kind goes in this list). A build
// from before a piece drops it, and its next backup wiped it from the account with no refund. With the marker the whole home
// is a Life 2 record (js/core.js lifeExtra), which builds since 18 Dec 2026 keep and lock. It stays when the last such piece
// is sold: an account under the Life 2 guard only takes a save with the fields it has
const HOME_KIT=1, HOME_KIT_GROUPS=["bath","fitness"];
/** @param {HomePlan} home @returns {HomePlan} */
const homeMarked=home=>home.kit||!home.items.some(p=>HOME_KIT_GROUPS.includes(homeById.get(p.id).group))?home:{...home,kit:HOME_KIT};
function homeRect(id,x,z,r){
  const item=homeById.get(id);
  return {x,z,w:r%2?item.d:item.w,d:r%2?item.w:item.d};
}
const homeOverlap=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.z<b.z+b.d&&b.z<a.z+a.d;

/* ---------- walls (Life 2 step 3) ---------- */
// {kind,dir,x,z,len}: a straight piece on the grid's lines, len cells from the point (x,z) along x or along z. A door or an
// archway is a piece of its own in the wall's line. The save keeps at most 128 pieces and 512 cells (js/core.js lifeHomeCheck)
const homeRoomsOn=()=>typeof LIFE2_ROOMS!=="undefined"&&LIFE2_ROOMS;
const HOME_WALL_MAX=128, HOME_WALL_CELLS=512, HOME_OPENING={door:2,arch:3};
// walls start three rows in from the railing, so there's always a way along it that two people could share (someone on foot
// is 70 cm wide, and between the railing and a wall two rows in there were 65 cm)
const HOME_WALL_FRONT=3;
const wallLine=w=>w.dir==="x"?w.z:w.x, wallFrom=w=>w.dir==="x"?w.x:w.z;
// whether a wall runs through a rectangle of cells: along its edge doesn't count
const wallCuts=(w,q)=>w.dir==="x"?q.z<w.z&&w.z<q.z+q.d&&q.x<w.x+w.len&&w.x<q.x+q.w:q.x<w.x&&w.x<q.x+q.w&&q.z<w.z+w.len&&w.z<q.z+q.d;
// what a door or an archway keeps clear: a metre on both sides
const wallClear=w=>w.dir==="x"?{x:w.x,z:w.z-2,w:w.len,d:4}:{x:w.x-2,z:w.z,w:4,d:w.len};
const wallTouches=(w,q)=>wallCuts(w,q)||w.kind!=="wall"&&homeOverlap(q,wallClear(w));
// why these walls can't stand together ("" if they can), round the furniture given
function wallsWhy(walls,items=[]){
  if(walls.length>HOME_WALL_MAX)return "That's the most walls a home can have ("+HOME_WALL_MAX+" pieces)";
  if(walls.reduce((n,w)=>n+w.len,0)>HOME_WALL_CELLS)return "That's the most wall a home can have ("+HOME_WALL_CELLS*HOME_CELL+" m)";
  const landing=HOME_CLEAR[1];
  for(const w of walls){const at=wallLine(w),from=wallFrom(w),end=from+w.len;
    if(w.dir==="x"?at<HOME_WALL_FRONT||at>=HOME_ROWS||from<0||end>HOME_COLS:at<=0||at>=HOME_COLS||from<HOME_WALL_FRONT||end>HOME_ROWS)return "Keep walls inside the room, clear of the railing";
    if(wallCuts(w,landing))return "Keep the top of the stairs clear";
    if(w.kind!=="wall"){const q=wallClear(w);
      if(q.x<0||q.z<0||q.x+q.w>HOME_COLS||q.z+q.d>HOME_ROWS)return "A door needs a metre clear on both sides"}
    for(const v of walls){if(v===w)continue;
      if(v.dir===w.dir&&wallLine(v)===at&&wallFrom(v)<end&&from<wallFrom(v)+v.len)return "There's a wall there already";
      if(w.kind!=="wall"&&!(v.dir===w.dir&&wallLine(v)===at)&&wallCuts(v,wallClear(w)))return "A door needs a metre clear on both sides"}
    for(const p of items){const q=homeRect(p.id,p.x,p.z,p.r);
      if(wallTouches(w,q))return "The "+homeById.get(p.id).name.toLowerCase()+" is in the way"}}
  return "";
}
// the walls with plain wall laid along a line from a to b, joined to what's there and round any doors
function wallsLay(walls,dir,line,a,b){
  const on=w=>w.dir===dir&&wallLine(w)===line,cells=new Set();
  for(const w of walls)if(on(w)&&w.kind==="wall")for(let k=0;k<w.len;k++)cells.add(wallFrom(w)+k);
  for(let k=a;k<b;k++)cells.add(k);
  for(const w of walls)if(on(w)&&w.kind!=="wall")for(let k=0;k<w.len;k++)cells.delete(wallFrom(w)+k);
  const out=walls.filter(w=>!on(w)||w.kind!=="wall");let run=null;
  for(const k of [...cells].sort((p,q)=>p-q)){
    if(run&&wallFrom(run)+run.len===k)run.len++;
    else out.push(run={kind:"wall",dir,x:dir==="x"?k:line,z:dir==="x"?line:k,len:1})}
  return out;
}
const wallsTried=(plan,walls)=>({walls,why:wallsWhy(walls,plan.items)});
// a wall from one grid point to another
function wallAdd(plan,x0,z0,x1,z1){
  const walls=plan.walls||[],dir=z0===z1?"x":"z",cells=list=>list.reduce((n,w)=>n+w.len,0);
  if(x0===x1&&z0===z1||x0!==x1&&z0!==z1)return{walls,why:"A wall runs straight between two points"};
  const next=dir==="x"?wallsLay(walls,dir,z0,Math.min(x0,x1),Math.max(x0,x1)):wallsLay(walls,dir,x0,Math.min(z0,z1),Math.max(z0,z1));
  return cells(next)===cells(walls)?{walls,why:"There's a wall there already"}:wallsTried(plan,next);
}
// the piece of wall nearest a point of the floor, in cells (null if none is within reach of it)
function wallNear(plan,x,z,reach=1.6){
  let best=null,far=reach;
  for(const w of plan.walls||[]){const along=w.dir==="x"?x:z,from=wallFrom(w),d=Math.hypot(along-clamp(along,from,from+w.len),(w.dir==="x"?z:x)-wallLine(w));
    if(d<far){far=d;best=w}}
  return best;
}
const wallAlong=(w,x,z)=>clamp(w.dir==="x"?x:z,wallFrom(w),wallFrom(w)+w.len);
// a door or an archway in the wall nearest the point, moved along it to the nearest place it can go. One that's there
// already changes into the kind asked for
function wallOpen(plan,kind,x,z){
  const walls=plan.walls||[],w=wallNear(plan,x,z),len=HOME_OPENING[kind];if(!w)return{walls,why:"Tap a wall to put it in"};
  if(w.kind===kind)return{walls,why:kind==="door"?"There's a door there already":"There's an archway there already"};
  const line=wallLine(w),mid=w.kind==="wall"?wallAlong(w,x,z):wallFrom(w)+w.len/2;
  const base=w.kind==="wall"?walls:wallsLay(walls.filter(v=>v!==w),w.dir,line,wallFrom(w),wallFrom(w)+w.len);
  const host=base.find(v=>v.kind==="wall"&&v.dir===w.dir&&wallLine(v)===line&&wallFrom(v)<=mid&&mid<=wallFrom(v)+v.len);
  let why="That wall is too short";
  const starts=[];for(let s=wallFrom(host);s+len<=wallFrom(host)+host.len;s++)if(Math.abs(s+len/2-mid)<=len)starts.push(s);
  starts.sort((a,b)=>Math.abs(a+len/2-mid)-Math.abs(b+len/2-mid));
  for(const s of starts){
    const opening={kind,dir:w.dir,x:w.dir==="x"?s:line,z:w.dir==="x"?line:s,len},from=wallFrom(host),end=from+host.len;
    const part=(a,b)=>b>a?[{kind:"wall",dir:w.dir,x:w.dir==="x"?a:line,z:w.dir==="x"?line:a,len:b-a}]:[];
    const r=wallsTried(plan,[...base.filter(v=>v!==host),...part(from,s),opening,...part(s+len,end)]);
    if(!r.why)return r;why=why==="That wall is too short"?r.why:why}
  return{walls,why};
}
// what REMOVE takes: a door or an archway (wall goes back in its place), or else the wall as far as the next corner each
// way, with any doors in it
function wallStretch(plan,x,z){
  const walls=plan.walls||[],w=wallNear(plan,x,z);if(!w)return null;
  if(w.kind!=="wall")return{w,from:wallFrom(w),end:wallFrom(w)+w.len};
  const line=wallLine(w),on=walls.filter(v=>v.dir===w.dir&&wallLine(v)===line),has=k=>on.some(v=>wallFrom(v)<=k&&k<wallFrom(v)+v.len);
  const corner=k=>walls.some(v=>v.dir!==w.dir&&wallLine(v)===k&&wallFrom(v)<=line&&line<=wallFrom(v)+v.len);
  let from=Math.min(Math.floor(wallAlong(w,x,z)),wallFrom(w)+w.len-1),end=from+1;
  while(!corner(from)&&has(from-1))from--;
  while(!corner(end)&&has(end))end++;
  return{w,from,end};
}
function wallRemove(plan,x,z){
  const walls=plan.walls||[],s=wallStretch(plan,x,z);if(!s)return{walls,why:"Tap a wall to take it out"};
  const {w,from,end}=s,line=wallLine(w);
  if(w.kind!=="wall")return wallsTried(plan,wallsLay(walls.filter(v=>v!==w),w.dir,line,from,end));
  const out=[];
  for(const v of walls){const a=wallFrom(v),b=a+v.len;
    if(v.dir!==w.dir||wallLine(v)!==line||b<=from||a>=end){out.push(v);continue}
    for(const[p,q]of[[a,from],[end,b]])if(q>p)out.push({...v,x:v.dir==="x"?p:line,z:v.dir==="x"?line:p,len:q-p})}
  return wallsTried(plan,out);
}
// how many parts of the room can't be reached from the stairs, furniture aside
function homeClosed(plan){
  if(!plan.walls||!plan.walls.length)return 0;
  const shut=new Set(),seen=new Uint8Array(HOME_COLS*HOME_ROWS);
  for(const w of plan.walls)if(w.kind==="wall")for(let k=0;k<w.len;k++)shut.add(w.dir+(w.dir==="x"?(w.x+k)+","+w.z:w.x+","+(w.z+k)));
  const fill=(x,z)=>{const todo=[[x,z]];seen[z*HOME_COLS+x]=1;
    while(todo.length){const[a,b]=todo.pop();
      for(const[p,q,key]of /** @type {[number,number,string][]} */([[a-1,b,"z"+a+","+b],[a+1,b,"z"+(a+1)+","+b],[a,b-1,"x"+a+","+b],[a,b+1,"x"+a+","+(b+1)]]))
        if(p>=0&&q>=0&&p<HOME_COLS&&q<HOME_ROWS&&!seen[q*HOME_COLS+p]&&!shut.has(key)){seen[q*HOME_COLS+p]=1;todo.push([p,q])}}};
  fill(HOME_CLEAR[1].x+1,HOME_CLEAR[1].z+1);
  let n=0;for(let z=0;z<HOME_ROWS;z++)for(let x=0;x<HOME_COLS;x++)if(!seen[z*HOME_COLS+x]){n++;fill(x,z)}
  return n;
}
// the walls as solid boxes in garage-local metres, heights above the room's floor: a door or an archway is only what's over it
const HOME_WALL_T=.05, HOME_WALL_H=2.7, HOME_DOOR_H=2.1, HOME_BACK=.21, homeBoxes=new WeakMap();
// where each door's leaf lies open: flat against the two squares of wall on one hand of it (end 0 or 1: before or after the
// opening) and one side (1 or -1: towards the greater row or column). Not across a wall that meets it there or over another
// door's leaf, and not behind furniture if there's a choice. A door with no such place slides into its wall, and has none
function homeDoorLeaves(plan){
  const walls=plan.walls||[],leaves=new Map(),taken=[];
  for(const w of walls){if(w.kind!=="door")continue;
    const line=wallLine(w),from=wallFrom(w),spots=[];
    for(const side of[1,-1])for(const end of[0,1]){
      const a=end?from+w.len:from-2,b=side>0?line:line-1,q=w.dir==="x"?{x:a,z:b,w:2,d:1}:{x:b,z:a,w:1,d:2};
      if(!walls.some(v=>v.kind==="wall"&&v.dir===w.dir&&wallLine(v)===line&&wallFrom(v)<=a&&a+2<=wallFrom(v)+v.len))continue;
      if(walls.some(v=>v.dir!==w.dir&&wallCuts(v,q))||taken.some(t=>homeOverlap(t,q)))continue;
      spots.push({end,side,q,busy:(plan.items||[]).some(p=>homeOverlap(homeRect(p.id,p.x,p.z,p.r),q))})}
    const at=spots.find(s=>!s.busy)||spots[0];if(at){leaves.set(w,at);taken.push(at.q)}}
  return leaves;
}
function homeWallBoxes(plan){
  const walls=plan.walls;if(!walls||!walls.length)return[];
  let out=homeBoxes.get(walls);if(out)return out;
  out=walls.map(w=>{const x=HOME_ORIGIN.x+w.x*HOME_CELL,z=HOME_ORIGIN.z+w.z*HOME_CELL,L=w.len*HOME_CELL,T=HOME_WALL_T;
    // (a plain wall's ends reach half its thickness on, to close a corner, but not into a doorway beside it)
    const from=wallFrom(w),door=k=>walls.some(v=>v.kind!=="wall"&&v.dir===w.dir&&wallLine(v)===wallLine(w)&&(wallFrom(v)===k||wallFrom(v)+v.len===k)),
      a=w.kind!=="wall"||door(from)?0:T,b=w.kind!=="wall"||door(from+w.len)?0:T,y0=w.kind==="wall"?0:HOME_DOOR_H;
    // (the last row stops 20 cm short of the back wall: a wall that far runs on into it)
    return w.dir==="x"?{x0:x-a,x1:x+L+b,z0:z-T,z1:z+T,y0,y1:HOME_WALL_H,w}:{x0:x-T,x1:x+T,z0:z-a,z1:z+L+(b&&from+w.len===HOME_ROWS?HOME_BACK:b),y0,y1:HOME_WALL_H,w}});
  // and an opening that far has a stub of wall behind it
  for(const w of walls)if(w.kind!=="wall"&&w.dir==="z"&&w.z+w.len===HOME_ROWS){const x=HOME_ORIGIN.x+w.x*HOME_CELL,z=HOME_ORIGIN.z+HOME_ROWS*HOME_CELL;
    out.push({x0:x-HOME_WALL_T,x1:x+HOME_WALL_T,z0:z,z1:z+HOME_BACK,y0:0,y1:HOME_WALL_H,w:{kind:"wall",dir:"z",x:w.x,z:HOME_ROWS,len:0}})}
  homeBoxes.set(walls,out);return out;
}
// whether a wall stands between two points of the floor (garage-local metres), so you can't use a bed through it
function homeWallBetween(ax,az,bx,bz,plan=save.home){
  return homeWallBoxes(plan).some(b=>{if(b.y0)return false;
    let lo=0,hi=1;
    for(const[p,d,q0,q1]of[[ax,bx-ax,b.x0,b.x1],[az,bz-az,b.z0,b.z1]]){
      if(Math.abs(d)<1e-9){if(p<q0||p>q1)return false;continue}
      const s=(q0-p)/d,t=(q1-p)/d;lo=Math.max(lo,Math.min(s,t));hi=Math.min(hi,Math.max(s,t))}
    return lo<=hi});
}
// a saved list of walls, if it's one these rules could have made (null if not)
function wallsClean(raw){
  if(!Array.isArray(raw)||raw.length>HOME_WALL_MAX)return null;
  const walls=[];
  for(const w of raw){
    if(!w||!["x","z"].includes(w.dir)||![w.x,w.z,w.len].every(Number.isInteger)||w.len<1||w.kind!=="wall"&&w.len!==(Object.hasOwn(HOME_OPENING,w.kind)?HOME_OPENING[w.kind]:-1))return null;
    walls.push({kind:w.kind,dir:w.dir,x:w.x,z:w.z,len:w.len})}
  return wallsWhy(walls)?null:walls;
}
// r counts clockwise quarter turns. x,z always locate the minimum corner after rotation.
function homeFits(plan,id,x,z,r,skip=-1){
  if(!homeById.has(id)||![x,z,r].every(Number.isInteger)||r<0||r>3)return false;
  const rect=homeRect(id,x,z,r);
  return x>=0&&z>=0&&x+rect.w<=HOME_COLS&&z+rect.d<=HOME_ROWS&&
    !HOME_CLEAR.some(area=>homeOverlap(rect,area))&&!(plan.walls||[]).some(w=>wallTouches(w,rect))&&
    !plan.items.some((p,i)=>i!==skip&&homeOverlap(rect,homeRect(p.id,p.x,p.z,p.r)));
}
function homeClean(raw,lost=null){
  const plan=/** @type {HomePlan} */ ({v:1,wall:HOME_WALLS[0],floor:HOME_FLOORS[0],items:[]});
  if(!raw||Array.isArray(raw)||raw.v!==1)return plan;
  const back=[],was=p=>homeRect(p.id,p.x,p.z,p.r),free=rect=>!back.some(b=>homeOverlap(rect,was(b)));
  if(HOME_WALLS.includes(raw.wall))plan.wall=raw.wall;
  if(HOME_FLOORS.includes(raw.floor))plan.floor=raw.floor;
  // (a home that never had a wall doesn't gain the field, and keeps its bytes)
  if(homeRoomsOn()&&"walls" in raw)plan.walls=wallsClean(raw.walls)||[];
  if(raw.kit===HOME_KIT)plan.kit=HOME_KIT;
  // A save holds at most HOME_CAP pieces, so twice that many entries are looked at and no more (an imported list can
  // be any length), and the old back-row pieces count towards the cap
  let seen=0;
  if(Array.isArray(raw.items))for(const key of Object.keys(raw.items)){
    // Sparse imported arrays may have an enormous length but only a few actual entries.
    if(!/^(0|[1-9]\d*)$/.test(key)||Number(key)>=raw.items.length)continue;
    if(++seen>HOME_CAP*2||plan.items.length+back.length>=HOME_CAP)break;
    const p=raw.items[key];if(!p)continue;
    // nothing stands where an old back-row piece stood, and one stood where it fitted in the old layout: in the slab,
    // clear of the railing and the landing and of everything else. Only such a piece is moved, or paid back
    if(homeFits(plan,p.id,p.x,p.z,p.r)&&free(was(p)))plan.items.push({id:p.id,x:p.x,z:p.z,r:p.r});
    else if(homeById.has(p.id)&&[p.x,p.z,p.r].every(Number.isInteger)&&p.r>=0&&p.r<=3){const r=was(p);
      if(r.z+r.d===HOME_ROWS+1&&r.x>=0&&r.z>=0&&r.x+r.w<=HOME_COLS&&!HOME_CLEAR.some(a=>homeOverlap(r,a))&&
        !plan.items.some(q=>homeOverlap(r,was(q)))&&free(r))back.push(p)}
  }
  // a piece against the back wall in the old 22-row layout: once everything else is in, it moves forward one row, or
  // up to four if those are taken; with no room it goes to lost, for its price to be paid back
  for(const p of back){if(plan.items.length===HOME_CAP)break;
    let z=-1;for(let dz=1;dz<=4&&z<0;dz++)if(homeFits(plan,p.id,p.x,p.z-dz,p.r))z=p.z-dz;
    if(z>=0)plan.items.push({id:p.id,x:p.x,z,r:p.r});else if(lost)lost.push(p.id);
  }
  return plan;
}
const homeRefund=lost=>lost.reduce((sum,id)=>sum+homeById.get(id).price,0);
// A home with walls or new furniture is a Life 2 record, kept whole in lifeExtra (js/core.js). It opens only if these rules give
// back exactly what it holds. Any other (a loft, pieces in storage, a wall or a piece of a kind they don't know, walls while
// rooms are off) is locked: kept, and not drawn or changed
let homeKnownOf=/** @type {any} */ (null),homeKnownIs=false;
function homeKnown(raw){
  if(!raw||!homeRoomsOn()&&raw.kit!==HOME_KIT)return false;
  if(raw!==homeKnownOf){homeKnownOf=raw;homeKnownIs=clCanon(homeClean(raw))===clCanon(raw)}
  return homeKnownIs;
}
const homeLocked=()=>typeof lifeExtra!=="undefined"&&!!lifeExtra?.home&&!homeKnown(lifeExtra.home);
{const lost=[],kept=typeof lifeExtra!=="undefined"?lifeExtra?.home:null;save.home=homeClean(kept?homeLocked()?null:kept:save.home,lost);save.cr+=homeRefund(lost)}
function homeHas(plan,effect){return plan.items.some(p=>homeById.get(p.id).effect===effect)}
// Use the same validation and order as the album, even when cards were picked up out of order.
function postcardBoardCards(){return typeof postcardsClean==="function"?postcardsClean(save.postcards):[]}
// the bathroom is for Hygiene, so it needs that switch as well as its own. Off, a piece already placed stays, and can be
// moved or sold, but does nothing (js/life.js)
function homeSold(item){
  if(item.group!=="bath"&&item.group!=="fitness")return true;
  return typeof LIFE2_PIECES!=="undefined"&&LIFE2_PIECES&&(item.group==="fitness"||LIFE2_HYGIENE);
}
function homeItemUnlocked(id){const it=homeById.get(id);return !!it&&homeSold(it)&&(id!=="postcard-board"||postcardBoardCards().length>0)}
function homeComfort(plan){
  let total=0,boards=0;
  for(const p of plan.items){
    total+=homeById.get(p.id).comfort;
    if(p.id==="postcard-board")boards++;
  }
  if(boards)total+=boards*Math.min(8,postcardBoardCards().length);
  return Math.min(100,total);
}
function homeProgress(raw){
  // A locked home has an empty gameplay plan. Even when lifeComparison removes
  // default extension fields, compare the actual layout held for this device.
  if(raw===save.home&&homeLocked())raw=lifeExtra.home;
  const plan=homeClean(raw);
  if(plan.walls&&!plan.walls.length)delete plan.walls;
  delete plan.kit;   // (the pieces are the progress, not their marker)
  if(!plan.walls&&!plan.items.length&&plan.wall===HOME_WALLS[0]&&plan.floor===HOME_FLOORS[0])return null;
  // Selection indices are local to the editor. Placement order has no bearing on the layout.
  plan.items.sort((a,b)=>a.z-b.z||a.x-b.x);
  return plan;
}
const homeEditable=()=>!homeLocked()&&state==="GARAGE"&&!tabIdle&&!(CL&&CL.applying);
function homePlace(id,x,z,r=0){
  const p=save.home,item=homeById.get(id);
  if(!homeEditable()||!item||!homeItemUnlocked(id)||save.cr<item.price||p.items.length>=HOME_CAP||!homeFits(p,id,x,z,r)||!homeKeeps({...p,items:[...p.items,{id,x,z,r}]}))return false;
  p.items.push({id,x,z,r});save.cr-=item.price;wantEvent("place");homeChanged();return true;
}
function homeMove(index,x,z,r=undefined){
  const plan=save.home,p=plan.items[index];
  if(!homeEditable()||!Number.isInteger(index)||!p)return false;
  if(r===undefined)r=p.r;
  if(!homeFits(plan,p.id,x,z,r,index)||!homeKeeps({...plan,items:plan.items.map((q,i)=>i===index?{...q,x,z,r}:q)}))return false;
  Object.assign(p,{x,z,r});homeChanged();return true;
}
function homeTurn(index){
  const p=save.home.items[index];
  return Number.isInteger(index)&&!!p&&homeMove(index,p.x,p.z,(p.r+1)%4);
}
function homeSell(index){
  const p=save.home.items[index];
  if(!homeEditable()||!Number.isInteger(index)||!p||!homeKeeps({...save.home,items:save.home.items.filter((q,i)=>i!==index)}))return false;
  save.cr+=Math.floor(homeById.get(p.id).price*.75);save.home.items.splice(index,1);homeChanged();return true;
}
// The walls as a whole, from wallAdd, wallOpen or wallRemove, or an earlier set to undo to. They're free, like the finishes
function homeWallsSet(walls){
  if(!homeRoomsOn()||!homeEditable()||wallsWhy(walls,save.home.items)||!homeKeeps({...save.home,walls}))return false;
  save.home.walls=walls;homeChanged();return true;
}
// The whole layout into the Life 2 record (js/core.js lifeExtra) once the home has had a wall or a new piece, and from then on
// always, even with none left: an account's copy that carries the Life 2 guard takes only a save that has the same fields. An
// older build keeps such a home as it is and locks it, where it would have dropped them
const homeRecorded=home=>typeof lifeExtra!=="undefined"&&!(typeof lifeBlocked!=="undefined"&&lifeBlocked)&&!homeLocked()&&!!(home.walls||homeMarked(home).kit);
// the record with this layout in it, or null if it hasn't the room (js/core.js lifeCheck)
function homeRecord(home){
  const extra=Object.assign(Object.create(null),lifeExtra);extra.home=JSON.parse(JSON.stringify(homeMarked(home)));
  try{return lifeCheck(extra)}catch(e){return null}
}
// Whether a layout can be saved. Every change asks before it's made, so a piece and its price are saved together or not at
// all: with the record full, a sofa's price was saved and the sofa wasn't (Codex's review of #293)
const homeKeeps=home=>!homeRecorded(home)||!!homeRecord(home);
// (homeUnsaved is only a safeguard: true if a layout got past that and still can't be kept. The stored one is left as it was)
let homeUnsaved=false;
function homeStore(){
  if(!homeRecorded(save.home))return true;
  const extra=homeRecord(save.home);if(extra){lifeExtra=extra;if(homeMarked(save.home)!==save.home)save.home.kit=HOME_KIT}
  homeUnsaved=!extra;return !homeUnsaved;
}
// Finishes are free, but count as progress even in an unfurnished room.
function homeFinish(wall,floor){
  if(!homeEditable()||!HOME_WALLS.includes(wall)||!HOME_FLOORS.includes(floor))return false;
  // (the finishes there already: nothing to save; Codex's audit)
  if(save.home.wall===wall&&save.home.floor===floor)return true;
  if(!homeKeeps({...save.home,wall,floor}))return false;
  save.home.wall=wall;save.home.floor=floor;homeChanged();return true;
}
