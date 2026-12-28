// Port Meridien: Your home, drawn: the mezzanine furnished from js/home.js's catalogue and rules, and DESIGN HOME, an
// overhead view of it with a grid, a preview of each piece where it would go, and a panel to buy, move, turn and sell
// pieces, to choose the walls and the floor, and (Life 2 step 3) to build walls with doors and archways in them.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope (see docs/CODE_LAYOUT.md).
"use strict";
if(window.__gameOff)throw window.__gameOff;

// on: designing. sel: the catalogue piece being placed, pick: the index of the placed piece picked, r: the turn for a
// new piece, at: the cell the preview stands on, tap: the cell a touch first previewed (a second touch there places)
const HV={on:false,sel:null,pick:-1,r:0,at:null,pin:null,tap:null,down:null,stickAt:0,ptrs:new Set(),multi:false,group:"beds",root:null,meshes:[],ghost:null,mark:null,grid:null,floor:null,wall:null,geo:new Map(),roofs:[],
  // walls: the tool, the wall's start and the point aimed at (grid points; a door's needn't be whole), and what to undo to
  tool:"wall",from:null,pt:null,undo:[],walls:null,line:null,dots:[],drawn:""};
const HV_GROUPS=[["beds","BEDS"],["seating","SEATING"],["tables","TABLES"],["kitchen","KITCHEN"],["fun","FUN"],["bath","BATHROOM"],["fitness","FITNESS"],["decor","DECOR"],["walls","WALLS & DOORS"],["room","ROOM"]];
const HV_WALL={plaster:0xe9e2d4,sage:0xb4c3a7,sand:0xe2cca0,slate:0x8b98a2},HV_FLOOR={oak:0xb48a5a,tile:0xd9d4c8,concrete:0x9b9d9b,walnut:0x6a4730};
// The house's lamps, upstairs. three.js puts the sun's shadow on every light, so under the roof the floor and the furniture had no
// lamplight at all, and were near black at night: here the shadow is the sun's alone. And the floor stops the light below it: the
// aquarium downstairs lit the walls up here blue from underneath
function hvUpstairs(sh){
  // (in the chunk, the first dotNL is the point lights', and the spot lights come next)
  const floor=(gY+HOME_ORIGIN.y).toFixed(3),V="varying vec3 vLightFront;";
  sh.vertexShader=sh.vertexShader.replace(V,V+"\nvarying vec3 vLamps;").replace("#include <lights_lambert_vertex>",THREE.ShaderChunk.lights_lambert_vertex
    .replace("dotNL = dot","dotNL = step("+floor+",dot(viewMatrix[1].xyz,pointLights[ i ].position-viewMatrix[3].xyz))*dot")
    .replace("#if NUM_SPOT_LIGHTS > 0","vLamps=vLightFront;vLightFront=vec3(0.);\n#if NUM_SPOT_LIGHTS > 0"));
  sh.fragmentShader=sh.fragmentShader.replace(V,V+"\nvarying vec3 vLamps;")
    .replace("reflectedLight.directDiffuse *= BRDF_Diffuse_Lambert( diffuseColor.rgb ) * getShadowMask();","reflectedLight.directDiffuse=(reflectedLight.directDiffuse*getShadowMask()+vLamps)*BRDF_Diffuse_Lambert( diffuseColor.rgb );");
}
const HV_MAT=new THREE.MeshLambertMaterial({vertexColors:true});HV_MAT.onBeforeCompile=hvUpstairs;
const HV_GHOST=new THREE.MeshBasicMaterial({color:0x6fd08a,transparent:true,opacity:.5,depthWrite:false});
const HV_CYL=new THREE.CylinderGeometry(.5,.5,1,12);
// garage-local metres to world and back (js/world.js: gW), and a cell's footprint centre for a piece
const hvLocal=p=>({x:HOUSE.z-p.z,z:p.x-HOUSE.x});
function hvSpot(id,x,z,r){const q=homeRect(id,x,z,r);return gW(HOME_ORIGIN.x+(x+q.w/2)*HOME_CELL,HOME_ORIGIN.z+(z+q.d/2)*HOME_CELL,HOME_ORIGIN.y+.02)}

