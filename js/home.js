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
function homeRect(id,x,z,r){
  const item=homeById.get(id);
  return {x,z,w:r%2?item.d:item.w,d:r%2?item.w:item.d};
}
const homeOverlap=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.z<b.z+b.d&&b.z<a.z+a.d;
// r counts clockwise quarter turns. x,z always locate the minimum corner after rotation.
function homeFits(plan,id,x,z,r,skip=-1){
  if(!homeById.has(id)||![x,z,r].every(Number.isInteger)||r<0||r>3)return false;
  const rect=homeRect(id,x,z,r);
  return x>=0&&z>=0&&x+rect.w<=HOME_COLS&&z+rect.d<=HOME_ROWS&&
    !HOME_CLEAR.some(area=>homeOverlap(rect,area))&&
    !plan.items.some((p,i)=>i!==skip&&homeOverlap(rect,homeRect(p.id,p.x,p.z,p.r)));
}
function homeClean(raw,lost=null){
  const plan={v:1,wall:HOME_WALLS[0],floor:HOME_FLOORS[0],items:[]};
  if(!raw||Array.isArray(raw)||raw.v!==1)return plan;
  const back=[],was=p=>homeRect(p.id,p.x,p.z,p.r),free=rect=>!back.some(b=>homeOverlap(rect,was(b)));
  if(HOME_WALLS.includes(raw.wall))plan.wall=raw.wall;
  if(HOME_FLOORS.includes(raw.floor))plan.floor=raw.floor;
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
{const lost=[];save.home=homeClean(typeof lifeExtra!=="undefined"&&lifeExtra?.home?null:save.home,lost);save.cr+=homeRefund(lost)}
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
  if(typeof lifeExtra!=="undefined"&&lifeExtra?.home&&raw===save.home)raw=lifeExtra.home;
  const plan=homeClean(raw);
  if(!plan.items.length&&plan.wall===HOME_WALLS[0]&&plan.floor===HOME_FLOORS[0])return null;
  // Selection indices are local to the editor. Placement order has no bearing on the layout.
  plan.items.sort((a,b)=>a.z-b.z||a.x-b.x);
  return plan;
}
const homeEditable=()=>!(typeof lifeExtra!=="undefined"&&lifeExtra?.home)&&state==="GARAGE"&&!tabIdle&&!(CL&&CL.applying);
function homePlace(id,x,z,r=0){
  const p=save.home,item=homeById.get(id);
  if(!homeEditable()||!item||!homeItemUnlocked(id)||save.cr<item.price||p.items.length>=HOME_CAP||!homeFits(p,id,x,z,r))return false;
  p.items.push({id,x,z,r});save.cr-=item.price;wantEvent("place");homeChanged();return true;
}
function homeMove(index,x,z,r=undefined){
  const plan=save.home,p=plan.items[index];
  if(!homeEditable()||!Number.isInteger(index)||!p)return false;
  if(r===undefined)r=p.r;
  if(!homeFits(plan,p.id,x,z,r,index))return false;
  Object.assign(p,{x,z,r});homeChanged();return true;
}
function homeTurn(index){
  const p=save.home.items[index];
  return Number.isInteger(index)&&!!p&&homeMove(index,p.x,p.z,(p.r+1)%4);
}
function homeSell(index){
  const p=save.home.items[index];
  if(!homeEditable()||!Number.isInteger(index)||!p)return false;
  save.cr+=Math.floor(homeById.get(p.id).price*.75);save.home.items.splice(index,1);homeChanged();return true;
}
// Finishes are free, but count as progress even in an unfurnished room.
function homeFinish(wall,floor){
  if(!homeEditable()||!HOME_WALLS.includes(wall)||!HOME_FLOORS.includes(floor))return false;
  // (the finishes there already: nothing to save; Codex's audit)
  if(save.home.wall===wall&&save.home.floor===floor)return true;
  save.home.wall=wall;save.home.floor=floor;homeChanged();return true;
}
