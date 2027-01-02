// Port Meridien: Game states, the garage, the dealership, menus and prompts, one game tab at a time, and the cloud save.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope (see docs/CODE_LAYOUT.md).
"use strict";
if(window.__gameOff)throw window.__gameOff;
/* ================================================================ STATE */
let state="LOAD",camMode=save.cam,camYaw=0;
const camP=new V3(),camL=new V3();
// the chase camera smooths where it sits relative to the car, not where it is in the world: smoothing a world position
// behind a moving car leaves a lag that depends on each frame's length, so with uneven frames (common on phones, 16 ms
// then 33 ms) the car shook back and forth on screen at speed. camOff/camLOff are the eye's and the look point's offsets
// from the car; camPSet is where the camera was left, so a move by anything else (snapCam, the garage exit) is noticed
const camOff=new V3(),camLOff=new V3(),camPSet=new V3(1e9,0,0),camVel=new V3();
const CAMS=["CHASE","FAR","BUMPER","COCKPIT"];$("chCam").textContent="CAM: "+CAMS[camMode];
let headLight=null,fillLight=null,curId=save.cur,testDrive=null;
// the two street lamps nearest the car shine for real, so the car (not just the road) lights up as it passes under them
const LAMP_LIGHTS=[0,1].map(()=>{const l=new THREE.PointLight(0xffc68a,0,26,1.3);scene.add(l);return l});
const curCar=()=>{const st=STREET.get(curId),id=st?st.base:curId;return STREET_EXTRA.get(id)||CARS.find(c=>c.id===id)||CARS[0]};
function hideRepair(){repairConfirm=false;const r=document.getElementById("repair");if(r)r.classList.add("hide")}
// under Pause the driving HUD, its chips and pads are inert: Tab reached CAM and Enter changed the camera behind
// the menu (bug hunt B09)
function setState(s){for(const id of ["hud","chips","pads"]){const el=document.getElementById(id);if(el)el.inert=s==="PAUSE"}if(s!=="PAUSE")hideRepair();if(s!=="GARAGE"&&typeof gMoreSet==="function")gMoreSet(false);if(typeof partyOpen==="function"&&partyOpen()&&s!=="GARAGE"&&s!=="DRIVE"&&typeof partyPanelClose==="function")partyPanelClose();if(typeof partyLeft==="function"&&!(typeof partyHome==="function"&&partyHome(s)))partyLeft();if(s==="GARAGE"){gunSync();hintHome()}if(typeof HV!=="undefined"){if(s!=="GARAGE")hvClose();hvShow(s)}if(typeof guestSync==="function")guestSync(s);if(s!=="DRIVE"){workClose();talkClose();FOOT.stop=0}   // a conversation ends with any other screen, the pause menu and Photo Mode too (js/life.js), and so does stopping to get out
  if(s==="GARAGE"||s==="DEALER"||s==="LOAD")rideEnd("home");   // indoors, a friend with you goes on their way
  if(s!=="DRIVE"&&s!=="PAUSE"&&camera.near!==.25){camera.near=.25;camera.updateProjectionMatrix()}
  if(BOAT.on&&(s==="GARAGE"||s==="DEALER"||s==="EXIT"||s==="LOAD"))boatEnd();if(FOOT.on&&(s==="GARAGE"||s==="DEALER"||s==="EXIT"||s==="LOAD"))footEnd();state=s;if(typeof sleepSync==="function")sleepSync();carIndoors(s==="GARAGE"||s==="DEALER"||s==="LOAD");$("c").style.cursor="default";if(s!=="DRIVE"){if(typeof GUN!=="undefined"&&GUN.ring){GUN.ring.visible=false;GUN.lock=null}promptAct=null;const p=document.getElementById("prompt");if(p)p.classList.add("hide")}}
function show(id,on){$(id).classList.toggle("hide",!on);if(id==="cloud"||id==="cloudPick"){syncArrivalClock();clInert()}}
// while the cloud save's dialog (or its chooser) is open, everything behind it is out of reach of Tab, and closing it
// puts the keyboard back where it was (Tab used to walk on into the garage's buttons; Codex's audit). What was inert
// already stays so afterwards
const CL_INERT=new Map();let clFocusWas=/** @type {HTMLElement|null} */ (null);
function clInert(){
  const on=!$("cloud").classList.contains("hide")||!$("cloudPick").classList.contains("hide");
  if(on&&!CL_INERT.size){const a=/** @type {HTMLElement} */ (document.activeElement);clFocusWas=a&&a!==document.body&&!a.closest("#cloud,#cloudPick")?a:null}
  // (the "playing in another tab" screen stands over the dialog: PLAY IN THIS TAB was made inert with the rest; Codex's
  // audit)
  for(const el of /** @type {HTMLElement[]} */ ([...document.body.children])){if(el.id==="cloud"||el.id==="cloudPick"||el.id==="tabIdle"||el.tagName==="SCRIPT")continue;
    if(on){if(!CL_INERT.has(el)){CL_INERT.set(el,el.inert);el.inert=true}}else if(CL_INERT.has(el)){el.inert=!!CL_INERT.get(el);CL_INERT.delete(el)}}
  if(!on&&clFocusWas){const f=clFocusWas;clFocusWas=null;if(f.isConnected&&f.offsetParent)try{f.focus({preventScroll:true})}catch(e){}}
}
// on a phone held upright, the car arrows midway between the lowest pill on the right and the car's name (index.html
// #gpick), checked each garage frame as pills come and go and the bar's height changes
// (OPTIONS opens over the others: its three don't move the arrows)
const GPICK_PILLS=["gMore","gBedActions","gSnack","gPlay","gBodyActions","gGuest","gParty"];let gpickWas="";
function gpickPlace(){
  if(!matchMedia("(max-width:560px) and (min-height:521px)").matches){if(gpickWas){gpickWas="";document.documentElement.style.removeProperty("--gpick-mid")}return}
  const n=$("gbar").querySelector(".cname");if(!n||!n.offsetParent)return;
  let low=0;for(const id of GPICK_PILLS){const e=$(id);if(e&&e.offsetParent){const b=e.getBoundingClientRect();if(b.height)low=Math.max(low,b.bottom)}}
  const v=Math.round((low+n.getBoundingClientRect().top)/2)+"px";if(v!==gpickWas){gpickWas=v;document.documentElement.style.setProperty("--gpick-mid",v)}
}
function hudClock(){const h=Math.floor(save.tod),m=Math.floor((save.tod-h)*60);$("clock").textContent=(h<10?"0":"")+h+":"+(m<10?"0":"")+m}
function hudOn(on){show("hud",on);show("chips",on);show("pads",on&&isTouch)}

/* ---------- player car ---------- */
// The headlight and the fill light exist, switched off, from the moment the world is built. Adding a light later
// makes the graphics card rebuild the program for every lit surface in one go, and that used to happen on the
// first frame after DRIVE: the picture froze there (about a second on a phone, far longer without a graphics card)
function carLights(){
  if(headLight)return;
  headLight=new THREE.SpotLight(0xfff4dc,0,150,.62,.55,1);headLight.target=new THREE.Object3D();fillLight=new THREE.PointLight(0xdfe6ff,0,14,1.4);
  scene.add(headLight);scene.add(headLight.target);scene.add(fillLight);
}
// the damage each of your cars has this session, while you drive another: swapping at the Auto Gallery and back
// repaired a car for nothing (Codex's audit). Going home repairs them all, as before
const CAR_DMG=new Map();
function attachCar(id,temp){
  const swap=id!==curId;
  if(swap)TYRE_FX.reset();
  if(swap){if(pc)showDamageSmoke(pc,0);if(curId&&save.owned.includes(curId))CAR_DMG.set(curId,P.damage||0);P.damage=P.damageT=0;repairWarnLevel=0}
  curId=id;if(!temp&&!STREET.has(id))save.cur=id;   // a taken car is never the car the save names as yours (ending a test drive begun in one used to store its made-up id)
  pc=getCar(id);pc.G.visible=true;
  if(swap&&save.owned.includes(id)&&CAR_DMG.get(id)){P.damage=CAR_DMG.get(id);repairWarnLevel=damageWarnTier(P.damage);showDamageSmoke(pc,P.damage)}
  // from here on its damage is P.damage. Left on the list, it was repaired once more at home after a roadside repair
  if(swap)CAR_DMG.delete(id);
  carLights();
  pc.G.add(headLight);pc.G.add(headLight.target);headLight.position.set(0,.7,pc.front_z+.35);headLight.target.position.set(0,-.6,30);
  // behind the car at about its own height, between it and the chase camera: keeps the car readable at
  // night without a glare off the rear window (a light from above lands its highlight right in view)
  pc.G.add(fillLight);fillLight.position.set(0,1.4,-6.5);
}
// the car body's lowest level and the four corners of its underside, in the car's own frame (wheels left out)
function underBox(c){
  const skip=new Set();c.wheels.forEach(w=>(w.parent||w).traverse(o=>skip.add(o)));
  const G=c.G,pos=G.position.clone(),rot=G.rotation.clone();G.position.set(0,0,0);G.rotation.set(0,0,0);G.updateMatrixWorld(true);
  const b=new THREE.Box3(),t=new THREE.Box3();
  G.traverse(o=>{if(!o.isMesh||skip.has(o)||!o.geometry)return;if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();t.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);b.union(t)});
  G.position.copy(pos);G.rotation.copy(rot);G.updateMatrixWorld(true);
  const x=Math.min(-b.min.x,b.max.x)*.97;
  return{y:b.min.y,c:[[-x,b.max.z*.97],[x,b.max.z*.97],[-x,b.min.z*.97],[x,b.min.z*.97],[-x,0],[x,0]]};
}
/* ---- Tyre effects. Read the rear contacts from placeCarMesh. No input, physics or scoring changes.
   Two fixed buffers for the whole car. The tracks sit on the surface and the puffs face the current
   camera, even when the photo camera moves around a frozen slide. */
const TYRE_FX=(()=>{
  const reduce=matchMedia("(prefers-reduced-motion: reduce)");
  const pairs=isTouch?80:160,limit=isTouch?32:56;
  function batch(name,count,map){
    const geo=new THREE.BufferGeometry(),ix=new Uint16Array(count*6);
    const pos=new THREE.BufferAttribute(new Float32Array(count*12),3).setUsage(THREE.DynamicDrawUsage);
    const col=new THREE.BufferAttribute(new Float32Array(count*16),4).setUsage(THREE.DynamicDrawUsage);
    const uv=new Float32Array(count*8);
    for(let i=0;i<count;i++){
      const k=4*i;ix.set([k,k+1,k+2,k+2,k+1,k+3],i*6);uv.set([0,0,1,0,0,1,1,1],i*8);
    }
    geo.setAttribute("position",pos);geo.setAttribute("color",col);geo.setAttribute("uv",new THREE.BufferAttribute(uv,2));
    geo.setIndex(new THREE.BufferAttribute(ix,1));geo.setDrawRange(0,0);
    const mat=new THREE.MeshBasicMaterial({map,vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide});
    const mesh=new THREE.Mesh(geo,mat);mesh.name=name;mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
    function finish(n){
      mesh.visible=n>0;geo.setDrawRange(0,n*6);
      if(n){pos.needsUpdate=true;col.needsUpdate=true}
    }
    return {mesh,pos,col,finish};
  }
  // A feathered strip for rubber, a soft disc for smoke and dust. No image downloads.
  function mask(round){
    const n=32,rgba=new Uint8Array(n*n*4);
    for(let i=0;i<n*n;i++){
      const x=(i%n+.5)*2/n-1,y=(Math.floor(i/n)+.5)*2/n-1;
      const grain=.88+.06*Math.sin(13*x+4*y)+.06*Math.cos(7*y-9*x*x);
      const a=round?Math.max(0,1-x*x-y*y)**1.6*grain:1-smooth(.68,1,Math.abs(x));
      rgba.set([255,255,255,Math.round(255*a)],4*i);
    }
    const tex=new THREE.DataTexture(rgba,n,n,THREE.RGBAFormat);
    tex.magFilter=tex.minFilter=THREE.LinearFilter;tex.needsUpdate=true;return tex;
  }
  const tracks=batch("Tyre marks",pairs*2,mask(false)),mist=batch("Tyre mist",limit,mask(true));
  // the road and its paint are pulled towards the camera (up to -2 and -24), and would hide marks that are not
  Object.assign(tracks.mesh.material,{polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-30});
  tracks.mesh.renderOrder=1;mist.mesh.renderOrder=2;
  const strips=Array.from({length:pairs},()=>({age:5,alpha:0,points:new Float32Array(24)}));
  const puffs=Array.from({length:limit},()=>({age:1,life:0,x:0,y:0,z:0,vx:0,vy:0,vz:0,g:0,size:0,alpha:0,tint:0,dx:0,dz:0,stretch:0,field:false}));
  const prev=new Float32Array(12),right=new V3(),up=new V3();
  const colours=[[.69,.72,.75],[.96,.72,.42]];
  let head=0,next=0,carry=0,link=false,lastX=0,lastZ=0,placed=false,seed=0,live=false;
  function reset(){
    for(const s of strips)s.age=5;
    for(const p of puffs)p.life=0;
    head=next=carry=0;link=placed=live=false;tracks.finish(0);mist.finish(0);
  }
  function step(dt,tr,wb,ch,sh,y0,y1){
    const x=P.x-wb*sh,z=P.z-wb*ch;
    if(placed&&Math.hypot(x-lastX,z-lastZ)>6)reset();
    placed=true;lastX=x;lastZ=z;
    if(live){
      live=false;
      for(const s of strips)if(s.age<5){s.age+=dt;live=true}
      for(const p of puffs)if(p.age<p.life){
        p.age+=dt;p.x+=p.vx*dt;p.z+=p.vz*dt;p.y+=(p.vy-.5*p.g*dt)*dt;p.vy-=p.g*dt;live=true;
      }
    }
    const speed=Math.hypot(P.vx,P.vz);
    if(P.air||P.water||speed<5||P.hitT>0||("knocked" in P&&P.knocked)){link=false;carry=0;return}
    const slip=Math.atan2(Math.abs(P.vz*sh-P.vx*ch),Math.abs(speedF()))*57.3;
    const low=isTouch||save.gfx===2;
    const drift=P.onRoad?smooth(12,26,slip)*smooth(40,65,speed*3.6):0;
    // Keep adjacent endpoints identical, including on hills. Break both strips at a gap.
    if(drift>.015){
      if(!link||Math.hypot(x-(prev[0]+prev[9])*.5,z-(prev[2]+prev[11])*.5)>(low?1:.55)){
        const s=strips[head];
        // Each wheel uses two old vertices followed by the two new ones.
        for(let i=0;i<4;i++){
          const k=i*3,j=k+(i<2?0:6),off=(i<2?-tr:tr)+(i%2?.105:-.105);
          if(link){s.points[j]=prev[k];s.points[j+1]=prev[k+1];s.points[j+2]=prev[k+2]}
          prev[k]=x+off*ch;prev[k+1]=(i<2?y0:y1)+.014;prev[k+2]=z-off*sh;
          if(link){s.points[j+6]=prev[k];s.points[j+7]=prev[k+1];s.points[j+8]=prev[k+2]}
        }
        if(link){s.age=0;s.alpha=.54*Math.sqrt(drift);head=(head+1)%pairs;live=true}
        link=true;
      }
    }else link=false;
    if(reduce.matches){carry=0;return}
    const verge=P.nr&&P.nr.e.type==="town"&&P.nr.d<=P.nr.e.half+WALK_W;
    const dust=P.onRoad||verge||inTown(P.x,P.z)?0:smooth(5,17,speed);
    const strength=Math.max(drift,dust);
    if(strength<.02){carry=0;return}
    const tint=dust>0?1:0;
    // Space puffs by travel. Interpolate their birth positions when the frame spans two emissions.
    const rate=Math.min(low?28:36,8+speed*.85)*(.65+.35*strength);
    carry=Math.min(2,carry+dt*rate);
    while(carry>=1){
      carry-=1;
      const age=carry/rate,behind=.46/rate+age*.86;
      for(let i=0;i<2;i++){
        const p=puffs[next],side=i?1:-1,spread=side*(.35+rnd(++seed,1));
        next=(next+1)%limit;p.age=age;p.life=low?.54:tint===1?.64:.75;
        p.x=x+side*tr*ch-P.vx*behind;p.z=z-side*tr*sh-P.vz*behind;
        p.vx=P.vx*.14+spread*ch;p.vz=P.vz*.14-spread*sh;
        p.vy=.56+rnd(seed,2)*.46;p.g=tint===1?1.6:.35;
        // Height above the surface. Away from roads the terrain grid is the surface.
        p.field=!P.onRoad&&P.nr===null;
        p.y=.12+(p.vy-.5*p.g*age)*age;p.vy-=p.g*age;
        p.size=.62+rnd(seed,3)*.23;p.alpha=strength*(tint===1?.56:.32);p.tint=tint;live=true;
        p.dx=P.vx/speed;p.dz=P.vz/speed;p.stretch=Math.min(3,1.25*speed/rate);
      }
    }
  }
  function view(){
    // The parked car is still placed every frame on foot. Never replay a trail after boarding.
    if(placed&&(FOOT.on||BOAT.on||state==="GARAGE"||state==="DEALER"))reset();
    if(!live||(state!=="DRIVE"&&state!=="PAUSE"&&state!=="PHOTO")){
      tracks.finish(0);mist.finish(0);return;
    }
    let n=0;
    for(let i=0;i<pairs;i++){
      const s=strips[(head+i)%pairs];if(s.age>=5)continue;
      tracks.pos.array.set(s.points,n*12);
      // If a long slide fills the pool, soften the oldest end before overwriting it.
      const alpha=s.alpha*(1-smooth(2,5,s.age))*smooth(0,8,i+1);
      for(let k=0;k<8;k++)tracks.col.setXYZW(n*4+k,.012,.011,.01,alpha);
      n+=2;
    }
    tracks.finish(n);n=0;
    right.set(1,0,0).applyQuaternion(camera.quaternion);up.set(0,1,0).applyQuaternion(camera.quaternion);
    // a puff knows its height above the ground, so the camera's is needed too: on a hill smoke at the lens would not fade
    const light=1-.82*night,lensY=camera.position.y-surfH(camera.position.x,camera.position.z);
    for(const p of puffs)if(p.age<p.life&&!reduce.matches){
      const d=Math.hypot(camera.position.x-p.x,lensY-p.y,camera.position.z-p.z);
      if(d<1)continue;
      const t=p.age/p.life,size=.18+p.size*Math.sqrt(t),c=colours[p.tint],a=p.alpha*(1-t)*smooth(1,2.4,d);
      // Stretch along the motion projected into the camera plane, never towards the lens.
      const dx=p.dx*right.x+p.dz*right.z,dy=p.dx*up.x+p.dz*up.z;
      // Bound the full vertical span after stretch and camera roll. Compress both
      // sides together so the soft edge survives instead of flattening two corners.
      const sy=p.stretch*(dx*right.y+dy*up.y);
      const span=Math.abs(size*right.y+dx*sy)+Math.abs(size*up.y+dy*sy);
      const height=Math.max(p.y,.55*size),scale=Math.min(1,(height-.012)/Math.max(span,.001));
      for(let k=0;k<4;k++){
        const x=k%2?1:-1,y=k<2?-1:1,ext=p.stretch*(x*dx+y*dy);
        const u=x*size+dx*ext,v=y*size+dy*ext;
        const wx=p.x+u*right.x+v*up.x,wz=p.z+u*right.z+v*up.z;
        const floor=p.field?meshH(wx,wz):surfH(wx,wz);
        mist.pos.setXYZ(n*4+k,wx,floor+height+scale*(u*right.y+v*up.y),wz);
        mist.col.setXYZW(n*4+k,c[0]*light,c[1]*light,c[2]*light,a);
      }
      n++;
    }
    mist.finish(n);
  }
  return {step,view,reset};
})();
function placeCarMesh(dt){
  const G=pc.G,vF=speedF(),ch=Math.cos(P.h),sh=Math.sin(P.h),wb=pc.wb||1.45,tr=pc.tr||.92;
  // the ground under each wheel, in the order the wheels were built: (-tr,+wb) (+tr,+wb) (-tr,-wb) (+tr,-wb)
  const W=[[-tr,wb],[tr,wb],[-tr,-wb],[tr,-wb]],h=W.map(([lx,lz])=>surfH(P.x+lx*ch+lz*sh,P.z-lx*sh+lz*ch));
  if(dt>0&&state==="DRIVE"&&!FOOT.on&&!BOAT.on)TYRE_FX.step(dt,tr,wb,ch,sh,h[2],h[3]);
  const front=(h[0]+h[1])/2,rear=(h[2]+h[3])/2,left=(h[1]+h[3])/2,right=(h[0]+h[2])/2;
  // tilt follows the ground but within what a car body would plausibly do
  const slopeF=clamp((front-rear)/(2*wb),-.2,.2),slopeL=clamp((left-right)/(2*tr),-.13,.13);
  // body height: on the plane through the contacts, raised if needed so no wheel ends up in the ground
  let mid=(front+rear)/2;W.forEach(([lx,lz],i)=>{mid=Math.max(mid,h[i]-slopeF*lz-slopeL*(lx>0?1:-1)*tr-.09)});
  P.pitch=lerp(P.pitch,-Math.atan(slopeF)+((kB()||P.aBrk)&&vF>2?.025:0)+(P.thr>.05?-.01*P.thr:0),1-Math.exp(-dt*12));
  // side tilt only follows the ground: a lean in bends made the car look lopsided
  P.roll=lerp(P.roll,Math.atan(slopeL),1-Math.exp(-dt*10));
  // wheels drop or lift a little (suspension travel) to keep touching the ground. Worked out from
  // where the body actually is (its pitch and roll are smoothed), and if a wheel would still end
  // up in the ground the body is lifted by that much.
  // a little extra ride height on the low cars, so their tyres show under the body from the chase camera
  mid+=rideH(pc);
  G.position.set(P.x,mid,P.z);G.rotation.set(P.pitch,P.h,P.roll,"YXZ");G.updateMatrix();
  const me=G.matrix.elements,base=W.map(([lx,lz])=>me[1]*lx+me[9]*lz);   // height of each wheel mount relative to the body origin
  let lift=0;W.forEach((_,i)=>{lift=Math.max(lift,h[i]-(mid+base[i])-.09)});
  // the body's lowest edges keep their normal gap above the road, so a lean in a bend shows as the inner side
  // lifting: the outer side used to drop and close its gap, hiding that side's tyres so the car looked sunk in
  const U=pc.under||(pc.under=underBox(pc));
  for(const[lx,lz] of U.c){const wx=P.x+lx*ch+lz*sh,wz=P.z-lx*sh+lz*ch,y=mid+me[1]*lx+me[5]*U.y+me[9]*lz;
    lift=Math.max(lift,surfH(wx,wz)+Math.max(.02,U.y-.005)-y)}
  if(lift>0){G.position.y=mid+=lift}
  // spinning spokes would strobe at speed: a blurred disc takes over, switching with a dead band so it never flickers
  const om=Math.abs(vF)/pc.wr;if(om>21)pc.blurOn=true;else if(om<15)pc.blurOn=false;
  pc.wheels.forEach((w,i)=>{
    w.rotation.x=(w.rotation.x+vF*dt/pc.wr)%TAU;
    w.parent.position.y=pc.wr+clamp(h[i]-(mid+base[i]),-.28,.09);
    const bl=!!pc.blurOn;if(w.userData.blur&&w.userData.blur.visible!==bl){w.userData.blur.visible=bl;w.userData.spokes.forEach(s=>s.visible=!bl)}
  });
  const d=-P.steer*lerp(.62,.085,Math.pow(clamp(Math.abs(vF)/70,0,1),.6));pc.front.forEach(f=>f.rotation.y=d);
  pc.steerWheel.rotation.z=P.steer*2.2;
  setRearLights(pc.tailM,night,(kB()&&(vF>.5||P.brkHold))||(P.aBrk&&vF>.5));
  headLight.intensity=night*4.6;fillLight.intensity=night*.9;
}
// The lens map is already red. Clipping its red channel alone hides braking.
function setRearLights(material,level,braking){
  if(braking)material.color.setRGB(3.8,.068,.014);
  else material.color.setRGB(.19+.36*level,.004+.012*level,0);
}
function updateLampLights(){
  const on=night>.02&&pc&&state!=="GARAGE"&&state!=="LOAD"&&state!=="DEALER"&&state!=="EXIT";
  let a=null,b=null,da=1e18,db=1e18;
  // in the gym its own lamps light you, by day too
  const me=activePlayer(),gym=typeof inGym==="function"&&FOOT.on&&!BOAT.on&&inGym(me.x,me.z)&&state!=="GARAGE"&&state!=="LOAD";
  if(on||gym){const {x,z}=me;for(const L of gym?QUAY.gym.lamps:LAMPS){const d=(L.x-x)**2+(L.z-z)**2;if(d<da){db=da;b=a;da=d;a=L}else if(d<db){db=d;b=L}}}
  [[a,da],[b,db]].forEach(([L,d2],i)=>{const l=LAMP_LIGHTS[i];
    if(!(on||gym)||!L){l.intensity=0;return}
    // fades out before the next lamp takes over, so the light never jumps between poles
    l.position.set(L.x,L.y-.4,L.z);l.intensity=(gym?1.15:night*.46)*(1-smooth(9,21,Math.sqrt(d2)))});
}
function placeOnRoad(nr,dirSign){
  TYRE_FX.reset();
  const ux=nr.dx*dirSign,uz=nr.dz*dirSign,off=RT[nr.e.type].lanes[0]*SIDE();
  P.x=nr.x-uz*off;P.z=nr.z+ux*off;P.h=Math.atan2(ux,uz);P.vx=P.vz=P.vy=0;P.r=0;P.steer=0;P.steerS=0;P.thr=0;P.brkT=0;P.brkHold=false;P.aBrk=false;P.aCut=false;P.air=false;
  P.ty=surfH(P.x,P.z);P.y=P.ty;P.pitch=0;P.roll=0;streakReset();autoHold=true;
  // set down, not driven there: the passport's 25 m of driving starts again (a short reset beside a landmark found it
  // without any; Codex's audit)
  if(typeof PZ!=="undefined"){PZ.driven=0;PZ.lx=null}
}
// fade to black and run fn in the dark. Meanwhile the game is in state FADE, which takes no input and
// moves nothing, so a key or tap in that half second can't open a menu over it or start something twice
function fadeThen(ms,fn){
  if(tabIdle)return;
  setState("FADE");$("fade").style.opacity=1;
  // (a tab hidden meanwhile comes back to the pause menu, as hiding it while driving does: the fade went on into the
  // drive unseen; Codex's audit)
  setTimeout(()=>{if(tabIdle)return;fn();$("fade").style.opacity=0;if(state==="FADE"){setState("DRIVE");if(document.hidden||glLost)pauseOn()}},ms);
}
// where a chasing police car goes when you're set down beside it: 25 m back along its road (or further back, or as far
// ahead), on the road itself and a car's length clear of you and of every other car; with nowhere clear, it's put out of
// sight as a new one would be. It was clamped to the road's end, which could leave it inside you, and set down on
// whatever car stood 25 m back (Codex's review of #140)
function copDrop(t){
  const at=s=>{const q=edgePos(t.e,s),ux=q.dx*t.dir,uz=q.dz*t.dir;return{x:q.x-uz*t.offCur,z:q.z+ux*t.offCur}};
  t.v=0;
  for(const k of[25,35,45,60])for(const sg of[-1,1]){const s=t.s+sg*k*t.dir;if(s<0||s>t.e.len)continue;const p=at(s);
    if(Math.hypot(p.x-P.x,p.z-P.z)<12||TRAFFIC.some(o=>o!==t&&o.e&&Math.hypot(o.wx-p.x,o.wz-p.z)<8))continue;
    t.s=s;copPose(t,0);return true}
  if(typeof copPlace==="function"&&copPlace(t,170,340)){copPose(t,0);return true}
  // nowhere at all: it's stood down (the chase sends another), not left where you've been set down, inside your car
  // (Codex's audit)
  if(typeof copStandDown==="function")copStandDown(t);
  return false}
// lanes: the lane to the pier and the one to your house count too
function resetToRoad(fade,lanes=false){
  const go=()=>{const nr=nearestRoadGlobal(P.x,P.z,!lanes);if(!nr)return;const f=fwdOf(P.h);placeOnRoad(nr,f.x*nr.dx+f.z*nr.dz>=0?1:-1);
    clearTrafficAt(P.x,P.z,14);snapCam()};
  if(!fade){go();return}
  fadeThen(420,go);
}
function fastTravel(m){
  workCancel();
  closeMap();
  fadeThen(420,()=>{
    if(RIDE.dest)rideEnd("drop");   // a map jump cannot complete a requested lift
    // a friend still walking over stays where they are (they caught you up at the far end of the island; Codex's audit)
    else if(RIDE.p&&RIDE.st==="follow")rideEnd("stay");
    // on foot or aboard, you're back in the car for the trip (with the car already at the spot, you stayed on foot
    // where you were; Codex's audit)
    if(typeof FOOT!=="undefined"&&FOOT.on)footEnd();if(typeof BOAT!=="undefined"&&BOAT.on)boatEnd();
    if(m.act==="home"){goGarage(true);return}
    if(m.act==="event"){const p=edgePos(m.E.route,6);P.x=p.x;P.z=p.z;P.h=Math.atan2(p.dx,p.dz)}
    else{P.x=m.x;P.z=m.z}
    // (the lifeguard's tower is by the lane to the pier: the nearest other road is 200 m back)
    resetToRoad(false,m.act==="place");
  });
}