// Each piece in its own frame: centred on its footprint, its base at 0, its front towards -z (towards the railing
// when it isn't turned). Boxes and cylinders, merged into one mesh a piece (js/world.js: merge), so a furnished room
// is a draw a piece
function hvParts(id,W,D,H){
  const P=[],b=(w,h,d,x,y,z,c,ry=0,rz=0)=>P.push({g:GEO.box,m:mat(x,y+h/2,z,ry,w,h,d,0,rz),c}),
    cy=(r,h,x,y,z,c)=>P.push({g:HV_CYL,m:mat(x,y+h/2,z,0,r*2,h,r*2),c}),
    // a bar or a disc lying across the piece: its middle at y
    bar=(r,len,x,y,z,c)=>P.push({g:HV_CYL,m:mat(x,y,z,0,r*2,len,r*2,0,Math.PI/2),c});
  const WOOD=0xa47a4c,DARK=0x5e4029,WHITE=0xf1efe9,LINEN=0xe7ddcb,METAL=0x8b9196,BLACK=0x26292c;
  const bed=(blanket,pillows)=>{b(W,.28,D,0,0,0,WOOD);b(W-.08,.2,D-.12,0,.28,.02,WHITE);b(W,.95,.08,0,0,D/2-.04,DARK);
    b(W-.04,.07,D*.55,0,.46,-D/2+D*.3,blanket);
    for(let i=0;i<pillows;i++)b((W-.3)/pillows-.06,.1,.3,-W/2+.15+(i+.5)*(W-.3)/pillows,.48,D/2-.3,LINEN)};
  const legs=(h,c,inset=.08)=>{for(const sx of[-1,1])for(const sz of[-1,1])b(.05,h,.05,sx*(W/2-inset),0,sz*(D/2-inset),c)};
  switch(id){
    case"single":bed(0x4f7a9a,1);break;
    case"double":bed(0xa8553f,2);break;
    case"daybed":b(W,.3,D,0,0,0,WOOD);b(W-.06,.2,D-.06,0,.3,0,LINEN);b(.1,.5,D,W/2-.05,.5,0,WOOD);
      for(const z of[-.6,0,.6])b(.18,.26,.5,W/2-.2,.5,z,0xc9a46a);break;
    case"canopy":b(W-.3,.3,D-.3,0,0,0,WOOD);b(W-.4,.22,D-.4,0,.3,0,WHITE);b(W-.36,.06,(D-.4)*.6,0,.52,-(D-.4)*.2,0x7d5a8c);
      for(const x of[-.35,.35])b(.55,.1,.3,x,.52,D/2-.45,LINEN);
      for(const sx of[-1,1])for(const sz of[-1,1])b(.08,H,.08,sx*(W/2-.06),0,sz*(D/2-.06),DARK);
      for(const sz of[-1,1])b(W,.06,.06,0,H-.06,sz*(D/2-.06),DARK);for(const sx of[-1,1])b(.06,.06,D,sx*(W/2-.06),H-.06,0,DARK);
      b(W-.1,.03,D-.1,0,H-.03,0,LINEN);break;
    case"stool":cy(.21,.44,0,0,0,0xc7a26a);cy(.22,.06,0,.44,0,0xa8844f);break;
    case"armchair":b(W-.1,.42,D-.1,0,0,0,0x5c7d6b);b(W-.36,.12,D-.32,0,.42,-.06,0x6f927d);b(W-.1,.55,.18,0,.42,D/2-.14,0x5c7d6b);
      for(const sx of[-1,1])b(.16,.25,D-.2,sx*(W/2-.13),.42,0,0x5c7d6b);break;
    case"sofa":b(W-.06,.4,D-.1,0,0,0,0x3f5a78);for(const sx of[-1,1])b(W/2-.22,.13,D-.36,sx*(W/4-.04),.4,-.08,0x55729a);
      b(W-.06,.5,.2,0,.4,D/2-.15,0x3f5a78);for(const sx of[-1,1])b(.18,.28,D-.16,sx*(W/2-.12),.4,0,0x3f5a78);break;
    case"bench":b(W-.04,.08,D-.08,0,.4,0,WOOD);b(W-.12,.06,D-.16,0,.48,0,0xb8312f);for(const sx of[-1,1])b(.08,.4,D-.12,sx*(W/2-.1),0,0,DARK);break;
    case"side":cy(.15,.03,0,0,0,DARK);cy(.035,.5,0,.03,0,DARK);cy(.23,.04,0,.51,0,WOOD);break;
    case"coffee":b(W-.04,.05,D-.04,0,.4,0,WOOD);legs(.4,DARK);b(.26,.04,.18,.2,.45,0,0xb8312f);break;
    case"dining":b(W-.04,.05,D-.04,0,.7,0,WOOD);legs(.7,DARK,.1);cy(.13,.07,0,.75,0,WHITE);break;
    case"desk":b(W-.04,.05,D-.2,0,.7,.08,WOOD);b(.45,.7,D-.24,W/2-.26,0,.08,0x8a6440);
      for(const sz of[-1,1])b(.06,.7,.06,-(W/2-.07),0,.08+sz*(D/2-.2),DARK);b(.3,.02,.22,-.2,.75,.05,WHITE);break;
    case"fridge":b(W-.1,H,D-.12,0,0,.04,WHITE);b(W-.12,.015,.015,0,1.18,-D/2+.1,0xb9b7b1);
      for(const[y,h]of[[1.35,.36],[.55,.5]])b(.04,h,.04,W/2-.17,y,-D/2+.08,METAL);break;
    case"icebox":b(W-.06,H,D-.1,0,0,0,0xd6e4e8);b(.03,.3,.03,W/2-.1,.42,-D/2+.04,METAL);break;
    case"counter":b(W-.04,.86,D-.06,0,0,.01,0x7f9aa8);b(W,.05,D,0,.86,0,0xe6e1d6);b(.012,.6,.012,0,.16,-D/2+.02,0x5c7480);
      cy(.07,.16,.25,.91,0,METAL);break;
    case"pantry":b(W-.04,H,D-.06,0,0,.01,0x8a6a48);b(.012,H-.2,.012,0,.1,-D/2+.02,DARK);for(const sx of[-1,1])b(.03,.06,.03,sx*.06,1,-D/2+.01,METAL);break;
    case"tv":b(W-.04,.45,D-.06,0,0,0,DARK);b(1.3,.75,.05,0,.5,.06,BLACK);b(1.22,.67,.012,0,.54,.03,0x2c5674);b(.8,.06,.08,0,.45,-.1,BLACK);break;
    case"computer":b(W-.04,.05,.6,0,.72,D/2-.32,WHITE);for(const sx of[-1,1])for(const z of[D/2-.06,D/2-.58])b(.05,.72,.05,sx*(W/2-.07),0,z,METAL);
      b(.62,.38,.04,0,.92,D/2-.2,BLACK);b(.58,.34,.01,0,.94,D/2-.223,0x2f6a96);b(.06,.15,.06,0,.77,D/2-.17,BLACK);
      b(.42,.02,.14,0,.77,D/2-.45,0x3a3f44);
      cy(.25,.04,0,0,-D/2+.32,BLACK);cy(.03,.42,0,.04,-D/2+.32,METAL);cy(.24,.07,0,.46,-D/2+.32,BLACK);b(.4,.45,.06,0,.53,-D/2+.08,BLACK);break;
    case"records":b(W-.04,.7,D-.06,0,0,0,WOOD);b(.42,.08,.36,-.12,.7,0,BLACK);cy(.15,.02,-.12,.78,0,0x161616);b(.32,.12,.32,.22,.7,0,0xc47a2c);break;
    case"books":{for(const sx of[-1,1])b(.04,H,D-.04,sx*(W/2-.02),0,0,WOOD);b(W,.04,D-.04,0,H-.04,0,WOOD);
      const C=[0xb8312f,0x2b5d87,0x2f6b4f,0xc47a2c,0x7d5a8c,0xe6e1d6];
      for(let s=0;s<4;s++){const y=.02+s*.42;b(W-.08,.03,D-.08,0,y,0,WOOD);for(let k=0;k<6;k++)b(.12,.28+((k*7+s*3)%4)*.02,D-.16,-W/2+.14+k*.14,y+.03,0,C[(k+s)%C.length])}
      break}
    case"palm":cy(.24,.4,0,0,0,0xb5653f);cy(.22,.03,0,.38,0,0x4a3424);cy(.045,.75,0,.4,0,0x6e5236);
      for(let k=0;k<6;k++){const a=k/6*TAU;b(.8,.03,.17,Math.cos(a)*.34,1.1,-Math.sin(a)*.34,k%2?0x3f7a3a:0x4f8a44,a,-.5)}break;
    case"lamp":cy(.15,.03,0,0,0,BLACK);cy(.018,1.28,0,.03,0,METAL);cy(.2,.3,0,1.28,0,0xf3e6c4);break;
    case"vase":cy(.12,.36,0,0,0,0x5d8aa8);cy(.07,.08,0,.36,0,0x5d8aa8);
      for(const[x,z,c]of[[-.05,0,0xae4666],[.05,.03,0xd8b23a],[0,-.05,0xcc687c]]){b(.012,.22,.012,x,.42,z,0x4f7a3a);b(.06,.06,.06,x,.62,z,c)}break;
    case"screen":for(const[x,z,ry]of[[-.48,.06,.35],[0,-.04,-.35],[.48,.06,.35]]){b(.5,H-.04,.03,x,.02,z,LINEN,ry);b(.52,.04,.05,x,H-.04,z,DARK,ry)}break;
    // a cork board on two posts, with the postcards found pinned on its front, four to a row in the album's order
    case"postcard-board":{for(const sx of[-1,1])b(.06,H,.06,sx*(W/2-.05),0,.04,DARK);
      b(W-.04,.74,.06,0,H-.84,.04,DARK);b(W-.12,.66,.03,0,H-.8,.02,0x8a5c34);
      const found=typeof postcardBoardCards==="function"?postcardBoardCards():[],ids=POSTCARDS.map(c=>c.id);
      const PIC=[0xe98a5a,0x5d8aa8,0x7a9a5a,0xd8b23a,0xb8452f,0x7a5a8a,0x3d6b78,0xcc687c,0x8a6440,0x4f8a44,0x2f6f8f,0xa8553f];
      for(const id of found){const k=found.indexOf(id),col=k%4,row=Math.floor(k/4),x=-.33+col*.22,y=H-.28-row*.2;
        b(.18,.13,.012,x,y,.002,0xf4ecd8,(k%3-1)*.04);b(.16,.07,.006,x,y+.045,-.006,PIC[ids.indexOf(id)%PIC.length],(k%3-1)*.04)}
      break}
    // open towards the front: a tray, two tiled sides, a frosted one, and the shower head on its pole
    case"shower":{const TILE=0xb9cdca,GROUT=0x9db5b2;b(W,.08,D,0,0,0,WHITE);cy(.05,.01,0,.08,-.1,METAL);
      b(W,H-.08,.05,0,.08,D/2-.025,TILE);b(.05,H-.08,D-.05,-W/2+.025,.08,-.025,TILE);b(.03,H-.3,D-.12,W/2-.03,.08,.02,0xdcebea);
      for(let k=1;k<5;k++)b(W-.02,.012,.012,0,k*.42,D/2-.056,GROUT);
      b(.035,H-.2,.035,W/2-.03,.08,-D/2+.04,METAL);b(W-.05,.035,.035,0,H-.06,-D/2+.04,METAL);
      b(.025,1.1,.025,-.1,.95,D/2-.08,METAL);b(.025,.025,.3,-.1,2,D/2-.2,METAL);cy(.13,.025,-.1,1.96,D/2-.34,METAL);
      b(.16,.05,.05,-.1,1,D/2-.09,METAL);b(.24,.03,.12,.24,1.15,D/2-.1,WOOD);cy(.03,.13,.2,1.18,D/2-.1,0x5d8aa8);cy(.03,.1,.29,1.18,D/2-.1,0xc9a46a);break}
    // a hollow tub in a timber surround, with water in it
    case"tub":{const w=W-.08,d=D-.1,h=.56;b(w,.1,d,0,0,0,WHITE);for(const sx of[-1,1])b(.09,h,d,sx*(w/2-.045),0,0,WHITE);
      for(const sz of[-1,1])b(w,h,.12,0,0,sz*(d/2-.06),WHITE);b(w-.18,.02,d-.24,0,.4,0,0x86b7c4);
      for(const sx of[-1,1])b(.02,h-.06,d+.04,sx*(w/2+.01),0,0,0xb08a60);for(const sz of[-1,1])b(w+.02,h-.06,.02,0,0,sz*(d/2+.01),0xb08a60);
      b(.05,.16,.05,0,h,d/2-.07,METAL);b(.04,.03,.2,0,h+.14,d/2-.15,METAL);for(const sx of[-1,1])cy(.03,.06,sx*.13,h,d/2-.07,METAL);
      b(w+.02,.03,.2,0,h,-.15,WOOD);b(.2,.06,.14,.18,h+.03,-.15,LINEN);cy(.035,.09,-.2,h+.03,-.15,0xe6d3a8);break}
    case"washbasin":b(W-.06,.62,D-.08,0,.14,.03,0x9a7650);b(W-.14,.14,D-.16,0,0,.05,DARK);b(.012,.5,.012,0,.2,-D/2+.06,DARK);
      for(const sx of[-1,1])b(.12,.02,.02,sx*.2,.62,-D/2+.055,METAL);b(W,.05,D-.02,0,.76,0,0xe6e1d6);
      cy(.19,.11,0,.81,-.02,WHITE);cy(.155,.012,0,.915,-.02,0xc3d3d6);b(.03,.24,.03,0,.81,D/2-.07,METAL);b(.03,.025,.14,0,1.03,D/2-.13,METAL);
      b(.05,1.04,.03,-W/2+.09,.81,D/2-.03,DARK);b(.05,1.04,.03,W/2-.09,.81,D/2-.03,DARK);b(W-.14,.74,.03,0,H-.76,D/2-.035,DARK);
      b(W-.22,.66,.012,0,H-.72,D/2-.056,0xc9dde2);cy(.035,.13,.36,.81,0,0x6f927d);break;
    case"toilet":b(W-.08,.42,.2,0,.4,D/2-.14,WHITE);b(W-.04,.03,.22,0,.82,D/2-.14,WHITE);b(.05,.02,.03,0,.85,D/2-.14,METAL);
      b(.22,.36,.42,0,0,D/2-.42,WHITE);cy(.19,.1,0,.32,D/2-.5,WHITE);b(.36,.1,.24,0,.32,D/2-.34,WHITE);
      cy(.195,.03,0,.42,D/2-.5,0xe2ddd2);b(.37,.03,.24,0,.42,D/2-.34,0xe2ddd2);b(.3,.012,.4,0,0,-D/2+.24,0x9fb8b4);break;
    // leans on nothing: two uprights on feet, rungs, and three folded towels
    case"towels":for(const sx of[-1,1]){b(.035,H,.035,sx*(W/2-.05),0,.05,WOOD);b(.05,.03,.34,sx*(W/2-.05),0,.02,WOOD)}
      for(const y of[.35,.72,1.09,1.46])b(W-.12,.03,.03,0,y,.05,WOOD);
      for(const[y,h,c]of[[.42,.33,0xf1efe9],[.8,.32,0x7fa3a0],[1.14,.35,0xd9b48a]])b(.3,h,.07,0,y,.05,c);break;
    // you step on from the front and face the console at the back
    case"treadmill":b(W-.12,.14,D-.1,0,.03,0,0x3a3f44);b(W-.34,.02,D-.24,0,.165,-.04,BLACK);for(const sx of[-1,1])b(.08,.03,D-.16,sx*(W/2-.12),.17,0,METAL);
      b(W-.14,.16,.34,0,.06,D/2-.24,0x4a5157);for(const sx of[-1,1]){b(.05,1,.07,sx*(W/2-.13),.17,D/2-.2,METAL);b(.045,.045,.5,sx*(W/2-.13),.93,D/2-.42,BLACK)}
      b(W-.2,.3,.07,0,1.03,D/2-.18,BLACK);b(.42,.17,.012,0,1.1,D/2-.221,0x3f8f8a);b(W-.24,.05,.05,0,1,D/2-.26,METAL);break;
    case"bike":b(W-.08,.05,.08,0,0,-D/2+.16,BLACK);b(W-.08,.05,.08,0,0,D/2-.12,BLACK);b(.07,.07,D-.3,0,.05,0,0x3a3f44);
      bar(.25,.06,0,.36,D/2-.36,METAL);bar(.19,.075,0,.36,D/2-.36,0x3a3f44);b(.06,.62,.06,0,.1,-.2,METAL);b(.26,.07,.28,0,.72,-.24,BLACK);
      b(.06,.8,.06,0,.12,D/2-.22,METAL);b(.4,.04,.04,0,.94,D/2-.24,BLACK);for(const sx of[-1,1])b(.035,.035,.2,sx*.18,.95,D/2-.34,BLACK);
      b(.2,.14,.03,0,1.02,D/2-.2,BLACK);b(.15,.09,.01,0,1.045,D/2-.22,0x3f8f8a);b(.06,.06,.4,0,.34,.06,0x3a3f44);
      bar(.02,.34,0,.34,0,METAL);b(.09,.025,.13,.19,.4,0,BLACK);b(.09,.025,.13,-.19,.26,0,BLACK);break;
    // the bench runs front to back, the loaded bar on its stand at the head
    case"weights":b(.3,.08,1.05,0,.42,-.12,0x8a3f34);for(const z of[-.52,.26]){b(.06,.42,.06,0,0,z,0x3a3f44);b(.42,.05,.06,0,0,z,0x3a3f44)}b(.07,.05,.8,0,.37,-.12,0x3a3f44);
      for(const sx of[-1,1]){b(.06,1,.06,sx*.36,0,.42,0x3a3f44);b(.06,.05,.5,sx*.36,0,.42,0x3a3f44);b(.06,.1,.1,sx*.36,.96,.39,0x3a3f44)}
      b(.72,.05,.05,0,.2,.42,0x3a3f44);bar(.016,W-.06,0,1.02,.36,METAL);
      for(const sx of[-1,1]){bar(.2,.05,sx*.55,1.02,.36,BLACK);bar(.15,.045,sx*.605,1.02,.36,0x8a3f34);bar(.03,.03,sx*.645,1.02,.36,METAL)}break;
    case"dumbbells":for(const sx of[-1,1]){b(.06,H-.06,.06,sx*(W/2-.08),0,.1,0x3a3f44);b(.06,.05,D-.04,sx*(W/2-.08),0,0,0x3a3f44)}
      for(const[y,r,n]of[[.32,.075,4],[.7,.055,5]]){b(W-.1,.04,D-.16,0,y,0,0x4a5157);
        for(let k=0;k<n;k++){const x=-W/2+.22+k*(W-.44)/(n-1),y0=y+.04+r;b(.03,.03,.2,x,y0-.015,0,METAL);
          for(const sz of[-1,1])P.push({g:HV_CYL,m:mat(x,y0,sz*.11,0,r*2,.08,r*2,Math.PI/2,0),c:BLACK})}}break;
    case"yoga-mat":b(W-.3,.02,D-.2,0,0,0,0x6f927d);b(W-.42,.004,.03,0,.02,D/2-.3,0xdfe6d8);b(W-.42,.004,.03,0,.02,-D/2+.3,0xdfe6d8);
      b(.24,.1,.14,-.2,.02,D/2-.24,0xc9a46a);bar(.075,.4,.16,.095,D/2-.24,0x8a6a9a);break;
    default:b(W,H,D,0,0,0,WOOD);
  }
  return P;
}
function hvGeo(id){
  // (the board looks different with each card found: one shape for each album)
  const key=id==="postcard-board"&&typeof postcardBoardCards==="function"?id+":"+postcardBoardCards().join(","):id;
  if(!HV.geo.has(key)){const it=homeById.get(id);HV.geo.set(key,merge(hvParts(id,it.w*HOME_CELL,it.d*HOME_CELL,it.height)))}
  return HV.geo.get(key);
}
// the walls you've built, as one mesh in the room's own frame. low: cut off at knee height for DESIGN HOME, so what's behind
// them can be seen and tapped, with a dark top to read as a plan
function hvWallGeo(low){
  const P=[],C=HV_WALL[save.home.wall]||HV_WALL.plaster,TRIM=0xf1efe9,WOOD=0x8a6440,top=low?.45:HOME_WALL_H,
    b=(x0,x1,z0,z1,y0,y1,c)=>P.push({g:GEO.box,m:mat((x0+x1)/2-HOME_ORIGIN.x,(y0+y1)/2,(z0+z1)/2-HOME_ORIGIN.z,0,x1-x0,y1-y0,z1-z0),c});
  const leaves=homeDoorLeaves(save.home);
  for(const q of homeWallBoxes(save.home)){const w=q.w,x=w.dir==="x";
    // u runs along the wall from its start, v across it
    const at=(u0,u1,v0,v1,y0,y1,c)=>x?b(q.x0+u0,q.x0+u1,(q.z0+q.z1)/2+v0,(q.z0+q.z1)/2+v1,y0,y1,c):b((q.x0+q.x1)/2-v1,(q.x0+q.x1)/2-v0,q.z0+u0,q.z0+u1,y0,y1,c),
      L=x?q.x1-q.x0:q.z1-q.z0,T=HOME_WALL_T;
    if(w.kind==="wall"){at(0,L,-T,T,0,top,C);
      if(low)at(0,L,-T-.01,T+.01,top,top+.03,0x3a3f44);else{at(0,L,-T-.015,T+.015,0,.1,TRIM);at(0,L,-T-.015,T+.015,top,top+.04,TRIM)}
      continue}
    const door=w.kind==="door",F=door?WOOD:TRIM,h=low?.45:HOME_DOOR_H;
    at(0,L,-T,T,.02,.035,door?WOOD:0xcfc6b4);                                    // the threshold
    for(const u of[0,L-.07])at(u,u+.07,-T-.02,T+.02,0,h,F);
    if(!low){at(0,L,-T,T,h,HOME_WALL_H,C);at(0,L,-T-.02,T+.02,h-.07,h,F);at(0,L,-T-.015,T+.015,HOME_WALL_H,HOME_WALL_H+.04,TRIM)}
    if(door){const s=leaves.get(w);if(s){   // it stands open, flat against the wall beside it, the handle on the side you see
      // (v runs towards the greater row, but the lesser column)
      const k=x?s.side:-s.side,lay=(d0,d1,v0,v1,y0,y1,c)=>at(s.end?L+d0:-d1,s.end?L+d1:-d0,k>0?v0:-v1,k>0?v1:-v0,y0,y1,c);
      lay(.02,.86,T+.02,T+.06,.04,low?h:h-.09,0xa47a4c);if(!low)lay(.74,.8,T+.06,T+.085,.98,1.04,0x8b9196)}}
    else if(!low)for(let k=0;k<4;k++){const u=.07+k*.13,d=.52-Math.sqrt(Math.max(0,.52*.52-(.52-(k+.5)*.13)**2));   // the arch's shoulders
      at(u,u+.13,-T,T,h-.07-d,h-.07,C);at(L-u-.13,L-u,-T,T,h-.07-d,h-.07,C)}
  }
  if(!P.length)return null;
  // every upright face takes the light the back wall does, a shade darker side on and behind: by their own directions, one side
  // of a wall was white and the other slate grey, in the same paint
  const g=merge(P),n=g.attributes.normal.array,c=g.attributes.color.array;
  for(let i=0;i<n.length;i+=3){if(Math.abs(n[i+1])>.5)continue;
    const k=n[i+2]<-.5?1:n[i+2]>.5?.93:.96;n[i]=n[i+1]=0;n[i+2]=-1;c[i]*=k;c[i+1]*=k;c[i+2]*=k}
  return g;
}
function hvWallsDraw(){
  const g=hvWallGeo(HV.on);
  if(!HV.walls){if(!g)return;HV.walls=new THREE.Mesh(g,HV_MAT);HV.walls.position.copy(gW(HOME_ORIGIN.x,HOME_ORIGIN.z,HOME_ORIGIN.y));HV.walls.rotation.y=gYaw;
    // (not in the roof's shadow, like the back wall: in it they were grey beside the same paint)
    HV.walls.castShadow=true;HV.root.add(HV.walls)}
  else if(g){HV.walls.geometry.dispose();HV.walls.geometry=g}
  HV.walls.visible=!!g;
}
// the room's own finishes: a floor laid over the mezzanine's slab, and the back wall's paint behind it
function hvRoom(){
  if(HV.root)return;
  HV.root=new THREE.Group();scene.add(HV.root);
  const L=HOME_COLS*HOME_CELL,Dp=HOME_ROWS*HOME_CELL,cx=HOME_ORIGIN.x+L/2,cz=HOME_ORIGIN.z+Dp/2;
  HV.floor=new THREE.Mesh(GEO.box,new THREE.MeshLambertMaterial({color:HV_FLOOR.oak}));HV.floor.scale.set(L,.02,Dp+HOME_BACK);   // (to the back wall: it left a dark strip there)
  HV.floor.position.copy(gW(cx,cz+HOME_BACK/2,HOME_ORIGIN.y+.01));HV.floor.rotation.y=gYaw;HV.floor.receiveShadow=true;HV.floor.material.onBeforeCompile=hvUpstairs;HV.root.add(HV.floor);
  HV.wall=new THREE.Mesh(GEO.box,new THREE.MeshLambertMaterial({color:HV_WALL.plaster}));HV.wall.scale.set(L,4.95,.04);HV.wall.material.onBeforeCompile=hvUpstairs;
  HV.wall.position.copy(gW(cx,29.72,HOME_ORIGIN.y+2.5));HV.wall.rotation.y=gYaw;HV.root.add(HV.wall);
  // the design grid, half a metre a square, and the places kept clear shaded red
  const pts=[],at=(x,z)=>{const p=gW(HOME_ORIGIN.x+x*HOME_CELL,HOME_ORIGIN.z+z*HOME_CELL,HOME_ORIGIN.y+.035);pts.push(p.x,p.y,p.z)};
  for(let x=0;x<=HOME_COLS;x++){at(x,0);at(x,HOME_ROWS)}for(let z=0;z<=HOME_ROWS;z++){at(0,z);at(HOME_COLS,z)}
  const lg=new THREE.BufferGeometry();lg.setAttribute("position",new THREE.Float32BufferAttribute(pts,3));
  HV.grid=new THREE.Group();HV.grid.add(new THREE.LineSegments(lg,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.28})));
  const keep=new THREE.MeshBasicMaterial({color:0xd0503f,transparent:true,opacity:.28,depthWrite:false});
  for(const a of HOME_CLEAR){const m=new THREE.Mesh(GEO.box,keep);m.scale.set(a.w*HOME_CELL,.01,a.d*HOME_CELL);
    m.position.copy(gW(HOME_ORIGIN.x+(a.x+a.w/2)*HOME_CELL,HOME_ORIGIN.z+(a.z+a.d/2)*HOME_CELL,HOME_ORIGIN.y+.03));m.rotation.y=gYaw;HV.grid.add(m)}
  HV.grid.visible=false;HV.root.add(HV.grid);
  HV.ghost=new THREE.Mesh(hvGeo("stool"),HV_GHOST);HV.ghost.visible=false;HV.root.add(HV.ghost);
  HV.mark=new THREE.Mesh(GEO.box,new THREE.MeshBasicMaterial({color:0xe6b84a,transparent:true,opacity:.55,depthWrite:false}));HV.mark.visible=false;HV.root.add(HV.mark);
  // a wall's preview along the floor, and its two ends
  HV.line=new THREE.Mesh(GEO.box,new THREE.MeshBasicMaterial({transparent:true,opacity:.85,depthTest:false}));HV.dots=[0xe6b84a,0xffffff].map(c=>new THREE.Mesh(HV_CYL,new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:.85,depthTest:false})));
  for(const m of[HV.line,...HV.dots]){m.visible=false;m.renderOrder=3;HV.root.add(m)}
}
// the room as the save has it: called at the start, and after every change
function homeBuild(){
  hvRoom();
  for(const m of HV.meshes)HV.root.remove(m);HV.meshes.length=0;
  save.home.items.forEach((p,i)=>{const m=new THREE.Mesh(hvGeo(p.id),HV_MAT);m.position.copy(hvSpot(p.id,p.x,p.z,p.r));m.rotation.y=gYaw-p.r*Math.PI/2;
    m.castShadow=m.receiveShadow=true;m.userData.index=i;HV.root.add(m);m.updateMatrixWorld(true);HV.meshes.push(m)});
  HV.floor.material.color.setHex(HV_FLOOR[save.home.floor]||HV_FLOOR.oak);HV.wall.material.color.setHex(HV_WALL[save.home.wall]||HV_WALL.plaster);
  if(HV.pick>=save.home.items.length)HV.pick=-1;
  hvWallsDraw();hvMarks();
  // a guest waiting at home sits on (or stands by) what's there now
  if(typeof guestSync==="function"&&(GUEST.who||typeof PARTY!=="undefined"&&PARTY.active))guestSync();
}
// only inside the house (and on the way out of it): from the road the room would be a dozen draws for nothing
function hvShow(s){if(HV.root)HV.root.visible=s==="GARAGE"||s==="EXIT"||s==="LOAD"}

