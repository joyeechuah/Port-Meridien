// Port Meridien: The island: terrain, the road network, scenery, the house, the dealership, plants, the sea and the roadside.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope (see docs/CODE_LAYOUT.md).
"use strict";
if(window.__gameOff)throw window.__gameOff;
/* ================================================================ TERRAIN
   Island shaped by a wobbly coast radius, hills from a few sine layers plus
   two peaks (Sa Talaia in the west, a smaller one in the south), flattened pads
   under the house and the old town. */
const HOUSE={x:430,z:-430};
const DEALER={x:722,z:84};
const TOWN={x:660,z:36};
function coastR(x,z){const a=Math.atan2(z,x);return 1050*(1+.12*Math.sin(3*a+.5)+.07*Math.sin(5*a+1.3)+.05*Math.sin(9*a))}
function hLand(x,z){
  return 20+12*Math.sin(x*.0042+1)*Math.cos(z*.0037+.4)+6*Math.sin(x*.0091+z*.0063)+3*Math.sin(z*.013+2)*Math.cos(x*.007)
    +58*Math.exp(-((x+260)**2+(z+160)**2)/150000)+26*Math.exp(-((x-120)**2+(z-430)**2)/90000);
}
function Hbase(x,z){
  const d=coastR(x,z)-Math.hypot(x,z);
  if(d<0)return lerp(1.4,-11,smooth(0,110,-d));
  return lerp(1.4,Math.max(2.2,hLand(x,z)),smooth(10,320,d));
}
const PADS=[{x:HOUSE.x+15,z:HOUSE.z,r0:40,r1:82},{x:TOWN.x+20,z:TOWN.z+30,r0:220,r1:320}];
PADS.forEach(p=>p.h=Hbase(p.x,p.z));
function Hf(x,z){
  let h=Hbase(x,z);
  for(const p of PADS){const dx=x-p.x,dz=z-p.z;if(dx*dx+dz*dz>p.r1*p.r1)continue;const m=1-smooth(p.r0,p.r1,Math.hypot(dx,dz));h=lerp(h,p.h,m)}
  return h;
}
function vegN(x,z){return Math.sin(x*.021)*Math.sin(z*.017)+.6*Math.sin((x-z)*.011)+.3*Math.sin(x*.05+z*.043)}
// smooth value noise for natural variation (0..1)
function vnoise(x,z){const xi=Math.floor(x),zi=Math.floor(z),xf=x-xi,zf=z-zi,u=xf*xf*(3-2*xf),v=zf*zf*(3-2*zf);
  const a=hash2(xi,zi),b=hash2(xi+1,zi),c=hash2(xi,zi+1),d=hash2(xi+1,zi+1);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v}
function fbm(x,z){return(vnoise(x,z)*.5+vnoise(x*2.03+5.2,z*2.03+1.3)*.25+vnoise(x*4.1+9.1,z*4.1+3.7)*.125+vnoise(x*8.3+2.8,z*8.3+7.4)*.0625)/.9375}
// Ibiza ground: pale beaches, red earth fields, golden dry grass, green
// garrigue scrub, dark pine-forest floor and bare limestone on steep slopes
const TCOL={sand:[.88,.81,.64],wet:[.70,.62,.48],red:[.60,.33,.21],grass:[.63,.55,.33],scrub:[.44,.46,.27],forest:[.29,.33,.19],needle:[.38,.31,.21],rock:[.62,.58,.51],cliff:[.70,.64,.53]};
function mixC(o,a,t){o[0]+=(a[0]-o[0])*t;o[1]+=(a[1]-o[1])*t;o[2]+=(a[2]-o[2])*t}
function terrainColor(x,z,h,slope,c){
  if(h<-.15){const t=smooth(-.15,-9,h);c.setRGB(lerp(.78,.10,t),lerp(.74,.28,t),lerp(.58,.36,t)).convertSRGBToLinear();return}
  const o=TCOL.sand.slice();
  if(h<1.1)mixC(o,TCOL.wet,smooth(1.1,.2,h));
  if(h>=2.4){
    const n=vegN(x,z),f=fbm(x*.011,z*.011),f2=fbm(x*.045+3,z*.045+7);
    const land=[0,0,0];
    // open country: patches of red earth (fields) and dry grass
    const g=TCOL.grass.slice();mixC(g,TCOL.red,smooth(.52,.68,f)*.9);
    land[0]=g[0];land[1]=g[1];land[2]=g[2];
    mixC(land,TCOL.scrub,smooth(-.15,.35,n)*.85);
    mixC(land,TCOL.forest,smooth(.4,.7,n));
    mixC(land,TCOL.needle,smooth(.55,.8,n)*smooth(.45,.7,f2)*.6);
    const t=smooth(2.4,4.2,h);mixC(o,land,t);
  }
  // steep ground shows the limestone underneath, paler near the sea
  if(slope>.28){const rk=h<14?TCOL.cliff:TCOL.rock;mixC(o,rk,smooth(.28,.62,slope))}
  const v=.86+.28*fbm(x*.09+1,z*.09+4);
  c.setRGB(o[0]*v,o[1]*v,o[2]*v).convertSRGBToLinear();
}
// fine ground detail (pebbles, grass blades, soil), tiled at two scales in the shader
function groundDetailTex(){
  const N=512,c=document.createElement("canvas");c.width=c.height=N;const x=c.getContext("2d");
  x.fillStyle="#d8d8d8";x.fillRect(0,0,N,N);
  const dot=(px,py,r,col)=>{for(const ox of [-N,0,N])for(const oy of [-N,0,N]){x.fillStyle=col;x.beginPath();x.arc(px+ox,py+oy,r,0,TAU);x.fill()}};
  for(let i=0;i<900;i++){const v=150+Math.random()*90|0;dot(Math.random()*N,Math.random()*N,6+Math.random()*26,`rgba(${v},${v},${v},.22)`)}
  for(let i=0;i<9000;i++){const v=Math.random()<.5?110+Math.random()*60|0:225+Math.random()*30|0;dot(Math.random()*N,Math.random()*N,.6+Math.random()*1.6,`rgba(${v},${v},${v-6},.55)`)}
  x.lineWidth=1.1;
  for(let i=0;i<5000;i++){const px=Math.random()*N,py=Math.random()*N,a=-Math.PI/2+(Math.random()-.5)*1.2,l=3+Math.random()*7,v=120+Math.random()*120|0;
    x.strokeStyle=`rgba(${v},${v},${v-10},.5)`;x.beginPath();x.moveTo(px,py);x.lineTo(px+Math.cos(a)*l,py+Math.sin(a)*l);x.stroke()}
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.LinearEncoding;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=renderer.capabilities.getMaxAnisotropy();return t;
}
// the terrain as it is actually drawn: the same triangles as the mesh, so the car,
// plants, walls and verges sit exactly on the ground you see
const TERR={SZ:0,SEG:0,h:null};
function meshH(x,z){
  if(!TERR.h)return groundH(x,z);
  const st=TERR.SZ/TERR.SEG,fx=(x+TERR.SZ/2)/st,fz=(z+TERR.SZ/2)/st,ix=Math.floor(fx),iz=Math.floor(fz);
  if(ix<0||iz<0||ix>=TERR.SEG||iz>=TERR.SEG)return groundH(x,z);
  const u=fx-ix,v=fz-iz,W=TERR.SEG+1,H=TERR.h,h00=H[iz*W+ix],h10=H[iz*W+ix+1],h01=H[(iz+1)*W+ix],h11=H[(iz+1)*W+ix+1];
  return u+v<=1?h00+(h10-h00)*u+(h01-h00)*v:h11+(h01-h11)*(1-u)+(h10-h11)*(1-v);
}
function buildTerrain(){
  const SZ=2800,SEG=isTouch?190:256;
  const g=new THREE.PlaneGeometry(SZ,SZ,SEG,SEG);g.rotateX(-Math.PI/2);
  const p=g.attributes.position,col=new Float32Array(p.count*3),c=new THREE.Color();
  TERR.SZ=SZ;TERR.SEG=SEG;TERR.h=new Float32Array(p.count);
  for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i),h=groundH(x,z);p.setY(i,h);TERR.h[i]=h}
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i),h=p.getY(i);
    const sl=Math.hypot(groundH(x+3,z)-groundH(x-3,z),groundH(x,z+3)-groundH(x,z-3))/6;
    terrainColor(x,z,h,sl,c);col[i*3]=c.r;col[i*3+1]=c.g;col[i*3+2]=c.b;
  }
  g.setAttribute("color",new THREE.BufferAttribute(col,3));g.computeVertexNormals();
  const tm=new THREE.MeshLambertMaterial({vertexColors:true,map:groundDetailTex()});
  // two scales of the detail texture so it does not visibly repeat; UVs are snapped per-tile
  // around cameraPosition in the vertex shader so fragment UVs stay small everywhere (no FP16 mosaic near the coast)
  tm.onBeforeCompile=sh=>{
    sh.vertexShader="varying vec2 vGroundUvA,vGroundUvB;\n"+sh.vertexShader.replace("#include <uv_vertex>",
      "#include <uv_vertex>\n"+
      "vec2 gOffA=floor(cameraPosition.xz/9.0)*9.0,gOffB=floor(cameraPosition.xz/53.0)*53.0;\n"+
      "vGroundUvA=vec2(position.x-gOffA.x,-(position.z-gOffA.y))/9.0;\n"+
      "vGroundUvB=vec2(position.x-gOffB.x,-(position.z-gOffB.y))/53.0+.37;");
    sh.fragmentShader="varying vec2 vGroundUvA,vGroundUvB;\n"+sh.fragmentShader.replace("#include <map_fragment>",
      "vec3 dA=texture2D(map,vGroundUvA).rgb,dB=texture2D(map,vGroundUvB).rgb;diffuseColor.rgb*=dA*dB*1.55;");
  };
  tm.customProgramCacheKey=()=>"terrain-detail-v2";
  const m=new THREE.Mesh(g,tm);
  m.receiveShadow=true;scene.add(m);
  buildSea();
}

/* ================================================================ MERGE HELPERS */
function merge(items){
  const P=[],N=[],C=[],U=[],I=[];let off=0;const col=new THREE.Color();
  for(const it of items){
    const g=it.g.clone();g.applyMatrix4(it.m);
    const p=g.attributes.position.array,n=g.attributes.normal.array,cnt=g.attributes.position.count,uv=g.attributes.uv;
    for(let i=0;i<p.length;i++)P.push(p[i]);
    for(let i=0;i<n.length;i++)N.push(n[i]);
    if(uv)for(let i=0;i<cnt*2;i++)U.push(uv.array[i]);else for(let i=0;i<cnt*2;i++)U.push(0);
    col.setHex(it.c);for(let i=0;i<cnt;i++)C.push(col.r,col.g,col.b);
    // a mirrored part (negative scale) would turn its faces inside out: reverse each triangle's corners
    const flip=it.m.determinant()<0;
    if(g.index){const a=g.index.array;for(let i=0;i<a.length;i+=3)flip?I.push(a[i]+off,a[i+2]+off,a[i+1]+off):I.push(a[i]+off,a[i+1]+off,a[i+2]+off)}
    else for(let i=0;i<cnt;i+=3)flip?I.push(i+off,i+2+off,i+1+off):I.push(i+off,i+1+off,i+2+off);
    off+=cnt;g.dispose();
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(P,3));
  geo.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(C,3));
  geo.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));
  geo.setIndex(I);return geo;
}
function mat(x,y,z,ry=0,sx=1,sy=1,sz=1,rx=0,rz=0){
  return new THREE.Matrix4().compose(new V3(x,y,z),new THREE.Quaternion().setFromEuler(new THREE.Euler(rx,ry,rz,"YXZ")),new V3(sx,sy,sz));
}
/* ================================================================ ROAD NETWORK
   1. Roads are drawn as curves and sampled every 4 m.
   2. Junction points are found where roads cross, and where a road end meets
      another road (T-junction). Ends that overshoot a crossing are trimmed.
   3. Every road passing a junction point gets a vertex there, then roads are
      cut at those vertices into edges between shared nodes.
   4. Each road gets a smoothed height profile (no sideways tilt, no bumps),
      and node heights are shared so junctions are level.
   5. The terrain is cut and filled to sit just under the roads. */
const RT={
  coast:{half:5.6,lanes:[2.5],spd:17,prio:3},
  highway:{half:9.2,lanes:[2,6.3],spd:25,prio:4},
  country:{half:4.8,lanes:[2.2],spd:14,prio:2},
  town:{half:5.2,lanes:[2.4],spd:10.5,prio:1},
  drive:{half:3.4,lanes:[1.4],spd:6,prio:0}
};
// lane offsets in RT are for driving on the right; SIDE() turns them to the side the player chose (-1 = left)
const SIDE=()=>save.side==="R"?1:-1;
const YO=.16,WALK_W=2.8;            // road surface above its bed; town pavement width beyond the kerb
const ROADS=[],NODES=[],EDGES=[];
const ringPt=a=>{const R=coastR(Math.cos(a),Math.sin(a))*.8;return[Math.cos(a)*R,Math.sin(a)*R]};
function addRoad(type,ctrl,closed){
  let pts;
  if(ctrl.length===2){
    const[a,b]=ctrl,L=Math.hypot(b[0]-a[0],b[1]-a[1]),n=Math.max(1,Math.ceil(L/4));pts=[];
    for(let k=0;k<=n;k++)pts.push({x:lerp(a[0],b[0],k/n),z:lerp(a[1],b[1],k/n)});
  }else{
    const curve=new THREE.CatmullRomCurve3(ctrl.map(p=>new V3(p[0],0,p[1])),!!closed,"centripetal");
    const n=Math.max(2,Math.ceil(curve.getLength()/4));
    pts=curve.getSpacedPoints(n).map(v=>({x:v.x,z:v.z}));
    if(closed)pts.pop();
  }
  ROADS.push({type,pts,closed:!!closed});
}
function defineRoads(){
  const ring=[];for(let k=0;k<30;k++){const a=k/30*TAU,R=coastR(Math.cos(a),Math.sin(a))*.8+Math.sin(k*1.7)*10;ring.push([Math.cos(a)*R,Math.sin(a)*R])}
  addRoad("coast",ring,true);
  addRoad("highway",[[-700,0],[-520,90],[-300,110],[-120,30],[60,-20],[260,-10],[430,30],[560,40]]);
  addRoad("town",[[560,40],[640,38],[720,36],[800,32],[880,20],[940,5]]);
  addRoad("country",[[-20,-850],[-90,-700],[-60,-560],[-170,-470],[-120,-360],[-250,-300],[-200,-200],[-300,-120],[-260,40],[-300,100]]);
  addRoad("country",[[60,-10],[40,120],[110,260],[60,400],[150,520],[90,650],[20,800]]);
  addRoad("country",[[260,-5],[240,-140],[310,-250],[290,-350],[310,-440],[360,-560],[340,-660],[384,-770]]);
  addRoad("country",[[-520,95],[-560,250],[-500,420],[-600,560],[-690,690]]);
  addRoad("town",[[560,-120],[760,-120]]);
  addRoad("town",[[560,190],[760,190]]);
  for(const x of [560,620,690,760])addRoad("town",[[x,-120],[x,190]]);
  // the drive starts at the garage floor's edge (the door), so the car rolls straight from the floor onto it; it
  // used to start a metre out, leaving a strip of sand to cross every time the car left the garage
  addRoad("drive",[[HOUSE.x,HOUSE.z],[372,-436],[312,-440]]);
  // The harbour lane: from where the town's avenue meets the coast road, down to the shore, ending 16 m short of the
  // pier (PIER.x0 is 1176). You park at the end and walk on between the bollards. It is a lane like the one to your
  // house, added last and starting exactly on that junction, so no other road, race, landmark or contract moves:
  // carrying the avenue itself on to the shore shifted the junction, a race route and four landmarks
  addRoad("drive",[[945.904,1.596],[975,2],[1020,0],[1080,0],[1135,0],[1160,0]]);
}
const segCount=R=>R.closed?R.pts.length:R.pts.length-1;
function projOnRoad(R,x,z){
  const n=R.pts.length;let best=null;
  for(let i=0;i<segCount(R);i++){
    const p=R.pts[i],q=R.pts[(i+1)%n],sx=q.x-p.x,sz=q.z-p.z,L2=sx*sx+sz*sz;
    const t=L2>0?clamp(((x-p.x)*sx+(z-p.z)*sz)/L2,0,1):0,px=p.x+sx*t,pz=p.z+sz*t,d=Math.hypot(x-px,z-pz);
    if(!best||d<best.d)best={i,t,d,x:px,z:pz};
  }
  return best;
}
function arcAt(R,pr){let s=0;for(let i=0;i<pr.i;i++){const p=R.pts[i],q=R.pts[i+1];s+=Math.hypot(q.x-p.x,q.z-p.z)}const p=R.pts[pr.i],q=R.pts[(pr.i+1)%R.pts.length];return s+pr.t*Math.hypot(q.x-p.x,q.z-p.z)}
function roadLen(R){let s=0;for(let i=0;i<R.pts.length-1;i++)s+=Math.hypot(R.pts[i+1].x-R.pts[i].x,R.pts[i+1].z-R.pts[i].z);return s}
function segX(p,q,r,s){
  const d=(q.x-p.x)*(s.z-r.z)-(q.z-p.z)*(s.x-r.x);if(Math.abs(d)<1e-9)return null;
  const t=((r.x-p.x)*(s.z-r.z)-(r.z-p.z)*(s.x-r.x))/d,u=((r.x-p.x)*(q.z-p.z)-(r.z-p.z)*(q.x-p.x))/d;
  return t>=0&&t<=1&&u>=0&&u<=1?{x:p.x+t*(q.x-p.x),z:p.z+t*(q.z-p.z)}:null;
}
const harbourLane=e=>e.type==="drive"&&e.pts[0].x>900&&e.pts[e.pts.length-1].x>900;   // the lane to the pier (the only other lane is the one to your house)
function buildNetwork(){
  defineRoads();
  const J=[];
  const addJ=(x,z)=>{for(const j of J)if(Math.hypot(j.x-x,j.z-z)<8)return j;const j={x,z};J.push(j);return j};
  // 1. crossings between different roads
  for(let a=0;a<ROADS.length;a++)for(let b=a+1;b<ROADS.length;b++){
    const A=ROADS[a],B=ROADS[b],na=A.pts.length,nb=B.pts.length;
    for(let i=0;i<segCount(A);i++){
      const p=A.pts[i],q=A.pts[(i+1)%na],x0=Math.min(p.x,q.x),x1=Math.max(p.x,q.x),z0=Math.min(p.z,q.z),z1=Math.max(p.z,q.z);
      for(let j=0;j<segCount(B);j++){
        const r=B.pts[j],s=B.pts[(j+1)%nb];
        if(Math.max(r.x,s.x)<x0||Math.min(r.x,s.x)>x1||Math.max(r.z,s.z)<z0||Math.min(r.z,s.z)>z1)continue;
        const X=segX(p,q,r,s);if(X)addJ(X.x,X.z);
      }
    }
  }
  // 2. trim open road ends that run less than 45 m past a crossing
  for(const R of ROADS){
    if(R.closed)continue;
    for(const atEnd of [false,true]){
      const len=roadLen(R);let pick=null;
      for(const j of J){const pr=projOnRoad(R,j.x,j.z);if(pr.d>1)continue;const s=arcAt(R,pr),gap=atEnd?len-s:s;if(gap>1&&gap<45&&(!pick||gap>pick.gap))pick={gap,pr,j}}
      if(!pick)continue;
      if(atEnd)R.pts=R.pts.slice(0,pick.pr.i+1).concat([{x:pick.j.x,z:pick.j.z}]);
      else R.pts=[{x:pick.j.x,z:pick.j.z}].concat(R.pts.slice(pick.pr.i+1));
    }
  }
  // 3. T-junctions: extend open ends onto the nearest other road
  for(const R of ROADS){
    if(R.closed)continue;
    for(const atEnd of [false,true]){
      const p=atEnd?R.pts[R.pts.length-1]:R.pts[0];
      if(J.some(j=>Math.hypot(j.x-p.x,j.z-p.z)<1))continue;
      let best=null;
      for(const B of ROADS){if(B===R)continue;const q=projOnRoad(B,p.x,p.z);if(q.d<60&&(!best||q.d<best.d))best=q}
      if(!best)continue;
      const j=addJ(best.x,best.z),d=Math.hypot(j.x-p.x,j.z-p.z);
      if(d<.3)continue;
      const n=Math.ceil(d/4),fill=[];for(let k=1;k<=n;k++)fill.push({x:lerp(p.x,j.x,k/n),z:lerp(p.z,j.z,k/n)});
      if(atEnd)R.pts.push(...fill);else R.pts=fill.reverse().concat(R.pts);
    }
  }
  // 4. put a vertex at every junction point a road passes within 7 m of
  for(const R of ROADS){
    const ins=[];
    for(const j of J){
      const n=R.pts.length;
      if(!R.closed){
        if(Math.hypot(R.pts[0].x-j.x,R.pts[0].z-j.z)<7){R.pts[0]={x:j.x,z:j.z,j};continue}
        if(Math.hypot(R.pts[n-1].x-j.x,R.pts[n-1].z-j.z)<7){R.pts[n-1]={x:j.x,z:j.z,j};continue}
      }
      const q=projOnRoad(R,j.x,j.z);if(q.d<7)ins.push({i:q.i,t:q.t,j});
    }
    ins.sort((a,b)=>b.i-a.i||b.t-a.t);
    for(const o of ins){
      const n=R.pts.length,P={x:o.j.x,z:o.j.z,j:o.j};
      if(o.t<.15&&!R.pts[o.i].j)R.pts[o.i]=P;
      else if(o.t>.85&&!R.pts[(o.i+1)%n].j)R.pts[(o.i+1)%n]=P;
      else R.pts.splice(o.i+1,0,P);
    }
  }
  // 5. smoothed height profile per road (closed roads wrap around)
  for(const R of ROADS){
    const n=R.pts.length;let ys=R.pts.map(p=>Hf(p.x,p.z));
    for(let pass=0;pass<3;pass++){
      const o=new Array(n);
      for(let i=0;i<n;i++){let s=0,c=0;for(let k=-8;k<=8;k++){let m=i+k;if(R.closed)m=(m+n)%n;else if(m<0||m>=n)continue;s+=ys[m];c++}o[i]=s/c}
      ys=o;
    }
    R.ys=ys.map(y=>Math.max(1.8,y));
  }
  // 6. cut into edges
  const nodeOfJ=new Map();
  const nodeFor=p=>{
    if(p.j){let n=nodeOfJ.get(p.j);if(!n){n={id:0,x:p.j.x,z:p.j.z,adj:[]};NODES.push(n);nodeOfJ.set(p.j,n)}return n}
    const n={id:0,x:p.x,z:p.z,adj:[],dead:true};NODES.push(n);return n;
  };
  ROADS.forEach((R,ri)=>{
    const n=R.pts.length;let cuts=[];
    for(let k=0;k<n;k++)if(R.pts[k].j)cuts.push(k);
    if(!R.closed){if(cuts[0]!==0)cuts.unshift(0);if(cuts[cuts.length-1]!==n-1)cuts.push(n-1)}
    if(R.closed&&!cuts.length){R.pts[0].j={x:R.pts[0].x,z:R.pts[0].z};cuts=[0]}
    const pieces=[];
    for(let k=0;k<cuts.length-1;k++)pieces.push([cuts[k],cuts[k+1]]);
    if(R.closed)pieces.push([cuts[cuts.length-1],cuts[0]+n]);
    for(const[a,b] of pieces){
      const pts=[],ys=[];for(let k=a;k<=b;k++){pts.push(R.pts[k%n]);ys.push(R.ys[k%n])}
      makeEdge(pts,ys,R.type,ri,nodeFor(pts[0]),nodeFor(pts[pts.length-1]));
    }
  });
  // 7. drop short dead-end stubs
  for(const e of EDGES.slice()){
    const deadA=e.a.dead&&e.a.adj.length===1,deadB=e.b.dead&&e.b.adj.length===1;
    if((deadA||deadB)&&e.len<30&&e.type!=="drive"){EDGES.splice(EDGES.indexOf(e),1);e.a.adj=e.a.adj.filter(x=>x.e!==e);e.b.adj=e.b.adj.filter(x=>x.e!==e)}
  }
  for(let i=NODES.length-1;i>=0;i--)if(!NODES[i].adj.length)NODES.splice(i,1);
  NODES.forEach((n,i)=>n.id=i);EDGES.forEach((e,i)=>e.id=i);
  // 8. shared, level node heights; blend each edge into them over up to 50 m
  for(const n of NODES){
    // the lane to your house ends level with the house (the harbour lane, the other lane, ends on the shore: it used
    // to be lifted to the house's height too, 22 m up)
    if(n.dead&&n.adj.some(a=>a.e.type==="drive")&&Math.hypot(n.x-HOUSE.x,n.z-HOUSE.z)<60){n.y=PADS[0].h;continue}
    // where the harbour lane joins, the junction keeps the height the other roads give it: the lane comes up to meet
    // them (counted in, it lowered the junction, and the coast road and avenue beside it, by 0.8 m)
    const arms=n.adj.filter(a=>!harbourLane(a.e)),use=arms.length?arms:n.adj;
    let s=0;for(const a of use)s+=a.end==="a"?a.e.ys[0]:a.e.ys[a.e.ys.length-1];n.y=s/use.length;
  }
  // junction radius used to trim markings and place the junction surface
  for(const n of NODES){let h=0;for(const a of n.adj)h=Math.max(h,a.e.half);n.r=n.adj.length>1?h*1.2+.6:0}
  for(const e of EDGES){
    const m=e.ys.length-1,da=e.a.y-e.ys[0],db=e.b.y-e.ys[m],F=Math.min(50,e.len*.5);
    for(let k=0;k<=m;k++){const s=e.cum[k];e.ys[k]+=da*Math.max(0,1-s/F)+db*Math.max(0,1-(e.len-s)/F)}
    // level plateau around each junction so every road meeting there is at the same height
    const Ra=e.a.r?e.a.r*1.15+2:0,Rb=e.b.r?e.b.r*1.15+2:0,BL=15;
    if(e.len<Ra+Rb+BL){for(let k=0;k<=m;k++)e.ys[k]=lerp(e.a.y,e.b.y,e.cum[k]/e.len)}
    else for(let k=0;k<=m;k++){
      const s=e.cum[k];
      if(Ra)e.ys[k]=lerp(e.ys[k],e.a.y,1-smooth(Ra,Ra+BL,s));
      if(Rb)e.ys[k]=lerp(e.ys[k],e.b.y,1-smooth(Rb,Rb+BL,e.len-s));
    }
    // 9. no stretch steeper than MAXG: where a plateau sits well above or below the road's own
    // profile, the road ramps to it over a longer distance instead of dropping off its edge
    // Both ends stay exactly at their junction heights (the junction pad and the car's surface use them):
    // first keep every point inside the slope cone from both ends, then smooth the inside points only.
    // The level area round each junction is locked (the junction pad and the car's surface sit at the
    // junction height there); only the road between the two level areas is reshaped, inside the slope
    // cone from both, so it can't climb straight out of a junction.
    const ys=e.ys,c=e.cum,short=e.len<Ra+Rb+BL,Pa=short?0:Ra,Pb=short?0:Rb,span=e.len-Pa-Pb;
    const g=Math.max(MAXG,Math.abs(e.a.y-e.b.y)/Math.max(span,1)*1.05);
    const fixed=k=>c[k]<=Pa||c[k]>=e.len-Pb;
    for(let k=0;k<=m;k++){
      if(c[k]<=Pa){ys[k]=e.a.y;continue}if(c[k]>=e.len-Pb){ys[k]=e.b.y;continue}
      const s=c[k]-Pa,r=e.len-Pb-c[k];ys[k]=clamp(ys[k],Math.max(e.a.y-g*s,e.b.y-g*r),Math.min(e.a.y+g*s,e.b.y+g*r));
    }
    for(let pass=0;pass<3;pass++){
      for(let k=1;k<=m;k++){if(fixed(k))continue;const d=g*(c[k]-c[k-1]);ys[k]=clamp(ys[k],ys[k-1]-d,ys[k-1]+d)}
      for(let k=m-1;k>=0;k--){if(fixed(k))continue;const d=g*(c[k+1]-c[k]);ys[k]=clamp(ys[k],ys[k+1]-d,ys[k+1]+d)}
    }
  }
}
const MAXG=.13;
function makeEdge(raw,rawY,type,ri,a,b){
  const pts=[raw[0]],ys=[rawY[0]];
  for(let i=1;i<raw.length;i++){const l=pts[pts.length-1];if(Math.hypot(raw[i].x-l.x,raw[i].z-l.z)>.3||i===raw.length-1){pts.push(raw[i]);ys.push(rawY[i])}}
  if(pts.length<2)return;
  const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z));
  const len=cum[cum.length-1];if(len<1)return;
  const e={id:EDGES.length,pts,ys,cum,len,type,half:RT[type].half,a,b,ri};
  EDGES.push(e);a.adj.push({e,end:"a"});b.adj.push({e,end:"b"});
}
// position + direction at arc length s along any {pts,cum,len} polyline
function edgePos(e,s){
  s=clamp(s,0,e.len);const c=e.cum;let lo=0,hi=c.length-1;
  while(hi-lo>1){const m=(lo+hi)>>1;if(c[m]<=s)lo=m;else hi=m}
  const p=e.pts[lo],q=e.pts[hi],L=c[hi]-c[lo]||1,t=(s-c[lo])/L;
  return{x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t,dx:(q.x-p.x)/L,dz:(q.z-p.z)/L,i:lo};
}
function edgeY(e,s){
  s=clamp(s,0,e.len);const c=e.cum;let lo=0,hi=c.length-1;
  while(hi-lo>1){const m=(lo+hi)>>1;if(c[m]<=s)lo=m;else hi=m}
  const L=c[hi]-c[lo]||1;return e.ys[lo]+(e.ys[hi]-e.ys[lo])*(s-c[lo])/L;
}

/* ---------- spatial grid of road segments ---------- */
const RC=40,RGRID=new Map(),rkey=(cx,cz)=>cx*100003+cz;
function buildRoadGrid(){
  for(const e of EDGES)for(let i=0;i<e.pts.length-1;i++){
    const p=e.pts[i],q=e.pts[i+1],ks=new Set();
    for(let cx=Math.floor(Math.min(p.x,q.x)/RC);cx<=Math.floor(Math.max(p.x,q.x)/RC);cx++)for(let cz=Math.floor(Math.min(p.z,q.z)/RC);cz<=Math.floor(Math.max(p.z,q.z)/RC);cz++)ks.add(rkey(cx,cz));
    for(const k of ks){let a=RGRID.get(k);if(!a)RGRID.set(k,a=[]);a.push({e,i})}
  }
}
// nearest road point within maxD; side > 0 means right of the edge direction
function nearestRoad(x,z,maxD,skipEdge=null){
  const cx=Math.floor(x/RC),cz=Math.floor(z/RC),rad=Math.ceil(maxD/RC);
  let best=null,bd=maxD;
  for(let i=-rad;i<=rad;i++)for(let j=-rad;j<=rad;j++){
    const arr=RGRID.get(rkey(cx+i,cz+j));if(!arr)continue;
    for(const it of arr){
      const e=it.e;if(e===skipEdge)continue;
      const p=e.pts[it.i],q=e.pts[it.i+1],sx=q.x-p.x,sz=q.z-p.z,L2=sx*sx+sz*sz;
      const t=L2>0?clamp(((x-p.x)*sx+(z-p.z)*sz)/L2,0,1):0;
      const px=p.x+sx*t,pz=p.z+sz*t,d=Math.hypot(x-px,z-pz);
      // For a ribbon overlap, rank by distance to the asphalt edge.
      const score=d-e.half*(skipEdge?1:.02);
      if(score<bd){bd=score;const l=Math.sqrt(L2)||1;best={e,i:it.i,d,x:px,z:pz,dx:sx/l,dz:sz/l,s:e.cum[it.i]+t*l,side:0}}
    }
  }
  if(best)best.side=(x-best.x)*(-best.dz)+(z-best.z)*best.dx;
  return best;
}
function nearOther(x,z,e,lim,checkRibbon=false){
  const nr=nearestRoad(x,z,lim+8,checkRibbon?e:null);
  return nr&&nr.e!==e&&nr.d<nr.e.half+lim;
}
function nearestRoadGlobal(x,z,skipDrive){
  let best=null,bd=1e9;
  for(const e of EDGES){if(skipDrive&&e.type==="drive")continue;for(let i=0;i<e.pts.length-1;i++){
    const p=e.pts[i],q=e.pts[i+1],sx=q.x-p.x,sz=q.z-p.z,L2=sx*sx+sz*sz;
    const t=L2>0?clamp(((x-p.x)*sx+(z-p.z)*sz)/L2,0,1):0,px=p.x+sx*t,pz=p.z+sz*t,d=Math.hypot(x-px,z-pz);
    if(d<bd){bd=d;const l=Math.sqrt(L2)||1;best={e,i,d,x:px,z:pz,dx:sx/l,dz:sz/l,s:e.cum[i]+t*l,side:0}}
  }}
  if(best)best.side=(x-best.x)*(-best.dz)+(z-best.z)*best.dx;
  return best;
}

/* ---------- ground: natural terrain cut and filled around roads ----------
   A 4 m grid stores, for every point near a road, the road bed height and how
   strongly the ground is pulled to it: fully within 5 m of the road edge,
   fading out by 33 m. */
const GG={cell:4,org:-1400,n:0,w:null,rb:null};
function buildGroundGrid(){
  const c=GG.cell,N=Math.round(2800/c)+1;GG.n=N;
  const ex=new Float32Array(N*N).fill(1e9),rb=new Float32Array(N*N),w=new Float32Array(N*N),lo=new Float32Array(N*N).fill(1e9);
  for(const e of EDGES){
    const reach=e.half+33,near=new Map();   // cell -> [distance, bed height] at this road's closest point
    for(let i=0;i<e.pts.length-1;i++){
      const p=e.pts[i],q=e.pts[i+1],yp=e.ys[i],yq=e.ys[i+1],sx=q.x-p.x,sz=q.z-p.z,L2=sx*sx+sz*sz||1,sl=Math.abs(yq-yp)/Math.sqrt(L2)*3;
      const i0=Math.max(0,Math.floor((Math.min(p.x,q.x)-reach-GG.org)/c)),i1=Math.min(N-1,Math.ceil((Math.max(p.x,q.x)+reach-GG.org)/c));
      const j0=Math.max(0,Math.floor((Math.min(p.z,q.z)-reach-GG.org)/c)),j1=Math.min(N-1,Math.ceil((Math.max(p.z,q.z)+reach-GG.org)/c));
      for(let jj=j0;jj<=j1;jj++)for(let ii=i0;ii<=i1;ii++){
        const x=GG.org+ii*c,z=GG.org+jj*c,t=clamp(((x-p.x)*sx+(z-p.z)*sz)/L2,0,1);
        const d=Math.hypot(x-p.x-sx*t,z-p.z-sz*t)-e.half,k=jj*N+ii;
        const y=yp+(yq-yp)*t-.06;
        if(d<ex[k]){ex[k]=d;rb[k]=y}
        if(d<=6){const o=near.get(k);if(!o||d<o[0])near.set(k,[d,y-sl])}
      }
    }
    // under more than one road: stay below the lowest. Each road counts with its height beside the
    // cell, not the lowest point of it within reach (on a slope that left the road floating), less a
    // little on a slope so the coarser terrain mesh can't poke up through the asphalt
    for(const[k,o] of near)if(o[1]<lo[k])lo[k]=o[1];
  }
  for(let jj=0;jj<N;jj++)for(let ii=0;ii<N;ii++){
    const k=jj*N+ii,d=ex[k];
    if(lo[k]<1e8)rb[k]=lo[k];
    w[k]=d<=5?1:d>=33?0:1-smooth(5,33,d);
    if(w[k]<=0)rb[k]=Hf(GG.org+ii*c,GG.org+jj*c);
  }
  GG.w=w;GG.rb=rb;
}
function groundH(x,z){
  const N=GG.n;if(!N)return Hf(x,z);
  const fx=(x-GG.org)/GG.cell,fz=(z-GG.org)/GG.cell;
  if(fx<0||fz<0||fx>=N-1||fz>=N-1)return Hf(x,z);
  const i=Math.floor(fx),j=Math.floor(fz),u=fx-i,v=fz-j,k=j*N+i;
  const W=GG.w,R=GG.rb;
  const w=(W[k]*(1-u)+W[k+1]*u)*(1-v)+(W[k+N]*(1-u)+W[k+N+1]*u)*v;
  const h=Hf(x,z);if(w<=0)return h;
  const rb=(R[k]*(1-u)+R[k+1]*u)*(1-v)+(R[k+N]*(1-u)+R[k+N+1]*u)*v;
  return h+(rb-h)*w;
}
// junction whose paved area contains (x,z), if any
function junctionAt(x,z){for(const n of NODES)if(n.r&&Math.abs(n.x-x)<n.r*1.25&&Math.abs(n.z-z)<n.r*1.25&&Math.hypot(n.x-x,n.z-z)<n.r*1.15)return n;return null}
// drivable surface: road top on the asphalt, easing down to the ground just past the edge
function surfH(x,z,nr){
  if(nr===undefined)nr=nearestRoad(x,z,24);
  const jn=junctionAt(x,z);if(jn)return jn.y+YO;
  const g=meshH(x,z);if(!nr)return g;
  const ex=nr.d-nr.e.half,r=edgeY(nr.e,nr.s)+YO;
  if(ex<=0)return r;
  // town pavement: the kerb then the footway, both standing above the road
  if(nr.e.type==="town"&&ex<=WALK_W&&edgeFree(nr.e,nr.s,3))return r+(ex<.25?.13:.14);
  if(ex<1.2)return lerp(r,Math.max(g,r-YO-.06),ex/1.2);return g;
}

/* ---------- routing (Dijkstra over the node graph) ---------- */
function dijkstra(src){
  const n=NODES.length,dist=new Array(n).fill(Infinity),prev=new Array(n).fill(null),done=new Array(n).fill(false);
  dist[src.id]=0;
  for(;;){
    let u=-1,b=Infinity;for(let i=0;i<n;i++)if(!done[i]&&dist[i]<b){b=dist[i];u=i}
    if(u<0)break;done[u]=true;
    for(const a of NODES[u].adj){const v=a.end==="a"?a.e.b:a.e.a,alt=dist[u]+a.e.len;if(alt<dist[v.id]){dist[v.id]=alt;prev[v.id]={e:a.e,from:u}}}
  }
  return{dist,prev};
}
function edgeSlice(e,s0,s1){
  const out=[edgePos(e,s0)];
  if(s1>=s0){for(let i=0;i<e.pts.length;i++)if(e.cum[i]>s0&&e.cum[i]<s1)out.push(e.pts[i])}
  else{for(let i=e.pts.length-1;i>=0;i--)if(e.cum[i]<s0&&e.cum[i]>s1)out.push(e.pts[i])}
  out.push(edgePos(e,s1));
  return out.map(p=>({x:p.x,z:p.z}));
}
function routeBetween(ax,az,bx,bz){
  const A=nearestRoadGlobal(ax,az),B=nearestRoadGlobal(bx,bz);if(!A||!B)return null;
  let best=null;
  if(A.e===B.e)best={tot:Math.abs(A.s-B.s),same:true};
  for(const st of [{n:A.e.a,c:A.s,to:0},{n:A.e.b,c:A.e.len-A.s,to:A.e.len}]){
    const dj=dijkstra(st.n);
    for(const en of [{n:B.e.a,c:B.s,from:0},{n:B.e.b,c:B.e.len-B.s,from:B.e.len}]){
      const tot=st.c+dj.dist[en.n.id]+en.c;
      if(!best||tot<best.tot-.5)best={tot,st,en,dj};
    }
  }
  if(!best||!isFinite(best.tot))return null;
  let pts;
  if(best.same)pts=edgeSlice(A.e,A.s,B.s);
  else{
    pts=edgeSlice(A.e,A.s,best.st.to);
    const chain=[];let v=best.en.n.id;
    while(v!==best.st.n.id){const pr=best.dj.prev[v];if(!pr)break;chain.unshift({e:pr.e,from:pr.from});v=pr.from}
    for(const c of chain){const fwd=c.e.a.id===c.from;const ep=fwd?c.e.pts:c.e.pts.slice().reverse();pts.push(...ep.map(p=>({x:p.x,z:p.z})))}
    pts.push(...edgeSlice(B.e,best.en.from,B.s));
  }
  return makePath(pts);
}
function makePath(raw){
  const pts=[raw[0]];
  for(let i=1;i<raw.length;i++){const l=pts[pts.length-1];if(Math.hypot(raw[i].x-l.x,raw[i].z-l.z)>.5)pts.push(raw[i])}
  const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z));
  return{pts,cum,len:cum[cum.length-1]};
}
function resample(path,step){
  const out=[];for(let s=0;s<=path.len;s+=step){const p=edgePos(path,s);out.push({x:p.x,z:p.z})}
  const l=edgePos(path,path.len);out.push({x:l.x,z:l.z});
  return makePath(out);
}

/* ---------- road meshes ---------- */
function asphaltTex(){
  const c=document.createElement("canvas");c.width=c.height=256;const x=c.getContext("2d");
  // One tile spans 3.75 m across the carriageway. Feather the two wheel paths
  // into sun-baked Mediterranean aggregate with fine limestone mineral flecks.
  const pixels=x.createImageData(256,256),wear=new Float32Array(256);
  for(let u=0;u<256;u++){
    const d=Math.min(Math.abs(u-70),Math.abs(u-186))/18;
    wear[u]=Math.exp(-d*d)*9.5;
  }
  let seed=7349;
  for(let v=0;v<256;v++){
    const drift=Math.round(2*Math.sin(TAU*v/256));
    const seam=(v===128||v===129)?-5:0;
    for(let u=0;u<256;u++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const r0=seed/4294967296;
      const grain=(r0-.5)*24+(r0>.965?14:0);
      const stone=74+grain+seam+2.8*Math.sin(TAU*(u+v)/256)+2.2*Math.cos(TAU*(2*u-v)/256)-wear[(u+drift+256)%256];
      const i=(v*256+u)*4;
      pixels.data[i]=clamp(stone+1,0,255);pixels.data[i+1]=clamp(stone+1.5,0,255);pixels.data[i+2]=clamp(stone+3,0,255);pixels.data[i+3]=255;
    }
  }
  x.putImageData(pixels,0,0);
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=renderer.capabilities.getMaxAnisotropy();return t;
}
const ROAD_PATHS={};
// distance kept clear of a junction at each end of an edge
const trimA=(e,extra)=>e.a.r?e.a.r+extra:0,trimB=(e,extra)=>e.b.r?e.b.r+extra:0;
function edgeFree(e,s,extra){return s>=trimA(e,extra)&&s<=e.len-trimB(e,extra)}
// road pieces are queued by 640 m area and material, then merged: a few hundred
// meshes instead of several thousand separate draw calls
const RQ=new Map();
function rq(g,m,recv){if(!g.attributes.normal)g.computeVertexNormals();g.computeBoundingBox();const b=g.boundingBox,k=Math.floor((b.min.x+b.max.x)/1280)+","+Math.floor((b.min.z+b.max.z)/1280)+"|"+m.uuid;
  let q=RQ.get(k);if(!q)RQ.set(k,q={m,recv,g:[]});q.g.push(g)}
function mergeGeos(list){
  let nv=0,ni=0;for(const g of list){nv+=g.attributes.position.count;ni+=g.index?g.index.count:g.attributes.position.count}
  const P=new Float32Array(nv*3),N=new Float32Array(nv*3),U=new Float32Array(nv*2),I=new Uint32Array(ni);let ov=0,oi=0;
  for(const g of list){const p=g.attributes.position,n=g.attributes.normal,u=g.attributes.uv;P.set(p.array,ov*3);if(n)N.set(n.array,ov*3);if(u)U.set(u.array,ov*2);
    if(g.index){const a=g.index.array;for(let i=0;i<a.length;i++)I[oi+i]=a[i]+ov;oi+=a.length}else{for(let i=0;i<p.count;i++)I[oi+i]=ov+i;oi+=p.count}
    ov+=p.count;g.dispose()}
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(P,3));g.setAttribute("normal",new THREE.BufferAttribute(N,3));g.setAttribute("uv",new THREE.BufferAttribute(U,2));g.setIndex(new THREE.BufferAttribute(I,1));return g;
}
function flushRQ(){for(const q of RQ.values()){const m=new THREE.Mesh(mergeGeos(q.g),q.m);m.receiveShadow=q.recv;scene.add(m)}RQ.clear()}
function buildRoadMeshes(){
  const tex=asphaltTex();
  const asph={};for(const t in RT)asph[t]=new THREE.MeshLambertMaterial({map:tex,color:0xc4c2be,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2-RT[t].prio*2});
  const padM=new THREE.MeshLambertMaterial({map:tex,color:0xc4c2be,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-16});
  const lineM=new THREE.MeshBasicMaterial({color:0xf2f2ee,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-20});
  const walkM=new THREE.MeshLambertMaterial({color:0xd9d3c5});
  const curbM=new THREE.MeshLambertMaterial({color:0xb9b3a6});
  const zebraM=new THREE.MeshBasicMaterial({color:0xf2f2ee,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-24});
  // gravel verge: packed earth and stones, darker where tyres have worn it
  const gc=document.createElement("canvas");gc.width=gc.height=256;const gx=gc.getContext("2d");
  gx.fillStyle="#8a7d68";gx.fillRect(0,0,256,256);
  for(let i=0;i<9000;i++){const v=Math.random();gx.fillStyle=v<.4?"rgba(70,62,50,.5)":v<.8?"rgba(176,162,138,.55)":"rgba(210,200,182,.6)";gx.fillRect(Math.random()*256,Math.random()*256,1+Math.random()*2.4,1+Math.random()*2)}
  const gt=new THREE.CanvasTexture(gc);gt.wrapS=gt.wrapT=THREE.RepeatWrapping;gt.anisotropy=renderer.capabilities.getMaxAnisotropy();
  const shoulderM=new THREE.MeshLambertMaterial({map:gt,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  for(const e of EDGES){
    const n=e.pts.length,R=[];
    for(let i=0;i<n;i++){const a=e.pts[Math.max(0,i-1)],b=e.pts[Math.min(n-1,i+1)],l=Math.hypot(b.x-a.x,b.z-a.z)||1;R.push({x:-(b.z-a.z)/l,z:(b.x-a.x)/l})}
    // flat strip from offset o0 to o1, at height (profile + yo); keep(i) filters segments
    const strip=(o0,o1,yo,uv,keep)=>{
      const P=[],U=[],I=[];let v=0;
      for(let i=0;i<n-1;i++){
        if(keep&&!keep(i))continue;
        for(const k of [i,i+1])for(const o of [o0,o1]){const p=e.pts[k],r=R[k];P.push(p.x+r.x*o,e.ys[k]+yo,p.z+r.z*o);U.push(uv?(o+e.half)/3.75:0,uv?e.cum[k]/6:0)}
        I.push(v,v+1,v+2,v+1,v+3,v+2);v+=4;
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));
      g.setIndex(I);g.computeVertexNormals();return g;
    };
    // triangles of g wound so that their normals point along (fx,0,fz)
    const facing=(g,I,fx,fz)=>{g.setIndex(I);g.computeVertexNormals();const nm=g.attributes.normal;
      if(nm.getX(0)*fx+nm.getZ(0)*fz<0){for(let q=0;q<I.length;q+=3){const t=I[q+1];I[q+1]=I[q+2];I[q+2]=t}g.setIndex(I);g.computeVertexNormals()}return g};
    // vertical ribbon along the road at offset o, from profile+y0 up to profile+y1, facing side f (+1 = +R)
    const wall=(o,y0,y1,keep,f)=>{
      const P=[],I=[];let v=0,first=-1;
      for(let i=0;i<n-1;i++){
        if(keep&&!keep(i))continue;if(first<0)first=i;
        for(const k of [i,i+1]){const p=e.pts[k],r=R[k],x=p.x+r.x*o,z=p.z+r.z*o;P.push(x,e.ys[k]+y0,z,x,e.ys[k]+y1,z)}
        I.push(v,v+2,v+1,v+1,v+2,v+3);v+=4;
      }
      if(!I.length)return null;
      const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));
      return facing(g,I,R[first].x*f,R[first].z*f);
    };
    // end face across a pavement at point k on side s, facing along the road (d=+1 forwards)
    const cap=(k,s,d)=>{
      const p=e.pts[k],r=R[k],P=[],I=[0,1,2,1,3,2];
      for(const o of [e.half,e.half+WALK_W])for(const y of [-.4,YO+.14])P.push(p.x+r.x*o*s,e.ys[k]+y,p.z+r.z*o*s);
      const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));
      return facing(g,I,r.z*d,-r.x*d);
    };
    rq(strip(-e.half,e.half,YO,true),asph[e.type],true);
    const free=extra=>i=>edgeFree(e,e.cum[i],extra)&&edgeFree(e,e.cum[i+1],extra);
    const dash=extra=>i=>Math.floor(e.cum[i]/5)%2===0&&free(extra)(i);
    const ly=YO+.02;
    const mark=(o0,o1,keep)=>{
      const clear=e.pts.map((p,i)=>[o0,o1].every(o=>{
        const x=p.x+R[i].x*o,z=p.z+R[i].z*o;
        return !junctionAt(x,z)&&!nearOther(x,z,e,.5,true);
      }));
      const g=strip(o0,o1,ly,false,i=>clear[i]&&clear[i+1]&&keep(i));
      if(g.index.count)rq(g,lineM,false);else g.dispose();
    };
    if(e.type==="highway"){mark(-.3,-.12,free(1));mark(.12,.3,free(1));mark(-3.95,-3.75,dash(1));mark(3.75,3.95,dash(1))}
    else if(e.type!=="drive")mark(-.1,.1,dash(1));
    if(e.type==="coast"||e.type==="country"||e.type==="highway"){mark(-e.half+.35,-e.half+.55,free(2.5));mark(e.half-.55,e.half-.35,free(2.5))}
    // zebra crossings and stop lines just outside town junctions
    if(e.type==="town"){
      const Q=[];
      const quad=(s,len,o0,o1)=>{const p=edgePos(e,s),rx=-p.dz,rz=p.dx,y=edgeY(e,s)+ly;
        for(const[a,o] of [[0,o0],[0,o1],[len,o0],[len,o1]])Q.push(p.x+p.dx*a+rx*o,y,p.z+p.dz*a+rz*o)};
      for(const end of ["a","b"]){
        const nd=e[end];if(!nd.r)continue;
        const s0=end==="a"?nd.r+.8:e.len-nd.r-.8-3;if(s0<0||s0+3>e.len)continue;
        for(let o=-e.half+.6;o<e.half-.5;o+=1.1)quad(s0,3,o,o+.55);
        if(end==="a")quad(s0+3.6,.35,-e.half+.3,-.15);else quad(s0-.95,.35,.15,e.half-.3);
      }
      if(Q.length){const I=[];for(let k=0;k<Q.length/3;k+=4)I.push(k,k+1,k+2,k+1,k+3,k+2);
        const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(Q,3));g.setIndex(I);g.computeVertexNormals();
        rq(g,zebraM,false)}
    }
    if(e.type==="town"){
      const keep=free(3);
      for(const s of [-1,1]){
        rq(strip(s<0?-e.half-WALK_W:e.half+.25,s<0?-e.half-.25:e.half+WALK_W,YO+.14,false,keep),walkM,true);
        rq(strip(s<0?-e.half-.25:e.half,s<0?-e.half:e.half+.25,YO+.13,false,keep),curbM,true);
        // the pavement is a solid kerbed block, not a sheet: a kerb face towards the road, a side face
        // down into the ground on the outside, and an end face wherever it stops before a junction
        const kerb=wall(s*e.half,YO-.02,YO+.13,keep,-s),side=wall(s*(e.half+WALK_W),-.4,YO+.14,keep,s);
        if(kerb)rq(kerb,curbM,true);if(side)rq(side,curbM,true);
        for(let i=0;i<n-1;i++){if(!keep(i))continue;
          if(i===0||!keep(i-1))rq(cap(i,s,-1),curbM,true);
          if(i===n-2||!keep(i+1))rq(cap(i+1,s,1),curbM,true);
        }
      }
    }else if(e.type!=="drive"){
      // gravel verge that lies on the real surface: just under the asphalt at the edge, then
      // easing down to the ground over the same 1.2 m the car's wheels follow, out to 2 m
      for(const sg of [-1,1]){
        const P=[],U=[],I=[],keep=free(0),offs=[0,.6,1.2,2];let v=0;
        for(let i=0;i<n-1;i++){if(!keep(i))continue;
          for(const k of [i,i+1])for(const o of offs){const p=e.pts[k],r=R[k],x=p.x+r.x*sg*(e.half+o),z=p.z+r.z*sg*(e.half+o),bed=e.ys[k],g=meshH(x,z);
            const y=o===0?bed+YO-.012:o<=1.2?lerp(bed+YO-.012,Math.max(g,bed-.06)+.03,o/1.2):g+.03;
            P.push(x,y,z);U.push((e.half+o)/3.75,e.cum[k]/6)}
          for(let q=0;q<3;q++){const a=v+q,b=v+q+1,c=v+4+q,d=v+4+q+1;I.push(a,c,b,b,c,d)}v+=8}
        if(!I.length)continue;
        const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));g.setIndex(I);g.computeVertexNormals();
        // keep the faces pointing up whichever side of the road this is
        const nm=g.attributes.normal;let up=0;for(let q=0;q<nm.count;q++)up+=nm.getY(q);
        if(up<0){for(let q=0;q<I.length;q+=3){const t=I[q+1];I[q+1]=I[q+2];I[q+2]=t}g.setIndex(I);g.computeVertexNormals()}
        rq(g,shoulderM,true)}
    }
    const t=e.type;if(!ROAD_PATHS[t])ROAD_PATHS[t]=new Path2D();
    const P2=ROAD_PATHS[t];P2.moveTo(e.pts[0].x,e.pts[0].z);for(let i=1;i<n;i++)P2.lineTo(e.pts[i].x,e.pts[i].z);
  }
  // junction surfaces: the convex outline of the road ends meeting there, laid flat on the junction plateau
  const hull=pts=>{pts=pts.slice().sort((a,b)=>a.x-b.x||a.z-b.z);const cr=(o,a,b)=>(a.x-o.x)*(b.z-o.z)-(a.z-o.z)*(b.x-o.x);
    const lo=[],up=[];for(const p of pts){while(lo.length>1&&cr(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p)}
    for(let i=pts.length-1;i>=0;i--){const p=pts[i];while(up.length>1&&cr(up[up.length-2],up[up.length-1],p)<=0)up.pop();up.push(p)}
    lo.pop();up.pop();return lo.concat(up)};
  for(const nd of NODES){
    if(!nd.r)continue;
    const pts=[];
    for(const a of nd.adj){const e=a.e;
      for(const s of a.end==="a"?[0,Math.min(nd.r,e.len)]:[e.len,Math.max(0,e.len-nd.r)]){const p=edgePos(e,s),rx=-p.dz,rz=p.dx;pts.push({x:p.x+rx*e.half,z:p.z+rz*e.half},{x:p.x-rx*e.half,z:p.z-rz*e.half})}}
    const H=hull(pts);if(H.length<3)continue;
    const P=[nd.x,nd.y+YO+.005,nd.z],U=[nd.x/3.75,nd.z/6],I=[];
    H.forEach(h=>{P.push(h.x,nd.y+YO+.005,h.z);U.push(h.x/3.75,h.z/6)});
    for(let i=0;i<H.length;i++)I.push(0,1+(i+1)%H.length,1+i);
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));g.setIndex(I);g.computeVertexNormals();
    rq(g,padM,true);
  }
  flushRQ();
}
/* ================================================================ OBSTACLES (spatial hash) */
const OC=24,OGRID=new Map();let ostamp=0;
function gridAdd(o,x0,z0,x1,z1){for(let cx=Math.floor(x0/OC);cx<=Math.floor(x1/OC);cx++)for(let cz=Math.floor(z0/OC);cz<=Math.floor(z1/OC);cz++){const k=rkey(cx,cz);let a=OGRID.get(k);if(!a)OGRID.set(k,a=[]);a.push(o)}}
function addCircle(x,z,r){gridAdd({c:1,x,z,r,st:0},x-r,z-r,x+r,z+r)}
function addBox(x,z,hx,hz,yaw){const R=Math.hypot(hx,hz),o={c:0,x,z,hx,hz,cs:Math.cos(yaw),sn:Math.sin(yaw),st:0};gridAdd(o,x-R,z-R,x+R,z+R);return o}
function obstaclesNear(x,z,r,cb){ostamp++;for(let cx=Math.floor((x-r)/OC);cx<=Math.floor((x+r)/OC);cx++)for(let cz=Math.floor((z-r)/OC);cz<=Math.floor((z+r)/OC);cz++){const a=OGRID.get(rkey(cx,cz));if(!a)continue;for(const o of a)if(o.st!==ostamp){o.st=ostamp;cb(o)}}}

/* ================================================================ SCENERY (merged per 320 m tile) */
const TILE=320,tiles=new Map();
function tileOf(x,z){const k=Math.floor(x/TILE)+","+Math.floor(z/TILE);let t=tiles.get(k);if(!t)tiles.set(k,t={solid:[],town:[],glow:[],win:[]});return t}
const GEO={box:new THREE.BoxGeometry(1,1,1),trunk:new THREE.CylinderGeometry(.5,.7,1,6),cone:new THREE.ConeGeometry(1,1,7),
  ico:new THREE.IcosahedronGeometry(1,0),palmSeg:new THREE.CylinderGeometry(.18,.24,1,6),pole:new THREE.CylinderGeometry(.09,.13,1,6),
  ball:new THREE.SphereGeometry(1,8,6),rock:new THREE.DodecahedronGeometry(1,0)};
// A closed, folded frond: the ridge catches the sun while the tip hangs below the crown.
const palmFrond=new THREE.BufferGeometry();
palmFrond.setAttribute("position",new THREE.Float32BufferAttribute([
  0,0,0, -.38,.17,1.35, 0,.38,1.42, .38,.17,1.35, 0,.10,1.38, 0,-.65,3.2
],3));
palmFrond.setIndex([0,1,2,0,2,3,0,3,4,0,4,1,5,2,1,5,3,2,5,4,3,5,1,4]);
palmFrond.computeVertexNormals();
const inTown=(x,z)=>x>548&&x<772&&z>-132&&z<202;
function pine(x,z,y,s){vegPine(x,z,y,s)}
function olive(x,z,y,s){vegOlive(x,z,y,s)}
function palm(x,z,y,s,out){const t=out||tileOf(x,z).solid,a=rnd(x,z)*TAU,dx=Math.sin(a),dz=Math.cos(a);
  let px=x,pz=z,py=y;
  for(let k=0;k<5;k++){const lean=.05+k*.06,L=1.9*s;const cx=px+dx*Math.sin(lean)*L/2,cz=pz+dz*Math.sin(lean)*L/2,cy=py+Math.cos(lean)*L/2;
    t.push({g:GEO.palmSeg,m:mat(cx,cy,cz,a,s,L,s,lean),c:0x8a6c4a});px+=dx*Math.sin(lean)*L;pz+=dz*Math.sin(lean)*L;py+=Math.cos(lean)*L}
  for(let f=0;f<8;f++){const fa=f/8*TAU+a;t.push({g:palmFrond,m:mat(px,py,pz,fa,s,s,s),c:f%2?0x3f6b2a:0x4f7d32})}
  addCircle(x,z,.45*s);}
// street lamps; their heads are kept for the light pools on the road and the lamp lights near the car
const LAMPS=[];
function lamp(x,z,y,ax,az,r){const t=tileOf(x,z);LAMPS.push({x:x+ax*2.1,z:z+az*2.1,y:y+6.95,r:r||10});
  t.solid.push({g:GEO.pole,m:mat(x,y+3.6,z,0,1,7.2,1),c:0x5d6268});
  t.solid.push({g:GEO.box,m:mat(x+ax*1.1,y+7.1,z+az*1.1,Math.atan2(ax,az),.14,.14,2.2),c:0x5d6268});
  t.glow.push({g:GEO.ball,m:mat(x+ax*2.1,y+6.95,z+az*2.1,0,.32,.14,.32),c:0xffffff});
  addCircle(x,z,.3);}

function ibizaHouse(x,z,h,yaw){
  const t=tileOf(x,z).solid,cs=Math.cos(yaw),sn=Math.sin(yaw),r=k=>rnd(x+k*7.3,z-k*3.1);
  const B=(lx,ly,lz,w,hh,dd,c,g)=>t.push({g:g||GEO.box,m:mat(x+lx*cs+lz*sn,h+ly,z-lx*sn+lz*cs,yaw,w,hh,dd),c});
  const WH=[0xf6f3ec,0xf2eee4,0xf8f6f1][Math.floor(r(1)*3)],WH2=0xeae5da,STONE=0xbfb29a,SH=[0x2f6b4f,0x2b5d87,0x7a5232,0x3d7f8a][Math.floor(r(2)*4)],GL=0x1b2228,WOOD=0x7d5c3e;
  const W=10+r(3)*6,D=8+r(4)*3,H1=3.6,W2=W*(.4+r(5)*.2),D2=D*(.55+r(6)*.2),x2=(r(7)<.5?-1:1)*(W-W2)/2,z2=-(D-D2)/2,H2=3;
  // volumes
  B(0,H1/2-.3,0,W,H1+.6,D,WH);B(0,H1+.12,0,W+.24,.3,D+.24,WH2);B(0,.12,0,W+.08,.85,D+.08,STONE);
  B(x2,H1+H2/2,z2,W2,H2,D2,WH);B(x2,H1+H2+.12,z2,W2+.2,.28,D2+.2,WH2);
  let x3=null;
  if(r(8)>.35){const W3=3.4,D3=3.8,H3=2.9;x3=-Math.sign(x2||1)*(W/2+W3/2-.15);B(x3,H3/2-.3,D/2-D3/2-.6,W3,H3+.6,D3,WH);B(x3,H3+.12,D/2-D3/2-.6,W3+.2,.26,D3+.2,WH2);B(x3,.12,D/2-D3/2-.6,W3+.06,.85,D3+.06,STONE)}
  // door and shuttered windows on the front
  const n=Math.max(2,Math.floor(W/2.9)),door=Math.floor(r(9)*n);
  for(let k=0;k<n;k++){const wx=-W/2+1.4+k*(W-2.8)/(n-1);
    if(k===door){B(wx,1.05,D/2+.04,1.05,2.15,.1,0x6b4a2e);B(wx,2.3,D/2+.06,1.4,.14,.16,WH2);continue}
    B(wx,1.8,D/2+.03,.85,1.05,.08,GL);B(wx-.68,1.8,D/2+.06,.46,1.12,.06,SH);B(wx+.68,1.8,D/2+.06,.46,1.12,.06,SH);B(wx,1.2,D/2+.08,1.05,.1,.16,WH2)}
  for(let k=0;k<Math.max(1,Math.floor(W2/3));k++){const wx=x2-W2/2+1.3+k*2.6;if(wx>x2+W2/2-1)break;
    B(wx,H1+1.5,z2+D2/2+.03,.8,1,.08,GL);B(wx-.64,H1+1.5,z2+D2/2+.06,.44,1.06,.06,SH);B(wx+.64,H1+1.5,z2+D2/2+.06,.44,1.06,.06,SH)}
  for(const sd of [-1,1]){if(x3!==null&&Math.sign(x3)===sd)continue;const zz=(r(10+sd)-.5)*D*.4;
    B(sd*(W/2+.03),1.8,zz,.08,1.05,.85,GL);B(sd*(W/2+.06),1.8,zz-.68,.06,1.12,.46,SH);B(sd*(W/2+.06),1.8,zz+.68,.06,1.12,.46,SH)}
  // terrace, pool and a pergola with bougainvillea
  B(0,.08,D/2+3.6,W*1.05,.16,7.2,0xe4dac6);
  const px=(r(12)<.5?-1:1)*(W/2-2.4),pw=4.4;
  B(-px*.55,.12,D/2+4.4,W*.42,.06,3.4,0x2fb3cc);B(-px*.55,.1,D/2+4.4,W*.42+.5,.05,3.9,0xf2efe8);
  for(const [ox,oz] of [[-pw/2,.3],[pw/2,.3],[-pw/2,3.2],[pw/2,3.2]])B(px+ox,1.45,D/2+oz,.2,2.9,.2,WOOD);
  for(let k=0;k<6;k++)B(px-pw/2+k*pw/5,2.95,D/2+1.75,.12,.12,3.4,WOOD);
  B(px,2.85,D/2+3.2,pw+.3,.16,.16,WOOD);
  const BG=[0xc2185b,0xd63384,0xb0205a];
  for(let k=0;k<3;k++)t.push({g:GEO.ico,m:mat(x+(px-pw/2+.3+k*.5)*cs+(D/2+.35+k*.1)*sn,h+1.6+k*.55,z-(px-pw/2+.3+k*.5)*sn+(D/2+.35+k*.1)*cs,r(13+k)*3,.75,.95,.55),c:BG[k]});
  t.push({g:GEO.ico,m:mat(x+(px+pw/2-.2)*cs+(D/2+1.2)*sn,h+3.05,z-(px+pw/2-.2)*sn+(D/2+1.2)*cs,r(17),1.2,.35,1.5),c:0xc81d63});
  for(const ox of [-1.1,1.1])B(ox*(r(18)<.5?1:-1)+ (door/(n-1||1)-.5)*(W-2.8),.35,D/2+.7,.5,.7,.5,0xb5562e,GEO.trunk);
  if(r(19)>.45)palm(x+(-W/2-2.2)*cs+(D/2+2.6)*sn,z-(-W/2-2.2)*sn+(D/2+2.6)*cs,h,1);
  addBox(x,z,W/2,D/2,yaw);if(x3!==null)addBox(x+x3*cs,z-x3*sn,1.8,2,yaw);
}
// Eivissa facades: whitewashed walls, shuttered windows with iron balconies on
// the upper floors, shopfronts under striped awnings at street level. The lit
// version is the night emissive map (warm windows, glowing shops).
const FACADE_SEED=Math.random()*1000;
function windowTex(lit){
  // drawn in 256 units on a 512 canvas: 32 texels per metre keeps walls sharp when you drive right alongside them
  const c=document.createElement("canvas");c.width=c.height=512;const x=c.getContext("2d");x.scale(2,2);
  let sd=FACADE_SEED;const R=()=>{sd=(sd*16807+11)%2147483647;return sd/2147483647};
  x.fillStyle=lit?"#000":"#f4f0e7";x.fillRect(0,0,256,256);
  if(!lit){
    for(let i=0;i<320;i++){const v=220+R()*28|0;x.fillStyle=`rgba(${v},${v-5},${v-12},.38)`;x.fillRect(R()*256,R()*256,5+R()*28,3+R()*18)}
    const g=x.createLinearGradient(0,0,0,256);g.addColorStop(0,"rgba(76,64,50,.11)");g.addColorStop(.12,"rgba(0,0,0,0)");g.addColorStop(.72,"rgba(0,0,0,0)");g.addColorStop(1,"rgba(96,80,62,.26)");x.fillStyle=g;x.fillRect(0,0,256,256);
    // weathered limestone ashlar masonry courses along the ground-floor shopfront zone
    x.fillStyle="rgba(198,188,168,.46)";x.fillRect(0,192,256,64);
    x.fillStyle="rgba(110,98,82,.26)";
    for(let ry=192;ry<256;ry+=12){x.fillRect(0,ry,256,1.2);const off=((ry-192)/12&1)?14:0;for(let rx=off;rx<256;rx+=28)x.fillRect(rx,ry,1.2,12)}
    x.fillStyle="rgba(150,138,120,.42)";x.fillRect(0,63,256,2.2);x.fillRect(0,127,256,2.2);x.fillRect(0,189,256,3.5);
  }
  const SH=["#2c5f48","#295376","#704a2e","#386f78","#4c5c3e"];
  // upper floors: rows 0-2 (recessed reveal shadows, stone lintel/architraves, louvered shutters)
  for(let r=0;r<3;r++)for(let k=0;k<4;k++){
    const X=k*64+19,Y=r*64+14,sh=SH[(k+r*2)%SH.length],open=R()<.6;
    if(lit){if(R()<.44){const wg=x.createLinearGradient(X,Y,X,Y+32);wg.addColorStop(0,R()<.65?"#ffd592":"#ffefc8");wg.addColorStop(1,"#d88c42");x.fillStyle=wg;x.fillRect(X+2,Y+2,22,30);
      x.fillStyle="#000";x.fillRect(X+12,Y+2,2,30);x.fillRect(X+2,Y+16,22,2)}continue}
    x.fillStyle="#d5ccb9";x.fillRect(X-4,Y-5,34,5);x.fillStyle="rgba(40,34,26,.22)";x.fillRect(X-4,Y,34,2);
    x.fillStyle="rgba(18,22,26,.38)";x.fillRect(X-2,Y,30,36);
    const gl=x.createLinearGradient(X,Y,X,Y+34);gl.addColorStop(0,"#394f5e");gl.addColorStop(.52,"#1f2c35");gl.addColorStop(1,"#141b21");
    x.fillStyle=gl;x.fillRect(X,Y,26,34);
    x.fillStyle="rgba(15,19,24,.45)";x.fillRect(X,Y,26,4);x.fillRect(X,Y,3,34);
    x.fillStyle="rgba(186,214,232,.22)";x.fillRect(X+4,Y+5,8,10);x.fillRect(X+15,Y+5,8,10);
    x.fillStyle="#d8d2c4";x.fillRect(X+12,Y,2,34);x.fillRect(X,Y+16,26,1.8);
    x.fillStyle=sh;
    if(open){x.fillRect(X-12,Y,11,34);x.fillRect(X+27,Y,11,34);x.fillStyle="rgba(0,0,0,.22)";x.fillRect(X-13,Y+2,1.2,32);x.fillRect(X+38,Y+2,1.2,32)}
    else{x.fillRect(X,Y,13,34);x.fillRect(X+13,Y,13,34);x.fillStyle="rgba(0,0,0,.32)";x.fillRect(X+12.5,Y,1.2,34)}
    x.fillStyle="rgba(0,0,0,.2)";for(let q=0;q<34;q+=4)x.fillRect(open?X-12:X,Y+q,open?50:26,1);
    x.fillStyle="#e2dacb";x.fillRect(X-4,Y+34,34,4);
    // (balconies are built on the houses now, not painted: see buildOldQuay)
  }
  // ground floor: row 3 (recessed shopfront timber joinery, stone stallriser, glazed transom & mullioned dusk glow)
  for(let k=0;k<2;k++){const X=k*128+10,Y=192+8;
    if(lit){const sg=x.createLinearGradient(X,Y+20,X,Y+50);sg.addColorStop(0,"#ffda98");sg.addColorStop(1,"#d68a3e");x.fillStyle=sg;x.fillRect(X+6,Y+21,72,27);
      x.fillStyle="#ffe7b8";x.fillRect(X+84,Y+24,14,15);
      // dark timber mullions and transom bar across the glowing shop glass so dusk storefronts keep architectural depth
      x.fillStyle="#000";x.fillRect(X+42,Y+21,3,27);x.fillRect(X+6,Y+34,72,2.4);x.fillRect(X+24,Y+21,1.6,27);x.fillRect(X+61,Y+21,1.6,27);continue}
    // deep recessed shopframe & stone stallriser plinth below the window
    x.fillStyle="#42362b";x.fillRect(X+2,Y+18,104,38);
    x.fillStyle="#7b7162";x.fillRect(X+4,Y+48,76,8);
    const swg=x.createLinearGradient(X,Y+20,X,Y+48);swg.addColorStop(0,"#2c3e4b");swg.addColorStop(.5,"#1a242c");swg.addColorStop(1,"#11181d");
    x.fillStyle=swg;x.fillRect(X+6,Y+20,72,28);
    x.fillStyle="rgba(10,14,18,.5)";x.fillRect(X+6,Y+20,72,4);
    x.fillStyle="rgba(182,216,232,.2)";x.fillRect(X+9,Y+25,13,9);x.fillRect(X+27,Y+25,13,9);x.fillRect(X+47,Y+25,12,9);
    x.fillStyle="#c9bfad";x.fillRect(X+42,Y+20,2.6,28);x.fillRect(X+24,Y+20,1.5,28);x.fillRect(X+61,Y+20,1.5,28);x.fillRect(X+6,Y+33,72,2);
    // panelled harbour timber door with glazed upper light
    x.fillStyle="#573a22";x.fillRect(X+82,Y+20,20,36);x.fillStyle="rgba(0,0,0,.35)";x.fillRect(X+82,Y+20,20,2.5);x.fillRect(X+82,Y+20,2,36);
    x.fillStyle="#243540";x.fillRect(X+85,Y+24,14,15);x.fillStyle="rgba(186,216,230,.24)";x.fillRect(X+87,Y+26,10,6);
    x.fillStyle="#452d1a";x.fillRect(X+85,Y+42,14,10);
    // (the awnings over the shopfronts, and the shade under them, are built on the street side: see buildOldQuay.
    // Painted here, the shade showed on walls with no awning)
  }
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=renderer.capabilities.getMaxAnisotropy();return t;
}
function townBlockGeo(w,h,d){
  const g=new THREE.BoxGeometry(w,h,d),uv=g.attributes.uv,n=g.attributes.normal;
  for(let i=0;i<uv.count;i++){
    if(Math.abs(n.getY(i))>.5)uv.setXY(i,.02,.02);
    else uv.setXY(i,uv.getX(i)*(Math.abs(n.getX(i))>.5?d:w)/16,uv.getY(i)*h/12.8);
  }
  return g;
}
/* ---------- OLD QUAY: the port town on the east side ----------
   Six blocks between the town's streets (the streets themselves are untouched): terraces with shops, a market
   courtyard round a clock tower, workshops in old warehouses, houses round a garden, a civic square with the
   Harbour Hall and a fountain, and the Auto Gallery's block. Everything built here has a collider, and nothing
   stands nearer a street's centre line than 9 m (road 5.2, pavement 2.8). The avenue through the middle curves
   (z 40 in the west, 34 in the east), so the blocks beside it are set back to suit, not to a straight line. */
// a pitched roof, one unit each way: the ridge runs along z, the underside is open (it sits on a wall)
const ROOF_GEO=(()=>{const a=[-.5,0,-.5],b=[.5,0,-.5],c=[0,1,-.5],d=[-.5,0,.5],e=[.5,0,.5],f=[0,1,.5],
  g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute([a,d,f,a,f,c,b,c,f,b,f,e,a,c,b,d,e,f].flat(),3));g.computeVertexNormals();return g})();
const DRUM_GEO=new THREE.CylinderGeometry(.5,.5,1,14);
// a café parasol's canopy: a low eight-sided cone, 1 wide and 1 high before scaling
const PARASOL_GEO=new THREE.ConeGeometry(.5,1,8);
// what was built, for the map, the tests and anything that later needs to know where the town's places are
// (benches: where you can sit, round the fountain; kitchen: the market stall that serves a meal, and the spot in the
// aisle in front of it where you ask for one. Both are for js/life.js's needs)
/** @typedef {{x:number,z:number}} ParkPoint */
/** @typedef {{x:number,z:number,h:number}} ParkBench */
/** @typedef {{x0:number,x1:number,z0:number,z1:number,pts:ParkPoint[]}} ParkBounds */
/** @typedef {{loop:ParkPoint[],benches:ParkBench[],picnic:ParkPoint[],bounds:ParkBounds}} QuayPark */
const QUAY={kit:[],outskirts:/** @type {{x:number,z:number,hx:number,hz:number,kind?:string}[]} */ ([]),pools:[],floors:[],gym:/** @type {any} */ (null),houses:0,lights:/** @type {{x0:number,z0:number,x1:number,z1:number,low:number}[]} */ ([]),tower:[655,-41],fountain:[655,135],hall:[655,70,20,12],market:[639,671,-101,18],plaza:[629,681,90,181],
  gaps:[["w",629,-41],["e",681,-41],["s",655,29]],sheds:[],benches:[],kitchen:null,
  park:/** @type {QuayPark} */ ({loop:[],benches:[],picnic:[],bounds:{x0:0,x1:0,z0:0,z1:0,pts:[]}})};
const inPark=(x,z,pad=0)=>{const b=QUAY.park.bounds;return b.x1>b.x0&&x>=b.x0-pad&&x<=b.x1+pad&&z>=b.z0-pad&&z<=b.z1+pad};
// The square keeps the same six walkable slabs. World-space UVs line the joints up
// through the differently coloured borders. The 8 m repeat is local to this square.
function quayPaving(slabs){
  const c=document.createElement("canvas");c.width=c.height=256;
  const ctx=c.getContext("2d");
  ctx.fillStyle="#958b7e";ctx.fillRect(0,0,256,256);
  for(let j=0;j<16;j++)for(let i=-1;i<8;i++){
    const x=i*32+(j%2)*16,y=j*16,v=218+Math.floor(34*rnd(i+12,j+32));
    ctx.fillStyle="rgb("+v+","+(v-3)+","+(v-8)+")";ctx.fillRect(x+1,y+1,31,15);
    ctx.fillStyle="rgba(255,255,255,.55)";ctx.fillRect(x+1,y+1,31,1);
    ctx.fillStyle="rgba(82,63,51,.13)";ctx.fillRect(x+1,y+15,31,1);
  }
  const tex=new THREE.CanvasTexture(c);tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.anisotropy=4;
  const g=merge(slabs),{position,uv}=g.attributes;
  for(let i=0;i<position.count;i++)uv.setXY(i,(position.getX(i)-656)/8,(position.getZ(i)-136)/8);
  const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true,map:tex}));
  m.name="HarbourSquarePaving";m.receiveShadow=true;scene.add(m);
}

// Only Enhanced World has a separate classic batch to swap out. Never change
// QUAY, the obstacle grid or the scene until the entire replacement is ready.
async function harbourSquareModel(fallback){
  const url="assets/models/harbour-square-1.glb";
  const [asset]=await Promise.all([loadModel(url),modelsReady()]);
  if(!asset)return;
  const root=asset.scene;
  const parts=["HarbourHall","Fanlights","Fountain","Water"].map(name=>root.getObjectByName(name));
  if(root.children.length!==4||parts.some(o=>!o||o.parent!==root||!o.isMesh||!o.geometry.attributes.color||
    !o.geometry.attributes.normal||!o.geometry.index||!o.material.isMeshStandardMaterial)){
    modelFree(root);modelFailed(url,new Error("Incomplete harbour square"));return;
  }
  const [hall,glass,basin,waterSurface]=parts;
  const [hx,hz]=QUAY.hall,[fx,fz]=QUAY.fountain,[x0,x1,z0,z1]=QUAY.plaza;
  hall.position.set(hx,meshH(hx,hz),hz);glass.position.copy(hall.position);
  basin.position.set(fx,meshH((x0+x1)/2,(z0+z1)/2),fz);waterSurface.position.copy(basin.position);
  hall.castShadow=basin.castShadow=true;
  for(const mesh of parts)mesh.receiveShadow=true;
  // Use the same amber dusk response as the other civic windows.
  glass.material.dispose();glass.material=winGlowMat;
  scene.add(root);scene.remove(fallback);
  for(const mesh of fallback.children)mesh.geometry.dispose();  // materials belong to the town
  MODELS.files.get(url).state="ready";
}

// One atlas and one draw for all painted boards and hanging shop signs. Wide boards use full 512x128 rows;
// cream hanging shop signs pack two 256x128 panels per row below them so the whole district stays one draw call.
function quayBoards(boards){
  const wideLabels=[...new Set(boards.filter(b=>!b.blade).map(b=>b.label))];
  const bladeLabels=[...new Set(boards.filter(b=>b.blade).map(b=>b.label))];
  const bladeRows=Math.ceil(bladeLabels.length/2),totalRows=wideLabels.length+bladeRows;
  const canvas=document.createElement("canvas");
  canvas.width=512;canvas.height=128*totalRows;
  const ctx=canvas.getContext("2d");
  wideLabels.forEach((label,i)=>{
    const y=i*128;
    ctx.fillStyle=i%3===1?"#93432f":"#12494b";ctx.fillRect(0,y,512,128);
    ctx.strokeStyle="#f5c578";ctx.lineWidth=5;ctx.strokeRect(9,y+9,494,110);
    ctx.fillStyle="#fff2cd";ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.font="bold "+(label.length>16?42:60)+"px Georgia,serif";ctx.fillText(label,256,y+66,464);
  });
  bladeLabels.forEach((label,i)=>{
    const x=(i&1)*256,y=(wideLabels.length+(i>>1))*128;
    ctx.fillStyle="#e8e0cf";ctx.fillRect(x,y,256,128);
    ctx.strokeStyle="#435252";ctx.lineWidth=6;ctx.strokeRect(x+8,y+8,240,112);
    ctx.fillStyle="#18262a";ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.font="bold "+(label.length>8?38:46)+"px Georgia,serif";ctx.fillText(label,x+128,y+66,220);
  });
  const faces=boards.map(({label,x,y,z,w,a,blade})=>{
    const h=blade?w/2:w/4,g=new THREE.PlaneGeometry(w,h),uv=g.attributes.uv;
    if(blade){
      const idx=bladeLabels.indexOf(label),row=wideLabels.length+(idx>>1),u0=(idx&1)*.5;
      for(let i=0;i<4;i++){uv.setX(i,u0+uv.getX(i)*.5);uv.setY(i,1-(row+1-uv.getY(i))/totalRows)}
    }else{
      const row=wideLabels.indexOf(label);
      for(let i=0;i<4;i++)uv.setY(i,1-(row+1-uv.getY(i))/totalRows);
    }
    return {g,m:mat(x,y,z,a),c:0xffffff};
  });
  const map=new THREE.CanvasTexture(canvas);map.encoding=THREE.sRGBEncoding;map.anisotropy=4;
  const signs=new THREE.Mesh(merge(faces),new THREE.MeshBasicMaterial({map}));
  signs.name="QuayBoards";scene.add(signs);
  for(const f of faces)f.g.dispose();
}

// Street furniture, outskirts and harbour props use fixed seeds and plots. Never consume the terrace or planting RNG.
function dressQuay(box,extraBoards=[]){
  const boards=[...extraBoards],stone=0xe3cfa9,teal=0x205658,iron=0x283838,wood=0x915737,tile=0xb55938;
  const board=(label,x,y,z,w,a=0)=>boards.push({label,x,y,z,w,a});
  const solid=(x,z,hx,hz,kind="kit")=>{const b=addBox(x,z,hx,hz,0);b.kind=kind;QUAY.kit.push(b);return b};
  const glow=(x,y,z,w,h,d)=>tileOf(x,z).win.push({g:GEO.box,m:mat(x,y,z,0,w,h,d),c:0x36565b});
  const outskirtClear=(x,z,r)=>{
    const nr=nearestRoad(x,z,r+16);if(nr&&nr.d<nr.e.half+r+3.5)return false;
    return !QUAY.outskirts.some(p=>Math.abs(x-p.x)<p.hx+r+1&&Math.abs(z-p.z)<p.hz+r+1);
  };
  const kitNear=(x,z,r)=>QUAY.kit.some(k=>Math.abs(x-k.x)<k.hx+r&&Math.abs(z-k.z)<k.hz+r);
  const tree=(x,y,z,s,orchard=false)=>{
    const r=orchard ? .2 : .41*s;
    if(!orchard){
      box(x,y+.24,z,2*r,.5,2*r,tile);
      box(x,y+.51,z,2*r+.08,.11,2*r+.08,stone);
      box(x,y+.58,z,2*r-.1,.06,2*r-.1,0x525e32);
    }
    box(x,y+1.6,z,.22*s,3.2,.22*s,wood);
    for(let i=0;i<3;i++){
      const a=i*TAU/3+x;
      box(x+.55*s*Math.sin(a),y+3.6+i*.38,z+.55*s*Math.cos(a),1.35*s,1.23*s,1.35*s,
        [0x416339,0x607c3a,0x82964a][i],a,VGEO.crownFar);
    }
    solid(x,z,r+.04,r+.04,orchard?"orchardTree":"tree");
  };
  const bench=(x,y,z,side)=>{
    for(const k of [-1,1])box(x+.78*k,y+.22,z,.13,.44,.5,iron);
    box(x,y+.46,z,2,.11,.56,wood);
    for(const h of [.69,.86])box(x,y+h,z+side*.24,2,.14,.08,wood);
    for(const k of [-1,1])box(x+.78*k,y+.68,z+side*.24,.07,.5,.07,iron);
    solid(x,z,1,.29);
  };
  const kiosk=(x,y,z,label)=>{
    box(x,y+.6,z,3,1.2,2,teal);box(x,y+1.19,z,3.3,.13,2.26,stone);
    glow(x,y+1.99,z,2.88,1.49,1.9);
    for(const dx of [-1.45,0,1.45])for(const dz of [-.96,.96])box(x+dx,y+2,z+dz,.12,1.6,.12,teal);
    box(x,y+2.97,z,3.5,.64,2.42,teal);box(x,y+3.3,z,2.75,.8,3.8,tile,Math.PI/2,ROOF_GEO);
    // (the roof shape is open underneath: from below, a soffit closes it)
    box(x,y+3.31,z,3.8,.03,2.75,0x6e3a28);
    for(const f of [-1,1]){
      board(label,x,y+2.96,z+f*1.22,2.45,f<0?Math.PI:0);
      for(let k=-2;k<=2;k++)box(x+k*.5,y+1.36,z+f*1.08,.36,.19,.18,k%2?0xda7143:0xf2ba51);
    }
    solid(x,z,1.65,1.14);
    QUAY.pools.push({x,z,r:5});
  };
  // Low coastal villas and walled garden plots outside the orchard walls, fading Old Quay into the countryside.
  const villa=(vx,vz,yaw,tint)=>{
    if(!outskirtClear(vx,vz,7.5))return;
    const cs=Math.cos(yaw),sn=Math.sin(yaw),y=meshH(vx,vz);
    const rot=(lx,lz)=>[vx+lx*cs+lz*sn,vz-lx*sn+lz*cs];
    const part=(lx,ly,lz,w,h,d,c,ry=0,g=GEO.box)=>{
      const[px,pz]=rot(lx,lz);box(px,y+ly,pz,w,h,d,c,yaw+ry,g);
    };
    const winP=(lx,ly,lz,w,h,d)=>{
      const[px,pz]=rot(lx,lz);tileOf(px,pz).win.push({g:GEO.box,m:mat(px,y+ly,pz,yaw,w,h,d),c:0x22323a});
    };
    // Deep stone plinth skirts the slope under the main volume, side wing and terrace so nothing floats.
    part(0,.15,0,10.2,2.7,7.6,0xc5b79c);
    part(-5.2,.05,-.5,3.4,2.5,4.8,0xc5b79c);
    part(0,-.05,4.8,9.2,2.3,2.9,0xc5b79c);
    part(0,2.75,0,9.4,3.7,6.8,tint);
    part(0,4.66,0,9.9,.18,7.3,stone);
    part(0,4.76,0,7.4,1.9,10.0,tile,Math.PI/2,ROOF_GEO);
    part(0,4.77,0,10.0,.04,7.4,0x6e3a28);
    part(0,6.68,0,10.0,.16,.24,0x7d3d29);
    part(2.6,6.1,-1.4,.7,1.9,.7,0x8f5f48);part(2.6,7.1,-1.4,.92,.14,.92,0x645044);
    // Low side wing + grounded terrace deck & timber pergola with bougainvillea blooms.
    part(-5.2,2.35,-.5,3.2,2.6,4.6,0xece0c8);
    part(-5.2,3.74,-.5,3.5,.24,4.9,stone);
    part(0,1.12,4.8,9.3,.16,3.0,0xd7c7aa);
    for(const px of [-3.8,-1.2,1.4,3.8])part(px,2.32,5.9,.18,2.3,.18,wood);
    for(const pz of [3.9,4.9,5.9])part(0,3.48,pz,8.0,.14,.14,wood);
    for(const bx of [-2.8,.4,3.0])part(bx,3.64,5.6,1.1,.28,.65,0xc2386e);
    // Front door and shuttered windows (dusk-glowing glass via tileOf.win).
    part(0,1.95,3.44,1.25,2.25,.12,wood);part(0,3.15,3.48,1.5,.16,.2,stone);
    for(const wx of [-2.8,2.8]){
      winP(wx,2.7,3.42,1.15,1.25,.08);
      for(const s of [-1,1])part(wx+s*.78,2.7,3.45,.38,1.3,.07,0x2f5f49);
      part(wx,2.04,3.48,1.35,.1,.16,stone);
    }
    for(const sx of [-1,1]){
      winP(sx*4.72,2.7,0,.08,1.25,1.2);
      part(sx*4.76,2.04,0,.16,.1,1.4,stone);
    }
    const[tx,tz]=rot(5.8,3.6);tree(tx,meshH(tx,tz),tz,1.05,true);
    const hx=Math.abs(cs)>.5?6.9:6.3,hz=Math.abs(cs)>.5?6.3:6.9;
    QUAY.outskirts.push({x:vx,z:vz,hx,hz,kind:"villa"});
    solid(vx,vz,hx,hz,"villa");
  };
  const gardenPlot=(gx,gz,w,d,gateDir)=>{
    if(!outskirtClear(gx,gz,Math.max(w,d)/2+1))return;
    // Low stone border walls with an open town-facing gap.
    const seg=(x,z,sw,sd)=>{
      const sy=meshH(x,z);
      box(x,sy+.32,z,sw,1.05,sd,0xc4ad87);box(x,sy+.88,z,sw+.08,.14,sd+.08,stone);
      solid(x,z,sw/2+.04,sd/2+.04,"gardenWall");
    };
    const gapW=3.0;
    for(const sz of [-1,1]){
      const wz=gz+sz*d/2;
      if((gateDir===1&&sz>0)||(gateDir===-1&&sz<0)){
        const sideW=(w-gapW)/2;
        seg(gx-(gapW+sideW)/2,wz,sideW,.55);seg(gx+(gapW+sideW)/2,wz,sideW,.55);
      }else seg(gx,wz,w,.55);
    }
    for(const sx of [-1,1]){
      const wx=gx+sx*w/2;
      if((gateDir===2&&sx>0)||(gateDir===-2&&sx<0)){
        const sideD=(d-gapW)/2;
        seg(wx,gz-(gapW+sideD)/2,.55,sideD);seg(wx,gz+(gapW+sideD)/2,.55,sideD);
      }else seg(wx,gz,.55,d);
    }
    // Raised timber-edged tilled garden beds with leafy herb rows and stakes.
    const rows=3,bedW=w-4.2,bedD=1.75;
    for(let r=0;r<rows;r++){
      const bz=gz+(r-1)*(d-3.4)/2.2,by=meshH(gx-.6,bz);
      box(gx-.6,by+.14,bz,bedW,.34,bedD,wood);
      box(gx-.6,by+.28,bz,bedW-.24,.14,bedD-.24,0x664b34);
      for(let c=-3;c<=3;c++){
        const cx=gx-.6+c*(bedW-1.2)/6;
        box(cx,by+.46,bz+(r%2?.24:-.24),.62,.34,.58,c%2?0x4b7438:0x668a40,c*.7,VGEO.crownFar);
        if(c%2===0)box(cx,by+.62,bz,.06,.75,.06,wood);
      }
    }
    // Small stone water trough + terracotta-roofed timber potting shed in one corner.
    const tx=gx+w/2-2.0,tz=gz-d/2+2.0,ty=meshH(tx,tz);
    box(tx,ty+.42,tz,1.9,.84,1.1,0xbfb29a);box(tx,ty+.82,tz,1.5,.06,.74,0x3c8ba0);
    solid(tx,tz,.98,.58,"gardenTrough");
    const sx=gx+w/2-2.1,sz=gz+d/2-2.1,sy=meshH(sx,sz);
    box(sx,sy+1.05,sz,2.3,2.1,1.9,wood);
    box(sx,sy+2.12,sz,2.2,.68,2.6,tile,Math.PI/2,ROOF_GEO);box(sx,sy+2.13,sz,2.6,.03,2.2,0x6e3a28);
    solid(sx,sz,1.2,1.0,"gardenShed");
    QUAY.outskirts.push({x:gx,z:gz,hx:w/2+1,hz:d/2+1,kind:"gardenPlot"});
  };
  villa(522,-62,Math.PI/2,0xf2e8d4);
  villa(522,126,Math.PI/2,0xecd8b8);
  villa(628,-154,0,0xe8cfb8);
  villa(798,128,-Math.PI/2,0xeee2c8);
  gardenPlot(578,-148,14,10,1);
  gardenPlot(526,82,12,11,2);
  gardenPlot(616,218,15,10,-1);
  gardenPlot(722,218,14,10,-1);
  // Interrupted orchard walls with fixed-seed scattered groves outside them.
  const orchardPts=[];
  for(const side of [-1,1]){
    const wall=(x,z,alongX)=>{
      const y=meshH(x,z),w=alongX?18:.66,d=alongX?.66:18;
      box(x,y+.36,z,w,1.14,d,0xc4ad87);box(x,y+.95,z,w+.1,.16,d+.1,stone);
      solid(x,z,w/2+.05,d/2+.05,"orchardWall");
      const count=2+Math.floor(rnd(x*1.17+side*3.1,z*1.31-side*2.7)*3);
      for(let i=0;i<count;i++){
        const h1=rnd(x*1.37+i*7.3,z*1.73-i*5.1);
        const h2=rnd(x*2.11-i*4.7,z*1.59+i*9.2);
        const h3=rnd(x*1.83+i*11.1,z*2.29-i*3.7);
        const along=((i+.5)/count-.5)*16+(h1-.5)*3.8;
        const out=side*(2.3+h2*6.5);
        const tx=x+(alongX?along:out),tz=z+(alongX?out:along);
        if(!outskirtClear(tx,tz,1.4))continue;
        if(!alongX&&Math.abs(tz-(side<0?40:33))<24)continue;
        if(orchardPts.some(([ox,oz])=>Math.hypot(tx-ox,tz-oz)<2.8))continue;
        orchardPts.push([tx,tz]);
        tree(tx,meshH(tx,tz),tz,.96+h3*.72,true);
      }
    };
    for(const x of [579,600,643,666,711,736])wall(x,side<0?-132:202,true);
    for(const z of [-99,-78,-50,-29,0,72,94,121,144,168])wall(side<0?548:772,z,false);
    const x=side<0?535:782,mid=side<0?40:33;
    for(const f of [-1,1]){
      const z=mid+f*13,y=meshH(x,z);
      box(x,y+1.86,z,1.35,4,1.35,stone);box(x,y+.48,z,1.64,1,1.64,0xb09173);
      box(x,y+3.9,z,1.64,.28,1.64,tile);glow(x,y+4.43,z,.52,.8,.52);
      box(x,y+4.87,z,.75,.13,.75,iron);solid(x,z,.82,.82);
      palm(x+side*2,z+f*8.6,meshH(x+side*2,z+f*8.6),1.15);
      QUAY.kit.push({x:x+side*2,z:z+f*8.6,hx:.52,hz:.52});
      // (the board and its plinth end 8 cm short of the pier's base, so the pier never cuts off a letter)
      const bz=z+f*4.35;
      box(x,y+2.26,bz,.38,1.76,6.8,teal);box(x,y+.68,bz,.78,1.48,6.8,stone);
      board("Port Meridien · Old Quay",x+side*.2,y+2.26,bz,6.65,side*Math.PI/2);
      board("Port Meridien · Old Quay",x-side*.2,y+2.26,bz,6.65,-side*Math.PI/2);
      solid(x,bz,.39,3.4);
    }
  }
  // The walk line is 6.3 m from the centre. Use the back of the 2.8 m footway.
  for(const e of EDGES){
    if(e.type!=="town"||e.a.x<560||e.b.x>761||e.a.z<33||e.a.z>41||e.b.z<33||e.b.z>41)continue;
    for(const f of [-1,1])for(const s of [19,25,40,46]){
      if(s>e.len-16)continue;
      const p=edgePos(e,s),x=p.x,z=p.z+f*7.59,y=surfH(x,z);
      if(galleryWayIn(x,z)||Math.abs(x-655)<4)continue;
      if(s===25)bench(x,y,z,f);
      else if(s===46){
        box(x,y+.46,z,.52,.92,.52,teal);box(x,y+.96,z,.6,.1,.6,iron);solid(x,z,.3,.3);
      }else tree(x,y,z,.88);
    }
  }
  for(const x of [620,690])for(const z of [-120,190])for(const f of [-1,1]){
    const bx=x+f*13,bz=z+(z<0?7.6:-7.6),y=surfH(bx,bz);
    box(bx,y+.44,bz,.23,.88,.23,iron);box(bx,y+.74,bz,.26,.1,.26,stone);solid(bx,bz,.13,.13);
  }
  // Port workshops, harbour props (rope bollards, anchors, boats on trailers) and the harbour turn.
  for(let i=0;i<4;i++)board(["SAIL LOFT","TIDE WORKS","BLUE KEEL","DOCK NINE"][i],728,meshH(725,-97+i*36)+3,-83+i*36+.24,5);
  // (centred in the bay between the pilasters at x=739 and 746, so none cuts through the lettering)
  board("HARBOUR →",742.5,meshH(725,11)+3,25.24,5.6);
  const ropeBollards=pts=>{
    const rope=0xc4a46c,kept=[];
    for(const [bx,bz] of pts){
      if(kitNear(bx,bz,.55))continue;
      const by=meshH(bx,bz);
      box(bx,by+.12,bz,.42,.24,.42,0x3a4246,0,DRUM_GEO);
      box(bx,by+.42,bz,.24,.56,.24,iron,0,DRUM_GEO);
      box(bx,by+.73,bz,.34,.11,.34,iron,0,DRUM_GEO);
      box(bx,by+.61,bz,.30,.07,.30,rope,0,DRUM_GEO);
      solid(bx,bz,.22,.22,"bollard");
      kept.push([bx,by+.61,bz]);
    }
    for(let i=0;i<kept.length-1;i++){
      const[x0,y0,z0]=kept[i],[x1,y1,z1]=kept[i+1],segs=6;
      for(let k=0;k<segs;k++){
        const t0=k/segs,t1=(k+1)/segs;
        const ax=lerp(x0,x1,t0),az=lerp(z0,z1,t0),ay=lerp(y0,y1,t0)-.28*4*t0*(1-t0);
        const bx=lerp(x0,x1,t1),bz=lerp(z0,z1,t1),by=lerp(y0,y1,t1)-.28*4*t1*(1-t1);
        const dx=bx-ax,dy=by-ay,dz=bz-az,hz=Math.hypot(dx,dz),L=Math.hypot(hz,dy);
        tileOf((ax+bx)/2,(az+bz)/2).solid.push({g:GEO.box,m:mat((ax+bx)/2,(ay+by)/2,(az+bz)/2,Math.atan2(dx,dz),.06,.06,L,-Math.atan2(dy,hz)),c:rope});
      }
    }
  };
  const anchorProp=(ax,az,yaw)=>{
    if(kitNear(ax,az,.65))return;
    const cs=Math.cos(yaw),sn=Math.sin(yaw),y=meshH(ax,az);
    const p=(lx,ly,lz,w,h,d,c,rx=0,rz=0,g=GEO.box)=>{
      const wx=ax+lx*cs+lz*sn,wz=az-lx*sn+lz*cs;
      tileOf(wx,wz).solid.push({g,m:mat(wx,y+ly,wz,yaw,w,h,d,rx,rz),c});
    };
    // Timber sleepers under a heavy cast-iron harbour anchor resting upright against the workshop verge.
    p(0,.09,-.22,1.15,.18,.22,wood);p(0,.09,.22,1.15,.18,.22,wood);
    p(0,.88,0,.16,1.38,.16,iron,.18,0);
    p(0,1.42,.1,.88,.14,.16,0x6e4e33,.18,0);
    p(0,1.62,.14,.28,.28,.08,0x495458,0,0,DRUM_GEO);
    p(0,.28,-.09,.62,.16,.16,iron);
    for(const s of [-1,1]){
      p(s*.44,.44,-.06,.48,.14,.14,iron,0,s*.58);
      p(s*.62,.62,-.04,.24,.26,.14,0x495458,0,s*.35,PARASOL_GEO);
    }
    solid(ax,az,.58,.58,"anchor");
  };
  const trailerBoat=(tx,tz,yaw)=>{
    const cs=Math.cos(yaw),sn=Math.sin(yaw),y=meshH(tx,tz);
    const p=(lx,ly,lz,w,h,d,c,rx=0,rz=0,g=GEO.box)=>{
      const wx=tx+lx*cs+lz*sn,wz=tz-lx*sn+lz*cs;
      tileOf(wx,wz).solid.push({g,m:mat(wx,y+ly,wz,yaw,w,h,d,rx,rz),c});
    };
    const steel=0x6f777d,hull=0xf2efe8,navy=0x1b465c,trim=0xb55938;
    // Galvanised road trailer: main frame, A-frame hitch tongue, jockey wheel, twin rubber wheels & bunk rails.
    p(0,.44,-.25,1.26,.1,3.15,steel);
    for(const s of [-1,1]){
      p(s*.28,.44,1.88,.08,.09,1.25,steel,0,0);
      p(s*.76,.35,-.35,.68,.22,.68,0x25282b,0,Math.PI/2,DRUM_GEO);
      p(s*.80,.35,-.35,.34,.24,.34,0xbcc2c6,0,Math.PI/2,DRUM_GEO);
      p(s*.76,.74,-.35,.28,.07,.86,steel);
      p(s*.46,.58,-.25,.12,.16,2.8,0x44494e);
    }
    p(0,.44,2.45,.18,.12,.36,steel);p(0,.22,2.15,.08,.42,.08,steel);
    // Small coastal skiff resting on the bunks: tapered bow, navy waterline, teak benches & tucked outboard.
    p(0,.88,-.45,1.52,.56,2.85,hull);
    p(0,.70,-.45,1.56,.16,2.88,navy);
    p(0,.88,1.35,1.08,.52,1.15,hull);p(0,.70,1.35,1.12,.15,1.18,navy);
    p(0,.90,2.08,.56,.46,.55,hull);p(0,.74,2.08,.60,.14,.58,navy);
    for(const s of [-1,1])p(s*.74,1.18,-.22,.1,.1,3.35,trim);
    p(0,1.18,-1.84,1.54,.12,.12,trim);
    for(const bz of [-1.25,-.15,.85])p(0,1.02,bz,1.36,.08,.34,wood);
    p(0,1.15,-2.05,.36,.52,.38,0x333a40);p(0,.76,-2.08,.12,.42,.18,steel);
    const hx=Math.abs(cs)>.5?1.0:2.65,hz=Math.abs(cs)>.5?2.65:1.0;
    solid(tx,tz,hx,hz,"trailerBoat");
  };
  ropeBollards([[737.2,26.25],[739.4,26.25],[741.6,26.25]]);
  ropeBollards([[699.4,-107],[699.4,-104],[699.4,-101]]);
  ropeBollards([[699.4,-55],[699.4,-52],[699.4,-49]]);
  ropeBollards([[750.6,-35],[750.6,-32],[750.6,-29]]);
  ropeBollards([[750.6,17],[750.6,20],[750.6,23]]);
  anchorProp(744.3,26.25,.12);
  anchorProp(699.5,-69.5,1.45);
  trailerBoat(747.4,-5.4,Math.PI/2);
  trailerBoat(703.2,-41.2,-Math.PI/2);
  // The square's centre and its east-west walking line at z=115.5 stay clear.
  const py=meshH(655,135.5)+.08;
  for(const f of [-1,1]){
    const x=655+f*14;
    for(const z of [100,112,124,146,155,171])tree(x,py,z,1.58);
    for(const z of [105,151])bench(x,py,z,f);
    for(const z of [129,141]){
      const lx=655+f*6;
      box(lx,py+.35,z,.54,.7,.54,teal);box(lx,py+2,z,.17,3.6,.17,iron);
      box(lx,py+3.82,z,.62,.14,.62,teal);glow(lx,py+4.27,z,.47,.8,.47);
      box(lx,py+4.72,z,.72,.14,.72,teal);box(lx,py+4.97,z,.7,.38,.7,teal,0,PARASOL_GEO);
      solid(lx,z,.27,.27);QUAY.pools.push({x:lx,z,r:7});
    }
  }
  kiosk(635,py,120,"GAZETTE");
  kiosk(675,py,151,"CITRUS");
  // Frame the avenue lawn without touching the Hall.
  kiosk(646,meshH(646,50),50,"SEA SALT");
  for(const x of [637,655,672])tree(x,meshH(x,51),51,1.5);
  // Tables along the sail loft wall, outside the walking line.
  for(const x of [706,712,718]){
    const y=meshH(x,26.4);
    box(x,y+.76,26.4,1,.09,1,stone,0,DRUM_GEO);box(x,y+.36,26.4,.15,.72,.15,iron);
    for(const dx of [-.88,.88]){
      box(x+dx,y+.45,26.4,.46,.1,.46,wood);box(x+dx,y+.21,26.4,.15,.42,.15,iron);
    }
    solid(x,26.4,1.12,.5);
  }
  // The north verge pinches against the warehouse. Use the wide southern verge outside the forecourt.
  kiosk(741,meshH(741,46),46,"FIORI");
  // Gallery cornice, twin tiled ranges and stone piers over the existing display mullions.
  const gy=meshH(DEALER.x,DEALER.z);
  box(722,gy+10.97,84,40.36,.38,40.36,stone);
  for(const x of [712,732]){
    box(x,gy+11.16,84,20,3.4,40,tile,0,ROOF_GEO);
    box(x,gy+14.56,84,.32,.24,40,0x873e2b);
  }
  for(const dx of [-15,-10,-5,5,10,15]){
    // (the shaft stands 4 cm proud of the old display mullions, and shaft and cap stop under the sign's foot)
    box(722+dx,gy+3.63,63.78,.58,6.94,.4,stone);
    box(722+dx,gy+7.28,63.72,1.16,.52,.54,stone);
  }
  for(const f of [-1,1]){
    const x=722+f*19;
    box(x,gy+5.6,63.94,1.35,10.7,.26,stone);
    palm(722+f*24,53,meshH(722+f*24,53),.85);
    QUAY.kit.push({x:722+f*24,z:53,hx:.39,hz:.39});
  }
  buildOliveTerracePark(box,board,solid,glow);
  quayBoards(boards);
}
// ---------------------------------------------------------------- Olive Terrace Park (Life 2 step 5: look and layout)
// A walled garden park south of the harbour avenue: a limestone court round a basin, an olive grove with lavender rows
// to the west, a lawn under umbrella pines to the east, dry-stone terraces along the south, and one winding loop.
// Three meshes, each one draw call: the ground, everything built, and everything that grows. Their textures are drawn
// here, 256 px or smaller. The built and ground textures keep a different material in each channel, so one texture
// tiles for all of them.
const PARK_GRASS={x0:794,x1:910,z0:44,z1:108};
/** @type {(n:number,draw:(c:CanvasRenderingContext2D,n:number)=>void)=>Uint8ClampedArray} */
function parkPaint(n,draw){
  const c=document.createElement("canvas");c.width=c.height=n;
  const x=/** @type {CanvasRenderingContext2D} */ (c.getContext("2d",{willReadFrequently:true}));
  draw(x,n);return x.getImageData(0,0,n,n).data;
}
// four grey pictures, one to a channel, as raw data (a canvas would darken the colours by the fourth, its alpha)
function parkChannels(draws,n=256){
  const out=new Uint8Array(n*n*4);
  draws.forEach((draw,k)=>{const d=parkPaint(n,draw);for(let i=0;i<n*n;i++)out[i*4+k]=d[i*4]});
  return parkTexture(out,n);
}
function parkTexture(data,n){
  const t=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.anisotropy=isTouch?2:4;t.needsUpdate=true;return t;
}
const parkGrey=(v,a=1)=>"rgba("+(v|0)+","+(v|0)+","+(v|0)+","+a+")";
// draws a mark again across the edges it overlaps, so the picture tiles
function parkWrap(c,n,x,y,r,mark){
  if(x>r&&y>r&&x<n-r&&y<n-r){c.save();c.translate(x,y);mark();c.restore();return}
  for(const ox of [-n,0,n])for(const oy of [-n,0,n]){
    if(x+ox+r<0||x+ox-r>n||y+oy+r<0||y+oy-r>n)continue;
    c.save();c.translate(x+ox,y+oy);mark();c.restore();
  }
}
// thousands of small marks in sixteen greys from dark to light, a path to each grey: far quicker than one at a time.
// at(i) gives [x, y, reach, grey 0 to 1]; trace(i, x, y) adds the mark to the path
function parkMarks(c,n,count,at,trace,lo,hi,a,line=0){
  const by=Array.from({length:16},()=>/** @type {number[][]} */ ([]));
  for(let i=0;i<count;i++){
    const [x,y,r,v]=at(i),list=by[clamp(Math.floor(v*16),0,15)];
    if(x>r&&y>r&&x<n-r&&y<n-r)list.push([i,x,y]);
    else for(const ox of [-n,0,n])for(const oy of [-n,0,n])if(x+ox+r>0&&x+ox-r<n&&y+oy+r>0&&y+oy-r<n)list.push([i,x+ox,y+oy]);
  }
  by.forEach((list,k)=>{c.fillStyle=c.strokeStyle=parkGrey(lerp(lo,hi,(k+.5)/16),a);c.lineWidth=line||1;c.beginPath();for(const[i,x,y]of list)trace(i,x,y);line?c.stroke():c.fill()});
}
function parkMottle(c,n,seed,count,r0,r1,lo,hi,a){
  for(let i=0;i<count;i++){
    const r=lerp(r0,r1,rnd(i,seed)),v=lerp(lo,hi,rnd(i,seed+1));
    parkWrap(c,n,rnd(i,seed+2)*n,rnd(i,seed+3)*n,r,()=>{
      const g=c.createRadialGradient(0,0,0,0,0,r);g.addColorStop(0,parkGrey(v,a));g.addColorStop(1,parkGrey(v,0));
      c.fillStyle=g;c.fillRect(-r,-r,2*r,2*r);
    });
  }
}
// rounded stones in rough courses, with dark joints: dry-stone walling, or irregular paving when the rows are taller
function parkStones(c,n,seed,rows,wide,joint,lo,hi,gap=1,soft=24){
  c.fillStyle=parkGrey(joint);c.fillRect(0,0,n,n);
  const h=n/rows;
  for(let r=0;r<rows;r++){
    const parts=[];let sum=0;while(sum<n*.96){const w=h*wide*(.6+rnd(r*31+parts.length,seed)*.9);parts.push(w);sum+=w}
    let x=rnd(r,seed+5)*n;const k=n/sum;
    parts.forEach((w0,i)=>{
      const w=w0*k,q=r*40+i,v=lerp(lo,hi,rnd(q,seed+1)),jx=()=>(rnd(q*7+(jn++),seed+2)-.5)*h*.2;let jn=0;
      parkWrap(c,n,(x+w/2)%n,(r+.5)*h,Math.max(w,h),()=>{
        const e=Math.min(3.2,h*.1),a=w/2-e/2-gap,b=h/2-e/2-gap,p=[[-a+jx(),-b*.8],[-a*.8,-b+jx()*.4],[a*.8,-b+jx()*.4],[a+jx()*.5,-b*.75],[a+jx()*.5,b*.75],[a*.78,b+jx()*.3],[-a*.8,b+jx()*.3],[-a+jx()*.5,b*.78]];
        c.beginPath();p.forEach((s,m)=>m?c.lineTo(s[0],s[1]):c.moveTo(s[0],s[1]));c.closePath();c.lineJoin="round";c.lineWidth=e;
        const g=c.createLinearGradient(0,-b,0,b);g.addColorStop(0,parkGrey(Math.min(255,v+soft)));g.addColorStop(.3,parkGrey(v));g.addColorStop(1,parkGrey(v-soft*1.3));
        c.fillStyle=c.strokeStyle=g;c.fill();c.stroke();
      });
      x+=w;
    });
  }
  parkMottle(c,n,seed+9,120,3,14,joint,hi,.13);
}
function parkGroundTexture(){
  return parkChannels([
    // gravel: fine, with a few larger chips
    (c,n)=>{c.fillStyle=parkGrey(150);c.fillRect(0,0,n,n);parkMottle(c,n,11,60,14,46,110,190,.3);
      const r=i=>.55+rnd(i,3)*(i%17?1.15:2.2),at=i=>[rnd(i,1)*n,rnd(i,2)*n,4,rnd(i,5)];
      parkMarks(c,n,3600,at,(i,x,y)=>{c.moveTo(x+.4+r(i),y+.6);c.arc(x+.4,y+.6,r(i),0,TAU)},40,40,.3);
      parkMarks(c,n,3600,at,(i,x,y)=>{const a=rnd(i,6)*3,q=r(i);c.moveTo(x+Math.cos(a)*q,y+Math.sin(a)*q);c.ellipse(x,y,q,q*.75,a,0,TAU)},80,240,1)},
    // grass: short strokes, dark between, lighter at the tips
    (c,n)=>{c.fillStyle=parkGrey(70);c.fillRect(0,0,n,n);parkMottle(c,n,21,70,12,44,45,120,.4);
      parkMarks(c,n,3800,i=>[rnd(i,26)*n,rnd(i,27)*n,12,rnd(i,25)*.8+i/3800*.2],(i,x,y)=>{const l=4.5+rnd(i,23)*7.5,a=rnd(i,24)*TAU,dx=Math.cos(a)*l,dy=Math.sin(a)*l;c.moveTo(x,y);c.quadraticCurveTo(x+dx*.5+1,y+dy*.5,x+dx,y+dy)},80,196,.62,1)},
    // the court's irregular limestone paving
    (c,n)=>{parkStones(c,n,31,7,1.35,96,168,214,.4,5);parkMottle(c,n,33,500,1,7,120,240,.16)},
    // soil and leaf litter
    (c,n)=>{c.fillStyle=parkGrey(110);c.fillRect(0,0,n,n);parkMottle(c,n,41,150,4,30,50,170,.45);
      parkMarks(c,n,1500,i=>[rnd(i,45)*n,rnd(i,46)*n,5,rnd(i,43)],(i,x,y)=>{const l=1.4+rnd(i,44)*3.2,a=rnd(i,47)*TAU;c.moveTo(x+Math.cos(a)*l,y+Math.sin(a)*l);c.ellipse(x,y,l,l*.34,a,0,TAU)},60,230,.85)},
  ]);
}
function parkBuiltTexture(){
  return parkChannels([
    (c,n)=>parkStones(c,n,51,9,1.9,34,120,222),
    // dressed limestone: pitted, faintly streaked by the rain
    (c,n)=>{c.fillStyle=parkGrey(205);c.fillRect(0,0,n,n);parkMottle(c,n,61,130,8,50,150,238,.3);
      for(let i=0;i<900;i++){const r=.5+rnd(i,63)*1.5;parkWrap(c,n,rnd(i,64)*n,rnd(i,65)*n,r,()=>{c.fillStyle=parkGrey(110+rnd(i,66)*60,.5);c.beginPath();c.arc(0,0,r,0,TAU);c.fill()})}
      for(let i=0;i<46;i++){const w=2+rnd(i,67)*8;c.fillStyle=parkGrey(140,.1);c.fillRect(rnd(i,68)*n,0,w,n)}},
    // wood and bark: long grain up the picture
    (c,n)=>{c.fillStyle=parkGrey(165);c.fillRect(0,0,n,n);
      for(let i=0;i<520;i++){const x=rnd(i,71)*n,v=70+rnd(i,72)*165,w=.6+rnd(i,73)*3;for(const ox of x<8?[0,n]:x>n-8?[0,-n]:[0]){c.strokeStyle=parkGrey(v,.42);c.lineWidth=w;c.beginPath();for(let k=0;k<=8;k++){const y=k/8*n,q=x+ox+Math.sin(k/8*TAU+rnd(i,74)*TAU)*(1+rnd(i,75)*4);k?c.lineTo(q,y):c.moveTo(q,y)}c.stroke()}}},
    (c,n)=>{c.fillStyle=parkGrey(110);c.fillRect(0,0,n,n);parkMottle(c,n,81,220,3,22,50,185,.5)},
  ]);
}
// The leaves: a sprig of olive, a spray of cypress or pine, lavender in flower and a tuft of grass, a quarter each. The
// clear parts take the leaves' own colour, so no dark rim shows where the picture is shrunk
function parkLeafTexture(){
  const n=256,h=128,leaf=(c,x,y,a,l,w,col)=>{c.save();c.translate(x,y);c.rotate(a);c.fillStyle=col;c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(l*.45,-w,l,0);c.quadraticCurveTo(l*.45,w,0,0);c.fill();c.restore()};
  const hsl=(a,s,l)=>"hsl("+a+","+s+"%,"+l+"%)";
  const d=parkPaint(n,c=>{
    const cell=(i,draw)=>{c.save();c.translate((i%2)*h,(i>>1)*h);c.beginPath();c.rect(2,2,h-4,h-4);c.clip();draw();c.restore()};
    cell(0,()=>{for(let k=0;k<19;k++){
      let a=rnd(k,101)*TAU,x=64+Math.cos(a)*rnd(k,102)*24,y=64+Math.sin(a)*rnd(k,103)*24;const L=24+rnd(k,104)*16,bend=(rnd(k,105)-.5)*.09;
      for(let s=0;s<L;s+=3.1){x+=Math.cos(a)*3.1;y+=Math.sin(a)*3.1;a+=bend;if(Math.hypot(x-64,y-64)>57)break;
        for(const sg of [-1,1]){const q=k*50+s+sg,li=26+rnd(q,106)*30+s*.35;leaf(c,x,y,a+sg*(.55+rnd(q,107)*.5),9+rnd(q,108)*6,2+rnd(q,109)*1.1,hsl(72+rnd(q,110)*18,16+rnd(q,111)*14,li))}}}});
    cell(1,()=>{for(let k=0;k<84;k++){const a=-Math.PI/2+(rnd(k,121)-.5)*4.6,x0=64+(rnd(k,122)-.5)*48,y0=76+(rnd(k,123)-.5)*50,L=18+rnd(k,124)*20;
      for(let s=0;s<L;s+=2.2)for(const sg of [-1,1]){const q=k*60+s*3+sg,x=x0+Math.cos(a)*s,y=y0+Math.sin(a)*s;if(Math.hypot(x-64,y-64)>56)continue;leaf(c,x,y,a+sg*(.35+rnd(q,125)*.45),5+rnd(q,126)*4,.85,hsl(84+rnd(q,127)*22,15+rnd(q,128)*12,17+rnd(q,129)*22+s*.45))}}});
    cell(2,()=>{for(let k=0;k<62;k++){const x0=64+(rnd(k,131)-.5)*58,t=(rnd(k,132)-.5)*.9+(x0-64)*.012,L=54+rnd(k,133)*50;c.strokeStyle=hsl(84,16,38+rnd(k,134)*16);c.lineWidth=1.3;c.beginPath();c.moveTo(x0,126);c.quadraticCurveTo(x0+t*10,126-L*.5,x0+t*L*.62,126-L);c.stroke();
        for(let s=0;s<7;s++)leaf(c,x0+t*s*2.4,125-s*5,-Math.PI/2+(rnd(k*9+s,135)-.5)*1.7,10,1.5,hsl(82,15,34+rnd(k*9+s,136)*22));
        for(let s=0;s<8;s++){const u=1-s*.036,x=x0+t*L*.62*u*u,y=126-L*u;c.fillStyle=hsl(256+rnd(k*8+s,137)*20,17+rnd(k,138)*13,40+rnd(k*8+s,139)*22);c.beginPath();c.ellipse(x+(s%2?1.3:-1.3),y,2.1,1.9,0,0,TAU);c.fill()}}});
    cell(3,()=>{for(let k=0;k<120;k++){const x0=64+(rnd(k,141)-.5)*70,L=36+rnd(k,142)*80,t=(rnd(k,143)-.5)*50+(x0-64)*.5,w=1.5+rnd(k,144)*1.5;c.fillStyle=hsl(62+rnd(k,145)*32,24+rnd(k,146)*20,30+rnd(k,147)*28);c.beginPath();c.moveTo(x0-w,127);c.quadraticCurveTo(x0-w+t*.2,127-L*.6,x0+t,127-L);c.quadraticCurveTo(x0+w+t*.2,127-L*.6,x0+w,127);c.fill()}});
  });
  const avg=[0,1,2,3].map(q=>{let r=0,g=0,b=0,m=0;for(let y=0;y<h;y++)for(let x=0;x<h;x++){const i=((y+(q>>1)*h)*n+x+(q%2)*h)*4;if(d[i+3]>200){r+=d[i];g+=d[i+1];b+=d[i+2];m++}}return[r/m,g/m,b/m]});
  const out=new Uint8Array(d.buffer.slice(0));
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){const i=(y*n+x)*4;if(d[i+3]<40){const a=avg[(x>=h?1:0)+(y>=h?2:0)];out[i]=a[0];out[i+1]=a[1];out[i+2]=a[2]}}
  const t=parkTexture(out,n);t.encoding=THREE.sRGBEncoding;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;t.needsUpdate=true;return t;
}
// a smooth closed or open line through points, at about `step` metres
function parkCurve(pts,closed,step){
  const c=new THREE.CatmullRomCurve3(pts.map(p=>new V3(p[0],0,p[1])),closed,"centripetal"),n=Math.max(2,Math.round(c.getLength()/step));
  return c.getSpacedPoints(n).map(p=>({x:+p.x.toFixed(2),z:+p.z.toFixed(2)}));
}
const parkSeg=(x,z,a,b)=>{const dx=b.x-a.x,dz=b.z-a.z,t=clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);return Math.hypot(x-a.x-dx*t,z-a.z-dz*t)};
const PARK_MAP={x:788,z:32,w:128,d:80,nx:192,nz:128};
// how far inside the nearest path each point of the park is, in metres (below nought outside; -3 is as far as it tells).
// Worked out once, on the ground map's own grid, from the squares near each stretch of path only
function parkWalks(walks){
  const M=PARK_MAP,sx=M.w/M.nx,sz=M.d/M.nz,out=new Float32Array(M.nx*M.nz).fill(-3);
  for(const[line,half]of walks)for(let i=1;i<line.length;i++){
    const a=line[i-1],b=line[i],m=half+3,i0=Math.max(0,Math.floor((Math.min(a.x,b.x)-m-M.x)/sx)),i1=Math.min(M.nx-1,Math.ceil((Math.max(a.x,b.x)+m-M.x)/sx)),
      j0=Math.max(0,Math.floor((Math.min(a.z,b.z)-m-M.z)/sz)),j1=Math.min(M.nz-1,Math.ceil((Math.max(a.z,b.z)+m-M.z)/sz));
    for(let j=j0;j<=j1;j++)for(let q=i0;q<=i1;q++){const k=j*M.nx+q,d=half-parkSeg(M.x+(q+.5)*sx,M.z+(j+.5)*sz,a,b);if(d>out[k])out[k]=d}
  }
  return(x,z)=>{
    const u=clamp((x-M.x)/sx-.5,0,M.nx-1.001),v=clamp((z-M.z)/sz-.5,0,M.nz-1.001),i=Math.floor(u),j=Math.floor(v),k=j*M.nx+i;
    return lerp(lerp(out[k],out[k+1],u-i),lerp(out[k+M.nx],out[k+M.nx+1],u-i),v-j);
  };
}
// The ground: grass, worn earth, gravel, paving and planted soil, mixed for each pixel from how far it is from each
// edge (parkMask: metres inside the paths, the paving and the beds, and how dry the grass is), so edges stay sharp
// close up and fray a little, as real ones do. uv is metres from the park's middle.
const PARK_GROUND_GLSL=`
  vec4 K=texture2D(parkMask,(vUv-parkAt)/parkSize),a=texture2D(map,vUv*.46),b=texture2D(map,vUv*.041+.31),e=texture2D(map,vUv*.137+.62);
  float fray=(b.g-.38)*.5+(a.r-.58)*.3,sp=(K.r-.5)*4.+fray,sc=(K.g-.5)*4.,sb=(K.b-.5)*4.+fray*1.3;
  float dry=clamp(K.a*1.2-.1+(b.a-.42)*1.1,0.,1.);
  vec3 grass=mix(vec3(.082,.128,.03),vec3(.27,.215,.085),dry)*(.4+1.2*a.g)*(.62+.45*b.g+.42*e.g);
  vec3 soil=vec3(.125,.078,.046)*(.45+1.2*a.a);
  vec3 gravel=vec3(.285,.222,.142)*(.3+1.12*a.r)*(.6+.3*b.g+.5*e.a);
  vec3 pave=vec3(.36,.295,.205)*(.12+1.02*texture2D(map,vUv*.235).b)*(.7+.35*b.a+.3*e.a);
  vec3 col=mix(grass,soil,smoothstep(-.08,.16,sb));
  col=mix(col,mix(col,soil*1.5,.6),smoothstep(-.7,-.05,sp));
  col=mix(col,gravel,smoothstep(-.07,.07,sp));
  col=mix(col,mix(pave,vec3(.39,.325,.23)*(.72+.42*a.b),step(sc,.42)*.85)*(1.-.45*smoothstep(.05,0.,abs(sc-.44))),smoothstep(-.015,.015,sc));
  diffuseColor.rgb*=col;`;
function parkGround(py,at,edge){
  const {nx,nz,x:ax,z:az,w,d}=PARK_MAP,cx=852,cz=76,data=new Uint8Array(nx*nz*4),put=v=>clamp(Math.round((v/4+.5)*255),0,255);
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
    const m=at(ax+(i+.5)/nx*w,az+(j+.5)/nz*d),k=(j*nx+i)*4;
    data[k]=put(m.path);data[k+1]=put(m.pave);data[k+2]=put(m.bed);data[k+3]=clamp(m.dry*255,0,255);
  }
  const mask=new THREE.DataTexture(data,nx,nz,THREE.RGBAFormat);mask.magFilter=mask.minFilter=THREE.LinearFilter;mask.needsUpdate=true;
  // flat inside the walls; outside them it slopes away under the open ground
  const st=1.5,P=[],N=[],U=[],I=[],ids=new Map();
  const vert=(i,j)=>{const key=i*1000+j;let v=ids.get(key);if(v!==undefined)return v;
    const x=ax+i*st,z=az+j*st,o=edge(x,z),k=clamp(o/2.2,0,1);v=P.length/3;ids.set(key,v);
    P.push(x,o<=0?py:lerp(py,meshH(x,z)-.3,k*k*(3-2*k)),z);N.push(0,1,0);U.push(x-cx,z-cz);return v};
  for(let j=0;j<d/st;j++)for(let i=0;i<w/st;i++){
    if(edge(ax+(i+.5)*st,az+(j+.5)*st)>2.6)continue;
    const a=vert(i,j),b=vert(i+1,j),c=vert(i,j+1),e=vert(i+1,j+1);I.push(a,c,b,b,c,e);
  }
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));g.setIndex(I);
  const m=new THREE.MeshLambertMaterial({map:parkGroundTexture(),polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-4});
  m.onBeforeCompile=s=>{
    s.uniforms.parkMask={value:mask};s.uniforms.parkAt={value:new THREE.Vector2(ax-cx,az-cz)};s.uniforms.parkSize={value:new THREE.Vector2(w,d)};
    s.fragmentShader="uniform sampler2D parkMask;uniform vec2 parkAt,parkSize;\n"+s.fragmentShader.replace("#include <map_fragment>",PARK_GROUND_GLSL);
  };
  const mesh=new THREE.Mesh(g,m);mesh.name="OliveTerracePaving";mesh.receiveShadow=true;scene.add(mesh);
  // how many metres inside the gravel or the paving a point is, for the tests
  mesh.userData.firm=(x,z)=>{const i=clamp(Math.floor((x-ax)/w*nx),0,nx-1),j=clamp(Math.floor((z-az)/d*nz),0,nz-1),k=(j*nx+i)*4;return(Math.max(data[k],data[k+1])/255-.5)*4};
  return mesh;
}
// Everything built, and the trunks. `kind` picks the texture's channel: rubble, dressed stone, wood, soil, or plain
const PARK_KIND={rubble:[1,0,0,0],stone:[0,1,0,0],wood:[0,0,1,0],soil:[0,0,0,1],plain:[0,0,0,0]};
function parkBuilder(gy){
  const P=[],N=[],C=[],U=[],K=[],I=[],col=new THREE.Color(),v=new V3(),n=new V3(),nm=new THREE.Matrix3(),q=new V3(),t=new V3(),s=new V3(),r=new THREE.Quaternion();
  // darker towards the ground, where less light reaches
  const shade=y=>lerp(.55,1,clamp((y-gy)/.6,0,1));
  const vert=(x,y,z,nx,ny,nz,u,w,kind,c)=>{const k=shade(y);P.push(x,y,z);N.push(nx,ny,nz);U.push(u,w);C.push(c.r*k,c.g*k,c.b*k);const q=PARK_KIND[kind];K.push(q[0],q[1],q[2],q[3]);return P.length/3-1};
  const add=(g,m,hex,kind)=>{
    const p=g.attributes.position,no=g.attributes.normal,o=P.length/3;nm.getNormalMatrix(m);m.decompose(t,r,s);col.setHex(hex);
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i);q.copy(v).multiply(s);v.applyMatrix4(m);n.fromBufferAttribute(no,i);
      let u,w;
      if(kind==="wood"){const big=s.x>=s.y&&s.x>=s.z?0:s.y>=s.z?1:2;w=(big===0?q.x:big===1?q.y:q.z)*.7+o*.13%5;u=(big===0?q.y+q.z:big===1?q.x+q.z:q.x+q.y)*1.9+o*.37%7}
      else{const ax=Math.abs(n.x)*1,ay=Math.abs(n.y),az=Math.abs(n.z),f=kind==="rubble"?.56:.42;
        if(ay>ax&&ay>az){u=(v.x-850)*f;w=(v.z-76)*f}else{const along=ax>az?q.z:q.x;u=(along+t.x+t.z-926)*f;w=-v.y*f}}   // from the park's middle: big coordinates go blocky on a phone
      n.applyMatrix3(nm).normalize();vert(v.x,v.y,v.z,n.x,n.y,n.z,u,w,kind,col);
    }
    if(g.index)for(const i of g.index.array)I.push(i+o);else for(let i=0;i<p.count;i++)I.push(i+o);
  };
  const box=(x,y,z,w,h,d,c,kind="stone",ry=0,rx=0,rz=0)=>add(GEO.box,mat(x,y,z,ry,w,h,d,rx,rz),c,kind);
  // a shape turned round an upright axis, from its outline going up the outside: [radius, height] each
  const turn=(x,y,z,line,seg,c,kind="stone")=>{
    col.setHex(c);let run=0;
    for(let k=1;k<line.length;k++){
      const [r0,y0]=line[k-1],[r1,y1]=line[k],l=Math.hypot(r1-r0,y1-y0)||1,nr=(y1-y0)/l,ny=-(r1-r0)/l,o=P.length/3;
      for(let i=0;i<=seg;i++){const a=i/seg*TAU,sn=Math.sin(a),cs=Math.cos(a),u=i/seg*Math.max(1,Math.round(TAU*Math.max(r0,r1)*.42));
        vert(x+sn*r0,y+y0,z+cs*r0,sn*nr,ny,cs*nr,u,run*.42,kind,col);vert(x+sn*r1,y+y1,z+cs*r1,sn*nr,ny,cs*nr,u,(run+l)*.42,kind,col)}
      for(let i=0;i<seg;i++){const a=o+i*2;I.push(a,a+2,a+1,a+1,a+2,a+3)}
      run+=l;
    }
  };
  // a branch or trunk through [x, y, z, radius] points, its bark ridged and twisting
  const limb=(pts,c,seed,ridge=.2,seg=8)=>{
    col.setHex(c);const o=P.length/3;let run=0;
    pts.forEach((p,k)=>{
      if(k)run+=Math.hypot(p[0]-pts[k-1][0],p[1]-pts[k-1][1],p[2]-pts[k-1][2]);
      for(let i=0;i<=seg;i++){const a=i/seg*TAU,f=1+ridge*Math.sin(a*3+run*1.7+seed)*(.6+.4*Math.sin(a*2+seed*3)),sn=Math.sin(a),cs=Math.cos(a);
        vert(p[0]+sn*p[3]*f,p[1],p[2]+cs*p[3]*f,sn,.15,cs,i/seg*2,run*.6,"wood",col)}
    });
    const w=seg+1;for(let k=0;k<pts.length-1;k++)for(let i=0;i<seg;i++){const a=o+k*w+i;I.push(a,a+1,a+w,a+w,a+1,a+w+1)}
  };
  const done=()=>{
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));g.setAttribute("color",new THREE.Float32BufferAttribute(C,3));
    g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));g.setAttribute("parkKind",new THREE.Float32BufferAttribute(K,4));g.setIndex(I);
    const m=new THREE.MeshLambertMaterial({map:parkBuiltTexture(),vertexColors:true});
    m.onBeforeCompile=s=>{
      s.vertexShader="attribute vec4 parkKind;varying vec4 vKind;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvKind=parkKind;");
      s.fragmentShader="varying vec4 vKind;\n"+s.fragmentShader.replace("#include <map_fragment>","float grain=dot(texture2D(map,vUv),vKind);diffuseColor.rgb*=mix(1.,.16+1.32*grain,min(1.,dot(vKind,vec4(1.))));");
    };
    const mesh=new THREE.Mesh(g,m);mesh.name="OliveTerraceBuilt";mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);return mesh;
  };
  return{box,turn,limb,add,done};
}
// Everything that grows, from flat cards of leaves. Each card is lit as part of the round mass it belongs to
// (its normals point out from the middle), which is what makes a crown read as leaves rather than as cards
const PARK_LEAF={olive:0,needle:1,lavender:2,grass:3};
function parkPlanter(){
  const P=[],N=[],C=[],U=[],I=[],R=new V3(),T=new V3(),D=new V3(),W=new V3();
  // a card centred at x, y, z, facing d, rolled; lit by the normal nrm; shaded by the colour c [r, g, b]
  const card=(leaf,x,y,z,w,h,d,roll,nrm,c)=>{
    D.set(d[0],d[1],d[2]).normalize();W.set(0,1,0);if(Math.abs(D.y)>.96)W.set(1,0,0);
    R.crossVectors(W,D).normalize();T.crossVectors(D,R);const cs=Math.cos(roll),sn=Math.sin(roll),o=P.length/3,u0=(leaf%2)*.5+.008,v0=(leaf>>1)*.5+.008,e=.484;
    for(const[a,b]of[[-1,1],[1,1],[-1,-1],[1,-1]]){
      const p=(a*cs-b*sn)*w/2,q=(a*sn+b*cs)*h/2;P.push(x+R.x*p+T.x*q,y+R.y*p+T.y*q,z+R.z*p+T.z*q);N.push(nrm[0],nrm[1],nrm[2]);
      const k=b>0?1.08:.8;C.push(c[0]*k,c[1]*k,c[2]*k);U.push(u0+(a+1)/2*e,v0+(1-b)/2*e);
    }
    I.push(o,o+2,o+1,o+1,o+2,o+3);
  };
  // an upright plant: cards crossed on its middle, standing on the ground at y
  const tuft=(leaf,x,y,z,w,h,n,seed,c)=>{
    for(let k=0;k<n;k++){const a=(k+rnd(seed,k)*.5)/n*Math.PI,tilt=(rnd(seed,k+9)-.5)*.3;card(leaf,x+Math.sin(a)*tilt*w*.4,y+h*.46,z+Math.cos(a)*tilt*w*.4,w,h,[Math.sin(a),tilt,Math.cos(a)],0,[Math.sin(a)*.25,.95,Math.cos(a)*.25],c)}
  };
  // leaves over a rounded mass, thickest at its surface: rx, ry, rz its half sizes; low: how far below its middle they go
  const mass=(leaf,x,y,z,rx,ry,rz,n,size,seed,tint,low=-1)=>{
    for(let k=0;k<n;k++){
      const u=lerp(low,1,(k+.5)/n),a=k*2.39996+rnd(k,seed)*.7,q=Math.sqrt(Math.max(0,1-u*u)),f=.62+.42*Math.sqrt(rnd(k,seed+1)),dx=Math.sin(a)*q,dz=Math.cos(a)*q;
      const l=(.5+.42*(u*.5+.5)+.3*(f-.8))*(.86+rnd(k,seed+2)*.3),s=size*(.8+rnd(k,seed+3)*.45);
      card(leaf,x+dx*rx*f,y+u*ry*f,z+dz*rz*f,s,s,[dx+(rnd(k,seed+4)-.5)*1.1,u*.8+(rnd(k,seed+5)-.5)*1.1,dz+(rnd(k,seed+6)-.5)*1.1],rnd(k,seed+7)*TAU,[dx*.8,u*.6+.5,dz*.8],[tint[0]*l,tint[1]*l,tint[2]*l]);
    }
  };
  const done=()=>{
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));
    g.setAttribute("color",new THREE.Float32BufferAttribute(C,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));g.setIndex(I);
    const map=parkLeafTexture(),m=new THREE.MeshLambertMaterial({map,vertexColors:true,alphaTest:.36,side:THREE.DoubleSide});
    // both faces of a card take the light of its front: a leaf lets light through
    m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace(/\(\s*gl_FrontFacing\s*\)\s*\?\s*(\w+)\s*:\s*\w+/g,"$1")};
    const mesh=new THREE.Mesh(g,m);mesh.name="OliveTerraceLeaves";mesh.castShadow=true;mesh.receiveShadow=true;
    mesh.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map,alphaTest:.36,side:THREE.DoubleSide});
    scene.add(mesh);return mesh;
  };
  return{card,tuft,mass,done};
}
/* ---------- Harbour Iron Gym ---------- */
// The gym, in the DOCK NINE warehouse: a brick harbour store of about 1900, with coped gables, arched steel windows, a clay
// tile roof and the name painted on the brick. One mesh, one draw call. Its texture keeps a material in each channel
// (brick, stone blocks, roof tiles, worn paint and metal); glass, glazing bars, boards, weathering and the sign are done in
// the shader. Inside is a boxing and lifting hall lit by its own lamps, day and night: the ring in the middle, racks to the
// left, benches to the right, bags at the back. On foot you walk in; to a car the building is one solid box.
const GYM_ROOM={long:26,half:13.54,door:1.25,lamp:5.3};
function gymTexture(){
  // writes a picture a pixel at a time: at(x, y) gives its grey, 0 to 1
  const px=at=>(c,n)=>{const im=c.createImageData(n,n);for(let y=0;y<n;y++)for(let x=0;x<n;x++){const k=(y*n+x)*4,v=clamp(at(x,y,n),0,1)*255;im.data[k]=im.data[k+1]=im.data[k+2]=v;im.data[k+3]=255}c.putImageData(im,0,0)};
  return parkChannels([
    // brick, 24 courses of 8 to 1.8 m: each brick its own tone, up to .78; the lime mortar is the lightest, from .9
    px((x,y,n)=>{
      const h=n/24,r=Math.floor(y/h),fy=y-r*h,hd=r%2,w=n/8,q=(x+(hd?w/2:0)+(rnd(r,3)-.5)*3+n)%n,i=Math.floor(q/w),fx=q-i*w,s=rnd(x*3+y*269,7);
      if(fy<1.5||fx<1.5)return .93+s*.07-(fy<.8?.3:0);
      const t=rnd(r*8+i%8,11);return (t<.13?.06:.2+t*.5)+(s-.5)*.17+(fy<2.8?.09:fy>h-1.6?-.1:0);
    }),
    // squared stone blocks, five courses to 2.4 m, with tight joints and a rough face
    px((x,y,n)=>{
      const h=n/5,r=Math.floor(y/h),fy=y-r*h,w=n/3,q=(x+(r%2?w*.5:0)+(rnd(r,31)-.5)*w*.3+n)%n,i=Math.floor(q/w),fx=q-i*w,s=rnd(x*7+y*263,33),b=rnd((x>>2)*5+(y>>2)*131,35);
      return (fy<1.6||fx<1.6?.3:.56+rnd(r*3+i,37)*.2+(fy<4?.08:fy>h-3?-.1:0))+(s-.5)*.14+(b-.5)*.1;
    }),
    // clay pantiles, 8 rows of 10 to 2.4 m: a rounded roll, a shadow under each row's lip, and every tile its own shade
    px((x,y,n)=>{
      const h=n/8,w=n/10,r=Math.floor(y/h),i=Math.floor(x/w),fy=(y-r*h)/h,fx=(x-i*w)/w,t=rnd(r*10+i,21);
      return (.42+t*.3)*(.5+.62*Math.pow(Math.sin(fx*Math.PI),.7))*(fy<.1?.42:.86+.2*fy)+(rnd(x*5+y*311,23)-.5)*.09;
    }),
    // worn paint, iron and dressed stone: faint streaks and pits
    (c,n)=>{c.fillStyle=parkGrey(170);c.fillRect(0,0,n,n);parkMottle(c,n,161,120,6,40,120,215,.26);
      for(let i=0;i<150;i++){c.fillStyle=parkGrey(90+rnd(i,162)*130,.14);c.fillRect(rnd(i,163)*n,0,1+rnd(i,164)*4,n)}},
  ]);
}
// the lettering. Top row: the name on the front, letters in red and their shaded edge in green. Second row: the back
// wall's. Lower half: eight posters and boards, in their own colours
function gymSign(){
  const c=document.createElement("canvas");c.width=1024;c.height=256;const x=/** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  x.fillStyle="#000";x.fillRect(0,0,1024,256);x.textAlign="center";x.textBaseline="middle";
  const text=(t,at,y,size,wide,col,line=0,face="Georgia,'Times New Roman',serif")=>{x.save();x.font="700 "+size+"px "+face;x.translate(at,y);x.scale(wide/x.measureText(t).width,1);x.fillStyle=x.strokeStyle=col;x.lineWidth=line;x.fillText(t,0,0);if(line)x.strokeText(t,0,0);x.restore()};
  x.globalCompositeOperation="lighter";
  for(const[t,at,size,wide]of/** @type {[string,number,number,number][]} */([["HARBOUR IRON GYM",512,54,560],["BOXING",120,34,130],["BARBELLS",904,34,150]]))for(const o of[2.4,0])text(t,at+o,34+o,size,wide,o?"#0f0":"#f00",1.6);
  x.fillStyle="#f00";for(const y of[1,60])x.fillRect(6,y,1012,2.4);
  text("HARBOUR IRON",512,97,62,860,"#f00",2);
  x.globalCompositeOperation="source-over";
  const sans="'Arial Narrow',Arial,sans-serif",cell=(i,bg,draw)=>{x.save();x.translate(i*128,128);x.beginPath();x.rect(0,0,128,128);x.clip();x.fillStyle=bg;x.fillRect(0,0,128,128);draw();x.restore()};
  // two fighters squaring up
  const pair=(col,y)=>{x.fillStyle=col;for(const k of[-1,1]){x.beginPath();x.arc(64+k*17,y,6,0,TAU);x.fill();x.fillRect(64+k*20-7,y+7,14,22);x.fillRect(64+k*24-3,y+28,6,16);x.fillRect(64+k*15-3,y+28,6,16);x.beginPath();x.arc(64+k*4.5,y+7+k*3,4.4,0,TAU);x.fill();x.fillRect(64+Math.min(k*4,k*17),y+6+k*3,13,4)}};
  cell(0,"#b9a77e",()=>{text("FIGHT NIGHT",64,17,20,112,"#7a1d14",0,sans);pair("#241c17",40);text("OLD QUAY",64,100,15,70,"#241c17");text("SATURDAY 8PM",64,117,12,92,"#7a1d14",0,sans)});
  cell(1,"#7a2018",()=>{text("GOLDEN GLOVES",64,18,17,112,"#d8c48c",0,sans);pair("#e0cd98",40);text("PORT MERIDIEN",64,108,14,104,"#d8c48c")});
  cell(2,"#20303a",()=>{text("TRAIN HARD",64,34,24,108,"#cfc7b0",0,sans);x.fillStyle="#b8862c";x.fillRect(22,62,84,5);x.fillRect(26,50,8,29);x.fillRect(94,50,8,29);x.fillRect(16,55,6,19);x.fillRect(106,55,6,19);text("REST WELL",64,100,24,108,"#cfc7b0",0,sans)});
  cell(3,"#1b1f1e",()=>{text("DAY PASS",64,18,17,84,"#cdbf98");["MON  6 - 22","TUE  6 - 22","WED  6 - 22","THU  6 - 22","FRI  6 - 22","SAT  8 - 20"].forEach((t,i)=>text(t,64,40+i*14.5,11,78,"#a9a592",0,sans))});
  // framed photographs, gone brown
  for(let i=4;i<8;i++)cell(i,"#1e1610",()=>{x.fillStyle="#c9bd9f";x.fillRect(9,9,110,110);const g=x.createLinearGradient(0,20,0,108);g.addColorStop(0,"#8f7a59");g.addColorStop(1,"#3d2f20");x.fillStyle=g;x.fillRect(20,20,88,88);
    x.fillStyle="#241a11";if(i<6)pair(i===4?"#241a11":"#d3bd94",42+i%2*4);else for(let k=0;k<5;k++){const a=30+k*17;x.beginPath();x.arc(a,56+k%2*4,6,0,TAU);x.fill();x.fillRect(a-7,63+k%2*4,14,40)}});
  const t=new THREE.CanvasTexture(c);t.anisotropy=isTouch?2:4;return t;
}
// the light on the floor: a pool under each lamp, and shade under whatever stands there
function gymFloorLight(lamps,shade){
  const c=document.createElement("canvas");c.width=c.height=128;const x=/** @type {CanvasRenderingContext2D} */ (c.getContext("2d")),X=u=>u/GYM_ROOM.long*128,Z=q=>(q/(2*GYM_ROOM.half)+.5)*128;
  x.fillStyle=parkGrey(58);x.fillRect(0,0,128,128);x.globalCompositeOperation="lighter";
  for(const[u,q]of lamps){const g=x.createRadialGradient(X(u),Z(q),0,X(u),Z(q),34);g.addColorStop(0,parkGrey(165));g.addColorStop(.42,parkGrey(80));g.addColorStop(1,parkGrey(0));x.fillStyle=g;x.fillRect(0,0,128,128)}
  x.globalCompositeOperation="source-over";
  // (a shadow cast from off the picture is a blur that every browser has)
  const blot=(u,q,w,d,a,blur)=>{x.save();x.shadowColor="rgba(0,0,0,"+a+")";x.shadowBlur=blur;x.shadowOffsetX=600;x.fillStyle="#000";x.fillRect(X(u-w/2)-600,Z(q-d/2),X(w),d/(2*GYM_ROOM.half)*128);x.restore()};
  for(const[u,q,w,d,a]of shade)blot(u,q,w+.1,d+.1,a,3.5);
  for(const q of[-1,1])blot(GYM_ROOM.long/2,q*GYM_ROOM.half,GYM_ROOM.long,.7,.6,9);blot(GYM_ROOM.long,0,.7,30,.6,9);
  const t=new THREE.CanvasTexture(c);t.flipY=false;return t;
}
const GYM_KIND={brick:[1,0,0,0],block:[0,1,0,0],tile:[0,0,1,0],worn:[0,0,0,1]},GYM_SIZE={brick:1/1.8,block:1/2.4,tile:1/2.4,worn:.5};
const GYM_GLSL=`
varying vec4 vKind;varying float vPart;varying vec3 vAt,vNo;uniform float night;uniform vec3 gymAt;uniform sampler2D signMap,floorMap;
float gH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float gN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gH(i),gH(i+vec2(1,0)),f.x),mix(gH(i+vec2(0,1)),gH(i+vec2(1,1)),f.x),f.y);}
// the hall's lamps hang in rows; the nearest one lights a point, and daylight comes in round the edges
vec3 gymLamp(vec3 p,vec3 n){
  vec3 l=vec3((clamp(floor(p.x/6.5),0.,3.)+.5)*6.5-p.x,5.3-p.y,clamp(floor(p.z/8.+.5),-1.,1.)*8.-p.z);
  float r=dot(l,l),k=max(dot(n,l)/sqrt(r),0.)*mix(1.,.22,smoothstep(4.9,5.5,p.y));
  return vec3(1.,.79,.55)*(k*10./(r+6.)+.13)+vec3(.62,.8,1.)*(1.-min(night,1.))*(.1+.1*smoothstep(8.,14.,abs(p.z)));
}
`;
const GYM_FRAG=`
{
  float g=dot(texture2D(map,vUv),vKind),h=vAt.y-gymAt.y,along=vAt.x+vAt.z;vec3 c=vColor;
  float s=vAt.z-gymAt.z,back=step(gymAt.x-8.,vAt.x);
  vec2 st=back>.5?vec2(s/15.+.5,(h-4.35)/1.9):vec2(s/25.+.5,(h-6.12)/1.2);
  bool pic=vPart>7.5&&vPart<8.5;vec3 ink=texture2D(signMap,pic?vUv:vec2(st.x,clamp(st.y,.01,.99)*.25+.75-.25*back)).rgb;
  vec3 room=vec3(vAt.x-gymAt.x+23.54,h,s);float bake=texture2D(floorMap,vec2(room.x/26.,s/27.08+.5)).r;
  // the lamps over the sign and by the door, on the front wall only
  float front=step(vAt.x,gymAt.x-23.4),near=s-6.*clamp(floor(s/6.),-2.,1.)-3.;
  float lit=front*(exp(-near*near*.13)*exp(-pow(max(7.9-h,0.),2.)*.16)*step(h,8.)+.8*exp(-(pow(abs(s)-3.45,2.)*.5+pow(h-3.1,2.)*.35)));
  vec2 bw=fwidth(vUv),id=floor(vUv),q=abs(fract(vUv)-.5);
  if(vPart>2.5){
    // ---- inside: 3 plain, 4 window, 5 wood, 6 brick, 7 floor, 8 picture, 9 lamp, 10 mirror
    vec3 light=gymLamp(room,vNo);
    if(vPart<3.5)c*=.42+.85*g;
    else if(vPart<4.5){
      float bar=max(smoothstep(.45-bw.x,.45+bw.x,q.x),smoothstep(.45-bw.y,.45+bw.y,q.y)),day=1.-min(night,1.);
      c=mix(mix(vec3(.004,.006,.012),vec3(.36,.47,.56)*(.65+.5*gN(vec2(along*.4,h*.6))),day),vec3(.012,.015,.015),bar);light=vec3(1.);
    }else if(vPart<5.5){
      float pl=floor(vUv.x/.21);c*=(.55+.55*gN(vec2(vUv.x*46.+pl*7.,vUv.y*1.9+pl*13.))+.35*gH(vec2(pl,3.)))*(1.-.55*smoothstep(.44,.5,abs(fract(vUv.x/.21)-.5)));
    }else if(vPart<6.5){
      float m=smoothstep(.8,.92,g),big=gN(vec2(along*.4,h*.5));
      vec3 b=mix(c*mix(vec3(.5,.53,.6),vec3(1.5,1.38,1.26),g/.8),vec3(.19,.17,.145),m*.7)*(.72+.56*big);
      // painted up to shoulder height, with a cream line along the top
      float wear=1.-.7*smoothstep(.62,.8,gN(vec2(along*3.,h*3.5))*.65+gN(vec2(along*11.,h*11.))*.35);
      vec3 paint=(h>1.5?vec3(.42,.37,.27):vec3(.035,.06,.055))*(.7+.45*g);b=mix(b,paint,wear*step(h,1.58));
      if(back>.5&&st.x>0.&&st.x<1.&&st.y>0.&&st.y<1.)b=mix(b,vec3(.56,.5,.4)*(.7+.4*g),ink.r*.88*(1.-.55*smoothstep(.5,.85,gN(vec2(s*2.2,h*2.6))*.6+gN(vec2(s*9.,h*9.))*.4)));
      c=b*mix(.55,1.,smoothstep(-.1,.7,h));
    }else if(vPart<7.5){
      // worn boards down the middle, black rubber tiles either side
      vec2 bd=vec2(s/.15,room.x/2.4+gH(vec2(floor(s/.15),1.))*5.);float id2=gH(floor(bd)),sm=max(smoothstep(.42,.5,abs(fract(bd.x)-.5)),smoothstep(.494,.5,abs(fract(bd.y)-.5)));
      vec3 wood=vec3(.21,.125,.066)*(.55+.4*id2+.45*gN(vec2(s*62.,room.x*2.4+id2*9.)))*(1.-.6*sm)*(.7+.5*gN(room.xz*.7));
      vec2 rt=abs(fract(room.xz)-.5);float fleck=step(.93,gH(floor(room.xz*70.)))*(1.-smoothstep(.004,.016,fwidth(room.x)+fwidth(room.z)));
      vec3 rub=vec3(.026,.028,.03)*(.8+.5*gN(room.xz*1.3))+fleck*vec3(.045,.06,.07);rub*=1.-.5*smoothstep(.485,.5,max(rt.x,rt.y));
      float side=smoothstep(5.38,5.4,abs(s)),line=smoothstep(.06,.045,abs(abs(s)-5.4));
      c=mix(mix(wood,rub,side),vec3(.4,.36,.27),line*(.6+.3*gN(room.xz*4.)));light=(vec3(1.,.79,.55)*bake*bake*.62+vec3(.62,.8,1.)*(1.-min(night,1.))*.17*bake);
    }else if(pic)c=ink*ink;
    else if(vPart<9.5)light=vec3(1.7,1.4,1.);
    else{c=mix(vec3(.07,.06,.05),vec3(.2,.18,.15),gN(vec2(along*.55+h*.35,h*.6)))+.05*step(.96,fract((along+h)*.31));light=vec3(1.);}
    totalEmissiveRadiance+=c*light*2.3;
  }else if(vPart>1.5){
    float bar=max(smoothstep(.45-bw.x,.45+bw.x,q.x),smoothstep(.45-bw.y,.45+bw.y,q.y)),r=gH(id+floor(along*.2));
    vec3 pane=mix(vec3(.010,.015,.018),vec3(.085,.125,.155),smoothstep(.25,.8,gN(vec2(along*.42+h*.3,h*.55-along*.2)))*.8+.16*r);
    c=mix(pane,vec3(.022,.027,.027),bar);
    totalEmissiveRadiance+=night*(1.-bar)*vec3(.92,.47,.16)*mix(.06,.4,smoothstep(.2,.75,gN(vec2(along*1.1,h*.7))*.55+.09*h+.1*r));
  }else{
    float big=gN(vec2(along*.33,h*.4))*.6+gN(vec2(along*1.3,h*1.1))*.4;
    if(vKind.x>.5){
      float m=smoothstep(.8,.92,g);
      c=mix(c*mix(vec3(.38,.42,.56),vec3(1.7,1.5,1.32),g/.8),vec3(.23,.2,.165),m*.8);
      c*=mix(vec3(.66,.68,.74),vec3(1.24,1.2,1.14),big);
    }else c*=(.3+1.1*g)*(vKind.z>.5?.55+.9*big:.8+.4*big);
    // rain streaks from the ledges, grime at the foot of the walls
    c*=1.-.3*smoothstep(.5,.95,gN(vec2(along*2.1,h*.16+3.)))*step(abs(vNo.y),.5);
    c*=mix(vNo.y>.5?.9:.5,1.,smoothstep(-.1,1.5,h+.5*big));
    if(vPart>.5&&st.x>0.&&st.x<1.&&st.y>0.&&st.y<1.){
      float worn=clamp(1.25-smoothstep(.45,.95,gN(vec2(s*2.6,h*3.1))*.6+gN(vec2(s*9.,h*8.))*.45)*.9-.16*step(.8,g),0.,1.)*.95;
      vec3 paint=mix(mix(vec3(.018,.036,.034),vec3(.23,.045,.03),ink.g),vec3(.60,.53,.40),ink.r);
      c=mix(c,paint*(.75+.5*g),worn);
    }
    totalEmissiveRadiance+=night*lit*c*vec3(1.5,1.02,.55)*1.25;
  }
  diffuseColor.rgb=c;
}`;
function buildIronGym(cx,cz,w,d,h,rh,y){
  const P=[],N=[],C=[],U=[],K=[],B=[],I=[],col=new THREE.Color(),v=new V3(),n=new V3(),nm=new THREE.Matrix3();
  const BRICK=0x4a2c22,TRIM=0x7f7768,STEEL=0x141a1b,CLAY=0x5a3426,OAK=0x4a3222;
  const vert=(x,py,z,nx,ny,nz,u,t,kind,part)=>{P.push(x,py,z);N.push(nx,ny,nz);C.push(col.r,col.g,col.b);U.push(u,t);const q=GYM_KIND[kind];K.push(q[0],q[1],q[2],q[3]);B.push(part);return P.length/3-1};
  // any shape, its picture laid on flat from the side it faces. part: 0 plain, 1 carries the sign, 2 glass. (Measured from
  // the gym's own middle, and every offset kept small: big texture coordinates go blocky on a phone)
  const big=new V3(),turned=new THREE.Quaternion(),at=new V3();
  const add=(g,m,hex,kind,part=0,tint=1)=>{
    const p=g.attributes.position,no=g.attributes.normal,o=P.length/3,f=GYM_SIZE[kind];nm.getNormalMatrix(m);col.setHex(hex).multiplyScalar(tint);m.decompose(at,turned,big);
    const axis=big.x>=big.y&&big.x>=big.z?0:big.y>=big.z?1:2,off=o*.137%5;
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i);let wu=0,wt=0;
      if(part===5){const q=[v.x*big.x,v.y*big.y,v.z*big.z];wt=q[axis]+off;wu=q[(axis+1)%3]+q[(axis+2)%3]+off}
      v.applyMatrix4(m);n.fromBufferAttribute(no,i).applyMatrix3(nm).normalize();
      const ax=Math.abs(n.x),ay=Math.abs(n.y),az=Math.abs(n.z);
      if(part===5)vert(v.x,v.y,v.z,n.x,n.y,n.z,wu,wt,kind,part);
      else vert(v.x,v.y,v.z,n.x,n.y,n.z,(ax>ay&&ax>=az?v.z-cz:v.x-cx)*f,(ay>ax&&ay>az?v.z-cz:-(v.y-y))*f,kind,part);
    }
    if(g.index)for(const i of g.index.array)I.push(i+o);else for(let i=0;i<p.count;i++)I.push(i+o);
  };
  const quad=(pts,nx,ny,nz,uv,hex,kind,part=0)=>{col.setHex(hex);const o=P.length/3;pts.forEach((p,i)=>vert(p[0],p[1],p[2],nx,ny,nz,uv[i][0],uv[i][1],kind,part));I.push(o,o+1,o+2,o,o+2,o+3)};
  let salt=0;const jit=(a=.16)=>1-a/2+a*rnd(++salt,171);
  // one side of the building: s runs along it to the right as you face it, o comes out of it
  const side=(x,z,ry)=>{
    const F=mat(x,y,z,ry,1,1,1),M=new THREE.Matrix4(),e=new V3();
    const box=(s,py,o,bw,bh,bd,hex,kind="worn",rz=0,tint=1,g=GEO.box,rx=0)=>add(g,M.multiplyMatrices(F,mat(s,py,o,0,bw,bh,bd,rx,rz)),hex,kind,0,tint);
    // a flat arch's outline over an opening: half width a, springing at y0, rising r
    const arc=(a,y0,r,k,out=0)=>{const R=(a*a+r*r)/(2*r),t=Math.asin(a/R),q=-t+2*t*k;return[Math.sin(q)*(R+out),y0+r-R+Math.cos(q)*(R+out),q]};
    const hole=(s,a,y0,y1,r)=>{const pts=[[s-a,y0],[s+a,y0]];for(let i=10;i>=0;i--){const p=arc(a,y1,r,i/10);pts.push([s+p[0],p[1]])}return pts};
    const wall=(line,holes,part=0)=>{
      const V=l=>l.map(p=>new THREE.Vector2(p[0],p[1])),sh=new THREE.Shape(V(line));for(const q of holes)sh.holes.push(new THREE.Path(V(q)));
      add(new THREE.ExtrudeGeometry(sh,{depth:.46,bevelEnabled:false}),M.multiplyMatrices(F,mat(0,0,-.46,0,1,1,1)),BRICK,"brick",part);
    };
    // the opening's arch of blocks, its keystone and sill
    const trim=(s,a,y0,y1,r,c,deep,sill=true)=>{
      const m=Math.max(5,Math.round(a*2/.34)|1);
      for(let i=0;i<m;i++){const key=i===(m>>1),p=arc(a,y1,r,(i+.5)/m,deep/2+(key?.05:0));box(s+p[0],p[1],.03,(a*2+deep*r/a*2.4)/m*(key?1.18:1.04),deep+(key?.14:0),.14+(key?.1:i%2*.016),key?TRIM:c,"worn",-p[2],jit(.3))}
      if(sill)box(s,y0-.09,.07,a*2+.36,.18,.34,TRIM,"worn",0,jit());
    };
    // glass filling an opening, in panes of about pw by ph
    const glass=(s,a,y0,top,pw,ph,o=-.33,inner=false)=>{
      const nx=Math.max(1,Math.round(a*2/pw)),ny=Math.max(1,Math.round((top-y0)/ph)),p=(q,py)=>{e.set(q,py,o).applyMatrix4(F);return[e.x,e.y,e.z]},k=salt++*7%9;
      n.set(0,0,1).transformDirection(F);quad([p(s-a,y0),p(s+a,y0),p(s+a,top),p(s-a,top)],n.x,n.y,n.z,[[k,0],[k+nx,0],[k+nx,ny],[k,ny]],0xffffff,"worn",2);
      if(inner)quad([p(s+a,y0),p(s-a,y0),p(s-a,top),p(s+a,top)],-n.x,-n.y,-n.z,[[k,0],[k+nx,0],[k+nx,ny],[k,ny]],0xffffff,"worn",4);
    };
    // the brick on the inside of a wall, with the same openings
    const lining=(line,holes)=>{
      const V=l=>l.map(p=>new THREE.Vector2(p[0],p[1])),sh=new THREE.Shape(V(line));for(const q of holes)sh.holes.push(new THREE.Path(V(q)));
      const g=new THREE.ShapeGeometry(sh),i=/** @type {any} */ (g.index).array,no=g.attributes.normal;
      for(let k=0;k<i.length;k+=3){const t=i[k];i[k]=i[k+1];i[k+1]=t}for(let k=0;k<no.count;k++)no.setXYZ(k,0,0,-1);
      add(g,M.multiplyMatrices(F,mat(0,0,-.47,0,1,1,1)),0x43302a,"brick",6);
    };
    return{box,hole,wall,trim,glass,lining};
  };
  const RED=0x5c3427,slope=rh/(d/2),top=s=>h+.62+(d/2+.16-Math.abs(s))*slope;
  for(const ry of[-Math.PI/2,Math.PI/2]){
    const west=ry<0,f=side(cx+(west?-1:1)*w/2,cz,ry),e=d/2+.16,wins=[[-10.9,1.2,1.6,4.35,.5],[-6.8,1.2,1.6,4.35,.5],[6.8,1.2,1.6,4.35,.5],[10.9,1.2,1.6,4.35,.5],[-4.3,.75,8.6,9.75,.32],[4.3,.75,8.6,9.75,.32],[0,1.05,8.45,10.3,.45]],door=[0,2.6,0,3.55,.95];
    f.wall([[-e,-.5],[e,-.5],[e,top(e)],[1.5,top(1.5)],[1.5,top(1.5)+.5],[-1.5,top(1.5)+.5],[-1.5,top(1.5)],[-e,top(e)]],[...wins,door].map(q=>f.hole(q[0],q[1],q[2],q[3],q[4])),west?1:0);
    wins.forEach((q,i)=>{f.trim(q[0],q[1],q[2],q[3],q[4],RED,.36);if(i<6)f.glass(q[0],q[1],q[2],q[3]+q[4],.6,.62,-.33,west)});
    if(west)f.lining([[-e+.4,0],[e-.4,0],[e-.4,top(e)-.6],[0,top(0)-.6],[-e+.4,top(e)-.6]],[...wins.slice(0,6),door].map(q=>f.hole(q[0],q[1],q[2],q[3],q[4])));
    // the loading door in the gable, and its hoist
    f.box(0,9.6,-.3,2.1,2.4,.1,OAK);for(const s of[-.7,-.35,0,.35,.7])f.box(s,9.6,-.24,.05,2.3,.03,0x2c1e15);for(const q of[8.9,10.1])f.box(0,q,-.22,2,.09,.04,STEEL);
    f.box(0,11.45,.62,.26,.3,1.6,OAK);f.box(0,11.2,1.15,.2,.26,.2,STEEL,"worn",0,1,DRUM_GEO);f.box(0,10.55,1.15,.03,1.1,.03,STEEL);
    // stone foot, piers, string course, the frieze's dentils and cornice
    for(const[a,b]of[[-e,-2.95],[2.95,e]]){f.box((a+b)/2,.45,.05,b-a,.9,.18,TRIM,"block",0,.86);f.box((a+b)/2,.94,.08,b-a,.1,.26,TRIM,"worn")}
    for(const s of[-13.55,-4.25,4.25,13.55]){f.box(s,3.3,.1,Math.abs(s)>9?1.2:.95,4.7,.22,BRICK,"brick",0,.94);f.box(s,.5,.14,Math.abs(s)>9?1.32:1.07,1,.34,TRIM,"block");f.box(s,5.55,.14,Math.abs(s)>9?1.36:1.1,.22,.36,TRIM)}
    f.box(0,5.8,.1,e*2,.2,.26,TRIM);for(let s=-13.8;s<=13.81;s+=.6)f.box(s,7.62,.08,.28,.26,.2,BRICK,"worn",0,jit(.3)*1.15);f.box(0,7.86,.13,e*2+.1,.2,.34,TRIM);
    // coping up both slopes, a block on each shoulder and the raised middle
    const l=Math.hypot(e-1.5,(e-1.5)*slope),m=11,t=Math.atan(slope);
    for(const k of[-1,1]){for(let i=0;i<m;i++){const s=1.5+(i+.5)/m*(e-1.5);f.box(k*s,top(s)+.07,-.2,l/m-.02,.17,.74,TRIM,"worn",-k*t,jit(.2))}f.box(k*(e-.3),top(e)+.02,-.18,.95,.42,.8,TRIM,"worn",0,jit())}
    f.box(0,top(1.5)+.58,-.2,3.4,.2,.8,TRIM);
    if(west){
      f.trim(0,2.6,0,3.55,.95,TRIM,.56,false);for(let i=0;i<8;i++)for(const k of[-1,1])f.box(k*2.78,.24+i*.46,.05,i%2?.5:.36,.44,.2,TRIM,"worn",0,jit(.26));
      // the entrance: a steel and glass screen filling the arch, and double doors standing open in the middle
      f.glass(0,2.6,2.75,4.5,.65,.75,-.36,true);for(const k of[-1,1]){f.glass(k*1.96,.64,.0,2.75,.64,.75,-.36,true);f.box(k*1.96,.24,-.29,1.28,.5,.08,STEEL);f.box(k*1.32,2.25,-.28,.13,4.5,.12,STEEL)}
      f.box(0,2.72,-.28,5.2,.14,.12,STEEL);
      for(const k of[-1,1]){
        // each leaf folded back at a right angle, glazed on both faces
        const lx=cx-w/2+.36,lz=cz+k*1.27;for(const[a,b,c,q]of[[.05,1.33,.09,2.62],[1.17,1.33,.09,2.62]])add(GEO.box,mat(lx+a,y+b,lz,0,c,q,.06),STEEL,"worn");
        for(const[b,q]of[[.27,.5],[2.6,.1],[1.35,.06]])add(GEO.box,mat(lx+.61,y+b,lz,0,1.2,q,.06),STEEL,"worn");
        for(const z of[-1,1]){const p=[[lx+.05,y+.5,lz+z*.012],[lx+1.17,y+.5,lz+z*.012],[lx+1.17,y+2.56,lz+z*.012],[lx+.05,y+2.56,lz+z*.012]],uv=[[0,0],[2,0],[2,3],[0,3]];
          z>0?quad(p,0,0,1,uv,0xffffff,"worn",2):quad([p[1],p[0],p[3],p[2]],0,0,-1,uv,0xffffff,"worn",2)}
        for(const z of[-.06,.06])add(GEO.box,mat(lx+1.02,y+1.2,lz+z,0,.04,.6,.05),0x9a7a3c,"worn");
      }
      f.box(0,.02,1.35,6.4,.08,2.7,TRIM,"block",0,.95);
      // lamps on swan necks over the name, lanterns beside the door
      for(const s of[-9,-3,3,9]){f.box(s,8.2,.55,.05,.05,1,STEEL,"worn",0,1,GEO.box,-.25);f.box(s,8.16,1.08,.46,.24,.46,STEEL,"worn",0,1,GEO.cone);
        const x=cx-w/2-1.08;tileOf(x,cz+s).glow.push({g:GEO.box,m:mat(x,y+8.02,cz+s,0,.17,.05,.17),c:0xffe2a8})}
      for(const s of[-3.45,3.45]){f.box(s,3.52,.2,.07,.07,.34,STEEL);f.box(s,3.4,.36,.26,.08,.26,STEEL);f.box(s,2.92,.36,.2,.05,.2,STEEL);
        const x=cx-w/2-.36;tileOf(x,cz+s).glow.push({g:GEO.box,m:mat(x,y+3.15,cz+s,0,.15,.4,.15),c:0xffdc96})}
      QUAY.pools.push({x:cx-w/2-2,z:cz,r:3.6});
    }else{
      // the harbour side keeps its big timber doors
      f.trim(0,2.6,0,3.55,.95,RED,.5,false);f.box(0,2.2,-.3,5.3,4.8,.1,0x23383a);for(let s=-2.4;s<=2.41;s+=.4)f.box(s,2.2,-.24,.05,4.8,.03,0x16282a);for(const q of[.9,2.9])f.box(0,q,-.22,5.2,.16,.05,STEEL);f.box(0,2.2,-.21,.12,4.8,.06,STEEL);
    }
  }
  // the long sides: high arched windows between piers, a gutter and its downpipes
  for(const ry of[0,Math.PI]){
    const f=side(cx,cz+(ry?-1:1)*d/2,ry),e=w/2-.4,bays=[-17.5,-10.5,-3.5,3.5,10.5,17.5];
    f.wall([[-e,-.5],[e,-.5],[e,h+.1],[-e,h+.1]],bays.map(s=>f.hole(s,1.5,4.3,5.65,.5)));
    for(const s of bays){f.trim(s,1.5,4.3,5.65,.5,RED,.34);f.glass(s,1.5,4.3,6.15,.6,.62,-.33,ry?s>3:s<-3)}
    f.lining(ry?[[-2.4,0],[e,0],[e,h+.3],[-2.4,h+.3]]:[[-e,0],[2.4,0],[2.4,h+.3],[-e,h+.3]],bays.filter(s=>ry?s>3:s<-3).map(s=>f.hole(s,1.5,4.3,5.65,.5)));
    f.box(0,.45,.04,e*2,.9,.14,TRIM,"block",0,.86);f.box(0,.94,.06,e*2,.1,.2,TRIM);
    for(let s=-21;s<=21;s+=7){f.box(s,4,.06,.7,6.2,.16,BRICK,"brick",0,.94);f.box(s,.5,.08,.82,1,.22,TRIM,"block")}
    for(let s=-23.4;s<=23.41;s+=.6)f.box(s,7.36,.06,.28,.26,.18,BRICK,"worn",0,jit(.3)*1.15);f.box(0,7.6,.08,e*2,.2,.26,BRICK,"brick",0,1.05);
    f.box(0,h+.02,.42,e*2,.14,.17,STEEL);for(const s of[-20.3,20.3]){f.box(s,4,.13,.12,7.9,.12,STEEL);f.box(s,7.95,.27,.12,.12,.38,STEEL)}
  }
  // the roof: two slopes of clay tiles, a ridge, and the glazed lantern along it
  const x0=cx-w/2+.4,x1=cx+w/2-.4,ry0=h+.2,ridge=ry0+rh,E=d/2+.42,f=GYM_SIZE.tile;
  const pitch=(xa,xb,yr,half,drop,k,hex)=>{const l=Math.hypot(half,drop),a=[xa,y+yr-drop,cz+k*half],b=[xb,y+yr-drop,cz+k*half],c=[xb,y+yr,cz],q=[xa,y+yr,cz],nz=k*drop/l,ny=half/l,uv=[[(xa-cx)*f,l*f],[(xb-cx)*f,l*f],[(xb-cx)*f,0],[(xa-cx)*f,0]];
    k>0?quad([a,b,c,q],0,ny,nz,uv,hex,"tile"):quad([b,a,q,c],0,ny,nz,[uv[1],uv[0],uv[3],uv[2]],hex,"tile")};
  for(const k of[-1,1])pitch(x0,x1,ridge,E,E*slope,k,CLAY);
  const lx=14,lz=1.75,ly=ridge+.85;
  for(const k of[-1,1]){
    add(GEO.box,mat(cx,y+ridge+.12,cz+k*lz,0,lx*2,1.5,.1),0x2b3331,"worn");
    const g=[[cx-lx+.3,y+ridge+.02,cz+k*(lz+.07)],[cx+lx-.3,y+ridge+.02,cz+k*(lz+.07)],[cx+lx-.3,y+ridge+.74,cz+k*(lz+.07)],[cx-lx+.3,y+ridge+.74,cz+k*(lz+.07)]],uv=[[0,0],[40,0],[40,1],[0,1]];
    k>0?quad(g,0,0,1,uv,0xffffff,"worn",2):quad([g[1],g[0],g[3],g[2]],0,0,-1,uv,0xffffff,"worn",2);
    pitch(cx-lx-.25,cx+lx+.25,ly+.72,lz+.3,.75,k,CLAY);add(ROOF_GEO,mat(cx+k*lx,y+ly-.02,cz,Math.PI/2,lz*2,.68,.12),0x2b3331,"worn");add(GEO.box,mat(cx+k*lx,y+ridge+.1,cz,0,.12,1.5,lz*2),0x2b3331,"worn");
    for(let q=0;q<2;q++){const a=q?cx+k*(lx+.25):cx+k*(lx+.25),b=q?0:cx+k*(w/2-.4);if(!q)add(DRUM_GEO,mat((a+b)/2,y+ridge+.02,cz,0,.32,Math.abs(b-a),.32,0,Math.PI/2),CLAY,"worn")}
  }
  add(DRUM_GEO,mat(cx,y+ly+.73,cz,0,.26,lx*2+.5,.26,0,Math.PI/2),CLAY,"worn");
  // the timber water tank on its iron stand
  {const tx=cx-13,tz=cz+6,ty=y+ridge-6*slope;
    for(const[a,b]of[[-1,-1],[1,-1],[-1,1],[1,1]])add(GEO.box,mat(tx+a,ty+1.1,tz+b,0,.14,3.2,.14),STEEL,"worn");
    for(const b of[-1,1]){for(const r of[-.75,.75])add(GEO.box,mat(tx,ty+1.4,tz+b,0,.06,2.9,.06,0,r),STEEL,"worn");add(GEO.box,mat(tx,ty+2.7,tz+b,0,2.5,.16,.16),STEEL,"worn");add(GEO.box,mat(tx+b,ty+2.7,tz,0,.16,.16,2.5),STEEL,"worn")}
    add(DRUM_GEO,mat(tx,ty+3.9,tz,0,2.7,2.2,2.7),OAK,"worn",0,1.3);for(const q of[3.2,3.9,4.6])add(DRUM_GEO,mat(tx,ty+q,tz,0,2.76,.08,2.76),STEEL,"worn");add(new THREE.ConeGeometry(.5,1,14),mat(tx,ty+5.35,tz,0,3,.75,3),0x39413f,"worn")}
  const floorLight=gymInside(cx,cz,w,h,rh,y,add,quad);
  const g=new THREE.BufferGeometry(),set=(k,a,q)=>g.setAttribute(k,new THREE.Float32BufferAttribute(a,q));
  set("position",P,3);set("normal",N,3);set("color",C,3);set("uv",U,2);set("gymKind",K,4);set("gymPart",B,1);g.setIndex(I);
  const m=new THREE.MeshLambertMaterial({map:gymTexture(),vertexColors:true});/** @type {any} */ (m).extensions={derivatives:true};
  const sign=gymSign();
  m.onBeforeCompile=s=>{
    // the same evening switch as the town's windows
    s.uniforms.night={get value(){return winGlowMat?winGlowMat.emissiveIntensity:0}};s.uniforms.gymAt={value:new V3(cx,y,cz)};s.uniforms.signMap={value:sign};s.uniforms.floorMap={value:floorLight};
    s.vertexShader="attribute vec4 gymKind;attribute float gymPart;varying vec4 vKind;varying float vPart;varying vec3 vAt,vNo;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvKind=gymKind;vPart=gymPart;vAt=position;vNo=normal;");
    s.fragmentShader=GYM_GLSL+s.fragmentShader.replace("#include <map_fragment>","").replace("#include <color_fragment>",GYM_FRAG);
  };
  const mesh=new THREE.Mesh(g,m);mesh.name="HarbourIronGym";mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);return mesh;
}
// the hall itself. u runs in from the front wall, q across from the middle (to the right as you come in)
function gymInside(cx,cz,w,h,rh,y,add,quad){
  const {long,half}=GYM_ROOM,X=cx-w/2+.46,fl=.06,slope=rh/14,roofAt=q=>h+.02+rh-Math.abs(q)*slope,shade=[],F=y+fl;
  const ROD=new THREE.CylinderGeometry(.5,.5,1,7),BALL=new THREE.SphereGeometry(.5,12,8);
  const STEEL=0x1c2123,BLACK=0x121314,OAK=0x553c26,PINE=0x4a3522,HIDE=0x43221a,CANVAS=0x8f8876,RED=0x5e211a,BLUE=0x1d3550,CREAM=0x978c74,CHROME=0x8b9092;
  // a piece at u, py (its middle, above the floor), q
  const put=(u,py,q,a,b,c,hex,part=3,ry=0,g=GEO.box,rx=0,rz=0,tint=1)=>add(g,mat(X+u,F+py,cz+q,ry,a,b,c,rx,rz),hex,"worn",part,tint);
  const dark=(u,q,a,c,k=.6)=>shade.push([u,q,a,c,k]);
  const solid=(u,q,a,c)=>addBox(X+u,cz+q,a/2,c/2,0),post=(u,q,r)=>addCircle(X+u,cz+q,r);
  // a bar between two points
  const A=new V3(),B=new V3(),mid=new V3(),up=new V3(0,1,0),rot=new THREE.Quaternion(),m4=new THREE.Matrix4(),sc=new V3();
  const bar=(a,b,d,hex,part=3)=>{A.set(X+a[0],F+a[1],cz+a[2]);B.set(X+b[0],F+b[1],cz+b[2]);mid.addVectors(A,B).multiplyScalar(.5);const l=A.distanceTo(B);rot.setFromUnitVectors(up,B.sub(A).normalize());add(ROD,m4.compose(mid,rot,sc.set(d,l,d)),hex,"worn",part)};
  // picture i on a wall (0 the front, 1 the back, 2 the left, 3 the right), a wide and b high, in a frame
  const pic=(i,u,py,q,a,b,wall)=>{
    const [nx,nz]=[[1,0],[-1,0],[0,1],[0,-1]][wall],c=(k,t)=>[X+u+nx*.035+nz*k*a/2,F+py+t*b/2,cz+q+nz*.035-nx*k*a/2],u0=i/8+.002,u1=(i+1)/8-.002;
    put(u,py,q,wall<2?.05:a+.1,b+.1,wall<2?a+.1:.05,0x15100c);
    quad([c(-1,-1),c(1,-1),c(1,1),c(-1,1)],nx,0,nz,[[u0,.004],[u1,.004],[u1,.496],[u0,.496]],0xffffff,"worn",8);
  };
  // ---- the shell: floor, back wall, roof boards, columns and trusses
  const x0=X,x1=X+long,z0=cz-half,z1=cz+half;
  quad([[x0-.5,F,z1],[x1,F,z1],[x1,F,z0],[x0-.5,F,z0]],0,1,0,[[0,0],[1,0],[1,1],[0,1]],0xffffff,"worn",7);
  {const g=new THREE.ShapeGeometry(new THREE.Shape([[-half,0],[half,0],[half,roofAt(half)],[0,roofAt(0)],[-half,roofAt(half)]].map(p=>new THREE.Vector2(p[0],p[1]))));add(g,mat(x1,F,cz,-Math.PI/2,1,1,1),0x43302a,"brick",6)}
  for(const k of[-1,1]){
    const a=[x0-.3,y+roofAt(half)-.06,cz+k*half],b=[x1,y+roofAt(half)-.06,cz+k*half],c=[x1,y+roofAt(0)-.06,cz],d=[x0-.3,y+roofAt(0)-.06,cz],l=Math.hypot(half,half*slope),nz=-k*half*slope/l,ny=-half/l,t=[[0,0],[0,long],[l,long],[l,0]];
    k>0?quad([b,a,d,c],0,ny,nz,[t[1],t[0],t[3],t[2]],PINE,"worn",5):quad([a,b,c,d],0,ny,nz,t,PINE,"worn",5);
    for(const q of[3.4,6.7,10])put(long/2,roofAt(q)-.22-fl,k*q,long,.2,.14,PINE,5);
  }
  put(long/2,roofAt(0)-.3-fl,0,long,.28,.18,PINE,5);
  for(const u of[6.3,13,19.7]){
    put(u,7.5,0,.24,.34,half*2,OAK,5);put(u,7.5+(roofAt(0)-7.8)/2,0,.22,roofAt(0)-7.9,.24,OAK,5);
    for(const k of[-1,1]){const l=Math.hypot(half,half*slope),t=Math.atan(slope);put(u,roofAt(half/2)-.42-fl,k*half/2,.22,.28,l,OAK,5,0,GEO.box,k*t);
      bar([u,7.7,k*.3],[u,roofAt(5)-.5,k*5],.17,OAK,5);put(u,7.5,k*4.6,.27,.4,.09,STEEL);put(u,7.5,k*.42,.27,.4,.09,STEEL);
      put(u,3.7,k*6.6,.24,7.3,.24,STEEL,3,0,DRUM_GEO);put(u,.12,k*6.6,.46,.24,.46,STEEL,3,0,DRUM_GEO);put(u,7.2,k*6.6,.5,.2,.5,STEEL);put(u,1,k*6.6,.3,1.9,.3,0x5a4a22,3,0,DRUM_GEO);dark(u,k*6.6,.5,.5);post(u,k*6.6,.2)}
  }
  // enamel lamps in three rows; what they light is worked out in the shader
  const lamps=[];
  for(const u of[3.25,9.75,16.25,22.75])for(const q of[-8,0,8]){lamps.push([u,q]);const t=roofAt(q)-.3;bar([u,5.5,q],[u,t,q],.03,BLACK);put(u,5.46,q,.42,.24,.42,0x1d3a36,3,0,GEO.cone);put(u,5.33,q,.3,.05,.3,0xffe2b0,9,0,DRUM_GEO)}
  // ---- the ring: 6.6 m square, a metre up, canvas, padded corners, four ropes
  {const U=13,R=3.3,H=.95;
    put(U,H/2-.06,0,R*2-.1,H-.16,R*2-.1,0x18262b);for(const k of[-1,1]){for(let i=-3;i<=3;i++){put(U+k*(R-.02),H/2-.06,i*.93,.05,H-.16,.05,OAK,5);put(U+i*.93,H/2-.06,k*(R-.02),.05,H-.16,.05,OAK,5)}}
    put(U,H-.07,0,R*2+.12,.14,R*2+.12,OAK,5);put(U,H+.015,0,R*2-.02,.05,R*2-.02,CANVAS);put(U,H+.045,0,2.1,.012,2.1,0x7d3226);put(U,H+.05,0,1.9,.012,1.9,CANVAS);
    for(const a of[-1,1])for(const b of[-1,1]){const pad=a*b>0?(a>0?BLUE:RED):CREAM;put(U+a*(R-.2),H+.72,b*(R-.2),.12,1.55,.12,STEEL,3,0,DRUM_GEO);put(U+a*(R-.36),H+.78,b*(R-.36),.2,1.2,.42,pad,3,a*b*Math.PI/4)}
    [.4,.72,1.04,1.36].forEach((t,i)=>{const e=R-.32,c=[RED,CREAM,BLUE,CREAM][i];for(const k of[-1,1]){bar([U-e,H+t,k*e],[U+e,H+t,k*e],.045,c);bar([U+k*e,H+t,-e],[U+k*e,H+t,e],.045,c)}});
    for(let i=0;i<3;i++){put(U-R-.98+i*.32,.16+i*.27,1.1,.34,.06,1.05,OAK,5);for(const k of[-.46,.46])put(U-R-.98+i*.32,.08+i*.135,1.1+k,.3,.12+i*.27,.06,OAK,5)}
    put(U-R-.3,.6,-1.6,.42,.05,.42,OAK,5);for(const[a,b]of[[-.16,-.16],[.16,-.16],[-.16,.16],[.16,.16]])put(U-R-.3+a,.3,-1.6+b,.04,.6,.04,OAK,5);put(U-R-.3,.72,-1.6,.26,.22,.26,CHROME,3,0,DRUM_GEO);
    dark(U,0,R*2+.5,R*2+.5,.75);dark(U-R-.65,1.1,1.1,1.1);solid(U,0,R*2+.1,R*2+.1);solid(U-R-.65,1.1,.95,1.05);solid(U-R-.3,-1.6,.4,.4)}
  // ---- left: racks on lifting platforms, plate trees between them
  const plate=(u,py,q,r,t,c,ry=0)=>put(u,py,q,r*2,t,r*2,c,3,ry,DRUM_GEO,0,Math.PI/2);
  const disc=(u,py,q,r,t,c)=>put(u,py,q,r*2,t,r*2,c,3,0,DRUM_GEO,Math.PI/2);
  const barbell=(u,py,q,load)=>{bar([u-1.1,py,q],[u+1.1,py,q],.032,CHROME);for(const k of[-1,1])load.forEach(([r,c],i)=>plate(u+k*(.78+i*.065),py,q,r,.055,c))};
  const PL=[[[.225,BLACK],[.225,RED],[.16,BLACK]],[[.225,BLUE],[.225,BLACK],[.12,CREAM]],[[.225,BLACK],[.17,0x5a4a22]]];
  [3.6,9.65,16.35].forEach((u,i)=>{const q=-11.3;
    put(u,.03,q+.3,2.9,.06,3,BLACK);put(u,.045,q+.3,1.35,.065,3,OAK,5);
    for(const a of[-.58,.58])for(const b of[-.62,.55]){put(u+a,1.25,q+b,.08,2.5,.08,STEEL)}
    for(const b of[-.62,.55])put(u,2.46,q+b,1.24,.08,.08,STEEL);for(const a of[-.58,.58]){put(u+a,2.46,q,.08,.08,1.2,STEEL);put(u+a,.12,q,.08,.1,1.2,STEEL);put(u+a,.95,q,.05,.05,1.2,0x5a4a22)}
    bar([u-.6,2.5,q+.62],[u+.6,2.5,q+.62],.035,CHROME);barbell(u,1.48,q+.66,PL[i]);for(const a of[-.58,.58])put(u+a,1.44,q+.64,.06,.05,.14,CHROME);
    put(u,.47,q-.05,.32,.09,1.15,HIDE);put(u,.24,q-.05,.08,.38,.9,STEEL);dark(u,q+.1,1.5,1.8,.5);solid(u,q-.02,1.35,1.35);
  });
  for(const u of[6.65,13,19.4]){const q=-12.4;put(u,.7,q,.08,1.4,.08,STEEL);put(u,.05,q,.7,.08,.5,STEEL);[[.35,.21,BLACK],[.78,.18,RED],[1.2,.13,BLUE]].forEach(([t,r,c])=>{for(const k of[-1,1])for(let i=0;i<3;i++)disc(u,t,q+k*(.07+i*.07),r,.05,i===1?c:BLACK)});dark(u,q,.8,.8);solid(u,q,.5,.6)}
  // ---- right: flat benches, a long dumbbell rack under the mirrors
  [8.6,12.6,16.6].forEach((u,i)=>{const q=8.9;put(u,.46,q,.32,.1,1.25,HIDE);for(const b of[-.45,.5]){put(u,.22,q+b,.07,.4,.07,STEEL);put(u,.03,q+b,.6,.05,.08,STEEL)}
    for(const a of[-.55,.55]){put(u+a,.55,q+.72,.07,1.1,.07,STEEL);put(u+a,.03,q+.6,.08,.05,.9,STEEL);put(u+a,1.08,q+.66,.06,.06,.16,CHROME)}put(u,.3,q+.72,1.1,.06,.06,STEEL);barbell(u,1.14,q+.64,PL[(i+1)%3]);
    dark(u,q+.1,.9,1.6,.55);solid(u,q+.15,1.3,1.5)});
  {const q=12.95;for(let t=0;t<3;t++)put(12.6,.42+t*.34,q-.1+t*.1,9.4,.05,.34,STEEL,3,0,GEO.box,-.25);for(const u of[8,11,14.2,17.2]){put(u,.55,q+.12,.07,1.1,.07,STEEL);put(u,.05,q-.05,.08,.08,.6,STEEL)}
    for(let t=0;t<3;t++)for(let i=0;i<15;i++){const r=.055+i*.0042+(2-t)*.008,u=8.25+i*.62,z=q-.12+t*.1,py=.45+t*.34+r;put(u,py,z,.03,.03,.3,CHROME);for(const k of[-.11,.11])put(u,py,z+k,r*2,r*2,.09,BLACK,3,0,DRUM_GEO,Math.PI/2)}
    dark(12.6,q,9.6,.8,.7);solid(12.6,q,9.5,.7);
    for(let i=0;i<4;i++){const u=9.05+i*2.36,zz=z1-.05,a=1.1;put(u,2.35,half-.03,2.3,1.75,.05,0x15100c);quad([[X+u+a,F+1.53,zz-.02],[X+u-a,F+1.53,zz-.02],[X+u-a,F+3.17,zz-.02],[X+u+a,F+3.17,zz-.02]],0,0,-1,[[0,0],[1,0],[1,1],[0,1]],0xffffff,"worn",10)}}
  // ---- back: the bag frame and five heavy bags, a speed ball, the doors through to the changing rooms
  {const u=21.6;for(const k of[-5.2,0,5.2]){put(u,1.75,k,.14,3.5,.14,STEEL);put(u,.04,k,1.3,.07,.16,STEEL);dark(u,k,1.2,.3,.5);post(u,k,.12)}put(u,3.5,0,.16,.2,10.6,STEEL);for(const k of[-5.2,5.2])for(const s of[-1,1])bar([u+s*.6,.08,k],[u,1.1,k],.06,STEEL);
    [[-4.15,1.25,HIDE,.36],[-2.6,1.5,0x2a2422,.34],[-1.1,1.1,0x4c2a1f,.4],[1.35,1.4,HIDE,.36],[3.1,1.2,0x2f2a20,.38]].forEach(([q,l,c,d],i)=>{const t=2.75-i%2*.12,lean=(i%3-1)*.012;
      put(u,t-l/2,q,d,l,d,c,3,i,DRUM_GEO,lean);put(u,t-l*.62,q,d+.012,l*.26,d+.012,i%2?CREAM:0x4a4640,3,i,DRUM_GEO,lean);put(u,t+.02,q,d*.98,.05,d*.98,BLACK,3,0,DRUM_GEO);
      for(let k=0;k<4;k++){const a=k*Math.PI/2+.4;bar([u+Math.cos(a)*d*.45,t+.03,q+Math.sin(a)*d*.45],[u,t+.36,q],.018,CHROME)}bar([u,t+.34,q],[u,3.42,q],.03,CHROME);dark(u,q,d+.1,d+.1,.45);post(u,q,d/2)});
    for(const q of[-8.4,8.4]){put(long-.35,2.25,q,.7,.06,.8,OAK,5);put(long-.05,2.1,q,.1,.6,.7,OAK,5);put(long-.42,2,q,.2,.32,.2,HIDE,3,0,BALL)}
    for(const k of[-.52,.52]){put(long-.06,1.15,k,.1,2.3,1,0x23383a);put(long-.12,1.15,k,.03,2.1,.06,0x16282a);put(long-.13,1.1,k*.2,.05,.24,.04,CHROME)}put(long-.05,2.38,0,.16,.14,2.3,OAK,5);for(const k of[-1.1,1.1])put(long-.05,1.2,k,.16,2.4,.12,OAK,5)}
  // ---- by the door: the desk on the right, a bench and lockers on the left
  {put(3.2,.52,4.6,.7,1.04,3.2,0x2a4442);put(3.2,1.08,4.6,.86,.07,3.36,OAK,5);put(4.35,.52,6.05,1.7,1.04,.6,0x2a4442);put(4.35,1.08,6.05,1.76,.07,.76,OAK,5);for(let i=-3;i<=3;i++)put(2.84,.52,4.6+i*.45,.03,.96,.04,OAK,5);
    put(3.3,1.22,3.6,.3,.2,.34,0x16181a);put(3.22,1.36,3.6,.05,.24,.34,0x16181a,3,0,GEO.box,0,.25);[0,1,2,3].forEach(i=>put(3.25,1.15+i*.07,5.3,.36,.065,.5,i%2?CREAM:0x3f6a68));put(3.1,1.17,4.4,.2,.1,.2,0x9a7a3c,3,0,BALL);put(4.7,1.2,6.05,.5,.18,.34,HIDE);
    dark(3.2,4.6,.9,3.4,.7);dark(4.35,6.05,1.8,.8,.7);solid(3.2,4.6,.8,3.3);solid(4.35,6.05,1.7,.7);
    pic(3,.03,2.55,3.9,1.1,1.1,0);[[4,-3.9],[5,-5.3]].forEach(([i,q])=>pic(i,.03,2.5,q,.8,.8,0));pic(6,.03,2.55,5.3,.8,.8,0);
    for(let i=0;i<8;i++){const q=-6.5-i*.62;put(.3,.98,q,.5,1.9,.58,i%3===1?0x2d4b49:0x263f3e);for(const t of[1.62,1.68,1.74])put(.565,t,q,.02,.02,.32,0x101a1a);put(.57,1.05,q+.2,.03,.12,.03,CHROME)}dark(.35,-8.7,.8,5.2,.7);solid(.3,-8.67,.6,5);
    put(1.6,.44,-8.7,.36,.07,3.4,OAK,5);for(const k of[-1.4,1.4])put(1.6,.21,-8.7+k,.3,.42,.06,STEEL);put(1.6,.6,-9.6,.34,.26,.5,0x1f3a52);dark(1.6,-8.7,.45,3.4,.45);solid(1.6,-8.7,.36,3.4)}
  // ---- corners: kettlebells, medicine balls, boxes to jump on, two rowers and a mat
  for(let i=0;i<7;i++){const q=9+i*.42,r=.13+i*.012;put(25.2,r,q,r*2,r*2,r*2,[BLACK,RED,BLACK,BLUE][i%4],3,0,BALL);for(const k of[-1,1])put(25.2,r*2+.05,q+k*r*.55,.03,.14,.03,CHROME);put(25.2,r*2+.12,q,.03,.03,r*1.2,CHROME)}dark(25.2,10.3,.5,3,.5);solid(25.2,10.25,.4,2.9);
  {put(25.5,.9,-12,.06,1.8,.06,STEEL);put(25.5,.9,-9.6,.06,1.8,.06,STEEL);for(let t=0;t<3;t++){put(25.5,.3+t*.6,-10.8,.36,.04,2.5,STEEL);for(let i=0;i<6;i++)put(25.5,.47+t*.6,-11.8+i*.4,.3,.3,.3,[HIDE,0x3a3028,RED,0x2d4b49][(i+t)%4],3,i,BALL)}dark(25.5,-10.8,.6,2.7,.6);solid(25.5,-10.8,.45,2.6)}
  [[23,-9.4,.75],[23,-10.5,.55],[22.9,-11.5,.4]].forEach(([u,q,t])=>{put(u,t/2,q,.85,t,.75,OAK,5);dark(u,q,.9,.8,.6);solid(u,q,.85,.75)});
  for(const u of[20.6,23]){const q=10.6;put(u,.3,q,.12,.1,2.3,CHROME);put(u,.46,q-1.25,.1,.52,.52,STEEL,3,0,GEO.box);disc(u,.5,q-1.2,.27,.14,BLACK);put(u,.4,q+.35,.34,.07,.3,BLACK);for(const b of[-.95,1])put(u,.13,q+b,.5,.06,.08,STEEL);put(u,.85,q-1.15,.05,.5,.05,STEEL);put(u,1.12,q-1.1,.3,.2,.04,BLACK);dark(u,q,.5,2.6,.45);solid(u,q-.1,.5,2.6)}
  put(20,.03,-9.6,1.5,.05,2.2,BLUE);put(20,.03,-11.6,1.5,.05,1.5,RED);
  // round the ring: benches to watch from, a chalk stand, a timekeeper's table and a loaded sled
  for(const k of[-1,1]){const q=k*4.75;put(13,.44,q,3.4,.07,.34,OAK,5);for(const a of[-1.45,1.45]){put(13+a,.21,q,.07,.42,.3,OAK,5)}put(13,.18,q,2.9,.06,.05,OAK,5);dark(13,q,3.5,.42,.5);solid(13,q,3.4,.34);put(13+k*.9,.53,q,.5,.1,.3,k>0?CREAM:BLUE)}
  put(7.2,.42,-4.6,.1,.84,.1,STEEL,3,0,DRUM_GEO);put(7.2,.03,-4.6,.5,.05,.5,STEEL,3,0,DRUM_GEO);put(7.2,.92,-4.6,.52,.16,.52,STEEL,3,0,DRUM_GEO);put(7.2,.99,-4.6,.44,.06,.44,0xb4b0a6,3,0,DRUM_GEO);dark(7.2,-4.6,.55,.55);post(7.2,-4.6,.26);
  put(18.2,.74,2.9,.7,.05,1.1,OAK,5);for(const a of[-.28,.28])for(const b of[-.46,.46])put(18.2+a,.36,2.9+b,.06,.72,.06,OAK,5);put(18.2,.84,2.6,.16,.16,.16,CHROME,3,0,BALL);put(18.25,.79,3.1,.3,.03,.22,CREAM);dark(18.2,2.9,.8,1.2);solid(18.2,2.9,.7,1.1);
  {const u=6.4,q=10.4;for(const k of[-.32,.32]){put(u,.06,q+k,1.15,.09,.07,STEEL);put(u-.45,.6,q+k,.05,1.05,.05,STEEL);put(u+.45,.6,q+k,.05,1.05,.05,STEEL)}put(u,.12,q,.6,.05,.66,STEEL);put(u,.4,q,.06,.6,.06,CHROME);[0,1,2,3].forEach(i=>put(u,.18+i*.06,q,.45-i*.04,.055,.45-i*.04,i===2?RED:BLACK,3,0,DRUM_GEO));dark(u,q,1.2,.8,.5);solid(u,q,1.1,.7)}
  // a water cooler and towels by the desk
  put(.35,.55,7.4,.36,1.1,.36,CREAM);put(.35,1.32,7.4,.3,.44,.3,0x5d8296,3,0,DRUM_GEO);put(.35,.5,8.5,.5,1,1.1,OAK,5);[0,1,2].forEach(i=>[0,1].forEach(k=>put(.35,1.04+i*.075,8.25+k*.5,.36,.065,.42,[CREAM,0x3f5f5c,CREAM][(i+k)%3])));dark(.4,8,.7,1.9,.6);solid(.35,8.1,.5,1.9);
  // posters and photographs, a clock over the door, pennants on the beams
  pic(0,6.65,2.7,-half+.03,1.2,1.7,2);pic(2,13,2.7,-half+.03,1.2,1.7,2);pic(1,19.4,2.7,-half+.03,1.2,1.7,2);[[4,-4.2],[7,-3],[5,3],[6,4.2]].forEach(([i,q])=>pic(i,long-.03,2.7,q,.95,.95,1));
  put(.06,5.55,0,.9,.1,.9,0x15100c,3,0,DRUM_GEO,0,Math.PI/2);put(.12,5.55,0,.78,.06,.78,0xb8ae96,3,0,DRUM_GEO,0,Math.PI/2);put(.17,5.68,0,.02,.3,.04,BLACK);put(.17,5.55,.1,.02,.04,.24,BLACK);
  for(const u of[6.3,19.7])for(let i=0;i<9;i++)if(i!==4)put(u-.16,7.05,-4.8+i*1.2,.02,.62,.5,[RED,CREAM,0x1f4a46][i%3]);
  // ---- walls that stop you on foot, and the floor you stand on (the whole building is one solid box to a car)
  const E=cx+w/2,gap=GYM_ROOM.door;
  for(const k of[-1,1]){addBox(X-.25,cz+k*(gap+(14.1-gap)/2),.25,(14.1-gap)/2,0);addBox(cx,cz+k*(half+.27),w/2+.1,.27,0)}
  addBox(X+long+.3,cz,.3,14,0);addBox(E-.1,cz,.3,14,0);
  QUAY.floors.push({x:X+long/2-.25,z:cz,hx:long/2+.25,hz:half,top:F},{x:cx-w/2-1.35,z:cz,hx:1.4,hz:3.2,top:y+.06});
  // where things are, for the workouts to come: x, z and the way to face
  const spot=(u,q,a)=>({x:X+u,z:cz+q,h:a});
  QUAY.gym={x0:X,x1:X+long,z0:cz-half,z1:cz+half,y:F,door:{x:X,z:cz,half:gap},lamps:lamps.map(([u,q])=>({x:X+u,y:F+5.3,z:cz+q})),
    spots:{desk:spot(2.3,3.6,Math.PI/2),ring:spot(8.1,1.1,Math.PI/2),rack:spot(9.65,-9.6,Math.PI),bench:spot(12.6,7.6,0),bag:spot(20.7,-1.1,Math.PI/2),dumbbells:spot(14.6,12.1,0),rower:spot(21.8,9.2,Math.PI/2)}};
  return gymFloorLight(lamps,shade);
}
function buildOliveTerracePark(box,board,solid,glow){
  const {x0,x1,z0,z1}=PARK_GRASS,cx=852,cz=76,py=meshH(cx,cz)+.08,K=parkBuilder(py),L=parkPlanter(),less=isTouch?.6:1;
  QUAY.park.bounds={x0,x1,z0,z1,pts:[{x:x0,z:z0},{x:x1,z:z0},{x:x1,z:z1},{x:x0,z:z1}]};
  QUAY.floors.push({x:cx,z:cz,hx:(x1-x0)/2,hz:(z1-z0)/2,top:py},{x:cx,z:39.2,hx:2.6,hz:6,top:py},{x:792.2,z:83,hx:2.8,hz:2.3,top:py});
  let sd=0;const R=()=>rnd(++sd,977),vary=(v,k)=>v*(1+(R()-.5)*k);
  const LIME=0xc9b48c,LIME_D=0xa8936d,RUBBLE=0xb09a74,IRON=0x14191a,OAK=0x7a5a3c,BARK=0x6f6252,PINE_B=0x7d5a43;

  // ---- the ways through it: the loop, the straight walk in from the avenue, and three branches to the court
  const loop=parkCurve([[852,50.6],[867,49.4],[883,52],[896.5,51.8],[903,61],[899.4,75],[902.6,88],[895,99],[880,100.6],[866,96.8],[852,99],[838,101],[821,100],[806,96],[801,84],[806,72],[802,60.5],[810.5,51.2],[826,52.8],[839.5,49.6]],true,4.4);
  loop[loop.length-1]={x:loop[0].x,z:loop[0].z};QUAY.park.loop=loop;
  const walks=[[loop,1.65],[parkCurve([[852,31.5],[852,68]],false,40),2.15],[parkCurve([[852,84],[852,99]],false,20),1.5],
    [parkCurve([[843,77],[831,80.5],[816,79],[801,84],[786,83]],false,3),1.35],[parkCurve([[861,75],[874,72],[888,77],[900,75]],false,3),1.35],[parkCurve([[852,99],[852,113]],false,20),1.9]];
  const inWalk=parkWalks(walks);
  const inBox=(x,z,bx,bz,hx,hz)=>Math.min(hx-Math.abs(x-bx),hz-Math.abs(z-bz));
  const inPave=(x,z)=>Math.max(10.2-Math.hypot(x-cx,z-cz),inBox(x,z,cx,92.1,13.9,2.9),inBox(x,z,906,76,3.4,6.2));
  const ROWS=[[812,835,65.2],[811,833,73.2],[813,833,87.6],[815,834,94.2]];
  const trees={
    olive:[[814,59.5,1.05],[823,58.6,.9],[832.5,60.6,1.12],[816.5,69.2,.95],[826,69.4,1.15],[837.4,68.2,.92],[812.6,90.8,1.1],[822.6,91,1],[832,90.8,.9],[798,69.5,1],
      [860.7,67.3,1.12],[843.3,67.3,1.05],[843.3,84.7,1.08],[860.7,84.7,1.15],[873.5,61,.95],[904.8,95.5,1]],
    pine:[[882,60.5,1.08],[889.5,64.4,.92],[876.5,86,1],[886,89.4,1.12],[891.6,83.6,.88]],
    cypress:[[846.3,48.2,1],[857.7,48.2,1.04],[846.3,54.4,.96],[857.7,54.4,.94],[846.3,60.4,.9],[857.7,60.4,.95],[797.2,47.4,1.1],[799.6,46.4,.85],[906.4,47,1.05],[904.2,46.2,.82],
      [836.6,107.2,1],[839,107.4,.82],[866,107.3,.95],[868.4,107.2,1.1],[797.4,107,1.05],[906,107,1.12],[815,107.3,.86],[888,107.3,.9]],
  };
  const all=[...trees.olive,...trees.pine,...trees.cypress];
  const inBed=(x,z)=>{
    const r=Math.hypot(x-cx,z-cz);let d=Math.min(r-10.5,13.4-r);
    for(const[a,b,rz]of ROWS)d=Math.max(d,inBox(x,z,(a+b)/2,rz,(b-a)/2+.5,.62));
    d=Math.max(d,inBox(x,z,cx,45.2,58,1.5),inBox(x,z,795,cz,1.3,32),inBox(x,z,cx,103.6,58,1));
    for(const t of all)d=Math.max(d,.95*t[2]-Math.hypot(x-t[0],z-t[1]));
    return Math.min(d,-inWalk(x,z)-.35);
  };
  const edge=(x,z)=>Math.min(-inBox(x,z,cx,cz,58,32),-inBox(x,z,cx,39,2.5,7),-inBox(x,z,792,83,3.4,2));
  parkGround(py,(x,z)=>{
    let near=0;for(const t of all)near=Math.max(near,1-Math.hypot(x-t[0],z-t[1])/(4*t[2]));
    const out=edge(x,z);
    return{path:inWalk(x,z),pave:inPave(x,z),bed:inBed(x,z),dry:.3+.22*Math.sin(x*.09+z*.05)*Math.sin(z*.13-x*.03)+near*.3+THREE.MathUtils.smoothstep(out,-5,1)*.55-(x>864?.14:0)};
  },edge);

  // ---- walls: rubble, laid dry, with a rough coping
  const wall=(ax,az,bx,bz,h,t=.46,hit=true)=>{
    const len=Math.hypot(bx-ax,bz-az),yaw=Math.atan2(-(bz-az),bx-ax),n=Math.max(1,Math.round(len/3.2)),at=u=>[lerp(ax,bx,u),lerp(az,bz,u)];
    for(let i=0;i<n;i++){const[x,z]=at((i+.5)/n),e=(R()-.5)*.05;K.box(x,py-.35+(h+.35+e)/2,z,len/n+.02,h+.35+e,vary(t,.06),RUBBLE,"rubble",yaw)}
    let u=0;while(u<len-.12){const w=Math.min(len-u,.55+R()*.6),[x,z]=at((u+w/2)/len),c=.09+R()*.06;K.box(x,py+h+c/2-.015,z,w-.02,c,t+.05+R()*.09,R()<.5?LIME_D:RUBBLE,"stone",yaw+(R()-.5)*.09,(R()-.5)*.07,(R()-.5)*.06);u+=w}
    if(hit){const flat=Math.abs(bx-ax)>Math.abs(bz-az);solid((ax+bx)/2,(az+bz)/2,flat?len/2:t/2+.05,flat?t/2+.05:len/2,"parkWall")}
  };
  wall(x0,z0,847.9,z0,.78);wall(856.1,z0,x1,z0,.78);
  wall(x0,z0,x0,80,.78);wall(x0,86,x0,z1,.78);
  wall(x1,z0,x1,68.4,.78);wall(x1,83.6,x1,z1,.78);wall(x1,68.4,x1,83.6,.46,.56);
  // the south: two terraces, one above the other, either side of the way out
  for(const[a,b]of[[x0,848.6],[855.4,x1]]){
    const m=(a+b)/2,w=b-a;
    wall(a,104.6,b,104.6,.62,.46,false);wall(a,106.3,b,106.3,1.2,.46,false);wall(a,z1,b,z1,1.32,.46,false);
    const inner=a===x0?b:a;for(const[p,q,h]of[[104.6,106.3,.62],[106.3,z1,1.25]])wall(inner,p,inner,q,h,.46,false);
    K.box(m,py+.26,105.45,w-.3,.6,1.6,0x4b3626,"soil");K.box(m,py+.53,107.15,w-.3,1.2,1.6,0x4b3626,"soil");
    solid(m,106.3,w/2+.2,1.95,"parkWall");
  }
  const pier=(x,z,h,w=.82)=>{
    K.box(x,py+.14,z,w+.16,.34,w+.16,LIME_D);K.box(x,py+h/2,z,w,h,w,LIME);K.box(x,py+h+.05,z,w+.2,.12,w+.2,LIME_D);K.box(x,py+h+.15,z,w+.06,.1,w+.06,LIME);
    K.turn(x,py+h+.2,z,[[w*.24,0],[w*.2,.06],[w*.34,.2],[w*.37,.32],[w*.3,.46],[w*.12,.55],[0,.57]],12,LIME);
    solid(x,z,w/2+.08,w/2+.08,"parkWall");
  };
  pier(848.2,z0,2.3);pier(855.8,z0,2.3);pier(848.9,104.3,1.7);pier(855.1,104.3,1.7);pier(x0,80,1.5,.7);pier(x0,86,1.5,.7);
  // its name, on a stone panel in the wall by the gate
  K.box(842.6,py+.72,z0-.1,4.3,1.5,.5,LIME);K.box(842.6,py+1.52,z0-.1,4.5,.12,.62,LIME_D);
  board("OLIVE TERRACE PARK",842.6,py+.86,z0-.37,3.7,Math.PI);

  // ---- the basin: a low round pool with a bowl standing in it
  K.turn(cx,py,cz,[[3.5,-.1],[3.5,.1],[3.38,.14],[3.36,.4],[3.52,.44],[3.55,.5],[3.5,.55],[2.98,.55],[2.93,.5],[2.93,.1]],44,LIME);
  K.turn(cx,py,cz,[[3,.4],[0,.4]],36,0x1c3a3a,"plain");
  K.turn(cx,py,cz,[[.62,.3],[.62,.5],[.5,.56],[.34,.68],[.25,.95],[.27,1.12],[.42,1.24]],18,LIME);
  K.turn(cx,py,cz,[[.3,1.2],[.78,1.27],[1.18,1.42],[1.36,1.6],[1.38,1.66],[1.3,1.68],[1.22,1.6]],28,LIME);
  K.turn(cx,py,cz,[[1.24,1.61],[0,1.61]],24,0x24484a,"plain");
  K.turn(cx,py,cz,[[.2,1.58],[.13,1.72],[.11,1.95],[.2,2.05],[.22,2.16],[.13,2.28],[0,2.32]],14,LIME);
  addCircle(cx,cz,3.55);QUAY.kit.push({x:cx,z:cz,hx:3.55,hz:3.55,kind:"parkFountain"});

  // ---- the pergola south of the court: stone columns, oak beams, a vine over it
  for(let i=0;i<8;i++)for(const z of [90.1,94.1]){
    const x=cx+(i-3.5)*3.7;
    K.box(x,py+.1,z,.54,.24,.54,LIME_D);K.turn(x,py+.2,z,[[.21,0],[.2,.5],[.175,2.2],[.2,2.24],[.24,2.3],[.24,2.36]],14,LIME);K.box(x,py+2.61,z,.52,.1,.52,LIME_D);
    solid(x,z,.27,.27,"parkPergola");
  }
  for(const z of [90.1,94.1])for(let i=0;i<4;i++)K.box(cx+(i-1.5)*7,py+2.76,z,7.02,.22,.15,OAK,"wood");
  for(let i=0;i<=34;i++)K.box(cx+(i-17)*.81,py+2.94,92.1,.075,.15,5.3,OAK,"wood",(R()-.5)*.012);
  for(let i=0;i<330*less;i++){
    const x=cx+(R()-.5)*27.4,z=92.1+(R()-.5)*5.4,s=.75+R()*.55,l=.55+R()*.5,g=[.4*l,.62*l,.32*l];
    L.card(PARK_LEAF.olive,x,py+3.02+R()*.26,z,s,s,[(R()-.5)*.9,1,(R()-.5)*.9],R()*TAU,[(R()-.5)*.5,.9,(R()-.5)*.5],g);
  }
  for(let i=0;i<8;i++)for(const z of [90.1,94.1])for(let k=0;k<(i%3?4:9)*less;k++){
    const x=cx+(i-3.5)*3.7,a=R()*TAU,y=i%3?2.3+R()*.7:.4+k*.31,l=.6+R()*.45;
    L.card(PARK_LEAF.olive,x+Math.sin(a)*.3,py+y,z+Math.cos(a)*.3,.62,.62,[Math.sin(a),.2,Math.cos(a)],R()*TAU,[Math.sin(a),.5,Math.cos(a)],[.42*l,.64*l,.34*l]);
  }

  // ---- seats and tables
  const bench=(x,z,h)=>{
    const sn=Math.sin(h),cs=Math.cos(h),put=(lx,y,lz,w,hh,d,c,kind,rx=0)=>K.box(x+lx*cs+lz*sn,py+y,z-lx*sn+lz*cs,w,hh,d,c,kind,h,rx);
    for(const k of [-.82,.82]){put(k,.22,.2,.05,.44,.06,IRON,"plain",.12);put(k,.22,-.22,.05,.44,.06,IRON,"plain",-.14);put(k,.43,0,.05,.05,.52,IRON,"plain");put(k,.68,-.29,.05,.56,.05,IRON,"plain",-.2);put(k,.63,.02,.06,.04,.5,IRON,"plain");put(k,.53,.24,.05,.2,.05,IRON,"plain")}
    for(let i=0;i<5;i++)put(0,.475-(i===0?.012:0),.22-i*.108,1.86,.036,.088,OAK,"wood");
    for(let i=0;i<4;i++)put(0,.58+i*.115,-.262-i*.024,1.86,.088,.034,OAK,"wood",-.2);
    const b=addBox(x,z,.98,.34,h);b.kind="parkBench";
    QUAY.kit.push({x,z,hx:Math.abs(cs)*.98+Math.abs(sn)*.34,hz:Math.abs(sn)*.98+Math.abs(cs)*.34,kind:"parkBench"});
    QUAY.park.benches.push({x,z,h:+h.toFixed(4)});
  };
  // four facing the basin, two at the lookout to the sea, and along the loop where there's shade or a view in
  for(const a of [.25,.75,1.25,1.75]){const t=a*Math.PI;bench(+(cx+Math.sin(t)*8.8).toFixed(2),+(cz+Math.cos(t)*8.8).toFixed(2),t+Math.PI>TAU?t-Math.PI:t+Math.PI)}
  bench(906.4,73.2,Math.PI/2);bench(906.4,78.8,Math.PI/2);
  bench(820.5,55.2,0);bench(885.5,55.3,0);bench(873.5,95.4,Math.PI);bench(828.5,97.6,Math.PI);bench(805.6,64.6,Math.PI/2);
  const table=(x,z)=>{
    for(let i=0;i<6;i++)K.box(x,py+.745,z+(i-2.5)*.135,1.9,.045,.122,OAK,"wood");
    for(const s of [-1,1]){
      for(let i=0;i<2;i++)K.box(x,py+.45,z+s*(.67+i*.14),1.9,.045,.125,OAK,"wood");
      const e=x+s*.66;K.box(e,py+.69,z,.09,.07,.74,OAK,"wood");K.box(e,py+.4,z,.09,.08,1.62,OAK,"wood");for(const q of [-1,1])K.box(e+.05,py+.36,z+q*.4,.07,.86,.1,OAK,"wood",0,-q*.52)}
    solid(x,z,1,.86,"parkTable");QUAY.park.picnic.push({x,z});
  };
  for(const x of [842.75,846.45,857.55,861.25])table(x,92.1);
  table(886.2,64.4);table(882,85.6);

  // ---- lanterns on slim posts: glass that glows, and the pool of light every town lamp has
  for(const[x,z]of[[849.3,47.2],[854.7,57.4],[849.3,64.2],[845.2,82.8],[858.8,69.2],[829,83],[814.6,76.6],[804.2,57.6],[822,49.9],[870,46.9],[894,55.2],[905.4,66],[876,75.4],[892,79.4],[899.3,93],[879,103.3],[854.3,97],[836,98.4],[811.4,100.6]]){
    K.turn(x,py,z,[[.17,0],[.17,.12],[.11,.2],[.09,.5],[.05,.62],[.042,2.9],[.075,2.95],[.075,3.02],[.03,3.06]],10,IRON,"plain");
    K.box(x,py+3.1,z,.24,.04,.24,IRON,"plain");for(const a of [-1,1])for(const b of [-1,1])K.box(x+a*.125,py+3.28,z+b*.125,.022,.34,.022,IRON,"plain");
    K.turn(x,py+3.45,z,[[.23,0],[.2,.05],[.07,.17],[.035,.2],[.03,.27],[0,.29]],8,IRON,"plain");
    tileOf(x,z).glow.push({g:GEO.box,m:mat(x,py+3.28,z,0,.2,.3,.2),c:0xffdca8});
    LAMPS.push({x,z,y:py+3.28,r:6.2});addCircle(x,z,.2);QUAY.kit.push({x,z,hx:.2,hz:.2,kind:"parkLamp"});
  }

  // ---- trees
  for(const[x,z,s]of trees.olive){
    const q=Math.round(x*7+z),H=(1.75+R()*.5)*s,n=3,a0=R()*TAU,lean=(R()-.5)*.5;
    K.limb([[x,py-.15,z,.5*s],[x+.03,py+.18,z,.36*s],[x+lean*.3,py+H*.42,z+.06,.27*s],[x+lean*.55,py+H*.66,z,.25*s]],BARK,q,.3,10);
    for(let k=0;k<n;k++){
      const a=a0+k*TAU/n+R()*.5,d=(.75+R()*.45)*s,ex=x+lean*.55+Math.sin(a)*d,ez=z+Math.cos(a)*d,ey=py+H+(.35+R()*.45)*s;
      K.limb([[x+lean*.55,py+H*.6,z,.19*s],[x+lean*.55+Math.sin(a)*d*.45,py+H*.95,z+Math.cos(a)*d*.45,.13*s],[ex,ey,ez,.07*s]],BARK,q+k,.22,6);
      L.mass(PARK_LEAF.olive,ex+Math.sin(a)*.3*s,ey+.42*s,ez+Math.cos(a)*.3*s,1.35*s,1.02*s,1.35*s,Math.round(78*less),.8*s/Math.sqrt(less),q+k*13,[.56,.6,.52],-.72);
    }
    L.mass(PARK_LEAF.olive,x+lean*.55,py+H+1.25*s,z,1.25*s,.95*s,1.25*s,Math.round(64*less),.8*s/Math.sqrt(less),q+77,[.6,.64,.55],-.5);
    addCircle(x,z,.46*s);QUAY.kit.push({x,z,hx:.6,hz:.6,kind:"parkTree"});
  }
  for(const[x,z,s]of trees.pine){
    const q=Math.round(x*5+z),H=(7+R()*1.3)*s,bx=(R()-.5)*1.1,bz=(R()-.5)*1.1,top=[x+bx,py+H,z+bz];
    K.limb([[x,py-.15,z,.42*s],[x,py+.3,z,.31*s],[x+bx*.5,py+H*.4,z+bz*.2,.25*s],[x+bx*.8,py+H*.78,z+bz*.7,.19*s],[top[0],top[1],top[2],.12*s]],PINE_B,q,.14,9);
    for(let k=0;k<6;k++){
      const a=k*TAU/6+R()*.6,d=(1.7+R()*.8)*s,ex=top[0]+Math.sin(a)*d,ez=top[2]+Math.cos(a)*d,ey=py+H+(.1+R()*.5)*s;
      K.limb([[x+bx*.85,py+H*.8,z+bz*.78,.1*s],[lerp(top[0],ex,.5),py+H*.93,lerp(top[2],ez,.5),.08*s],[ex,ey,ez,.05*s]],PINE_B,q+k,.1,5);
      L.mass(PARK_LEAF.needle,ex,ey+.42*s,ez,1.6*s,.72*s,1.6*s,Math.round(62*less),.98*s/Math.sqrt(less),q+k*11,[.84,.86,.74],-.45);
    }
    L.mass(PARK_LEAF.needle,top[0],top[1]+.95*s,top[2],1.8*s,.72*s,1.8*s,Math.round(70*less),1*s/Math.sqrt(less),q+91,[.88,.9,.77],-.4);
    addCircle(x,z,.44*s);QUAY.kit.push({x,z,hx:.6,hz:.6,kind:"parkTree"});
  }
  for(const[x,z,s]of trees.cypress){
    const q=Math.round(x*3+z),H=(7.6+R()*2)*s,W=.78*s,y=py+(z>106.4?1.1:0),n=Math.round(120*less);
    K.limb([[x,y-.1,z,.2*s],[x,y+.7,z,.15*s]],BARK,q,.1,7);
    K.turn(x,y+.35,z,[[.1,0],[W*.62,.8],[W*.68,H*.3],[W*.45,H*.7],[0,H*.95]],8,0x2a3420,"soil");
    for(let k=0;k<n;k++){
      const u=(k+.5)/n,a=k*2.39996,r=W*(u<.12?.72+u*2.6:Math.pow(1-(u-.12)/.88,.62)*1.03),l=.62+.4*u+(R()-.5)*.3,sz=(.98-.3*u)*s/Math.sqrt(less);
      L.card(PARK_LEAF.needle,x+Math.sin(a)*r*.86,y+.45+u*(H-.5),z+Math.cos(a)*r*.86,sz,sz*1.35,[Math.sin(a),.25,Math.cos(a)],(R()-.5)*.5,[Math.sin(a)*.85,.45,Math.cos(a)*.85],[.8*l,.86*l,.76*l]);
    }
    addCircle(x,z,.5*s);QUAY.kit.push({x,z,hx:.6,hz:.6,kind:"parkTree"});
  }

  // ---- planting: lavender along the olive rows, and mixed beds round the court, along the walls and on the terraces
  const clear=(x,z,m)=>inWalk(x,z)<-m&&inPave(x,z)<-m&&!all.some(t=>Math.hypot(x-t[0],z-t[1])<.6*t[2]);
  let id=0;
  const lavender=(x,y,z,s)=>{const l=.85+R()*.35;L.tuft(PARK_LEAF.lavender,x,y,z,1.05*s,(.72+R()*.16)*s,isTouch?2:3,++id,[l,l,l*1.04])};
  const rosemary=(x,y,z,s)=>{const l=.8+R()*.3;L.tuft(PARK_LEAF.lavender,x,y-.04,z,1.1*s,(.62+R()*.2)*s,isTouch?3:4,++id,[.52*l,.86*l,.44*l])};
  const grasses=(x,y,z,s)=>{const l=.5+R()*.28,k=.75+R()*.45;L.tuft(PARK_LEAF.grass,x,y-.03,z,1.1*s*k,(.8+R()*.35)*s*k,3,++id,[1.05*l,.9*l,.74*l])};
  const rose=(x,y,z,s)=>{const l=.9+R()*.25;L.mass(PARK_LEAF.olive,x,y+.3*s,z,.44*s,.4*s,.44*s,Math.round(10*less),.56*s,++id,[.7*l,1*l,.6*l],-.3);L.tuft(PARK_LEAF.lavender,x,y+.1,z,.85*s,.72*s,2,++id,[1.7*l,1.12*l,1*l])};
  const mixed=(x,y,z,s)=>{const k=R();(k<.4?lavender:k<.66?rosemary:k<.86?grasses:rose)(x,y,z,s)};
  for(const[a,b,z]of ROWS)for(let x=a;x<=b;x+=.72)if(clear(x,z,.3))lavender(x+(R()-.5)*.1,py-.03,z+(R()-.5)*.12,1);
  for(const[r,plant,gap,s]of/** @type {[number,(x:number,y:number,z:number,s:number)=>void,number,number][]} */([[11.1,lavender,.78,.86],[12,mixed,.95,1],[12.9,rosemary,.9,1.02]])){
    const n=Math.round(TAU*r/gap);for(let i=0;i<n;i++){const a=i/n*TAU,x=cx+Math.sin(a)*r,z=cz+Math.cos(a)*r;if(clear(x,z,.45))plant(x,py-.03,z,s*(.9+R()*.2))}
  }
  for(let x=x0+2;x<x1-1;x+=1.02){
    if(clear(x,45.1,.5)){mixed(x,py-.03,44.95+R()*.25,.98);if(R()<.75)lavender(x+.4,py-.03,46+R()*.2,.8)}
    if(clear(x,105.4,-9)&&Math.abs(x-cx)>4.4){const y=py+.54;(R()<.55?lavender:mixed)(x,y,105.2+R()*.4,.95);if(!all.some(t=>t[1]>106&&Math.abs(t[0]-x)<1.1))mixed(x,py+1.1,107.1+R()*.3,1.15)}
    if(clear(x,103.75,.5)&&Math.abs(x-cx)>4.4&&R()<.7)(R()<.5?grasses:R()<.6?rosemary:lavender)(x+(R()-.5)*.7,py-.03,103.85+R()*.2,.5+R()*.3);
  }
  for(let z=z0+3;z<z1-4;z+=1.05)if(clear(795.2,z,.6))mixed(795.1+R()*.4,py-.03,z,1);
  // loose grass at the feet of walls and trees, and here and there on the lawns
  for(let i=0;i<1500*less;i++){
    const x=x0+1.5+R()*(x1-x0-3),z=z0+2.2+R()*56.5,w=inWalk(x,z);if(!clear(x,z,.12)||inBed(x,z)>-.1)continue;
    const close=w>-1.1||all.some(t=>Math.hypot(x-t[0],z-t[1])<1.9);if(!close&&R()>.12)continue;
    const s=.16+R()*.2,l=.62+R()*.3;L.tuft(PARK_LEAF.grass,x,py-.02,z,s*1.5,s,2,++id,[.4*l,.52*l,.27*l]);
  }
  K.done();L.done();
}

function buildOldQuay(){
  const civic=MODEL_STATE.mode==="world"?{solid:[],win:[]}:null;
  const civicTile=(x,z)=>civic||tileOf(x,z);
  const detail=(x,y,z,w,h,d,c,ry=0,g=GEO.box)=>civicTile(x,z).solid.push({g,m:mat(x,y,z,ry,w,h,d),c});
  const WARM=[0xebd09a,0xe3ab85,0xede0c2,0xe1bf9a,0xf0e7d4,0xd99f86],MARKET=[0xeee0c0,0xe8c284,0xd2dac0,0xf0e8d4,0xe0b294],
    PASTEL=[0xc8d5ba,0xbed2dc,0xede0c0,0xe8cabd,0xf0e8d4,0xdfd2a2],TILE_C=[0xa85337,0x914833,0xb76843,0x8d4a38,0x6e5e54],TRIM=0xe2dac8,STONE=0xd2c5ab,STONE_D=0xb5a78e,WOOD=0x6e4e33;
  let sd=1;const R=k=>rnd(sd++,k);
  const box=(x,y,z,w,h,d,c,ry=0,g=GEO.box)=>tileOf(x,z).solid.push({g,m:mat(x,y,z,ry,w,h,d),c});
  // Use the dimensions of the rendered slab for foot contact, including overlapping paving inlays.
  const floor=(x,y,z,w,h,d,color)=>{
    box(x,y,z,w,h,d,color);
    QUAY.floors.push({x,z,hx:w/2,hz:d/2,top:y+h/2});
  };
  // the details have their own run of chances, so the town's plots, floors and colours stay as they were
  let sdd=7001;const RD=k=>rnd(sdd++,k);
  // a second sequence for the window boxes, shop signs and string lights, so the balconies and awnings keep theirs; and
  // the street fronts, for the lights strung across to the front facing them
  let sd2=9101;const RD2=k=>rnd(sd2++,k);const FRONTS=[],shopBoards=[];
  const SHOP_NAMES=["CAFÉ SOL","BAKERY","OLIVE OIL","GELATO","BOOKSHOP","LINEN","CERAMICS","FLORIST","SPICES","PASTRIES","TAILOR","ROASTERY","WINE & FIG","POSTCARDS","WATCHES","SOAPWORKS"];
  // a box on a house's face f (n, s, w or e): u metres along it from its left edge seen from outside, its middle at
  // height hgt, standing p metres out; a, b, c its size along the face, up and out; tilt leans the outer edge down
  const FN={n:[0,-1],s:[0,1],w:[-1,0],e:[1,0]};
  const onFace=(cx,cz,w,d,f,u,hgt,p,a,b,c,col,tilt=0)=>{const[nx,nz]=FN[f],along=nz?w:d,ux=nz,uz=-nx,
      x=cx+nx*w/2+ux*(u-along/2)+nx*p,z=cz+nz*d/2+uz*(u-along/2)+nz*p;
    tileOf(x,z).solid.push({g:GEO.box,m:mat(x,hgt,z,Math.atan2(nx,nz),a,b,c,tilt),c:col})};
  const IRON=0x33383c,SILL=0xe6e1d6,AWN=[[0xb8312f,0xf2efe8],[0x2b5d87,0xf2efe8],[0x2f6b4f,0xe9e2cf],[0xc47a2c,0xf2efe8]];
  // depth on a face, lined up with the facade picture (windowTex): its windows stand every 4 m, 2 m in from the face's
  // left edge, the first floor's sills 3.5 m up and then every 3.2 m; its two shopfronts every 8 m, 4.1 m in. A
  // band runs between the shop and the floors above. The side onto a street also gets balconies on some upper
  // windows and a striped awning over each shopfront, leaning out over the pavement. All of it goes in the tile's
  // batch: no extra draws
  const PLANTER=[0xa8553a,0x2f5a45,0x6b4a2e],BLOOM=[0xd2373c,0xe58fb0,0xf2c84b,0xf4f1ea,0x8a5ac2];
  const facade=(cx,cz,w,d,fl,y,f,street,col)=>{const along=FN[f][1]?w:d;
    if(street)FRONTS.push({cx,cz,w,d,f,y,fl});
    // stone belt course & ground-floor masonry plinth/pilasters framing recessed shopfronts
    onFace(cx,cz,w,d,f,along/2,y+2.76,.08,along+.12,.18,.16,TRIM);
    if(street){
      onFace(cx,cz,w,d,f,along/2,y+.22,.05,along+.06,.44,.1,STONE_D);
      for(let pu=.22;pu<=along-.15;pu+=8)onFace(cx,cz,w,d,f,pu,y+1.4,.07,.42,2.6,.14,STONE);
      if(along>4.5)onFace(cx,cz,w,d,f,along-.22,y+1.4,.07,.42,2.6,.14,STONE);
    }
    for(let fi=1;fi<fl&&fi<4;fi++){const wb=y+3.5+3.2*(fi-1);
      for(let u=2;u+1<=along;u+=4){
        // recessed upper-window surround: projecting stone sill, lintel hood & subtle side jambs
        onFace(cx,cz,w,d,f,u,wb-.07,.1,1.98,.13,.2,SILL);
        onFace(cx,cz,w,d,f,u,wb+2.08,.09,2.04,.15,.18,TRIM);
        if(street)for(const js of [-1,1])onFace(cx,cz,w,d,f,u+js*.92,wb+1.0,.045,.12,2.06,.09,SILL);
        if(!street||RD(1)>=.34){
          // a window box on some of the others: the planter under the sill, leaves and five flowers in front of the glass
          if(RD2(1)<.38){const pc=PLANTER[Math.floor(RD2(2)*3)],b0=Math.floor(RD2(3)*5);
            onFace(cx,cz,w,d,f,u,wb-.24,.17,1.5,.2,.26,pc);onFace(cx,cz,w,d,f,u,wb-.07,.19,1.42,.12,.22,0x4f8a3c);
            for(let q=0;q<5;q++)onFace(cx,cz,w,d,f,u-.6+q*.3,wb+.03,.22,.15,.13,.13,BLOOM[(b0+q*(q%2?2:1))%5])}
          continue}
        // a balcony: stone corbel slab, wrought-iron rail and balusters
        onFace(cx,cz,w,d,f,u,wb-.16,.42,2.5,.12,.84,STONE);
        for(const cs of [-.9,.9])onFace(cx,cz,w,d,f,u+cs,wb-.3,.24,.16,.18,.44,STONE_D);
        onFace(cx,cz,w,d,f,u,wb+.88,.82,2.5,.06,.06,IRON);onFace(cx,cz,w,d,f,u,wb+.05,.82,2.5,.05,.05,IRON);
        for(const s of[-1,1])onFace(cx,cz,w,d,f,u+s*1.22,wb+.88,.42,.06,.06,.84,IRON);
        for(let q=-2;q<=2;q++)onFace(cx,cz,w,d,f,u+q*.6,wb+.46,.82,.04,.86,.04,IRON);
      }
    }
    // each awning spans the painted shopfront under it, 3.48 m either side of u; a house too narrow for the whole of
    // its first shopfront gets the part of it that stops 0.4 m short of the house's edge. Under each, on the wall, the
    // shade it casts: the wall picture's colour there, tinted like the house and 16% darker
    const shade=new THREE.Color(col).multiply(new THREE.Color(0xc8c5be)).convertLinearToSRGB().getHex();
    if(street)for(let u=4.11;u-3.5<along;u+=8){const fit=u+3.5<=along,aw=AWN[Math.floor(RD(2)*AWN.length)];
      if(!fit&&(u>4.2||along<4))break;
      const lo=u-3.48,hi=fit?u+3.48:along-.4,c=(lo+hi)/2,a=hi-lo,n=Math.max(3,Math.round(a/1.16)),sw=a/n;
      for(let q=0;q<n;q++)onFace(cx,cz,w,d,f,c-a/2+sw*(q+.5),y+2.12,.62,sw,.06,1.25,aw[q%2],.32);
      onFace(cx,cz,w,d,f,c,y+1.84,1.22,a,.26,.04,aw[0]);onFace(cx,cz,w,d,f,c,y+1.65,.03,a,.5,.02,shade);
      // recessed timber entrance transom hood over shop door when full bay fits
      if(fit)onFace(cx,cz,w,d,f,u+2.4,y+2.46,.1,1.5,.16,.2,WOOD);
      // on about half the shops (more along the avenue), a hanging sign over the awning's end: an iron arm, a board
      // across the pavement in the awning's colour, and lettered cream panels on both faces (shared in QuayBoards)
      const rSign=RD2(4);
      if(rSign<.5||(cz>14&&cz<62&&(f==="n"||f==="s")&&rSign<.82)){const us=c-a/2+.35;
        onFace(cx,cz,w,d,f,us,y+3.36,.46,.04,.04,.92,IRON);onFace(cx,cz,w,d,f,us,y+3.08,.50,.05,.44,.72,aw[0]);
        onFace(cx,cz,w,d,f,us,y+3.08,.50,.06,.32,.60,0xe8e0cf);
        const[nx,nz]=FN[f],ux=nz,uz=-nx;
        const sx=cx+nx*(w/2+.50)+ux*(us-along/2),sz=cz+nz*(d/2+.50)+uz*(us-along/2);
        const label=SHOP_NAMES[Math.abs(Math.round(sx*7)*13+Math.round(sz*11)*5)%SHOP_NAMES.length];
        shopBoards.push({label,x:sx+ux*.036,y:y+3.08,z:sz+uz*.036,w:.58,a:Math.atan2(ux,uz),blade:true});
        shopBoards.push({label,x:sx-ux*.036,y:y+3.08,z:sz-uz*.036,w:.58,a:Math.atan2(-ux,-uz),blade:true});
      }
    }
  };
  // a house: walls with windows and a shopfront (the town's facade picture, tinted) and a varied harbour roofline
  // roof 0 is recessed behind a stepped parapet; 1 has its ridge along x, 2 along z.
  const house=(cx,cz,w,d,fl,col,roof,street,inner,ends=[])=>{
    // A pair of raised corner loggias overlooking the west gate.
    const corner=cx<580&&ends.includes("w")&&cz>20&&cz<60;
    if(corner)fl=4;
    const h=fl*3.2+.5,y=meshH(cx,cz),top=y+h-.5;
    if(corner){
      for(const dx of [-2,2])for(const dz of [-2,2])box(cx+dx,top+1.8,cz+dz,.42,4.2,.42,TRIM);
      box(cx,top+3.9,cz,5.25,.32,5.25,STONE);
      box(cx,top+4.06,cz,5.6,1.26,5.6,0xb35d37,0,ROOF_GEO);box(cx,top+4.07,cz,5.6,.03,5.6,0x6e3a28);
    }
    tileOf(cx,cz).town.push({g:townBlockGeo(w,h,d),m:mat(cx,y+h/2-.5,cz),c:col});
    if(!roof){
      // stepped Mediterranean parapet wall around a recessed terracotta/stone terrace deck (varied parapet heights)
      const ph=[.44,.76,1.08][Math.abs(Math.round(cx*5+cz*3))%3];
      box(cx,top+.12,cz,w+.36,.24,d+.36,TRIM);
      box(cx,top+.22+ph/2,cz-d/2+.16,w+.1,ph,.32,col);box(cx,top+.22+ph/2,cz+d/2-.16,w+.1,ph,.32,col);
      box(cx-w/2+.16,top+.22+ph/2,cz,.32,ph,d-.5,col);box(cx+w/2-.16,top+.22+ph/2,cz,.32,ph,d-.5,col);
      box(cx,top+.26+ph,cz-d/2+.16,w+.24,.1,.4,STONE);box(cx,top+.26+ph,cz+d/2-.16,w+.24,.1,.4,STONE);
      box(cx-w/2+.16,top+.26+ph,cz,.4,.1,d-.4,STONE);box(cx+w/2-.16,top+.26+ph,cz,.4,.1,d-.4,STONE);
    }else{
      const ax=roof===1,span=ax?d:w,len=ax?w:d,rc=TILE_C[Math.floor(R(5)*TILE_C.length)];
      const pitch=[.16,.24,.32,.40][Math.abs(Math.round(cx*3)*7+Math.round(cz*5)*13)&3],rh=span*pitch;
      // projecting stone eaves cornice & dark timber soffit band under the pitched terracotta roof
      box(cx,top+.06,cz,w+.54,.14,d+.54,WOOD);box(cx,top+.16,cz,w+.66,.12,d+.66,TRIM);
      box(cx,top+.22,cz,span+.76,rh,len+.76,rc,ax?Math.PI/2:0,ROOF_GEO);
      // terracotta ridge cap tile beam along the roof peak
      box(cx,top+.22+rh+.04,cz,ax?len+.76:.24,.14,ax?.24:len+.76,0x7d3d29);
      // occasional gabled attic dormer on taller pitched harbour houses facing the street
      if(street&&fl>=3&&len>=8.2&&RD(3)<.42){
        const[nx,nz]=FN[street],dw=2.1,dh=1.35,dd=1.9,dmY=top+.22+rh*.48;
        const dx=cx+nx*(span*.2),dz=cz+nz*(span*.2);
        box(dx,dmY,dz,nz?dw:dd,dh,nz?dd:dw,col);
        box(dx,dmY+dh/2+.02,dz,nz?dw+.28:dd+.28,.55,nz?dd+.28:dw+.28,rc,nz?0:Math.PI/2,ROOF_GEO);
        box(dx+nx*(dd/2+.04),dmY-.02,dz+nz*(dd/2+.04),nz?1.1:.08,.85,nz?.08:1.1,0x22303a);
      }
      // a brick chimney with stone cap on most tiled roofs, part way down one slope
      if(RD(3)<.6){const s=(RD(4)-.5)*len*.5,o=span*.18,hh=rh*.55+1.25,x=cx+(ax?s:o),z=cz+(ax?o:s);
        box(x,top+.22+hh/2,z,.75,hh,.75,0x8f5f48);box(x,top+.29+hh,z,.98,.15,.98,0x645044)}
    }
    if(street){facade(cx,cz,w,d,fl,y,street,true,col);facade(cx,cz,w,d,fl,y,inner,false,col);for(const f of ends)if(f)facade(cx,cz,w,d,fl,y,f,true,col)}
    QUAY.houses++;
  };
  // houses wall to wall round the edge of a block, leaving the middle open. o.gaps are ways in: [side, from, to]
  const ring=(x0,x1,z0,z1,o)=>{
    const gap=(side,a,b)=>(o.gaps||[]).some(g=>g[0]===side&&a<g[2]&&b>g[1]),
      fl=()=>o.fl[0]+Math.floor(R(1)*(o.fl[1]-o.fl[0]+1)),col=()=>o.pal[Math.floor(R(2)*o.pal.length)],
      plot=left=>{let w=o.w[0]+R(3)*(o.w[1]-o.w[0]);if(left-w<o.w[0]*.7)w=left;return w};
    // Break up flat runs without touching R()'s sequence: never allow >2 consecutive houses at the same storey height,
    // and let long 2-3 storey rows occasionally rise to a 4-storey accent so no row reads as a flat wall.
    const stepFl=(f0,prev,run,hx,hz)=>{
      if(f0!==prev)return [f0,1];
      const h=Math.abs(Math.round(hx*3+hz*7));
      if(run>=2||(h%3===0)){
        const pool=[2,3,4].filter(v=>v!==prev);
        return [pool[h%pool.length],1];
      }
      return [f0,run+1];
    };
    // one collider for each unbroken run of houses, not one a house: where two colliders met inside a wall, a car
    // pushed into the wall there was shoved along it and stopped dead, where anywhere else it slides
    for(const[side,zz]of[["n",z0+o.dep/2],["s",z1-o.dep/2]]){let x=x0,a=null,pf=0,run=0;const end=b=>{if(a!==null)addBox((a+b)/2,zz,(b-a)/2,o.dep/2,0);a=null;pf=0;run=0};
      while(x1-x>.5){const w=plot(x1-x);if(gap(side,x,x+w))end(x);else{if(a===null)a=x;const[f1,r1]=stepFl(fl(),pf,run,x+w/2,zz);pf=f1;run=r1;house(x+w/2,zz,w,o.dep,f1,col(),R(4)<o.pitch?1:0,side,side==="n"?"s":"n",[x<=x0+.01?"w":null,x+w>=x1-.01?"e":null])}x+=w}end(x)}
    for(const[side,xx]of[["w",x0+o.dep/2],["e",x1-o.dep/2]]){let z=z0+o.dep,a=null,pf=0,run=0;const end=b=>{if(a!==null)addBox(xx,(a+b)/2,o.dep/2,(b-a)/2,0);a=null;pf=0;run=0};
      while(z1-o.dep-z>.5){const w=plot(z1-o.dep-z);if(gap(side,z,z+w))end(z);else{if(a===null)a=z;const[f1,r1]=stepFl(fl(),pf,run,xx,z+w/2);pf=f1;run=r1;house(xx,z+w/2,o.dep,w,f1,col(),R(4)<o.pitch?2:0,side,side==="w"?"e":"w")}z+=w}end(z)}
  };
  const gy=(x,z)=>meshH(x,z);
  // 1. terraces with shops, north-west: narrow plots, two to four floors, a line of olive trees behind
  ring(569,611,-111,29,{dep:11,w:[6,9],fl:[2,4],pal:WARM,pitch:.85});
  for(let z=-88;z<=8;z+=24)olive(590,z,gy(590,z),1);
  // 2. the market, north-middle: houses round a paved yard, ways in from both side streets and through an arch
  // gap on the avenue, stalls in two rows and a clock tower in the middle
  ring(629,681,-111,28,{dep:10,w:[8,12],fl:[2,3],pal:MARKET,pitch:.7,gaps:[["w",-48,-34],["e",-48,-34],["s",649,661]]});
  {const[mx0,mx1,mz0,mz1]=QUAY.market,cx=(mx0+mx1)/2,cz=(mz0+mz1)/2,y=gy(cx,cz);
    floor(cx,y+.03,cz,mx1-mx0,.08,mz1-mz0,0x9c9079);
    floor(cx,y+.035,cz,mx1-mx0-4,.08,mz1-mz0-6,0x7d725f);floor(cx,y+.04,cz,mx1-mx0-6.2,.08,mz1-mz0-8.2,0xa79b84);
    floor(cx,y+.044,cz,4.4,.08,mz1-mz0-10,0x857a67);
    floor(QUAY.tower[0],y+.046,QUAY.tower[1],9.5,.08,9.5,0x7a705e);
    for(const[x,z,w,d]of[[634,-41,10,14],[676,-41,10,14],[655,23,12,10]])floor(x,y+.035,z,w,.08,d,0x968a73);   // the ways in are paved too
    // Old Quay Market Clock Tower: stepped ashlar plinth, corner quoins, string courses, framed backlit clocks & open arched belfry
    const[tx,tz]=QUAY.tower;
    box(tx,y+.55,tz,5.3,1.1,5.3,STONE_D);box(tx,y+1.15,tz,4.9,.18,4.9,TRIM);
    box(tx,y+9.2,tz,4.35,16.4,4.35,STONE);
    // corner limestone quoins & horizontal string courses breaking up the tower shaft
    for(const sx of [-1,1])for(const sz of [-1,1])box(tx+sx*2.12,y+9.2,tz+sz*2.12,.34,16.4,.34,STONE_D);
    for(const sy of [6.2,11.8,17.2])box(tx,y+sy,tz,4.85,.28,4.85,TRIM);
    // recessed arched doorway on the south face (towards Market Kitchen)
    box(tx,y+2.5,tz+2.2,2.0,3.2,.18,STONE_D);box(tx,y+2.35,tz+2.24,1.5,2.85,.14,0x3a2a1d);
    box(tx,y+3.85,tz+2.26,1.6,.24,.16,TRIM);
    // open stone belfry chamber with corner piers, dark interior recess, bronze bell & warm dusk lantern glow
    box(tx,y+17.9,tz,5.25,.5,5.25,TRIM);
    for(const sx of [-1,1])for(const sz of [-1,1])box(tx+sx*1.52,y+19.65,tz+sz*1.52,.66,3.1,.66,STONE);
    box(tx,y+19.6,tz,2.45,2.7,2.45,0x272a2e);
    box(tx,y+19.5,tz,1.0,1.05,1.0,0x6e5d3b,0,DRUM_GEO);
    tileOf(tx,tz).glow.push({g:GEO.box,m:mat(tx,y+20.2,tz,0,.9,.5,.9),c:0xffe2a4});
    box(tx,y+21.3,tz,4.5,.34,4.5,TRIM);
    box(tx,y+22.9,tz,3.9,3.8,3.9,TILE_C[0],Math.PI/4,GEO.cone);
    box(tx,y+25.4,tz,.1,1.6,.1,IRON);
    for(const[ox,oz,ry]of[[0,2.24,0],[0,-2.24,0],[2.24,0,Math.PI/2],[-2.24,0,Math.PI/2]]){   // bronze-framed clock face on each side
      box(tx+ox,y+14.5,tz+oz,2.75,2.75,.14,IRON,ry);
      box(tx+ox*1.02,y+14.5,tz+oz*1.02,2.35,2.35,.12,0xf4efe2,ry);
      tileOf(tx,tz).glow.push({g:GEO.box,m:mat(tx+ox*1.025,y+14.5,tz+oz*1.025,ry,2.2,2.2,.08),c:0xfff0c8});
      box(tx+ox*1.05,y+14.9,tz+oz*1.05,.14,.92,.1,0x22262a,ry);
      box(tx+ox*1.05+(ox?0:.32),y+14.5,tz+oz*1.05+(ox?.32:0),.72,.13,.1,0x22262a,ry)}
    addBox(tx,tz,2.7,2.7,0);
    const AWN=[[0xb8312f,0xf2efe8],[0x2b5d87,0xf2efe8],[0x2f6b4f,0xe9e2cf],[0xc47a2c,0xf2efe8]];let k=0;
    for(const x of[cx-8,cx+8])for(let z=mz0+8;z<=mz1-6;z+=8){if(Math.abs(z-tz)<9)continue;
      // the stall on the east side nearest the avenue arch is the Market Kitchen: a free meal for anyone hungry (js/life.js)
      const aw=AWN[k++%AWN.length],f=x<cx?1:-1,kitchen=x>cx&&z+8>mz1-6;
      box(x,y+.5,z,1.3,.95,3.2,WOOD);box(x,y+1.02,z,1.5,.08,3.4,0xd9c9a8);
      for(const[px,pz]of[[-.8,-1.6],[.8,-1.6],[-.8,1.6],[.8,1.6]])box(x+px,y+1.2,z+pz,.1,2.4,.1,0x5d6268);
      for(let q=0;q<4;q++)box(x+f*.25,y+2.45,z-1.35+q*.9,2.6,.07,.9,kitchen?(q%2?0xf6efdd:0xd9a032):aw[q%2]);
      if(kitchen)kitchenStall(box,x,y,z,f);
      else for(const[cxx,cc]of[[-.3,0xd9662e],[.25,0x7fa63a],[.0,0xd8b23a]])box(x+cxx,y+1.14,z+(cc===0xd8b23a?1:cc===0x7fa63a?0:-1),.5,.18,.7,cc);
      addBox(x,z,.8,1.7,0)}
  }
  // 3. the workshops, north-east: four working-harbour boatyards & warehouses with stone rubble plinths,
  // corner quoins, clerestory roof monitors, projecting gable hoists, recessed loading doors & dusk interior light
  {const BR=[0x9c5b45,0x8a6d59,0x67777e,0xa26448],RF=[0x474f56,0x844432,0x535a61,0x733e30],SG=[0xd8a836,0x357d78,0xc85c2a,0xdcd4c0];
    for(let i=0;i<4;i++){const cx=725,cz=-97+i*36,w=48,d=28,h=7.4+(i%2)*.7,rh=4.2+(i%2)*.55,y=gy(cx,cz);
      // the last one is the Harbour Iron Gym, built on its own
      // (solid to a car; on foot you go in: js/people.js inGym)
      if(i===3){buildIronGym(cx,cz,w,d,h,rh,y);/** @type {any} */ (addBox(cx,cz,w/2,d/2,0)).walk=true;QUAY.sheds.push([cx,cz,w,d]);continue}
      // main masonry body + heavy weathered stone plinth & capstone water table
      box(cx,y+h/2-.5,cz,w,h+1,d,BR[i]);
      box(cx,y+.7,cz,w+.28,1.4,d+.28,0x857c6d);box(cx,y+1.45,cz,w+.38,.16,d+.38,0xb8ae9c);
      // dressed stone corner quoins on all four corners
      for(const sx of[-1,1])for(const sz of[-1,1])box(cx+sx*(w/2+.02),y+h/2,cz+sz*(d/2+.02),.85,h,.85,0xbfb5a2);
      // overhanging timber eaves, dark fascia & pitched corrugated/tile roof with sloped standing-seam ribs
      box(cx,y+h+.05,cz,w+.72,.28,d+.72,0x34393e);
      box(cx,y+h+.18,cz,d+.9,rh,w+.9,RF[i],Math.PI/2,ROOF_GEO);
      for(let rx=-20;rx<=20;rx+=5)box(cx+rx,y+h+.21,cz,d+.94,rh+.05,.18,0x2c3136,Math.PI/2,ROOF_GEO);
      // raised full-length clerestory skylight monitor along the roof ridge (dark glass by day, warm amber glow at dusk)
      const monW=w*.62,monY=y+h+.18+rh-.15;
      box(cx,monY+.55,cz,monW,1.15,4.4,0x343a40);
      tileOf(cx,cz).win.push({g:GEO.box,m:mat(cx,monY+.55,cz,0,monW-.8,.64,4.54),c:0x1b2b36});
      box(cx,monY+1.16,cz,4.9,.95,monW+.5,0x3c4349,Math.PI/2,ROOF_GEO);
      // gable ends (west street-facing & east harbour-facing): deeply recessed loading bay, hoist beam, signboard & bulkhead lamp
      for(const sx of[-1,1]){const fx=cx+sx*(w/2);
        // heavy stone door jambs, thick timber lintel & overhead iron sliding track creating genuine recess depth
        for(const jz of[-3.25,3.25])box(fx+sx*.12,y+2.35,cz+jz,.26,4.7,.48,0xbcb3a0);
        box(fx+sx*.14,y+4.82,cz,.32,.44,7.1,WOOD);
        box(fx+sx*.2,y+5.12,cz,.09,.1,8.6,0x2c3136);
        // recessed ribbed timber/iron double loading door
        box(fx+sx*.04,y+2.3,cz,.1,4.55,6.0,0x272e34);
        for(let ry=y+.75;ry<y+4.4;ry+=.62)box(fx+sx*.08,ry,cz,.05,.08,5.9,0x454e56);
        box(fx+sx*.07,y+2.3,cz,.08,4.55,.16,0x525a60);
        // framed maritime workshop signboard + glowing overhead harbour bulkhead lantern
        box(fx+sx*.07,y+5.85,cz,.12,1.08,7.9,0x2d3238);box(fx+sx*.11,y+5.85,cz,.08,.86,7.5,SG[i]);
        box(fx+sx*.24,y+5.25,cz,.36,.16,.24,IRON);
        tileOf(fx,cz).glow.push({g:GEO.box,m:mat(fx+sx*.38,y+5.16,cz,0,.18,.14,.18),c:0xffdc96});
        // gable-apex timber cathead hoist beam & pulley block high overhead (clear of road/pavement)
        box(fx+sx*.55,y+h+rh*.68,cz,1.5,.24,.24,WOOD);
        box(fx+sx*1.1,y+h+rh*.68-.32,cz,.24,.44,.24,IRON);
        // recessed gable industrial windows with stone lintels, sills, jambs & dusk warm glow (dark glass in daylight)
        for(const oz of[-10,10]){
          box(fx+sx*.1,y+5.48,cz+oz,.22,.22,3.15,0xc7beac);box(fx+sx*.1,y+3.72,cz+oz,.22,.22,3.15,0xc7beac);
          for(const j of[-1.46,1.46])box(fx+sx*.08,y+4.6,cz+oz+j,.18,1.65,.22,0xc7beac);
          if((i+(oz>0?1:0))%2===0)tileOf(fx,cz+oz).win.push({g:GEO.box,m:mat(fx+sx*.04,y+4.6,cz+oz,0,.1,1.54,2.7),c:0x1b2b36});
          else box(fx+sx*.04,y+4.6,cz+oz,.1,1.54,2.7,0x1b2b36);
          box(fx+sx*.09,y+4.6,cz+oz,.05,1.54,.09,0xc7beac);box(fx+sx*.09,y+4.6,cz+oz,.05,.08,2.7,0xc7beac)}
      }
      // north & south long facades: projecting masonry pilasters & deeply recessed industrial clerestory bays
      for(const sz of[-1,1]){
        for(let q=-21;q<=21;q+=7)box(cx+q,y+h/2,cz+sz*(d/2+.12),.62,h,.26,0xc0b6a3);
        for(let q=-17.5;q<=17.5;q+=7){
          box(cx+q,y+5.96,cz+sz*(d/2+.1),3.35,.2,.22,0xc7beac);box(cx+q,y+4.44,cz+sz*(d/2+.1),3.35,.2,.22,0xc7beac);
          for(const j of[-1.56,1.56])box(cx+q+j,y+5.2,cz+sz*(d/2+.08),.2,1.4,.18,0xc7beac);
          if((Math.abs(Math.round(q))+i)%3===0)tileOf(cx+q,cz+sz*d/2).win.push({g:GEO.box,m:mat(cx+q,y+5.2,cz+sz*(d/2+.04),0,2.9,1.32,.1),c:0x1b2b36});
          else box(cx+q,y+5.2,cz+sz*(d/2+.04),2.9,1.32,.1,0x1b2b36);
          box(cx+q,y+5.2,cz+sz*(d/2+.09),.09,1.32,.05,0xc7beac);box(cx+q,y+5.2,cz+sz*(d/2+.09),2.9,.08,.05,0xc7beac)}}
      // varied rooftop harbour silhouettes: tall banded brick forge chimney (even sheds) vs timber water tower tank (odd sheds)
      if(i%2===0){
        box(cx+14,y+h+3.5,cz-6,1.55,7.4,1.55,0x7b4939);box(cx+14,y+h+7.3,cz-6,1.9,.34,1.9,0x34393e);
        for(const by of [3.2,5.2])box(cx+14,y+h+by,cz-6,1.65,.14,1.65,IRON);
      }else{
        for(const[ox,oz]of[[-1.1,-1.1],[1.1,-1.1],[-1.1,1.1],[1.1,1.1]])box(cx-14+ox,y+h+2.3,cz+5+oz,.22,3.6,.22,IRON);
        box(cx-14,y+h+4.6,cz+5,2.7,2.4,2.7,WOOD,0,DRUM_GEO);box(cx-14,y+h+6.0,cz+5,3.0,.9,3.0,0x3f464d,0,GEO.cone);
      }
      addBox(cx,cz,w/2,d/2,0);QUAY.sheds.push([cx,cz,w,d]);
      // crates, drums and timber stacks tucked cleanly against the south wall in the lane
      if(i<3){const lz=cz+d/2+1.1;
        for(const[ox,s]of[[-16,1.2],[-14.6,1],[9,1.3]]){box(cx+ox,y+s/2,lz,s,s,s,0xa8824e,R(6));addBox(cx+ox,lz,s/2,s/2,0)}
        for(const ox of[-3,-1.9,17]){box(cx+ox,y+.55,lz-.1,.9,1.1,.9,[0x386680,0xb0412c,0x465436][Math.floor(R(7)*3)],0,DRUM_GEO);addCircle(cx+ox,lz-.1,.48)}}
    }
  }
  // 4. houses round a garden, south-west: lower and paler, a lawn with palms and olives, one way in from the south
  ring(569,611,49,181,{dep:11,w:[8,12],fl:[2,3],pal:PASTEL,pitch:.6,gaps:[["s",585,595]]});
  {const y=gy(590,114);floor(590,y+.03,114,16,.08,104,0x7da25c);floor(590,y+.04,114,2.2,.08,104,0xb9ad94);floor(590,y+.035,176,10,.08,11,0xb9ad94);
    palm(584,76,gy(584,76),1);palm(596,150,gy(596,150),1.1);for(const[x,z]of[[596,92],[584,118],[596,126],[584,158]])olive(x,z,gy(x,z),.9)}
  // 5. the civic square, south-middle: Harbour Hall in dressed limestone masonry (distinct from residential terraces)
  // with recessed tall civic windows, classical portico, hipped slate roof, and an open paved square with a fountain
  {const[hx,hz,hw,hd]=QUAY.hall,y=gy(hx,hz),H=13.2,CIV_BASE=0xcfc2a8,CIV_WALL=0xebe1cc,CIV_TRIM=0xf3ecdc;
    // rusticated limestone ground storey + ashlar upper storey + entablature cornice + parapet balustrade + hipped slate roof
    detail(hx,y+2.2,hz,hw*2,4.8,hd*2,CIV_BASE);
    detail(hx,y+4.68,hz,hw*2+.46,.32,hd*2+.46,CIV_TRIM);
    detail(hx,y+8.9,hz,hw*2,8.4,hd*2,CIV_WALL);
    detail(hx,y+H-.15,hz,hw*2+.7,.55,hd*2+.7,CIV_TRIM);
    detail(hx,y+H+.5,hz,hw*2+.1,.8,hd*2+.1,CIV_BASE);
    detail(hx,y+H+.95,hz,hw*2+.3,.2,hd*2+.3,CIV_TRIM);
    detail(hx,y+H+1.0,hz,hd*1.75,2.6,hw*1.85,0x555e66,Math.PI/2,ROOF_GEO);
    // stone corner quoins & vertical pilasters + tall recessed civic windows across all four elevations (with dusk glow)
    for(const sx of[-1,1])for(const sz of[-1,1])detail(hx+sx*(hw+.05),y+H/2,hz+sz*(hd+.05),1.1,H,1.1,CIV_TRIM);
    for(const sz of[-1,1]){
      const fz=hz+sz*hd;
      for(let q=-16;q<=16;q+=5.33)detail(hx+q,y+8.9,fz+sz*.12,.58,8.2,.24,CIV_TRIM);
      for(const wy of [2.5,6.8,10.4]){
        for(let q=-13.33;q<=13.34;q+=5.33){
          if(sz>0&&wy<4&&Math.abs(q)<3.2)continue; // leave center south bay clear for the grand civic portal
          const wh=wy<4?2.35:2.55,ww=1.95;
          detail(hx+q,y+wy+wh/2+.12,fz+sz*.12,ww+.45,.22,.24,CIV_TRIM);
          detail(hx+q,y+wy-wh/2-.1,fz+sz*.12,ww+.4,.2,.24,STONE_D);
          for(const j of[-1,1])detail(hx+q+j*(ww/2+.1),y+wy,fz+sz*.08,.22,wh,.18,CIV_TRIM);
          if(wy>5)civicTile(hx+q,fz).win.push({g:GEO.box,m:mat(hx+q,y+wy,fz+sz*.04,0,ww,wh,.08),c:0x1b2b36});
          else detail(hx+q,y+wy,fz+sz*.04,ww,wh,.08,0x1b2b36);
          detail(hx+q,y+wy,fz+sz*.09,.09,wh,.05,CIV_TRIM);detail(hx+q,y+wy+.1,fz+sz*.09,ww,.09,.05,CIV_TRIM);
        }
      }
    }
    for(const sx of[-1,1]){
      const fx=hx+sx*hw;
      for(let q=-10.4;q<=10.5;q+=5.2)detail(fx+sx*.12,y+8.9,hz+q,.24,8.2,.56,CIV_TRIM);
      for(const wy of [2.5,6.8,10.4])for(const q of[-7.8,-2.6,2.6,7.8]){
        const wh=wy<4?2.35:2.55,ww=1.95;
        detail(fx+sx*.12,y+wy+wh/2+.12,hz+q,.24,.22,ww+.45,CIV_TRIM);detail(fx+sx*.12,y+wy-wh/2-.1,hz+q,.24,.2,ww+.4,STONE_D);
        for(const j of[-1,1])detail(fx+sx*.08,y+wy,hz+q+j*(ww/2+.1),.18,wh,.22,CIV_TRIM);
        if(wy>5)civicTile(fx,hz+q).win.push({g:GEO.box,m:mat(fx+sx*.04,y+wy,hz+q,0,.08,wh,ww),c:0x1b2b36});
        else detail(fx+sx*.04,y+wy,hz+q,.08,wh,ww,0x1b2b36);
        detail(fx+sx*.09,y+wy,hz+q,.05,wh,.09,CIV_TRIM);detail(fx+sx*.09,y+wy+.1,hz+q,.05,.09,ww,CIV_TRIM);
      }
    }
    // classical south portico facing the square: three steps, six fluted-base columns, pediment & grand recessed portal
    for(let q=0;q<3;q++)detail(hx,y+.12+q*.2,hz+hd+1.7-q*.5,32-q*1.2,.24+q*.4,3.4-q,STONE);
    for(let q=0;q<6;q++){const x=hx-13.5+q*5.4;detail(x,y+4.6,hz+hd+1.9,.95,8.2,.95,CIV_TRIM,0,DRUM_GEO);detail(x,y+.75,hz+hd+1.9,1.35,.32,1.35,STONE);detail(x,y+8.8,hz+hd+1.9,1.35,.32,1.35,STONE)}
    detail(hx,y+9.5,hz+hd+1.6,30.2,1.15,2.6,CIV_TRIM);detail(hx,y+10.08,hz+hd+1.6,30.8,3.2,2.85,0xe0d5bd,0,ROOF_GEO);
    // deeply recessed double timber-and-bronze civic portal with dusk-lit transom & twin wall lanterns
    detail(hx,y+2.45,hz+hd+.16,4.2,4.6,.34,CIV_TRIM);
    detail(hx,y+2.25,hz+hd+.35,3.4,4.1,.14,0x38281c);
    civicTile(hx,hz+hd).win.push({g:GEO.box,m:mat(hx,y+3.85,hz+hd+.44,0,3.1,.72,.08),c:0x1b2b36});
    for(const s of [-1,1]){
      detail(hx+.84*s,y+2.1,hz+hd+.44,1.54,2.92,.07,WOOD);
      detail(hx+.2*s,y+2.3,hz+hd+.52,.09,.59,.1,0xd1a453);
    }
    // Both halls share the wall lanterns and flag. Keep them in the permanent town batches.
    for(const ls of[-2.6,2.6]){
      box(hx+ls,y+3.2,hz+hd+.28,.22,.42,.22,IRON);
      tileOf(hx+ls,hz+hd).glow.push({g:GEO.box,m:mat(hx+ls,y+3.2,hz+hd+.34,0,.16,.26,.16),c:0xffe2a2});
    }
    box(hx,y+H+3.8,hz,.14,7.4,.14,0x5d6268);box(hx+1.1,y+H+6.6,hz,2,1.2,.06,0x1d7d86);
    addBox(hx,hz,hw,hd,0);addBox(hx,hz+hd+1.7,16,1.8,0);
    const[px0,px1,pz0,pz1]=QUAY.plaza,pcx=(px0+px1)/2,pcz=(pz0+pz1)/2,py=gy(pcx,pcz);
    const paving=[];
    const slab=(x,z,w,d,top,c)=>{
      paving.push({g:GEO.box,m:mat(x,py+top-.04,z,0,w,.08,d),c});
      QUAY.floors.push({x,z,hx:w/2,hz:d/2,top:py+top});
    };
    const [fx,fz]=QUAY.fountain;
    // A flush apron across the ground between the square and the first step.
    const edge=hz+hd+3.4;
    paving.push({g:GEO.box,m:mat(hx,py-.01,(edge+pz0)/2,0,32,.04,pz0-edge),c:0xac9983});
    QUAY.floors.push({x:hx,z:(edge+pz0)/2,hx:16,hz:(pz0-edge)/2,top:py+.01});
    slab(pcx,pcz,px1-px0,pz1-pz0,.07,0xab9277);
    slab(pcx,pcz,px1-px0-5,pz1-pz0-6,.075,0x566a68);
    slab(pcx,pcz,px1-px0-7.4,pz1-pz0-8.4,.08,0xb2a58f);
    slab(pcx,pcz,5.2,pz1-pz0-10,.084,0x82705f);
    slab(pcx,fz,px1-px0-9,5.2,.084,0x82705f);
    slab(fx,fz,13.6,13.6,.086,0x786252);
    // Marble ribbons and two-tone diamonds mark the axial walk.
    const strip=(x,z,w,d,c)=>paving.push({g:GEO.box,m:mat(x,py+.087,z,0,w,.006,d),c});
    for(const s of [-1,1]){
      strip(pcx+s*2.4,pcz,.32,81,0x255555);
      strip(pcx,fz+s*2.4,43,.32,0x255555);
      strip(pcx+s*2.14,pcz,.12,81,0xe5be79);
      strip(pcx,fz+s*2.14,43,.12,0xe5be79);
    }
    const ring=new THREE.RingGeometry(5.3,6.6,48).rotateX(-Math.PI/2);
    paving.push({g:ring,m:mat(fx,py+.098,fz),c:0x205359});
    const tick=new THREE.RingGeometry(5.8,6.46,48,1,0,.09).rotateX(-Math.PI/2);
    for(let i=0;i<48;i++)paving.push({g:tick,m:mat(fx,py+.104,fz,i*TAU/48),c:i%4?0xe4c28a:0xf1e7c8});
    const diamond=new THREE.Shape();diamond.moveTo(0,-1.8);diamond.lineTo(.86,0);diamond.lineTo(0,1.8);diamond.closePath();
    const half=new THREE.ShapeGeometry(diamond).rotateX(-Math.PI/2);
    for(const z of [104,116,154,166])for(const s of [-1,1])
      paving.push({g:half,m:mat(pcx,py+.098,z,0,s,1,1),c:s>0?0xe4be7a:0x22494c});
    quayPaving(paving);
    ring.dispose();tick.dispose();half.dispose();

    // A hollow coping leaves the water visible 2 cm below the lip. Match the basin's 14 sides.
    const rim=new THREE.LatheGeometry([[4.975,.75],[4.975,.89],[4.2,.89],[4.2,.8]]
      .map(([r,h])=>new THREE.Vector2(r,h)),14).toNonIndexed();
    rim.computeVertexNormals();
    detail(fx,py+.4,fz,9.6,.8,9.6,STONE,0,DRUM_GEO);
    detail(fx,py,fz,1,1,1,TRIM,0,rim);
    detail(fx,py+.84,fz,8.6,.06,8.6,0x45a3b8,0,DRUM_GEO);
    detail(fx,py+1.5,fz,1.15,2.4,1.15,STONE,0,DRUM_GEO);
    detail(fx,py+2.75,fz,3.2,.3,3.2,STONE,0,DRUM_GEO);detail(fx,py+2.92,fz,2.7,.1,2.7,0x45a3b8,0,DRUM_GEO);detail(fx,py+3.5,fz,.4,1,.4,STONE,0,DRUM_GEO);
    addCircle(fx,fz,4.85);
    // benches facing the fountain, palms at the corners, lamps, and planters along the two streets
    for(let q=0;q<6;q++){const a=q/6*TAU+TAU/12,bx=fx+Math.sin(a)*9.5,bz=fz+Math.cos(a)*9.5;
      box(bx,py+.5,bz,2.2,.1,.6,WOOD,a);box(bx,py+.25,bz,2,.42,.12,0x5d6268,a);addBox(bx,bz,1.1,.35,a);
      QUAY.benches.push({x:bx,z:bz,a,y:py+.55})}   // a: the bench's back faces away from the fountain along this angle; y: the seat
    for(const[x,z]of[[px0+7,pz0+9],[px1-7,pz0+9],[px0+7,pz1-9],[px1-7,pz1-9]])palm(x,z,gy(x,z),1.15);
    for(const[x,z,ax]of[[px0+6,fz,1],[px1-6,fz,-1]])lamp(x,z,py+.07,ax,0,9);
    for(const x of[px0+1.2,px1-1.2])for(let z=pz0+6;z<pz1-4;z+=13){
      box(x,py+.45,z,1.5,.9,1.5,0xc9bda6);
      const turn=R(8)*3,flowering=R(9)>=.5;
      box(x,py+1.08,z,.76,.48,.70,0x456439,turn,VGEO.shrub);
      for(let i=0;i<3;i++){
        const angle=turn+i*TAU/3,dx=Math.cos(angle),dz=Math.sin(angle);
        box(x+dx*.34,py+1.20,z+dz*.34,.42,.34,.43,i%2?0x526f3d:0x638749,angle,VGEO.shrub);
        if(flowering)box(x+dx*.44,py+1.44,z+dz*.44,.19,.12,.16,i%2?0xae4666:0xcc687c,angle,VGEO.shrub);
      }
      addBox(x,z,.75,.75,0);
    }
    // a café's terrace each side of the square's south half: four tables apiece under parasols, each with two chairs
    // facing across it and a candle that lights at night (it's in the lamp batch); a table and its chairs are solid
    const PARASOL=[0xb8312f,0x2b5d87,0xf2efe8,0x2f6b4f],CHAIR=0x3b3f44;
    for(const[cx,cz]of[[645,163],[665,163]])for(let i=0;i<4;i++){
      const tx=cx+(i%2?2.6:-2.6),tz=cz+(i<2?-2.8:2.8),a=(i*.7+cx*.01)%TAU,ca=Math.cos(a),sa=Math.sin(a);
      box(tx,py+.76,tz,.9,.05,.9,0xe9e2d2,0,DRUM_GEO);box(tx,py+.4,tz,.07,.72,.07,CHAIR);box(tx,py+.05,tz,.5,.04,.5,CHAIR,0,DRUM_GEO);
      for(const s of[-1,1]){const x=tx+sa*s*.78,z=tz+ca*s*.78;
        box(x,py+.46,z,.44,.05,.44,0x7d5c3e,a);box(x+sa*s*.2,py+.72,z+ca*s*.2,.44,.48,.05,0x7d5c3e,a);box(x,py+.22,z,.06,.44,.06,CHAIR)}
      box(tx,py+1.5,tz,.05,2.1,.05,0xd9d4c8);box(tx,py+2.62,tz,2.7,.42,2.7,PARASOL[(i+(cx>655?2:0))%4],a,PARASOL_GEO);
      tileOf(tx,tz).glow.push({g:GEO.box,m:mat(tx,py+.83,tz,0,.07,.09,.07),c:0xffffff});
      addBox(tx,tz,.55,1.05,a);
    }
  }
  // 6. beside the Auto Gallery, south-east: a short ring of houses south of its forecourt
  ring(699,751,130,181,{dep:11,w:[8,12],fl:[2,3],pal:WARM,pitch:.7,gaps:[["n",720,730]]});
  palm(725,155,gy(725,155),1.1);
  // string lights across the streets: from a street front of two floors or more to the one facing it 12 to 30 m away,
  // where the two overlap by 2.5 m or more, on about two in three of them. The wire sags a little more the longer it is; its
  // bulbs are in the tiles' lamp batch, so they light up at night with the street lamps
  QUAY.lights=[];
  const plane=F=>{const[nx,nz]=FN[F.f];return nz?F.cz+nz*F.d/2:F.cx+nx*F.w/2},span=F=>FN[F.f][1]?[F.cx-F.w/2,F.cx+F.w/2]:[F.cz-F.d/2,F.cz+F.d/2];
  for(const A of FRONTS){const[nx,nz]=FN[A.f];if(nx<0||nz<0||A.fl<2)continue;
    for(const B of FRONTS){const[mx,mz]=FN[B.f];if(B.fl<2||mx!==-nx||mz!==-nz)continue;
      const D=(plane(B)-plane(A))*(nx+nz);if(D<12||D>30)continue;
      const[a0,a1]=span(A),[b0,b1]=span(B),lo=Math.max(a0,b0),hi=Math.min(a1,b1);if(hi-lo<2.5||RD2(5)>=.65)continue;
      // (two strings over a long stretch of the two fronts facing each other)
      for(const k of hi-lo>=14?[1/3,2/3]:[.35+RD2(6)*.3]){
      const s=lo+(hi-lo)*k,P=(F,t)=>nz?{x:s,z:plane(F),y:F.y+5.9}:{x:plane(F),z:s,y:F.y+5.9};
      const p0=P(A),p1=P(B),n=Math.max(8,Math.round(D/.9)),sag=.5+D*.012,pts=[];
      for(let i=0;i<=n;i++){const t=i/n;pts.push({x:lerp(p0.x,p1.x,t),z:lerp(p0.z,p1.z,t),y:lerp(p0.y,p1.y,t)-4*sag*t*(1-t)})}
      for(let i=0;i<n;i++){const a=pts[i],b=pts[i+1],dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,hz=Math.hypot(dx,dz),L=Math.hypot(hz,dy),mx2=(a.x+b.x)/2,mz2=(a.z+b.z)/2;
        tileOf(mx2,mz2).solid.push({g:GEO.box,m:mat(mx2,(a.y+b.y)/2,mz2,Math.atan2(dx,dz),.035,.035,L,-Math.atan2(dy,hz)),c:0x2a2a2a});
        if(i)tileOf(a.x,a.z).glow.push({g:GEO.box,m:mat(a.x,a.y-.1,a.z,0,.15,.19,.15),c:0xffffff})}
      // Sailcloth pennants on the market cross street.
      if(nx&&s<0&&p0.x<620)for(let i=2;i<n-1;i+=2){
        const p=pts[i];box(p.x,p.y-.38,p.z,.64,-.68,.06,[0xbd4931,0x236865,0xf4c05b][i%3],0,PARASOL_GEO);
      }
      for(const p of[p0,p1])tileOf(p.x,p.z).solid.push({g:GEO.box,m:mat(p.x,p.y,p.z,0,.09,.09,.09),c:IRON});
      // (for the tests: where each string runs, and its lowest bulb's height over the road beneath it)
      const m=pts[n>>1];QUAY.lights.push({x0:p0.x,z0:p0.z,x1:p1.x,z1:p1.z,low:m.y-.2-meshH(m.x,m.z)});
    }}}
  dressQuay(box,shopBoards);
  return civic;
}
// The Market Kitchen, dressed onto an ordinary market stall: its counter, posts, awning and collider are the stall's
// own, so nothing new stands in the way. On the counter a pot of stew, a stack of bowls and bread; over the awning's
// front edge a painted board that reads from the aisle. f is the side the aisle is on (-1, the west). The board's
// lettering is the one extra draw in the market
function kitchenStall(box,x,y,z,f){
  const top=y+1.06,b=x-f*.2;
  box(b,top+.21,z-.8,.62,.42,.62,0x3c4246,0,DRUM_GEO);box(b,top+.44,z-.8,.68,.05,.68,0x2c3135,0,DRUM_GEO);box(b,top+.5,z-.8,.1,.08,.1,0x2c3135,0,DRUM_GEO);
  box(b+f*.36,top+.32,z-.8,.05,.05,.5,0x8a6a48,.5);   // a ladle resting across it
  for(let i=0;i<4;i++)box(x+f*.25,top+.025+i*.05,z+.3,.4-i*.02,.05,.4-i*.02,0xf3efe6,0,DRUM_GEO);
  for(const[dz,ry]of[[.95,.3],[1.22,-.25],[1.08,.9]])box(x+f*.05,top+.08,z+dz,.14,.08,.26,0xb7793e,ry,GEO.ball);
  // the boards: one along the awning's front edge, read from the aisle, and one across its south end, read from the
  // avenue's arch and from up the aisle. Dark frames in the town's batch, the painted faces in front of them
  const bx=x+f*1.5,by=y+2.86,ex=x+f*.62,ez=z+1.72;box(bx-f*.03,by,z,.05,.66,2.56,0x2e2a24);box(ex,by,ez,1.86,.52,.05,0x2e2a24);
  const c=document.createElement("canvas");c.width=512;c.height=128;const g=c.getContext("2d");
  g.fillStyle="#24493d";g.fillRect(0,0,512,128);g.strokeStyle="#e8d6a8";g.lineWidth=5;g.strokeRect(9,9,494,110);
  g.fillStyle="#f4e7c4";g.font="800 66px Arial,Helvetica,sans-serif";g.textAlign="center";g.textBaseline="middle";g.fillText("KITCHEN",270,68);
  // a steaming bowl beside the word
  g.beginPath();g.arc(70,62,26,0,Math.PI);g.closePath();g.fill();g.fillRect(52,88,36,6);
  g.lineWidth=4;g.strokeStyle="#f4e7c4";for(const sx of[60,72,84]){g.beginPath();g.moveTo(sx,50);g.bezierCurveTo(sx-8,40,sx+8,32,sx,22);g.stroke()}
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.anisotropy=renderer.capabilities.getMaxAnisotropy();
  // the three faces as one mesh: one draw
  const faces=[[bx+f*.005,z,f*Math.PI/2,2.4],[ex,ez+.03,0,1.74],[ex,ez-.03,Math.PI,1.74]].map(([px,pz,ry,w])=>
    new THREE.PlaneGeometry(w,w*.25).applyMatrix4(mat(px,by,pz,ry)));
  const geo=new THREE.BufferGeometry(),pos=[],nor=[],uv=[],idx=[];
  for(const q of faces){const n=pos.length/3;pos.push(...q.attributes.position.array);nor.push(...q.attributes.normal.array);uv.push(...q.attributes.uv.array);idx.push(...[...q.index.array].map(i=>i+n));q.dispose()}
  geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));geo.setAttribute("normal",new THREE.Float32BufferAttribute(nor,3));geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);
  scene.add(new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:t,roughness:.85,metalness:0})));
  QUAY.kitchen={x:x+f*1.75,z,h:Math.atan2(-f,0),sx:x,sz:z};
}
function buildScenery(){
  const civic=buildOldQuay();
  planUtilityLines();
  // street furniture along roads
  for(const e of EDGES){
    const step=e.type==="town"?22:e.type==="highway"?44:e.type==="coast"?70:0;if(!step)continue;
    for(let s=10,k=0;s<e.len-6;s+=step,k++){
      if(!edgeFree(e,s,6))continue;
      const p=edgePos(e,s),rx=-p.dz,rz=p.dx,sgn=k%2?1:-1,ry=edgeY(e,s);
      if(e.type==="town"){
        // (none in the Auto Gallery's way in: one stood in line with its entrance, and a car turning in from the road
        // stopped dead on it)
        // lamp() already adds a LAMPS pool; a second QUAY.pools entry here doubled the additive wash on pale stone (#229)
        const o=e.half+2.0;const lx=p.x+rx*o*sgn,lz=p.z+rz*o*sgn;if(!galleryWayIn(lx,lz)){
          lamp(lx,lz,ry+YO+.14,-rx*sgn,-rz*sgn,8.5);
        }
        const qx=p.x-rx*o*sgn,qz=p.z-rz*o*sgn;if(k%2===0)palm(qx,qz,ry+YO+.14,.9);
      }else if(e.type==="highway"){
        for(const sg of [-1,1]){const o=e.half+1.4,lx=p.x+rx*o*sg,lz=p.z+rz*o*sg;lamp(lx,lz,ry,-rx*sg,-rz*sg)}
      }else{const o=e.half+1.4,lx=p.x-rx*o,lz=p.z-rz*o;lamp(lx,lz,ry,rx,rz)}
    }
  }
  // vegetation scan
  const step=isTouch?19:15;
  for(let gx=-1350;gx<1350;gx+=step)for(let gz=-1350;gz<1350;gz+=step){
    const x=gx+(rnd(gx,gz)-.5)*step*.8,z=gz+(rnd(gz,gx)-.5)*step*.8;
    const h=meshH(x,z);if(h<1.3)continue;
    if(inTown(x,z)||inPark(x,z,3)||QUAY.outskirts.some(p=>Math.abs(x-p.x)<p.hx+3&&Math.abs(z-p.z)<p.hz+3))continue;
    if(Math.hypot(x-HOUSE.x-15,z-HOUSE.z)<42||Math.hypot(x-DEALER.x,z-DEALER.z)<40)continue;
    const nr=nearestRoad(x,z,16);if(nr&&nr.d<nr.e.half+3.5)continue;
    const r=rnd(x*.37,z*.53);
    if(h<3.4){if(r<.07)palm(x,z,h,1+rnd(x,1)*.3);continue}
    const n=vegN(x,z);
    if(n>.55){if(r<.62)pine(x,z,h,.9+rnd(x,2)*.6)}
    else if(n>.32){if(r<.2)pine(x,z,h,.8+rnd(x,2)*.5);else if(r<.3)olive(x,z,h,.8+rnd(x,3)*.6)}
    else if(n>.05){if(r<.16)olive(x,z,h,.8+rnd(x,3)*.6)}
    else if(r<.035)olive(x,z,h,.7+rnd(x,4)*.4);
    if(r>.985)vegRock(x,z,h,1+rnd(z,5)*2.2);
  }
  // whitewashed Ibiza houses on the hills: stacked cubic volumes with flat roofs,
  // small shuttered windows, a stone base, a timber pergola with bougainvillea,
  // and a terrace with a pool
  let villas=0;
  for(let gx=-1200;gx<1200&&villas<100;gx+=62)for(let gz=-1200;gz<1200&&villas<100;gz+=62){
    const x=gx+(rnd(gx,7)-.5)*40,z=gz+(rnd(gz,9)-.5)*40;
    if(rnd(x,z)>.58)continue;
    const h=meshH(x,z);if(h<8||coastR(x,z)-Math.hypot(x,z)<140||inTown(x,z)||inPark(x,z,18)||QUAY.outskirts.some(p=>Math.abs(x-p.x)<p.hx+16&&Math.abs(z-p.z)<p.hz+16)||Math.hypot(x-HOUSE.x,z-HOUSE.z)<110||Math.hypot(x-DEALER.x,z-DEALER.z)<90)continue;
    const nr=nearestRoad(x,z,120);if(!nr||nr.d<24)continue;
    if(Math.abs(Hf(x+10,z)-Hf(x-10,z))+Math.abs(Hf(x,z+10)-Hf(x,z-10))>5)continue;
    ibizaHouse(x,z,h,Math.atan2(nr.x-x,nr.z-z));villas++;
  }
  // merge each tile into a few meshes
  const solidM=new THREE.MeshLambertMaterial({vertexColors:true});
  townMat=new THREE.MeshLambertMaterial({vertexColors:true,map:windowTex(false),emissiveMap:windowTex(true),emissive:0xffffff,emissiveIntensity:0});
  winGlowMat=new THREE.MeshLambertMaterial({vertexColors:true,emissive:0xffd280,emissiveIntensity:0});
  lampMat=new THREE.MeshBasicMaterial({color:0x9e9e94});
  for(const t of tiles.values()){
    if(t.solid.length){const m=new THREE.Mesh(merge(t.solid),solidM);m.castShadow=true;m.receiveShadow=true;scene.add(m)}
    if(t.town.length){const m=new THREE.Mesh(merge(t.town),townMat);m.castShadow=true;m.receiveShadow=true;scene.add(m);for(const it of t.town)if(it.g)it.g.dispose()}
    if(t.win.length){const m=new THREE.Mesh(merge(t.win),winGlowMat);m.receiveShadow=true;scene.add(m)}
    if(t.glow.length)scene.add(new THREE.Mesh(merge(t.glow),lampMat));
  }
  tiles.clear();
  if(civic){
    const fallback=new THREE.Group();fallback.name="ClassicSquare";
    for(const [items,material] of [[civic.solid,solidM],[civic.win,winGlowMat]]){
      const mesh=new THREE.Mesh(merge(items),material);
      mesh.castShadow=material===solidM;mesh.receiveShadow=true;fallback.add(mesh);
    }
    scene.add(fallback);harbourSquareModel(fallback);
  }
}
// a pool of warm light on the ground under every lamp: a soft additive patch that follows the surface,
// faded in at dusk (applyDayNight sets its opacity)
function buildLampPools(){
  const c=document.createElement("canvas");c.width=c.height=128;const x=c.getContext("2d");
  const gr=x.createRadialGradient(64,64,0,64,64,64);
  gr.addColorStop(0,"rgba(255,255,255,1)");gr.addColorStop(.3,"rgba(255,255,255,.62)");gr.addColorStop(.65,"rgba(255,255,255,.18)");gr.addColorStop(1,"rgba(255,255,255,0)");
  x.fillStyle=gr;x.fillRect(0,0,128,128);
  poolMat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),color:0xffc68a,transparent:true,opacity:0,blending:THREE.AdditiveBlending,
    depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-40,visible:false});
  const N=6,tiles=new Map();
  // Decals only. The standards never enter the real-time lamp selection.
  // QUAY.pools are kiosk/fountain-lantern only (town street lamps already push to LAMPS via lamp())
  const pools=[...LAMPS,...QUAY.pools,{x:655,z:135,r:4.05,water:true}];
  for(const L of pools){
    const key=Math.floor(L.x/640)+","+Math.floor(L.z/640);let b=tiles.get(key);if(!b){b={P:[],U:[],I:[]};tiles.set(key,b)}
    const v0=b.P.length/3;
    for(let j=0;j<N;j++)for(let i=0;i<N;i++){const px=L.x+(i/(N-1)*2-1)*L.r,pz=L.z+(j/(N-1)*2-1)*L.r;
      const plaza=px>=629&&px<=681&&pz>=90&&pz<=181;
      let y=plaza?meshH(655,135.5)+("water" in L ? .88 : .12):Math.max(surfH(px,pz),meshH(px,pz))+.05;
      if(!plaza&&inPark(px,pz,1)){
        for(const f of QUAY.floors)if(Math.abs(px-f.x)<=f.hx&&Math.abs(pz-f.z)<=f.hz)y=Math.max(y,f.top+.04);
      }
      b.P.push(px,y,pz);b.U.push(i/(N-1),j/(N-1))}
    for(let j=0;j<N-1;j++)for(let i=0;i<N-1;i++){const a=v0+j*N+i;b.I.push(a,a+N,a+1,a+1,a+N,a+N+1)}
  }
  for(const b of tiles.values()){
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(b.P,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(b.U,2));g.setIndex(b.I);
    const m=new THREE.Mesh(g,poolMat);m.renderOrder=2;scene.add(m);
  }
}

/* ================================================================ HOUSE: garage interior + white villa shell
   Local frame: z runs from the door (0) into the room (30), x runs across. */
const gOut=new V3(1,0,0),gDir=new V3(0,0,1),gYaw=Math.PI/2;
let gY=0;
const gW=(x,z,y=0)=>new V3(HOUSE.x-gDir.x*x+gOut.x*z,gY+y,HOUSE.z-gDir.z*x+gOut.z*z);
const HOUSE_MESHES=[];
const SPOTS=[[-16,12.5,.55],[-10,10,.42],[-3.6,8.6,.18],[3.6,8.6,-.18],[10,10,-.42],[16,12.5,-.55],[-17,21.5,.35],[-10.5,22,.2],[-4.8,22,.05],[4.8,22,-.05],[10.8,22,-.2],[17,21.5,-.35]];
let doorMesh,aquaLight,selRing,selSpot;const fishes=[],pickers=[];
// the whole building as one block, for cars and the police (someone on foot goes round its walls instead, and in
// through the door: js/people.js houseClear)
let HOUSE_BOX=/** @type {any} */ (null);
// polished concrete: one 4 m bay of faintly mottled grey with fine aggregate and a saw-cut joint along two edges, so
// tiling it lays a joint grid across the floor (the floor was one flat teal)
// honed charcoal-slate architectural concrete: fine terrazzo mineral grain, tonal troweling, crisp saw-cut joints
function garageFloorTex(){
  const c=document.createElement("canvas");c.width=c.height=512;const x=c.getContext("2d");
  let seed=91;const R=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  x.fillStyle="#2e343c";x.fillRect(0,0,512,512);
  for(let i=0;i<140;i++){const px=R()*512,py=R()*512,r=36+R()*100,l=R()<.5?255:0,g=x.createRadialGradient(px,py,0,px,py,r);
    g.addColorStop(0,`rgba(${l},${l},${l},${.016+R()*.026})`);g.addColorStop(1,`rgba(${l},${l},${l},0)`);x.fillStyle=g;x.fillRect(px-r,py-r,r*2,r*2)}
  for(let i=0;i<10000;i++){const l=R()<.45?220:18;x.fillStyle=`rgba(${l},${l},${l},${.035+R()*.085})`;x.fillRect(R()*512,R()*512,1.2,1.2)}
  x.fillStyle="rgba(12,15,19,.72)";x.fillRect(0,0,512,3);x.fillRect(0,0,3,512);x.fillRect(0,256,512,1.5);x.fillRect(256,0,1.5,512);
  x.fillStyle="rgba(255,255,255,.06)";x.fillRect(0,3,512,1);x.fillRect(3,0,1,512);
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(46/4,30/4);
  t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;
}
// warm architectural limestone plaster wall texture with subtle horizontal reveal bands
function garageWallTex(){
  const c=document.createElement("canvas");c.width=c.height=512;const x=c.getContext("2d");
  let seed=47;const R=()=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const g=x.createLinearGradient(0,0,0,512);g.addColorStop(0,"#8c8982");g.addColorStop(.55,"#a39f97");g.addColorStop(1,"#7a7873");
  x.fillStyle=g;x.fillRect(0,0,512,512);
  for(let i=0;i<110;i++){const px=R()*512,py=R()*512,r=28+R()*85,l=R()<.5?255:40,rg=x.createRadialGradient(px,py,0,px,py,r);
    rg.addColorStop(0,`rgba(${l},${l-3},${l-8},.035)`);rg.addColorStop(1,"rgba(0,0,0,0)");x.fillStyle=rg;x.fillRect(px-r,py-r,r*2,r*2)}
  x.fillStyle="rgba(30,34,38,.28)";for(const y of [128,256,384])x.fillRect(0,y,512,2);
  x.fillStyle="rgba(255,250,242,.08)";for(const y of [130,258,386])x.fillRect(0,y,512,1);
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(6,1);
  t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;
}
// machined dark-graphite turntable pad with brushed titanium bezel and subtle radial index marks
function garagePadTex(){
  const c=document.createElement("canvas");c.width=c.height=256;const x=c.getContext("2d");
  const g=x.createRadialGradient(128,128,14,128,128,124);g.addColorStop(0,"#2a3038");g.addColorStop(.78,"#1f242b");g.addColorStop(1,"#171b20");
  x.fillStyle=g;x.fillRect(0,0,256,256);
  for(let r=6;r<114;r+=2){const l=r%4?255:0;x.strokeStyle=`rgba(${l},${l},${l},.045)`;x.beginPath();x.arc(128,128,r,0,TAU);x.stroke()}
  x.strokeStyle="rgba(242,179,61,.26)";x.lineWidth=1.5;
  for(let i=0;i<24;i++){const a=i/24*TAU;x.beginPath();x.moveTo(128+Math.cos(a)*106,128+Math.sin(a)*106);x.lineTo(128+Math.cos(a)*114,128+Math.sin(a)*114);x.stroke()}
  x.lineWidth=3;x.strokeStyle="rgba(10,12,15,.85)";x.beginPath();x.arc(128,128,118,0,TAU);x.stroke();
  x.lineWidth=5;x.strokeStyle="#c9c2b2";x.beginPath();x.arc(128,128,123,0,TAU);x.stroke();
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return t;
}
function buildHouse(){
  gY=PADS[0].h+YO;
  const wallM=new THREE.MeshPhongMaterial({map:garageWallTex(),shininess:12,specular:0x2b2d30});
  const darkM=new THREE.MeshPhongMaterial({color:0x1b2026,shininess:36,specular:0x4a525c});
  const woodM=new THREE.MeshPhongMaterial({color:0x6e4b30,shininess:22,specular:0x362417});
  const floorM=new THREE.MeshPhongMaterial({map:garageFloorTex(),shininess:115,specular:0x606d78});
  const shellM=new THREE.MeshLambertMaterial({color:0xf4f2ec});
  const put=(g,m,x,y,z,cast,yaw)=>{const q=new THREE.Mesh(g,m);q.position.copy(gW(x,z,y));q.rotation.y=yaw===undefined?gYaw:yaw;q.castShadow=!!cast;q.receiveShadow=true;scene.add(q);HOUSE_MESHES.push(q);return q};
  const B=(w,h,d)=>new THREE.BoxGeometry(w,h,d);
  put(B(46,.4,30),floorM,0,-.2,15);
  put(B(46,.5,30),darkM,0,10.25,15,true);
  put(B(.5,10.5,30),wallM,23,5,15,true);put(B(.5,10.5,30),wallM,-23,5,15,true);
  put(B(46,10.5,.5),wallM,0,5,30,true);
  put(B(16,10.5,.5),wallM,15,5,0,true);put(B(16,10.5,.5),wallM,-15,5,0,true);put(B(14,4,.5),wallM,0,8.5,0,true);
  // exterior shell
  put(B(16.6,11,.3),shellM,15.3,5.2,-.4,true);put(B(16.6,11,.3),shellM,-15.3,5.2,-.4,true);put(B(14,4.4,.3),shellM,0,8.7,-.4,true);
  put(B(.3,11,31),shellM,23.4,5.2,15,true);put(B(.3,11,31),shellM,-23.4,5.2,15,true);put(B(47,11,.3),shellM,0,5.2,30.4,true);
  put(B(47.2,.6,31.2),shellM,0,10.8,15,true);
  put(B(18,.12,9),new THREE.MeshLambertMaterial({color:0xe9e4d6}),-34,.06,12);
  put(B(13,.08,6),new THREE.MeshPhongMaterial({color:0x3fc1d6,shininess:120}),-34,.12,12);
  doorMesh=put(B(13.6,6.4,.28),new THREE.MeshPhongMaterial({color:0x3c444d,shininess:75,specular:0x76828e}),0,3.3,-.1,true);
  for(let x=-16;x<=16;x+=8)put(B(1.1,.9,29),darkM,x,9.5,15,true);
  // mezzanine, architectural glass balustrade, and structural stairs (preserving exact walkable floor & railing bounds)
  put(B(21,.5,11),darkM,11,5,24.5,true);
  put(B(21,.08,.18),woodM,11,5.28,19.05);
  for(let x=1;x<=21;x+=2)put(B(.08,1.35,.08),darkM,x,5.95,19.1);
  put(B(20.6,1.1,.04),new THREE.MeshPhongMaterial({color:0x88a8b8,transparent:true,opacity:.24,shininess:140,depthWrite:false}),11,5.9,19.1);
  put(B(21,.1,.14),woodM,11,6.65,19.1);
  for(let s=0;s<10;s++)put(B(3.2,.22,.92),woodM,-1.6,.35+s*.5,19.4+s*.9,true);
  // twin diagonal steel stringers & outer stair handrail (clear of the walkable tread path)
  {const stLen=Math.hypot(8.6,4.7),stPitch=-Math.atan2(4.7,8.6);
   for(const sx of [-2.95,-.25]){const st=put(B(.18,.34,stLen),darkM,sx,2.52,23.5,true);st.rotation.order="YXZ";st.rotation.x=stPitch}
   const hr=put(B(.07,.07,stLen),darkM,-3.12,3.7,23.5);hr.rotation.order="YXZ";hr.rotation.x=stPitch;
   for(let s=0;s<10;s+=3)put(B(.06,1.15,.06),darkM,-3.12,.92+s*.5,19.4+s*.9)}
  // high-craft architectural coastal & harbour gallery displays
  const tvTex=draw=>{const c=document.createElement("canvas");c.width=512;c.height=288;draw(c.getContext("2d"));const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return new THREE.MeshBasicMaterial({map:t})};
  const tvRoad=tvTex(x=>{const g=x.createLinearGradient(0,0,0,288);g.addColorStop(0,"#0d1924");g.addColorStop(.55,"#1f4154");g.addColorStop(1,"#e0a25e");x.fillStyle=g;x.fillRect(0,0,512,288);
    x.fillStyle="#15232d";x.beginPath();x.moveTo(0,220);x.quadraticCurveTo(130,152,265,198);x.quadraticCurveTo(395,144,512,186);x.lineTo(512,288);x.lineTo(0,288);x.fill();
    x.fillStyle="rgba(8,14,20,.65)";x.fillRect(24,24,230,74);x.strokeStyle="#f2b33d";x.lineWidth=3;x.strokeRect(24,24,230,74);
    x.fillStyle="#f2b33d";x.font="700 16px Arial";x.fillText("PORT MERIDIEN · WATERFRONT",40,52);x.fillStyle="#f4f6f8";x.font="800 28px Arial";x.fillText("OLD QUAY",40,84);
    x.strokeStyle="#f2b33d";x.lineWidth=4;x.beginPath();x.moveTo(32,250);x.bezierCurveTo(140,210,240,260,340,192);x.bezierCurveTo(410,156,455,180,488,142);x.stroke()});
  const tvHills=tvTex(x=>{const g=x.createLinearGradient(0,0,0,288);g.addColorStop(0,"#142436");g.addColorStop(.5,"#4a6e8d");g.addColorStop(.82,"#e8ba82");g.addColorStop(1,"#1e3348");x.fillStyle=g;x.fillRect(0,0,512,288);
    x.fillStyle="rgba(255,222,158,.82)";x.beginPath();x.arc(385,108,34,0,TAU);x.fill();
    x.fillStyle="#243547";x.beginPath();x.moveTo(0,210);for(let i=0;i<=512;i+=16)x.lineTo(i,168+Math.sin(i*.022)*30+Math.sin(i*.065)*12);x.lineTo(512,288);x.lineTo(0,288);x.fill();
    x.fillStyle="rgba(8,14,20,.58)";x.fillRect(0,240,512,48);x.fillStyle="#f4f6f8";x.font="700 18px Arial";x.fillText("EASTBANK HILLS · PRIVATE GARAGE",26,270)});
  put(B(.26,4.5,7.8),darkM,-22.62,4.6,11);
  put(new THREE.PlaneGeometry(7.2,4.05),tvRoad,-22.44,4.6,11,false,Math.atan2(-gDir.x,-gDir.z));
  put(B(6.6,3.7,.26),darkM,-12,4.3,29.62);
  put(new THREE.PlaneGeometry(6.1,3.3),tvHills,-12,4.3,29.45,false,gYaw+Math.PI);
  // framed architectural aquarium under the mezzanine
  put(B(18,4.4,.1),new THREE.MeshPhongMaterial({color:0x0f5f94,emissive:0x094470}),12,2.2,29.65);
  for(let k=0;k<7;k++)put(B(.5+rnd(k,40)*.6,4.2,.05),new THREE.MeshBasicMaterial({color:0x9fe4ff,transparent:true,opacity:.14,depthWrite:false}),4.5+k*2.4,2.3,29.2);
  put(B(18,.45,1.7),new THREE.MeshLambertMaterial({color:0xc9b584}),12,.22,28.8);
  [[5,0xe87b9e],[8.5,0x8d6de0],[15,0xe08558],[18.5,0xe87b9e]].forEach(([x,c])=>put(new THREE.ConeGeometry(.35,1.3,6),new THREE.MeshLambertMaterial({color:c,emissive:c,emissiveIntensity:.2}),x,1.05,29.2));
  put(B(18,4.5,1.9),new THREE.MeshPhongMaterial({color:0x2299d4,transparent:true,opacity:.42,emissive:0x10669e,shininess:220,depthWrite:false}),12,2.25,28.75);
  aquaLight=new THREE.PointLight(0x45c4ff,1.0,28);aquaLight.position.copy(gW(12,26,2.6));scene.add(aquaLight);
  const fcol=[0xff8c00,0xffd700,0x00bfff,0xff69b4,0x7fff00,0xff4500,0x00fa9a,0xffd700,0xff8c00];
  const fishYaw=Math.atan2(gDir.z,-gDir.x);
  for(let i=0;i<9;i++){const g=new THREE.Group(),c=new THREE.Mesh(new THREE.ConeGeometry(.16,.5,5),new THREE.MeshBasicMaterial({color:fcol[i]}));c.rotation.z=-Math.PI/2;g.add(c);scene.add(g);fishes.push({g,ph:i*.9,yc:1+(i%3)*1.05,zc:28.4+(i%2)*.6,yaw:fishYaw})}
  // balanced 3-point studio lighting (warm key overheads + cool side architectural rim fill)
  [[-12,9,0xfff0d4,.62],[2,11,0xfff6e5,.78],[15,10,0xdbe9f8,.52]].forEach(([x,z,col,iv])=>{const l=new THREE.PointLight(col,iv,46);l.position.copy(gW(x,z,8.7));scene.add(l);put(new THREE.CylinderGeometry(.5,.62,.2,12),new THREE.MeshBasicMaterial({color:0xfff6dd}),x,9.9,z)});
  [-16,-8,0,8,16].forEach((x,k)=>{const q=put(new THREE.CylinderGeometry(.2,.28,.6,10),darkM,x,8.75,4+k%2*14);q.rotation.order="YXZ";q.rotation.x=.7});
  // architectural finish: machined pads, dark skirting, fluted walnut accent slats, pilasters, aquarium bezel & studio ceiling light coffers
  {const pads=[],trim=[],glow=[],box=(L,w,h,d,x,y,z,c)=>L.push({g:GEO.box,m:mat(x,y,z,0,w,h,d),c});
   const pg=new THREE.CircleGeometry(2.85,48).rotateX(-Math.PI/2);
   for(const [x,z] of SPOTS)pads.push({g:pg,m:new THREE.Matrix4().makeTranslation(x,.014,z),c:0xffffff});
   const SK=0x1e242b,JN=0x39424d,WD=0x7a5436,AQ=0x1a2026;
   for(const s of [-1,1]){box(trim,.05,.22,29.5,s*22.725,.11,15,SK);box(trim,15.75,.22,.05,s*14.875,.11,.275,SK);
     for(let z=3;z<29;z+=4)box(trim,.03,9.8,.22,s*22.735,5.1,z,JN);
     box(glow,.05,.05,29.5,s*22.72,9.9,15,0xffffff)}
   box(trim,45.5,.22,.05,0,.11,29.725,SK);
   for(let x=-21;x<=21;x+=4)box(trim,.22,9.8,.03,x,5.1,29.735,JN);
   for(let x=-21.6;x<=-4.2;x+=.46)box(trim,.14,9.2,.03,x,4.9,29.735,WD);
   box(trim,18.2,.22,.08,12,4.55,27.82,AQ);box(trim,18.2,.24,.08,12,.12,27.82,AQ);
   for(const x of [3,9,15,21])box(trim,.16,4.5,.08,x,2.3,27.82,AQ);
   box(glow,45.5,.05,.05,0,9.9,29.72,0xffffff);
   for(const x of [-12,-4,4,12])box(glow,1.1,.04,24,x,9.96,15,0xffffff);
   put(merge(pads),new THREE.MeshPhongMaterial({map:garagePadTex(),shininess:120,specular:0x66727c}),0,0,0);pg.dispose();
   put(merge(trim),new THREE.MeshLambertMaterial({vertexColors:true}),0,0,0);
   put(merge(glow),new THREE.MeshBasicMaterial({color:0xfff5e4}),0,0,0)}
  selRing=new THREE.Mesh(new THREE.RingGeometry(2.74,2.98,64),new THREE.MeshBasicMaterial({color:0xf2b33d,transparent:true,opacity:.88,side:THREE.DoubleSide}));
  selRing.rotation.x=-Math.PI/2;scene.add(selRing);
  selSpot=new THREE.SpotLight(0xfff1d6,1.35,24,.48,.65);scene.add(selSpot);scene.add(selSpot.target);
  SPOTS.forEach((s,i)=>{const hit=new THREE.Mesh(B(3.4,2.4,5.6),new THREE.MeshBasicMaterial({visible:false}));hit.position.copy(gW(s[0],s[1],1.1));hit.rotation.y=gYaw+Math.PI+s[2];hit.userData.slot=i;scene.add(hit);pickers.push(hit)});
  // palms around the house, collision for the whole building and the pool
  const hPalms=[];
  [[-28,-4],[-40,-4],[28,-6],[-30,26]].forEach(([x,z])=>{const p=gW(x,z);palm(p.x,p.z,gY,1.1,hPalms)});
  if(hPalms.length){const pm=new THREE.Mesh(merge(hPalms),new THREE.MeshLambertMaterial({vertexColors:true}));pm.castShadow=true;pm.receiveShadow=true;scene.add(pm)}
  const c=gW(0,15);HOUSE_BOX=addBox(c.x,c.z,23.6,15.6,gYaw);
  const pl=gW(-34,12);addBox(pl.x,pl.z,9,4.5,gYaw);
}

/* ================================================================ DEALERSHIP (outside) + SHOWROOM (hidden below the island) */
const DEALER_MARK={x:722,z:54};
// the strip between the road and the Gallery's forecourt, in line with its doors, that a car turns in across
const galleryWayIn=(x,z)=>Math.abs(x-DEALER.x)<10&&z>DEALER.z-46&&z<DEALER.z-36;
const SHOW=new V3(0,-300,0);
let podium;
function buildDealer(){
  const y=meshH(DEALER.x,DEALER.z);
  // Bake recessed display bays into one facade map for the three street-facing blank walls.
  const facade=document.createElement("canvas");facade.width=512;facade.height=128;
  const ctx=facade.getContext("2d");
  ctx.fillStyle="#edc69a";ctx.fillRect(0,0,512,128);
  ctx.fillStyle="#b5afa4";ctx.fillRect(0,14,512,2);ctx.fillRect(0,110,512,18);
  const glazing=ctx.createLinearGradient(0,34,0,89);
  glazing.addColorStop(0,"#819698");glazing.addColorStop(.56,"#566d70");glazing.addColorStop(1,"#384f53");
  for(let bay=0;bay<6;bay++){
    const left=12+bay*82;
    ctx.fillStyle="#b5afa4";ctx.fillRect(left-2,32,72,61);
    ctx.fillStyle="#303e3f";ctx.fillRect(left,34,68,55);
    ctx.fillStyle=glazing;ctx.fillRect(left+3,37,30,49);ctx.fillRect(left+35,37,30,49);
    ctx.fillStyle="#c9c3b8";ctx.fillRect(left-3,89,74,3);
  }
  const facadeMap=new THREE.CanvasTexture(facade);facadeMap.encoding=THREE.sRGBEncoding;
  facadeMap.anisotropy=4;
  const wallM=new THREE.MeshLambertMaterial({map:facadeMap});
  const walls=new THREE.BoxGeometry(40,11,40),uv=walls.attributes.uv,normals=walls.attributes.normal;
  // The roof, underside and signed entrance sample a plain patch of plaster.
  for(let i=0;i<uv.count;i++)if(Math.abs(normals.getY(i))>.5||normals.getZ(i)<-.5)uv.setXY(i,.5,.95);
  const add=(g,m,x,yy,z)=>{const q=new THREE.Mesh(g,m);q.position.set(x,yy,z);q.castShadow=true;q.receiveShadow=true;scene.add(q);return q};
  add(walls,wallM,DEALER.x,y+5.5,DEALER.z);
  // Illuminated architectural glass curtain wall with reflective mullions & cantilevered entrance canopy
  const gc=document.createElement("canvas");gc.width=512;gc.height=256;
  {const gx=gc.getContext("2d"),bg=gx.createLinearGradient(0,0,0,256);
   bg.addColorStop(0,"#7da3b8");bg.addColorStop(.38,"#446273");bg.addColorStop(.68,"#2b3d48");bg.addColorStop(1,"#3a3836");
   gx.fillStyle=bg;gx.fillRect(0,0,512,256);
   for(let i=0;i<6;i++){const lg=gx.createRadialGradient(48+i*84,48,4,48+i*84,48,54);lg.addColorStop(0,"rgba(255,232,196,.48)");lg.addColorStop(1,"rgba(255,232,196,0)");gx.fillStyle=lg;gx.fillRect(i*84,0,96,120)}
   gx.fillStyle="rgba(218,236,248,.16)";gx.beginPath();gx.moveTo(0,0);gx.lineTo(190,0);gx.lineTo(75,256);gx.lineTo(0,256);gx.fill();
   gx.fillStyle="rgba(218,236,248,.1)";gx.beginPath();gx.moveTo(270,0);gx.lineTo(350,0);gx.lineTo(240,256);gx.lineTo(160,256);gx.fill();
   gx.fillStyle="#aeb6bc";for(let i=0;i<=8;i++)gx.fillRect(i*64-2,0,4,256);
   gx.fillRect(0,0,512,7);gx.fillRect(0,84,512,4);gx.fillRect(0,248,512,8);
   gx.fillStyle="#222a30";gx.fillRect(216,112,80,144);gx.fillStyle="#5f8296";gx.fillRect(222,118,32,130);gx.fillRect(258,118,32,130);
   gx.fillStyle="#d9b46c";gx.fillRect(250,174,3,22);gx.fillRect(259,174,3,22)}
  const glassMap=new THREE.CanvasTexture(gc);glassMap.encoding=THREE.sRGBEncoding;glassMap.anisotropy=4;
  const showGlassM=envMat(new THREE.MeshStandardMaterial({map:glassMap,roughness:.14,metalness:.55,envMap:carEnvTex(),envMapIntensity:1.05}));
  add(new THREE.BoxGeometry(34,7.5,.4),showGlassM,DEALER.x,y+4,DEALER.z-20.1);
  const mulM=new THREE.MeshLambertMaterial({color:0x22282f});
  for(let dx=-15;dx<=15;dx+=5)add(new THREE.BoxGeometry(.16,7.5,.48),mulM,DEALER.x+dx,y+4,DEALER.z-20.12);
  add(new THREE.BoxGeometry(35,.32,2.8),new THREE.MeshLambertMaterial({color:0x2b3238}),DEALER.x,y+7.85,DEALER.z-21.4);
  // the forecourt: paving grounded into the terrain slope, registered in QUAY.floors for foot contact,
  // with flush painted display bays either side of the way in to the doors
  add(new THREE.BoxGeometry(46,.48,16),new THREE.MeshLambertMaterial({color:0x9c988f}),DEALER.x,y+.04,DEALER.z-28);
  QUAY.floors.push({x:DEALER.x,z:DEALER.z-28,hx:23,hz:8,top:y+.28});
  const bayM=new THREE.MeshLambertMaterial({color:0xe9e6df});
  for(const dx of[-21,-16,-11,-6,6,11,16,21])add(new THREE.BoxGeometry(.14,.006,6),bayM,DEALER.x+dx,y+.283,DEALER.z-23.4);
  // (the board is 15 m by 3.4 m: the picture keeps that shape, so the lettering isn't squeezed sideways)
  const c=document.createElement("canvas");c.width=424;c.height=96;const x=c.getContext("2d");
  x.fillStyle="#144644";x.fillRect(0,0,424,96);x.fillStyle="#d8a852";x.fillRect(20,82,384,4);x.fillStyle="#f6f4ef";x.font="700 50px Arial";x.textAlign="center";x.textBaseline="middle";x.fillText("AUTO GALLERY",212,46,384);
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(15,3.4),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c)}));
  sign.position.set(DEALER.x,y+9.3,DEALER.z-20.35);sign.rotation.y=Math.PI;scene.add(sign);
  addBox(DEALER.x,DEALER.z,20.2,20.2,0);
  // circular automotive gallery showroom: ribbed acoustic walls, honed basalt floor, studio oculus ring & tiered turntable
  const S=SHOW;
  const dwc=document.createElement("canvas");dwc.width=1024;dwc.height=256;{const gx=dwc.getContext("2d");
    const bg=gx.createLinearGradient(0,0,0,256);bg.addColorStop(0,"#14181e");bg.addColorStop(.55,"#242b33");bg.addColorStop(1,"#11151a");
    gx.fillStyle=bg;gx.fillRect(0,0,1024,256);
    for(let i=0;i<1024;i+=16){gx.fillStyle="rgba(0,0,0,.28)";gx.fillRect(i,0,4,256);gx.fillStyle="rgba(255,255,255,.04)";gx.fillRect(i+4,0,2,256)}
    gx.fillStyle="#f2b33d";gx.fillRect(0,226,1024,3);gx.fillStyle="rgba(255,244,224,.75)";gx.fillRect(0,22,1024,6)}
  const dwTex=new THREE.CanvasTexture(dwc);dwTex.encoding=THREE.sRGBEncoding;dwTex.wrapS=THREE.RepeatWrapping;dwTex.repeat.set(3,1);
  const dfc=document.createElement("canvas");dfc.width=dfc.height=512;{const gx=dfc.getContext("2d");
    const rg=gx.createRadialGradient(256,256,48,256,256,256);rg.addColorStop(0,"#222830");rg.addColorStop(.6,"#171c22");rg.addColorStop(1,"#0e1217");
    gx.fillStyle=rg;gx.fillRect(0,0,512,512);
    gx.strokeStyle="rgba(255,255,255,.06)";gx.lineWidth=1.5;for(const r of [90,145,200,245]){gx.beginPath();gx.arc(256,256,r,0,TAU);gx.stroke()}
    for(let i=0;i<16;i++){const a=i/16*TAU;gx.beginPath();gx.moveTo(256+Math.cos(a)*88,256+Math.sin(a)*88);gx.lineTo(256+Math.cos(a)*256,256+Math.sin(a)*256);gx.stroke()}}
  const dfTex=new THREE.CanvasTexture(dfc);dfTex.encoding=THREE.sRGBEncoding;
  const fl=new THREE.Mesh(new THREE.CircleGeometry(22,64).rotateX(-Math.PI/2),new THREE.MeshPhongMaterial({map:dfTex,shininess:170,specular:0x667380}));fl.position.copy(S);fl.receiveShadow=true;scene.add(fl);
  const wl=new THREE.Mesh(new THREE.CylinderGeometry(22,22,14,64,1,true),new THREE.MeshLambertMaterial({map:dwTex,side:THREE.BackSide}));wl.position.set(S.x,S.y+7,S.z);scene.add(wl);
  const cl=new THREE.Mesh(new THREE.CircleGeometry(22,48).rotateX(Math.PI/2),new THREE.MeshLambertMaterial({color:0x1b2026}));cl.position.set(S.x,S.y+14,S.z);scene.add(cl);
  const oculus=new THREE.Mesh(new THREE.RingGeometry(5.2,6.4,64).rotateX(Math.PI/2),new THREE.MeshBasicMaterial({color:0xfff6e5}));oculus.position.set(S.x,S.y+13.85,S.z);scene.add(oculus);
  podium=new THREE.Group();podium.position.copy(S);scene.add(podium);
  const pdBase=new THREE.Mesh(new THREE.CylinderGeometry(5.1,5.4,.14,64),new THREE.MeshPhongMaterial({color:0x161a20,shininess:110}));pdBase.position.y=.07;pdBase.receiveShadow=true;podium.add(pdBase);
  const pd=new THREE.Mesh(new THREE.CylinderGeometry(4.65,4.85,.28,64),new THREE.MeshPhongMaterial({map:garagePadTex(),shininess:150,specular:0x76828e}));pd.position.y=.16;pd.receiveShadow=true;podium.add(pd);
  const rg=new THREE.Mesh(new THREE.TorusGeometry(4.75,.045,8,64),new THREE.MeshBasicMaterial({color:0xf2b33d}));rg.rotation.x=Math.PI/2;rg.position.y=.305;podium.add(rg);
  const l1=new THREE.PointLight(0xfff3de,1.15,48);l1.position.set(S.x+6,S.y+9.5,S.z+6);scene.add(l1);
  const l2=new THREE.PointLight(0xcfe0f8,.72,48);l2.position.set(S.x-7.5,S.y+7,S.z-5.5);scene.add(l2);
  const l3=new THREE.PointLight(0xffe8c2,.45,40);l3.position.set(S.x,S.y+12.5,S.z);scene.add(l3);
}

/* ================================================================ MARKERS (rings on the ground, light beams for events) */
const beamGeo=new THREE.CylinderGeometry(2.2,2.2,70,16,1,true),ringGeo=new THREE.RingGeometry(3.6,4.3,40).rotateX(-Math.PI/2);
function marker(x,z,beam,color,beamHeight=70){
  const y=surfH(x,z)+.2,g=new THREE.Group();
  const r=new THREE.Mesh(ringGeo,new THREE.MeshBasicMaterial({color:color||0xffffff,transparent:true,opacity:.8,depthWrite:false}));r.position.set(x,y,z);g.add(r);
  if(beam){const m=new THREE.MeshBasicMaterial({color:color||0xffe2a0,transparent:true,opacity:.2,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide});
    const b=new THREE.Mesh(beamGeo,m);b.scale.y=beamHeight/70;b.position.set(x,y+beamHeight/2,z);g.add(b)}
  scene.add(g);return g;
}

/* ================================================================ VEGETATION (instanced)
   Aleppo pines with leaning trunks and umbrella crowns, olive and almond
   trees, garrigue shrubs, limestone boulders and dry roadside grass. Each kind
   is one instanced mesh per 640 m tile, shown only within its useful range. */
const VTL=new Map(),GTL=new Map(),GT=128;
const VT=640;
function vtl(x,z){const i=Math.floor(x/VT),j=Math.floor(z/VT),k=i+","+j;let t=VTL.get(k);if(!t)VTL.set(k,t={cx:(i+.5)*VT,cz:(j+.5)*VT,L:{},M:[]});return t}
function gtl(x,z){const i=Math.floor(x/GT),j=Math.floor(z/GT),k=i+","+j;let t=GTL.get(k);if(!t)GTL.set(k,t={cx:(i+.5)*GT,cz:(j+.5)*GT,L:{},M:[]});return t}
const STL=new Map(),ST=160;
function stl(x,z){const i=Math.floor(x/ST),j=Math.floor(z/ST),k=i+","+j;let t=STL.get(k);if(!t)STL.set(k,t={cx:(i+.5)*ST,cz:(j+.5)*ST,L:{},M:[]});return t}
function vput(layer,x,y,z,ry,sx,sy,sz,col,rx=0,rz=0){const t=layer==="grass"?gtl(x,z):vtl(x,z);(t.L[layer]||(t.L[layer]=[])).push(x,y,z,ry,sx,sy,sz,col,rx,rz);
  if(layer!=="grass"&&!(isTouch&&layer==="shrub")){const u=stl(x,z);(u.L[layer]||(u.L[layer]=[])).push(x,y,z,ry,sx,sy,sz,col,rx,rz)}}

// a lumpy rock or foliage clump: displaced by a hash of each corner, so shared corners move together
function lumpGeo(base,seed,amt,squash,soft){
  const g=base,p=g.attributes.position;
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),k=Math.round(x*97)+Math.round(y*89)*7+Math.round(z*83)*13,f=1+(rnd(k,seed)-.5)*amt;p.setXYZ(i,x*f,y*f*(squash||1),z*f)}
  g.computeVertexNormals();
  // foliage: rounded normals (pointing out and a little up) read as soft leafy masses instead of facets
  if(soft){const n=g.attributes.normal,v=new V3();for(let i=0;i<p.count;i++){v.set(p.getX(i),p.getY(i)+.45,p.getZ(i)).normalize();n.setXYZ(i,v.x,v.y,v.z)}}
  return g;
}
const VGEO={
  trunk:new THREE.CylinderGeometry(.55,1,1,5,1,true).translate(0,.5,0),
  crown:lumpGeo(new THREE.OctahedronGeometry(1,1),3,.38,1,true),
  crownFar:lumpGeo(new THREE.IcosahedronGeometry(1,0),3,.3,1,true),
  shrub:lumpGeo(new THREE.IcosahedronGeometry(1,0),7,.5,1,true).translate(0,.25,0),
  rock:lumpGeo(new THREE.DodecahedronGeometry(1,0),11,.45,1),
  grass:(()=>{const a=new THREE.PlaneGeometry(1,1).translate(0,.5,0),b=a.clone().rotateY(Math.PI/2),c=a.clone().rotateY(Math.PI/4);
    const g=new THREE.BufferGeometry();const P=[],U=[],N=[],I=[];let o=0;
    for(const q of [a,b,c])for(const flip of [false,true]){P.push(...q.attributes.position.array);U.push(...q.attributes.uv.array);for(let i=0;i<q.attributes.position.count;i++)N.push(0,1,0);
      const ix=Array.from(q.index.array,v=>v+o);if(flip)for(let i=0;i<ix.length;i+=3){const t=ix[i+1];ix[i+1]=ix[i+2];ix[i+2]=t}I.push(...ix);o+=q.attributes.position.count}
    g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));g.setAttribute("normal",new THREE.Float32BufferAttribute(N,3));g.setIndex(I);return g})()
};
const PINE_C=[0x34472a,0x3d5230,0x2e4026,0x445a33],OLIVE_C=[0x7b8659,0x6c7a4d,0x8a9468],ALMOND_C=[0x6f8a45,0x7c9550,0x66803f];
const SHRUB_C=[0x4a5a30,0x56633a,0x5f6a44,0x6d7458,0x857e52,0x3f5030];

function vegPine(x,z,y,s){
  const H=(5.8+rnd(x,z+1)*3.8)*s,lean=.04+rnd(z,x)*.15,la=rnd(x+3,z)*TAU,lx=Math.sin(la)*lean,lz=Math.cos(la)*lean,tr=.26*s+.12;
  const R=(2.2+rnd(x,z+5)*1.4)*s;
  if(nearUtilityWire(x,z,Math.max(4,R*1.5+lean*H*.8)))return;
  vput("trunk",x,y-.4,z,0,tr,H*.8,tr,0x5c4532,lz,-lx);
  // one rounded mass with smaller lobes around and above it: the irregular dome of an Aleppo pine
  const tx=x+lx*H*.8,tz=z+lz*H*.8,ty=y-.4+H*.8;
  vput("crown",tx,ty,tz,rnd(x,9)*TAU,R*.85,R*.66,R*.85,PINE_C[Math.floor(rnd(x,z+2)*4)]);
  const n=2+Math.floor(rnd(z,x+7)*3);
  for(let k=0;k<n;k++){const a=k*2.4+rnd(k,x)*1.5,d=R*(.45+rnd(k,z)*.35),sc=R*(.5+rnd(k,1)*.18);
    vput("crown",tx+Math.sin(a)*d,ty+(rnd(k,x+z)-.25)*R*.5,tz+Math.cos(a)*d,rnd(k,9)*TAU,sc,sc*(.72+rnd(k,2)*.15),sc,PINE_C[(k+Math.floor(rnd(x,k)*4))%4])}
  addCircle(x+lx,z+lz,Math.max(.55,.5*s+.2));
}
function vegOlive(x,z,y,s){
  const H=(1.7+rnd(x,z)*.8)*s,la=rnd(x+1,z)*TAU,lean=.1+rnd(z,x)*.15,lx=Math.sin(la)*lean,lz=Math.cos(la)*lean;
  const tx=x+lx*H,tz=z+lz*H,R=(1.8+rnd(x,z+3)*.9)*s;
  if(nearUtilityWire(x,z,Math.max(4,R*1.12+lean*H)))return;
  vput("trunk",x,y-.3,z,0,.3*s,H+.6,.3*s,0x5d5141,lz,-lx);
  for(let k=0;k<3;k++){const a=k*2.1+la,d=R*.35;vput("crown",tx+Math.sin(a)*d,y+H+.4+rnd(k,x)*.5,tz+Math.cos(a)*d,a,R*(.62+rnd(k,z)*.15),R*(.46+rnd(k,1)*.1),R*(.62+rnd(k,2)*.15),OLIVE_C[(k+Math.floor(rnd(z,k)*3))%3])}
  addCircle(x+lx,z+lz,Math.max(.55,.45*s));
}
function vegAlmond(x,z,y,s){
  const H=1.5*s;vput("trunk",x,y-.3,z,rnd(x,z)*3,.2*s,H+.5,.2*s,0x4f3d30);
  const R=(1.5+rnd(x,z+2)*.5)*s;
  vput("crown",x,y+H+.6,z,rnd(z,x)*TAU,R,R*.62,R,ALMOND_C[Math.floor(rnd(x,z+9)*3)]);
  vput("crown",x+.4*s,y+H+1.0,z-.3*s,rnd(x,z)*TAU,R*.7,R*.5,R*.7,ALMOND_C[(Math.floor(rnd(x,z+9)*3)+1)%3]);
  addCircle(x,z,.38);
}
function vegShrub(x,z,y,s,c){vput("shrub",x,y-.1*s,z,rnd(x,z)*TAU,s*(.8+rnd(z,x)*.5),s*(.45+rnd(x,z+1)*.35),s*(.8+rnd(x+1,z)*.5),c)}
function vegRock(x,z,y,s){vput("rock",x,y+s*.15,z,rnd(x,z)*TAU,s*1.3,s*.75,s,rnd(z,x)>.5?0xa79f8d:0x958e80,rnd(x,1)*.4,rnd(z,1)*.4);addCircle(x,z,s*1.05)}

const crownCam={value:new V3()},crownCar={value:new V3()};
function crownDither(shader){
  shader.uniforms.uCamPos=crownCam;shader.uniforms.uCarPos=crownCar;
  shader.vertexShader="varying vec3 vCrownWorld;\n"+shader.vertexShader.replace("#include <project_vertex>",`
    #include <project_vertex>
    vec4 crownWorld = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      crownWorld = instanceMatrix * crownWorld;
    #endif
    vCrownWorld = (modelMatrix * crownWorld).xyz;
  `);
  shader.fragmentShader=`
    uniform vec3 uCamPos, uCarPos;
    varying vec3 vCrownWorld;
    float crownBayer2(vec2 p) {
      return 2.0 * mod(p.x + p.y, 2.0) + p.y;
    }
  `+shader.fragmentShader.replace("#include <clipping_planes_fragment>",`
    #include <clipping_planes_fragment>
    vec3 sight = uCarPos - uCamPos;
    float sight2 = dot(sight, sight);
    if (sight2 > 0.01) {
      vec3 fromEye = vCrownWorld - uCamPos;
      float along = dot(fromEye, sight) / sight2;
      if (along > 0.0 && along < 1.0) {
        vec3 across = fromEye - along * sight;
        float fade = (1.0 - smoothstep(1.0, 4.0, dot(across, across))) * 0.75;
        if (fade > 0.0) {
          vec2 pixel = mod(floor(gl_FragCoord.xy), 4.0);
          float bayer = 4.0 * crownBayer2(mod(pixel, 2.0)) + crownBayer2(floor(pixel / 2.0));
          if ((bayer + 0.5) / 16.0 < fade) discard;
        }
      }
    }
  `);
}

function grassTex(){
  const c=document.createElement("canvas");c.width=c.height=128;const x=c.getContext("2d");
  for(let i=0;i<46;i++){const bx=6+Math.random()*116,h=50+Math.random()*74,bend=(Math.random()-.5)*34,v=165+Math.random()*90|0;
    x.strokeStyle=`rgb(${v},${v},${Math.max(0,v-18)})`;x.lineWidth=1.3+Math.random()*2.2;x.lineCap="round";
    x.beginPath();x.moveTo(bx,128);x.quadraticCurveTo(bx+bend*.3,128-h*.6,bx+bend,128-h);x.stroke();
    if(Math.random()<.25){x.fillStyle=`rgb(${v+10},${v},${v-30})`;x.beginPath();x.ellipse(bx+bend,128-h,2,5,0,0,TAU);x.fill()}}
  const t=new THREE.CanvasTexture(c);return t;
}
const grassT={value:0};
// bushes and grass the car drives into are flattened (crushed), not driven through
const CRUSH=new Map(),CRC=4,crushM4=new THREE.Matrix4(),crushP=new V3(),crushQ=new THREE.Quaternion(),crushS=new V3();
function crushAdd(m,i,x,z,r,grass,shadow=false){const k=Math.floor(x/CRC)+","+Math.floor(z/CRC);let a=CRUSH.get(k);if(!a)CRUSH.set(k,a=[]);a.push({m,i,x,z,r,grass,shadow:!!shadow,done:false})}
let brushT=0;
function updateCrush(dt){
  brushT-=dt;const sp=Math.hypot(P.vx,P.vz);if(sp<1.5)return;
  const cx=Math.floor(P.x/CRC),cz=Math.floor(P.z/CRC),fx=Math.sin(P.h),fz=Math.cos(P.h),touched=new Map();let bushes=0;
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const a=CRUSH.get((cx+i)+","+(cz+j));if(!a)continue;
    for(const c of a){if(c.done)continue;
      // distance to the car's footprint (a 4.6 m by 2 m box)
      const dx=c.x-P.x,dz=c.z-P.z,al=dx*fx+dz*fz,ac=dx*-fz+dz*fx;
      if(Math.abs(al)>2.3+c.r||Math.abs(ac)>1+c.r)continue;
      c.done=true;c.m.getMatrixAt(c.i,crushM4);crushM4.decompose(crushP,crushQ,crushS);
      crushS.set(crushS.x*1.15,crushS.y*(c.grass?.12:.16),crushS.z*1.15);crushP.y-=c.grass?.02:.08;crushM4.compose(crushP,crushQ,crushS);c.m.setMatrixAt(c.i,crushM4);
      const r=touched.get(c.m)||[1e9,-1];touched.set(c.m,[Math.min(r[0],c.i),Math.max(r[1],c.i)]);if(!c.grass&&!c.shadow)bushes++}}
  for(const [m,[lo,hi]] of touched){m.instanceMatrix.updateRange.offset=lo*16;m.instanceMatrix.updateRange.count=(hi-lo+1)*16;m.instanceMatrix.needsUpdate=true}
  if(bushes){P.vx*=Math.pow(.97,bushes);P.vz*=Math.pow(.97,bushes);if(brushT<=0){brushT=.18;playBrush(Math.min(1,sp/20))}}
}
function buildVegetation(){
  // garrigue shrubs, boulders and almond orchards on the red earth
  const st=isTouch?9:6;
  for(let gx=-1340;gx<1340;gx+=st)for(let gz=-1340;gz<1340;gz+=st){
    const x=gx+(rnd(gx,gz+.5)-.5)*st,z=gz+(rnd(gz,gx+.5)-.5)*st,h=meshH(x,z);if(h<2.6||inTown(x,z)||inPark(x,z,2))continue;
    if(Math.hypot(x-HOUSE.x-15,z-HOUSE.z)<44||Math.hypot(x-DEALER.x,z-DEALER.z)<42)continue;
    const r=rnd(x*.71,z*.29),n=vegN(x,z),p=n>.55?.14:n>-.15?.34:.07;if(r>p)continue;if(junctionAt(x,z))continue;
    const nr=nearestRoad(x,z,12);if(nr&&nr.d<nr.e.half+2.4)continue;
    const sl=Math.abs(meshH(x+2,z)-meshH(x-2,z))+Math.abs(meshH(x,z+2)-meshH(x,z-2));
    if(sl>2.6&&r<.06){vegRock(x,z,h,.6+rnd(x,3)*1.4);continue}
    vegShrub(x,z,h,.55+rnd(x,z+4)*.9*(n>-.15?1.2:.8),SHRUB_C[Math.floor(rnd(z,x+6)*SHRUB_C.length)]);
  }
  const ost=isTouch?10:8;
  for(let gx=-1300;gx<1300;gx+=ost)for(let gz=-1300;gz<1300;gz+=ost){
    const f=fbm(gx*.011,gz*.011);if(f<.62||vegN(gx,gz)>-.05)continue;
    const x=gx+(rnd(gx,3)-.5)*.8,z=gz+(rnd(gz,3)-.5)*.8,h=meshH(x,z);if(h<4||inTown(x,z)||inPark(x,z,2)||rnd(x,z)>.82)continue;
    const nr=nearestRoad(x,z,14);if(nr&&nr.d<nr.e.half+4)continue;
    if(Math.abs(meshH(x+3,z)-meshH(x-3,z))+Math.abs(meshH(x,z+3)-meshH(x,z-3))>2)continue;
    if(Math.hypot(x-HOUSE.x-15,z-HOUSE.z)<60||Math.hypot(x-DEALER.x,z-DEALER.z)<50)continue;
    vegAlmond(x,z,h,.85+rnd(x,z)*.3);
  }
  // dry grass along the verges and in clumps near the roads
  const gs=isTouch?2.6:1.5,GC=[0xc9b26c,0xb9a862,0xa3a05a,0xd6c690,0x8f9150];
  for(const e of EDGES){if(e.type==="drive"||e.type==="town")continue;
    for(let s=4,k=0;s<e.len-4;s+=gs,k++){if(!edgeFree(e,s,3))continue;const p=edgePos(e,s),rx=-p.dz,rz=p.dx;
      for(const sg of [-1,1]){const rr=rnd(s*3.1+sg,e.len);if(rr>.8)continue;
        const off=e.half+1.3+Math.pow(rnd(s,sg*7+e.len),1.6)*7,jx=(rnd(s,sg)-.5)*gs,x=p.x+rx*off*sg+p.dx*jx,z=p.z+rz*off*sg+p.dz*jx,h=meshH(x,z);
        if(h<2.4||junctionAt(x,z)||inPark(x,z,1))continue;const nr=nearestRoad(x,z,10);if(nr&&nr.d<nr.e.half+1.2)continue;
        const sz=.55+rnd(x,z)*.6;vput("grass",x,h-.05,z,rnd(z,x)*TAU,sz*1.3,sz,sz*1.3,GC[Math.floor(rnd(x+1,z)*GC.length)])}
      if(k%5===0&&rnd(s,e.len+3)<.5){const sg=rnd(s,2)<.5?-1:1,off=e.half+6+rnd(s,4)*24,cx=p.x+rx*off*sg,cz=p.z+rz*off*sg;
        for(let q=0;q<7;q++){const x=cx+(rnd(q,s)-.5)*7,z=cz+(rnd(s,q)-.5)*7,h=meshH(x,z);if(h<2.6||inPark(x,z,1))continue;const nr=nearestRoad(x,z,10);if(nr&&nr.d<nr.e.half+1)continue;
          const sz=.5+rnd(x,z)*.55;vput("grass",x,h-.05,z,rnd(z,x)*TAU,sz*1.3,sz,sz*1.3,GC[Math.floor(rnd(x+1,z)*GC.length)])}}
    }
  }
  // materials and instanced meshes
  const lam=()=>new THREE.MeshLambertMaterial();
  const crownM=lam(),M={trunk:lam(),crown:crownM,crownFar:crownM,shrub:lam(),rock:lam(),
    grass:new THREE.MeshLambertMaterial({map:grassTex(),alphaTest:.5})};
  crownM.onBeforeCompile=crownDither;
  M.grass.onBeforeCompile=sh=>{sh.uniforms.gT=grassT;
    sh.vertexShader="uniform float gT;\n"+sh.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n#ifdef USE_INSTANCING\nfloat ph=instanceMatrix[3].x*.21+instanceMatrix[3].z*.17;transformed.x+=sin(gT*1.9+ph)*.09*position.y;transformed.z+=cos(gT*1.5+ph)*.06*position.y;\n#endif")};
  // the visible vegetation casts no shadow itself; small shadow-only copies near the car do
  const shadowOnly=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false});
  shadowOnly.onBeforeCompile=sh=>{sh.vertexShader=sh.vertexShader.replace("#include <project_vertex>","#include <project_vertex>\ngl_Position=vec4(0.,0.,2.,1.);")};
  const col=new THREE.Color();
  const make=(t,layer,shadow)=>{
    const a=t.L[layer];if(!a||!a.length)return;const n=a.length/10,g=VGEO[layer].clone(),m=new THREE.InstancedMesh(g,shadow?shadowOnly:M[layer],n);
    let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,z0=1e9,z1=-1e9;
    const crush=layer==="shrub"||layer==="grass";
    for(let i=0;i<n;i++){const o=i*10;m.setMatrixAt(i,mat(a[o],a[o+1],a[o+2],a[o+3],a[o+4],a[o+5],a[o+6],a[o+8],a[o+9]));m.setColorAt(i,col.setHex(a[o+7]));
      if(crush)crushAdd(m,i,a[o],a[o+2],Math.max(a[o+4],a[o+6])*(layer==="grass"?.4:.75),layer==="grass",shadow);
      x0=Math.min(x0,a[o]);x1=Math.max(x1,a[o]);y0=Math.min(y0,a[o+1]);y1=Math.max(y1,a[o+1]+a[o+5]);z0=Math.min(z0,a[o+2]);z1=Math.max(z1,a[o+2])}
    // instanced meshes are culled by their geometry's sphere, so give each one the sphere of its own tile
    g.boundingSphere=new THREE.Sphere(new V3((x0+x1)/2,(y0+y1)/2,(z0+z1)/2),Math.hypot(x1-x0,y1-y0,z1-z0)/2+8);
    m.castShadow=!!shadow;m.receiveShadow=!shadow;m.userData.layer=shadow?"shadow":layer;scene.add(m);t.M.push(m);if(layer!=="crown"||shadow)t.L[layer]=null;
  };
  for(const t of VTL.values()){const cr=t.L.crown;for(const l of ["trunk","crown","shrub","rock"])make(t,l);
    if(cr){t.L.crownFar=cr;make(t,"crownFar")}t.L.crown=t.L.crownFar=null}
  for(const t of GTL.values()){make(t,"grass");t.M.forEach(m=>m.visible=false)}
  for(const t of STL.values()){for(const l of ["trunk","crown","shrub","rock"])make(t,l,true);t.M.forEach(m=>m.visible=false)}
}
// show each layer only within its useful range of the camera
const VRANGE={trunk:1700,crown:260,crownFar:1700,rock:900,shrub:isTouch?420:650,grass:isTouch?120:200};
if(DIAG.near)Object.assign(VRANGE,{trunk:400,crownFar:400,rock:400});
let vegTick=0;
// near crowns are the rounder ones; beyond about 400 m the cheaper ones take over
function updateVegetation(dt){
  grassT.value+=dt;if(state==="DRIVE")updateCrush(dt);
  if((vegTick=(vegTick+1)%6)!==0)return;
  if(typeof cullParked==="function"&&state!=="GARAGE")cullParked();
  const cx=camera.position.x,cz=camera.position.z;
  for(const t of VTL.values()){const d=Math.hypot(t.cx-cx,t.cz-cz)-VT*.71;for(const m of t.M){const l=m.userData.layer;m.visible=l==="crownFar"?d>=VRANGE.crown&&d<VRANGE.crownFar:d<VRANGE[l]}}
  for(const t of GTL.values()){const d=Math.hypot(t.cx-cx,t.cz-cz)-GT*.71,v=d<VRANGE.grass;for(const m of t.M)m.visible=v}
  const me=activePlayer(),px=me.x,pz=me.z;for(const t of STL.values()){const v=Math.hypot(t.cx-px,t.cz-pz)-ST*.71<120;for(const m of t.M)m.visible=v}
}

/* ================================================================ SEA
   Water coloured by depth (turquoise shallows to deep blue), two drifting
   wave layers for the sun's glitter, foam along the waterline, the Sentinel Rock
   rock off the south-west coast and boats in the bays. */
const seaU={wO1:{value:new THREE.Vector2()},wO2:{value:new THREE.Vector2()}};
let foam=null,seaT=0;const BOATS=[];
function waveNormalTex(){
  const N=256,img=new ImageData(N,N),W=[];
  // 22 multi-scale directional wave harmonics (swell + finer wind ripples)
  for(let k=0;k<22;k++){const span=k<14?14:26,fx=Math.round((rnd(k,1)-.5)*span),fy=Math.round((rnd(k,2)-.5)*span)||1;const f=Math.hypot(fx,fy);W.push([fx,fy,1/Math.pow(f,1.25),rnd(k,3)*TAU])}
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){let dx=0,dy=0;
    for(const[fx,fy,a,ph]of W){const ang=TAU*(fx*x+fy*y)/N+ph,c=Math.cos(ang)*a*TAU/N;dx+=c*fx;dy+=c*fy}
    const s=24,nx=-dx*s,ny=-dy*s,l=Math.hypot(nx,ny,1),i=(y*N+x)*4;
    img.data[i]=(nx/l*.5+.5)*255;img.data[i+1]=(ny/l*.5+.5)*255;img.data[i+2]=(1/l*.5+.5)*255;img.data[i+3]=255}
  const c=document.createElement("canvas");c.width=c.height=N;c.getContext("2d").putImageData(img,0,0);
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.LinearEncoding;t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
  if(typeof renderer!=="undefined"&&renderer.capabilities)t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return t;
}
function buildSea(){
  const SZ=9000,SEG=180,g=new THREE.PlaneGeometry(SZ,SZ,SEG,SEG).rotateX(-Math.PI/2),p=g.attributes.position,col=new Float32Array(p.count*3),c=new THREE.Color();
  const sh=new THREE.Color(0x4ec8c0),mid=new THREE.Color(0x1b96b2),dp=new THREE.Color(0x0d5c8b),deep=new THREE.Color(0x093e6c);
  for(let i=0;i<p.count;i++){const d=-Hf(p.getX(i),p.getZ(i));
    if(d<4)c.copy(sh).lerp(mid,smooth(.5,4,d));else if(d<9)c.copy(mid).lerp(dp,smooth(4,9,d));else c.copy(dp).lerp(deep,smooth(9,11,d)+smooth(1200,2600,Math.hypot(p.getX(i),p.getZ(i)))*.5);
    col[i*3]=c.r;col[i*3+1]=c.g;col[i*3+2]=c.b}
  g.setAttribute("color",new THREE.BufferAttribute(col,3));
  const m=new THREE.MeshPhongMaterial({vertexColors:true,transparent:true,opacity:.87,shininess:140,specular:0xd8ecf5,normalMap:waveNormalTex(),normalScale:new THREE.Vector2(.34,.34)});
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,seaU);
    // Compute camera-snapped world-space wave UVs in the highp vertex shader so fragment
    // coordinates stay near [-2, 2] even 1.2 km east at the harbour (avoiding FP16 mosaic
    // quantization and giving perturbNormal2Arb a 196x larger dFdx(vUv)). Rotate the ripple
    // layer by an exact 3-4-5 basis (0.8, 0.6) to break up repeating diagonal wave plaid.
    s.vertexShader="uniform vec2 wO1,wO2;\nvarying vec2 vSeaUv1,vSeaUv2;\n"+s.vertexShader.replace("#include <uv_vertex>",
      "#include <uv_vertex>\n"+
      "vec2 sOff1=floor(cameraPosition.xz/46.0)*46.0;\n"+
      "vSeaUv1=vec2(position.x-sOff1.x,-(position.z-sOff1.y))/46.0+wO1;\n"+
      "mat2 sRot=mat2(0.8,0.6,-0.6,0.8);\n"+
      "vec2 sPos2=sRot*vec2(position.x,-position.z),sCam2=sRot*vec2(cameraPosition.x,-cameraPosition.z);\n"+
      "vSeaUv2=(sPos2-floor(sCam2/17.0)*17.0)/17.0+wO2;\n"+
      "vUv=vSeaUv1;");
    // Three r128 expands shader includes after onBeforeCompile. Edit the normal-map
    // chunk itself so both scrolling samples reach the compiled fragment shader.
    const waveChunk=THREE.ShaderChunk.normal_fragment_maps.replace(
      "vec3 mapN = texture2D( normalMap, vUv ).xyz * 2.0 - 1.0;",
      `vec3 swell = texture2D(normalMap, vSeaUv1).xyz * 2.0 - 1.0;
       vec3 ripple = texture2D(normalMap, vSeaUv2).xyz * 2.0 - 1.0;
       ripple.xy = mat2(0.8,-0.6,0.6,0.8) * ripple.xy;
       vec3 mapN = normalize(swell + 0.55 * ripple);`);
    s.fragmentShader="varying vec2 vSeaUv1,vSeaUv2;\n"+s.fragmentShader.replace("#include <normal_fragment_maps>",waveChunk);
  };
  m.customProgramCacheKey=()=>"sea-waves-v2";
  water=new THREE.Mesh(g,m);water.receiveShadow=true;scene.add(water);
  buildFoam();buildVedra();buildBoats();
}
// a ribbon along the waterline, found by walking out from the coast on each bearing
function waterline(a){const cx=Math.cos(a),cz=Math.sin(a);let lo=Math.max(50,coastR(cx*1000,cz*1000)-220),hi=lo+420;
  if(Hf(cx*hi,cz*hi)>.15)return null;
  for(let k=0;k<30;k++){const md=(lo+hi)/2;if(Hf(cx*md,cz*md)>.15)lo=md;else hi=md}return(lo+hi)/2}
function foamTex(){
  const c=document.createElement("canvas");c.width=512;c.height=64;const x=c.getContext("2d");
  // Keep foam bubbles off the seaward bottom rows (py >= 52) so ClampToEdgeWrapping
  // never streaks white bars across shallow water while offset.y oscillates.
  for(let i=0;i<700;i++){const px=Math.random()*512,py=2+Math.pow(Math.random(),1.6)*48,r=1+Math.random()*4.6*(1-py/56);
    x.fillStyle=`rgba(255,255,255,${.35+Math.random()*.5})`;for(const o of [-512,0,512]){x.beginPath();x.ellipse(px+o,py,r*2.2,r,0,0,TAU);x.fill()}}
  const g=x.createLinearGradient(0,0,0,56);g.addColorStop(0,"rgba(255,255,255,.55)");g.addColorStop(.28,"rgba(255,255,255,.15)");g.addColorStop(1,"rgba(255,255,255,0)");x.fillStyle=g;x.fillRect(0,0,512,56);
  // Feather both vertical texture borders cleanly to alpha=0 for safe V-clamping.
  x.globalCompositeOperation="destination-in";
  const mask=x.createLinearGradient(0,0,0,64);
  mask.addColorStop(0,"rgba(255,255,255,0)");mask.addColorStop(.03,"rgba(255,255,255,0)");mask.addColorStop(.1,"rgba(255,255,255,1)");
  mask.addColorStop(.78,"rgba(255,255,255,1)");mask.addColorStop(.92,"rgba(255,255,255,0)");mask.addColorStop(1,"rgba(255,255,255,0)");
  x.fillStyle=mask;x.fillRect(0,0,512,64);x.globalCompositeOperation="source-over";
  const t=new THREE.CanvasTexture(c);t.wrapS=THREE.RepeatWrapping;
  if(typeof renderer!=="undefined"&&renderer.capabilities)t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
  return t;
}
function buildFoam(){
  const N=1500,P=[],U=[],I=[];let prev=null,cum=0;
  for(let k=0;k<=N;k++){const a=k/N*TAU,r=waterline(a);
    if(r===null){prev=null;continue}
    const cx=Math.cos(a),cz=Math.sin(a),x=cx*r,z=cz*r;
    const step=prev?Math.hypot(x-prev[0],z-prev[1]):0;
    if(prev&&cum+step>14){
      const b0=P.length/3,uEnd=(cum+step)/14;
      P.push(cx*(r-2.5),.07,cz*(r-2.5),cx*(r+7),.07,cz*(r+7));U.push(uEnd,1,uEnd,0);
      I.push(b0-2,b0,b0-1,b0-1,b0,b0+1);
      cum=(cum+step)%14;
      P.push(cx*(r-2.5),.07,cz*(r-2.5),cx*(r+7),.07,cz*(r+7));U.push(cum/14,1,cum/14,0);
    }else{
      cum+=step;
      const base=P.length/3;
      P.push(cx*(r-2.5),.07,cz*(r-2.5),cx*(r+7),.07,cz*(r+7));U.push(cum/14,1,cum/14,0);
      if(prev)I.push(base-2,base,base-1,base-1,base,base+1);
    }
    prev=[x,z];
  }
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));
  g.setAttribute("normal",new THREE.Float32BufferAttribute(new Array(P.length).fill(0).map((v,i)=>i%3===1?1:0),3));g.setIndex(I);
  foam=new THREE.Mesh(g,new THREE.MeshLambertMaterial({map:foamTex(),transparent:true,depthWrite:false,opacity:.8,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}));
  foam.renderOrder=2;scene.add(foam);
}
// Es Vedrà: a sheer limestone islet off the south-west coast, with Es Vedranell beside it
const ISLETS=[];
function rockIslet(cx,cz,yaw,L,Wd,H,seed){
  ISLETS.push({cx,cz,yaw,L,Wd});
  const g=new THREE.PlaneGeometry(L*1.5,Wd*1.7,64,40).rotateX(-Math.PI/2),p=g.attributes.position,col=new Float32Array(p.count*3),c=new THREE.Color();
  const cs=Math.cos(yaw),sn=Math.sin(yaw);
  for(let i=0;i<p.count;i++){const lx=p.getX(i),lz=p.getZ(i),e=Math.hypot((lx-L*.08)/(L*.5),lz/(Wd*.5));
    const n=fbm(lx*.035+seed,lz*.035+seed*2);let h=e<1?H*Math.pow(1-e,.42)*(.72+.5*n):-9;
    if(e<1&&e>.82)h=Math.min(h,H*.25*(1-e)/.18+1);
    p.setXYZ(i,cx+lx*cs+lz*sn,h,cz-lx*sn+lz*cs)}
  g.computeVertexNormals();const nm=g.attributes.normal;
  for(let i=0;i<p.count;i++){const h=p.getY(i),up=nm.getY(i),n=fbm(p.getX(i)*.05,p.getZ(i)*.05);
    if(h<1.2)c.setRGB(.72,.66,.54);else if(up>.72&&h>8)c.setRGB(.36+n*.12,.40+n*.1,.22);else c.setRGB(.66+n*.12,.6+n*.1,.5+n*.08);
    c.convertSRGBToLinear();col[i*3]=c.r;col[i*3+1]=c.g;col[i*3+2]=c.b}
  g.setAttribute("color",new THREE.BufferAttribute(col,3));
  const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true}));m.receiveShadow=true;m.castShadow=true;scene.add(m);
}
function buildVedra(){
  const a=2.45,r=waterline(a)||coastR(-700,600),cx=Math.cos(a),cz=Math.sin(a);
  rockIslet(cx*(r+360),cz*(r+360),a+Math.PI/2+.25,240,120,150,3);
  rockIslet(cx*(r+250)+Math.cos(a+1.6)*190,cz*(r+250)+Math.sin(a+1.6)*190,a+Math.PI/2-.4,130,60,52,8);
}
// boats: merged into one mesh each; anchored ones bob in the bays, a few cruise offshore with a wake
// a hull's outline (bow towards -z once laid flat), as a solid of depth D; with t, only its rim t wide (a gunwale)
function hullOutline(L,Wd,P=new THREE.Shape()){
  P.moveTo(-Wd/2,-L/2);P.lineTo(Wd/2,-L/2);P.lineTo(Wd/2,L*.12);P.quadraticCurveTo(Wd*.48,L*.42,0,L/2);P.quadraticCurveTo(-Wd*.48,L*.42,-Wd/2,L*.12);P.lineTo(-Wd/2,-L/2);
  return P;
}
function hullGeo(L,Wd,D,t=0){
  const s=hullOutline(L,Wd);if(t)s.holes.push(hullOutline(L-2*t,Wd-2*t,new THREE.Path()));
  return new THREE.ExtrudeGeometry(s,{depth:D,bevelEnabled:false,curveSegments:6}).rotateX(-Math.PI/2);
}
function boatGeo(kind){
  const it=[];const B=(w,h,d,x,y,z,c)=>it.push({g:GEO.box,m:mat(x,y,z,0,w,h,d),c});
  if(kind==="sail"){
    it.push({g:hullGeo(11,3.4,1.5),m:mat(0,-.5,0),c:0xf4f4f0});
    it.push({g:hullGeo(10.4,2.9,.08),m:mat(0,1.0,0),c:0xb58e5e});
    B(2.2,.8,3.4,0,1.4,.6,0xf4f4f0);B(2.25,.22,3.0,0,1.5,.6,0x24313a);
    it.push({g:GEO.pole,m:mat(0,8,-.6,0,.9,14,.9),c:0xd8d8d8});
    const sail=new THREE.Shape();sail.moveTo(0,0);sail.lineTo(0,12.5);sail.lineTo(-4.6,0);sail.lineTo(0,0);
    const sg=new THREE.ShapeGeometry(sail);sg.rotateY(Math.PI/2);it.push({g:sg,m:mat(0,1.9,-.7),c:0xfbfbf7});
    const jib=new THREE.Shape();jib.moveTo(0,0);jib.lineTo(0,11.5);jib.lineTo(4.2,0);jib.lineTo(0,0);
    const jg=new THREE.ShapeGeometry(jib);jg.rotateY(Math.PI/2);it.push({g:jg,m:mat(0,1.9,-1.0),c:0xf1efe8});
  }else{
    it.push({g:hullGeo(17,4.6,2.2),m:mat(0,-.6,0),c:0xfafafa});
    B(4.2,.12,15,0,1.62,-.2,0x1d2c3a);
    B(3.9,1.7,8.5,0,2.4,1.4,0xf7f7f5);B(3.95,.6,8.2,0,2.6,1.4,0x1a232b);
    B(3.2,1.2,5,0,3.7,2.4,0xf4f4f2);B(3.25,.4,4.6,0,3.8,2.4,0x1a232b);
    B(3.6,.1,4.2,0,4.35,1.8,0xe8e8e6);B(.12,1.8,.12,0,5.1,3.2,0xd8d8d8);
  }
  return merge(it);
}
function buildBoats(){
  const bm=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}),geos={sail:boatGeo("sail"),yacht:boatGeo("yacht")};
  const wakeG=(()=>{const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute([0,-.1,4, 7,-.1,48, -7,-.1,48, -1.6,-.1,4.5, 1.6,-.1,4.5, 0,-.1,12],3));
    g.setAttribute("uv",new THREE.Float32BufferAttribute([.5,0,0,1,1,1,.5,0,0,0,1,0],2));g.computeVertexNormals();return g})();
  const wakeM=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.28,depthWrite:false,side:THREE.DoubleSide});
  let placed=0;
  for(let k=0;k<70&&placed<16;k++){
    const a=rnd(k,41)*TAU,r=waterline(a);if(r===null)continue;
    const d=r+60+rnd(k,42)*170,x=Math.cos(a)*d,z=Math.sin(a)*d;if(Hf(x,z)>-3)continue;
    if(BOATS.some(b=>Math.hypot(b.x-x,b.z-z)<60))continue;
    const kind=rnd(k,43)<.6?"sail":"yacht",m=new THREE.Mesh(geos[kind],bm);m.castShadow=true;scene.add(m);
    BOATS.push({m,x,z,yaw:rnd(k,44)*TAU,ph:rnd(k,45)*TAU,move:false});placed++;
  }
  for(let k=0;k<5;k++){
    const kind=k%2?"sail":"yacht",m=new THREE.Mesh(geos[kind],bm);m.castShadow=true;scene.add(m);
    const w=new THREE.Mesh(wakeG,wakeM);m.add(w);
    BOATS.push({m,a:rnd(k,51)*TAU,off:300+rnd(k,52)*200,sp:(kind==="sail"?4:8)*(k%3?1:-1),ph:rnd(k,53)*TAU,move:true,x:0,z:0,yaw:0});
  }
}
// cruising route: a loop offshore that swings wide around Es Vedrà and Es Vedranell
const VEDRA_A=2.5;
function cruisePos(a,off){const k=smooth(.5,.22,Math.abs(wrapA(a-VEDRA_A))),r=coastR(Math.cos(a)*1000,Math.sin(a)*1000)+off+k*(680-off);return[Math.cos(a)*r,Math.sin(a)*r]}
function updateSea(dt){
  seaT+=dt;if(BOAT.m&&!BOAT.on)boatPlace(0);
  seaU.wO1.value.set((seaT*.011)%1,(seaT*.006)%1);seaU.wO2.value.set(((-seaT*.008)%1+1)%1,(seaT*.013)%1);
  if(foam){foam.material.opacity=.62+.22*Math.sin(seaT*1.1);foam.material.map.offset.x=(seaT*.01)%1;foam.material.map.offset.y=Math.sin(seaT*.55)*.08}
  const cx=camera.position.x,cz=camera.position.z;
  for(const b of BOATS){
    if(b.move){const p0=cruisePos(b.a,b.off);b.a+=b.sp/Math.hypot(p0[0],p0[1])*dt;const p1=cruisePos(b.a,b.off),p2=cruisePos(b.a+.002*Math.sign(b.sp),b.off);
      b.x=p1[0];b.z=p1[1];b.yaw=Math.atan2(p2[0]-p1[0],p2[1]-p1[1])}
    const far=Math.hypot(b.x-cx,b.z-cz)>1800;b.m.visible=!far;if(far)continue;
    b.m.position.set(b.x,.15+Math.sin(seaT*.8+b.ph)*.18,b.z);
    b.m.rotation.set(Math.sin(seaT*.7+b.ph)*.02,b.yaw+Math.PI,Math.sin(seaT*.6+b.ph*1.3)*.035);
  }
}

/* ================================================================ ROADSIDE
   Dry-stone walls (pared seca) along the country lanes, steel guardrails
   wherever the road runs above a drop, wooden utility poles with sagging
   wires, red-and-white chevron boards on sharp bends and speed-limit signs.
   Built per 640 m tile into a few merged meshes. */
const RTL=new Map();
function rtl(x,z){const i=Math.floor(x/VT),j=Math.floor(z/VT),k=i+","+j;let t=RTL.get(k);if(!t)RTL.set(k,t={wall:gcol(),rail:gcol(),sign:gcol(),solid:[],wire:[],glow:[]});return t}
function gcol(){return{P:[],N:[],U:[],I:[],n:0}}
// a quad a-b-c-d (any winding); turned so its face points along `out`
function gquad(c,a,b,cc,d,out,uv){
  const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=d[0]-a[0],vy=d[1]-a[1],vz=d[2]-a[2];
  let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;
  let q=[a,b,cc,d],t=uv;
  if(nx*out[0]+ny*out[1]+nz*out[2]<0){q=[a,d,cc,b];t=[uv[0],uv[3],uv[2],uv[1]];nx=-nx;ny=-ny;nz=-nz}
  for(let k=0;k<4;k++){c.P.push(q[k][0],q[k][1],q[k][2]);c.N.push(nx,ny,nz);c.U.push(t[k][0],t[k][1])}
  c.I.push(c.n,c.n+1,c.n+2,c.n,c.n+2,c.n+3);c.n+=4;
}
function gbuild(c){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(c.P,3));g.setAttribute("normal",new THREE.Float32BufferAttribute(c.N,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(c.U,2));g.setIndex(c.I);return g}

function stoneTex(){
  const W=256,H=128,c=document.createElement("canvas");c.width=W;c.height=H;const x=c.getContext("2d");
  x.fillStyle="#4f483f";x.fillRect(0,0,W,H);
  const cols=["#b9ae99","#a99f8a","#c6bdaa","#9b917e","#b3a58b","#d0c7b4","#8f8676"];
  let y=0;while(y<H){const rh=14+Math.random()*16;let px=-20;
    while(px<W){const w=18+Math.random()*30,h=rh*(.75+Math.random()*.3);
      for(const o of [0,W,-W]){x.fillStyle=cols[Math.floor(Math.random()*cols.length)];x.beginPath();
        const cx=px+w/2+o,cy=y+rh/2,pts=7;for(let k=0;k<pts;k++){const a=k/pts*TAU,rr=.82+Math.random()*.2;x.lineTo(cx+Math.cos(a)*w/2*rr,cy+Math.sin(a)*h/2*rr)}x.closePath();x.fill();
        x.fillStyle="rgba(255,255,255,.12)";x.fillRect(cx-w*.3,cy-h*.38,w*.5,h*.16)}
      px+=w+1.5}
    y+=rh}
  const t=new THREE.CanvasTexture(c);t.wrapS=THREE.RepeatWrapping;t.anisotropy=renderer.capabilities.getMaxAnisotropy();return t;
}
// sign faces: chevron, 60, 90, 120 limits, grey back
function signAtlas(){
  const c=document.createElement("canvas");c.width=1024;c.height=512;const x=c.getContext("2d");
  const slot=(i,f)=>{x.save();x.translate((i%4)*256,Math.floor(i/4)*256);f();x.restore()};
  slot(0,()=>{x.fillStyle="#c8102e";x.fillRect(8,8,240,240);x.fillStyle="#fff";
    for(const o of [-56,30]){x.beginPath();x.moveTo(70+o,40);x.lineTo(150+o,128);x.lineTo(70+o,216);x.lineTo(110+o,216);x.lineTo(190+o,128);x.lineTo(110+o,40);x.closePath();x.fill()}
    x.strokeStyle="#fff";x.lineWidth=8;x.strokeRect(12,12,232,232)});
  for(const [i,n] of /** @type {[number, string][]} */ ([[1,"60"],[2,"90"],[3,"120"]]))slot(i,()=>{x.fillStyle="#fff";x.beginPath();x.arc(128,128,118,0,TAU);x.fill();
    x.strokeStyle="#d0102c";x.lineWidth=30;x.beginPath();x.arc(128,128,100,0,TAU);x.stroke();
    x.fillStyle="#111";x.font="bold "+(n.length>2?86:104)+"px Arial,Helvetica,sans-serif";x.textAlign="center";x.textBaseline="middle";x.fillText(n,128,134)});
  slot(4,()=>{x.fillStyle="#8b9096";x.beginPath();x.arc(128,128,118,0,TAU);x.fill()});
  slot(5,()=>{x.fillStyle="#8b9096";x.fillRect(8,8,240,240)});
  const t=new THREE.CanvasTexture(c);t.anisotropy=renderer.capabilities.getMaxAnisotropy();return t;
}
const SLOT=i=>[(i%4)/4,1-Math.floor(i/4)/2];
function signBoard(x,y,z,yaw,w,h,slot,back,mirror,backMirror){
  const t=rtl(x,z),cs=Math.cos(yaw),sn=Math.sin(yaw),ax=cs*w/2,az=-sn*w/2,nx=sn,nz=cs;
  const a=[x-ax,y,z-az],b=[x+ax,y,z+az],cc=[x+ax,y+h,z+az],d=[x-ax,y+h,z-az];
  const [u0,v1]=SLOT(slot),u1=u0+.25,v0=v1-.5,uv=mirror?[[u1,v0],[u0,v0],[u0,v1],[u1,v1]]:[[u0,v0],[u1,v0],[u1,v1],[u0,v1]];
  gquad(t.sign,a,b,cc,d,[nx,0,nz],uv);
  const off=.03,[bu0,bv1]=SLOT(back),bu1=bu0+.25,bv0=bv1-.5;
  gquad(t.sign,[a[0]-nx*off,a[1],a[2]-nz*off],[b[0]-nx*off,b[1],b[2]-nz*off],[cc[0]-nx*off,cc[1],cc[2]-nz*off],[d[0]-nx*off,d[1],d[2]-nz*off],[-nx,0,-nz],backMirror?[[bu0,bv0],[bu1,bv0],[bu1,bv1],[bu0,bv1]]:[[bu1,bv0],[bu0,bv0],[bu0,bv1],[bu1,bv1]]);
  // thin sign posts give way, so they are not solid
  t.solid.push({g:GEO.pole,m:mat(x-nx*.08,y-1.1+h/2,z-nz*.08,0,.55,2.2+h,.55),c:0x9aa0a6});
}

const clearOfPlaces=(x,z)=>!inTown(x,z)&&!inPark(x,z,4)&&Math.hypot(x-HOUSE.x-15,z-HOUSE.z)>70&&Math.hypot(x-DEALER.x,z-DEALER.z)>60;
const utilityPoles=[],utilityWires=[];
function planUtilityLines(){
  for(const e of EDGES)if(e.type==="country"&&e.len>120){
    let prev=null;
    for(let s=14;s<e.len-14;s+=42){
      if(!edgeFree(e,s,8)){prev=null;continue}
      const p=edgePos(e,s),rx=-p.dz,rz=p.dx,o=e.half+5.4,x=p.x+rx*o,z=p.z+rz*o,gy=meshH(x,z);
      if(!clearOfPlaces(x,z)||nearOther(x,z,e,2)||Math.abs(gy-edgeY(e,s))>3){prev=null;continue}
      const ends=[-.8,.8].map(k=>[x+rx*k,gy+7.5,z+rz*k]);
      const pole={x,z,gy,rx,rz,yaw:Math.atan2(p.dx,p.dz),wires:[]};
      utilityPoles.push(pole);
      if(prev&&Math.hypot(prev[0][0]-ends[0][0],prev[0][2]-ends[0][2])<60){
        const wires=ends.map((b,i)=>({a:prev[i],b}));
        // A chord can cross a curved road away from the midpoint. Check both conductors along the full span.
        const crosses=wires.some(({a,b})=>{
          for(let i=0;i<=16;i++){
            const t=i/16,x=lerp(a[0],b[0],t),z=lerp(a[2],b[2],t),road=nearestRoad(x,z,12);
            if(road&&(road.d<road.e.half+1||nearOther(x,z,road.e,1,true)))return true;
          }
          return false;
        });
        if(!crosses){pole.wires=wires;utilityWires.push(...wires)}
      }
      prev=ends;
    }
  }
}
function nearUtilityWire(x,z,r){
  const r2=r*r;
  return utilityWires.some(({a,b})=>{
    if(x<Math.min(a[0],b[0])-r||x>Math.max(a[0],b[0])+r||z<Math.min(a[2],b[2])-r||z>Math.max(a[2],b[2])+r)return false;
    const dx=b[0]-a[0],dz=b[2]-a[2],t=clamp(((x-a[0])*dx+(z-a[2])*dz)/(dx*dx+dz*dz||1),0,1);
    return (x-a[0]-t*dx)**2+(z-a[2]-t*dz)**2<r2;
  });
}
function buildUtilityPoles(){
  for(const {x,z,gy,rx,rz,yaw,wires} of utilityPoles){
    const t=rtl(x,z);
    t.solid.push({g:GEO.pole,m:mat(x,gy+3.8,z,0,1.6,8,1.6),c:0x6d5c4a});
    t.solid.push({g:GEO.box,m:mat(x,gy+7.4,z,yaw+Math.PI/2,1.8,.12,.12),c:0x5e4f40});
    addCircle(x,z,.28);
    const hx=x-rx*3.4,hz=z-rz*3.4;
    t.solid.push({g:GEO.box,m:mat(x-rx*1.7,gy+6.45,z-rz*1.7,Math.atan2(rx,rz),.12,.12,3.5),c:0x5d6268});
    t.glow.push({g:GEO.ball,m:mat(hx,gy+6.3,hz,0,.32,.14,.32),c:0xffffff});
    LAMPS.push({x:hx,z:hz,y:gy+6.3,r:10});
    for(const {a,b} of wires)for(let q=0;q<8;q++){
      for(const f of [q/8,(q+1)/8])t.wire.push(lerp(a[0],b[0],f),lerp(a[1],b[1],f)-Math.sin(f*Math.PI)*.9,lerp(a[2],b[2],f));
    }
  }
}
function buildRoadside(){
  for(const e of EDGES){
    if(e.type==="drive"||e.type==="town")continue;
    const country=e.type==="country"||e.type==="coast";
    // ---- guardrails where the road stands above a drop
    for(const sg of [-1,1]){
      const run=[];const flush=()=>{if(run.length>=3)railRun(e,sg,run.slice());run.length=0};
      for(let s=2;s<e.len-2;s+=4){
        if(!edgeFree(e,s,4)){flush();continue}
        const p=edgePos(e,s),rx=-p.dz*sg,rz=p.dx*sg,ry=edgeY(e,s)+YO,ox=p.x+rx*(e.half+30),oz=p.z+rz*(e.half+30);
        const drop=ry-meshH(ox,oz);
        if(drop>5&&!nearOther(ox,oz,e,2))run.push(s);else flush();
      }
      flush();
    }
    if(!country)continue;
    // ---- dry-stone walls in 40 m pieces, on stretches of open, fairly level country
    for(let s0=6;s0<e.len-40;s0+=40){
      if(!edgeFree(e,s0,14)||!edgeFree(e,s0+40,14))continue;
      for(const sg of [-1,1]){
        if(rnd(s0*.13+sg,e.len*.7)>.5)continue;
        const o=e.half+2.7+rnd(s0,sg+3)*1.2,pts=[];let ok=true;
        for(let s=s0;s<=s0+40;s+=4){const p=edgePos(e,s),rx=-p.dz*sg,rz=p.dx*sg,x=p.x+rx*o,z=p.z+rz*o,gy=meshH(x,z),ry=edgeY(e,s);
          if(Math.abs(gy-ry)>1.8||!clearOfPlaces(x,z)||nearOther(x,z,e,1.5)||gy<2.6){ok=false;break}pts.push({x,z,gy,rx,rz})}
        if(ok&&pts.length>2)wallRun(pts,.85+rnd(s0,sg)*.3);
      }
    }
  }
  buildUtilityPoles();
  // ---- chevrons on the outside of sharp bends, and speed limits
  for(const e of EDGES){
    if(e.type==="drive"||e.type==="town")continue;
    const hd=s=>{const p=edgePos(e,s);return Math.atan2(p.dx,p.dz)};
    let lastC=-1e9;
    for(let s=20;s<e.len-20;s+=6){
      const k=wrapA(hd(s+15)-hd(s-15))/30;
      if(Math.abs(k)<1/75||s-lastC<70||!edgeFree(e,s,10))continue;
      // apex of this bend: the sharpest point within the next 30 m
      let best=s,bk=Math.abs(k);for(let q=s;q<Math.min(e.len-20,s+30);q+=3){const kk=Math.abs(wrapA(hd(q+15)-hd(q-15))/30);if(kk>bk){bk=kk;best=q}}
      lastC=best;const sg=k<0?-1:1;
      for(let j=-2;j<=2;j++){const sq=best+j*9;if(sq<8||sq>e.len-8)continue;
        const p=edgePos(e,sq),rx=-p.dz*sg,rz=p.dx*sg,o=e.half+1.5,x=p.x+rx*o,z=p.z+rz*o;
        if(nearOther(x,z,e,1))continue;
        signBoard(x,edgeY(e,sq)+YO+1.05,z,Math.atan2(-p.dx,-p.dz),.8,.8,0,0,k>0,k<0)}
    }
    // speed limits every ~450 m, one for each direction of travel
    const lim=e.type==="highway"?3:e.type==="coast"?2:1;
    for(let s=60;s<e.len-60;s+=450)for(const dir of [1,-1]){
      const sq=s+(dir>0?0:30);if(!edgeFree(e,sq,15))continue;
      const p=edgePos(e,sq),rx=-p.dz*dir,rz=p.dx*dir,o=e.half+1.6,x=p.x+rx*o,z=p.z+rz*o;
      if(nearOther(x,z,e,1)||!clearOfPlaces(x,z))continue;
      signBoard(x,edgeY(e,sq)+YO+1.5,z,Math.atan2(-p.dx*dir,-p.dz*dir),.9,.9,lim,4,false);
    }
  }
  // ---- merge per tile
  const wallM=new THREE.MeshLambertMaterial({map:stoneTex()});
  const railM=new THREE.MeshPhongMaterial({color:0xc2c7cc,specular:0x6a6e72,shininess:38});
  const signM=new THREE.MeshLambertMaterial({map:signAtlas(),alphaTest:.5});
  const solidM=new THREE.MeshLambertMaterial({vertexColors:true}),wireM=new THREE.LineBasicMaterial({color:0x2b2b2b});
  for(const t of RTL.values()){
    for(const [k,m,cast] of [["wall",wallM,true],["rail",railM,true],["sign",signM,true]])if(t[k].n){const q=new THREE.Mesh(gbuild(t[k]),m);q.castShadow=cast;q.receiveShadow=true;scene.add(q)}
    if(t.solid.length){const q=new THREE.Mesh(merge(t.solid),solidM);q.castShadow=true;q.receiveShadow=true;scene.add(q)}
    if(t.wire.length){const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(t.wire,3));scene.add(new THREE.LineSegments(g,wireM))}
    if(t.glow.length)scene.add(new THREE.Mesh(merge(t.glow),lampMat));
  }
  RTL.clear();
  buildLampPools();   // every street lamp is placed by now: town, highway and coast lamps, and the pole lights
}
function wallRun(pts,H){
  const t=rtl(pts[0].x,pts[0].z),th=.32;let cum=0;
  const floor=pts.map(p=>Math.min(meshH(p.x-p.rx*th,p.z-p.rz*th),meshH(p.x+p.rx*th,p.z+p.rz*th))-.5);
  for(let i=0;i<pts.length-1;i++){
    const A=pts[i],B=pts[i+1],L=Math.hypot(B.x-A.x,B.z-A.z),u0=cum/1.9,u1=(cum+L)/1.9;cum+=L;
    const hA=H*(.92+.16*rnd(A.x,A.z)),hB=H*(.92+.16*rnd(B.x,B.z));
    const ai=[A.x-A.rx*th,floor[i],A.z-A.rz*th],bi=[B.x-B.rx*th,floor[i+1],B.z-B.rz*th],ao=[A.x+A.rx*th,floor[i],A.z+A.rz*th],bo=[B.x+B.rx*th,floor[i+1],B.z+B.rz*th];
    const ait=[ai[0],A.gy+hA,ai[2]],bit=[bi[0],B.gy+hB,bi[2]],aot=[ao[0],A.gy+hA,ao[2]],bot=[bo[0],B.gy+hB,bo[2]];
    gquad(t.wall,ai,bi,bit,ait,[-A.rx,0,-A.rz],[[u0,0],[u1,0],[u1,1],[u0,1]]);
    gquad(t.wall,ao,bo,bot,aot,[A.rx,0,A.rz],[[u0,0],[u1,0],[u1,1],[u0,1]]);
    gquad(t.wall,ait,bit,bot,aot,[0,1,0],[[u0,.8],[u1,.8],[u1,1],[u0,1]]);
    addBox((A.x+B.x)/2,(A.z+B.z)/2,th+.18,L/2,Math.atan2(B.x-A.x,B.z-A.z));
  }
  for(const [i,j] of [[0,1],[pts.length-1,pts.length-2]]){
    const P=pts[i],Q=pts[j],y=floor[i],dx=P.x-Q.x,dz=P.z-Q.z,l=Math.hypot(dx,dz)||1,h=H*.95;
    gquad(t.wall,[P.x-P.rx*th,y,P.z-P.rz*th],[P.x+P.rx*th,y,P.z+P.rz*th],[P.x+P.rx*th,P.gy+h,P.z+P.rz*th],[P.x-P.rx*th,P.gy+h,P.z-P.rz*th],[dx/l,0,dz/l],[[0,0],[.3,0],[.3,1],[0,1]]);
  }
}
function railRun(e,sg,ss){
  const first=ss[0]-4,last=ss[ss.length-1]+4,list=[];for(let s=Math.max(1,first);s<=Math.min(e.len-1,last);s+=4)list.push(s);
  const o=e.half+1.15,P=list.map(s=>{const p=edgePos(e,s),rx=-p.dz*sg,rz=p.dx*sg;return{x:p.x+rx*o,z:p.z+rz*o,y:edgeY(e,s)+YO,rx,rz}});
  const t=rtl(P[0].x,P[0].z);
  for(let i=0;i<P.length;i++){const A=P[i];
    t.solid.push({g:GEO.box,m:mat(A.x+A.rx*.14,A.y+.38,A.z+A.rz*.14,Math.atan2(A.rx,A.rz),.12,.8,.1),c:0x7d8288});
    if(i===P.length-1)break;const B=P[i+1],L=Math.hypot(B.x-A.x,B.z-A.z);
    // W-beam: two faces folded along a crease, facing the road and the drop
    for(const [y0,y1,i0,i1] of [[.5,.66,0,.07],[.66,.82,.07,0]]){
      const a=[A.x-A.rx*i0,A.y+y0,A.z-A.rz*i0],b=[B.x-B.rx*i0,B.y+y0,B.z-B.rz*i0],c=[B.x-B.rx*i1,B.y+y1,B.z-B.rz*i1],d=[A.x-A.rx*i1,A.y+y1,A.z-A.rz*i1];
      gquad(t.rail,a,b,c,d,[-A.rx,0,-A.rz],[[0,0],[1,0],[1,1],[0,1]]);
      const bk=.05;gquad(t.rail,[a[0]+A.rx*bk,a[1],a[2]+A.rz*bk],[b[0]+B.rx*bk,b[1],b[2]+B.rz*bk],[c[0]+B.rx*bk,c[1],c[2]+B.rz*bk],[d[0]+A.rx*bk,d[1],d[2]+A.rz*bk],[A.rx,0,A.rz],[[0,0],[1,0],[1,1],[0,1]]);
    }
    addBox((A.x+B.x)/2,(A.z+B.z)/2,.2,L/2,Math.atan2(B.x-A.x,B.z-A.z));
  }
}