/* ---------- cameras ---------- */
// keep the chase camera out of tree crowns and buildings: when one stands between the car
// and the camera, the camera comes in closer (and a little higher) until it is clear.
// Low walls and guardrails are ignored, the camera is above them.
let camBoom=null,lookingBehind=false;
function boomClear(px,pz,fx,fz,back){
  // (inside the house on foot, its walls are kept round the camera instead: js/people.js houseCam)
  const indoors=FOOT.on&&typeof houseIn==="function"&&houseIn(px,pz);
  for(let d=2.2;d<=back+.01;d+=.8){const x=px-fx*d,z=pz-fz*d;let hit=false;
    obstaclesNear(x,z,3.6,o=>{if(hit||indoors&&o===HOUSE_BOX)return;
      if(o.c){if(o.r>=.36&&Math.hypot(x-o.x,z-o.z)<o.r+2.6)hit=true}
      else if(Math.min(o.hx,o.hz)>=.6){const dx=x-o.x,dz=z-o.z,lx=dx*o.cs-dz*o.sn,lz=dx*o.sn+dz*o.cs;if(Math.abs(lx)<o.hx+.6&&Math.abs(lz)<o.hz+.6)hit=true}});
    if(hit)return Math.max(2.6,d-.8)}
  return back;
}
// lowest the chase camera may sit at (x,z): clear of the road or ground under it (the road can stand
// above the terrain), and high enough that rising ground between it and the car, such as a crest or a
// junction plateau behind the car, does not cut across the view of the car
function camFloor(x,z,p){
  const gnd=(qx,qz)=>Math.max(meshH(qx,qz),surfH(qx,qz));
  let y=gnd(x,z)+1.1;
  for(const f of [.3,.6,.85]){
    const need=gnd(x+(p.x-x)*f,z+(p.z-z)*f)+.5,cy=(need-(p.y+1)*f)/(1-f);   // sight line to 1 m above the car's base
    if(cy>y)y=cy;
  }
  return y;
}
// the chase camera: height above the car, how far ahead it aims and at what height. It sits high enough, and
// aims far enough ahead, that the road and the cars in front show over the roof (it was 2 m up aiming 9 m ahead,
// and the car hid two thirds of the road from 12 to 45 m ahead; now about a third)
const CAMV={up:3.0,ahead:24,lookY:1.2};
function camWant(dt,at){
  const p=at||pc.G.position,v=Math.abs(speedF()),f={x:Math.sin(camYaw),z:Math.cos(camYaw)},big=pc.shape==="suv"?1.2:1;
  const full=(camMode===0?6.6+Math.min(1.6,v*.02):11.5+Math.min(3,v*.04))*big,clear=boomClear(p.x,p.z,f.x,f.z,full);
  // Keep the original 60 Hz response as frame time varies.
  const retain=clear<camBoom?.65:.95;
  camBoom=camBoom===null?clear:lerp(camBoom,clear,1-Math.pow(retain,dt*60));
  const back=Math.min(full,camBoom),up=(camMode===0?CAMV.up:3.8)*big+(full-back)*.18,ah=camMode===0?CAMV.ahead:9;
  return{pos:new V3(p.x-f.x*back,p.y+up,p.z-f.z*back),look:new V3(p.x+f.x*ah,p.y+(camMode===0?CAMV.lookY:1.4)*big,p.z+f.z*ah),fov:(camMode===0?58:60)+Math.min(13,v*.15)};
}
// after a teleport the car mesh only moves on the next frame, so aim from the physics position
function snapCam(){if(!pc)return;camYaw=P.h;camBoom=null;if(camMode<2){const c=camWant(0,new V3(P.x,P.y,P.z));camP.copy(c.pos);camL.copy(c.look)}}
function updateCam(dt){
  const v=Math.abs(speedF());
  // in every view: it used to stand still behind you, so the shake of a crash came when you let go of REAR
  shake*=Math.pow(.02,dt);
  const rear=!!(keys.b||pad.rear||GP.rear);
  if(rear!==lookingBehind){
    lookingBehind=rear;$("chRear").setAttribute("aria-pressed",String(rear));
    if(!rear)snapCam();
  }
  if(rear){
    const p=pc.G.position,fx=Math.sin(P.h),fz=Math.cos(P.h);
    const front=boomClear(p.x,p.z,-fx,-fz,5.5),x=p.x+fx*front,z=p.z+fz*front;
    pc.inside.visible=false;pc.glass.visible=pc.shell.visible=true;
    camera.position.set(x,Math.max(p.y+3.2,camFloor(x,z,p)),z);
    camera.lookAt(p.x-fx*18,p.y+1.2,p.z-fz*18);
    crownCar.value.copy(crownCam.value);
    camera.near=.25;camera.fov=64;camera.updateProjectionMatrix();return;
  }
  pc.inside.visible=camMode===3;pc.glass.visible=camMode!==3;pc.shell.visible=camMode!==3;
  camera.near=camMode===3?.16:.25;
  if(camMode>=2){
    pc.G.updateMatrixWorld(true);
    const eye=camMode===3?pc.eye.clone():new V3(0,.78,pc.front_z+.05),look=camMode===3?new V3(pc.eye.x,pc.eye.y-.08,40):new V3(0,.72,40);
    camera.position.copy(pc.G.localToWorld(eye));camera.lookAt(pc.G.localToWorld(look));
    camera.fov+=((camMode===3?66:70)+Math.min(12,v*.14)-camera.fov)*(1-Math.exp(-dt*6.3));
  }else{
    camYaw+=wrapA(P.h-camYaw)*(1-Math.exp(-dt*(camMode===0?4.5:3.5)));
    const c=camWant(dt,null),base=pc.G.position;
    if(!camP.equals(camPSet)){camOff.subVectors(camP,base);camLOff.subVectors(camL,base)}
    // the old follow trailed the car by its speed over the follow rate (v/14 for the eye, v/20 for the look point), which
    // pulls the view back as you speed up; that lag is now asked for directly, so the look doesn't change
    camVel.set(P.vx,P.vy||0,P.vz);
    camOff.lerp(c.pos.sub(base).addScaledVector(camVel,-1/14),1-Math.exp(-dt*14));
    camLOff.lerp(c.look.sub(base).addScaledVector(camVel,-1/20),1-Math.exp(-dt*20));
    camP.copy(base).add(camOff);camL.copy(base).add(camLOff);
    camP.y=Math.max(camP.y,camFloor(camP.x,camP.z,pc.G.position));camOff.y=camP.y-base.y;camPSet.copy(camP);
    camera.position.copy(camP);
    if(shake>.01){camera.position.x+=(Math.random()-.5)*shake*.6;camera.position.y+=(Math.random()-.5)*shake*.4}
    // the zoom with speed eases in by time, not by frame (uneven frames made it twitch too)
    camera.lookAt(camL);camera.fov+=(c.fov-camera.fov)*(1-Math.exp(-dt*5));
  }
  crownCam.value.copy(camera.position);
  if(camMode<2){crownCar.value.copy(pc.G.position);crownCar.value.y+=.9}
  else crownCar.value.copy(crownCam.value);
  camera.updateProjectionMatrix();
}
function cycleCam(){camMode=(camMode+1)%4;save.cam=camMode;persist();$("chCam").textContent="CAM: "+CAMS[camMode];snapCam();toast("CAMERA",CAMS[camMode].toLowerCase())}

/* ---------- paint swatches ---------- */
// each swatch is named for screen readers, and says whether it's the paint on the car
const PAINT_NAMES={0xf1f1ef:"White",0x141518:"Black",0xa9aeb4:"Silver",0x5a6168:"Grey",0xc0141a:"Red",0xe8761a:"Orange",0xf0c419:"Yellow",0x1d4aa8:"Blue",0x2c8ad8:"Light blue",0x0d6b3c:"Green"};
function paintName(col,original){const hex="#"+col.toString(16).padStart(6,"0").toUpperCase();return (PAINT_NAMES[col]||(original?"Original":"Custom"))+" paint"+(PAINT_NAMES[col]?"":" "+hex)}
function swatches(box,current,original,onPick){
  box.innerHTML="";
  const list=[...new Set([current,original,...PAINTS])];
  list.forEach(col=>{
    const b=document.createElement("button"),on=col===current;b.className="swb"+(on?" on":"");
    b.style.background="#"+col.toString(16).padStart(6,"0");b.setAttribute("aria-label",paintName(col,col===original));b.setAttribute("aria-pressed",on?"true":"false");
    b.onclick=()=>{[...box.children].forEach(x=>{x.classList.remove("on");x.setAttribute("aria-pressed","false")});b.classList.add("on");b.setAttribute("aria-pressed","true");onPick(col)};
    box.appendChild(b);
  });
}

/* ================================================================ GARAGE */
let gSel=0,gT=0,exitT=0,exitCurve=null,exitLen=1,exitDoorU=1;
// the garage view turns all the way round the picked car (drag, or a controller's right stick) and moves in and out
// (mouse wheel or pinch); picking another car starts from the usual view again. While you've turned it, the view
// stops its slow sway
const GO={yaw:0,yawS:0,pitch:0,zoom:1,user:false,spin:false,ptr:new Map(),last:null,pinch:null,moved:0,stick:[0,0],btn:/** @type {{id:number,x:number,y:number}|null} */ (null)};
const GO_STICK=2.4;   // radians (and pitch units) per second with the right stick all the way
const GO_P=[-1.9,3.2],GO_Z=[.55,1.6];
// SPIN on or off, with its button (style and aria-pressed) kept in step wherever it changes: the button, a drag,
// a view button, opening, closing or picking another car
function goSpin(on){GO.spin=!!on;if(on)GO.user=true;const b=$("cuSpin");if(b){b.classList.toggle("on",GO.spin);b.setAttribute("aria-pressed",String(GO.spin))}}
// fingers or a mouse button held on the view: forgotten when the garage view changes hands (open, close, pick)
function goRelease(){for(const id of GO.ptr.keys()){try{$("c").releasePointerCapture(id)}catch(_){}}GO.ptr.clear();GO.pinch=null;GO.last=null;GO.btn=null}
function goReset(){GO.yaw=GO.yawS=0;GO.pitch=0;GO.zoom=1;GO.user=false;goSpin(false);goRelease()}
// while customising, the car stands on its own in the open part of the garage (the bays are near walls, the stairs
// and the other cars, which got in the way of the side and rear views), and goes back to its bay after
const GO_STAGE=[-10,13,.35];
function goStage(on){const c=getCar(save.owned[gSel]);if(!c)return;
  if(on){const[x,z,y]=GO_STAGE;c.G.position.copy(gW(x,z));c.G.rotation.set(0,gYaw+Math.PI+y,0)}else parkCar(c,gSel);
  const p=c.G.position;selRing.position.set(p.x,gY+.03,p.z);selSpot.position.set(p.x,gY+8.8,p.z).addScaledVector(gOut,1);selSpot.target.position.copy(p)}
// the usual view looks at the car's front three-quarter; these turn the view to look straight at a side of it
const GO_VIEWS={front:.16,side:Math.PI/2+.16,rear:Math.PI+.16};
function goView(v){goSpin(false);if(v==="reset"){const y=GO.yawS;goReset();GO.yawS=y;GO.yaw=Math.round((y-0)/(Math.PI*2))*Math.PI*2;GO.user=true;return}
  const t=GO_VIEWS[v],k=Math.round((GO.yawS-t)/(Math.PI*2));GO.yaw=t+k*Math.PI*2;GO.pitch=v==="side"?-.4:0;GO.user=true}
const goRay=new THREE.Raycaster();
const dots=$("gdots");
function buildGarageUI(){
  dots.innerHTML="";
  save.owned.forEach((id,i)=>{const c=carById(id),d=document.createElement("button");d.className="gdot"+(i===gSel?" on":"");d.setAttribute("aria-label",c.mk+" "+c.md);d.onclick=()=>gPick(i);dots.appendChild(d)});
  $("gcount").textContent=save.owned.length+"/"+GARAGE_CAP+" CARS";
  const won=CUPS.filter(C=>save.champ[C.cls]&&save.champ[C.cls].won).map(C=>C.cls);$("gcups").textContent=won.length?" · CUPS WON: "+won.join(" "):"";
  restSync();   // REST, at home (js/life.js)
}
function statBars(c,p){
  $(p+"1").style.width="0";$(p+"2").style.width="0";$(p+"3").style.width="0";
  requestAnimationFrame(()=>requestAnimationFrame(()=>{$(p+"1").style.width=c.top/440*100+"%";$(p+"2").style.width=c.acc*100+"%";$(p+"3").style.width=c.grip*100+"%"}));
}
function carText(c,p){
  $(p+"mk").textContent=c.mk;$(p+"md").textContent=c.md;$(p+"yr").innerHTML=`<span class="cls">${c.cls}</span>${c.yr} · ${({super:"Supercar",gt:"Coupé",hatch:"Hatchback",muscle:"Muscle car",roadster:"Roadster",suv:"SUV"})[c.shape]}`;
}
function gPick(i){
  goReset();
  gSel=clamp(i,0,save.owned.length-1);const id=save.owned[gSel],c=carById(id);
  carText(c,"g");
  $("v1").textContent=c.top+" km/h";$("v2").textContent=Math.round(c.acc*10)+" / 10";$("v3").textContent=Math.round(c.grip*10)+" / 10";
  statBars(c,"f");
  swatches($("gSw"),paintOf(id),c.body,col=>{save.paint[id]=col;getCar(id).paint(col);if(showMeshes[id])showMeshes[id].paint(col);persist()});
  [...dots.children].forEach((d,k)=>{d.classList.toggle("on",k===gSel);d.setAttribute("aria-pressed",String(k===gSel))});
  const s=SPOTS[gSel],p=gW(s[0],s[1]);selRing.position.set(p.x,gY+.03,p.z);
  selSpot.position.copy(gW(s[0],s[1]+1,8.8));selSpot.target.position.copy(p);
}
function garageWant(){
  if(HV.on)return hvCam();   // designing your home (js/homeview.js): over the mezzanine
  const car=getCar(save.owned[gSel]).G,h=car.rotation.y,fw=new V3(Math.sin(h),0,Math.cos(h)),sd=new V3(-fw.z,0,fw.x),big=getCar(save.owned[gSel]).shape==="suv"?1.15:1;
  const o=fw.clone().multiplyScalar(7.4).addScaledVector(sd,1.2+(GO.user?0:Math.sin(gT*.35)*1.3)).applyAxisAngle(new V3(0,1,0),GO.yawS).multiplyScalar(big*GO.zoom);
  const centre=car.position.clone().setY(gY+.9*big),look=centre.clone(),w={pos:car.position.clone().add(o).setY(gY+Math.max(.35,(3.1+GO.pitch)*big*GO.zoom)),look};
  // while customising, the view moves so the car sits clear of the panel: left of it on a wide screen, above it on a narrow one
  if(cuOpen()){const r=new V3().subVectors(w.look,w.pos).normalize(),right=new V3(-r.z,0,r.x).normalize();
    if(W>640)w.look.addScaledVector(right,1.9*big);else{w.look.y-=1.6*big;w.pos.addScaledVector(r,-1.5)}}
  // then, turned towards a wall, the mezzanine or the stairs, the camera comes in along its line to the car so it stays
  // inside the room (this used to run before the panel shift, which could push it back out through a wall)
  if((GO.user||cuOpen())&&HOUSE_MESHES.length){const d=new V3().subVectors(w.pos,centre),L=d.length();goRay.set(centre,d.normalize());goRay.far=L+.4;
    const h=goRay.intersectObjects(HOUSE_MESHES,false)[0];if(h&&h.distance<L+.4)w.pos.copy(centre).addScaledVector(d,Math.max(1.6,h.distance-.4))}
  return w;
}
function garageCam(dt){
  gT+=dt;
  // the view goes round the car along a circle (a straight line from front to back would pass through it)
  if(GO.stick[0]||GO.stick[1]){GO.yaw-=GO.stick[0]*GO_STICK*dt;GO.pitch=clamp(GO.pitch+GO.stick[1]*GO_STICK*dt,GO_P[0],GO_P[1]);GO.user=true;if(GO.spin)goSpin(false)}
  if(GO.spin)GO.yaw+=dt*.4;GO.yawS+=(GO.yaw-GO.yawS)*(1-Math.exp(-dt*6));const g=garageWant();
  camP.lerp(g.pos,1-Math.exp(-dt*4));camL.lerp(g.look,1-Math.exp(-dt*6));
  camera.position.copy(camP);camera.lookAt(camL);camera.fov+=(50-camera.fov)*.06;camera.updateProjectionMatrix();
  selRing.material.opacity=.6+Math.sin(gT*3)*.25;selRing.visible=!HV.on;
}
/* ---------- customise: options for the car picked in the garage, seen on the car as you choose, paid on APPLY ---------- */
let cuId=null,cuBase=null,cuDraft=null;
const CU_ORDER=["fin","roof","rim","rimC","cal","wing","exh","exhC","exhS","liv","livC","num","tint","plate"],CU_SW={rimC:MOD_RIMC,cal:MOD_CAL,livC:MOD_LIVC};
const cuOpen=()=>cuId!==null;
function custOpen(){
  if(state!=="GARAGE"||cuOpen())return;
  cuId=save.owned[gSel];cuBase=modsOf(cuId);cuDraft=Object.assign({},cuBase);
  const c=carById(cuId);$("cuCar").textContent=(c.mk+" "+c.md).toUpperCase();
  $("gui").classList.add("cust-on");show("cust",true);custRender();
  // the other parked cars step out of the picture while you look round this one
  for(const o of save.owned)if(o!==cuId&&carMeshes[o])carMeshes[o].G.visible=false;
  goRelease();goSpin(false);goStage(true);
}
function custRender(){
  // the option the keyboard was on keeps it in the new list (choosing one dropped the focus; Codex's audit)
  const L=$("cuList"),d=cuDraft,top=L.scrollTop,fo=/** @type {HTMLElement} */ (document.activeElement),was=fo&&L.contains(fo)&&fo.tagName==="BUTTON"?fo.getAttribute("aria-label"):null;L.innerHTML="";
  for(const k of CU_ORDER){
    const O=MOD_OPTS[k];if((k==="livC"||k==="num")&&!(d.liv>0))continue;if(k==="num"&&d.liv!==3)continue;
    const sec=document.createElement("div");sec.className="cus";sec.dataset.k=k;
    const changed=k==="plate"||k==="num"||k==="livC"?false:d[k]!==cuBase[k];
    sec.innerHTML='<div class="cl"><span>'+O.n+"</span><b>"+(O.p?(changed?"+"+fmtCr(O.p)+" CR":fmtCr(O.p)+" CR"):"")+"</b></div>";
    const row=document.createElement("div");row.className="cos";sec.appendChild(row);
    if(k==="num"){const mk=(t,dv)=>{const b=document.createElement("button");b.className="co";b.textContent=t;b.setAttribute("aria-label",dv<0?"Lower number":"Higher number");
        b.onclick=()=>{d.num=(d.num-1+dv+99)%99+1;custChange()};return b};
      const v=document.createElement("span");v.className="num";v.textContent=d.num;row.append(mk("\u2212",-1),v,mk("+",1))}
    else if(k==="plate"){const i=document.createElement("input");i.id="cuPlate";i.maxLength=8;i.value=d.plate;i.setAttribute("aria-label","Number plate text");i.autocomplete="off";i.spellcheck=false;
      // committed without drawing the list again: the field loses focus because another option was clicked, and
      // rebuilding the list then removed that button before its click arrived (the first click did nothing)
      i.onchange=()=>{cuPlateCommit();custFooter();rebuildCar(cuId,cuDraft)};
      // the total follows the typing: it said NO CHANGES until the field was left, and pressing DONE then charged for the
      // plate (Codex's audit). The car is drawn again once the field is left
      i.oninput=()=>{if(cuPlateCommit())custFooter()};row.appendChild(i)}
    else O.o.forEach((name,i)=>{const b=document.createElement("button"),on=d[k]===i,sw=CU_SW[k];
      if(sw&&sw[i]!==null){b.className="swb"+(on?" on":"");b.style.background="#"+sw[i].toString(16).padStart(6,"0")}else{b.className="co"+(on?" on":"");b.textContent=name}
      b.setAttribute("aria-label",O.n.toLowerCase()+": "+name.toLowerCase());b.setAttribute("aria-pressed",on?"true":"false");
      b.onclick=()=>{d[k]=i;custChange()};row.appendChild(b)});
    L.appendChild(sec)}
  L.scrollTop=top;custFooter();
  if(was){const b=[...L.querySelectorAll("button")].find(x=>x.getAttribute("aria-label")===was);if(b)try{b.focus({preventScroll:true})}catch(e){}}}
// the total, the message and APPLY, from the draft
function custFooter(){const d=cuDraft,cost=modCost(cuBase,d),short=cost>save.cr;
  $("cuTotal").textContent=cost?fmtCr(cost)+" CR":"NO CHANGES";
  const glbNote=!short&&MODELS.on&&cuId&&CAR_GLB.models[carById(cuId).shape]&&!carGlbSupports(d)?"Classic body shown for livery / contrast roof (GLB returns on Stock)":"";
  $("cuMsg").textContent=short?"Not enough credits: you have "+fmtCr(save.cr)+" CR":glbNote;
  $("cuApply").disabled=short;$("cuApply").textContent=cost?"APPLY":"DONE";
}
function custChange(){custRender();rebuildCar(cuId,cuDraft)}
// the plate field's text into the draft (uppercase letters, digits and spaces, up to 8; empty is the stock plate). Runs
// when the field is committed, and before APPLY by any route: a controller's A applied while the field still had focus
// and the typed text was lost. True if the draft changed
function cuPlateCommit(){const i=$("cuPlate");if(!i||!cuDraft)return false;const v=i.value.toUpperCase().replace(/[^A-Z0-9 ]/g,"").slice(0,8),p=v.trim()?v:MOD_STOCK.plate;
  if(p===cuDraft.plate)return false;cuDraft.plate=p;return true}
// only what differs from stock is kept (a livery's colour and number only with the livery)
function modsCompact(d){const o={};for(const k in MOD_STOCK)if(d[k]!==MOD_STOCK[k])o[k]=d[k];if(!(d.liv>0)){delete o.livC;delete o.num}else if(d.liv!==3)delete o.num;return o}
function custClose(apply){
  if(!cuOpen())return;const id=cuId;
  if(apply){if(cuPlateCommit())custRender();const cost=modCost(cuBase,cuDraft);if(cost>save.cr)return;
    const m=modsCompact(cuDraft);if(Object.keys(m).length)save.mods[id]=m;else delete save.mods[id];
    if(cost>0){earn(-cost);toast("CUSTOMISED","Paid "+fmtCr(cost)+" CR")}else persist()}
  cuId=null;show("cust",false);$("gui").classList.remove("cust-on");rebuildCar(id);goStage(false);
  save.owned.forEach((o,i)=>{if(carMeshes[o]&&i<SPOTS.length)carMeshes[o].G.visible=true});goSpin(false);goRelease();
}
$("gCust").onclick=custOpen;
document.querySelectorAll("#cuViews [data-v]").forEach(b=>b.onclick=()=>goView(b.dataset.v));
$("cuSpin").onclick=()=>goSpin(!GO.spin);
$("cuMin").onclick=()=>{const m=$("cust").classList.toggle("mini");$("cuMin").innerHTML=m?"&#9652;":"&#9662;";$("cuMin").setAttribute("aria-pressed",String(m));$("cuMin").setAttribute("aria-label",m?"Make the panel bigger":"Make the panel smaller")};$("cuApply").onclick=()=>custClose(true);$("cuCancel").onclick=()=>custClose(false);
function goGarage(fromFade){
  // every way home goes through here, so one check closes them all while the police are after you (the repair
  // screen's RETURN HOME used to get round the pause menu's)
  if(WANTED.lvl){wantedBlock();return false}
  workCancel();
  const doIt=()=>{
    // the car you're in, a test drive, or any owned car you left damaged at the Auto Gallery (CAR_DMG)
    const repaired=(testDrive?testDrive.damage:P.damage)>0||[...CAR_DMG.values()].some(d=>d>0);
    endEvent();if(testDrive)finishTestDrive(false);streetReset();if(repaired){wantEvent("repair");skillAward("handiness",15)}
    P.damage=P.damageT=0;repairWarnLevel=0;if(pc)showDamageSmoke(pc,0);CAR_DMG.clear();
    // going home ends a contract; the garage hides the HUD, so the message waits for the next drive
    if(job&&jobEnd("abandoned"))jobNotices.push(["CONTRACT ABANDONED","You went home, so it ended without a reward"]);
    setState("GARAGE");audioOn(false);
    if(pc){pc.inside.visible=false;pc.glass.visible=true;pc.shell.visible=true}
    parkAll(null);gSel=Math.max(0,save.owned.indexOf(save.cur));buildGarageUI();gPick(gSel);
    hudOn(false);show("gui",true);show("pause",false);show("dealer",false);show("map",false);
    selRing.visible=true;selSpot.intensity=1.1;
    const g=garageWant();camP.copy(g.pos);camL.copy(g.look);
    $("fade").style.opacity=0;persist();
  };
  if(fromFade)doIt();else fadeThen(450,doIt);
}
function gunSync(){const b=$("gGun");b.textContent=save.armed?"PISTOL: TAKING IT":"PISTOL: LEFT HERE";b.setAttribute("aria-pressed",save.armed?"true":"false")}
$("gGun").onclick=()=>{if(state!=="GARAGE")return;save.armed=!save.armed;persist();gunSync()};
// OPTIONS, on a phone (index.html): MUSIC, SAVE MY PROGRESS and the pistol, opened over the other pills. It closes with
// a second tap, a tap anywhere else, Escape, or leaving the garage
function gMoreSet(on){const b=$("gMore");if(b.getAttribute("aria-expanded")!==(on?"true":"false"))b.setAttribute("aria-expanded",on?"true":"false")}
const gMoreOpen=()=>$("gMore").getAttribute("aria-expanded")==="true";
$("gMore").onclick=()=>{gMoreSet(!gMoreOpen());if(gMoreOpen())try{$("gMus").focus({preventScroll:true})}catch(e){}};
if(typeof addEventListener==="function"){
  addEventListener("pointerdown",e=>{const t=/** @type {Element} */ (e.target);if(gMoreOpen()&&!(t&&t.closest&&t.closest("#gMore,#gUtil")))gMoreSet(false)},true);
  addEventListener("keydown",e=>{if(e.key==="Escape"&&gMoreOpen()){gMoreSet(false);e.stopPropagation();try{$("gMore").focus({preventScroll:true})}catch(_){}}},true)}
function prepareDrive(){
  audioInit();audioOn(true);
  GUN.ammo=save.armed?GUN.max:0;HEALTH.hp=HEALTH.max;
  attachCar(save.owned[gSel]);persist();
  show("gui",false);selRing.visible=false;selSpot.intensity=0;
}
function goDrive(){
  if(state!=="GARAGE")return;
  prepareDrive();setState("EXIT");exitT=0;
  const s=SPOTS[gSel];
  const way=s[1]>18?[gW(s[0],16.5),gW(0,15),gW(0,7)]:[gW(s[0]*.45,4.2)];
  exitCurve=new THREE.CatmullRomCurve3([pc.G.position.clone(),...way,gW(0,.6),gW(0,-8),gW(.5,-16)],false,"centripetal");
  exitLen=exitCurve.getLength();
  // where along the path the car passes the door: from there on it rides on the driveway, which climbs
  const door=gW(0,.6);let bd=1e9;for(let i=0;i<=200;i++){const q=exitCurve.getPointAt(i/200),d=Math.hypot(q.x-door.x,q.z-door.z);if(d<bd){bd=d;exitDoorU=i/200}}
}
// GO UPSTAIRS: straight into your room on foot, from the top of the stairs, the car you chose waiting out on the
// drive (the house used to be reached on foot only by driving out, getting out and walking back in)
function goUpstairs(){
  if(state!=="GARAGE"||tabIdle||(typeof HV!=="undefined"&&HV.on)||cuOpen()||typeof partyOpen==="function"&&partyOpen())return false;
  prepareDrive();
  const c=gW(.5,-16);
  Object.assign(P,{x:c.x,z:c.z,h:-Math.PI/2,vx:0,vz:0,vy:0,r:0,steer:0,steerS:0,thr:0,air:false,pitch:0,roll:0});P.ty=surfH(P.x,P.z);P.y=P.ty;
  camYaw=P.h;autoHold=true;
  // on the landing beside the top stair, which furniture can't stand on (js/home.js HOME_CLEAR), facing into the room.
  // You're there before the state changes, so a party at home goes on (js/life.js partyHome)
  const m=footModel(),s=gW(1.5,27.5);
  Object.assign(FOOT,{on:true,x:s.x,z:s.z,y:gY+5.25,h:Math.PI,v:0,ph:0,cy:Math.PI,car:[P.x,P.z]});
  m.G.visible=true;
  beginFreeRide();
  footPlace(0);pc.inside.visible=false;pc.glass.visible=pc.shell.visible=true;placeCarMesh(0);footCam(0,true);footHud(true);footPrompt();
  return true;
}
function exitSeq(dt){
  exitT+=dt;const dur=3.2+exitLen/40,u=Math.min(1,exitT/dur),e=.35*u+.65*u*u;
  const p=exitCurve.getPointAt(Math.min(.999,e)),tg=exitCurve.getTangentAt(Math.min(.999,e));
  // past the door the car follows the driveway's height and slope instead of the flat garage floor
  const w=smooth(exitDoorU,Math.min(1,exitDoorU+.08),e),fl=Math.hypot(tg.x,tg.z)||1,fx=tg.x/fl,fz=tg.z/fl;
  let pitch=0;
  if(w>0){p.y=lerp(p.y,surfH(p.x,p.z)+rideH(pc),w);pitch=-Math.atan(clamp((surfH(p.x+fx*1.4,p.z+fz*1.4)-surfH(p.x-fx*1.4,p.z-fz*1.4))/2.8,-.2,.2))*w}
  pc.G.position.copy(p);pc.G.rotation.set(pitch,pc.G.rotation.y+wrapA(Math.atan2(tg.x,tg.z)-pc.G.rotation.y)*Math.min(1,dt*9),0,"YXZ");
  for(const w of pc.wheels)w.rotation.x+=exitLen*(.35+1.3*u)/dur*dt/pc.wr;
  const back=new V3(tg.x,0,tg.z).normalize();
  camP.lerp(p.clone().addScaledVector(back,-7).setY(p.y+2.3),1-Math.exp(-dt*(1.5+u*6)));
  camL.lerp(p.clone().addScaledVector(back,4).setY(p.y+1.2),1-Math.exp(-dt*8));
  camera.position.copy(camP);camera.lookAt(camL);camera.fov+=(60-camera.fov)*.04;camera.updateProjectionMatrix();
  audioUpd(.2+u*.4,1,1,0);
  if(u>=1){
    const h=pc.G.rotation.y,v=exitLen*1.65/dur;
    Object.assign(P,{x:p.x,z:p.z,h,vx:Math.sin(h)*v,vz:Math.cos(h)*v,vy:0,r:0,slide:0,steer:0,steerS:0,thr:0,brkT:0,brkHold:false,aBrk:false,aCut:false,air:false,pitch,roll:0});
    P.ty=surfH(p.x,p.z);P.y=P.ty;camYaw=h;
    beginFreeRide();
  }
}