/* ---------- designing ---------- */
const hvCam=()=>{
  // steeply down over the room (66°), far enough back for it to fit the part of the screen above the panel, and aimed
  // so it sits there. On a wide screen from the railing side, the room's 21 m across; held upright, from its end, the
  // 21 m up the screen (from the railing side a phone saw it a third the size). camera.zoom widens the view when upright.
  // On a phone held sideways the panel stands at the left instead (index.html), and the room has the rest of the width
  const hd=$("hd"),beside=hd.offsetHeight>H*.6&&hd.offsetWidth<W*.6,pw=beside?(hd.offsetLeft+hd.offsetWidth)/W:0;
  const asp=W/H,t=Math.tan(25*Math.PI/180)/camera.zoom,ph=beside?0:Math.min(.58,(hd.offsetHeight+24)/H),tall=asp<.9,
    across=tall?7.2:12.8,up=tall?11.2:7.2,L=Math.max(across/(t*asp*(1-pw)),up/(t*(1-ph))),s=ph*L*t*.92,o=pw*L*t*asp;
  const look=tall?gW(HOME_ORIGIN.x+10.5+s,HOME_ORIGIN.z+5.5,HOME_ORIGIN.y):gW(HOME_ORIGIN.x+10.5+o,HOME_ORIGIN.z+5.5-s,HOME_ORIGIN.y),
    dir=(tall?gW(Math.cos(1.15),0,Math.sin(1.15)):gW(0,-Math.cos(1.15),Math.sin(1.15))).sub(gW(0,0,0));
  return{pos:look.clone().addScaledVector(dir,L),look};
};
function hvOpen(){
  // (not under the party's panel: Codex's review of #127)
  if(state!=="GARAGE"||HV.on||cuOpen()||tabIdle||typeof partyOpen==="function"&&partyOpen())return;
  HV.on=true;HV.sel=null;HV.pick=-1;HV.r=0;HV.at=HV.pin=HV.tap=HV.down=null;HV.ptrs.clear();HV.multi=false;HV.from=HV.pt=null;HV.undo=[];GO.stick[0]=GO.stick[1]=0;
  // the ceiling and the roof lift off, as in a dolls' house
  // (everything wholly above 8.3 m: the ceiling, its beams, lamps and light bars, and the roof)
  HV.roofs=HOUSE_MESHES.filter(m=>{if(!m.geometry.boundingBox)m.geometry.computeBoundingBox();return m.visible&&m.position.y+m.geometry.boundingBox.min.y>gY+8.3});
  for(const m of HV.roofs)m.visible=false;
  hvWallsDraw();HV.grid.visible=true;$("gui").classList.add("designing");show("hd",true);hvPanel();hvMarks();hvMsg(hvWalling()?hvToolHint():"");
  // snap directly over the mezzanine so the first frame frames the room instead of the garage floor
  const g=hvCam();camP.copy(g.pos);camL.copy(g.look);camera.position.copy(camP);camera.lookAt(camL);camera.fov=50;camera.updateProjectionMatrix();
  try{$("hdg_"+HV.group).focus({preventScroll:true})}catch(e){}
}
function hvClose(){
  if(!HV.on)return;HV.on=false;HV.sel=null;HV.pick=-1;HV.at=HV.pin=HV.tap=HV.from=HV.pt=null;HV.undo=[];hvWallsDraw();
  for(const m of HV.roofs)m.visible=true;HV.roofs=[];
  if(HV.grid)HV.grid.visible=false;$("gui").classList.remove("designing");show("hd",false);hvMarks();
  try{$("gDesign").focus({preventScroll:true})}catch(e){}
}
// a home saved by a newer version of the game is kept as it is, and not drawn or changed (js/core.js lifeRead): it looked
// like an empty room, with BUY off and nothing to say why
const hvLocked=()=>homeLocked();
const hvMsg=t=>{$("hdMsg").textContent=hvLocked()?"This home was saved by a newer version of the game. It's safe: reload the page to see it and change it.":t};
// the preview over the cell it stands on (green where the piece fits, red where it doesn't), and the picked piece's
// outline on the floor
function hvMarks(){
  if(!HV.ghost)return;
  const id=HV.sel||(HV.pick>=0?save.home.items[HV.pick].id:null),r=HV.sel?HV.r:HV.pick>=0?save.home.items[HV.pick].r:0;
  HV.ghost.visible=HV.on&&!!id&&!!HV.at;
  if(HV.ghost.visible){HV.ghost.geometry=hvGeo(id);HV.ghost.position.copy(hvSpot(id,HV.at.x,HV.at.z,r));HV.ghost.rotation.y=gYaw-r*Math.PI/2;
    HV_GHOST.color.setHex(homeFits(save.home,id,HV.at.x,HV.at.z,r,HV.sel?-1:HV.pick)?0x6fd08a:0xe0614f)}
  const p=HV.pick>=0?save.home.items[HV.pick]:null;HV.mark.visible=HV.on&&!!p;
  if(p){const q=homeRect(p.id,p.x,p.z,p.r);HV.mark.scale.set(q.w*HOME_CELL+.12,.012,q.d*HOME_CELL+.12);HV.mark.position.copy(hvSpot(p.id,p.x,p.z,p.r)).setY(gY+HOME_ORIGIN.y+.04);HV.mark.rotation.y=gYaw}
  if(HV.on&&!hvWalling()){$("hdTurn").textContent="TURN";$("hdSell").textContent="SELL";$("hdTurn").disabled=!HV.sel&&HV.pick<0;$("hdSell").disabled=HV.pick<0;hvBuyBtn()}
  hvWallMarks();
}

/* ---------- building walls (Life 2 step 3; the rules are js/home.js's) ---------- */
// Two taps make a wall, or one drag, and the next wall starts where it ended until STOP, or a tap on that same point. A door or
// an archway goes into the wall tapped, and REMOVE takes a wall out as far as its next corners. Walls are free, and the last
// ten changes can be undone
const HV_TOOLS=[["wall","Wall","Two points, or drag"],["door","Door","Tap a wall"],["arch","Archway","Tap a wall"],["remove","Remove","Wall or door"]];
const HV_UNDO=10;
const hvWalling=()=>HV.on&&HV.group==="walls";
const hvToolHint=()=>HV.tool==="wall"?(isTouch?"Tap where the wall starts, then where it ends":"Click where the wall starts, then where it ends"):HV.tool==="remove"?"Choose a wall or a door to take out":"Choose the wall it goes in";
const hvMetres=(a,b)=>((Math.abs(a.x-b.x)+Math.abs(a.z-b.z))*HOME_CELL).toFixed(1)+" m";
// where a pointer is on the floor, in cells: up to a metre outside the room counts as its edge
function hvPoint(cx,cy,touch){
  hvAimRay(cx,cy);hvPlane.constant=-(gY+HOME_ORIGIN.y);const p=hvRay.ray.intersectPlane(hvPlane,new V3());if(!p)return null;
  const l=hvLocal(p),x=(l.x-HOME_ORIGIN.x)/HOME_CELL,z=(l.z-HOME_ORIGIN.z)/HOME_CELL;
  if(x<-2||z<-2||x>HOME_COLS+2||z>HOME_ROWS+2)return null;
  if(HV.tool!=="wall")return{x:clamp(x,0,HOME_COLS),z:clamp(z,0,HOME_ROWS)};
  // a finger covers two squares on a phone, so it takes the line of a wall, a corner or a side of the room that's a square away
  const pull=(v,lines)=>{let best=Math.round(v),far=1.3;if(touch)for(const k of lines)if(Math.abs(k-v)<far){far=Math.abs(k-v);best=k}return best};
  const xs=[0,HOME_COLS],zs=[HOME_WALL_FRONT,HOME_ROWS],top=HOME_CLEAR[1];
  // (the top of the stairs, only beside it)
  if(x<top.w+2&&z>top.z-2){xs.push(top.w);zs.push(top.z,top.z+top.d)}
  for(const w of save.home.walls||[])if(w.dir==="x"){zs.push(w.z);xs.push(w.x,w.x+w.len)}else{xs.push(w.x);zs.push(w.z,w.z+w.len)}
  return{x:clamp(pull(x,xs),0,HOME_COLS),z:clamp(pull(z,zs),HOME_WALL_FRONT,HOME_ROWS)};
}
// the wall's end: straight along or across from its start, whichever the point is further that way
function hvEnd(){
  const a=HV.from,p=HV.pt;if(!a||!p)return p;
  return Math.abs(p.x-a.x)>=Math.abs(p.z-a.z)?{x:p.x,z:a.z}:{x:a.x,z:p.z};
}
// what the tool would do at the point: the walls it would leave, why it can't, and the part of the floor it's about
function hvWallTry(){
  const h=save.home,p=HV.pt,none={walls:h.walls||[],why:"",a:null,b:null};if(!p)return none;
  if(HV.tool==="wall"){const e=hvEnd();return HV.from&&(e.x!==HV.from.x||e.z!==HV.from.z)?{...wallAdd(h,HV.from.x,HV.from.z,e.x,e.z),a:HV.from,b:e}:none}
  const ends=(w,from,end)=>w.dir==="x"?{a:{x:from,z:w.z},b:{x:end,z:w.z}}:{a:{x:w.x,z:from},b:{x:w.x,z:end}};
  if(HV.tool==="remove"){const s=wallStretch(h,p.x,p.z);return{...wallRemove(h,p.x,p.z),...(s?ends(s.w,s.from,s.end):{a:null,b:null})}}
  const r=wallOpen(h,HV.tool,p.x,p.z),w=r.why?wallNear(h,p.x,p.z):r.walls.find(v=>v.kind===HV.tool&&!(h.walls||[]).some(o=>o.kind===v.kind&&o.dir===v.dir&&o.x===v.x&&o.z===v.z));
  if(!w)return{...r,a:null,b:null};
  if(!r.why)return{...r,...ends(w,wallFrom(w),wallFrom(w)+w.len)};
  const m=wallAlong(w,p.x,p.z);return{...r,...ends(w,Math.max(wallFrom(w),m-1),Math.min(wallFrom(w)+w.len,m+1))};
}
function hvWallMarks(){
  const on=hvWalling(),y=HOME_ORIGIN.y+.06,spot=(m,p)=>m.position.copy(gW(HOME_ORIGIN.x+p.x*HOME_CELL,HOME_ORIGIN.z+p.z*HOME_CELL,y));
  HV.line.visible=false;for(const d of HV.dots)d.visible=false;if(!on)return;
  const t=hvWallTry(),wall=HV.tool==="wall";
  if(t.a&&t.b){const L=(Math.abs(t.a.x-t.b.x)+Math.abs(t.a.z-t.b.z))*HOME_CELL,along=t.a.z===t.b.z;
    HV.line.visible=true;HV.line.scale.set(along?L:.26,.05,along?.26:L);HV.line.rotation.y=gYaw;spot(HV.line,{x:(t.a.x+t.b.x)/2,z:(t.a.z+t.b.z)/2});HV.line.position.y+=.45;
    HV.line.material.color.setHex(t.why||HV.tool==="remove"?0xe0614f:0x2fae5c)}
  if(wall)[HV.from,hvEnd()].forEach((p,i)=>{const d=HV.dots[i];d.visible=!!p;if(p){d.scale.set(i?.3:.44,.05,i?.3:.44);spot(d,p)}});
  const b=$("hdBuy");$("hdTurn").textContent="UNDO";$("hdTurn").disabled=!HV.undo.length;$("hdSell").textContent="STOP";$("hdSell").disabled=!HV.from;
  b.textContent=wall?(HV.from?"BUILD TO HERE":"START HERE"):HV.tool==="remove"?"TAKE IT OUT":HV.tool==="door"?"PUT DOOR HERE":"PUT ARCHWAY HERE";
  b.disabled=!HV.pt||hvLocked()||!wall&&!!t.why;
}
// a new set of walls, with the old one kept to go back to, and a word if part of the room has been closed off
function hvWallsTo(walls,said){
  const was=save.home.walls||[];
  if(!homeWallsSet(walls)){hvMsg(hvLocked()?"":"Your save has no room for more walls");beep(220);return false}
  HV.undo.push(was);if(HV.undo.length>HV_UNDO)HV.undo.shift();
  homeBuild();hvWallSaid(said);beep(760);return true;
}
function hvWallSaid(said){const n=homeClosed(save.home);hvMsg(said+(n?" · "+(n===1?"One part has":n+" parts have")+" no way in: add a door":""))}
function hvWallCommit(){
  if(!HV.pt)return;
  if(HV.tool==="wall"){const e=hvEnd();
    if(!HV.from){HV.from=e;hvMsg(isTouch?"Now tap where it ends":"Now click where it ends");hvMarks();return}
    if(e.x===HV.from.x&&e.z===HV.from.z){hvWallStop();return}}
  const t=hvWallTry();
  if(t.why){hvMsg(t.why);beep(220);hvMarks();return}
  const said=HV.tool==="wall"?"Wall built · "+hvMetres(t.a,t.b):HV.tool==="remove"?"Taken out":HV.tool==="door"?"Door put in":"Archway put in";
  if(hvWallsTo(t.walls,said)&&HV.tool==="wall"){HV.from=t.b;HV.pt=t.b}
  hvMarks();
}
function hvWallStop(){HV.from=null;hvMsg(hvToolHint());hvMarks()}
function hvUndo(){
  if(!HV.undo.length)return;const walls=HV.undo[HV.undo.length-1];HV.from=null;
  if(homeWallsSet(walls)){HV.undo.pop();homeBuild();hvWallSaid("Undone")}else{hvMsg(wallsWhy(walls,save.home.items)||"It can't be undone");beep(220)}
  hvMarks();
}
// BUY places the chosen piece where its preview stands (MOVE HERE, for a placed piece picked): there was no button,
// only a click on the floor, so the room couldn't be furnished at all with the keyboard or a controller
function hvBuyBtn(){
  const b=$("hdBuy"),it=HV.sel?homeById.get(HV.sel):null;
  b.textContent=it?"BUY · "+fmtCr(it.price)+" CR":HV.pick>=0?"MOVE HERE":"BUY";
  b.disabled=!HV.at||!it&&HV.pick<0||hvLocked();
}
// a first place for the preview when a piece is chosen: the free spot nearest the middle of the room, else the middle
function hvStart(id,r){
  const q=homeRect(id,0,0,r),cx=Math.round((HOME_COLS-q.w)/2),cz=Math.round((HOME_ROWS-q.d)/2);
  let best=null,far=Infinity;
  for(let z=0;z+q.d<=HOME_ROWS;z++)for(let x=0;x+q.w<=HOME_COLS;x++){const d=Math.hypot(x-cx,z-cz);
    if(d<far&&homeFits(save.home,id,x,z,r,HV.sel?-1:HV.pick)){far=d;best={x,z}}}
  return best||{x:cx,z:cz};
}
// the left stick: a square at a time, about six a second while it's held over
function hvStick(g){
  const x=g.axes[0]||0,y=g.axes[1]||0,now=performance.now();
  if(Math.hypot(x,y)<.5){HV.stickAt=0;return}
  if(HV.stickAt&&now-HV.stickAt<160)return;HV.stickAt=now;
  Math.abs(x)>Math.abs(y)?hvNudge(Math.sign(x),0):hvNudge(0,Math.sign(y));
}
// the step on the grid from o that goes most nearly (sx,sy) on the screen, spot giving a square's place in the world
function hvWay(sx,sy,at,spot){
  camera.updateMatrixWorld();
  const scr=(x,z)=>{const v=spot(x,z).project(camera);return[v.x,-v.y]},o=scr(at.x,at.z);
  let best=null,dot=0;
  for(const[dx,dz]of[[1,0],[-1,0],[0,1],[0,-1]]){const s=scr(at.x+dx,at.z+dz),vx=s[0]-o[0],vy=s[1]-o[1],L=Math.hypot(vx,vy)||1,k=(vx*sx+vy*sy)/L;
    if(k>dot){dot=k;best=[dx,dz]}}
  return best;
}
// the arrow keys and the left stick move the preview a square at a time, in the direction they point on screen
function hvNudge(sx,sy){
  if(hvWalling()){
    if(!HV.pt)HV.pt={x:HOME_COLS/2,z:10};
    const d=hvWay(sx,sy,HV.pt,(x,z)=>gW(HOME_ORIGIN.x+x*HOME_CELL,HOME_ORIGIN.z+z*HOME_CELL,HOME_ORIGIN.y));
    if(d)HV.pt={x:clamp(Math.round(HV.pt.x)+d[0],0,HOME_COLS),z:clamp(Math.round(HV.pt.z)+d[1],HOME_WALL_FRONT,HOME_ROWS)};
    hvMarks();return}
  const id=HV.sel||(HV.pick>=0?save.home.items[HV.pick].id:null);if(!id)return;
  const r=HV.sel?HV.r:save.home.items[HV.pick].r,q=homeRect(id,0,0,r);
  if(!HV.at){const p=HV.pick>=0&&!HV.sel?save.home.items[HV.pick]:null;HV.at=p?{x:p.x,z:p.z}:hvStart(id,r)}
  const best=hvWay(sx,sy,HV.at,(x,z)=>hvSpot(id,x,z,r));
  if(!best)return;
  HV.at={x:clamp(HV.at.x+best[0],0,HOME_COLS-q.w),z:clamp(HV.at.z+best[1],0,HOME_ROWS-q.d)};HV.pin={...HV.at};HV.tap=null;hvMarks();
}
// where a pointer meets the room's floor: the cell a piece would stand on, centred there (null off the floor)
const hvRay=new THREE.Raycaster(),hvNdc=new THREE.Vector2(),hvPlane=new THREE.Plane(new V3(0,1,0),0);
// (picking goes by where the pieces stand now, even before a frame has drawn them there)
function hvAimRay(cx,cy){camera.updateMatrixWorld();hvNdc.set(cx/W*2-1,-(cy/H)*2+1);hvRay.setFromCamera(hvNdc,camera)}
function hvAim(cx,cy){
  hvAimRay(cx,cy);
  const hit=hvRay.intersectObjects(HV.meshes,false)[0];
  hvPlane.constant=-(gY+HOME_ORIGIN.y);const p=hvRay.ray.intersectPlane(hvPlane,new V3());
  if(!p)return{hit};const l=hvLocal(p),fx=(l.x-HOME_ORIGIN.x)/HOME_CELL,fz=(l.z-HOME_ORIGIN.z)/HOME_CELL;
  if(fx<0||fz<0||fx>HOME_COLS||fz>HOME_ROWS)return{hit};
  const id=HV.sel||(HV.pick>=0?save.home.items[HV.pick].id:"stool"),r=HV.sel?HV.r:HV.pick>=0?save.home.items[HV.pick].r:0,q=homeRect(id,0,0,r);
  return{hit,raw:{x:fx,z:fz},cell:{x:clamp(Math.round(fx-q.w/2),0,HOME_COLS-q.w),z:clamp(Math.round(fz-q.d/2),0,HOME_ROWS-q.d)}};
}
// a tap or a click in the room. With a piece from the catalogue, a click or a touch puts it there to look at; a second on
// the same spot, or BUY, buys it (a click used to buy at once, while the help said to press BUY; Codex's audit). With
// a placed piece picked: the same, to move it. Otherwise a tap on a piece picks it
function hvTap(cx,cy,touch){
  if(hvWalling()){const p=hvPoint(cx,cy,touch);if(p){HV.pt=p;hvWallCommit()}return}
  const a=hvAim(cx,cy);
  if(!HV.sel&&a.hit&&a.hit.object.userData.index!==HV.pick){HV.pick=a.hit.object.userData.index;HV.at=HV.pin=null;HV.tap=null;
    const p=save.home.items[HV.pick];hvMsg(homeById.get(p.id).name+" · TURN, SELL, or tap the floor to move it");hvMarks();return}
  // off the floor: a touch waiting for its second tap is cancelled too, or a later single tap on that cell would buy
  if(!a.cell){HV.tap=null;if(!a.hit){HV.pick=-1;HV.at=HV.pin=null;hvMsg("");hvMarks()}return}
  if(!HV.sel&&HV.pick<0){hvMsg("Choose a piece, or tap one in the room");return}
  // the second click or tap anywhere on the piece shown confirms it there (the same cell exactly was asked for, and a
  // few pixels on, or the camera still settling, gave the next one along)
  const id=HV.sel||save.home.items[HV.pick].id,r=HV.sel?HV.r:save.home.items[HV.pick].r,q=homeRect(id,0,0,r),T=HV.tap;
  if(T&&a.raw.x>=T.x&&a.raw.x<T.x+q.w&&a.raw.z>=T.z&&a.raw.z<T.z+q.d){HV.at={...T};HV.tap=null;hvCommit();return}
  HV.at=a.cell;HV.pin={...a.cell};HV.tap=a.cell;
  hvMsg((touch?"Tap":"Click")+" again or press "+(HV.sel?"BUY to buy it":"MOVE HERE to move it")+" here");hvMarks();
}
const HV_FULL="Your save has no room for that. Sell a piece or take out a wall first";
function hvCommit(){
  if(hvWalling()){hvWallCommit();return}
  const c=HV.at;if(!c)return;
  if(HV.sel){const it=homeById.get(HV.sel);
    if(save.cr<it.price){hvMsg("You need "+fmtCr(it.price-save.cr)+" more CR");return}
    if(save.home.items.length>=HOME_CAP){hvMsg("The room holds "+HOME_CAP+" pieces at most");return}
    if(!homeFits(save.home,HV.sel,c.x,c.z,HV.r)){hvMsg("It doesn't fit there");beep(220);return}
    if(homePlace(HV.sel,c.x,c.z,HV.r)){HV.at=hvStart(HV.sel,HV.r);HV.pin={...HV.at};homeBuild();hvPanel();hvMsg(it.name+" · −"+fmtCr(it.price)+" CR");beep(760)}
    else if(homeEditable()){hvMsg(HV_FULL);beep(220)}
  }else if(HV.pick>=0){const p=save.home.items[HV.pick];
    if(homeMove(HV.pick,c.x,c.z)){HV.at=HV.pin=null;homeBuild();hvMsg("Moved")}else{hvMsg(homeEditable()&&homeFits(save.home,p.id,c.x,c.z,p.r,HV.pick)?HV_FULL:"It doesn't fit there");beep(220)}
  }
  hvMarks();
}
function hvTurn(){
  if(hvWalling()){hvUndo();return}
  // (turned, a piece waits for a new confirmation: a click from before paid for it facing the other way; Codex's audit)
  HV.tap=null;
  if(HV.sel){HV.r=(HV.r+1)%4;hvMarks();return}
  if(HV.pick>=0){if(homeTurn(HV.pick)){homeBuild();hvMsg("Turned")}else hvMsg("No room to turn it here")}
  hvMarks();
}
function hvSell(){
  if(hvWalling()){if(HV.from)hvWallStop();return}
  if(HV.pick<0)return;const it=homeById.get(save.home.items[HV.pick].id);
  if(homeSell(HV.pick)){HV.pick=-1;HV.at=HV.pin=null;homeBuild();hvPanel();hvMsg("Sold · +"+fmtCr(Math.floor(it.price*.75))+" CR")}
}
// the panel: the groups, then the pieces in the chosen one (or the room's walls and floor)
function hvPanel(){
  // drawn afresh each time: a button of the panel that had the focus gives it to its new self, so keyboard use carries on
  // from where it was (choosing a card used to drop the focus, and Tab started again from the top)
  const fo=/** @type {HTMLElement} */ (document.activeElement),key=fo&&$("hd").contains(fo)?fo.dataset.k:"";
  // (and scrolled along to where they were: on a phone, choosing a tab at the far end went back to the first)
  const rows=[$("hdGroups"),$("hdList")],was=rows.map(r=>r.scrollLeft),group=HV.drawn;hvPanelDraw();HV.drawn=HV.group;
  rows[0].scrollLeft=was[0];if(group===HV.group)rows[1].scrollLeft=was[1];
  if(key){const n=/** @type {HTMLElement} */ ($("hd").querySelector('[data-k="'+key+'"]'));if(n)n.focus({preventScroll:true})}
  hvMore();
}
// a row with more to scroll to fades out at that end: on a phone WALLS & DOORS was off the screen with nothing to say so
function hvMore(){for(const r of[$("hdGroups"),$("hdList")]){r.classList.toggle("lessL",r.scrollLeft>4);r.classList.toggle("lessR",r.scrollLeft+r.clientWidth<r.scrollWidth-4)}}
function hvPanelDraw(){
  const g=$("hdGroups");g.textContent="";
  for(const[k,label]of HV_GROUPS){if(k==="walls"?!homeRoomsOn():k!=="room"&&!HOME_ITEMS.some(it=>it.group===k&&homeSold(it)))continue;const t=document.createElement("button");t.className="hdt"+(k===HV.group?" on":"");t.id="hdg_"+k;t.dataset.k="g:"+k;t.textContent=label;
    t.setAttribute("aria-pressed",String(k===HV.group));t.onclick=()=>{HV.group=k;HV.sel=null;HV.at=HV.pin=HV.tap=HV.from=HV.pt=null;if(k==="walls")HV.pick=-1;hvPanel();hvMarks();hvMsg(k==="walls"?hvToolHint():"")};g.appendChild(t)}
  const l=$("hdList");l.textContent="";
  if(HV.group==="walls"){
    for(const[k,name,how]of HV_TOOLS){const b=document.createElement("button");b.className="hdc hdw"+(HV.tool===k?" on":"");b.dataset.k="w:"+k;b.setAttribute("aria-pressed",String(HV.tool===k));
      b.innerHTML="<b></b><em></em>";b.children[0].textContent=name;b.children[1].textContent=how;
      b.onclick=()=>{HV.tool=k;HV.from=HV.pt=null;hvPanel();hvMarks();hvMsg(hvToolHint())};l.appendChild(b)}
    return;
  }
  if(HV.group==="room"){
    const FIN=/** @type {[string,string[],Object<string,number>][]} */([["Walls",HOME_WALLS,HV_WALL],["Floor",HOME_FLOORS,HV_FLOOR]]);
    for(const[kind,list,cols]of FIN){
      const lab=document.createElement("span");lab.className="hdk";lab.textContent=kind;l.appendChild(lab);
      for(const f of list){const b=document.createElement("button"),now=kind==="Walls"?save.home.wall===f:save.home.floor===f;
        b.className="hdc hdf"+(now?" on":"");b.dataset.k="f:"+kind+":"+f;b.setAttribute("aria-pressed",String(now));b.innerHTML='<i style="background:#'+cols[f].toString(16).padStart(6,"0")+'"></i>'+f.toUpperCase();
        b.onclick=()=>{if(kind==="Walls"?homeFinish(f,save.home.floor):homeFinish(save.home.wall,f)){homeBuild();hvPanel()}else if(homeEditable()){hvMsg(HV_FULL);beep(220)}};l.appendChild(b)}}
    return;
  }
  for(const it of HOME_ITEMS){if(it.group!==HV.group)continue;
    const b=document.createElement("button"),fx=it.effect==="rest"?"Better rest":it.effect==="snack"?"SNACK at home":it.effect==="play"?"PLAY at home":homeBodyText(it.id);
    // the postcard board: only once you've found a card, and its comfort grows with the album (js/home.js)
    const locked=typeof homeItemUnlocked==="function"&&!homeItemUnlocked(it.id),cards=it.id==="postcard-board"?postcardBoardCards().length:0;
    b.className="hdc"+(HV.sel===it.id?" on":"")+(save.cr<it.price||locked?" dim":"");b.dataset.k="i:"+it.id;b.setAttribute("aria-pressed",String(HV.sel===it.id));b.disabled=locked;
    b.innerHTML="<b></b><span></span><em></em>";b.children[0].textContent=it.name;b.children[1].textContent=fmtCr(it.price)+" CR";
    b.children[2].textContent=locked?"Find a postcard first":it.id==="postcard-board"?"Comfort +"+(it.comfort+Math.min(8,cards))+" with your "+cards+" card"+(cards===1?"":"s"):fx||"Comfort +"+it.comfort;
    b.onclick=()=>{HV.sel=HV.sel===it.id?null:it.id;HV.pick=-1;HV.r=0;HV.tap=null;HV.at=HV.sel?hvStart(HV.sel,0):null;HV.pin=HV.at&&{...HV.at};hvPanel();hvMarks();
      hvMsg(HV.sel?(isTouch?"Tap the floor to put it there, then BUY · TURN to turn it":"Click the floor or move it with the arrow keys, then BUY (or click again) · TURN or R to turn"):"")};l.appendChild(b)}
}
function hvInit(){
  for(const r of[$("hdGroups"),$("hdList")])r.addEventListener("scroll",hvMore,{passive:true});addEventListener("resize",()=>{if(HV.on)hvMore()});
  $("gDesign").onclick=hvOpen;$("hdDone").onclick=hvClose;$("hdBuy").onclick=()=>{HV.tap=null;hvCommit()};$("hdTurn").onclick=hvTurn;$("hdSell").onclick=hvSell;
  const cv=$("c");
  // in front of the garage's own handlers (which turn the view round the car): while designing, the room has the pointer
  // A tap is one pointer going down and up in about the same place. A second finger on the glass cancels the tap in
  // progress and any touch waiting for its second, until every finger is off (a two-finger drag used to count: one
  // finger's release was measured from where the other went down, which could confirm a waiting touch and buy)
  // (the main button only, with a mouse: two middle clicks bought a bed; Codex's audit)
  cv.addEventListener("pointerdown",e=>{if(!HV.on)return;e.stopImmediatePropagation();if(e.pointerType==="mouse"&&e.button!==0)return;HV.ptrs.add(e.pointerId);
    try{cv.setPointerCapture(e.pointerId)}catch(err){}
    if(HV.ptrs.size>1){HV.down=null;HV.multi=true;if(HV.tap||HV.from){if(hvWalling())hvWallStop();else{HV.tap=null;hvMsg("");hvMarks()}}return}
    HV.down={id:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType!=="mouse"}},true);
  // the mouse's preview follows it over the floor, and goes when it leaves the floor, where a click places nothing
  cv.addEventListener("pointermove",e=>{if(!HV.on)return;e.stopImmediatePropagation();
    // (a wall drawn in one drag: it starts where the finger, or the mouse button, went down)
    if(hvWalling()){const d=HV.down,touch=e.pointerType!=="mouse";if(d&&d.id!==e.pointerId||HV.multi)return;
      if(d&&HV.tool==="wall"&&!d.drag&&Math.hypot(e.clientX-d.x,e.clientY-d.y)>=12){const a=hvPoint(d.x,d.y,touch);if(a){d.drag=true;HV.from=a}}
      if(d?.drag||!touch){const p=hvPoint(e.clientX,e.clientY,touch);if(p){HV.pt=p;hvMarks();if(d?.drag)hvMsg(hvMetres(HV.from,hvEnd()))}}
      return}
    if(e.pointerType==="mouse"&&(HV.sel||HV.pick>=0)){const c=hvAim(e.clientX,e.clientY).cell||HV.pin;
      if(c?!HV.at||HV.at.x!==c.x||HV.at.z!==c.z:HV.at){HV.at=c;hvMarks()}}},true);
  // (off the floor, or on the way to BUY, it goes back to the spot clicked, or where it was put; it used to go
  // altogether, and BUY went grey as the mouse reached it)
  cv.addEventListener("pointerleave",e=>{if(HV.on&&e.pointerType==="mouse"&&(HV.sel||HV.pick>=0)){HV.at=HV.pin;hvMarks()}});
  const up=e=>{HV.ptrs.delete(e.pointerId);if(!HV.on)return;e.stopImmediatePropagation();
    const d=HV.down,multi=HV.multi;if(!HV.ptrs.size)HV.multi=false;
    if(!d||d.id!==e.pointerId)return;HV.down=null;
    if(d.drag){if(e.type==="pointerup"&&!multi&&HV.from){hvWallCommit();HV.from=null;hvMarks()}else hvWallStop();return}
    if(e.type==="pointerup"&&!multi&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<12)hvTap(e.clientX,e.clientY,d.touch)};
  cv.addEventListener("pointerup",up,true);cv.addEventListener("pointercancel",up,true);
  cv.addEventListener("wheel",e=>{if(HV.on){e.stopImmediatePropagation();e.preventDefault()}},{capture:true,passive:false});
  // the keys: R turns, Delete sells the picked piece, Escape lets go of a piece or ends designing. No other handler
  // hears a key meanwhile (the garage's Enter drives off, even on a focused button of the panel), though Tab, Space and
  // Enter still work the panel's buttons, that being their default. The cloud dialog, and typing, keep their own keys
  addEventListener("keydown",e=>{const t=/** @type {HTMLElement} */ (e.target);
    if(!HV.on||tabIdle||clOverlayOpen()||t&&(/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||t.isContentEditable))return;
    const k=e.key.toLowerCase();e.stopImmediatePropagation();
    // (an arrow held down moves on, square by square)
    const arrow={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k];
    if(arrow){e.preventDefault();hvNudge(arrow[0],arrow[1]);return}
    if(k==="tab"||k===" "||k==="enter"||e.repeat)return;
    if(k==="z"&&hvWalling()){e.preventDefault();hvUndo()}else if(k==="r"){e.preventDefault();if(!hvWalling())hvTurn()}else if(k==="delete"||k==="backspace"){e.preventDefault();hvSell()}
    else if(k==="escape"){e.preventDefault();if(hvWalling()&&HV.from)hvWallStop();else if(HV.sel||HV.pick>=0){HV.sel=null;HV.pick=-1;HV.at=HV.pin=null;hvPanel();hvMarks();hvMsg("")}else hvClose()}},true);
}
hvInit();