function beginFreeRide(){
  setState("DRIVE");hudOn(true);updateMoney();
  keyHints(false);$("keys").style.opacity=1;setTimeout(()=>$("keys").style.opacity=0,10000);
  for(const t of TRAFFIC)if(!t.cop||t.patrol)spawnTraffic(t,60,600,false);   // police cars beyond the two patrols wait until they are called
  toast("FREE RIDE",isTouch?"Explore Port Meridien. Tap MAP to plan a route.":"Explore Port Meridien. Press M for the map.");
  while(jobNotices.length){const[t,s]=jobNotices.shift();toast(t,s,"bad")}
}

// A harbour establishing shot cuts to a crane descending along the player's street.
let arrivalTime=0,arrivalSince=null;
// Count foreground viewing time even when the GPU takes seconds to draw a frame.
// Settle the clock at pause boundaries so a hidden tab or a cloud dialog costs no intro time.
function syncArrivalClock(){
  if(state!=="ARRIVAL")return;
  const now=performance.now();
  if(arrivalSince!==null)arrivalTime+=(now-arrivalSince)/1000;
  arrivalSince=document.hidden||clOverlayOpen()?null:now;
}
document.addEventListener("visibilitychange",syncArrivalClock);
function arrivalCamera(t){
  if(t<3.4){
    const u=smooth(0,3.4,t),shore=PIER.x1-18;
    camera.position.set(shore+135-56*u,62-24*u,92-27*u);
    camera.lookAt(shore-14-18*u,4,0);
  }else{
    const u=smooth(3.4,7.6,t),back=lerp(52,9,u),side=lerp(3,1.5,u);
    const fx=Math.sin(P.h),fz=Math.cos(P.h);
    camera.position.set(P.x-fx*back+fz*side,P.y+lerp(28,3.1,u),P.z-fz*back-fx*side);
    camera.lookAt(P.x+fx*4,P.y+1.1,P.z+fz*4);
  }
  camera.fov=56;camera.updateProjectionMatrix();
}
function startArrival(){
  prepareDrive();
  const x=680,road=nearestRoadGlobal(x,avenueZ(x),true);
  placeOnRoad(road,road.dx>=0?1:-1);placeCarMesh(0);
  arrivalTime=0;arrivalSince=null;howOpen=false;show("howto",false);setState("ARRIVAL");syncArrivalClock();arrivalCamera(0);show("arrival",true);
  if(!clOverlayOpen())$("arrivalSkip").focus({preventScroll:true});
}
// The flyover ends (or is skipped) on How to play (index.html #howto), shown after every opening over the street where
// the flyover stops. Continue goes on into the Wardrobe room. The state stays ARRIVAL until then.
let howOpen=false;
// How to play is written for the device in hand. n: the browser's navigator; touch: played by touch; pad: a controller
// is connected. Only the wording depends on the kind of device, never what the game does. An iPad calls itself a Mac, and
// only its touch points give it away. Safari and other WebKit browsers, an iPhone's or iPad's, clear a site's saved data
// after seven days without a visit (webkit.org/tracking-prevention), and ask before a page may read the tilt
function howWords(n,touch,pad){
  const ua=n.userAgent||"",mac=/Macintosh/.test(ua),ios=/iPhone|iPod/.test(ua)?"iPhone":/iPad/.test(ua)||mac&&n.maxTouchPoints>1?"iPad":"";
  const clears=!!ios||mac&&/Safari/.test(ua)&&!/Chrome|Chromium|Edg|OPR/.test(ua),controls=pad?"pad":touch?"touch":"keys";
  return {controls,
    head:pad?"Controller buttons, by their Xbox names.":touch?"Touch controls for "+(ios?"your "+ios:/Android/.test(ua)?"your Android device":"this screen")+".":"Keyboard controls. Connect a controller and these change to match.",
    save:clears?"The game saves on this device by itself, but your browser can clear it if you don’t play for 7 days.":"The game saves on this device by itself.",
    tilt:"AUTO GAS and TILT STEERING are in here"+(ios?". Tap Allow when it asks about motion":"")};
}
// a phone shows the page in two halves (index.html #howTabs); a bigger screen has room for both at once
function howPage(p){$("howto").dataset.page=p;$("howGrid").scrollTop=0;
  for(const b of $("howTabs").querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.page===p))}
let howShown="";
function howFit(){
  const w=howWords(navigator,isTouch,GP.on),k=JSON.stringify(w);if(k===howShown)return;howShown=k;
  $("howto").dataset.controls=w.controls;$("howFor").textContent=w.head;$("howSave").textContent=w.save;$("howTilt").textContent=w.tilt;
}
function finishArrival(){
  if(state!=="ARRIVAL"||howOpen||tabIdle||clOverlayOpen())return;
  howOpen=true;show("arrival",false);clearInput();arrivalCamera(7.6);howFit();show("howto",true);
  howPage("1");$("howGo").focus({preventScroll:true});
}
function leaveHowTo(){
  if(state!=="ARRIVAL"||!howOpen||tabIdle||clOverlayOpen())return;
  howOpen=false;show("howto",false);clearInput();setState("WARDROBE");show("wardrobe",true);
  openFitting();
}
let fittingScene,fittingCamera,lookIndex=0,backView=false,wardYaw=.24,wardTargetYaw=.24,wardZoom=1,wardTargetZoom=1,wardFocusY=.87,wardTargetFocusY=.87,wardBreathT=0;
const WARD_VIEWS={full:{z:1,y:.87},upper:{z:1.68,y:1.28},face:{z:2.55,y:1.56}};
const WARD_TAGS={palms:"RESORT",stripe:"COASTAL",club:"EVENING"};
function setWardView(mode){
  const v=WARD_VIEWS[mode]||WARD_VIEWS.full;
  wardTargetZoom=v.z;wardTargetFocusY=v.y;
  if(matchMedia("(prefers-reduced-motion:reduce)").matches){wardZoom=wardTargetZoom;wardFocusY=wardTargetFocusY}
  for(const b of $("wardCtrls").querySelectorAll("[data-zoom]"))b.setAttribute("aria-pressed",String(b.getAttribute("data-zoom")===mode));
}
function openFitting(){
  const m=footModel();
  fittingScene=new THREE.Scene();fittingScene.background=new THREE.Color(0xaec6bb);
  fittingCamera=new THREE.OrthographicCamera(-2,2,2,-2,.1,30);
  // 3-point portrait studio lighting: warm key, cool coastal sky rim, gentle front fill
  fittingScene.add(new THREE.HemisphereLight(0xfff5e4,0x8ea39e,1.05));
  const key=new THREE.DirectionalLight(0xffe4cc,1.15);key.position.set(-2.8,4.6,4.2);fittingScene.add(key);
  const rim=new THREE.DirectionalLight(0xd9f0ff,.58);rim.position.set(3.4,3.2,-3.2);fittingScene.add(rim);
  const fill=new THREE.DirectionalLight(0xfff3ea,.35);fill.position.set(2.2,1.6,3.4);fittingScene.add(fill);
  // Architectural display plinth with warm brass trim ring
  const floor=new THREE.Mesh(new THREE.CylinderGeometry(1.02,1.08,.09,48),new THREE.MeshStandardMaterial({color:0x66807b,roughness:.72,metalness:.06}));
  floor.position.y=-.048;fittingScene.add(floor);
  const trim=new THREE.Mesh(new THREE.TorusGeometry(1.02,.012,10,48),new THREE.MeshStandardMaterial({color:0xd8b18a,roughness:.35,metalness:.65}));
  trim.rotation.x=Math.PI/2;trim.position.y=-.002;fittingScene.add(trim);
  // Sunset disc with horizontal bands behind the fitting platform.
  const sunDisc=new THREE.Mesh(new THREE.CircleGeometry(1.48,64),new THREE.MeshBasicMaterial({color:0xffccaa}));
  sunDisc.position.set(-.32,1.42,-2.5);fittingScene.add(sunDisc);
  for(let i=0;i<5;i++){
    const slat=new THREE.Mesh(new THREE.BoxGeometry(4,.016+i*.014,.02),new THREE.MeshBasicMaterial({color:0xaec6bb}));
    slat.position.set(-.32,.82-i*.13,-2.47);fittingScene.add(slat);
  }
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(1,32),new THREE.MeshBasicMaterial({color:0x4b625d,transparent:true,opacity:.65}));
  shadow.rotation.x=-Math.PI/2;shadow.scale.set(.29,.16,1);shadow.position.y=.001;fittingScene.add(shadow);
  fittingScene.add(m.G);m.G.position.set(0,0,0);m.G.visible=true;
  backView=false;wardYaw=wardTargetYaw=.24;wardZoom=wardTargetZoom=1;wardFocusY=wardTargetFocusY=.87;wardBreathT=0;
  setWardView("full");
  const list=$("wardLooks");list.replaceChildren();
  OUTFITS.forEach((o,i)=>{
    const b=document.createElement("button");
    b.innerHTML='<span class="wsw" aria-hidden="true"><i></i><b></b></span><span class="wmeta"><span class="wtop"><strong></strong><span class="wtag"></span></span><em></em></span>';
    b.style.setProperty("--sw","#"+o.shirt.toString(16).padStart(6,"0"));
    b.style.setProperty("--pw","#"+o.pants.toString(16).padStart(6,"0"));
    b.querySelector("strong").textContent=o.name;
    b.querySelector(".wtag").textContent=WARD_TAGS[o.id]||"STYLE";
    b.querySelector("em").textContent=o.detail;
    b.onclick=()=>selectLook(i);list.appendChild(b);
  });
  // Let one knee relax and one shoulder fall back in the mirror. Walking sets
  // the limb rotations from its own gait when this model returns to the street.
  m.legs[0].rotation.x=-.065;m.legs[1].rotation.x=.035;
  m.knees[0].rotation.x=.12;m.knees[1].rotation.x=.045;
  m.arms[0].rotation.x=.085;m.arms[1].rotation.x=-.055;
  m.elbows[0].rotation.x=-.19;m.elbows[1].rotation.x=-.29;
  selectLook(OUTFITS.findIndex(o=>o.id===save.outfit));
  list.children[lookIndex].focus({preventScroll:true});
}
function selectLook(i){
  lookIndex=(i+OUTFITS.length)%OUTFITS.length;
  Array.from($("wardLooks").children).forEach((b,j)=>b.setAttribute("aria-pressed",String(j===lookIndex)));
  FOOT.m.dress(OUTFITS[lookIndex]);
}
function moveLook(step){if(wardDraft)return;selectLook(lookIndex+step);$("wardLooks").children[lookIndex].focus({preventScroll:true})}
function drawFitting(dt){
  wardDraft?.actor?.update(dt);
  if(FOOT.m.face)faceBlink(FOOT.m.face,dt);
  wardBreathT+=dt;
  const k=Math.min(1,dt*10);
  wardYaw+=(wardTargetYaw-wardYaw)*k;
  wardZoom+=(wardTargetZoom-wardZoom)*k;
  wardFocusY+=(wardTargetFocusY-wardFocusY)*k;
  const r=$("fitting").getBoundingClientRect(),ctrls=$("wardCtrls").getBoundingClientRect();
  const zoom=wardDraft?WARD_VIEWS.full.z:wardZoom,focusY=wardDraft?WARD_VIEWS.full.y:wardFocusY;
  const h=Math.max(80,ctrls.top-r.top),unit=(2.04/zoom)/h,x=r.left+r.width/2,y=r.top+h/2;
  const c=fittingCamera;c.left=-x*unit;c.right=(innerWidth-x)*unit;c.top=y*unit;c.bottom=-(innerHeight-y)*unit;
  c.position.set(.25,focusY+.28,4);c.lookAt(0,focusY,0);c.updateProjectionMatrix();
  FOOT.m.G.rotation.y=wardYaw;
  FOOT.m.G.position.y=Math.sin(wardBreathT*2.0)*.004;
  renderer.render(fittingScene,c);
}
function wearOutfit(){
  if(state!=="WARDROBE"||wardDraft||tabIdle||clOverlayOpen())return;
  save.outfit=OUTFITS[lookIndex].id;persist();
  const m=FOOT.m;m.G.position.set(0,0,0);m.G.visible=false;scene.add(m.G);
  fittingScene.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
  fittingScene=fittingCamera=null;show("wardrobe",false);clearInput();snapCam();updateCam(1);beginFreeRide();
}
$("arrivalSkip").onclick=finishArrival;
$("howGo").onclick=leaveHowTo;
for(const b of $("howTabs").querySelectorAll("button"))b.onclick=()=>howPage(b.dataset.page||"1");
$("wardTurn").onclick=()=>{backView=!backView;wardTargetYaw+=Math.PI;if(matchMedia("(prefers-reduced-motion:reduce)").matches)wardYaw=wardTargetYaw};
$("wardWear").onclick=wearOutfit;
for(const b of $("wardCtrls").querySelectorAll("[data-zoom]"))/** @type {HTMLButtonElement} */(b).onclick=()=>setWardView(b.getAttribute("data-zoom"));
// Smooth 360-degree drag rotation and scroll zoom directly on the fitting canvas
{
  const fit=$("fitting");let dragId=null,dragX=0;
  fit.addEventListener("pointerdown",e=>{
    const t=/** @type {HTMLElement|null} */(e.target);
    if(state!=="WARDROBE"||wardDraft||(t&&t.closest("button")))return;
    dragId=e.pointerId;dragX=e.clientX;fit.classList.add("drag");
    try{fit.setPointerCapture(dragId)}catch(_){}
  });
  fit.addEventListener("pointermove",e=>{
    if(dragId===null||e.pointerId!==dragId)return;
    const dx=e.clientX-dragX;dragX=e.clientX;
    wardTargetYaw+=dx*.012;wardYaw=wardTargetYaw;
  });
  const endDrag=e=>{if(dragId!==null&&e.pointerId===dragId){dragId=null;fit.classList.remove("drag")}};
  fit.addEventListener("pointerup",endDrag);fit.addEventListener("pointercancel",endDrag);
  fit.addEventListener("wheel",e=>{
    if(state!=="WARDROBE"||wardDraft)return;
    e.preventDefault();
    wardTargetZoom=clamp(wardTargetZoom+(e.deltaY>0?-.22:.22),1,2.6);
    const t=(wardTargetZoom-1)/1.6;
    wardTargetFocusY=.87+t*.69;
    const mode=wardTargetZoom<1.3?"full":wardTargetZoom<2.1?"upper":"face";
    for(const b of $("wardCtrls").querySelectorAll("[data-zoom]"))b.setAttribute("aria-pressed",String(b.getAttribute("data-zoom")===mode));
  },{passive:false});
}

/* ================================================================ DEALERSHIP */
let dSel=0,dAng=0,dPaint=0,dPitch=0,dZoom=1,dDragId=null,dDragX=0,dDragY=0,dIdle=0;
// `paint`: the colour chosen before a test drive, still chosen after it
function openDealer(selId,paint=null){
  if(WANTED.lvl){wantedBlock();return}
  setState("DEALER");hudOn(false);show("dealer",true);audioOn(false);
  dPitch=0;dZoom=1;dDragId=null;dIdle=0;
  dSel=selId?CARS.findIndex(c=>c.id===selId):CARS.findIndex(c=>!save.owned.includes(c.id));if(dSel<0)dSel=0;
  const list=$("dList");list.innerHTML="";
  CARS.forEach((c,i)=>{const b=document.createElement("button");b.className="di";b.innerHTML=`<span class="cls">${c.cls}</span><span class="nm"></span><span class="pr num"></span>`;
    b.querySelector(".nm").textContent=c.mk+" "+c.md;b.onclick=()=>dPick(i);list.appendChild(b)});
  dPick(dSel,paint);updateMoney();
}
function dPick(i,paint=null){
  dSel=(i+CARS.length)%CARS.length;const c=CARS[dSel],own=save.owned.includes(c.id),full=save.owned.length>=GARAGE_CAP;
  [...$("dList").children].forEach((b,k)=>{b.classList.toggle("on",k===dSel);const pr=b.querySelector(".pr"),cc=CARS[k];const o=save.owned.includes(cc.id);pr.textContent=o?"OWNED":fmtCr(cc.price);pr.classList.toggle("own",o)});
  for(const id in showMeshes)showMeshes[id].G.visible=false;
  const m=getShowCar(c.id);m.G.visible=true;dPaint=paint===null?paintOf(c.id):paint;m.paint(dPaint);
  carText(c,"d");
  $("dv1").textContent=c.top+" km/h";$("dv2").textContent=Math.round(c.acc*10)+" / 10";$("dv3").textContent=Math.round(c.grip*10)+" / 10";statBars(c,"df");
  swatches($("dSw"),dPaint,c.body,col=>{dPaint=col;m.paint(col);if(own){save.paint[c.id]=col;getCar(c.id).paint(col);persist()}});
  const sellPrice=Math.round(c.price*.6/100)*100;
  $("dPrice").textContent=own?"In your garage":fmtCr(c.price)+" CR";
  $("dNote").textContent=own?(c.id===curId?"You are driving this car":"Sells for "+fmtCr(sellPrice)+" CR"):(save.cr>=c.price?(full?"Your garage is full":"Delivered to your house after purchase"):"You need "+fmtCr(c.price-save.cr)+" more CR");
  $("dCap").textContent="Garage "+save.owned.length+"/"+GARAGE_CAP+(full&&!own?" · sell a car to make room":"");
  show("dBuy",!own);$("dBuy").disabled=save.cr<c.price||full;
  show("dDrive",own&&c.id!==curId);
  show("dTest",!own);$("dTest").disabled=!!job;if(job&&!own)$("dCap").textContent+=" · no test drives during a contract";
  show("dSell",own&&c.id!==curId&&save.owned.length>1);
  [...$("dList").children][dSel].scrollIntoView({block:"nearest",inline:"nearest"});
}
function dealerCam(dt){
  if(dDragId===null){dIdle+=dt;if(dIdle>1.8)dAng+=dt*.14;podium.rotation.y+=dt*.18}
  const big=CARS[dSel].shape==="suv"?1.12:1,dist=8.4*big*dZoom;
  camera.position.set(SHOW.x+Math.sin(dAng)*dist,SHOW.y+Math.max(.85,(2.15+dPitch)*big*dZoom),SHOW.z+Math.cos(dAng)*dist);camera.lookAt(SHOW.x,SHOW.y+.82,SHOW.z);
  camera.fov+=(46-camera.fov)*.1;camera.updateProjectionMatrix();
}
$("c").addEventListener("pointerdown",e=>{if(state!=="DEALER"||e.button!==0)return;dDragId=e.pointerId;dDragX=e.clientX;dDragY=e.clientY;dIdle=0;try{$("c").setPointerCapture(e.pointerId)}catch(_){}});
$("c").addEventListener("pointermove",e=>{if(state!=="DEALER"||e.pointerId!==dDragId)return;dAng-=(e.clientX-dDragX)*.0085;dPitch=clamp(dPitch+(e.clientY-dDragY)*.008,-1.1,2.2);dDragX=e.clientX;dDragY=e.clientY;dIdle=0});
["pointerup","pointercancel","lostpointercapture"].forEach(t=>$("c").addEventListener(t,e=>{if(e.pointerId===dDragId)dDragId=null}));
$("c").addEventListener("wheel",e=>{if(state!=="DEALER")return;e.preventDefault();dZoom=clamp(dZoom*(e.deltaY>0?1.08:.92),.62,1.35);dIdle=0},{passive:false});
$("dBuy").onclick=()=>{const c=CARS[dSel];if(save.cr<c.price||save.owned.includes(c.id)||save.owned.length>=GARAGE_CAP)return;
  if(typeof CAR_DMG!=="undefined")CAR_DMG.delete(c.id);save.owned.push(c.id);save.paint[c.id]=dPaint;earn(-c.price);getCar(c.id).paint(dPaint);parkAll(curId);
  toast("PURCHASED",c.mk+" "+c.md+" is in your garage","gold");dPick(dSel)};
$("dDrive").onclick=()=>{const c=CARS[dSel];if(!save.owned.includes(c.id))return;
  attachCar(c.id);parkAll(c.id);persist();dPick(dSel);toast("CAR SWAPPED",c.mk+" "+c.md)};
$("dSell").onclick=()=>{const c=CARS[dSel];if(!save.owned.includes(c.id)||c.id===curId||save.owned.length<2)return;delete save.mods[c.id];
  // (and its damage: bought back, it came with the old car's dents; Codex's audit)
  if(typeof CAR_DMG!=="undefined")CAR_DMG.delete(c.id);
  // its models go too: kept, they still wore the old upgrades when you looked at it, test-drove it or bought it back
  for(const M of [carMeshes,showMeshes])if(M[c.id]){disposeHeroCar(M[c.id]);delete M[c.id]}
  // the sale's credits without driver XP: earn() counts every credit earned as XP, so buying and selling cars over
  // and over used to raise your level
  const v=Math.round(c.price*.6/100)*100;save.owned=save.owned.filter(id=>id!==c.id);if(save.cur===c.id)save.cur=save.owned[0];save.cr+=v;updateMoney();persist();parkAll(curId);
  toast("SOLD",c.mk+" "+c.md+" · +"+fmtCr(v)+" CR","gold");dPick(dSel)};
$("dTest").onclick=()=>startTestDrive(CARS[dSel].id);
$("dExit").onclick=closeDealer;
function leaveDealerOnRoad(){
  // (clear of traffic, as after a road reset: a car there pushed you aside, or ran into the back of you)
  const nr=nearestRoadGlobal(DEALER_MARK.x,DEALER_MARK.z,true);placeOnRoad(nr,1);clearTrafficAt(P.x,P.z,14);
}
function closeDealer(){
  show("dealer",false);leaveDealerOnRoad();
  setState("DRIVE");hudOn(true);audioOn(true);snapCam();updateMoney();
}

/* ---------- test drives: 90 s in any car from the dealership ---------- */
function startTestDrive(id){
  if(WORK.active||save.owned.includes(id))return;
  testDrive={id,prev:curId,t:90,paint:dPaint,damage:P.damage||0};
  if(pc)pc.G.visible=false;   // your own car waits at the dealer
  getCar(id).paint(dPaint);
  attachCar(id,true);
  show("dealer",false);leaveDealerOnRoad();
  setState("DRIVE");hudOn(true);$("tdT").textContent="1:30";show("tdPill",true);audioOn(true);snapCam();
  toast("TEST DRIVE",carById(id).md+" · 90 seconds, then it goes back to the dealer");
}
function finishTestDrive(backToDealer){
  const td=testDrive;if(!td)return;testDrive=null;
  show("tdPill",false);
  if(!save.owned.includes(td.id))getCar(td.id).G.visible=false;
  attachCar(td.prev);
  P.damage=td.damage||0;repairWarnLevel=damageWarnTier(P.damage);showDamageSmoke(pc,P.damage);
  if(backToDealer)openDealer(td.id,td.paint);
}
function endTestDrive(){
  if(!testDrive)return;
  show("pause",false);
  fadeThen(450,()=>finishTestDrive(true));
}

/* ================================================================ MENUS + PROMPTS */
let promptAct=null;
function updatePrompt(){
  let best=null,bd=1e9;
  if(!ev&&Math.hypot(P.vx||0,P.vz||0)*3.6<38){   // ground speed, so a sideways slide is not "slow" (bug hunt B12)
    const hm=gW(0,-8),c=[];
    // the dealer sits back from the street: 24 m reaches it from the road, where map travel drops you
    if(testDrive)c.push({x:DEALER_MARK.x,z:DEALER_MARK.z,r:24,t:"Return the test car",a:endTestDrive});
    else{
      c.push({x:hm.x,z:hm.z,r:11,t:"Enter your house · change car"+(job?" · ends your contract":""),a:()=>goGarage(false)},{x:DEALER_MARK.x,z:DEALER_MARK.z,r:24,t:"Enter Auto Gallery · buy or test drive",a:()=>openDealer()});
      // during a contract a race waits: the prompt says so instead of opening the race
      for(const E of EVENTS)c.push({x:E.x,z:E.z,r:14,t:(E.type==="tt"?"Time trial: ":"Race: ")+E.name+(job?" · after your contract":""),a:()=>{if(job)toast("FINISH YOUR CONTRACT FIRST","Or abandon it in the pause menu to race","bad");else openIntro(E)}});
    }
    for(const o of c){const d=Math.hypot(P.x-o.x,P.z-o.z);if(d<o.r&&d<bd){bd=d;best=o}}
    // the police are after you: nowhere to hide indoors, and no racing
    if(best&&WANTED.lvl&&!testDrive)best={t:"Lose the police first",a:wantedBlock};
    // stopped with a friend aboard (js/life.js): let them out here
    if(!best)best=ridePrompt();
  }
  promptAct=best?best.a:null;show("prompt",!!best);if(best)$("promptTxt").textContent=best.t;
}
$("prompt").onclick=()=>{if(state==="DRIVE"&&promptAct)promptAct()};
// The repair screen uses PAUSE so the car stays still and the menu cannot charge credits while driving.
// Damage is session-only. Credits are saved only after the player confirms a roadside repair.
/* ---------- first-time hints: once on each device, as each newer part of life comes into reach (kept apart from the
   save, so they're neither progress nor a setting the account carries) ---------- */
const HINT_KEY=SAVE_KEY+"-hints",HINT_TEXT={
  home:["NEW AT HOME","DESIGN HOME furnishes your mezzanine. Friends you invite over wait there."],
  you:["YOU","SKILLS has your skills, traits and aspirations; NEEDS, your wants and mood."],
  friends:["FRIENDS",isTouch?"Ask a friend along for a ride, or over to your place.":"Ask a friend along for a ride (7), or over to your place (8)."],
  kitchen:["KITCHEN CAREER","Shifts and Cooking take you from Dishwasher to Head chef, with better pay at each rank."],
  postcard:["A POSTCARD","Get out and walk up to the card on the post to collect it. POSTCARDS in the pause menu lists all twelve."],
  ghost:["GHOST CAR","The see-through car is your best run on this route in a car of this class. GHOST shows how far behind (+) or ahead (−) of it you are. GHOST CAR in the pause menu turns it off."]};
// the flags as stored now (another tab may have learnt one since this one loaded)
function hintsStored(){try{const h=JSON.parse(localStorage.getItem(HINT_KEY)||"{}");return h&&typeof h==="object"&&!Array.isArray(h)?h:{}}catch(e){return {}}}
const HINTS=hintsStored();
// never used up unseen, in a hidden tab; and merged with what's stored first, so one learnt in another tab is neither
// shown again here nor wiped out by this tab's older copy
function hint(id){
  if(window.__noHints||tabIdle||document.hidden||!HINT_TEXT[id])return false;
  const stored=hintsStored();for(const k of Object.keys(HINT_TEXT))if(stored[k])HINTS[k]=1;
  if(HINTS[id])return false;
  HINTS[id]=1;try{localStorage.setItem(HINT_KEY,JSON.stringify(HINTS))}catch(e){}
  toast(HINT_TEXT[id][0],HINT_TEXT[id][1]);return true;
}
// home's: a moment after the garage opens, unless something else is on screen, Customise and Design Home included
// (then the next time)
function hintHome(){setTimeout(()=>{const g=$("gui").classList;
  // (nor during a party: it showed over the guests' arrival, and was used up)
  if(state==="GARAGE"&&!document.querySelector(".ov:not(.hide)")&&!g.contains("cust-on")&&!g.contains("designing")&&!(typeof PARTY!=="undefined"&&PARTY.active))hint("home")},1500)}
let repairConfirm=false,repairAskedAt=0,repairReturnPause=false;
const damagePct=()=>Math.ceil(Math.max(0,P.damage||0));
const repairPrice=()=>Math.round((1000+20*damagePct())*skillFactor("handiness")*(hasTrait("gearhead")?.9:1));
function repairBlocked(){
  if(!damagePct())return "Your vehicle has no damage.";
  if(testDrive)return "Repair your own car after the test drive ends.";
  if(ev)return "Roadside repairs are unavailable during a race or time trial.";
  if(Math.hypot(P.vx||0,P.vz||0)>.55)return "Stop the vehicle before requesting a roadside repair.";
  if(save.cr<repairPrice())return "Not enough credits. Returning home repairs the car for free.";
  return "";
}
function repairPanel(){
  const damage=damagePct(),price=repairPrice(),blocked=repairBlocked();
  $("repairTitle").textContent="DAMAGE "+damage+"%";
  $("repairFill").style.width=damage+"%";
  $("repairFill").style.background=damage>=90?"#e2483d":damage>=60?"#f2b33d":"#a4c8b0";
  $("repairDetails").textContent=damage?"Engine power reduced by "+Math.round((1-damagePower(P))*100)+"%. The vehicle remains drivable.":"Your vehicle is fully repaired.";
  // the rule, what it comes to, and the Handiness and Gearhead discounts on it, so the sum agrees with the price on the button
  const base=1000+20*damage,off=Math.round((1-skillFactor("handiness"))*100),
    cuts=[off>0?off+"% for your Handiness":"",hasTrait("gearhead")?"10% as a Gearhead":""].filter(Boolean);
  $("repairHint").textContent=testDrive?"End this test drive to return to your own vehicle.":"Garage repairs are FREE. Roadside repairs cost 1,000 + 20 credits per damage percentage point"+
    (damage?": "+fmtCr(base)+" CR"+(cuts.length?", less "+cuts.join(" and ")+": "+fmtCr(price)+" CR.":"."):".");
  $("repairHome").disabled=!!testDrive||!!WANTED.lvl;
  $("repairHome").textContent=WANTED.lvl?"RETURN HOME · LOSE THE POLICE FIRST":job?"RETURN HOME · END CONTRACT · REPAIR FREE":ev?"RETURN HOME · END RACE · REPAIR FREE":"RETURN HOME · REPAIR FREE";
  if(blocked)repairConfirm=false;
  $("repairNow").disabled=!!blocked;
  $("repairNow").textContent=repairConfirm?"CONFIRM SPEND "+fmtCr(price)+" CR":"ROADSIDE REPAIR · "+fmtCr(price)+" CR";
  $("repairRule").textContent=blocked||(repairConfirm?"Confirm to spend credits and repair now.":"Stay stopped to repair here. Credits are deducted only after confirmation.");
  $("repairClose").textContent=repairReturnPause?"BACK TO PAUSE":"RESUME DRIVING";
}
function openRepair(){
  if(tabIdle||state!=="DRIVE"&&state!=="PAUSE")return;
  repairReturnPause=state==="PAUSE";repairConfirm=false;
  if(!repairReturnPause)pauseOn();
  show("pause",false);show("repair",true);repairPanel();
  $("repairClose").focus({preventScroll:true});
}
function closeRepair(){
  if($("repair").classList.contains("hide"))return;
  repairConfirm=false;show("repair",false);
  if(tabIdle)return;
  if(repairReturnPause)show("pause",true);
  else pauseOff();
}
$("damageHud").onclick=openRepair;$("pRepair").onclick=openRepair;$("repairClose").onclick=closeRepair;
$("repairHome").onclick=()=>{
  if(tabIdle||state!=="PAUSE"||$("repair").classList.contains("hide")||testDrive)return;
  if(WANTED.lvl){wantedBlock();repairPanel();return}
  repairConfirm=false;show("repair",false);goGarage(false);
};
$("repairNow").onclick=()=>{
  if(tabIdle||state!=="PAUSE"||$("repair").classList.contains("hide"))return;
  if(repairBlocked()){repairPanel();return}
  if(!repairConfirm){repairConfirm=true;repairAskedAt=performance.now();repairPanel();return}
  // (the second half of a double click isn't the answer)
  if(performance.now()-repairAskedAt<600)return;
  const price=repairPrice();
  if(price>save.cr||repairBlocked()){repairPanel();return}
  wantEvent("repair");skillAward("handiness",15);save.cr-=price;P.damage=P.damageT=0;repairWarnLevel=0;
  if(pc)showDamageSmoke(pc,0);
  persist();updateMoney();repairConfirm=false;
  show("repair",false);
  // (back in the pause menu, its button says the car is repaired: it said the old damage until the menu reopened)
  if(repairReturnPause){$("pRepair").textContent="VEHICLE CONDITION · "+Math.ceil(Math.max(0,P.damage||0))+"%";show("pause",true)}else pauseOff();
  show("damageHud",false);
  toast("VEHICLE REPAIRED","Roadside repair: -"+fmtCr(price)+" CR","gold");
};
// the pause title and GO HOME label, again after a contract is started or abandoned from its submenu (an abandoned
// contract stayed in the title; Codex's bug hunt B20)
function pauseLabels(){
  $("pTitle").textContent=ev?ev.E.name:testDrive?"Test drive · "+carById(testDrive.id).md:job?"Contract · "+job.def.title:"Free ride";
  $("pHome").textContent=job?"GO HOME · ENDS CONTRACT":"GO HOME · REPAIR FREE";
}
function pauseOn(){if(state!=="DRIVE")return;setState("PAUSE");clearInput();audioOn(false);
  pauseLabels();
  $("pRepair").textContent="VEHICLE CONDITION · "+damagePct()+"%";$("pNeeds").textContent=needsLabel();
  show("pQuit",!!(ev||testDrive));$("pQuit").textContent=testDrive?"END TEST DRIVE":ev&&ev.fin?"SEE RESULT":"QUIT EVENT";show("pHome",!testDrive);
  syncPause();$("pFb").classList.toggle("wide",[...document.querySelectorAll("#pause .mbtn")].filter(b=>b.id!=="pRes"&&!b.classList.contains("hide")).length%2===1);$("pause").inert=false;show("pause",true);hint("you")}
// what builds each skill, and what each level of it gives (its rate from SKILL_RATE, as a percentage)
const SKILL_TEXT={driving:["Clean road driving and races","race prizes","+"],cooking:["Kitchen shifts and home snacks","shift pay","+"],
  charisma:["Talking to people","friendship from kind words","+"],fitness:["Walking, running, the gym and lifeguard shifts","slower tiring on foot",""],
  photography:["Photos, up to five a day","landmark rewards","+"],handiness:["Repairing real damage and boatyard shifts","off roadside repairs",""]};
let traitDraft=[];
function traitsRender(){
  const box=$("skTraits");box.replaceChildren();
  const locked=traitsLocked();
  for(const [id,[name,effect]] of Object.entries(TRAITS)){
    // a card each: the name, and what it does under it; a chosen one in the accent colour
    const b=document.createElement("button"),on=traitDraft.includes(id),n=document.createElement("b"),e=document.createElement("small");
    b.className="trt"+(on?" on":"");n.textContent=name;e.textContent=effect;b.append(n,e);
    b.setAttribute("aria-label",name+". "+effect);b.setAttribute("aria-pressed",String(on));b.disabled=locked||!on&&traitDraft.length>=2;
    b.onclick=()=>{traitDraft=on?traitDraft.filter(t=>t!==id):traitDraft.concat(id);traitsRender();
      $("skTraits").querySelectorAll("button")[Object.keys(TRAITS).indexOf(id)].focus()};
    box.appendChild(b);
  }
  const apply=$("skTraitsApply");apply.disabled=locked||traitDraft.slice().sort().join()===save.traits.ids.slice().sort().join();
  apply.textContent=locked?"CHANGE TOMORROW":"APPLY TRAITS";
}
$("skTraitsApply").onclick=()=>{if(traitsApply(traitDraft))skillsOpen()};
function skillsOpen(){
  if(state!=="PAUSE")return;
  traitDraft=save.traits.ids.slice();traitsRender();
  const rows=$("skRows");rows.replaceChildren();
  for(const k of Object.keys(SKILL_RATE)){
    const level=skillLevel(k),lo=skillThreshold(level),next=skillThreshold(Math.min(10,level+1)),xp=save.skills[k],
      [how,gives,sign]=SKILL_TEXT[k],name=k[0].toUpperCase()+k.slice(1),pct=level===10?100:Math.min(99,Math.floor((xp-lo)/(next-lo)*100));
    const row=document.createElement("div"),label=document.createElement("span"),bar=document.createElement("div"),
      fill=document.createElement("i"),num=document.createElement("b"),note=document.createElement("small");
    row.className="skr";label.className="ndl";label.textContent=name;
    bar.className="ndb";bar.setAttribute("role","progressbar");bar.setAttribute("aria-label",name+" level "+level);
    bar.setAttribute("aria-valuemin","0");bar.setAttribute("aria-valuemax","100");bar.setAttribute("aria-valuenow",String(pct));
    fill.style.width=pct+"%";bar.appendChild(fill);
    num.className="num"+(level===10?" top":"");num.textContent="LV "+level;
    note.textContent=(k==="photography"&&hasTrait("shutterbug")?"Photos, up to six a day":how)+(level?" · "+sign+Math.round(Math.abs(SKILL_RATE[k])*level*100)+"% "+gives:"")+
      (level===10?" · top level":" · "+(next-xp)+" XP to level "+(level+1));
    row.append(label,bar,num,note);rows.appendChild(row);
  }
  if(typeof aspireRender==="function")aspireRender();
  $("pause").inert=true;show("skills",true);const skCard=$("skills").querySelector(".card");if(skCard)skCard.scrollTop=0;$("skClose").focus({preventScroll:true});
}
function skillsClose(){show("skills",false);$("pause").inert=false;$("pSkills").focus()}
$("pSkills").onclick=skillsOpen;$("skClose").onclick=skillsClose;
function pauseOff(){show("pause",false);if(state==="PAUSE"){setState("DRIVE");audioOn(true);TILT.zero=TILT.phi}}
/** @type {[string, number|null][]} */
const TODS=[["AUTO",null],["MORNING",8.5],["NOON",13],["SUNSET",17.75],["NIGHT",22.5]];
const VIOL=["LOW","STANDARD","STRONG"];
let modelStaged=false,modelReloading=false,modelLiteOffer=false,modelLiteArmed=false,modelGhostsRemoved=false,modelKeyHeld=false,modelSuppressUp=false,modelError="";
/** @type {"classic"|"vehicles"|"world"} */
let modelDraft=MODEL_STATE.mode;
function modelBuildReloadUrl(href=location.href){
  const u=new URL(href);
  u.searchParams.delete("models");
  u.searchParams.delete("char");
  return u.toString();
}
function modelActiveBusy(){
  const busy=[];
  if(ev)busy.push("race");
  if(job)busy.push("contract");
  if(testDrive)busy.push("test drive");
  if(typeof WORK!=="undefined"&&WORK.active)busy.push("kitchen shift");
  if(typeof PARTY!=="undefined"&&PARTY.active)busy.push("house party");
  if(typeof GUEST!=="undefined"&&GUEST.who&&!GUEST.done)busy.push("friend visit");
  if(typeof RIDE!=="undefined"&&RIDE.p)busy.push("ride with a friend");
  if(typeof WANTED!=="undefined"&&WANTED.lvl)busy.push("police chase");
  if(typeof NET!=="undefined"&&NET.room)busy.push("multiplayer room");
  return busy;
}
function modelGuardBegin(){
  if(!CL)return;
  CL.holdGhosts=true;
  if(CL.inFlight>0)CL.protectSeq=Math.max(CL.protectSeq||0,CL.reqSeq||0);
}
function modelFlushDeferredAuthorized(writeMeta=true){
  if(!CL||!CL.deferredDoc)return;
  const doc=CL.deferredDoc;
  let cloud=null;try{cloud=doc&&typeof doc.save==="string"?JSON.parse(doc.save):null}catch{cloud=null}
  // Ownership and appearance choices need normal reconciliation with a fresh read after reload.
  if(CL.other||CL.meta.owner&&CL.user&&CL.meta.owner!==CL.user.uid||
      Object.prototype.hasOwnProperty.call(doc,"char2Guard")||
      Object.prototype.hasOwnProperty.call(save,"char2")||cloud&&Object.prototype.hasOwnProperty.call(cloud,"char2"))return;
  CL.deferredDoc=null;
  if(!cloud||!Array.isArray(cloud.owned)||!Number.isFinite(cloud.cr)){CL.meta.rev=-1;if(writeMeta)clSaveMeta();return}
  const L=clProg(save),C=clProg(cloud),rev=doc.rev||0,other=CL.other;
  if(L===C||(CL.meta.rev===rev&&CL.meta.prog===L)){
    CL.meta.rev=rev;CL.meta.prog=L;CL.meta.at=clAt(doc)||CL.meta.at;clOwn();
    save.photoDay=photoDayClean(save.photoDay);
    if(L===C&&cloud.wants&&wantsSync(cloud.wants))wantsTidy();
    if(save.gift||cloud.gift)save.gift=giftSync(save.gift,cloud.gift,other);
    const day=photoDayClean(cloud.photoDay);
    if(other?day.day!==save.photoDay.day||day.count!==save.photoDay.count:day.day>save.photoDay.day||(day.day===save.photoDay.day&&day.count>save.photoDay.count))save.photoDay=day;
    const remote=workClean(cloud.work);
    if(remote.completed===save.work.completed&&remote.cool<WORK.cool){WORK.cool=remote.cool;save.work=remote}
    needsCommit();
    const before=needsKey(save);if(typeof partyWaitMerge==="function"){partyWaitMerge(cloud.homeWait);needsCommit()}
    const party=homeUntil.party-NS.t,partyAt=homeUntil.partyAt,here=needsKey(save),there=needsKey(cloud);
    if(here!==there&&(!CL.meta.needs||CL.meta.needs===before)){needsLoad(needsOfSave(cloud));homeWaitLoad(cloud.homeWait);homeUntil.party=NS.t+party;homeUntil.partyAt=partyAt;needsCommit();CL.meta.needs=there}
  }else CL.meta.rev=-1;
  if(writeMeta)clSaveMeta();
}
function modelGuardEndCancel(){
  if(!CL)return;
  if(CL.inFlight>0)CL.protectSeq=Math.max(CL.protectSeq||0,CL.reqSeq||0);
  CL.holdGhosts=false;
  if(CL.deferredDoc){
    const doc=CL.deferredDoc;CL.deferredDoc=null;
    CL.nonDestructive=true;
    try{clReconcile(doc)}finally{CL.nonDestructive=false}
  }
}
function modelsRender(){
  const pref=modelPrefGet(),active=MODEL_STATE.mode,urlOver=MODEL_STATE.source==="url";
  const selected=modelStaged?modelDraft:active;
  for(const btn of /** @type {NodeListOf<HTMLButtonElement>} */(document.querySelectorAll("#mdOpts .mdOpt"))){
    btn.setAttribute("aria-pressed",String(btn.dataset.mode===selected));
  }
  const needsReload=selected!==active||(urlOver&&modelStaged);
  const inConfirm=needsReload&&modelLiteOffer;
  // options stay in place (inert) while confirming, so nothing above the action row shrinks and shifts the panel up
  $("mdOpts").inert=inConfirm;
  show("mdConfirm",inConfirm);
  show("mdReload",needsReload);
  $("mdReload").disabled=modelReloading||inConfirm;
  $("mdReload").inert=inConfirm;
  $("mdGhostArm").setAttribute("aria-pressed",String(modelLiteArmed));
  $("mdReloadLite").disabled=modelReloading||!modelLiteArmed;
  const notes=[];
  if(modelError){
    notes.push(modelError);
  }else if(urlOver&&!modelStaged){
    notes.push("URL override active for this session ("+MODEL_MODES[active].title+"). Saved device preference remains "+MODEL_MODES[pref].title+".");
  }else if(selected!==active){
    notes.push("Selected: "+MODEL_MODES[selected].title+". Press Save & Reload to save and apply from your garage, or Close to cancel without changing your saved preference.");
  }else if(urlOver&&modelStaged){
    notes.push("Selected: "+MODEL_MODES[selected].title+". Press Save & Reload to save and clear the URL override for this tab, or Close to cancel.");
  }else{
    notes.push("Active now: "+MODEL_MODES[active].title+".");
  }
  if(MODELS.on&&MODELS.failedCount>0){
    notes.push("Notice: Some experimental 3D assets failed to load in this session; procedural fallback models remain active.");
  }
  if(needsReload&&!modelError){
    const busy=modelActiveBusy();
    if(busy.length){
      notes.push("Caution: Reloading returns to your garage and ends your active "+busy.join(", ")+" (saved credits, cars and progress are preserved).");
    }else{
      notes.push("Reloading returns to your garage after saving your current progress.");
    }
  }
  $("mdNote").textContent=notes.join(" ");
}
function modelsSetBackgroundInert(on){
  // (closed again, it is Pause that shows: the driving buttons behind it stay out of the keyboard's reach, setState)
  for(const id of ["pause","hud","chips"]){
    const el=$(id);
    if(el)el.inert=on||id!=="pause"&&state==="PAUSE";
  }
}
function modelsOpen(){
  if(state!=="PAUSE")return;
  modelStaged=false;modelDraft=MODEL_STATE.mode;modelError="";modelLiteOffer=false;modelLiteArmed=false;modelGhostsRemoved=false;modelKeyHeld=false;modelSuppressUp=false;
  modelGuardBegin();
  modelsRender();
  modelsSetBackgroundInert(true);show("models",true);
  const card=$("models").querySelector(".card");if(card)card.scrollTop=0;
  const pressed=/** @type {HTMLElement|null} */(document.querySelector('#mdOpts .mdOpt[aria-pressed="true"]'));
  (pressed||$("mdClose")).focus({preventScroll:true});
}
function modelsClose(){
  modelStaged=false;modelDraft=MODEL_STATE.mode;modelError="";modelLiteOffer=false;modelLiteArmed=false;modelKeyHeld=false;modelSuppressUp=false;
  show("models",false);modelsSetBackgroundInert(false);
  modelGuardEndCancel();
  syncPause();$("pModels").focus();
}
function modelApplyReload(allowLite=false){
  if(modelReloading)return;
  if(allowLite&&!modelLiteArmed)return;
  modelError="";
  const prevPref=modelPrefGet();
  let saveKind="full";
  if(!allowLite&&!modelGhostsRemoved){
    const fullRes=persistFull();
    if(fullRes===0){
      const hasGhosts=!!(save.ghost&&Object.keys(save.ghost).length>0);
      if(hasGhosts){
        modelLiteOffer=true;modelLiteArmed=false;
        if(modelKeyHeld)modelSuppressUp=true;
        modelGuardBegin();
        modelError="Storage is full for your full save (including time-trial ghost laps). Your previous stored save and ghost laps have not been changed. To continue without ghosts, arm removal above and press Delete Ghosts & Reload, or press Close to keep your ghosts.";
        modelsRender();
        // no scroll reset: moving content under the pointer could put a confirmation control under a repeated click
        $("mdClose").focus({preventScroll:true});
      }else{
        modelError="Could not save your current progress — reload cancelled. Your previous stored save and Model Detail setting ("+MODEL_MODES[prevPref].title+") have not been changed. Free browser storage or allow storage access, then try again.";
        modelsRender();
      }
      return;
    }
    if(CL&&CL.deferredDoc){
      const meta={...CL.meta},other=CL.other;
      modelFlushDeferredAuthorized(false);
      if(!persistFull()){
        CL.meta=meta;CL.other=other;CL.mustRead=true;CL.retryFull=true;
        modelError="Could not save the latest cloud changes. Your previous saved progress, ghost laps, and Model Detail setting are still on this device. Free browser storage and retry. Reload cancelled.";
        modelsRender();
        $("mdClose").focus({preventScroll:true});
        return;
      }
      clSaveMeta();
    }
  }else{
    modelFlushDeferredAuthorized();
    const liteRes=persist();
    if(liteRes===0){
      modelLiteOffer=false;modelLiteArmed=false;
      modelError="Could not save your current progress even without ghost laps — reload cancelled. Your previous stored save and Model Detail setting ("+MODEL_MODES[prevPref].title+") have not been changed. Free browser storage or allow storage access, then try again.";
      modelsRender();
      $("mdClose").focus({preventScroll:true});
      return;
    }
    saveKind=liteRes===1?"ghostRemoved":"full";
    if(liteRes===1)modelGhostsRemoved=true;
    modelLiteOffer=false;modelLiteArmed=false;
    if(CL){CL.holdGhosts=false;CL.retryFull=false}
  }
  const prefRes=modelPrefSet(modelDraft);
  if(!prefRes.ok){
    if(saveKind==="ghostRemoved"||modelGhostsRemoved){
      modelError="Your current progress was saved and on-disk time-trial ghost laps were removed as authorized, but your Model Detail preference ("+MODEL_MODES[modelDraft].title+") could not be written to browser storage — reload cancelled. Your previous Model Detail setting ("+MODEL_MODES[prevPref].title+") remains stored. Free storage or check permissions and press Save & Reload to retry, or press Close.";
    }else{
      modelError="Your current progress and ghost laps were saved, but your Model Detail preference ("+MODEL_MODES[modelDraft].title+") could not be written to browser storage — reload cancelled. Your previous Model Detail setting ("+MODEL_MODES[prevPref].title+") remains stored. Free storage or check permissions and press Save & Reload to retry, or press Close.";
    }
    modelsRender();
    $("mdClose").focus({preventScroll:true});
    return;
  }
  if(CL)CL.holdGhosts=false;
  modelReloading=true;
  $("mdReload").disabled=true;
  $("mdReloadLite").disabled=true;
  const target=modelBuildReloadUrl(location.href);
  if(target!==location.href)location.assign(target);
  else location.reload();
}
$("pModels").onclick=modelsOpen;
$("mdClose").onclick=modelsClose;
$("mdReload").onclick=()=>modelApplyReload(false);
$("mdReloadLite").onclick=()=>modelApplyReload(true);
$("mdGhostArm").onclick=()=>{
  if(modelReloading||!modelLiteOffer)return;
  modelLiteArmed=!modelLiteArmed;
  modelsRender();
};
$("mdConfirmBack").onclick=()=>{
  if(modelReloading)return;
  modelLiteOffer=false;modelLiteArmed=false;modelError="";
  modelsRender();
  const pressed=/** @type {HTMLElement|null} */(document.querySelector('#mdOpts .mdOpt[aria-pressed="true"]'));
  (pressed||$("mdClose")).focus({preventScroll:true});
};
$("models").addEventListener("keydown",e=>{
  if(e.key==="Enter"||e.key===" "){
    if(e.repeat){e.preventDefault();e.stopPropagation();return}
    modelKeyHeld=true;
  }
  if(e.key!=="Tab")return;
  const focusables=[.../** @type {NodeListOf<HTMLElement>} */($("models").querySelectorAll('button:not(.hide):not(:disabled),[tabindex]:not([tabindex="-1"])'))].filter(el=>el.offsetParent!==null&&!el.closest("[inert]"));
  if(!focusables.length)return;
  const first=focusables[0],last=focusables[focusables.length-1],cur=document.activeElement;
  if(e.shiftKey){
    if(cur===first||!$("models").contains(cur)){e.preventDefault();last.focus()}
  }else if(cur===last||!$("models").contains(cur)){
    e.preventDefault();first.focus();
  }
},true);
$("models").addEventListener("keyup",e=>{
  if(e.key==="Enter"||e.key===" "){
    modelKeyHeld=false;
    if(modelSuppressUp){
      modelSuppressUp=false;
      e.preventDefault();
      e.stopPropagation();
    }
  }
},true);
{
  const opts=[.../** @type {NodeListOf<HTMLButtonElement>} */(document.querySelectorAll("#mdOpts .mdOpt"))];
  opts.forEach((btn,idx)=>{
    btn.onclick=()=>{
      if(modelReloading)return;
      const mode=btn.dataset.mode==="vehicles"||btn.dataset.mode==="world"?btn.dataset.mode:"classic";
      modelDraft=mode;
      modelStaged=mode!==MODEL_STATE.mode||MODEL_STATE.source==="url";
      modelError="";modelLiteOffer=false;modelLiteArmed=false;
      modelsRender();
    };
    btn.onkeydown=e=>{
      const k=e.key;
      if(k==="ArrowDown"||k==="ArrowRight"){e.preventDefault();opts[(idx+1)%opts.length].focus()}
      else if(k==="ArrowUp"||k==="ArrowLeft"){e.preventDefault();opts[(idx-1+opts.length)%opts.length].focus()}
    };
  });
}
// Single-frame shutter along the projected travel direction. No history to
// smear across camera cuts, and the DOM instruments stay outside the pass.
const blurPreference=typeof matchMedia==="function"?matchMedia("(prefers-reduced-motion: reduce)"):null;
const blurKey=SAVE_KEY+":speed-blur";
let blurEnabled=!isTouch;
try{const setting=localStorage.getItem(blurKey);if(setting==="on"||setting==="off")blurEnabled=setting==="on"}catch{}
let blurPass=null;
function blurAllowed(){
  return save.gfx!==2&&!(blurPreference&&blurPreference.matches);
}
function syncBlurButton(){
  const button=$("pBlur");
  button.disabled=!blurAllowed();
  button.textContent="MOTION BLUR: "+(button.disabled?"OFF ("+(save.gfx===2?"SMOOTH":"REDUCED MOTION")+")":blurEnabled?"ON":"OFF");
  button.setAttribute("aria-pressed",String(!button.disabled&&blurEnabled));
}
$("pBlur").onclick=()=>{
  blurEnabled=!blurEnabled;
  try{localStorage.setItem(blurKey,blurEnabled?"on":"off")}catch{}
  syncBlurButton();
};
if(blurPreference&&blurPreference.addEventListener)blurPreference.addEventListener("change",syncBlurButton);
function speedBlurStrength(speed){
  const t=Math.min(1,Math.max(0,(speed-22)/36));
  return t*t*(3-2*t);
}
function createSpeedBlur(){
  const uniforms={frameMap:{value:null},focus:{value:new THREE.Vector2()},guard:{value:new THREE.Vector4()},amount:{value:0}};
  const material=new THREE.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 st;
      void main(){
        st=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D frameMap;
      uniform vec2 focus;
      uniform vec4 guard;
      uniform float amount;
      varying vec2 st;
      void main(){
        vec2 ray=st-focus;
        vec2 edge=abs(st-.5)*2.;
        float weight=smoothstep(.38,1.,max(edge.x,edge.y));
        vec2 outside=max(guard.xy-st,st-guard.zw);
        weight*=smoothstep(.005,.075,max(outside.x,outside.y));
        if(weight<.01)discard;
        vec2 stepUV=ray*min(.8,length(ray))*amount*weight*.012;
        vec3 colour=texture2D(frameMap,st).rgb*2.;
        for(int i=1;i<=3;i++){
          colour+=texture2D(frameMap,st+float(i)*stepUV).rgb;
          colour+=texture2D(frameMap,st-float(i)*stepUV).rgb;
        }
        gl_FragColor=vec4(colour*.125,1.);
      }`
  });
  const screen=new THREE.Scene(),quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;screen.add(quad);
  return {screen,quad,eye:new THREE.Camera(),uniforms,origin:new THREE.Vector2(),point:new V3()};
}
function warmSpeedBlur(){if(!blurEnabled||!blurAllowed())return;blurPass=blurPass||createSpeedBlur();renderer.render(blurPass.screen,blurPass.eye)}   // (behind the loading screen)
function drawSpeedBlur(){
  if(!blurEnabled||!blurAllowed()){
    if(blurPass){
      if(blurPass.uniforms.frameMap.value)blurPass.uniforms.frameMap.value.dispose();
      blurPass.quad.geometry.dispose();blurPass.quad.material.dispose();blurPass=null;
    }
    return;
  }
  if(state!=="DRIVE"||!pc||lookingBehind||camMode===3||P.water||FOOT.on||BOAT.on||
    (save.gfx===0&&resLow()<.9))return;
  const strength=speedBlurStrength(speedF());
  if(!strength)return;
  const {width:w,height:h}=renderer.domElement;
  if(!w||!h||w*h>4194304)return;
  const pass=blurPass||(blurPass=createSpeedBlur()),u=pass.uniforms,v=pass.point;
  let tex=u.frameMap.value;
  if(!tex||tex.image.width!==w||tex.image.height!==h){
    if(tex)tex.dispose();
    tex=u.frameMap.value=new THREE.DataTexture(null,w,h,THREE.RGBFormat);   // the canvas has no alpha: copied as RGBA the copy failed, and the edges were black
    tex.minFilter=tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;
  }
  v.set(P.vx,0,P.vz).add(camera.position).project(camera);
  u.focus.value.set(clamp(.5+.5*v.x,.25,.75),clamp(.5+.5*v.y,.32,.68));
  // Limit sample spacing on high-density displays.
  u.amount.value=strength*Math.min(1,1152/Math.max(w,h));
  // Protect the car even on a narrow portrait screen or while drifting.
  const box=u.guard.value;
  box.set(2,2,-1,-1);
  if(camMode<2){
    const corners=pc.under&&pc.under.c;
    if(!corners)return;
    for(let i=0;i<4;i++)for(let j=0;j<2;j++){
      v.set(corners[i][0]*1.15,j*2.35-.08,corners[i][1]*1.06).applyMatrix4(pc.G.matrixWorld).project(camera);
      const x=v.x*.5+.5,y=v.y*.5+.5;
      box.x=Math.min(box.x,x);box.y=Math.min(box.y,y);
      box.z=Math.max(box.z,x);box.w=Math.max(box.w,y);
    }
  }
  renderer.copyFramebufferToTexture(pass.origin,tex);
  const clear=renderer.autoClear,reset=renderer.info.autoReset;
  try{
    renderer.autoClear=false;renderer.info.autoReset=false;
    renderer.render(pass.screen,pass.eye);
  }finally{renderer.autoClear=clear;renderer.info.autoReset=reset}
}
function syncPause(){syncBlurButton();$("pViol").textContent="VIOLENCE: "+VIOL[save.violence];$("pFlash").textContent="FLASHES: "+(save.flash?"ON":"OFF");$("pAssist").textContent="DRIVING ASSIST: "+(save.assist?"ON":"OFF");$("pSpeed").textContent="SPEED ASSIST: "+(save.assist&&save.speedAssist!==false?"ON":"OFF");$("pSpeed").disabled=!save.assist;$("pTime").textContent="TIME OF DAY: "+TODS[save.todMode][0];$("pAuto").textContent="AUTO GAS: "+(save.auto?"ON":"OFF");$("pSnd").textContent="SOUND FX: "+(save.sound?"ON":"OFF");$("pMus").textContent=$("gMus").textContent="MUSIC: "+(save.music?"ON":"OFF");$("pGfx").textContent="GRAPHICS: "+["AUTO","SHARP","SMOOTH"][save.gfx];$("pModels").textContent="MODEL DETAIL: "+MODEL_MODES[MODEL_STATE.mode].short+(MODEL_STATE.source==="url"?" (URL)":"");$("pGhost").textContent="GHOST CAR: "+(save.ghostOn?"ON":"OFF");$("pSteer").textContent="STEERING: "+["LOW","NORMAL","HIGH"][save.steer];$("pTilt").textContent="TILT STEERING: "+(save.tilt?"ON":"OFF");show("pTilt",isTouch);$("pSide").textContent="DRIVE ON: "+(save.side==="R"?"RIGHT":"LEFT")}
$("pRes").onclick=pauseOff;
$("pMap").onclick=()=>{show("pause",false);setState("DRIVE");openMap()};
$("pQuit").onclick=()=>{if(testDrive){endTestDrive();return}if(ev&&ev.fin){pauseOff();showResult();return}endEvent();pauseOff();toast("EVENT CANCELLED","Back to free ride")};
$("pHome").onclick=()=>{if(WANTED.lvl){wantedBlock();return}show("pause",false);goGarage(false)};   // (goGarage checks too; this keeps the menu open)
$("pTime").onclick=()=>{save.todMode=(save.todMode+1)%TODS.length;CAR_ENV.dirty=true;if(TODS[save.todMode][1]!==null)save.tod=TODS[save.todMode][1];syncPause();persist()};
$("pAuto").onclick=()=>{save.auto=!save.auto;syncPause();persist()};
const GFX=["AUTO","SHARP","SMOOTH"];
function applyGfx(){gfxLimits();const p=clamp(save.gfx===0?Math.max(prNow,PR_MIN):PR_MAX,PR_MIN,PR_MAX);resetResolutionSample();
  if(p!==prNow){prNow=p;renderer.setPixelRatio(p);renderer.setSize(W,H,false)}}
$("pGfx").onclick=()=>{save.gfx=(save.gfx+1)%3;applyGfx();rebuildCarModels();syncPause();persist();toast("GRAPHICS: "+GFX[save.gfx],["Sharp, eases off a little if frames slow down","Always full sharpness","Lighter on weak phones and battery"][save.gfx])};
$("pAssist").onclick=()=>{save.assist=!save.assist;syncPause();persist()};
// SPEED ASSIST: the assist slowing for bends and junctions, which keeps lane keeping when it is off (slowdown report, Dec 2026)
$("pSpeed").onclick=()=>{if(!save.assist)return;save.speedAssist=save.speedAssist===false;syncPause();persist()};
// which side traffic keeps to; the cars on the road move over to it straight away, and the stop lines and signs with them
$("pSide").onclick=()=>{save.side=save.side==="R"?"L":"R";roadSides();trafficSides();P.laneT=null;
  syncPause();persist();toast("DRIVE ON THE "+(save.side==="R"?"RIGHT":"LEFT"),"Traffic keeps to the "+(save.side==="R"?"right":"left")+(ev?" · the race's grid changes from the next start":""))};
$("pSteer").onclick=()=>{save.steer=(save.steer+1)%3;syncPause();persist()};
// iPhones only send tilt after the player allows it, which must be asked from a tap
$("pTilt").onclick=()=>{
  if(save.tilt){save.tilt=false;syncPause();persist();return}
  const on=()=>{save.tilt=true;TILT.zero=TILT.phi;syncPause();persist();toast("TILT STEERING","Hold the phone the way you want to drive straight, then resume")};
  // requestPermission only exists in Safari on iPhones and iPads
  const D=/** @type {any} */ (window.DeviceOrientationEvent);
  if(D&&typeof D.requestPermission==="function")D.requestPermission().then(r=>{if(r==="granted")on();else toast("TILT NOT ALLOWED","Allow motion and orientation access to steer by tilting","bad")}).catch(()=>toast("TILT NOT ALLOWED","Allow motion and orientation access to steer by tilting","bad"));
  else on()};
// off: no muzzle flash, and no red flash at the screen edges when you are hit (only a steady tint while health is low)
$("pFlash").onclick=()=>{save.flash=!save.flash;syncPause();persist()};
$("pViol").onclick=()=>{save.violence=(save.violence+1)%3;syncPause();persist();toast("VIOLENCE: "+VIOL[save.violence],["Nobody falls: someone hit stands still a moment","People hit fall and stay down, no blood","People hit fall and stay down, and bleed"][save.violence])};
$("pGhost").onclick=()=>{save.ghostOn=!save.ghostOn;syncPause();persist();if(!save.ghostOn)ghostHide()};
$("pSnd").onclick=()=>{save.sound=!save.sound;if(save.sound)audioInit();syncPause();persist()};
$("pMus").onclick=$("gMus").onclick=()=>{save.music=!save.music;audioInit();musicInit();syncPause();persist()};
const mapKey=$("mapKey");
mapKey.onclick=()=>{mapKey.setAttribute("aria-expanded",String(mapKey.getAttribute("aria-expanded")!=="true"));show("mapPop",false)};
function openMap(){if(state!=="DRIVE")return;mapKey.setAttribute("aria-expanded","false");setState("MAP");clearInput();audioOn(false);hudOn(false);show("map",true);show("mapPop",false);MV.z=1;MV.cx=0;MV.cz=0;mapLayout()}
function closeMap(){if(state!=="MAP")return;
  // A release after reopening belongs to the old visit and must not set a waypoint.
  for(const id of mptr.keys()){if(mapc.hasPointerCapture(id))mapc.releasePointerCapture(id)}
  mptr.clear();mDrag=mPinch=null;
  show("map",false);setState("DRIVE");hudOn(true);audioOn(true)
}
$("mapClose").onclick=closeMap;$("chMap").onclick=openMap;$("chCam").onclick=cycleCam;$("chFoot").onclick=()=>footExit();$("chPause").onclick=pauseOn;
const rearButton=$("chRear");
rearButton.addEventListener("pointerdown",e=>{
  if(e.button!==0||state!=="DRIVE")return;
  rearButton.setPointerCapture(e.pointerId);pad.rear=true;
});
["pointerup","pointercancel","lostpointercapture","blur"].forEach(type=>rearButton.addEventListener(type,()=>{pad.rear=false}));
function rearButtonKey(e){
  // Space goes on to the handbrake, as with any focused button while driving (bug hunt B14)
  if(e.key!=="Enter")return;
  e.preventDefault();e.stopPropagation();pad.rear=e.type==="keydown";
}
rearButton.addEventListener("keydown",rearButtonKey);rearButton.addEventListener("keyup",rearButtonKey);
// each acts once: a second click or key press while the first is under way does nothing
$("iGo").onclick=()=>{if(state!=="INTRO")return;show("intro",false);const c=introCup;fadeThen(420,()=>{startEvent(introE,c);audioOn(true)})};
$("iNo").onclick=()=>{if(state!=="INTRO")return;show("intro",false);setState("DRIVE");audioOn(true)};
$("rOk").onclick=()=>{if(state!=="RESULT")return;show("result",false);setState("DRIVE");audioOn(true)};
$("rNext").onclick=()=>{if(state!=="RESULT"||!resNext)return;const n=resNext;resNext=null;show("result",false);setState("DRIVE");cupStart(n.cls)};
$("drive").onclick=goDrive;$("gUp").onclick=()=>goUpstairs();$("gprev").onclick=()=>gPick((gSel-1+save.owned.length)%save.owned.length);$("gnext").onclick=()=>gPick((gSel+1)%save.owned.length);

/* ---------- input wiring ---------- */
// Safari zooms on a pinch (its own gesture events) and on a double tap even where touch-action says not to, on some
// versions: both are stopped here, and so is a two-finger move (an iPad still zoomed in on one with the gesture
// events alone). A second tap on a button within 0.3 s still presses it.
// Once the page IS zoomed in, all of this steps aside: stopping the pinch also stopped the pinch back out, so an iPad
// stayed zoomed in whatever you did
let pageZoomed=false;
for(const t of ["gesturestart","gesturechange"])document.addEventListener(t,e=>{if(!pageZoomed)e.preventDefault()});
document.addEventListener("touchmove",e=>{if(!pageZoomed&&e.touches.length>1&&e.cancelable)e.preventDefault()},{passive:false});
// (not when the two "taps" are the two fingers of a pinch lifting one after the other: that pressed a paint colour
// under the second finger)
let lastTapEnd=0,twoDown=false;
// While one finger is down the browser makes no click for another one's tap: with a thumb on GAS or on the walking stick,
// PAUSE, MAP, GET OUT and every other button did nothing. A tap made while a finger drives, walks or looks round is
// pressed here instead. (With no such finger down a second one still presses nothing: it's a pinch)
const fingers=new Map();   // by touch id: is it holding a driving control, and if not, the button it landed on
document.addEventListener("touchstart",e=>{twoDown=e.touches.length>1;
  // (the lift of a finger whose button has left the page never arrives here)
  const down=[...e.touches].map(t=>t.identifier);for(const id of fingers.keys())if(!down.includes(id))fingers.delete(id);
  for(const t of e.changedTouches){const el=/** @type {Element} */ (t.target),hold=!!el.closest("#pads,#chRear")||state==="DRIVE"&&el.id==="c";
    fingers.set(t.identifier,{hold,button:hold?null:el.closest("button,a"),x:t.clientX,y:t.clientY,beside:false})}
  if([...fingers.values()].some(f=>f.hold))for(const f of fingers.values())f.beside=true;
},{passive:true});
document.addEventListener("touchcancel",e=>{for(const t of e.changedTouches)fingers.delete(t.identifier)},{passive:true});
document.addEventListener("touchend",e=>{const now=performance.now();let ours=false;
  for(const t of e.changedTouches){const f=fingers.get(t.identifier);fingers.delete(t.identifier);
    if(!f||!f.button||!f.beside)continue;
    ours=true;if(e.cancelable)e.preventDefault();
    // slid along or off the button, it isn't a tap
    if(Math.hypot(t.clientX-f.x,t.clientY-f.y)<20&&f.button.contains(document.elementFromPoint(t.clientX,t.clientY)))f.button.click()}
  if(!ours&&!pageZoomed&&e.cancelable&&now-lastTapEnd<300&&e.changedTouches.length===1&&!e.target.closest("#pzList,#jbList,#cpList,#dList,#cuList")){e.preventDefault();const b=e.target.closest("button,a");if(b&&!twoDown)b.click()}
  lastTapEnd=now},{passive:false});
// if the page is zoomed in anyway, a button at the top left of what's on screen zooms back out, and pinching works too.
// A page can't set the browser's zoom directly: writing the viewport tag again with its scale fixed at 1 makes Safari
// go back to 1, and the tag is then put back as it was
let resettingZoom=false;
function zoomReset(){if(resettingZoom)return;resettingZoom=true;const m=document.querySelector('meta[name="viewport"]'),was=m.content;
  m.content="width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover";
  setTimeout(()=>{m.content=was;resettingZoom=false},300)}
if(window.visualViewport){const vv=visualViewport,z=$("zoomed"),fit=()=>{const on=vv.scale>1.05,was=pageZoomed;pageZoomed=on;
    document.documentElement.classList.toggle("zoomed",on);show("zoomed",on);
    if(on){z.style.transform=`translate(${vv.offsetLeft}px,${vv.offsetTop}px) scale(${1/vv.scale})`;if(!was)zoomReset()}};
  vv.addEventListener("resize",fit);vv.addEventListener("scroll",fit);z.onclick=zoomReset;fit()}
addEventListener("blur",()=>{clearInput();if(state==="DRIVE"&&!window.__autostart)pauseOn()});
document.addEventListener("visibilitychange",()=>{if(document.hidden){clearInput();if(state==="DRIVE")pauseOn()}});
// a button reached with Tab belongs to the keyboard user: Enter presses it and does nothing else. Focus that
// arrives after a click or tap (the last input was the pointer) came from the pointer, and a later key press
// doesn't change that; focus that arrives after a key (Tab), or before any input at all, is the keyboard's
let lastPtrT=-1,lastKeyT=0,kbFocusEl=null;
addEventListener("pointerdown",()=>{lastPtrT=performance.now()},true);
addEventListener("keydown",()=>{lastKeyT=performance.now()},true);
document.addEventListener("focusin",e=>{kbFocusEl=lastKeyT>=lastPtrT?e.target:null},true);
function kbFocusedButton(){const el=document.activeElement;return !!el&&el===kbFocusEl&&(el.tagName==="BUTTON"||el.tagName==="A")}
addEventListener("keydown",e=>{
  const k=e.key.toLowerCase();
  if(tabIdle||glLost)return;
  // the cloud save's screens stand over everything, repairs included: their keys come first (Escape over repairs used to
  // close repairs and drive on, with the cloud's choice still on screen)
  if(clOverlayOpen()){if(k==="escape"&&!e.repeat)clEscape();return}
  if(!$("repair").classList.contains("hide")){if((k==="escape"||k==="p")&&!e.repeat){e.preventDefault();closeRepair()}return}
  // Model Detail owns its keys. Let focused buttons handle native Enter and Space, even after a pointer selection.
  if(!$("models").classList.contains("hide")){if(k==="escape"&&!e.repeat){e.preventDefault();modelsClose()}return}
  // typing in a text field (the number plate) isn't driving or a shortcut; Enter or Escape leaves the field. Sliders (photo
  // mode's zoom and distance) keep the shortcuts: they used to swallow Escape, V, R and Enter while they had focus
  const tg=e.target;if(tg&&tg.tagName==="INPUT"&&tg.type!=="range"){if(k==="enter"||k==="escape")tg.blur();return}
  // a focused slider keeps its own arrow, Home, End and Page keys (they moved the photo camera and the slider stood still)
  if(tg&&tg.tagName==="INPUT"&&tg.type==="range"&&/^(arrow(up|down|left|right)|home|end|pageup|pagedown)$/.test(k))return;
  if(workKey(e,k)||careerKey(e,k)||fishKey(e,k))return;
  // How to play: Enter or Escape goes on to the Wardrobe; Space presses the focused button or scrolls the page
  if(state==="ARRIVAL"&&howOpen){if(k==="enter"||k==="escape"){e.preventDefault();if(!e.repeat)leaveHowTo()}return}
  if(state==="ARRIVAL"){if(["escape","enter"," "].includes(k)){e.preventDefault();if(!e.repeat)finishArrival()}return}
  if(state==="WARDROBE"){
    if(wardDraft){if(k==="escape"&&!e.repeat){e.preventDefault();wardDraftClose()}return}
    if(e.repeat&&(k==="enter"||k===" ")){e.preventDefault();return}
    if(k==="arrowleft"||k==="arrowright"){
      e.preventDefault();moveLook(k==="arrowright"?1:-1);
    }
    return;
  }
  if(cuOpen()){if(k==="escape"&&!e.repeat)custClose(false);return}
  if(typeof partyOpen==="function"&&partyOpen()){if(k==="escape"&&!e.repeat)partyPanelClose();return}
  // Space is the handbrake while driving, focused button or not (a stray Tab mustn't turn it into a map or pause
  // key mid-race; Enter presses a Tab-focused button there). Anywhere else Space presses the focused button, as on
  // any page, and isn't recorded as a held handbrake
  if(k===" "&&state!=="DRIVE"&&document.activeElement&&document.activeElement.tagName==="BUTTON")return;
  keys[k]=true;if(e.code)keyOfCode[e.code]=k;
  if(["arrowup","arrowdown","arrowleft","arrowright"," "].includes(k)&&state!=="DEALER")e.preventDefault();
  // otherwise Enter is the game's own key: a button the mouse clicked earlier keeps focus, and without this
  // Enter would press it as well (CAM switching camera while starting a race, NEXT changing the garage pick)
  if(k==="enter"){if(kbFocusedButton())return;e.preventDefault()}
  if(e.repeat)return;
  // talking to someone (js/life.js): its keys come first
  if(state==="DRIVE"&&talkKey(k))return;
  if(state==="DRIVE"){
    if(k==="escape"||k==="p")pauseOn();else if(k==="m")openMap();else if(k==="c"){if(!FOOT.on&&!BOAT.on)cycleCam()}else if(k==="v")photoEnter();
    else if(k==="e"||k==="enter"){if(promptAct)promptAct()}
    else if(k==="f"){if(FOOT.on||BOAT.on){if(promptAct)promptAct()}else footExit()}
    else if(k==="r"&&!ev&&!FOOT.on&&!BOAT.on)resetToRoad(true);
  }else if(!$("collections").classList.contains("hide")){if(k==="escape")collectionsClose()}
  else if(!$("passport").classList.contains("hide")){if(k==="escape")passportClose()}
  else if(!$("jobs").classList.contains("hide")){if(k==="escape")jobsClose()}
  else if(!$("play").classList.contains("hide")){if(k==="escape")netClose()}
  else if(!$("cups").classList.contains("hide")){if(k==="escape")cupsClose()}
  else if(!$("skills").classList.contains("hide")){if(k==="escape")skillsClose()}
  else if(!$("needs").classList.contains("hide")){if(k==="escape")needsClose()}
  else if(state==="PAUSE"){if(k==="escape"||k==="p")pauseOff();else if(k==="v")photoEnter()}
  else if(state==="PHOTO"){
    if(!$("phShot").classList.contains("hide")){if(k==="escape")photoShotClose()}
    else if(k==="escape"||k==="v")photoExit();else if(k==="enter")photoCapture();else if(k==="r")photoReset();else if(k>="1"&&k<="4"&&k.length===1)photoLookSet(+k-1)}
  else if(state==="MAP"){if(k==="escape"&&mapKey.offsetWidth&&mapKey.getAttribute("aria-expanded")==="true"){mapKey.click();mapKey.focus()}else if(k==="escape"||k==="m")closeMap();else if(k==="+"||k==="=")$("mapIn").onclick();else if(k==="-")$("mapOut").onclick()}
  else if(state==="GARAGE"){if(k==="n")needsSleep();else if(k==="arrowleft"||k==="a")$("gprev").onclick();else if(k==="arrowright"||k==="d")$("gnext").onclick();else if(k==="enter")goDrive();else if(k==="u")goUpstairs()}
  else if(state==="DEALER"){if(k==="arrowup"||k==="arrowleft"){e.preventDefault();dPick(dSel-1)}else if(k==="arrowdown"||k==="arrowright"){e.preventDefault();dPick(dSel+1)}else if(k==="escape")closeDealer()}
  else if(state==="INTRO"){if(k==="enter")$("iGo").onclick();else if(k==="escape")$("iNo").onclick();else if(k==="arrowleft"||k==="a")setDiff(save.diff-1);else if(k==="arrowright"||k==="d")setDiff(save.diff+1)}
  else if(state==="RESULT"){if(k==="enter"||k==="escape")$("rOk").onclick()}
});
// a key is released under whatever name it was pressed with: Shift+= pressed "+", and releasing Shift before = sent
// keyup "=", so "+" stayed held and Photo Mode kept zooming (bug hunt B10)
/** @type {Record<string,string>} */
const keyOfCode={};
addEventListener("keyup",e=>{keys[e.key.toLowerCase()]=false;if(e.code&&keyOfCode[e.code]){keys[keyOfCode[e.code]]=false;delete keyOfCode[e.code]}brakeUp()});
const PAD_STICK=8;
// the pedals, and the two steering pads, each work as one strip: a thumb can roll from BRAKE onto GAS (or from left
// to right) without lifting, and with two fingers down the one that landed or moved there last counts. Before, a
// press stayed with the button it started on, and BRAKE held by one finger beat GAS pressed by another, so pulling
// away after braking could do nothing, or reverse
for(const grp of [[["bL","L"],["bR","R"]],[["bG","G"],["bB","B"]],[["bH","H"]],[["bF","F"]]]){
  const els=grp.map(([id,k])=>({el:$(id),k})),own=new Map();PAD_OWN.push(own);
  // Pointer events can share the same clock tick, so rank controls by their event order.
  let order=0;
  // the button nearest the finger, but it stays with the one it is on (was) until another is PAD_STICK px nearer. A pressed
  // button shrinks a little, which moved the line between the two: a finger there switched back and forth at every move
  const keyAt=(x,y,was)=>{let best=null,bd=1e9;for(const o of els){const r=o.el.getBoundingClientRect(),d=Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom))-(o.k===was?PAD_STICK:0);if(d<bd){bd=d;best=o.k}}return best};
  const sync=()=>{let top=null;for(const v of own.values())if(!top||v.order>top.order)top=v;for(const o of els){const on=!!top&&top.k===o.k;pad[o.k]=on;o.el.classList.toggle("on",on)}
    if(els.some(o=>o.k==="B"))pad.onB=[...own.values()].some(v=>v.k==="B");brakeUp()};
  for(const o of els){
    o.el.addEventListener("pointerdown",e=>{e.preventDefault();if(e.pointerType!=="touch"&&e.button!==0)return;   // a right or middle click pressed GAS (bug hunt B17)
      try{o.el.setPointerCapture(e.pointerId)}catch(_){}own.set(e.pointerId,{k:o.k,order:++order});sync()});
    o.el.addEventListener("pointermove",e=>{const v=own.get(e.pointerId);if(!v||els.length<2)return;const k=keyAt(e.clientX,e.clientY,v.k);if(k!==v.k){v.k=k;v.order=++order;sync()}});
    const off=e=>{if(own.delete(e.pointerId))sync()};
    ["pointerup","pointercancel","lostpointercapture"].forEach(ev=>o.el.addEventListener(ev,off));
    o.el.addEventListener("contextmenu",e=>e.preventDefault());
  }
}
const ray=new THREE.Raycaster(),ndc=new THREE.Vector2();
function hitSlot(cx,cy){ndc.x=cx/W*2-1;ndc.y=-(cy/H)*2+1;ray.setFromCamera(ndc,camera);const h=ray.intersectObjects(pickers,false).filter(x=>x.object.userData.slot<save.owned.length);return h.length?h[0].object.userData.slot:-1}
// dragging the garage view (a short drag still counts as a tap on a car)
const cv=$("c");
function goPinchStart(){
  const pair=[...GO.ptr.entries()];if(pair.length<2){GO.pinch=null;return}
  const[[ia,a],[ib,b]]=pair;GO.pinch={ia,ib,d:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)),z:GO.zoom};
}
// the view keeps the finger or mouse it started with even when it slides off the canvas or over the panel
// (pointer capture), and lets go of it however the press ends: lifted, cancelled by the browser, or capture lost
const goDown=e=>{if(state!=="GARAGE")return;try{cv.setPointerCapture(e.pointerId)}catch(_){}GO.ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});if(GO.ptr.size===1)GO.moved=0;
  // the first finger landed on a button and this one on the view: that finger is the pinch's other half, and the view
  // takes it over (capture), so the button isn't pressed when it lifts
  // (only once the view holds it: a pointer that has already gone can't be captured, and counting it anyway left a
  // finger that wasn't there, so one real finger zoomed as if it were two; Codex's review)
  const b=GO.btn;if(GO.ptr.size===1&&b&&b.id!==e.pointerId){GO.btn=null;let held=true;try{cv.setPointerCapture(b.id)}catch(_){held=false}
    if(held){GO.ptr.set(b.id,{x:b.x,y:b.y});GO.moved=7}}
  if(GO.ptr.size===1)GO.last={id:e.pointerId,x:e.clientX,y:e.clientY};else if(!GO.pinch)goPinchStart()};
cv.addEventListener("pointerdown",goDown);
// The car's name and figures cover the bottom of the screen (two fifths of a phone held upright). A finger that lands
// there, away from its buttons, turns and zooms the view too: pinching out starts with the fingers apart, one of them
// usually down there, and the view then only turned, so a phone could zoom in but not back out. It never counts as
// a tap on a car behind the bar. With a finger already on the view, a second one anywhere on the garage screen
// (a button included) is the other half of a pinch, and doesn't press what it landed on
// a first finger on a button presses it, unless a second lands on the view while it's down (goDown): on the garage
// screen, and on Customise, a panel of its own over the view (a pinch from one of its buttons only turned the view)
const goBtnDown=e=>{if(!GO.ptr.size&&e.target.closest("button,a,input")&&e.pointerType==="touch"&&state==="GARAGE")GO.btn={id:e.pointerId,x:e.clientX,y:e.clientY}};
$("cust").addEventListener("pointerdown",goBtnDown);
$("gui").addEventListener("pointerdown",e=>{const btn=e.target.closest("button,a,input");goBtnDown(e);
  if(GO.ptr.size?e.pointerType!=="touch":btn||!e.target.closest("#gbar"))return;
  goDown(e);GO.moved=Math.max(GO.moved,7)});
cv.addEventListener("pointermove",e=>{if(state!=="GARAGE"||!GO.ptr.has(e.pointerId))return;const p=GO.ptr.get(e.pointerId);GO.moved+=Math.abs(e.clientX-p.x)+Math.abs(e.clientY-p.y);p.x=e.clientX;p.y=e.clientY;
  if(GO.pinch){const a=GO.ptr.get(GO.pinch.ia),b=GO.ptr.get(GO.pinch.ib);GO.zoom=clamp(GO.pinch.z*GO.pinch.d/Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)),GO_Z[0],GO_Z[1]);GO.user=true;return}
  if(GO.last&&GO.last.id===e.pointerId){const dx=e.clientX-GO.last.x,dy=e.clientY-GO.last.y;GO.last.x=e.clientX;GO.last.y=e.clientY;
    if(GO.moved>6){GO.yaw-=dx*.009;GO.yawS-=dx*.009;GO.pitch=clamp(GO.pitch+dy*.012,GO_P[0],GO_P[1]);GO.user=true;if(GO.spin)goSpin(false)}}});
// lifting one of two fingers carries on as a one-finger turn from where the other finger is, without a jump
const goUp=e=>{if(!GO.ptr.delete(e.pointerId))return;
  if(GO.pinch&&(e.pointerId===GO.pinch.ia||e.pointerId===GO.pinch.ib))goPinchStart();
  if(!GO.ptr.size)GO.last=null;else if(!GO.last||GO.last.id===e.pointerId||GO.ptr.size===1){const[id,p]=[...GO.ptr.entries()][0];GO.last={id,x:p.x,y:p.y}}};
["pointerup","pointercancel","lostpointercapture"].forEach(t=>cv.addEventListener(t,goUp));
// where that first finger on a button is now, and when it lifts
addEventListener("pointermove",e=>{if(GO.btn&&GO.btn.id===e.pointerId){GO.btn.x=e.clientX;GO.btn.y=e.clientY}},true);
["pointerup","pointercancel","lostpointercapture"].forEach(t=>addEventListener(t,e=>{if(GO.btn&&GO.btn.id===/** @type {PointerEvent} */ (e).pointerId)GO.btn=null},true));
addEventListener("blur",()=>{GO.btn=null});
cv.addEventListener("wheel",e=>{if(state!=="GARAGE")return;e.preventDefault();GO.zoom=clamp(GO.zoom*Math.exp(e.deltaY*.0012),GO_Z[0],GO_Z[1]);GO.user=true},{passive:false});
// (not while designing your home: a click on the room's floor picked, or drove off in, the car parked under it; Codex's
// audit)
const gPickBlocked=()=>cuOpen()||(typeof HV!=="undefined"&&HV.on)||(typeof partyOpen==="function"&&partyOpen());
$("c").addEventListener("click",e=>{if(state!=="GARAGE"||gPickBlocked()||GO.moved>6)return;const i=hitSlot(e.clientX,e.clientY);if(i<0)return;if(i===gSel)goDrive();else gPick(i)});
$("c").addEventListener("pointermove",e=>{if(state!=="GARAGE"||e.pointerType!=="mouse"||gPickBlocked())return;$("c").style.cursor=hitSlot(e.clientX,e.clientY)>=0?"pointer":"default"});

/* ================================================================ ONE GAME TAB AT A TIME
   Each tab holds its own copy of the save and writes all of it. Two tabs open at once would write over each other
   (credits earned in one, then lost when the other saved). The tab opened last plays; any other stops, saves nothing
   more and says so, with a button to play there instead (it reloads, taking the latest save). */
const TAB_ID=Math.random().toString(36).slice(2),TAB_KEY="port-meridien-tab";
const tabCh=typeof BroadcastChannel==="function"?new BroadcastChannel("port-meridien-tabs"):null;
// (a stopped tab also leaves a room it's in or joining: it kept its place, and a four-player room had one less; Codex's audit)
function tabStop(){if(tabIdle)return;tabIdle=true;if(state==="DRIVE")pauseOn();clearInput();audioOn(false);
  if(typeof NET!=="undefined"&&(NET.tx||NET.room)&&typeof netLeave==="function")netLeave();
  if(AC){try{const p=AC.suspend();if(p&&p.catch)p.catch(()=>{})}catch(e){}}
  // everything behind it out of reach of Tab (it only comes back with a reload; Gemini's audit)
  if(typeof document!=="undefined")for(const el of /** @type {HTMLElement[]} */ ([...document.body.children])){if(el.id!=="tabIdle"&&el.tagName!=="SCRIPT")el.inert=true}
  show("tabIdle",true);try{$("tiHere").focus({preventScroll:true})}catch(e){}}
// by BroadcastChannel; a browser without it gets a note in storage instead (the save stays the only key otherwise)
function tabHello(){const m={t:"hello",id:TAB_ID};if(tabCh){tabCh.postMessage(m);return}try{localStorage.setItem(TAB_KEY,JSON.stringify(Object.assign({at:Date.now()},m)))}catch(e){}}
if(tabCh)tabCh.onmessage=e=>{if(e.data&&e.data.t==="hello"&&e.data.id!==TAB_ID)tabStop()};
addEventListener("storage",e=>{if(e.key===TAB_KEY&&e.newValue){try{if(JSON.parse(e.newValue).id!==TAB_ID)tabStop()}catch(x){}}
  // another tab wrote the save (one that missed the hello): this one stops rather than write over it
  else if(e.key===SAVE_KEY&&!tabIdle)tabStop()});
// back from the browser's page cache, this tab's save may be out of date: start again from the stored one
addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
$("tiHere").onclick=()=>location.reload();
tabHello();

/* The picture has stopped: a browser can take the graphics away from a page (the driver restarts, or a phone needs the
   memory) and usually gives them back a moment later. Until then nothing can be drawn, so nothing runs either: the car
   drove on unseen, 188 m in 5 s, without a word (ported from White Isle Drive, 2 Jan 2027). Afterwards the pause menu
   waits for RESUME */
renderer.domElement.addEventListener("webglcontextlost",()=>{glLost=true;
  // what was on the graphics card is gone. three.js starts new records when it comes back, so it lets go of the old
  // ones here; each loss used to leave a clean-up listener, and the records behind it, on every shape and picture
  scene.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.geometry)o.geometry.dispose();
    for(const m of [].concat(o.material||[]))for(const t of matPictures(m))t.dispose()});
  if(state==="DRIVE")pauseOn();clearInput();audioOn(false);
  // the message itself takes the focus, not its button: a key held down for the car would press it
  show("glGone",true);try{$("ggCard").focus({preventScroll:true})}catch(e){}});
renderer.domElement.addEventListener("webglcontextrestored",()=>{
  // three.js sends the models, pictures and programs again by itself, but the reflections were drawn on the graphics
  // card and are gone: draw them again
  CAR_ENV.pm=CAR_ENV.rt=null;STUDIO_ENV.tex=null;
  if(CAR_ENV.tex){updateCarEnv(true);const tex=curCarEnv();for(const m of CAR_ENV.mats){m.envMap=tex;m.needsUpdate=true}}
  glLost=false;if(state==="EXIT")audioOn(true);
  // two frames on, the first picture has been drawn
  requestAnimationFrame(()=>requestAnimationFrame(()=>{if(!glLost)show("glGone",false)}))});
$("glRe").onclick=()=>location.reload();

/* ================================================================ CLOUD SAVE (optional sign-in)
   Guests play with the save in this browser, as always. SAVE MY PROGRESS signs in with Google and backs the save up to
   the player's own record in Firestore; signing in on another device brings it back. The browser copy stays: the game
   never waits for the network, keeps working offline, and backs up again when it can. When this device and the account
   both have progress that differs, the player picks which to keep; nothing is added together.
   Firebase identifies the project with the values below. They are public by design (anyone loading the page sees
   them); what protects each save is firestore.rules, which lets a signed-in player read and write only their own.
   Left empty, the game has no cloud save and says so. */
// Port Meridien's own Firebase project (set up on 21 Nov 2026, CLOUD_SETUP.md): cloud saves (Google sign-in and
// Firestore) and playing together (the Realtime Database, js/net.js). These values only identify the project; the
// rules in firestore.rules and database.rules.json protect the data. The policy at the top of index.html allows the
// project's sign-in frame (https://<authDomain>) and its database's addresses
const FIREBASE_CONFIG={apiKey:"AIzaSyDLil4gAN9cI9vBDzwbNdwQwIi2z7tgVTw",authDomain:"port-meridien-cc723.firebaseapp.com",projectId:"port-meridien-cc723",
  appId:"1:1089130569125:web:73917baf756cc7a9459c4c",databaseURL:"https://port-meridien-cc723-default-rtdb.asia-southeast1.firebasedatabase.app"};
// Google sign-in only accepts the sites listed in the project (Authentication, Authorized domains): elsewhere (a copy
// of the page, a preview) the game says where cloud saves work instead of offering a sign-in that would fail
const CLOUD_HOSTS=["joyeechuah.github.io"];
const FB_VER="10.12.2",CLOUD_KEY=CHAR2_CLOUD_META_KEY;
// Firebase's scripts: pinned version, each file checked against its hash (as three.js is), from cdnjs. Each is loaded
// once, whoever asks first (the cloud save or playing together): loaded twice, a script would set Firebase up again.
// A failed load is forgotten, so the next try fetches it again
const FB_SRI={"firebase-app-compat.js":"sha384-AQ3POAMqIhwS81FrUH95ekxqBZHeP5tG2JfEL3+7GuTtfRLWnrRh32UxwzM+//A9",
  "firebase-auth-compat.js":"sha384-TnlRYaR4JYz/lpaGuaiU61PjNberSA4vjLjtF+oRC/IkohkJqnWxw5EmDSOt1vA1",
  "firebase-firestore-compat.js":"sha384-qn4Jh88HhJA8dplNQyGjOh9OGI4izVhrfj/qIFgaKcdgOE06pXqIKGlsCILZcLAC",
  "firebase-database-compat.js":"sha384-1/m+A1jVWbD3yiK3/vtFvm1+LjK1WLpSoDY+Kaxppwn/yP9BVSgdHTNQVOjrzUO5"};
const FB_LOADS={};
function fbLoad(f){
  return FB_LOADS[f]||(FB_LOADS[f]=new Promise((res,rej)=>{const s=document.createElement("script");s.src="https://cdnjs.cloudflare.com/ajax/libs/firebase/"+FB_VER+"/"+f;
    s.integrity=FB_SRI[f];s.async=true;s.crossOrigin="anonymous";s.onload=res;
    s.onerror=()=>{delete FB_LOADS[f];s.remove();console.warn("Couldn't load "+s.src);rej(new Error("Couldn't load "+f))};document.head.appendChild(s)}));
}
// what isn't progress: settings (FLASHES, VIOLENCE and the pistol choice among them: two saves that differed only there
// used to ask which to keep), the car picked, a note about a contract under way, your needs (js/life.js). They're
// backed up too, but don't count as a difference worth asking about. Ghost laps stay on each device (they can pass
// Firestore's 1 MB limit)
const CL_PREFS=["outfit","nick","auto","assist","speedAssist","sound","music","gfx","cam","todMode","tod","steer","tilt","side","diff","cur","jobActive","ghost","ghostOn","needs","homeWait","flash","violence","armed"];
function clCanon(v){if(Array.isArray(v))return "["+v.map(clCanon).join(",")+"]";if(v&&typeof v==="object")return "{"+Object.keys(v).sort().map(k=>JSON.stringify(k)+":"+clCanon(v[k])).join(",")+"}";return JSON.stringify(v===undefined?null:v)}
function clHash(str){let h=0x811c9dc5;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,0x01000193)}return(h>>>0).toString(36)+":"+str.length}
// today's allowances in a save (who has had a gift, how many photos counted, the rerolls): a restore from the same account adds
// this device's to the account's (clApply), and then the save that loads isn't the account's, though it would count as
// backed up (clBoot); the merged claims never reached the account, and another device offered the same gift again
// (Codex's review)
function clClaims(sv){return clCanon([typeof giftClean==="function"?giftClean(sv.gift):sv.gift??null,typeof photoDayClean==="function"?photoDayClean(sv.photoDay):sv.photoDay??null,
  typeof wantsClean==="function"?[wantsClean(sv.wants).day,wantsClean(sv.wants).extra]:null])}
// (the save's number, gen, is this device's own: neither progress nor sent to the account)
// (the receipt of an appearance commit is this browser's own note, not progress: js/core.js commitChar2Appearance)
const clProg=sv=>{const o={};for(const k in sv)if(k!=="char2"&&k!=="home"&&k!=="work"&&k!=="gen"&&k!=="char2Receipt"&&k!=="lifeReceipt"&&!CL_PREFS.includes(k))o[k]=sv[k];
  delete o.postcards;if(sv.postcards?.length){const cards=postcardsClean(sv.postcards);if(cards.length)o.postcards=cards}
  delete o.traits;if(sv.traits){const t=traitsClean(sv.traits);if(t.ids.length||t.day>=0)o.traits=t}
  delete o.wants;const counts=sv.wants&&wantsClean(sv.wants).completed;if(counts&&Object.keys(counts).length)o.wants=counts;
  // aspiration steps paid count as progress, and none matches a save from before aspirations (js/progress.js)
  delete o.aspire;if(sv.aspire&&typeof aspireClean==="function"){const paid=aspireClean(sv.aspire).claimed;if(Object.keys(paid).length)o.aspire=paid}
  const extensions=typeof lifeComparison==="function"?lifeComparison(sv):null;
  if(extensions){
    for(const k of Object.keys(extensions))if(!lifeKnown.has(k))delete o[k];
    o.lifeExtensions=extensions;
  }
  if(typeof lifeOf==="function"&&lifeOf(sv)?.careers)delete o.careers;
  const layout=extensions?.home?null:homeProgress(sv.home);if(layout)o.home=layout;
  // (today's gifts, like today's photos, are a limit on the day, not progress)
  const skills=skillsClean(sv.skills);delete o.skills;delete o.photoDay;delete o.gift;
  if(Object.keys(SKILL_RATE).some(k=>skills[k]>0))o.skills=skills;
  const shifts=workClean(sv.work).completed;if(shifts)o.work={completed:shifts};
  // no friendships yet (js/life.js) is the same progress as a save from before they existed, so the new empty field
  // doesn't make two devices disagree
  if(o.rel&&typeof o.rel==="object"&&!Object.keys(o.rel).length)delete o.rel;
  // (nobody given a gift yet, the same: js/life.js)
  if(Array.isArray(o.gifted)&&!o.gifted.length)delete o.gifted;return clHash(clCanon(o))};
// The moving Auto clock travels with a backup, but cannot make a backup dirty.
// Keep the mode and fixed times in comparisons. Never change the stored payload.
const clPayload=(sv,compare=false)=>{
  const o=Object.assign({},typeof lifePack==="function"&&sv===save?lifePack(sv):sv);
  delete o.ghost;delete o.gen;delete o.char2Receipt;delete o.lifeReceipt;
  if(compare&&o.todMode===0)delete o.tod;
  return o;
};
// a save with nothing earned yet (the starting credits and cars, no records, landmarks, contracts, cups or customisation)
function clFresh(sv){if(!sv)return true;if(typeof lifeComparison==="function"&&lifeComparison(sv))return false;const e=o=>!o||!Object.keys(o).length;
  // Even an otherwise fresh save can carry another account's appearance.
  if(Object.prototype.hasOwnProperty.call(sv,"char2"))return false;
  if(sv.postcards?.length&&postcardsClean(sv.postcards).length)return false;
  // (an aspiration step paid is progress, even with the credits spent back to the start: js/progress.js; and so is
  // anyone ever given a gift, as the progress check has it)
  if(sv.traits){const t=traitsClean(sv.traits);if(t.ids.length||t.day>=0)return false}
  if(typeof giftedClean==="function"&&giftedClean(sv.gifted).length)return false;
  if(sv.aspire&&typeof aspireClean==="function"&&Object.keys(aspireClean(sv.aspire).claimed).length)return false;
  const skills=skillsClean(sv.skills);if(Object.keys(SKILL_RATE).some(k=>skills[k]>0))return false;
  return !(sv.wants&&Object.keys(wantsClean(sv.wants).completed).length)&&!homeProgress(sv.home)&&!workClean(sv.work).completed&&(sv.xp||0)===0&&sv.cr===120000&&Array.isArray(sv.owned)&&sv.owned.join()===STARTERS.join()&&e(sv.paint)&&e(sv.rec)&&e(sv.found)&&e(sv.radar)&&e(sv.champ)&&e(sv.mods)&&e(sv.rel)&&!sv.passBonus&&
    (!sv.jobs||!Object.values(sv.jobs).some(v=>typeof v==="number"?v>0:!e(v)))}
function clSummary(sv){const champ=sv.champ||{};return{cr:sv.cr||0,cars:(sv.owned||[]).length,lvl:lvlOf(sv.xp||0),found:foundCount(sv.found||{}),
  cups:Object.values(champ).filter(c=>c&&c.won).length,mods:Object.keys(sv.mods||{}).length}}
// The release gate is deliberately independent of the Wardrobe. No URL or account override.
const CL_PROTECTED_PUBLISH = false;
function clVersion(doc){
  if(!doc)return "absent";
  const at=doc.at;
  return doc.rev+"@"+(typeof at==="number"?at:at?.seconds+"."+at?.nanoseconds);
}
function clTransaction(db,ref,data,expected,protect,current){
  return db.runTransaction(async t=>{
    const snapshot=await t.get(ref),doc=snapshot.exists?snapshot.data():null;
    if(!current())return {ok:false,stale:true};
    if(clVersion(doc)!==expected)return {ok:false,doc};
    if(!protect&&doc&&("char2Guard" in doc||"char2WriterRev" in doc))return {ok:false,doc};
    const rev=doc?doc.rev+1:1;
    if(doc&&("life2Guard" in doc||"life2WriterRev" in doc)&&data.life2Guard!==1)return {ok:false,doc};
    if(("life2Guard" in data||"life2WriterRev" in data)&&(data.life2Guard!==1||data.life2WriterRev!==rev))return {ok:false,stale:true};
    const proof=protect?{char2Guard:1,char2WriterRev:rev}:{};
    t.set(ref,{...data,...proof,rev,at:window.firebase.firestore.FieldValue.serverTimestamp()});
    return {ok:true,rev};
  });
}
function clAdapter(){if(window.__cloudAdapter)return window.__cloudAdapter;
  if(!FIREBASE_CONFIG.apiKey||!FIREBASE_CONFIG.projectId||!CLOUD_HOSTS.includes(location.hostname)||window.__cloudOff)return null;return fbAdapter()}
// Firebase (Google sign-in and Firestore), loaded only when cloud save is used: guests never download it
function fbAdapter(){
  let auth=null,db=null,ready=null;
  // pinned version, each file checked against its hash (as three.js is): about 510 KB, fetched on first use. From cdnjs,
  // like three.js. The page's security policy (the meta tag at the top) must allow every host Firebase uses: cdnjs and
  // apis.google.com (scripts), the sign-in frame on the authDomain, and the Auth and Firestore addresses (connect-src).
  // Google's own sign-in page opens in its own window, under its own policy, so it needs nothing here.
  // It once allowed none of them, and sign-in said "Couldn't reach the sign-in service" on every device.
  const load=f=>fbLoad(f).catch(()=>{throw new Error("Couldn't load Google sign-in. Try again.")});
  const usr=u=>u?{uid:u.uid,name:u.displayName||"",email:u.email||""}:null;
  return{
    loaded:false,
    init(){if(ready)return ready;const me=this;
      return ready=load("firebase-app-compat.js").then(()=>Promise.all([load("firebase-auth-compat.js"),load("firebase-firestore-compat.js")])).then(()=>{
        // the default app: playing together runs in a Firebase app of its own ("play"), which may exist already
        const fb=window.firebase,app=fb.apps.some(a=>a.name==="[DEFAULT]")?fb.app():fb.initializeApp(FIREBASE_CONFIG);auth=app.auth();db=app.firestore();me.loaded=true;
        return new Promise(r=>{const off=auth.onAuthStateChanged(u=>{off();r(usr(u))})})}).catch(e=>{ready=null;throw e})},
    // Google's sign-in window, opened straight from the button press (the panel loads the service first, so nothing
    // waits in between and the browser allows the window). Sign-in by redirect isn't used: on a site other than
    // Firebase's own, today's browsers block the storage it needs
    signIn(){const pv=new window.firebase.auth.GoogleAuthProvider();pv.setCustomParameters({prompt:"select_account"});
      return auth.signInWithPopup(pv).then(r=>usr(r.user))},
    signOut(){return auth.signOut()},
    get(uid){return db.collection("saves").doc(uid).get({source:"server"}).then(d=>d.exists?d.data():null)},
    put(uid,data,rev,expected,protect,current){
      return clTransaction(db,db.collection("saves").doc(uid),data,expected,protect,
        ()=>auth.currentUser?.uid===uid&&current());
    }
  }}
const clErr=e=>{const c=e&&e.code||"";if(c==="auth/popup-closed-by-user"||c==="auth/user-cancelled")return "Sign-in was cancelled.";
  if(c==="auth/popup-blocked")return "The browser blocked Google's sign-in window. Allow pop-ups for this site and try again.";
  if(c==="auth/web-storage-unsupported")return "This browser's settings block the storage Google sign-in needs. Allow site data for this site (or turn off strict tracking protection) and try again.";
  if(c==="auth/unauthorized-domain")return "Sign-in isn't allowed on this copy of the game. It works on the GitHub Pages version.";
  if(clOff(e))return "You're offline. Your progress is safe on this device and will back up when you're connected.";
  return(e&&e.message)||"Something went wrong."};
// offline, or the service can't be reached: worth waiting and trying again (anything else is a problem to show)
const clOff=e=>!navigator.onLine||["unavailable","auth/network-request-failed","deadline-exceeded"].includes(e&&e.code);
const clAt=d=>d&&d.at?(typeof d.at==="number"?d.at:d.at.toMillis?d.at.toMillis():0):0;
function clAgo(t){if(!t)return "never";const s=(Date.now()-t)/1000;if(s<60)return "just now";if(s<3600)return Math.floor(s/60)+" min ago";if(s<86400)return Math.floor(s/3600)+" h ago";
  return new Date(t).toLocaleDateString()}
function clLoadMeta(holdWrites=false){let m=null;try{m=JSON.parse(localStorage.getItem(CLOUD_KEY)||"null")}catch(e){}
  // owner: the id of the account this device's progress last went to or came from. It stays after signing out, so
  // another account signing in here is asked before that progress goes to it. Only the id: no name or email of a
  // signed-out account is kept on the device (older saves stored the name; it's dropped here)
  // disk: the progress this browser held as the last backup went up (clDisk)
  // diskGen: the number of the save stored here then (js/core.js saveWrite); disk, for a save from before the numbers
  const o=Object.assign({uid:null,name:"",email:"",rev:0,prog:"",disk:"",diskGen:0,full:"",needs:"",at:0,rehash:false,owner:null,ownerName:""},m&&typeof m==="object"?m:{});
  if(o.uid&&!Object.prototype.hasOwnProperty.call(m||{},"owner"))o.owner=o.uid;
  // the save's own record can be ahead of this one, which is written last (lifeOwner, js/core.js)
  const behind=typeof lifeDiskOwner==="string"&&lifeDiskOwner!=="guest"&&!lifeBlocked&&o.owner!==lifeDiskOwner;
  if(behind)o.owner=lifeDiskOwner;
  // Migrate even when the remembered session has expired or Firebase is offline.
  if(o.name||o.email||o.ownerName||behind){
    o.name="";o.email="";o.ownerName="";
    if(!holdWrites)try{localStorage.setItem(CLOUD_KEY,JSON.stringify(o))}catch(e){}
  }
  return o}
function clSaveMeta(){if(tabIdle||CL.transferBlocked)return false;try{localStorage.setItem(CLOUD_KEY,JSON.stringify(CL.meta));return true}catch(e){return false}}
CL={meta:clLoadMeta(char2TransferBlocked || damagedSave !== null),ad:null,user:null,transferBlocked:char2TransferBlocked,st:"guest",msg:"",busy:false,timer:0,pick:null,lastPut:0,other:false,mustRead:false,signingOut:null,holdGhosts:false,deferredDoc:null,nonDestructive:false,retryFull:false,reqSeq:0,inFlight:0,protectSeq:0};
const clOwn=()=>{
  if(typeof lifeAdopt==="function")try{lifeAdopt(CL.user.uid)}catch{lifeRefuse();CL.mustRead=true;throw Error("Could not preserve this device’s save")}
  CL.meta.owner=CL.user.uid;CL.other=false};
// the appearance this owner last committed in this browser comes back now, before anything shows it (js/core.js)
if(damagedSave===null)char2MirrorRecover();
// state: guest | connecting | synced | pending | offline | signedout (session ended) | conflict | error
// a backup a few seconds after a change, and at most every 30 s (the free Firebase plan allows 20,000 writes a day)
// Later changes don't push a backup already waiting further back (steady progress would otherwise postpone it for good)
// (with the device's clock put back an hour, the next one waited that hour too)
function clChanged(){if(!CL.user||CL.st==="conflict"||CL.timer)return;
  const session=CL.session;
  CL.timer=setTimeout(()=>{if(CL.session===session)clSync()},Math.max(4000,(window.__cloudGap!==undefined?window.__cloudGap:30000)-Math.max(0,Date.now()-CL.lastPut)))}
function clSet(st,msg){CL.st=st;CL.msg=msg||"";clRender();saveMark();
  if(st==="synced"&&typeof lastGoodRefresh==="function")lastGoodRefresh()}
function clRetry(){
  if(CL.st!=="offline"&&CL.st!=="pending")return;
  if(CL.user)clSync();
  else if(CL.ad&&CL.meta.uid)clConnect(false);
}
function clBoot(){
  CL.ad=clAdapter();
  if(CL.transferBlocked){clRecoveryShow();return}
  // straight after a restore from the account: the save as this game reads it is the version now in step
  // (unless today's allowances differ from the account's, or the restore didn't note them: then it goes up once)
  if(typeof lastGoodStart==="function")lastGoodStart();
  if(CL.meta.rehash&&(typeof damagedSave==="undefined"||damagedSave===null)){const got=CL.meta.claims;delete CL.meta.claims;CL.meta.rehash=false;CL.meta.prog=clProg(save);CL.meta.diskGen=SAVE.gen;CL.meta.disk=SAVE.gen?"":CL.meta.prog;
    CL.meta.full=typeof got==="string"&&got===clClaims(save)?clHash(clCanon(clPayload(save,true))):"";CL.meta.needs=needsKey(save);clSaveMeta()}
  if(CL.meta.uid&&CL.ad)clConnect(false);else clRender();
  addEventListener("online",clRetry);
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&CL.user)clSync()});
  setInterval(clRetry,60000);
}
function clStartScreen(go){const b=$("lcloud");show("lcloud",!!CL.ad&&!CL.meta.uid);b.onclick=go;
  if(CL.meta.uid)$("lstart").textContent="PLAY";clRender()}
// connecting: loads the service and finds who is signed in on this device (Firebase remembers it)
const clAccountError=e=>clSet(clOff(e)?"offline":"error",clErr(e));
// Cloud replies only belong to the session that started them.
function clForUser(user,run){
  const current=()=>{if(!tabIdle&&CL.user===user)return run()};
  return CL.signingOut?CL.signingOut.then(current):current();
}
/** @param {any} [answer] */
function clReadAccount(answer=null){
  const user=CL.user,session=CL.session,current=clPin(),seq=(CL.reqSeq=(CL.reqSeq||0)+1);
  CL.inFlight=(CL.inFlight||0)+1;CL.mustRead=true;
  if(CL.holdGhosts)CL.protectSeq=Math.max(CL.protectSeq||0,seq);
  const accept=fn=>clForUser(user,()=>{
    if(CL.session!==session)return;
    CL.inFlight=Math.max(0,CL.inFlight-1);
    if(seq===CL.reqSeq)return fn();
  });
  return CL.ad.get(user.uid).then(doc=>accept(()=>{
    if(!current()){
      if(!answer&&!CL.holdGhosts)return clReadAccount({});
      if(CL.holdGhosts){CL.deferredDoc=doc;clSet("pending");return}
      clSet("pending");clChanged();return;
    }
    const p=answer?.pick;
    const choice=p&&p.current?.()&&clVersion(doc)===clVersion(p.doc)?answer.choice:{};
    const prot=!CL.holdGhosts&&seq<=(CL.protectSeq||0);
    if(prot)CL.nonDestructive=true;
    try{return clReconcile(doc,choice)}finally{if(prot)CL.nonDestructive=false}
  }),e=>accept(()=>{throw e}));
}
function clConnect(interactive,readyHint=false){
  if(CL.transferBlocked)return Promise.resolve();
  if(!CL.ad){clSet("error");return Promise.resolve()}
  clSet("connecting");
  const session=CL.session={};
  const who=interactive&&CL.ad.loaded?CL.ad.signIn():CL.ad.init().then(u=>u||(interactive?CL.ad.signIn():null));
  return who.then(u=>{
    if(tabIdle||CL.session!==session)return;
    if(!u){
      const status=CL.meta.uid?"signedout":"guest";
      clSet(status,readyHint?"Ready: tap SIGN IN WITH GOOGLE.":CL.meta.uid?"You're signed out. Sign in again to keep backing up; your progress is safe on this device.":"");
      return;
    }
    CL.user=u;CL.other=!!(CL.meta.owner&&CL.meta.owner!==u.uid);
    if(CL.meta.uid&&CL.meta.uid!==u.uid||CL.other){CL.meta.rev=0;CL.meta.prog="";CL.meta.full="";CL.meta.needs="";CL.meta.at=0}
    CL.meta.uid=u.uid;if(typeof damagedSave==="undefined"||damagedSave===null)clSaveMeta();
    return clReadAccount()}).catch(e=>{if(CL.session===session&&!tabIdle)clAccountError(e)})}
/** @param {any} [choice] */
function clReconcile(doc,choice={}){
  if(CL.transferBlocked)return;
  if(CL.holdGhosts){CL.deferredDoc=doc;if(CL.st==="connecting")CL.st="pending";clRender();return}
  const preserveGhosts=CL.nonDestructive||CL.retryFull,clSave=()=>preserveGhosts&&typeof persistFull==="function"?persistFull():persist();
  let cloud=null;try{cloud=doc&&typeof doc.save==="string"?JSON.parse(doc.save):null}catch(e){cloud=null}
  // An existing document with an unreadable payload may still contain recoverable progress.
  // Retry by reading it again before either copy can be replaced.
  CL.mustRead=!!doc&&(!cloud||!Array.isArray(cloud.owned)||!Number.isFinite(cloud.cr));
  if(CL.mustRead){clSet("error","Your account backup could not be read. Your progress is still on this device.");return}
  if(typeof lifeRead==="function"){
    try{
      lifeRequire(!lifeBlocked || (typeof damagedSave!=="undefined" && damagedSave!==null));
      const ext=cloud&&lifeRead(cloud);
      if(doc&&("life2Guard" in doc||"life2WriterRev" in doc))
        lifeRequire(ext&&doc.life2Guard===1&&Number.isSafeInteger(doc.rev)&&doc.rev>0&&doc.life2WriterRev===doc.rev);
    }
    catch{CL.mustRead=true;clSet("error","Unrecognized save data. Both copies have been kept.");return}
  }
  if(CL.pick){CL.pick=null;show("cloudPick",false)}
  CL.observed=doc;
  const foreign=CL.other||!!(CL.meta?.owner&&CL.user&&CL.meta.owner!==CL.user.uid);
  const protectedBackup=!!doc&&("char2Guard" in doc||"char2WriterRev" in doc);
  const hasLook=protectedBackup||"char2" in save||!!cloud&&"char2" in cloud;
  if(protectedBackup&&(doc.char2Guard!==1||doc.char2WriterRev!==doc.rev||!Number.isSafeInteger(doc.rev)||doc.rev<1)||
      hasLook&&cloud&&clAppearancePair(cloud,protectedBackup).kind==="invalid"){
    if(CL.pick){CL.pick=null;show("cloudPick",false)}
    CL.mustRead=true;
    clSet("error","A saved appearance could not be read. Both saves are being kept.");return
  }
  if(typeof damagedSave!=="undefined"&&damagedSave!==null)
    return recoveryOfferCloud(doc,cloud,choice.recover);
  if(foreign&&(cloud||!clFresh(save))){
    CL.other=true;
    if(!choice.transfer)return clAsk(doc,cloud,"transfer");
    if(choice.transfer==="acc"){
      if(!cloud&&!hasLook)return clStartNew(doc);
      if(!hasLook)return clApply(doc,cloud);
      const target=cloud||clNewProgress();
      return clApply(doc||{rev:0},target,{pair:clAppearancePair(target),game:"acc"});
    }
    if(hasLook){
      // Transferring progress and the look is one decision. A legacy device cannot erase a stored look.
      const pair=clAppearancePair("char2" in save||!cloud?save:cloud);
      return clApply(doc||{rev:0},cloud||save,{pair,game:"dev",upload:true});
    }
    // the account's own daily limits stay, whichever progress it takes (with equal progress, below)
    if(!cloud||clProg(save)!==clProg(cloud)){if(cloud&&clUsedToday(save,cloud,true))clSave();return clUpload(doc?.rev||0)}
  }
  if(!doc){
    if(hasLook&&CL.user&&(CL.meta.owner!==CL.user.uid||!clHasMirror(clAppearancePair(save))))
      return clApply({rev:0},save,{pair:clAppearancePair(save),game:"dev",upload:true});
    return clUpload(0)
  }
  const L=clProg(save),C=clProg(cloud),rev=doc.rev||0;
  // A server read can also acknowledge a write whose response was lost. Do not acknowledge later edits.
  if(CL.sent&&CL.sent.uid===CL.user.uid&&CL.sent.rev===rev&&CL.sent.save===doc.save){
    // The read confirms this revision's server time too. Keeping the previous version would
    // turn local edits made during the upload into a false conflict with our own write.
    CL.meta.rev=rev;CL.meta.version=clVersion(doc);CL.meta.prog=C;CL.sent=null;
  }
  // A reused revision is a remote change too. Immediately after acknowledgement the server
  // timestamp may not be available yet, so check the gameplay we just sent in that case.
  const sameVersion=CL.meta.rev===rev&&(CL.meta.version?CL.meta.version===clVersion(doc):
    !CL.meta.full||!CL.meta.prog||CL.meta.prog===C);
  // Never let a cached progress hash suppress a restore of missing extension data.
  // (compared as lifeComparison sees them: an incoming Hygiene alone is a need for clNeeds, not missing data)
  const missing=typeof lifeComparison==="function"&&!!lifeComparison(cloud)&&!lifeComparison(save);
  const equal=!missing&&(L===C||(sameVersion&&CL.meta.prog===L&&!CL.meta.pendingPair));
  if(hasLook){
    const decision=clAccountAppearanceDecision(cloud,protectedBackup);
    if(decision==="recovery"){CL.mustRead=true;clSet("error","Both appearances are being kept. Check your saved look.");return}
    const pending=CL.meta.pendingPair;
    const resume=pending&&pending.version===clVersion(doc)&&pending.gen===SAVE.gen&&pending.owner===CL.user.uid&&
      pending.id===/** @type {any} */ (save).char2Receipt?.id;
    const game=choice.game||(resume||equal?"dev":clProgressChoice(L,rev,sameVersion));
    if(!game)return clAsk(doc,cloud,"game");
    const look=choice.look||(resume?"dev":decision==="choice"?null:decision==="account"?"acc":"dev");
    if(!look)return clAsk(doc,cloud,"look",game);
    const pair=clAppearancePair(look==="acc"?cloud:save);
    const different=decision!=="same";
    const upload=game==="dev"&&L!==C||different&&look==="dev";
    if(game==="acc"||different&&look==="acc"||CL.meta.owner!==CL.user.uid||
        !resume&&(!clHasMirror(pair)||choice.look||choice.game)){
      return clApply(doc,cloud,{pair,game,upload});
    }
    if(upload||resume)return clUpload(rev);
    if(!clConfirmPair(pair,rev,protectedBackup))return clStorageError();
    if(clCanon(clPayload(save,true))===clCanon(clPayload(cloud,true))){
      CL.meta.full=clHash(clCanon(clPayload(cloud,true)));CL.meta.diskGen=SAVE.gen;
      delete CL.meta.pendingPair;
    }
  }
  // the same progress, or neither side moved on since this device last synced: in step (settings are sent if changed)
  if(equal){const other=CL.other;let diskBlocked=false;const put=()=>{const r=clSave();if(preserveGhosts&&!r)diskBlocked=true};
    if(doc.at)CL.meta.version=clVersion(doc);
    CL.meta.rev=rev;CL.meta.prog=L;CL.meta.at=clAt(doc)||CL.meta.at;clOwn();save.photoDay=photoDayClean(save.photoDay);
    // wants taken from the account give way at once if they can't be done (a head chef's promotion want), before saving
    if(L===C&&cloud.wants&&wantsSync(cloud.wants)){wantsTidy();put()}
    // today's gifts: everyone who's had one on either device of the same account (js/core.js giftSync)
    if(save.gift||cloud.gift){const g=giftSync(save.gift,cloud.gift,other);if(JSON.stringify(g)!==JSON.stringify(save.gift)){save.gift=g;put()}}
    // the day's photos: the higher count for the same account; when this device's save was another account's, this
    // account's own count (the other's five used went over to an account that had used none)
    const day=photoDayClean(cloud.photoDay);
    if(other?day.day!==save.photoDay.day||day.count!==save.photoDay.count:day.day>save.photoDay.day||day.day===save.photoDay.day&&day.count>save.photoDay.count){save.photoDay=day;put()}
    const rWork=clWork(cloud,preserveGhosts),rNeeds=clNeeds(cloud,preserveGhosts);
    if(preserveGhosts&&(rWork===0||rNeeds===0))diskBlocked=true;
    // A protected merge may already have changed memory when storage rejected it. Retry that whole save before upload.
    if(CL.retryFull&&!diskBlocked)put();
    CL.retryFull=diskBlocked;
    if(diskBlocked){CL.meta.rev=-1;clSaveMeta();clSet("pending");return Promise.resolve()}
    clSaveMeta();return clUpload(rev,true)}
  const game=choice.game||clProgressChoice(L,rev,sameVersion);
  if(!game)return clAsk(doc,cloud,"game");
  if(game==="acc")return clApply(doc,cloud);
  if(cloud&&clUsedToday(save,cloud,CL.other))clSave();
  return clUpload(rev);
}
// what the account has used up today (gifts, paid photos, rerolls) stays used when this device's progress is kept instead
// of its own: that choice gave all of them back (Codex's audit). Another account's limits don't come along (other). True
// if anything in sv changed
function clUsedToday(sv,dropped,other){
  let changed=false;const set=(k,v)=>{if(JSON.stringify(v)!==JSON.stringify(sv[k])){sv[k]=v;changed=true}};
  if(sv.gift||dropped.gift)set("gift",giftSync(sv.gift,dropped.gift,other));
  const a=photoDayClean(dropped.photoDay),b=photoDayClean(sv.photoDay);
  if(other||a.day>b.day||a.day===b.day&&a.count>b.count)set("photoDay",a);
  if(sv.wants||dropped.wants)set("wants",wantsUsed(sv.wants,dropped.wants,other));
  return changed;
}
function clProgressChoice(L,rev,sameVersion=CL.meta.rev===rev){
  if(clFresh(save))return "acc";                                      // a new device: bring the account's progress here
  // this device's save is as it was when it last synced: what went up then, or the older save this browser still held
  // because it wouldn't store that one (js/core.js persist). Then the account's copy is the newer, even at the same
  // revision: sending this device's up would undo progress that's on no device's storage. Which save is stored is
  // told by its number (js/core.js saveWrite), not its contents: loading tidies a save (saveTrim), and a newer save can
  // come back to an earlier state. A save from before the numbers is compared as stored. Both only while this
  // session's save is the one stored: unchanged since it was loaded (js/main.js), or with its last write gone in
  const m=CL.meta,atBootProgress=L===SAVE.bootProg;
  let still=!!m.prog&&m.prog===L,unsure=false;
  if(m.prog&&!still&&(atBootProgress||SAVE.ok)){
    // A checkpoint before the account read can advance the number without advancing progress.
    const gen=atBootProgress&&!CL.lastPut&&m.diskGen!==SAVE.gen?SAVE.bootGen:SAVE.gen;
    if(m.diskGen>0&&gen>0){still=gen===m.diskGen;unsure=gen<m.diskGen}
    else if(m.diskGen>0)unsure=true;                                                 // a numbered save noted, none here
    else if(m.disk&&!gen)still=m.disk===clBootDisk();
  }
  if(unsure)return null;
  if(sameVersion&&m.prog&&!still)return "dev";
  if(m.rev&&still)return "acc";
  return null;
}
function clAsk(doc,cloud,stage,game=null){
  CL.mustRead=true;
  CL.pick={doc,cloud,stage,game,current:clPin()};
  clSet("conflict",stage==="look"?"Choose which saved look to keep.":"Choose which progress to keep.");
  clPickShow();
}
function clStorageError(){
  CL.mustRead=true;
  clSet("error","Cloud save found. Browser storage is unavailable. Free space and try Back up now.");
}
function clHasMirror(pair){
  try{
    const m=char2MirrorRead(CL.user.uid);
    return m.state==="ok"&&!m.m.pending&&m.m.outfit===pair.outfit&&clCanon(m.m.char2)===clCanon(pair.char2);
  }catch{return false}
}
// Evidence belongs to the exact committed pair. Write owner metadata first, including on a read-only adoption.
function clConfirmPair(pair,rev,protectedBackup){
  try{
    const uid=CL.user.uid,key=CHAR2_MIRROR_PREFIX+uid;
    if(tabIdle||CL.other||CL.meta.owner!==uid||!clHasMirror(pair)||!clSaveMeta())return false;
    const mirror=char2MirrorRead(uid);
    if(mirror.state!=="ok")return false;
    const m=mirror.m,cloudBase={rev,mirrorRev:m.rev,char2:pair.char2,outfit:pair.outfit,protected:protectedBackup};
    if(clCanon(m.cloudBase)!==clCanon(cloudBase))localStorage.setItem(key,JSON.stringify({...m,cloudBase}));
    return true;
  }catch{return false}
}
// A closure pins both durable bytes and in-memory choices without storing account data outside this session.
function clPin(){
  const user=CL.user,session=CL.session,gen=SAVE.gen,owner=CL.meta.owner,uid=user.uid;
  const snapshot=()=>[localStorage.getItem(SAVE_KEY),localStorage.getItem(CHAR2_MIRROR_PREFIX+uid),
    localStorage.getItem(CHAR2_MIRROR_PREFIX+(owner||"guest")),localStorage.getItem(CLOUD_KEY)];
  let bytes;
  try{bytes=snapshot()}catch{}
  return ()=>{
    if(tabIdle||CL.user!==user||CL.session!==session||CL.signingOut||CL.transferBlocked||
        gen!==SAVE.gen||owner!==CL.meta.owner||user.uid!==uid)return false;
    try{return bytes&&snapshot().every((v,i)=>bytes[i]===v)}catch{return !bytes}
  };
}
// Compare complete pairs, retaining the original JSON data for any eventual durable adoption.
function clAppearancePair(sv,protectedBackup=false){
  const outfit=sv.outfit===undefined&&!protectedBackup?OUTFITS[0].id:sv.outfit;
  const char2=Object.prototype.hasOwnProperty.call(sv,"char2")?sv.char2:undefined;
  if(!OUTFITS.some(o=>o.id===outfit))return {kind:"invalid",outfit,char2};
  if(char2===undefined)return {kind:protectedBackup?"invalid":"legacy",outfit,char2:null};
  if(char2StorageJSON(char2)===null)return {kind:"invalid",outfit,char2};
  if(char2.v!==1)return {kind:"opaque",outfit,char2};
  const supported=char2Complete(char2);
  if(supported&&clCanon(supported)===clCanon(char2))return {kind:"supported",outfit,char2};
  // Pre-guard clients retained partial recipes. Keep the bytes, but never render missing slots in the chooser.
  if(!protectedBackup&&clCanon(char2Clean(char2))===clCanon(char2))return {kind:"opaque",outfit,char2};
  const opaqueV1=char2Id(char2.body)&&char2Id(char2.shirt)&&char2Object(char2.outfit)&&char2Object(char2.colors)&&
    CHAR2_SLOTS.every(slot=>char2Id(char2.outfit[slot])&&char2Id(char2.colors[slot]));
  return {kind:opaqueV1?"opaque":"invalid",outfit,char2};
}
function clResolveAppearance(local,account,baseline,fresh=false){
  if(local.kind==="invalid"||account.kind==="invalid")return "recovery";
  const same=(a,b)=>a.outfit===b.outfit&&clCanon(a.char2)===clCanon(b.char2);
  if(same(local,account))return "same";
  // Old backup writers omit char2. A different legacy outfit does not authorize a split pair or a reset.
  if(account.kind==="legacy"&&local.kind!=="legacy")return local.outfit===account.outfit?"local":"choice";
  if(fresh&&local.kind==="legacy"&&!baseline)return "account";
  if(!baseline||baseline.kind==="invalid")return "choice";
  if(same(local,baseline))return "account";
  if(same(account,baseline))return "local";
  return "choice";
}
function clAccountAppearanceDecision(cloud,protectedBackup){
  const local=clAppearancePair(save),account=clAppearancePair(cloud,protectedBackup);
  let baseline=null;
  const owner=CL.user?.uid;
  if(owner&&owner===CL.meta.owner&&!CL.other){
    try{
      const mirror=char2MirrorRead(owner);
      const base=/** @type {any} */ (mirror.state==="ok"?mirror.m.cloudBase:null);
      if(base&&Number.isSafeInteger(base.rev)&&base.rev>0&&Number.isSafeInteger(base.mirrorRev)&&base.mirrorRev>=0&&
          OUTFITS.some(o=>o.id===base.outfit)&&Object.prototype.hasOwnProperty.call(base,"char2")){
        const pair=clAppearancePair(base.char2===null?{outfit:base.outfit}:base);
        if(pair.kind!=="invalid")baseline=pair;
      }
    }catch(e){}
  }
  const fresh=local.kind==="legacy"&&!CL.meta.owner&&!SAVE.bootGen&&
    local.outfit===OUTFITS[0].id&&clFresh(save);
  return clResolveAppearance(local,account,baseline,fresh);
}

// With the same completed shifts, the cooldown can only have counted down on either device.
function clWork(cloud,preserveGhosts=false){
  const remote=workClean(cloud.work);
  if(remote.completed===save.work.completed&&remote.cool<WORK.cool){
    WORK.cool=remote.cool;save.work=remote;
    return preserveGhosts&&typeof persistFull==="function"?persistFull():persist();
  }
  return 2;
}
// Your needs (js/life.js) aren't progress, so two saves that differ only there are in step. Whose go up with the next
// backup? The account's, if this device hasn't changed its own since it last synced (it would only be sending old
// ones back over newer ones from another device): they become this device's. Otherwise this device's are the newer.
// One whole set or the other, never the higher of each; a save from before needs has the starting values
function clNeeds(cloud,preserveGhosts=false){
  needsCommit();   // bench and speed rewards can be newer than the last local checkpoint
  // the party's wait first, whichever needs are kept (js/life.js partyWaitMerge), and kept through them
  const before=needsKey(save),at0=homeUntil.partyAt;if(typeof partyWaitMerge==="function"){partyWaitMerge(cloud.homeWait);needsCommit()}
  const party=homeUntil.party-NS.t,partyAt=homeUntil.partyAt;
  const here=needsKey(save),there=needsKey(cloud),clSave=()=>preserveGhosts&&typeof persistFull==="function"?persistFull():persist();
  let res=2;
  if(here!==there&&(!CL.meta.needs||CL.meta.needs===before)){needsLoad(needsOfSave(cloud));homeWaitLoad(cloud.homeWait);homeUntil.party=NS.t+party;homeUntil.partyAt=partyAt;needsCommit();res=clSave();if(state==="GARAGE")restSync()}
  // (a newer party's stamp is saved here too, with nothing else changed: it isn't in the needs' key, and a reload used
  // to lose it, so an older party could win the next comparison)
  else if(here!==before||homeUntil.partyAt!==at0)res=clSave();
  if(state==="GARAGE"&&typeof partyButton==="function"&&save.rel)partyButton();
  if(!(preserveGhosts&&res===0)&&needsKey(save)===there)CL.meta.needs=there;
  return res}
// the account's save becomes this device's (its ghost laps stay), and the game starts again from it
// From here until the page reloads, this tab neither saves nor backs up: the progress still in memory would otherwise
// go back over the restored save (on leaving the page) and up to the account
/** @param {any} [selection] */
function clApply(doc,cloud,selection=null){
  if(CL.transferBlocked)return;
  const localGame=selection?.game==="dev";
  let carry=null;
  if(typeof lifeOf==="function"){
    try{lifeRequire(!lifeBlocked);carry=lifeOf(localGame?save:cloud)}
    catch{CL.mustRead=true;clSet("error","Unrecognized save data. Both copies have been kept.");return}
  }
  const lost=[],sv=localGame?{...save}:Object.assign({},cloud,{home:carry?.home||homeClean(cloud.home,lost),ghost:save.ghost||{}});
  if(carry)Object.assign(sv,lifePack(sv,carry));
  delete sv.char2Receipt;delete sv.lifeReceipt;
  if(selection){
    sv.outfit=selection.pair.outfit;
    if(selection.pair.char2===null)delete sv.char2;
    else sv.char2=selection.pair.char2;
  }
  // (an old back-row piece with no room is paid back: see homeClean)
  if(lost.length)sv.cr=(Number.isFinite(sv.cr)?sv.cr:0)+homeRefund(lost);
  // the day's photos counted on this device stay counted when the same account's save, with an older count, is restored
  // over it (that reopened the five a day); another account's save keeps its own
  if(CL.other&&localGame)sv.photoDay=photoDayClean(cloud.photoDay);
  if(!CL.other){const a=photoDayClean(localGame?cloud.photoDay:save.photoDay),b=photoDayClean(sv.photoDay);if(a.day>b.day||a.day===b.day&&a.count>b.count)sv.photoDay=a}
  if(save.gift||cloud.gift)sv.gift=giftSync(save.gift,cloud.gift,CL.other);
  // and the day's rerolls, as the photos above
  if(typeof wantsUsed==="function"&&(save.wants||cloud.wants)&&(localGame||!CL.other))sv.wants=wantsUsed(sv.wants,(localGame?cloud:save).wants,CL.other);
  // the same account's party wait: for the same party, the shorter of the two (a restore brought back the longer, which
  // sync would have kept short: Codex's audit); a newer party's, its own; an older one's, this device's
  if(!localGame&&!CL.other&&typeof homeUntil!=="undefined"){const w=cloud.homeWait&&typeof cloud.homeWait==="object"?cloud.homeWait:{},
      at=Number.isSafeInteger(w.partyAt)&&w.partyAt>0?w.partyAt:0,there=Number.isFinite(w.party)?Math.max(0,Math.ceil(w.party)):0,
      left=Math.max(0,Math.ceil(homeUntil.party-NS.t)),wait=Math.min(180,at>homeUntil.partyAt||!at&&!homeUntil.partyAt?there:at===homeUntil.partyAt?Math.min(left,there):left),
      hw=Object.assign({},w),stamp=Math.max(at,homeUntil.partyAt);
    delete hw.party;delete hw.partyAt;if(wait)hw.party=wait;if(stamp)hw.partyAt=stamp;sv.homeWait=hw}
  // the same account's kitchen cooldown, with the same shifts done: the shorter, as sync keeps it (clWork). It only counts
  // down, on either device; a restore brought back the longer (5 s left became 90 s: Codex's review)
  if(!localGame&&!CL.other&&typeof WORK!=="undefined"&&save.work){const w=cloud.work;
    if(w&&typeof w==="object"&&!Array.isArray(w)&&w.v===1&&Number.isFinite(w.completed)&&Math.min(9999,Math.floor(w.completed))===save.work.completed&&
      Number.isFinite(w.cool)&&Math.ceil(WORK.cool)<w.cool)sv.work=Object.assign({},w,{cool:Math.max(0,Math.ceil(WORK.cool))})}
  CL.applying=true;clearTimeout(CL.timer);CL.timer=0;
  // if the browser won't store it, nothing changed: saving and backing up carry on, and the choice stays to try again
  // (and nothing from this device goes up in the meantime without comparing again: its older save would replace the
  // account's at the same revision)
  const uid=CL.user?.uid, transfer=uid&&(selection||Object.prototype.hasOwnProperty.call(sv,"char2"));
  if(transfer){
    const nextMeta={...CL.meta,uid,owner:uid,rev:doc.rev||0,at:clAt(doc),rehash:true};
    if(typeof clClaims==="function")nextMeta.claims=clClaims(cloud);
    delete nextMeta.pendingPair;
    if(selection)nextMeta.version=doc.rev?clVersion(doc):"absent";
    const unconfirmed=!!selection&&(!doc.rev||clCanon([sv.outfit,sv.char2])!==clCanon([cloud.outfit,cloud.char2]));
    if(selection?.upload){
      delete nextMeta.claims;
      nextMeta.pendingPair={owner:uid,version:clVersion(doc.rev?doc:null)};
    }
    const result=char2TransferRestore(sv,nextMeta,{protected:doc.char2Guard===1&&doc.char2WriterRev===doc.rev,
      unconfirmed,archiveSource:!!selection});
    if(result!=="saved"){
      CL.applying=false;CL.transferBlocked=result==="pending";CL.mustRead=true;CL.pick=null;
      if(CL.transferBlocked){clRecoveryShow();return}
      if(result==="storage"&&doc.rev)return clStorageError();
      const msg=result==="full"?"This browser already keeps four account appearances. You can keep playing and saving this device’s progress.":
        "This browser could not store the account’s progress and appearance.";
      clSet("error",msg);return;
    }
    CL.meta=nextMeta;CL.other=false;CL.retryFull=false;
  }else{
    const preserveGhosts=!!carry||CL.nonDestructive||CL.retryFull;
    const written=preserveGhosts&&typeof saveWriteFull==="function"?saveWriteFull(sv):saveWrite(sv,true);CL.retryFull=!!preserveGhosts&&!written;if(!written){CL.applying=false;CL.meta.rev=-1;
      // (the whole question is kept, so the same answer goes through next time: without its stage it was asked once more)
      CL.pick={doc,cloud,stage:CL.other?"transfer":"game",game:null,current:clPin()};CL.mustRead=true;clSet("error","This browser won't store the restored progress.");return}
    if(written===1)sv.ghost={};
    CL.meta.rev=doc.rev||0;CL.meta.version=null;CL.meta.rehash=true;if(typeof clClaims==="function")CL.meta.claims=clClaims(cloud);clOwn();CL.meta.at=clAt(doc);clSaveMeta();
  }
  clSet("synced",transfer?"Appearance restored from cloud":"Restoring your progress…");if(window.__cloudNoReload){window.__cloudApplied=sv;return}setTimeout(()=>{if(!tabIdle)location.reload()},400)}
// The home's own lists, with the details this build knows of an entry, what it is first. Which entries are in them is the
// player's to choose between; a detail it doesn't know is not
const CL_LIFE_LISTS=new Map([["home.items",["id","x","z","r"]],["home.walls",["kind","dir","x","z","len"]],["home.stored",["id"]]]);
// What one save's Life 2 data (theirs) holds and another's (mine) doesn't, by name ("needs.hygiene", "future.a.b"), however
// deep and whatever the values. An entry in a list stands for one in the other, so equal ones are counted
/** @returns {string[]} */
function clLifeLost(theirs,mine,at=""){
  const keys=theirs&&typeof theirs==="object"?Object.keys(theirs):[];
  if(mine===undefined&&(!keys.length||Array.isArray(theirs)))return [at];
  if(!Array.isArray(theirs)){
    const here=mine&&typeof mine==="object"&&!Array.isArray(mine)?mine:{};
    return keys.flatMap(k=>clLifeLost(theirs[k],Object.prototype.hasOwnProperty.call(here,k)?here[k]:undefined,(at?at+".":"")+k.replace(/[.[\]\\]/g,"\\$&")));
  }
  const left=Array.isArray(mine)?[...mine]:[],known=CL_LIFE_LISTS.get(at),lost=/** @type {string[]} */([]);
  if(!known){   // nothing says which entry is which, so each must be here as it is
    const have=new Map();for(const m of left){const k=clCanon(m);have.set(k,(have.get(k)||0)+1)}
    for(const e of theirs){const k=clCanon(e),n=have.get(k);if(n)have.set(k,n-1);else lost.push(at+"[]="+k)}
    return lost;
  }
  const more=x=>Object.fromEntries(Object.entries(x).filter(([k])=>!known.includes(k))),same=(a,b)=>known.every(k=>a[k]===b[k]);
  // equal entries pair off first, so that one with fewer details can't take the entry another needs
  const have=left.map(m=>clCanon(m)),rest=theirs.filter(e=>{const i=have.indexOf(clCanon(e));if(i<0)return true;have.splice(i,1);left.splice(i,1);return false});
  // each one left with details needs one here that has them too: its own entry; or, if that isn't here, one of its kind
  // that they don't have (the same one, moved)
  const fits=new Map();
  for(const e of rest)if(Object.keys(more(e)).length){
    const there=left.filter(m=>same(m,e)),moved=there.length<rest.filter(t=>same(t,e)).length?left.filter(m=>m[known[0]]===e[known[0]]&&!theirs.some(t=>same(t,m))):[];
    fits.set(e,[...there,...moved].filter(m=>!clLifeLost(more(e),more(m),at+"[]").length));
  }
  // one here stands for one of theirs. If another already has it, that one tries for a different one: taken in order, a
  // lamp with few details could leave none for the lamp with more (Codex's recheck)
  const taken=new Map(),place=(e,asked)=>fits.get(e).some(m=>{
    if(asked.has(m))return false;asked.add(m);
    if(taken.has(m)&&!place(taken.get(m),asked))return false;
    taken.set(m,e);return true});
  for(const e of fits.keys())if(!place(e,new Set()))lost.push(...clLifeLost(more(e),{},at+"[]"));
  return lost;
}
// The Life 2 data an account's save holds and this device's doesn't. An upload would wipe it
function clLifeMissing(doc){
  if(doc?.life2Guard!==1||typeof lifeRead!=="function")return [];
  try{
    const theirs=lifeRead(JSON.parse(doc.save))||{},home=theirs.home;
    // Matching field names cannot prove that this build understands a later kit or its pieces.
    // A locked copy can still be backed up unchanged while other progress advances.
    if(home&&("kit" in home&&home.kit!==HOME_KIT||home.items?.some(p=>!homeById.has(p.id)))&&
        clCanon(home)!==clCanon(lifeExtra?.home))return ["unfamiliar furniture"];
    return clLifeLost(theirs,lifeExtra||{});
  }catch(e){return ["unreadable"]}
}
// Once the account holds Life 2 data every upload must carry it too. A device that never moved Hygiene off its
// starting 80 doesn't store it, so its uploads were refused for good. When Hygiene is all that's missing here,
// this device's own value is written out (switched off: the account's is kept). Anything else is still refused
// A home that has never had a wall, or new furniture, is the same: the layouts have been compared by now, so this device's own
// is written out with no walls in it, or with the furniture's marker, as the account's has them. Only if the account's is one
// this build can show whole (js/home.js homeKnown), and a home already written out here lacks nothing else
function clHygieneSeed(doc){
  if(typeof hygieneOf!=="function"||typeof lifeExtra==="undefined"||lifeBlocked)return;
  const missing=clLifeMissing(doc),rooms=missing.filter(k=>k!=="needs.hygiene");if(!missing.length)return;
  try{
    const theirs=lifeRead(JSON.parse(doc.save));
    if(rooms.length&&(homeLocked()||!rooms.every(k=>lifeExtra?.home?k==="home.walls"||k==="home.kit":k.startsWith("home."))||!homeKnown(theirs.home)))return;
    if(missing.length>rooms.length)lifeExtra=lifeCheck({...lifeExtra,needs:{...lifeExtra?.needs,hygiene:LIFE2_HYGIENE?needOf("hygiene"):theirs.needs.hygiene}});
    if(rooms.length){
      const add=/** @type {Partial<HomePlan>} */({});if(theirs.home.walls&&!save.home.walls)add.walls=[];if(theirs.home.kit)add.kit=theirs.home.kit;
      if(homeKeeps({...save.home,...add})){Object.assign(save.home,add);homeStore()}
    }
    persist();
  }catch(e){}   // left as it was: the upload is refused below, and both saves are kept
}
// this device's save goes to the account, if nobody else wrote there since (otherwise: compare again)
function clUpload(rev,onlyIfChanged){
  if(typeof lifeBlocked!=="undefined"&&lifeBlocked){CL.mustRead=true;clSet("error","Unrecognized save data. Both copies have been kept.");return Promise.resolve()}
  if(!CL.user||tabIdle||CL.busy||CL.applying||CL.signingOut||CL.transferBlocked||CL.pick||CL.holdGhosts||CL.mustRead)return Promise.resolve();
  const user=CL.user,session=CL.session,observed=CL.observed;
  if(typeof clHygieneSeed==="function")clHygieneSeed(observed);
  const pay=clPayload(save),full=clHash(clCanon(clPayload(pay,true))),prog=clProg(save),diskGen=SAVE.gen,disk=diskGen?"":clDisk();
  const life=typeof lifeExtra!=="undefined"&&!!lifeExtra;
  if(onlyIfChanged&&full===CL.meta.full&&(!life||observed?.life2Guard===1)){clSet("synced");return Promise.resolve()}
  const appearance="char2" in pay;
  const protectedDoc=!!observed&&"char2Guard" in observed;
  const protect=appearance&&CL_PROTECTED_PUBLISH;
  const pending=msg=>{CL.mustRead=true;clSet("pending",msg);return Promise.resolve()};
  if(observed&&("life2Guard" in observed||"life2WriterRev" in observed)&&
      (!life||observed.life2Guard!==1||observed.life2WriterRev!==rev||clLifeMissing(observed).length))
    return pending("Your account progress is protected. Both saves have been kept.");
  // Protected writes must still match the durable snapshot. If Auto
  // advanced since persist(), send the time from that snapshot and pin every other field.
  const pinDiskTimeAndCompare=saved=>{
    if(pay.todMode===0&&saved?.todMode===0&&Number.isFinite(saved.tod))pay.tod=saved.tod;
    return clCanon(clPayload(saved))===clCanon(pay);
  };
  if(life){
    try{
      const saved=JSON.parse(localStorage.getItem(SAVE_KEY)||"null");
      const copy=lifeMirror(lifeDiskOwner)?.committed;
      if(!SAVE.ok||!copy?.extra||saved?.gen!==diskGen||saved?.lifeReceipt?.id!==copy.id||
          clCanon(copy.extra)!==clCanon(lifeExtra)||!pinDiskTimeAndCompare(saved))
        return pending("Waiting for a complete local save before backing up.");
    }catch{return pending("Could not verify this device’s saved progress.")}
  }
  if(protectedDoc&&!protect)return pending("Your account look is protected. This version keeps changes on this device.");
  if(appearance){
    const pair=clAppearancePair(pay,true);
    if(pair.kind==="invalid"||!SAVE.ok||CL.retryFull||user.uid!==CL.meta.owner||CL.other||!clHasMirror(pair))
      return pending("Save your look on this device before backing up.");
    // Keep an existing unprotected pair intact for legacy gameplay backups. New and changed looks need protection.
    if(!protect&&(!observed||clResolveAppearance(pair,clAppearancePair(JSON.parse(observed.save)),null)!=="same"))
      return pending("Your look is saved on this device. Appearance backup is not enabled yet.");
    try{
      const saved=JSON.parse(localStorage.getItem(SAVE_KEY)||"null");
      if(saved?.gen!==diskGen||!pinDiskTimeAndCompare(saved))
        return pending("Waiting for a complete local save before backing up.");
    }catch{return pending("Could not verify the saved look on this device.")}
  }
  const json=JSON.stringify(pay);
  if(json.length>=225000&&new TextEncoder().encode(json).length>=900000)return pending("Your save is too large for cloud backup.");
  const pin=clPin(),expected=clVersion(observed);
  const pinned=appearance||life?JSON.stringify(clPayload(pay,true)):null;
  const current=()=>pin()&&(pinned===null||SAVE.ok&&JSON.stringify(clPayload(save,true))===pinned)&&!CL.pick&&!CL.applying&&!CL.holdGhosts&&!CL.mustRead&&CL.observed===observed;
  if(!current()||observed&&observed.rev!==rev)return pending("Checking the latest save before backing up.");
  const seq=(CL.reqSeq=(CL.reqSeq||0)+1);
  CL.inFlight=(CL.inFlight||0)+1;CL.busy=true;CL.lastPut=Date.now();clRender();
  const finish=fn=>clForUser(user,()=>{
    if(CL.session!==session)return;
    CL.inFlight=Math.max(0,CL.inFlight-1);CL.busy=false;
    return fn();
  });
  CL.sent={uid:user.uid,rev:rev+1,save:json};
  return CL.ad.put(user.uid,{save:json,v:save.v||2,summary:clSummary(save),...(life?{life2Guard:1,life2WriterRev:rev+1}:{})},rev,expected,protect,current).then(r=>finish(()=>{
    if(!current()||r.stale||seq!==CL.reqSeq){
      CL.mustRead=true;
      if(!CL.pick){clSet("pending");clChanged()}
      return;
    }
    if(!r.ok){
      CL.meta.rev=-1;clSaveMeta();
      const prot=seq<=(CL.protectSeq||0);
      if(prot)CL.nonDestructive=true;
      try{return clReconcile(r.doc)}finally{if(prot)CL.nonDestructive=false}
    }
    // A real transaction obtains its timestamp on the server. Re-read before a later compare-and-swap.
    CL.sent=null;CL.observed=r.doc;CL.meta.version=r.doc?clVersion(r.doc):null;
    CL.meta.rev=r.rev;CL.meta.prog=prog;CL.meta.disk=disk;CL.meta.diskGen=diskGen;
    CL.meta.full=full;CL.meta.needs=needsKey(pay);CL.meta.at=Date.now();
    delete CL.meta.pendingPair;
    clOwn();
    if(appearance){
      if(!clConfirmPair(clAppearancePair(pay),r.rev,protect))return clStorageError();
    }else clSaveMeta();
    if(clHash(clCanon(clPayload(save,true)))!==full){clSet("pending");clChanged()}
    else clSet("synced");
  }),e=>finish(()=>{CL.mustRead=true;clSet(clOff(e)?"offline":"pending",clErr(e))}))
}
// the progress of the save this browser holds, as a backup starts: this session's, or an older one when the browser
// wouldn't store a newer (clReconcile compares a reloaded save with it)
function clDisk(){try{const s=JSON.parse(localStorage.getItem(SAVE_KEY)||"null");return s&&typeof s==="object"&&!Array.isArray(s)?clProg(s):""}catch(e){return ""}}
// Keep the legacy boot snapshot until the first comparison, even after a local write.
let clBootFp=/** @type {string|null} */ (null);
function clBootDisk(){if(clBootFp===null){
  try{const s=JSON.parse(saveRaw||"null");clBootFp=s&&typeof s==="object"&&!Array.isArray(s)?clProg(s):""}
  catch(e){clBootFp=""}
  saveRaw=null;
}return clBootFp}
// a backup after the progress changed (a few seconds after, on leaving the page, when back online, and BACK UP NOW)
function clSync(){if(CL.transferBlocked)return Promise.resolve();if(CL.holdGhosts){clearTimeout(CL.timer);CL.timer=0;if(CL.user&&CL.st!=="conflict")clChanged();return Promise.resolve()}
  clearTimeout(CL.timer);CL.timer=0;if(!CL.user||CL.busy||CL.applying||CL.signingOut||tabIdle||CL.st==="conflict"||CL.st==="connecting")return Promise.resolve();
  // If the new account could not be read, retry the comparison before writing another player's local progress.
  if(CL.other||CL.mustRead||CL.observed===undefined||'char2' in save){clSet("connecting");return clReadAccount().catch(clAccountError)}
  const full=clHash(clCanon(clPayload(save,true)));if(full===CL.meta.full&&CL.st==="synced")return Promise.resolve();
  return clUpload(CL.meta.rev)}
// If the service isn't loaded yet (loading it failed when the panel opened), the tap only loads it and the button
// comes back for a fresh tap: phones block a window opened after a wait, so it never opens one late
function clSignIn(){if(CL.busy||CL.signingOut)return;
  if(CL.ad&&CL.ad.loaded===false){clConnect(false,true);return}
  clConnect(true)}
function clSignOut(){if(!CL.ad||CL.signingOut||CL.applying||CL.transferBlocked)return;
  CL.signingOut=CL.ad.signOut().then(()=>{
    // An already submitted first backup may succeed even if its reply arrives after sign-out, so the progress is that
    // account's from now on, with its Life 2 data. If the browser won't store that, it all stays this device's own.
    let owner=CL.meta.owner||(CL.busy&&CL.user?CL.user.uid:null);
    if(owner&&!CL.meta.owner&&typeof lifeAdopt==="function")try{lifeAdopt(owner)}catch{owner=null}
    const choosing=!$("cloudPick").classList.contains("hide");
    clearTimeout(CL.timer);CL.timer=0;CL.user=null;CL.pick=null;CL.busy=false;CL.other=false;CL.signingOut=null;CL.retryFull=false;
    CL.session=null;CL.observed=undefined;CL.sent=null;CL.inFlight=0;CL.deferredDoc=null;CL.mustRead=false;CL.protectSeq=0;
    CL.meta={uid:null,name:"",email:"",rev:0,prog:"",disk:"",diskGen:0,full:"",needs:"",at:0,rehash:false,owner:owner||null,ownerName:""};
    if(choosing)show("cloudPick",false);
    clSaveMeta();clSet("guest");toast("SIGNED OUT","Your progress stays on this device; it isn't backed up now");
    if(choosing&&state==="PAUSE")$("pCloud").focus({preventScroll:true});
    if(choosing&&state==="GARAGE")($("gMore").offsetParent?$("gMore"):$("gCloud")).focus({preventScroll:true});
  },()=>{
    CL.signingOut=null;
    if(!$("cloudPick").classList.contains("hide")){clDeferPick();show("cloud",true);$("clOut").focus({preventScroll:true})}
    clSet(CL.st,"Couldn't sign out. Try again.");clChanged();
  });
  clRender();
}
function clRow(sv,at,other){const m=clSummary(sv),li=t=>"<li>"+t+"</li>",p=clPeople(sv,other),n=clPieces(sv);
  return li("<b>"+fmtCr(m.cr)+"</b> credits")+li(m.cars+" car"+(m.cars===1?"":"s")+(m.mods?" · "+m.mods+" customised":"")+(n?" · "+n+" piece"+(n===1?"":"s")+" of furniture":other&&clPieces(other)?" · no furniture":""))+li("Driver level "+m.lvl)+li(m.found+" landmark"+(m.found===1?"":"s")+" · "+m.cups+" cup"+(m.cups===1?"":"s")+" won")+(p?li(p):"")+(at?li("Saved "+clAgo(at)):"")}
// how much furniture a save's home has, of any kind: this device's own may be locked (js/home.js), and then isn't in save.home
const clPieces=sv=>{const h=sv===save&&typeof homeLocked==="function"&&homeLocked()?lifeExtra.home:sv?.home;return Array.isArray(h?.items)?h.items.length:0};
// the people met and friends made (js/life.js) on a choice card; where the two saves' friendships differ, the first
// person they differ on and where you stand with them, since the rest of the two cards can be the same
function clPeople(sv,other){
  const r=sv.rel&&typeof sv.rel==="object"?sv.rel:{},o=other&&other.rel&&typeof other.rel==="object"?other.rel:{},vs=Object.values(r);
  // (a friend at the game's own Friend line, js/life.js RIDE_AT: 35 counted the Friendly too)
  const met=vs.filter(v=>v&&v.n>0).length,fr=vs.filter(v=>v&&v.n>0&&v.f>=(typeof RIDE_AT==="number"?RIDE_AT:40)).length;
  const id=other?PEOPLE.findIndex((x,i)=>(r[i]?.f??0)!==(o[i]?.f??0)||(r[i]?.n??0)!==(o[i]?.n??0)):-1;
  if(!met&&id<0)return"";
  return met+(met===1?" person":" people")+" met · "+fr+" friend"+(fr===1?"":"s")+(id>=0?" · "+PEOPLE[id].name+": "+relLabel(r[id]):"");
}
// Build appearance descriptions as text. Future records may carry arbitrary extension strings.
function clLookRow(id,sv){
  const pair=clAppearancePair(sv),o=OUTFITS.find(x=>x.id===pair.outfit);
  const rows=[o?.name||"Legacy outfit"];
  if(pair.kind==="opaque")rows.push("Wardrobe details unavailable · saved intact");
  else if(pair.kind==="supported"){
    rows.push("Shirt · "+pair.char2.shirt);
    for(const slot of CHAR2_SLOTS)rows.push(slot+" · "+pair.char2.outfit[slot]+" / "+pair.char2.colors[slot]);
  }else rows.push("Original outfit");
  $(id).replaceChildren(...rows.map(text=>{const li=document.createElement("li");li.textContent=text;return li}));
}
function clRecoverySummary(raw){
  if(raw===null)return "No saved progress";
  try{
    const sv=JSON.parse(raw);
    if(Number.isFinite(sv?.cr))return fmtCr(sv.cr)+" credits · Driver level "+lvlOf(Number.isFinite(sv.xp)?sv.xp:0);
  }catch{}
  return "Save details unavailable";
}
function clRecoveryShow(message=""){
  if(tabIdle)return;
  SAVE.ok=false;
  const warning="Your progress isn't being saved until you choose which copy to keep.";
  clSet("error",warning);
  let s=null;
  try{s=char2TransferChoice()}catch{}
  CL.recovery=s;
  const panel=$("cloudPick"),previous=!!s?.j;
  panel.classList.add("recover");
  panel.querySelector("h3").textContent="SAVE RECOVERY";
  $("cpkTitle").textContent="Which save should we keep?";
  $("cpkP").textContent=message||(!s?"Storage changed or is unavailable. Reload to check again.":
    warning+(previous?" The other copy will be backed up on this device.":" The earlier save can't be read."));
  $("cpkP").setAttribute("role","alert");
  const device=$("cpkDev"),old=$("cpkAcc");
  device.previousElementSibling.textContent="THIS DEVICE";
  old.previousElementSibling.textContent="BEFORE THE SWITCH";
  device.textContent=s?clRecoverySummary(s.main):"";
  old.textContent=previous?clRecoverySummary(s.j.previousMain):"";
  old.parentElement.classList.toggle("hide",!previous);
  $("cpkKeepDev").textContent=s?"Keep this device’s save":"Reload";
  $("cpkKeepAcc").textContent="Keep the save from before the switch";
  show("cpkLater",false);show("cpkOut",false);
  show("cloud",false);show("cloudPick",true);
  if(!CL.recoveryWarned){
    CL.recoveryWarned=true;
    toast("PROGRESS NOT SAVED",warning,"bad");
    // Put the warning above the modal backdrop, in the dialog itself.
    $("cpkP").before($("toasts").firstElementChild);
  }
  $("cpkKeepDev").focus({preventScroll:true});
}
function clRecoveryKeep(before){
  if(tabIdle||CL.applying)return;
  $("cloudPick").querySelector(".toast")?.remove();
  const s=CL.recovery;
  if(!s){location.reload();return}
  const result=char2TransferChoose(s,before,!!s.noBackup&&!before);
  if(result==="saved"){
    // Reload the chosen bytes before any autosave or cloud read can see stale in-memory progress.
    CL.applying=true;location.reload();return;
  }
  if(result==="full"){
    s.noBackup=true;
    $("cpkP").textContent="Storage is full. The other copy could not be archived. Free space and try again, or keep this device’s save without a backup.";
    $("cpkKeepDev").textContent="Keep this device’s save without a backup";
    return;
  }
  clRecoveryShow(result==="changed"?"The stored saves changed. Check the copies and choose again.":
    "Storage is unavailable. Saving is still paused. Free space and try again.");
}
function clPickShow(){if(!CL.pick)return;
  // not over a race or a drive: it waits for the pause menu or the garage, and a message says so
  if(state!=="GARAGE"&&state!=="PAUSE"&&state!=="LOAD"&&state!=="ARRIVAL"){toast("CLOUD SAVE","Your account has different progress. Pause to choose which to keep");return}
  // another account's progress on this device, and nothing in this account yet: use it here too, or start new
  const ot=!CL.pick.cloud;
  $("cpkTitle").textContent=ot?"Use this device's progress for this account?":"Which progress do you want to keep?";
  $("cpkP").textContent=ot?"This device's progress was last backed up to another Google account. Use it for this account too, or start new here. Starting new doesn't touch the other account's backup.":
    "This device and your Google account have different progress. The one you don't keep is replaced. Credits aren't added together.";
  $("cpkKeepDev").textContent=ot?"USE THIS DEVICE'S":"KEEP THIS DEVICE'S";$("cpkKeepAcc").textContent=ot?"START NEW":"KEEP THE ACCOUNT'S";
  $("cpkDev").innerHTML=clRow(save,0,CL.pick.cloud);$("cpkAcc").innerHTML=ot?"<li>No progress saved yet</li>":clRow(CL.pick.cloud,clAt(CL.pick.doc),save);const p=CL.pick;
  if(p.stage==="look"){
    $("cpkTitle").textContent="Which look do you want to keep?";
    $("cpkP").textContent="Your progress will come from "+(p.game==="acc"?"your account":"this device")+". Choose the complete look, including its original outfit.";
    clLookRow("cpkDev",save);clLookRow("cpkAcc",p.cloud);
    $("cpkKeepDev").textContent="USE DEVICE LOOK";$("cpkKeepAcc").textContent="USE ACCOUNT LOOK";
  }else if(p.stage==="transfer"&&("char2" in save||p.cloud&&"char2" in p.cloud)){
    $("cpkP").textContent="This device has another player's save. Choosing this device copies its progress and saved look to this account. Your other account's backup stays separate.";
  }else if(p.stage==="game"&&("char2" in save||"char2" in p.cloud)){
    $("cpkP").textContent="Choose your progress first. Your saved look is checked separately.";
  }
  show("cloud",false);show("cloudPick",true);
  // the keyboard starts on the first choice (it stayed behind the chooser; Codex's audit)
  try{$("cpkKeepDev").focus({preventScroll:true})}catch(e){}}
// a new game in this account: this device's save goes (its progress stays in the other account, up to its last backup)
function clStartNew(doc){CL.applying=true;clearTimeout(CL.timer);CL.timer=0;
  try{if(typeof lifeReset==="function")lifeReset(CL.user.uid);else localStorage.removeItem(SAVE_KEY)}catch(e){CL.applying=false;CL.pick=null;CL.mustRead=true;clSet("error","This browser won't let the game start new progress.");return}
  CL.meta.rev=doc&&doc.rev||0;CL.meta.rehash=true;clOwn();CL.meta.at=0;clSaveMeta();
  clSet("synced","Starting new progress…");if(window.__cloudNoReload){window.__cloudApplied="new";return}setTimeout(()=>{if(!tabIdle)location.reload()},400)}
function clKeep(which){
  if(CL.transferBlocked)return clRecoveryKeep(which==="acc");
  const p=CL.pick;
  if(tabIdle||CL.signingOut||CL.transferBlocked||!p||CL.busy||CL.applying)return;
  CL.pick=null;show("cloudPick",false);
  CL.mustRead=true;clSet("connecting");
  // Never accept a choice against a changed remote (including a recreated account) or a later local checkpoint.
  const choice={game:p.game,[p.stage]:which};
  return clReadAccount({pick:p,choice}).catch(clAccountError);
}
function clOpen(){if(CL.transferBlocked)return clRecoveryShow();if(CL.pick){clPickShow();return}show("cloud",true);
  // the service loads while the panel is open, so SIGN IN can open Google's window at once
  if(CL.ad&&!CL.user&&CL.ad.init&&!CL.ad.loaded&&CL.st!=="connecting")clConnect(false);
  clRender();try{$(CL.user?"clClose":"clIn").focus({preventScroll:true})}catch(e){}}
const clOverlayOpen=()=>!$("cloud").classList.contains("hide")||!$("cloudPick").classList.contains("hide");
function clDeferPick(){if(CL.pick)CL.pick.deferred=true;show("cloudPick",false);show("saveRecovery",false);show("cloudChoices",true);clRender()}
function clEscape(){if(CL.transferBlocked)return;if(!$("cloudPick").classList.contains("hide"))clDeferPick();else show("cloud",false)}
function clLine(){const m=CL.meta;
  if(!CL.ad)return "";
  if(CL.st==="conflict")return CL.pick?.stage==="look"?"Choose which look to keep":"Choose which progress to keep";
  if(CL.st==="connecting")return "Checking your cloud save…";
  if(CL.busy)return "Backing up…";
  if(CL.st==="signedout")return "Signed out · not backed up";
  if(CL.st==="offline")return "Offline · last backed up "+clAgo(m.at);
  if(CL.st==="pending"||CL.st==="error")return m.uid?"Not backed up · last "+clAgo(m.at):"";
  if(CL.user)return "Backed up "+clAgo(m.at);
  return ""}
// NOT SAVED (js/core.js persist) shows on the drive HUD and in the garage until a save goes in. Signed in, with the
// account holding all of the progress so far, it says IN YOUR ACCOUNT ONLY: the next start brings it back from there
function saveMark(){
  const acct=!SAVE.ok&&!!CL&&!CL.transferBlocked&&!!CL.user&&!!CL.meta.full&&clHash(clCanon(clPayload(save,true)))===CL.meta.full;
  for(const id of ["saveHud","gSave"]){const b=$(id);if(!b)continue;
    b.textContent=acct?"IN YOUR ACCOUNT ONLY":"NOT SAVED";b.classList.toggle("acct",acct);show(id,!SAVE.ok)}}
// A parse failure is distinct from an unsupported extension or an interrupted transfer.
// Keep the write block through reload, even if the player continues with temporary progress.
let recoveryAccount = null, recoveryLocal = null, recoveryFreshAt = 0;
function recoverySummary(data, at) {
  const cars = data.owned.length;
  return fmtCr(data.cr) + " CR · " + cars + (cars === 1 ? " car" : " cars") +
    (at ? " · " + new Date(at).toLocaleDateString() + " " + new Date(at).toLocaleTimeString() : "");
}
function recoveryOptions(message = "") {
  const local = lastGoodRead();
  recoveryLocal = local?.data ? local : null;
  $("recoveryLocalInfo").textContent = recoveryLocal ? recoverySummary(local.data, local.at) : local?.error || "";
  show("recoveryLocal", !!recoveryLocal);
  const account = recoveryAccount;
  const valid = account && account.current();
  $("recoveryCloudInfo").textContent = valid ? recoverySummary(account.cloud, clAt(account.doc)) :
    CL.st === "connecting" ? "Checking your cloud save…" : CL.user ? "No readable cloud copy available." : "";
  show("recoveryCloud", !!valid);
  $("recoveryMessage").textContent = message;
  // Any refresh of the choices takes back a first tap on Start fresh.
  recoveryFreshAt = 0;
  $("recoveryFresh").textContent = "Start fresh";
}
function recoveryOpen() {
  show("cloud",false);
  show("cloudChoices",false);
  show("saveRecovery",true);
  recoveryOptions();
  show("cloudPick",true);
  $("recoveryLater").focus({preventScroll:true});
}
function recoveryCurrent() {
  return !tabIdle && !CL.applying && !CL.busy && !CL.transferBlocked && !CL.signingOut &&
    damagedSave !== null && localStorage.getItem(SAVE_KEY) === damagedSave &&
    localStorage.getItem(CHAR2_TRANSFER_KEY) === null;
}
function recoveryChooseLocal(fresh) {
  try {
    if (!recoveryCurrent()) return recoveryOptions("Storage changed. Reload to check your saves.");
    const copy = fresh ? null : lastGoodRead();
    if (!fresh && (!copy?.data || copy.raw !== recoveryLocal?.raw))
      return recoveryOptions("The recovery copy changed. Check it again.");
    const owner = lifeOwner();
    const data = fresh ? { ...clNewProgress(), v: 3 } : { ...copy.data };
    // An earlier checkpoint cannot use the current sync baseline. Force normal
    // comparison on reload, or stay local after Start fresh until the next sign-in.
    const before = localStorage.getItem(CLOUD_KEY);
    CL.applying = true;
    try {
      if (before !== null) localStorage.setItem(CLOUD_KEY, JSON.stringify({
        owner: owner === "guest" ? null : owner, uid: fresh ? null : CL.meta.uid
      }));
      lifeStore(data, true, owner);
    } catch (e) {
      CL.applying = false;
      char2TransferWrite(CLOUD_KEY, before);
      throw e;
    }
    location.reload();
  } catch {
    recoveryOptions("Could not save on this device. Free some space and try again.");
  }
}
function recoveryOfferCloud(doc, cloud, approved) {
  CL.mustRead = true;
  recoveryAccount = cloud ? { doc, cloud, current: clPin() } : null;
  if (approved && cloud && recoveryCurrent()) {
    // clReadAccount has rechecked the user, local bytes and remote revision.
    // Allow only this synchronous restore through the normal guarded writer.
    lifeBlocked = false;
    try { clApply(doc, cloud); }
    finally { lifeBlocked = true; }
    if (CL.transferBlocked) { show("saveRecovery",false); show("cloudChoices",true); return; }
    if (CL.applying) return;
    CL.pick = null;
    return recoveryOptions("Could not restore the cloud copy. Check storage and try again.");
  }
  clSet("error", "This device’s save needs recovery. Select NOT SAVED to choose a copy.");
  if (!$("saveRecovery").classList.contains("hide")) recoveryOptions();
}
$("recoveryLocal").onclick = () => recoveryChooseLocal(false);
// Starting fresh erases the damaged save, so it takes two separate taps (a double tap counts as one).
$("recoveryFresh").onclick = () => {
  if (recoveryFreshAt) {
    if (performance.now() - recoveryFreshAt > 600) recoveryChooseLocal(true);
    return;
  }
  recoveryOptions("This erases the save on this device for good. Tap Erase and start to begin a new game.");
  recoveryFreshAt = performance.now();
  $("recoveryFresh").textContent = "Erase and start";
};
$("recoveryLater").onclick = clDeferPick;
$("recoveryCloud").onclick = () => {
  const pick = recoveryAccount;
  if (!pick?.current() || CL.applying || CL.inFlight) return recoveryOptions("Check your cloud copy again.");
  recoveryAccount = null;
  recoveryOptions("Checking the cloud copy again…");
  return clReadAccount({ pick, choice: { recover: true } }).catch(clAccountError).finally(() => {
    if (!CL.applying && !recoveryAccount) recoveryOptions("Could not verify this cloud copy. Reconnect and try again.");
  });
};
function saveWhy(){if(damagedSave!==null&&!CL.transferBlocked)return recoveryOpen();if(lifeBlocked)return toast("SAVE KEPT","This save needs recovery. Keep this browser’s data and try an updated version.","bad");if(typeof hygieneUnsaved!=="undefined"&&hygieneUnsaved)return toast("NOT SAVED","Your Hygiene can't be saved: this save's extra data is full. The rest of your progress is saved.","bad");if(typeof homeUnsaved!=="undefined"&&homeUnsaved)return toast("NOT SAVED","Your last change at home can't be saved: this save's extra data is full. The rest of your progress is saved.","bad");if(CL.transferBlocked)return clRecoveryShow();const acct=$("saveHud").classList.contains("acct");
  toast(acct?"IN YOUR ACCOUNT ONLY":"PROGRESS NOT SAVED",acct?"This browser isn't storing your progress, but your account has all of it, for next time":
    CL&&CL.user?"This browser isn't storing your progress. It goes to your account a few seconds after each change":
    CL&&CL.ad?"This browser isn't storing your progress. SAVE MY PROGRESS in the garage backs it up to your Google account":
    "This browser isn't storing your progress: its storage is full or turned off, as in some private windows","bad")}
$("saveHud").onclick=saveWhy;$("gSave").onclick=saveWhy;
// A save rejected at load needs a warning before the first attempted write.
if(!SAVE.ok)saveMark();
if(damagedSave!==null)for(const id of ["saveHud","gSave"]){
  $(id).title="Choose a recovery copy or start fresh";
  $(id).setAttribute("aria-label","Not saved. Choose a recovery copy or start fresh");
  $(id).classList.add("hasRecovery");
}
function clRender(){if(!CL)return;const on=!!CL.user,line=clLine(),bad=CL.st==="offline"||CL.st==="pending"||CL.st==="error"||CL.st==="signedout"||CL.st==="conflict";
  const g=$("gCloud");g.textContent=on||CL.meta.uid?(line||"SAVED").toUpperCase():"SAVE MY PROGRESS";g.classList.toggle("warn",bad&&!!CL.meta.uid);show("gCloud",!!CL.ad);
  $("pCloud").textContent=CL.transferBlocked?"PROGRESS NOT SAVED · CHOOSE SAVE":on?"CLOUD SAVE: "+(bad?"CHECK":"ON"):"SAVE MY PROGRESS";
  $("lcl").textContent=CL.meta.uid?(CL.user&&CL.user.name?"Signed in as "+CL.user.name+" · ":"")+line:CL.ad?"Sign in with Google to back up your cars and credits and play on any device":"";
  show("clIntro",!on);show("clWho",on);show("clIn",!on);show("clNow",on);show("clOut",on||CL.st==="signedout");show("cpkOut",on&&!CL.transferBlocked);
  $("clWho").innerHTML=on?"Signed in as <b>"+(CL.user.name||"you").replace(/[<>&]/g,"")+"</b>"+(CL.user.email?" ("+CL.user.email.replace(/[<>&]/g,"")+")":"")+". Your progress backs up by itself, and a copy stays on this device for playing offline.":"";
  $("clIn").disabled=!CL.ad||CL.st==="connecting"||!!CL.signingOut||CL.transferBlocked;$("clIn").textContent=CL.st==="connecting"?"CONNECTING…":"SIGN IN WITH GOOGLE";$("clNow").disabled=CL.busy||!!CL.signingOut||CL.transferBlocked;$("clOut").disabled=CL.applying||!!CL.signingOut||CL.transferBlocked;
  $("cpkKeepDev").disabled=$("cpkKeepAcc").disabled=!!CL.signingOut;
  $("cpkOut").disabled=CL.applying||!!CL.signingOut;
  const st=$("clStat"),txt=!CL.ad?(FIREBASE_CONFIG.apiKey&&!CLOUD_HOSTS.includes(location.hostname)?"Cloud saves work on the game's own site, joyeechuah.github.io/Port-Meridien.":"Cloud saves aren't set up on this copy of the game."):CL.msg||(on?"Last backed up: "+(CL.meta.at?new Date(CL.meta.at).toLocaleString()+" ("+clAgo(CL.meta.at)+")":"not yet"):"Playing as a guest. Progress is saved in this browser only.");
  st.textContent=txt;st.classList.toggle("bad",bad||!CL.ad)}
$("gCloud").onclick=$("pCloud").onclick=clOpen;$("clClose").onclick=()=>show("cloud",false);$("clIn").onclick=clSignIn;$("clOut").onclick=clSignOut;
$("clNow").onclick=()=>{if(CL.user){CL.meta.full="";clSync()}};
$("cpkKeepDev").onclick=()=>clKeep("dev");$("cpkKeepAcc").onclick=()=>clKeep("acc");$("cpkLater").onclick=clDeferPick;$("cpkOut").onclick=clSignOut;
// a choice that waited (it came up during a drive) shows when the game is paused or back in the garage
const clWaiting=()=>{if(CL.pick&&!CL.pick.deferred&&(state==="PAUSE"||state==="GARAGE")&&!clOverlayOpen())clPickShow()};
setInterval(()=>{clRender();clWaiting()},15000);
