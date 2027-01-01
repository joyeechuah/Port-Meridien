// Port Meridien: Old Quay's buildings.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope.
"use strict";
if(window.__gameOff)throw window.__gameOff;
/* ================================================================ OLD QUAY: the buildings
   The town's street houses and shops. Each block of them is one mesh, and all share one material: the gym's texture (brick,
   stone blocks, clay tiles, worn paint, one to a channel) with the rest done in the shader: lime render with its patches and
   rain marks, louvres, glazing bars, the rooms behind the shop windows, the lettering over them. Windows and doors are real
   openings, set back in the wall. Colours here are linear, so they look darker written down than they do in the sun.
   buildOldQuay (js/world.js) decides where each house stands and how many floors it has; nothing here has a collider. */
// surfaces, by the number the shader knows them by: 0 plain, 1 plaster, 2 stone, 3 brick, 4 tile, 5 wood, 6 louvre, 7 glass,
// 8 shop, 9 sign, 10 cloth, 11 leaf, 12 fruit
const QUAY_SIGNS=["CAFÉ SOL","BAKERY","OLIVE OIL","GELATO","BOOKSHOP","LINEN","CERAMICS","FLORIST","SPICES","PASTRIES","TAILOR","ROASTERY","WINE & FIG","POSTCARDS","WATCHES","SOAPWORKS",
  "SAIL LOFT","TIDE WORKS","BLUE KEEL"];
// the names over the shops, white on black: 4 across, 8 down, each squeezed to half its width
function quaySignMap(){
  const c=document.createElement("canvas");c.width=1024;c.height=512;const x=/** @type {CanvasRenderingContext2D} */ (c.getContext("2d"));
  x.fillStyle="#000";x.fillRect(0,0,1024,512);x.fillStyle="#fff";x.textAlign="center";x.textBaseline="middle";
  const FACE=["700 44px Georgia,'Times New Roman',serif","700 42px 'Trebuchet MS',Arial,sans-serif","italic 700 46px Georgia,'Times New Roman',serif","700 44px 'Arial Narrow',Arial,sans-serif"];
  QUAY_SIGNS.forEach((t,i)=>{x.save();x.font=FACE[i%4];const w=Math.min(480,x.measureText(t).width*(i%4===3?1.25:1.12));x.translate(i%4*256+128,(i>>2)*64+34);x.scale(w/x.measureText(t).width*.5,1);x.fillText(t,0,0);x.restore()});
  // the clock's dial, in the bottom left corner
  x.save();x.translate(64,448);x.font="700 15px Georgia,'Times New Roman',serif";"XII I II III IIII V VI VII VIII IX X XI".split(" ").forEach((t,i)=>{x.save();x.rotate(i*Math.PI/6);x.scale(.58,1);x.fillText(t,0,-44);x.restore()});
  for(let i=0;i<60;i++){x.save();x.rotate(i*Math.PI/30);x.fillRect(i%5?-.5:-1.2,-60,i%5?1:2.4,i%5?4:6);x.restore()}x.restore();
  const t=new THREE.CanvasTexture(c);t.anisotropy=isTouch?2:4;return t;
}
const QUAY_GLSL=`
varying float vPart;varying vec3 vAt,vNo;uniform float night;uniform sampler2D signMap;
float gH(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float gN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gH(i),gH(i+vec2(1,0)),f.x),mix(gH(i+vec2(0,1)),gH(i+vec2(1,1)),f.x),f.y);}
float gBar(float d,float w,float a){return 1.-smoothstep(w-a,w+a,d);}
// what a pane reflects: the fronts across the street, and the sky over them
vec3 qSky(vec3 r,float n){return mix(vec3(.07,.075,.08),vec3(.27,.38,.52),smoothstep(.1,.34,r.y+n*.16-.08));}
// a shop seen through its window: a room as wide as the glass and 2.8 m deep, with shelves along the back and goods in the window
vec3 qShop(vec2 m,vec2 z,vec3 d,float id,out float glow){
  vec3 b=vec3(z.x,z.y+.35,2.8),lo=vec3(0.,-.55,0.),t=(mix(lo,b,step(0.,d))-vec3(m,0.))/(d+vec3(1e-5));
  float k=min(min(t.x,t.y),t.z);vec3 p=vec3(m,0.)+d*k,c;float tone=gH(vec2(id,4.));
  vec3 wall=mix(vec3(.42,.33,.22),vec3(.3,.36,.33),step(.5,tone));
  // the goods on the ledge, .45 m in
  vec3 e=vec3(m,0.)+d*(.45/max(d.z,1e-4));float gi=floor(e.x/.24),gh=.12+.34*gH(vec2(gi,id)),gw=abs(fract(e.x/.24)-.5);
  if(d.z>0.&&e.x>0.&&e.x<z.x&&e.y<gh&&gw<.4){c=mix(vec3(.5,.24,.1),mix(vec3(.55,.46,.28),vec3(.16,.27,.3),gH(vec2(gi,id+2.))),gH(vec2(gi,id+5.)))*(.55+.6*e.y/gh)*(1.-.5*smoothstep(.3,.4,gw));glow=1.;return c;}
  if(k==t.z){
    float row=floor((p.y+.55)/.5),wd=.15+.11*gH(vec2(row,id+1.)),sx=p.x/wd+row*3.7,i=floor(sx),f=fract((p.y+.55)/.5),q=abs(fract(sx)-.5),hi=.25+.45*gH(vec2(i,row+id)),kind=gH(vec2(row+3.,id));
    // jars and bottles round at the shoulder, or boxes and books
    float w=kind>.45?.36*(1.-.75*smoothstep(hi*.62,hi,f)):.44;
    vec3 g=mix(mix(vec3(.38,.17,.08),vec3(.5,.36,.15),gH(vec2(i,id+7.))),mix(vec3(.45,.42,.34),vec3(.1,.2,.2),gH(vec2(i,row+9.))),step(.5,gH(vec2(row,id+4.))));
    bool on=f<hi&&q<w&&row>0.&&row<5.&&gH(vec2(i+5.,row+id))>.22;
    c=on?g*(.6+.5*f)*(1.-.5*q/w):wall*(.3+.18*f);c=mix(c,vec3(.2,.115,.06),step(.93,f)*step(row,5.));
  }else if(k==t.y)c=d.y<0.?vec3(.2,.12,.07)*(.7+.4*gH(vec2(floor(p.x/.16),2.))):vec3(.5,.45,.38);
  else c=wall*.8;
  vec2 l=vec2(p.x-z.x*.5,p.z-1.3);glow=.35+.95*exp(-dot(l,l)*.35)*smoothstep(-.8,2.4,p.y);return c;
}
`;
const QUAY_FRAG=`
{
  float part=floor(vPart+.5);vec3 c=vColor;bool up=abs(vNo.y)>.5;vec2 at=up?vAt.xz:vec2(vAt.x+vAt.z,vAt.y);
  vec4 tx=texture2D(map,vUv*(part>2.5&&part<3.5?.5556:part>1.5&&part<4.5?.4167:.5));
  float h=vUv.y,big=gN(at*vec2(.35,.42))*.6+gN(at*1.3)*.4,day=1.-min(night,1.);
  if(part>6.5&&part<8.5){
    // glass. uv: the pane's own 0 to 1, with twice its number added across; colour: its width and height over 5 m, and its kind
    float id=floor(vUv.x*.5);vec2 z=vColor.xy*5.,m=vec2(vUv.x-id*2.,vUv.y)*z,aa=fwidth(m);
    vec3 u=vec3(vNo.z,0.,-vNo.x),v=vAt-cameraPosition,d=normalize(vec3(dot(v,u),v.y,-dot(v,vNo))),r=reflect(normalize(v),vNo);
    float n=gN(vec2(vAt.x+vAt.z,vAt.y)*vec2(.5,.8)+id),fres=.1+.75*pow(1.-clamp(d.z,0.,1.),3.),k=gH(vec2(id,1.)),bar=0.;vec3 room;float glow=0.;
    if(part>7.5){
      room=qShop(m,z,d,id,glow);
      // Stable shop lighting, with a warmer display under the ceiling lights.
      vec3 display=mix(vec3(1.55,1.04,.58),vec3(2.1,1.68,1.1),k);
      float wash=.78+.62*smoothstep(.12,.95,m.y/max(.01,z.y));
      vec3 inside=room*glow*mix(vec3(.82,.74,.62),display*wash,min(night,1.));
      totalEmissiveRadiance+=mix(inside,qSky(r,n)*(.1+.9*day),fres*(.25+.5*day));c=vec3(0.);
    }else{
      // an upstairs window: two casements with glazing bars, curtains drawn back by more or less, a dim room behind
      float kind=vColor.z*8.,rows=max(2.,floor(z.y/.52+.5)),mid=kind>3.5?1e3:abs(m.x-z.x*.5);
      vec2 e=min(m,z-m);bar=max(gBar(min(e.x,e.y),.055,aa.x),gBar(mid,.035,aa.x));
      bar=max(bar,gBar(abs(fract(m.y/z.y*rows+.5)-.5)*z.y/rows,.013,aa.y));
      if(kind>3.5)bar=max(bar,gBar(abs(fract(m.x/.45+.5)-.5)*.45,.013,aa.x));
      float open=.12+.3*gH(vec2(id,2.)),fold=.72+.28*sin(m.x*58.+3.*gN(m*3.+id)),lace=step(min(m.x,z.x-m.x)/z.x,open*(1.+.25*sin(m.y*2.+id)))*step(kind,3.5);
      room=mix(vec3(.018,.02,.022)*(1.+m.y*.5),vec3(.34,.31,.26)*fold,lace);
      float on=step(.52,k)*night;vec3 warm=mix(vec3(1.05,.62,.26),vec3(1.05,.8,.5),gH(vec2(id,6.)));
      vec3 seen=room*(.5*day+.03)+on*warm*mix(.62*(.55+.45*gN(m*1.7+id)),.4*fold,lace);
      vec3 paint=mix(vec3(.4,.38,.33),mix(vec3(.05,.09,.075),vec3(.15,.08,.045),step(.8,k)),step(.62,gH(vec2(floor(id/64.),9.))));
      totalEmissiveRadiance+=(1.-bar)*mix(seen,qSky(r,n)*(.05+.95*day),fres*(1.-.6*on));
      c=paint*bar;
    }
  }else if(part>8.5&&part<9.5){
    float ink=texture2D(signMap,vUv).r;c=mix(c*(.7+.5*tx.a),mix(vec3(.55,.43,.2),vec3(.03,.045,.035),step(.18,c.g)),ink);totalEmissiveRadiance+=night*c*vec3(.75,.55,.32)*.8;
  }else if(part>9.5&&part<10.5){
    // an awning's canvas, striped, sun-bleached, and a little light coming through
    float st=smoothstep(.24,.26,abs(fract(vUv.x/.62)-.5));c=mix(vec3(.5,.46,.38),c,st)*(.8+.3*gN(at*5.))*(.86+.2*big);
    totalEmissiveRadiance+=c*(.1*day+night*.16*(vNo.y<0.?2.6:.3));
  }else if(part>11.5){
    // fruit and vegetables packed in a crate: round, each a little different
    vec2 q=vUv*9.;q.x+=.5*mod(floor(q.y),2.);vec2 b=fract(q)-.5;float k=gH(floor(q)),d=dot(b,b);c*=mix(vec3(.8,.7,.6),vec3(1.2,1.25,1.),k)*(1.25-3.6*d)*(.8+.3*smoothstep(.1,.0,dot(b-vec2(-.15,.18),b-vec2(-.15,.18))));
  }else if(part>10.5){
    float f=gN(at*17.+vAt.y*13.),g=gN(at*29.+vAt.y*23.);c=mix(vec3(.035,.07,.018),vec3(.12,.19,.05),f)*(.55+.7*g);
    c=mix(c,vColor,smoothstep(.62,.7,gN(at*21.+vAt.zx*9.+5.)));
  }else{
    float drip=smoothstep(.55,.95,gN(vec2(at.x*2.3,at.y*.18+3.)))*(up?0.:1.);
    if(part<.5)c*=(.55+.75*tx.a)*(.88+.2*big);
    else if(part<1.5){
      // lime render: brushed on by hand, bleached above, damp at the foot, and gone in places to the stones under it
      float brush=gN(at*vec2(6.,9.))*.5+gN(at*vec2(19.,27.))*.5;
      c*=(.7+.42*big)*(.84+.18*brush+.12*tx.a);c=mix(c,vec3(dot(c,vec3(.35,.45,.2)))*1.08,.22*smoothstep(.45,.8,gN(at*.7+9.)));
      float gone=gN(at*.55+17.)*.5+gN(at*2.9)*.3+gN(at*9.)*.2+.09*(1.-smoothstep(0.,1.6,h))-.035;
      vec3 under=mix(vec3(.25,.2,.145)*(.4+.9*texture2D(map,vUv*.62).g),vec3(.23,.115,.075)*(.6+.8*tx.r),step(.5,gN(at*.12+3.)));
      c=mix(c,c*.55,smoothstep(.715,.74,gone));c=mix(c,under,smoothstep(.735,.75,gone));
      c*=1.-.2*drip;c*=mix(vec3(.5,.49,.45),vec3(1.),smoothstep(-.1,1.1,h+.7*big));
    }else if(part<2.5){c*=(.36+.98*tx.g)*(.76+.42*big)*(1.-.22*drip)*mix(.6,1.,smoothstep(-.1,1.,h+.5*big));}
    else if(part<3.5){
      float m=smoothstep(.8,.92,tx.r);c=mix(c*mix(vec3(.45,.48,.56),vec3(1.6,1.42,1.26),tx.r/.8),vec3(.27,.235,.19),m*.8)*mix(vec3(.7),vec3(1.18,1.15,1.1),big)*(1.-.24*drip)*mix(.55,1.,smoothstep(-.1,1.2,h+.5*big));
    }else if(part<4.5){
      // clay tiles: each its own shade, the older ones grey with lichen
      c*=(.3+1.15*tx.b)*(.55+.85*big);c=mix(c,vec3(.2,.185,.13)*(.5+tx.b),.6*smoothstep(.58,.8,gN(at*.9+4.)*.6+gN(at*6.)*.4));
    }else if(part<5.5){
      float pl=floor(vUv.x/.16);c*=(.5+.6*gN(vec2(vUv.x*44.+pl*7.,vUv.y*1.8+pl*13.))+.3*gH(vec2(pl,3.)))*(1.-.6*smoothstep(.43,.5,abs(fract(vUv.x/.16)-.5)));
    }else{
      // louvres: slats 6 cm deep in a frame
      float s=fract(vUv.y/.062),w=fwidth(vUv.y)/.062,edge=step(.44,abs(vUv.x-.5));
      c*=mix(mix(.35+.95*s,.82,smoothstep(.3,1.,w)),1.,edge)*(.75+.4*tx.a)*(.9+.2*big);
    }
  }
  if(!up&&part!=4.&&part!=7.&&part!=8.)totalEmissiveRadiance+=night*c*vec3(1.,.6,.28)*.34*smoothstep(4.3,2.2,h)*smoothstep(-.4,1.2,h)*(.55+.6*gN(at*.45));
  diffuseColor.rgb=c;
}`;
let quayMatCache=/** @type {any} */ (null),quayPane=0;
function quayMaterial(){
  if(quayMatCache)return quayMatCache;
  const m=new THREE.MeshLambertMaterial({map:gymTexture(),vertexColors:true}),sign=quaySignMap();/** @type {any} */ (m).extensions={derivatives:true};
  m.onBeforeCompile=s=>{
    s.uniforms.night={get value(){return winGlowMat?winGlowMat.emissiveIntensity:0}};s.uniforms.signMap={value:sign};
    s.vertexShader="attribute float quayPart;varying float vPart;varying vec3 vAt,vNo;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvPart=quayPart;vAt=position;vNo=normal;");
    s.fragmentShader=QUAY_GLSL+s.fragmentShader.replace("#include <map_fragment>","").replace("#include <color_fragment>",QUAY_FRAG);
  };
  return quayMatCache=m;
}
/* Three quarters of a town mesh is mouldings, glazing bars and shutter edges a few centimetres across. Its index holds the
   pieces over 15 cm first, and the rest after them in 12 m cells, the ones seen furthest first within a cell. The shadow map
   gets the first lot only (a square of it is 9 cm across, 19 on a phone). The picture gets the rest cell by cell, worked out
   again when the camera has moved 4 m, or zoomed. The sides of shutters, sills and frames are drawn down to about a pixel; the
   fronts of bars and mouldings to under half of one, as a row of bars is still a railing then. It costs no extra draw calls. */
// [under this many metres across, a front?, how far off it is drawn, in metres for each pixel a metre takes up one metre away]
const QUAY_FINE=[[.15,1],[.08,1],[.15,0],[.11,0],[.03,1],[.08,0],[.05,0],[.03,0]].map(([w,f])=>[w,f,w/(f?.4:1.25)]),QUAY_WIDE=.15,QUAY_CELL=12,QUAY_STEP=4;
function quayDetail(m,count,fronts){
  const p=m.geometry.attributes.position.array,N=QUAY_FINE.length,cells=new Map(),bin=new Int32Array(count),d=(a,b)=>Math.hypot(p[a]-p[b],p[a+1]-p[b+1],p[a+2]-p[b+2]);
  let wide=0;
  for(let q=0,i=0;q<count;q++,i+=12){
    const short=Math.min(Math.max(d(i,i+3),d(i+9,i+6)),Math.max(d(i,i+9),d(i+3,i+6)));
    if(short>=QUAY_WIDE){bin[q]=-1;wide++;continue}
    let k=N-1;while(QUAY_FINE[k][1]!==fronts[q]||short>=QUAY_FINE[k][0])k--;
    const key=Math.floor(p[i]/QUAY_CELL)+","+Math.floor(p[i+2]/QUAY_CELL);let c=cells.get(key);
    if(!c)cells.set(key,c={n:cells.size,size:new Int32Array(N),at:0,x0:1e9,x1:-1e9,y0:1e9,y1:-1e9,z0:1e9,z1:-1e9});
    bin[q]=c.n*N+k;c.size[k]++;
    for(let v=i;v<i+12;v+=3){c.x0=Math.min(c.x0,p[v]);c.x1=Math.max(c.x1,p[v]);c.y0=Math.min(c.y0,p[v+1]);c.y1=Math.max(c.y1,p[v+1]);c.z0=Math.min(c.z0,p[v+2]);c.z1=Math.max(c.z1,p[v+2])}
  }
  const I=new Uint32Array(count*6),next=new Int32Array(cells.size*N),list=[...cells.values()];
  let at=wide;for(const c of list){c.at=(at-wide)*6;for(let k=0;k<N;k++){next[c.n*N+k]=at;at+=c.size[k]}}
  for(let q=0,w=0;q<count;q++){let i=(bin[q]<0?w++:next[bin[q]]++)*6;const o=q*4;I[i++]=o;I[i++]=o+1;I[i++]=o+2;I[i++]=o;I[i++]=o+2;I[i]=o+3}
  const g=m.geometry,index=new THREE.BufferAttribute(I,1),first=wide*6,fine=I.slice(first),was=new V3(),reach=new Float32Array(N);let scale=0,shown=I.length;
  index.setUsage(THREE.DynamicDrawUsage);g.setIndex(index);g.setDrawRange(0,first);
  // three.js calls this before the mesh is drawn in the picture, but not in the shadow map
  m.onBeforeRender=(r,_scene,cam)=>{
    // pixels across a metre one metre away
    const px=r.domElement.height/2*cam.projectionMatrix.elements[5],e=cam.matrixWorld.elements,x=e[12],y=e[13],z=e[14];
    if(px!==scale||Math.hypot(x-was.x,y-was.y,z-was.z)>QUAY_STEP){
      scale=px;was.set(x,y,z);for(let k=0;k<N;k++)reach[k]=QUAY_FINE[k][2]*px+QUAY_STEP;
      let n=first;
      for(const c of list){
        const away=Math.hypot(Math.max(c.x0-x,0,x-c.x1),Math.max(c.y0-y,0,y-c.y1),Math.max(c.z0-z,0,z-c.z1));
        let q=0;for(let k=0;k<N&&away<reach[k];k++)q+=c.size[k];
        if(q){I.set(fine.subarray(c.at,c.at+q*6),n);n+=q*6}
      }
      shown=n;if(n>first){index.updateRange.offset=first;index.updateRange.count=n-first;index.needsUpdate=true}
    }
    g.setDrawRange(0,shown);
  };
  m.onAfterRender=()=>g.setDrawRange(0,first);m.userData.fronts=fronts;
}
/* The kit. A face is one side of a building: s runs along it to the right as you look at it, h up from the ground, o out of
   it. Boxes have no back: they stand against a wall. */
function quayKit(){
  let room=8192,count=0,P=new Float32Array(room*12),N=new Int8Array(room*12),C=new Uint8Array(room*12),U=new Float32Array(room*8),B=new Uint8Array(room*4),F=new Uint8Array(room);
  const grow=(a,k)=>{const b=new a.constructor(room*k);b.set(a);return b};
  // front: 0 for the thin sides of something
  const quad=(p,n,uv,c,part,k=1,front=1)=>{
    if(count===room){room*=2;P=grow(P,12);N=grow(N,12);C=grow(C,12);U=grow(U,8);B=grow(B,4);F=grow(F,1)}
    const hex=typeof c==="number",r=Math.min(255,hex?(c>>16&255)*k:c[0]*255),g=Math.min(255,hex?(c>>8&255)*k:c[1]*255),b=Math.min(255,hex?(c&255)*k:c[2]*255);
    let i=count*12,j=count*8;B.fill(part,count*4,count*4+4);F[count++]=front;
    for(let q=0;q<4;q++,i+=3,j+=2){const e=p[q];P[i]=e[0];P[i+1]=e[1];P[i+2]=e[2];N[i]=n[0]*127;N[i+1]=n[1]*127;N[i+2]=n[2]*127;C[i]=r;C[i+1]=g;C[i+2]=b;U[j]=uv[q][0];U[j+1]=uv[q][1]}
  };
  // (salt shifts the texture so no two walls match; kept small, as big texture coordinates go blocky on a phone)
  const face=(ox,oz,y,nx,nz,salt=0)=>{
    salt=(salt%24+24)%24;
    const ux=nz,uz=-nx,at=e=>[ox+ux*e[0]+nx*e[2],y+e[1],oz+uz*e[0]+nz*e[2]];
    const put=(p,n,uv,c,part,k)=>quad(p.map(at),[ux*n[0]+nx*n[2],n[1],uz*n[0]+nz*n[2]],uv,c,part,k,n[2]>.5?1:0);
    const wall=(s0,s1,h0,h1,c,part,o=0,k=1)=>put([[s0,h0,o],[s1,h0,o],[s1,h1,o],[s0,h1,o]],[0,0,1],[[s0+salt,h0],[s1+salt,h0],[s1+salt,h1],[s0+salt,h1]],c,part,k);
    // turn: a beam, its grain running along s
    const box=(s0,s1,h0,h1,o0,o1,c,part=0,k=1,turn=false,top=h0<2.4||o1-o0>.3,ends=true)=>{
      const t=(a,b)=>turn?[b,a]:[a,b],q=(p,n,a0,a1,b0,b1)=>put(p,n,[t(a0,b0),t(a1,b0),t(a1,b1),t(a0,b1)],c,part,k),l=s0+salt,r=s1+salt;
      q([[s0,h0,o1],[s1,h0,o1],[s1,h1,o1],[s0,h1,o1]],[0,0,1],l,r,h0,h1);
      if(ends)q([[s0,h0,o0],[s0,h0,o1],[s0,h1,o1],[s0,h1,o0]],[-1,0,0],o0,o1,h0,h1);if(ends)q([[s1,h0,o1],[s1,h0,o0],[s1,h1,o0],[s1,h1,o1]],[1,0,0],o0,o1,h0,h1);
      if(top)q([[s0,h1,o1],[s1,h1,o1],[s1,h1,o0],[s0,h1,o0]],[0,1,0],l,r,o0,o1);if(h0>1)q([[s0,h0,o0],[s1,h0,o0],[s1,h0,o1],[s0,h0,o1]],[0,-1,0],l,r,o0,o1);
    };
    // the sides of an opening set back in a wall
    const reveal=(s0,s1,h0,h1,d,c,part,k=.9,sill=true)=>{
      put([[s0,h0,0],[s0,h0,-d],[s0,h1,-d],[s0,h1,0]],[1,0,0],[[0,h0],[d,h0],[d,h1],[0,h1]],c,part,k);put([[s1,h0,-d],[s1,h0,0],[s1,h1,0],[s1,h1,-d]],[-1,0,0],[[0,h0],[d,h0],[d,h1],[0,h1]],c,part,k);
      put([[s0,h1,-d],[s1,h1,-d],[s1,h1,0],[s0,h1,0]],[0,-1,0],[[s0,h1],[s1,h1],[s1,h1+d],[s0,h1+d]],c,part,k);
      if(sill)put([[s0,h0,0],[s1,h0,0],[s1,h0,-d],[s0,h0,-d]],[0,1,0],[[s0,h0],[s1,h0],[s1,h0+d],[s0,h0+d]],c,part,k);
    };
    // glass; kind 0 casements, 4 a gallery's small panes; shop looks into the shop
    const glass=(s0,s1,h0,h1,o,shop=false,kind=0)=>{const i=quayPane++%96*2;put([[s0,h0,o],[s1,h0,o],[s1,h1,o],[s0,h1,o]],[0,0,1],[[i,0],[i+1,0],[i+1,1],[i,1]],[(s1-s0)/5,(h1-h0)/5,kind/8],shop?8:7)};
    // a stretch of wall from h0 to h1 with openings {a,b,c,d,r}: from a to b, c up to d, and an arch rising r above that
    const pierced=(s0,s1,h0,h1,holes,c,part)=>{
      let s=s0;for(const q of holes){
        if(q.a-s>.01)wall(s,q.a,h0,h1,c,part);if(q.c>h0+.01)wall(q.a,q.b,h0,q.c,c,part);
        if(!q.r){if(h1-q.d>.01)wall(q.a,q.b,q.d,h1,c,part)}
        else{const p=quayArc(q),d=q.deep||.28;for(let i=0;i<p.length-1;i++){const[a,b]=p[i],[e,f]=p[i+1];
          put([[a,b,0],[e,f,0],[e,h1,0],[a,h1,0]],[0,0,1],[[a+salt,b],[e+salt,f],[e+salt,h1],[a+salt,h1]],c,part);
          const l=Math.hypot(e-a,f-b);put([[a,b,-d],[e,f,-d],[e,f,0],[a,b,0]],[(f-b)/l,-(e-a)/l,0],[[a,0],[e,0],[e,d],[a,d]],c,part,.9)}}
        s=q.b;
      }
      if(s1-s>.01)wall(s,s1,h0,h1,c,part);
    };
    // the ring of cut stones round an arch
    const arch=(q,t,c,part=2)=>{
      const p=quayArc(q,0,9),e=quayArc(q,t,9);
      for(let i=0;i<9;i++){const key=i===4,o=key?.11:.06,j=.86+.24*rnd(salt+q.a*7,i),u=i*.8;
        put([[p[i][0],p[i][1],o],[p[i+1][0],p[i+1][1],o],[e[i+1][0],e[i+1][1]+(key?.08:0),o],[e[i][0],e[i][1]+(key?.08:0),o]],[0,0,1],[[u+.05,.05],[u+.4,.05],[u+.4,.42],[u+.05,.42]],c,part,j);
        const l=Math.hypot(e[i+1][0]-e[i][0],e[i+1][1]-e[i][1]),m=(e[i+1][1]-e[i][1])/l,g=(e[i+1][0]-e[i][0])/l;
        put([[e[i][0],e[i][1],o],[e[i+1][0],e[i+1][1],o],[e[i+1][0],e[i+1][1],0],[e[i][0],e[i][1],0]],[-m,g,0],[[u,0],[u+.4,0],[u+.4,.1],[u,.1]],c,part,j)}
    };
    return{put,wall,box,reveal,glass,pierced,arch,at,salt};
  };
  const mesh=name=>{
    const g=new THREE.BufferGeometry();
    const v=count*4;
    const set=(k,a,n,norm=false)=>g.setAttribute(k,new THREE.BufferAttribute(a.slice(0,v*n),n,norm));
    set("position",P,3);set("normal",N,3,true);set("color",C,3,true);set("uv",U,2);set("quayPart",B,1);
    const m=new THREE.Mesh(g,quayMaterial());m.name=name;g.computeBoundingSphere();m.castShadow=m.receiveShadow=true;quayDetail(m,count,F.slice(0,count));scene.add(m);return m;
  };
  return{quad,face,mesh};
}
function quayLamp(f,s,h,big=1){
  const I=QUAY_LOOK.IRON;f.box(s-.03,s+.03,h+.18,h+.24,0,.34,I);f.box(s-.1*big,s+.1*big,h+.1,h+.18,.31-.11*big,.31+.11*big,I);
  const p=f.at([s,h-.02,.31]);tileOf(p[0],p[2]).glow.push({g:GEO.box,m:mat(p[0],p[1],p[2],0,.14*big,.24*big,.14*big),c:0xffdc96});
}
// points along an opening's arch, left to right; out moves them outwards
function quayArc(q,out=0,n=10){
  const a=(q.b-q.a)/2,s=(q.a+q.b)/2,R=(a*a+q.r*q.r)/(2*q.r),t=Math.asin(Math.min(1,a/R)),pts=[];
  for(let i=0;i<=n;i++){const v=-t+2*t*i/n;pts.push([s+Math.sin(v)*(R+out),q.d+q.r-R+Math.cos(v)*(R+out)])}
  return pts;
}
const QUAY_LOOK={
  // lime washes, by quarter: the terraces warm, the market pale, the garden cooler
  WARM:[0x744d1c,0x5e2a1a,0x776140,0x6a3620,0x817866,0x74582a],MARKET:[0x796a4b,0x71501e,0x4a533c,0x817867,0x653322],PASTEL:[0x4d5842,0x445863,0x7b6c4b,0x673f31,0x827a6a,0x736234],
  STONE:0x70644f,STONE2:0x5c523f,TRIM:0x7b715e,TILE:[0x642c15,0x582513,0x6a3419,0x4f2617,0x5e301d],BRICK:[0x4d2919,0x563722,0x45241a],
  PAINT:[0x0a1c15,0x0d1c29,0x2b0c09,0x142827,0x2c190a,0x615b4c],DOOR:[0x230a07,0x0a1820,0x0c1d14,0x2f1b0b],IRON:0x12171a,TIMBER:0x4a3320,
  CLOTH:[0x6e1712,0x173a5a,0x1c4a32,0x7a4312,0x5a5648],BLOOM:[0x9c1420,0xa8486a,0xb07a18,0x8d8a80,0x55318a],G:3.7,F:3.1,
};
/* One house. o: {cx,cz,w,d,fl,y,roof,street,inner,ends,wash,shop (how likely a shop is),tower}. roof 0 is a terrace behind a parapet, 1 has
   its ridge along x and 2 along z. Gives back where its shop signs hang, for buildOldQuay's lettering. */
function quayHouse(K,o,last){
  const L=QUAY_LOOK,{cx,cz,w,d,fl,y}=o,seed=Math.round(cx*13+cz*7),R=k=>rnd(seed,k),pick=(a,k)=>a[Math.floor(R(k)*a.length)],FN={n:[0,-1],s:[0,1],w:[-1,0],e:[1,0]},boards=[];
  // merchant: cut stone below, balconies; lime: plain render and shutters; gallery: a glazed timber bay; stone; brick
  let style=["merchant","lime","gallery","lime","brick","merchant","stone","gallery"][Math.floor(R(1)*8)];if(style===last.style)style=style==="lime"?"gallery":"lime";last.style=style;
  let wash=o.wash;if(wash===last.wash)wash=0x817867;last.wash=wash;
  const G=L.G,F=L.F,top=G+F*(fl-1)+.12,paint=pick(L.PAINT,3),trim=style==="brick"?L.TRIM:L.STONE,upper=style==="brick"?[pick(L.BRICK,4),3]:style==="stone"?[L.STONE,2]:[wash,1],
    lower=style==="merchant"||style==="stone"?[L.STONE,2]:upper,shopHere=R(5)<o.shop;
  const side=f=>{const[nx,nz]=FN[f],l=nz?w:d;return{l,f:K.face(cx+nx*w/2-nz*l/2,cz+nz*d/2+nx*l/2,y,nx,nz,(seed%97)*2.4)}};
  const front=(fs,kind)=>{
    const{l,f}=side(fs),street=kind==="street",q0=street?.1:.6,rr=k=>rnd(seed+fs.charCodeAt(0)*31,k);let n=0;const r=()=>rr(100+n++);
    const nb=Math.max(l<4?1:2,Math.round((l-.7)/2.65)),pitch=(l-.7)/nb,mid=i=>.35+pitch*(i+.5);
    const lamp=(s,h)=>quayLamp(f,s,h);
    const frame=(a,b,c,e,t=.13,sill=true)=>{f.box(a-t,a,c,e,0,.05,trim);f.box(b,b+t,c,e,0,.05,trim);f.box(a-t-.04,b+t+.04,e,e+.17,0,.08,trim);if(sill)f.box(a-t-.06,b+t+.06,c-.11,c,0,.15,trim)};
    // a house door: planks and panels, a light over it, a step
    const door=(s,c=pick(L.DOOR,7))=>{
      const a=s-.52,b=s+.52;f.reveal(a,b,0,2.75,.24,...lower,.85,false);f.wall(a,b,0,2.3,c,0,-.2);
      for(const k of[-.26,.26])for(const[h0,h1]of[[.2,.95],[1.08,2.15]])f.box(s+k-.17,s+k+.17,h0,h1,-.2,-.16,c,0,1.15);
      f.box(a,b,2.27,2.36,-.2,-.1,L.TRIM);f.glass(a,b,2.36,2.75,-.2,false,4);f.box(s-.05,s+.02,1,1.12,-.17,-.09,0x6d5524);frame(a,b,0,2.75,.17,false);f.box(a-.2,b+.2,0,.13,0,.34,L.STONE2,2);
      if(street)lamp(b+.5,2.35);return{a,b,c:0,d:2.75};
    };
    const shutters=(a,b,c,e)=>{const v=r(),W=(b-a)/2,sh=(s0,s1,o0)=>{const t=.045;f.put([[s0,c,o0+t],[s1,c,o0+t],[s1,e,o0+t],[s0,e,o0+t]],[0,0,1],[[0,c],[1,c],[1,e],[0,e]],paint,6);
        for(const[s,g]of[[s0,-1],[s1,1]])f.put(g<0?[[s,c,o0],[s,c,o0+t],[s,e,o0+t],[s,e,o0]]:[[s,c,o0+t],[s,c,o0],[s,e,o0],[s,e,o0+t]],[g,0,0],[[0,c],[.1,c],[.1,e],[0,e]],paint,0)};
      if(v<.12){sh(a,a+W,-.12);sh(a+W,b,-.12);return}
      sh(a-W-.02,a-.02,.03);if(v<.2)sh(a+W,b,-.12);else sh(b+.02,b+W+.02,.03)};
    // iron rails round a balcony or across the foot of a tall window
    const rail=(a,b,h,o1,wrap=true)=>{
      f.box(a,b,h+.92,h+.97,o1-.045,o1,L.IRON,0,1,false,true,false);f.box(a,b,h+.06,h+.1,o1-.03,o1,L.IRON,0,1,false,false,false);
      const m=Math.round((b-a)/.13);for(let i=0;i<=m;i++){const s=a+(b-a)*i/m;f.wall(s-.011,s+.011,h+.08,h+.93,L.IRON,0,o1-.012)}
      if(wrap)for(const[s,g]of[[a,-1],[b,1]]){f.box(s-.02,s+.02,h+.92,h+.97,0,o1,L.IRON);for(let i=0;i<4;i++){const q=.08+i*(o1-.1)/4,p=[[s,h,q],[s,h,q+.022],[s,h+.93,q+.022],[s,h+.93,q]];f.put(g<0?p:[p[1],p[0],p[3],p[2]],[g,0,0],[[0,0],[.02,0],[.02,.9],[0,.9]],L.IRON,0)}}
    };
    const balcony=(a,b,h)=>{f.box(a,b,h-.13,h,0,.78,trim);f.box(a+.05,b-.05,h-.2,h-.13,0,.68,trim,0,.8);const m=Math.max(2,Math.round((b-a)/1.3));for(let i=0;i<m;i++){const s=a+.22+(b-a-.44)*i/(m-1);f.box(s-.08,s+.08,h-.33,h-.2,0,.6,trim,0,.85)}rail(a+.03,b-.03,h,.75);
      if(r()<.5)for(let i=0;i<2;i++){const s=a+.35+r()*(b-a-.7);f.box(s-.13,s+.13,h,h+.24,.4,.64,0x6b3320);f.box(s-.2,s+.2,h+.24,h+.55,.34,.72,pick(L.BLOOM,20+i),11)}};
    const flowers=(a,b,h)=>{f.box(a,b,h-.26,h-.06,.05,.29,L.TIMBER,5,1,true);f.box(a-.03,b+.03,h-.07,h+.15,.03,.36,L.BLOOM[Math.floor(r()*5)],11)};
    /* ---- the ground floor */
    const name=Math.floor(rr(9)*16),shop=street&&shopHere,holes=[];
    if(shop&&lower[1]===2&&l>=4.6){
      // arches of cut stone, one of them the way in
      const m=Math.max(1,Math.floor((l-.4)/2.75)),pt=(l-.4)/m,a=Math.min(1.08,pt/2-.36),way=Math.floor(rr(10)*m);
      for(let i=0;i<m;i++){const s=.2+pt*(i+.5),q={a:s-a,b:s+a,c:0,d:1.86,r:a*.78,deep:.34};holes.push(q);f.arch(q,.3,L.STONE);f.reveal(q.a,q.b,0,1.86,.34,...lower,.85,false);
        // (no top to an arch's sides)
        if(i===way){f.box(s-a,s+a,1.93,2.03,-.33,-.2,paint);f.box(s-.05,s+.05,0,1.96,-.33,-.22,paint);for(const k of[-1,1]){const g=s+k*a/2;f.box(g-a/2+.05,g+a/2-.05,0,.75,-.33,-.27,paint,0,.95);f.box(s+k*(a-.05)-.05,s+k*(a-.05)+.05,0,1.96,-.33,-.23,paint);f.box(s+k*.12-.02,s+k*.12+.02,.95,1.35,-.26,-.18,0x6d5524)}f.glass(s-a,s+a,.75,1.93,-.31,true);f.glass(s-a,s+a,2.03,1.86+a,-.31,false,4)}
        else{f.box(s-a,s+a,0,.55,-.34,-.2,paint);f.box(s-a,s+a,.55,.62,-.34,-.14,paint,0,1.2);f.glass(s-a,s+a,.62,1.93,-.3,true);f.box(s-a,s+a,1.93,2,-.33,-.24,paint);f.glass(s-a,s+a,2,1.86+a,-.3,false,4)}}
      const sw=Math.min(l-1,4.4);f.box(l/2-sw/2,l/2+sw/2,3.03,3.47,0,.09,paint,0,.8);quaySign(f,name,l/2-sw/2+.04,l/2+sw/2-.04,3.06,3.44,.095,paint,.8);
      for(let i=0;i<=m;i++){const s=clamp(.2+pt*i,.24,l-.24);if(i%2===0)lamp(s,2.35)}
    }else if(shop){
      // a timber shopfront; a wide house has its own door beside it
      const own=l>7.2,flip=rr(11)<.5,x0=own&&flip?1.95:.42,x1=own&&!flip?l-1.95:l-.42,dw=.98,dl=rr(12)<.5,a=dl?x0+.1:x1-.1-dw,b=a+dw,H=2.92;
      const q={a:x0,b:x1,c:0,d:H};f.reveal(x0,x1,0,H,.3,...lower,.8,false);
      const g0=dl?b:x0+.1,g1=dl?x1-.1:a,np=Math.max(1,Math.round((g1-g0)/1.5));
      f.box(g0-.05,g1+.05,0,.52,-.3,-.13,paint);f.box(g0-.05,g1+.05,.52,.6,-.3,-.07,paint,0,1.25);for(let i=0;i<np;i++){const e0=g0+(g1-g0)*i/np,e1=g0+(g1-g0)*(i+1)/np;f.box(e0+.12,e1-.12,.12,.42,-.13,-.105,paint,0,1.2)}
      f.glass(g0,g1,.6,2.4,-.2,true);for(let i=1;i<np;i++){const s=g0+(g1-g0)*i/np;f.box(s-.03,s+.03,.6,2.4,-.2,-.13,paint)}
      f.box(x0,x1,2.4,2.49,-.25,-.1,paint);f.glass(x0+.05,x1-.05,2.49,H,-.2,false,4);
      f.box(a,b,0,.62,-.3,-.26,paint,0,.9);f.glass(a+.08,b-.08,.62,2.3,-.27,true);for(const s of[a+.05,b-.05])f.box(s-.05,s+.05,0,2.4,-.3,-.2,paint);f.box(a,b,2.27,2.4,-.3,-.22,paint);f.box(dl?b-.19:a+.15,dl?b-.15:a+.19,.95,1.4,-.25,-.16,0x6d5524);f.box(a-.05,b+.05,0,.1,-.3,.06,L.STONE2,2);
      for(const s of[x0,x1]){f.box(s-.13,s+.09,0,H,0,.09,paint);f.box(s-.16,s+.12,0,.3,0,.13,paint,0,.9);f.box(s-.16,s+.12,H-.14,H,0,.14,paint,0,1.15)}
      f.box(x0-.16,x1+.12,H,H+.48,0,.12,paint,0,.85);f.box(x0-.22,x1+.18,H+.48,H+.58,0,.26,paint,0,1.15);
      quaySign(f,name,x0,x1,H+.03,H+.45,.125,paint,.85);
      if(rr(13)<.62){
        // the awning, let down over the pavement
        const c=pick(L.CLOTH,14),a0=x0-.05,a1=x1+.05,p=1.25,h0=H-.03,h1=2.36,k=Math.hypot(p,h0-h1),n1=(h0-h1)/k,n2=p/k,uv=[[a0,0],[a1,0],[a1,k],[a0,k]];
        f.put([[a0,h1,p+.1],[a1,h1,p+.1],[a1,h0,.1],[a0,h0,.1]],[0,n2,n1],uv,c,10);f.put([[a1,h1-.02,p+.1],[a0,h1-.02,p+.1],[a0,h0-.02,.1],[a1,h0-.02,.1]],[0,-n2,-n1],[uv[1],uv[0],uv[3],uv[2]],c,10,.8);
        f.put([[a0,h1-.2,p+.1],[a1,h1-.2,p+.1],[a1,h1,p+.1],[a0,h1,p+.1]],[0,0,1],uv,c,10);f.put([[a1,h1-.2,p+.09],[a0,h1-.2,p+.09],[a0,h1,p+.09],[a1,h1,p+.09]],[0,0,-1],[uv[1],uv[0],uv[3],uv[2]],c,10,.7);
        for(const[s,g]of[[a0,-1],[a1,1]])for(const e of[-1,1]){const t=[[s,h1,.1],[s,h1,p+.1],[s,h0,.1],[s,h0,.1]];f.put(e*g>0?(g<0?t:[t[1],t[0],t[2],t[2]]):(g<0?[t[1],t[0],t[2],t[2]]:t),[e*g>0?g:-g,0,0],[[.4,0],[.4,1],[.4,0],[.4,0]],c,10,.85)}
      }
      if(own)holes.push(door(flip?1.02:l-1.02));holes.push(q);holes.sort((e,g)=>e.a-g.a);
      if(rr(15)<.4){const p=f.at([dl?x1-.1:x0+.1,3.95,.62]);boards.push({name,p,n:FN[fs],arm:[dl?x1-.1:x0+.1,f]})}
    }else{
      // someone's home: a door, and windows behind iron bars
      const at=street?Math.floor(rr(16)*nb):Math.floor(rr(16)*nb);
      for(let i=0;i<nb;i++){const s=mid(i);
        if(i===at&&(street||rr(17)<.8)){holes.push(door(s));continue}
        const e={a:s-.5,b:s+.5,c:1.05,d:2.6};holes.push(e);f.reveal(e.a,e.b,e.c,e.d,.2,...lower);f.glass(e.a,e.b,e.c,e.d,-.17);frame(e.a,e.b,e.c,e.d);
        if(street){for(let k=0;k<7;k++){const g=e.a+.05+k*.15;f.wall(g-.01,g+.01,e.c,e.d,L.IRON,0,.03)}for(const g of[1.35,2.3])f.box(e.a-.03,e.b+.03,g-.015,g+.015,.01,.04,L.IRON)}else if(r()<.6)shutters(e.a,e.b,e.c,e.d)}
    }
    f.pierced(0,l,-.6,G,holes,...lower);
    if(street){
      const e=3.6,s0=o.ends.includes(fs)||(o.ends[0]&&fs!=="n")||(o.ends[1]&&fs==="n")?-e:0,s1=o.ends.includes(fs)||(o.ends[1]&&fs!=="n")||(o.ends[0]&&fs==="n")?l+e:l;
      const m=[[s0,0,e],[s1,0,e],[s1,0,0],[s0,0,0]],p=m.map(a=>{const q=f.at(a);q[1]=meshH(q[0],q[2])+.045;return q});K.quad(p,[0,1,0],p.map(a=>[a[0]-655,a[2]-30]),L.STONE2,2,.9);
      if(shop){const q=f.at([l/2,0,2.1]);QUAY.pools.push({x:q[0],z:q[2],r:Math.min(4.2,l*.55)})}
    }
    if(lower[1]!==2){const cut=[...holes].filter(q=>q.c<.3);let s=0;for(const q of[...cut,{a:l,b:l}]){if(q.a-.18-s>.1)f.box(s,q.a-.18,-.3,.62,0,.05,L.STONE2,2);s=q.b+.18}}
    /* ---- the floors above */
    f.box(0,l,G-.08,G+.08,0,.1,trim);if(style==="merchant")f.box(0,l,G+.08,G+.14,0,.06,trim);
    const wide=style==="merchant"&&street&&nb>1,gal=style==="gallery"&&street&&l>4.4,g0=gal?Math.max(.5,mid(0)-.75):0,g1=gal?l-g0:0,gf=gal?Math.min(fl-1,2):0;
    for(let i=1;i<fl;i++){
      const b=G+F*(i-1),up=[];
      if(i<=gf){f.wall(0,l,b,b+F,...upper);continue}
      for(let j=0;j<nb;j++){
        const s=mid(j),tall=street&&(i===1?style==="merchant"||style==="stone"||rr(30+j)<.4:rr(40+i*7+j)<.16),hw=style==="brick"?.52:.48+.06*rr(2),c=b+(tall?.12:.92),e=b+(i===fl-1&&fl>2?2.35:2.5),q={a:s-hw,b:s+hw,c,d:e,r:style==="brick"?.16:0,deep:.2};
        up.push(q);f.reveal(q.a,q.b,c,e,.2,...upper);f.glass(q.a,q.b,c,e+(q.r||0),-.17);
        if(style==="brick"){f.arch(q,.24,L.TRIM,0);f.box(q.a-.12,q.b+.12,c-.12,c,0,.12,L.TRIM)}
        else if(style==="lime"){f.box(q.a-.16,q.b+.16,e,e+.17,-.02,.05,L.TIMBER,5,1,true);if(!tall)f.box(q.a-.1,q.b+.1,c-.09,c,0,.13,trim)}
        else{frame(q.a,q.b,c,e,.13,!tall);if(style==="merchant"&&i===1&&street)f.box(q.a-.24,q.b+.24,e+.17,e+.26,0,.22,trim)}
        if(tall&&!(wide&&i===1)){if(style==="brick"||r()<.35)rail(q.a-.04,q.b+.04,c-.02,.1,false);else balcony(s-.95,s+.95,b+.1)}
        else if(!tall&&street&&r()<.26)flowers(q.a,q.b,c);
        if(style!=="brick"&&(style!=="stone"||r()<.5))shutters(q.a,q.b,c,e);
      }
      f.pierced(0,l,b,b+F+(i===fl-1?.12:0),up,...upper);
      if(wide&&i===1)balcony(mid(0)-.95,mid(nb-1)+.95,b+.1);
      if(i<fl-1&&(style==="merchant"||style==="brick"))f.box(0,l,b+F-.07,b+F+.05,0,.07,trim);
    }
    if(gal){
      // the gallery: a glazed timber bay hung on the front, the harbour towns' way of keeping warm
      const p=.68,b=G+.14,t=G+F*gf-.02,m=Math.round((g1-g0)/.95),W=R(6)<.55?0x8c877a:paint,sash=(h0,h1)=>{for(let i=0;i<m;i++)f.glass(g0+(g1-g0)*i/m,g0+(g1-g0)*(i+1)/m,h0,h1,p-.05,false,4);for(const[s,g]of[[g0,-1],[g1,1]]){const i=quayPane++%96*2,q=[[s,h0,g<0?0:p],[s,h0,g<0?p:0],[s,h1,g<0?p:0],[s,h1,g<0?0:p]];f.put(q,[g,0,0],[[i,0],[i+1,0],[i+1,1],[i,1]],[p/5,(h1-h0)/5,.5],7)}};
      for(let i=0;i<=Math.max(1,Math.round((g1-g0)/1.6));i++){const s=g0+.14+(g1-g0-.28)*i/Math.max(1,Math.round((g1-g0)/1.6));f.box(s-.07,s+.07,b-.25,b-.1,0,p-.04,L.TIMBER,5)}
      f.box(g0-.05,g1+.05,b-.1,b+.02,0,p+.05,W,0,.9);
      for(let i=0;i<gf;i++){const c=b+F*i,e=i===gf-1?t:b+F*(i+1)-.02;f.box(g0,g1,c,c+.82,0,p,W);f.box(g0-.04,g1+.04,c+.82,c+.9,0,p+.05,W,0,1.1);for(let j=0;j<m;j++){const s=g0+(g1-g0)*j/m;f.box(s+.12,s+(g1-g0)/m-.12,c+.16,c+.7,p,p+.03,W,0,1.08)}
        sash(c+.9,e-.22);for(let j=0;j<=m;j++){const s=clamp(g0+(g1-g0)*j/m,g0+.045,g1-.045);f.box(s-.045,s+.045,c+.9,e-.2,p-.07,p+.01,W)}for(const s of[g0,g1-.08])f.box(s,s+.08,c+.9,e-.2,0,.08,W);f.box(g0-.02,g1+.02,e-.22,e,0,p+.02,W)}
      f.box(g0-.14,g1+.14,t,t+.12,0,p+.17,W,0,1.1);f.put([[g0-.14,t+.12,p+.17],[g1+.14,t+.12,p+.17],[g1+.14,t+.42,0],[g0-.14,t+.42,0]],[0,.94,.34],[[g0,1],[g1,1],[g1,0],[g0,0]],o.tile,4);
      for(const[s,g]of[[g0-.14,-1],[g1+.14,1]]){const q=[[s,t+.12,0],[s,t+.12,p+.17],[s,t+.42,0],[s,t+.42,0]];f.put(g<0?q:[q[1],q[0],q[2],q[2]],[g,0,0],[[0,0],[1,0],[0,.3],[0,.3]],W,0)}
    }
    // cut stones up the corners
    if(street&&(style==="merchant"||style==="brick"))for(const k of[0,1])for(let i=0,h=G+.18;h<top-.5;h+=.42,i++){const t=i%2?.44:.28;f.box(k?l-t:0,k?l:t,h,h+.39,0,.045,L.STONE,2,.85+.25*rnd(i,seed+k))}
    // a downpipe at the join with next door
    if(q0<.5){f.box(.03,.12,0,top-.1,.02,.11,L.IRON,0,1.6);for(let h=1;h<top;h+=2.4)f.box(.01,.14,h,h+.06,.02,.13,L.IRON)}
    // the top of the wall
    if(o.roof){for(let s=.28;s<l;s+=.56)f.box(s-.05,s+.05,top+.02,top+.16,0,.44,L.TIMBER,5,.9,false,false);if(style==="merchant")f.box(0,l,top-.3,top-.1,0,.12,trim)}
    else{
      f.box(0,l,top-.34,top-.2,0,.1,trim);for(let s=.2;s<l;s+=.34)f.box(s-.07,s+.07,top-.2,top-.06,0,.2,trim,0,.92,false,false);f.box(-.02,l+.02,top-.06,top+.08,0,.3,trim);f.box(-.02,l+.02,top+.08,top+.14,0,.36,trim,0,1.05);
    }
  };
  front(o.street,"street");front(o.inner,"yard");for(const e of o.ends)if(e)front(e,"street");
  // the walls shared with next door, seen where it is lower
  for(const e of"nswe")if(e!==o.street&&e!==o.inner&&!o.ends.includes(e)){const{l,f}=side(e);f.wall(0,l,-.6,top,wash,1)}
  quayRoof(K,o,top,wash,style==="brick"?upper:null,R);
  return boards;
}
// name i along a board from s0 to s1 and h0 to h1. The letters keep their proportions: a board more than 8 times as wide as
// it is high has the name in its middle and stays plain at both ends (it used to stretch the letters, by 3.4 at most)
function quaySign(f,i,s0,s1,h0,h1,o,paint,k){
  const m=(s0+s1)/2,w=Math.min((s1-s0)/2,(h1-h0)*4),put=(a,b,uv)=>f.put([[a,h0,o],[b,h0,o],[b,h1,o],[a,h1,o]],[0,0,1],uv,paint,9,k);
  put(m-w,m+w,quaySignUV(i,2*w/(h1-h0)));
  if(m-w-s0>.01){const bare=[0,1,2,3].map(()=>[.0005,.999]);put(s0,m-w,bare);put(m+w,s1,bare)}
}
// the part of the lettering for a board `ratio` times as wide as it is high
function quaySignUV(i,ratio){const u=i%4/4,v=1-((i>>2)+1)/8,w=Math.min(1,ratio/8)/8;return[[u+.125-w,v],[u+.125+w,v],[u+.125+w,v+.125],[u+.125-w,v+.125]]}
function quayRoof(K,o,top,wash,brick,R){
  const L=QUAY_LOOK,{cx,cz,w,d,y,roof,tile}=o,Y=y+top,end=brick||[wash,1];
  const stack=(x,z,h0,h1)=>{const W=brick?[brick[0],3]:[wash,1];
    for(const[nx,nz]of[[0,-1],[0,1],[-1,0],[1,0]]){const f=K.face(x+nx*.36-nz*.36,z+nz*.36+nx*.36,0,nx,nz,x);f.wall(0,.72,h0,h1,...W);f.box(-.08,.8,h1,h1+.13,0,.08,L.TRIM)}
    const t=K.face(x-.44,z+.44,h1+.13,0,1);t.put([[0,0,0],[.88,0,0],[.88,0,-.88],[0,0,-.88]],[0,1,0],[[0,0],[1,0],[1,1],[0,1]],L.TRIM,0,.8);
    for(const k of[-.17,.17])for(const[nx,nz]of[[0,-1],[0,1],[-1,0],[1,0]])K.face(x+k+nx*.1-nz*.1,z+nz*.1+nx*.1,h1+.13,nx,nz).wall(0,.2,0,.42,tile,0)};
  if(!roof){
    // a terrace behind a parapet, with the head of the stairs
    const ph=.62+.4*R(50),t=.26,F=K.face(cx-w/2,cz+d/2,Y,0,1);
    F.put([[0,.1,0],[w,.1,0],[w,.1,-d],[0,.1,-d]],[0,1,0],[[0,0],[w,0],[w,d],[0,d]],0x6a4630,2);
    for(const[nx,nz]of[[0,-1],[0,1],[-1,0],[1,0]]){const l=nz?w:d,f=K.face(cx+nx*w/2-nz*l/2,cz+nz*d/2+nx*l/2,Y,nx,nz,cx);
      f.wall(0,l,0,ph,...end);const g=K.face(cx+nx*(w/2-t)+nz*l/2,cz+nz*(d/2-t)-nx*l/2,Y,-nx,-nz,cx);g.wall(t,l-t,0,ph,wash,1);
      f.box(-.04,l+.04,ph,ph+.1,-t-.05,.06,L.TRIM);const b=K.face(cx+nx*(w/2-t-.05)+nz*l/2,cz+nz*(d/2-t-.05)-nx*l/2,Y,-nx,-nz);b.wall(t,l-t,ph,ph+.1,L.TRIM,0);
      const m=Math.max(2,Math.round(l/3.2));for(let i=0;i<=m;i++){const s=clamp(l*i/m,.2,l-.2);f.box(s-.2,s+.2,-.02,ph+.16,-.02,.05,L.TRIM)}}
    const hx=cx+(R(51)-.5)*(w-4),hz=cz+(R(52)-.5)*(d-5);
    for(const[nx,nz]of[[0,-1],[0,1],[-1,0],[1,0]]){const l=nz?2.2:2.8,f=K.face(hx+nx*1.1-nz*l/2,hz+nz*1.4+nx*l/2,Y,nx,nz,cx+3);f.wall(0,l,0,2.3,wash,1);f.box(-.12,l+.12,2.3,2.44,0,.12,L.TRIM);if(nz>0){f.wall(.6,1.5,.1,2.05,L.DOOR[1],5,.02)}}
    K.face(hx-1.22,hz+1.52,Y,0,1).put([[0,2.44,0],[2.44,2.44,0],[2.44,2.44,-3.04],[0,2.44,-3.04]],[0,1,0],[[0,0],[2.4,0],[2.4,3],[0,3]],tile,4);
    return;
  }
  const ax=roof===1,span=ax?d:w,len=ax?w:d,rh=span/2*(.36+.1*R(53));quaySlopes(K,cx,cz,Y,ax,span,len,rh,tile,end);
  if(R(54)<.72){const s=(R(55)-.5)*len*.6,q=span*.2*(R(56)<.5?-1:1),x=cx+(ax?s:q),z=cz+(ax?q:s);stack(x,z,Y+rh*.3,Y+rh+.75)}
}
// two slopes of clay tiles running back from the eaves to a ridge, len long; ax: the ridge runs along x. rh is how high it
// rises over half of span. end: the gables' colour and part, or null where the building has its own
function quaySlopes(K,cx,cz,Y,ax,span,len,rh,tile,end){
  const pt=rh/(span/2),out=.5,k=Math.hypot(1,pt);
  for(const g of[-1,1]){
    const nx=ax?0:g,nz=ax?g:0,f=K.face(cx+nx*span/2-nz*len/2,cz+nz*span/2+nx*len/2,Y,nx,nz,cx*.7),l=(span/2+out)*k,a=-.1,b=len+.1,e0=.16-out*pt,e1=.16+rh,n=[0,1/k,pt/k];
    const rows=3,cut=Math.max(2,Math.min(8,Math.round(len/3)));
    for(let i=0;i<rows;i++)for(let j=0;j<cut;j++){const v0=i/rows,v1=(i+1)/rows,u0=a+(b-a)*j/cut,u1=a+(b-a)*(j+1)/cut,H=v=>e0+(e1-e0)*v+.07,O=v=>out-(span/2+out)*v,sag=(u,v)=>-.05*Math.sin(Math.PI*(u-a)/(b-a))*Math.sin(Math.PI*v*.8+.3);
      f.put([[u0,H(v0)+sag(u0,v0),O(v0)],[u1,H(v0)+sag(u1,v0),O(v0)],[u1,H(v1)+sag(u1,v1),O(v1)],[u0,H(v1)+sag(u0,v1),O(v1)]],n,[[u0,v0],[u1,v0],[u1,v1],[u0,v1]].map(q=>[q[0]+f.salt,l*(1-q[1])]),tile,4)}
    f.put([[a,e0-.05,out],[b,e0-.05,out],[b,e0+.05,out],[a,e0+.05,out]],[0,0,1],[[a,.02],[b,.02],[b,.12],[a,.12]],tile,4,.75);
    f.put([[a,e0-.05,out],[a,.11,0],[b,.11,0],[b,e0-.05,out]],[0,-1,0],[[0,a],[out,a],[out,b],[0,b]],QUAY_LOOK.TIMBER,5,.8);
    // the gutter
    f.box(a,b,e0-.06,e0+.05,out,out+.1,QUAY_LOOK.IRON,0,1.6);
    // the gable at the right-hand end of this slope, and its edge
    const r=K.face(cx+(ax?g*len/2:-g*0),cz+(ax?0:-g*len/2),Y,ax?g:0,ax?0:-g,cz);if(end)r.put([[-span/2,0,0],[span/2,0,0],[0,rh+.12,0],[0,rh+.12,0]],[0,0,1],[[0,5],[span,5],[span/2,5+rh],[span/2,5+rh]],...end);
    for(const h of[-1,1]){const q=[[h*(span/2+out),e0-.05,.1],[h*(span/2+out),e0+.08,.1],[0,e1+.09,.1],[0,e1-.05,.1]];r.put(h<0?[q[0],q[3],q[2],q[1]]:q,[0,0,1],[[0,0],[4,0],[4,.12],[0,.12]],tile,4,.8)}
  }
  const c=K.face(cx-(ax?len/2+.12:0),cz+(ax?0:len/2+.12),Y,ax?0:1,ax?1:0);
  {const l=len+.24,h=.2+rh;for(const g of[-1,1]){const q=[[0,h,g*.17],[l,h,g*.17],[l,h+.15,0],[0,h+.15,0]];c.put(g>0?q:[q[1],q[0],q[3],q[2]],[0,.7,g*.7],[[0,0],[l,0],[l,.2],[0,.2]],tile,4,.85)}}
}
// the lookout on the corner houses by the west gate: open arches all round under a roof of its own
function quayLookout(K,cx,cz,y,wash,tile,W=5,H=3.1,part=1,at=[1.4,3.6],a=.78,rise=1.45){
  const L=QUAY_LOOK;
  for(const[nx,nz]of[[0,-1],[0,1],[-1,0],[1,0]]){
    const f=K.face(cx+nx*W/2-nz*W/2,cz+nz*W/2+nx*W/2,y,nx,nz,cx),holes=at.map(s=>({a:s-a,b:s+a,c:.95,d:H-1.35,r:a*.92,deep:.34}));
    for(const q of holes){f.arch(q,.2,L.TRIM,0);f.reveal(q.a,q.b,q.c,q.d,.34,wash,part,.9,false);f.box(q.a-.08,q.b+.08,.86,.97,-.36,.1,L.TRIM)}
    f.pierced(0,W,-.2,H,holes,wash,part);
    // the inside of the same wall
    const g=K.face(cx+nx*(W/2-.34)+nz*W/2,cz+nz*(W/2-.34)-nx*W/2,y,-nx,-nz,cx);g.pierced(.34,W-.34,-.2,H,holes.map(q=>({...q,a:W-q.b,b:W-q.a,deep:.01})).sort((a,b)=>a.a-b.a),wash,part);
    f.box(-.1,W+.1,H,H+.16,0,.18,L.TRIM);for(let s=.25;s<W;s+=.5)f.box(s-.05,s+.05,H+.16,H+.28,0,.46,L.TIMBER,5);
    const e=.55,l=W/2+e,h=rise,k=Math.hypot(l,h);f.put([[-e,H+.3,e],[W+e,H+.3,e],[W/2,H+.3+h,-W/2],[W/2,H+.3+h,-W/2]],[0,l/k,h/k],[[0,k],[W+2*e,k],[W/2+e,0],[W/2+e,0]],tile,4);
    f.put([[-e,H+.2,e],[W+e,H+.2,e],[W+e,H+.3,e],[-e,H+.3,e]],[0,0,1],[[0,0],[6,0],[6,.1],[0,.1]],tile,4,.75);f.put([[-e,H+.2,e],[0,H+.28,0],[W,H+.28,0],[W+e,H+.2,e]],[0,-1,0],[[0,0],[.5,0],[.5,W],[0,W]],L.TIMBER,5,.8);
  }
  K.face(cx-W/2,cz+W/2,y,0,1).put([[0,.02,0],[W,.02,0],[W,.02,-W],[0,.02,-W]],[0,1,0],[[0,0],[W,0],[W,W],[0,W]],0x6a4630,2);
}
/* The three warehouses by the gym: a sail loft in limewash, an engine works in brick with stepped gables, and a boatbuilder's in
   painted boards. w runs along x, the gables face the street (west) and the harbour (east); h to the eaves, rh from there to
   the ridge. */
function quayWarehouse(K,i,cx,cz,w,d,h,rh,y){
  const L=QUAY_LOOK,sail=i===0,works=i===1,skin=sail?[0x7e7767,1]:works?[0x5a3c20,3]:[0x14293a,5],paint=[0x0c241c,0x101d22,0x7b7564][i],trim=works?0x7b715e:sail?L.STONE:0x7b7564,slope=rh/(d/2),line=s=>h+Math.max(0,d/2-Math.abs(s-d/2))*slope;
  const boards=i===2;
  // a wall, or boards laid along it
  const clad=(f,s0,s1,h0,h1)=>{if(!boards){f.wall(s0,s1,h0,h1,...skin);return}f.put([[s0,h0,0],[s1,h0,0],[s1,h1,0],[s0,h1,0]],[0,0,1],[[h0,s0],[h0,s1],[h1,s1],[h1,s0]],...skin)};
  const holed=(f,s0,s1,h0,h1,holes)=>{if(!boards){f.pierced(s0,s1,h0,h1,holes,...skin);return}let s=s0;for(const q of holes){clad(f,s,q.a,h0,h1);if(q.c>h0)clad(f,q.a,q.b,h0,q.c);if(q.d<h1)clad(f,q.a,q.b,q.d,h1);s=q.b}clad(f,s,s1,h0,h1)};
  // a window in its opening, dressed to suit the building
  const win=(f,q,kind=4)=>{f.reveal(q.a,q.b,q.c,q.d,.26,...(boards?[trim,0]:skin),.9,true);f.glass(q.a,q.b,q.c,q.d+(q.r||0),-.22,false,kind);
    if(q.r){f.arch(q,.3,works?0x6a3a22:L.STONE,works?0:2);f.box(q.a-.16,q.b+.16,q.c-.15,q.c,0,.18,trim)}
    else{const t=boards?.16:.2;f.box(q.a-t,q.a,q.c,q.d,0,.06,trim);f.box(q.b,q.b+t,q.c,q.d,0,.06,trim);f.box(q.a-t-.05,q.b+t+.05,q.d,q.d+.2,0,.1,trim);f.box(q.a-t-.05,q.b+t+.05,q.c-.14,q.c,0,.17,trim)}};
  // plank doors with iron straps, hung in an opening; braced on the boatyard
  const doors=(f,a,b,c,e,col,o=-.2)=>{f.put([[a,c,o],[b,c,o],[b,e,o],[a,e,o]],[0,0,1],[[a,c],[b,c],[b,e],[a,e]],col,5);const m=(a+b)/2;f.box(m-.03,m+.03,c,e,o,o+.05,L.IRON);
    for(const k of[-1,1]){const g=k<0?a:m,l=(b-a)/2;for(const t of[.16,.84]){const v=c+(e-c)*t;f.box(g+.08,g+l-.08,v-.06,v+.06,o,o+.04,boards?trim:L.IRON)}
      if(boards){const x0=g+.12,x1=g+l-.12,h0=c+(e-c)*.18,h1=c+(e-c)*.82,q=k<0?[[x0,h0],[x0+.2,h0],[x1,h1],[x1-.2,h1]]:[[x1-.2,h0],[x1,h0],[x0+.2,h1],[x0,h1]];f.put(q.map(e=>[e[0],e[1],o+.035]),[0,0,1],q,trim,0);f.box(g+.05,g+.2,c,e,o,o+.05,trim);f.box(g+l-.2,g+l-.05,c,e,o,o+.05,trim)}
      f.box(m+k*.2-.03,m+k*.2+.03,c+1,c+1.4,o,o+.1,0x4a4030)}};
  for(const g of[-1,1]){
    const f=K.face(cx+g*w/2,cz+g*d/2,y,g,0,cz),M=d/2,street=g<0;
    // the way in, then the gable's windows: low ones either side, lofts above
    const way=boards?{a:M-3.1,b:M+3.1,c:0,d:4.3,r:0,deep:.3}:{a:M-2.1,b:M+2.1,c:0,d:3.1,r:1,deep:.34};
    const low=works?[3.6,7.5,20.5,24.4].map(s=>({a:s-1.15,b:s+1.15,c:1.35,d:5.1,r:1.05,deep:.26})):sail?[3.4,6.4,9.4,18.6,21.6,24.6].map(s=>({a:s-.62,b:s+.62,c:1.3,d:3.35,r:.22,deep:.26})):[4.2,7.6,20.4,23.8].map(s=>({a:s-1.05,b:s+1.05,c:1.5,d:3.1,r:0,deep:.26}));
    const row=[...low,way].sort((a,b)=>a.a-b.a),split=sail?4.4:h-.05;
    holed(f,0,d,-.6,split,row);
    if(sail){
      // the loft: a second row of tall windows, and a door for hauling canvas in
      const loft=[3.4,6.4,9.4,18.6,21.6,24.6].map(s=>({a:s-.62,b:s+.62,c:5,d:6.75,r:.22,deep:.26})),haul={a:M-1.25,b:M+1.25,c:4.75,d:7.05,r:0,deep:.26};
      holed(f,0,d,split,h,[...loft,haul].sort((a,b)=>a.a-b.a));loft.forEach(q=>win(f,q,0));f.reveal(haul.a,haul.b,haul.c,haul.d,.26,...skin);doors(f,haul.a,haul.b,haul.c,haul.d,paint);
      f.box(haul.a-.3,haul.b+.3,haul.c-.16,haul.c,0,.5,L.TIMBER,5,1,true);f.box(haul.a-.3,haul.b+.3,haul.d,haul.d+.24,0,.08,L.TIMBER,5,1,true);f.box(0,d,split-.06,split+.1,0,.1,trim)}
    low.forEach(q=>win(f,q,works?4:boards?4:0));
    f.reveal(way.a,way.b,0,way.d,.3,...(boards?[trim,0]:skin),.85,false);
    if(way.r){f.arch(way,.46,L.STONE);doors(f,way.a,way.b,0,3.05,paint,-.26);f.box(way.a,way.b,3.05,3.18,-.3,-.16,paint);f.glass(way.a,way.b,3.18,way.d+way.r,-.26,false,4);for(const s of[way.a,way.b])for(let j=0;j<7;j++){const t=j%2?.52:.36;f.box(s===way.a?s-t:s,s===way.a?s:s+t,j*.45,j*.45+.43,0,.07,L.STONE,2,.85+.25*rnd(j,i+s))}}
    else{doors(f,way.a,way.b,0,4.3,0x1b3a4c,-.22);f.box(way.a-.24,way.a,0,4.3,0,.08,trim);f.box(way.b,way.b+.24,0,4.3,0,.08,trim);f.box(way.a-1.6,way.b+1.6,4.32,4.46,0,.16,L.IRON);f.box(way.a-.24,way.b+.24,4.46,4.72,0,.1,trim)}
    // the gable itself, a strip at a time so its opening can be left out
    const eye=sail?{a:M-.95,b:M+.95,c:h+.78,d:h+2.2}:works?{a:M-1.3,b:M+1.3,c:h+.4,d:h+1.55,r:1.2,deep:.26}:{a:M-1.2,b:M+1.2,c:h+.35,d:h+1.75};
    const strip=(s0,s1,b0,b1,t0,t1)=>f.put([[s0,b0,0],[s1,b1,0],[s1,t1,0],[s0,t0,0]],[0,0,1],boards?[[b0,s0],[b1,s1],[t1,s1],[t0,s0]]:[[s0+f.salt,b0],[s1+f.salt,b1],[s1+f.salt,t1],[s0+f.salt,t0]],...skin);
    if(works){
      // stepped up to the ridge, a stone on every step
      const n=6,st=(M-1.5)/n;for(let j=0;j<=n;j++){const H=h+.5+(rh+.35)*j/n,s0=j*st,s1=j===n?M:(j+1)*st;for(const k of[-1,1]){const a=k<0?s0:d-s1,b=k<0?s1:d-s0,x0=Math.max(a,Math.min(b,eye.a)),x1=Math.min(b,Math.max(a,eye.b));
          if(k<0){strip(a,x0,split,split,H,H);if(x0<b&&j<n)strip(x0,b,eye.d+eye.r+.02,eye.d+eye.r+.02,H,H)}else{strip(x1,b,split,split,H,H);if(x1>a&&j<n)strip(a,x1,eye.d+eye.r+.02,eye.d+eye.r+.02,H,H)}
          f.box(a-(k<0?.06:0),b+(k<0?0:.06),H,H+.15,-.5,.09,trim,0,1,false,true);if(j<n)f.put(k<0?[[b,H,-.45],[b,H,0],[b,H+(rh+.35)/n,0],[b,H+(rh+.35)/n,-.45]].map(e=>[e[0],e[1],e[2]]):[[a,H,0],[a,H,-.45],[a,H+(rh+.35)/n,-.45],[a,H+(rh+.35)/n,0]],[k<0?-1:1,0,0],[[0,H],[.45,H],[.45,H+1],[0,H+1]],...skin)}}
      f.pierced(eye.a,eye.b,split,eye.d+eye.r+.03,[eye],...skin);win(f,eye);strip(M-1.5,M+1.5,eye.d+eye.r+.02,eye.d+eye.r+.02,h+.85+rh,h+.85+rh);
      for(let s=.3;s<d;s+=.62)f.box(s-.14,s+.14,h-.5,h-.24,0,.14,skin[0],0,1.2,false,false);f.box(-.05,d+.05,h-.24,h-.04,0,.2,trim);
    }else{
      const t=s=>line(s)+.06;strip(0,eye.a,split===h-.05?split:h,split===h-.05?split:h,t(0),t(eye.a));strip(eye.b,d,split===h-.05?split:h,split===h-.05?split:h,t(eye.b),t(d));strip(eye.a,M,eye.d,eye.d,t(eye.a),t(M));strip(M,eye.b,eye.d,eye.d,t(M),t(eye.b));clad(f,eye.a,eye.b,split===h-.05?split:h,eye.c);
      f.reveal(eye.a,eye.b,eye.c,eye.d,.26,...(boards?[trim,0]:skin));if(sail)doors(f,eye.a,eye.b,eye.c,eye.d,paint);else win(f,eye);
      // boards along the edges of the gable
      if(boards)for(const k of[-1,1]){const e=[[M+k*(M+.4),h-.4*slope-.12],[M+k*(M+.4),h-.4*slope+.2],[M,h+rh+.24],[M,h+rh-.12]],p=e.map(q=>[q[0],q[1],.16]);f.put(k<0?[p[0],p[3],p[2],p[1]]:p,[0,0,1],[[0,0],[1,0],[1,1],[0,1]],trim,0)}
    }
    // the hoist over the loft
    if(!works){const b=h+rh*.72;f.box(M-.13,M+.13,b,b+.28,0,1.7,L.TIMBER,5,1,false,true);f.box(M-.1,M+.1,b-.26,b,1.3,1.5,L.IRON);f.box(M-.015,M+.015,b-1.7,b-.26,1.385,1.415,L.IRON);}
    // stone at the foot, corners, the name over the door and its lamps
    for(const[a,b]of[[0,way.a-(boards?.24:.55)],[way.b+(boards?.24:.55),d]]){f.box(a,b,-.4,.95,0,.09,L.STONE2,2);f.box(a,b,.95,1.05,0,.14,trim)}
    if(boards)for(const s of[0,d-.3])f.box(s,s+.3,1.05,h,0,.07,trim);else for(const k of[0,1])for(let j=0,v=1.08;v<h-.5;v+=.5,j++){const t=j%2?.95:.62;f.box(k?d-t:0,k?d:t,v,v+.47,0,.07,works?0x6a3a22:L.STONE,works?3:2,.85+.25*rnd(j,i*3+k))}
    if(street){const s=boards?5:works?5.2:4.6,b=boards?5.1:works?4.85:7.36,t=boards?.95:works?.85:.68;{f.box(M-s/2-.1,M+s/2+.1,b-.1,b+t+.1,0,.12,paint,0,.7);quaySign(f,16+i,M-s/2,M+s/2,b,b+t,.125,paint,.7);for(const k of[-1,1])quayLamp(f,M+k*(s/2-.5),b+t+.28,1.3)}
      for(const k of[-1,1])quayLamp(f,M+k*(boards?3.8:2.95),3.35,1.4);const p=f.at([M,0,2]);QUAY.pools.push({x:p[0],z:p[2],r:4})}
  }
  // the long sides
  for(const g of[-1,1]){
    const f=K.face(cx-g*w/2,cz+g*d/2,y,0,g,cx),n=works?7:sail?11:8,pt=w/n,holes=[];
    for(let k=0;k<n;k++){const s=pt*(k+.5);holes.push(works?{a:s-1.35,b:s+1.35,c:4.2,d:5.9,r:1,deep:.26}:sail?{a:s-.66,b:s+.66,c:4.95,d:6.7,r:.22,deep:.26}:{a:s-1.5,b:s+1.5,c:4.35,d:5.75,r:0,deep:.26})}
    holed(f,0,w,-.6,h,holes);holes.forEach(q=>win(f,q,sail?0:4));
    f.box(0,w,-.4,.95,0,.09,L.STONE2,2);f.box(0,w,.95,1.05,0,.14,trim);
    for(let k=0;k<=n;k++){const s=clamp(pt*k,.4,w-.4);if(works){f.box(s-.4,s+.4,1.05,h-.5,0,.16,skin[0],3,.96)}else if(boards)f.box(s-.12,s+.12,1.05,h,0,.06,trim);else if(k%2===0)f.box(s-.3,s+.3,1.05,h-.1,0,.12,L.STONE,2)}
    if(works){for(let s=.3;s<w;s+=.62)f.box(s-.14,s+.14,h-.5,h-.24,0,.14,skin[0],0,1.2,false,false);f.box(0,w,h-.24,h-.04,0,.2,trim)}
    for(const s of[2.2,w-2.2]){f.box(s-.07,s+.07,0,h-.05,.03,.17,L.IRON,0,1.6);f.box(s-.1,s+.1,h-.35,h-.02,.05,.4,L.IRON,0,1.6)}
  }
  quaySlopes(K,cx,cz,y+h-.12,true,d,works?w-1:w,rh,works?0x3b3a37:boards?0x33383a:L.TILE[2],null);
  // along the ridge: a glazed lantern, and the works' stack or the lofts' skylights
  const R=y+h+rh,box=(x,z,b,W,D,H,c,part,k=1)=>{for(const[nx,nz]of[[0,-1],[0,1],[-1,0],[1,0]]){const l=nz?W:D;K.face(x+nx*W/2-nz*l/2,z+nz*D/2+nx*l/2,b,nx,nz,x).wall(0,l,0,H,c,part,0,k)}K.face(x-W/2,z+D/2,b,0,1).put([[0,H,0],[W,H,0],[W,H,-D],[0,H,-D]],[0,1,0],[[0,0],[W,0],[W,D],[0,D]],c,part,k)};
  if(!sail){const l=boards?16:28;for(const g of[-1,1]){const f=K.face(cx-g*l/2,cz+g*1.3,R-.7,0,g,cx);f.wall(0,l,0,1.5,paint,0);const m=Math.round(l/1.9);for(let k=0;k<m;k++)f.glass(l*k/m+.09,l*(k+1)/m-.09,.68,1.36,.02,false,4)}
    for(const g of[-1,1]){const f=K.face(cx+g*l/2,cz+g*1.3,R-.7,g,0,cx);f.wall(0,2.6,0,1.5,paint,0)}quaySlopes(K,cx,cz,R+.72,true,2.6,l,.62,works?0x3b3a37:0x33383a,[paint,0])}
  else for(const x of[-15,-5,5,15])for(const g of[-1,1]){
    // dormers down both slopes
    const f=K.face(cx+x-g*1,cz+g*(d/2-3.4),y+h+3.4*slope-.35,0,g,cx);f.wall(0,2,0,1.75,0x7e7767,1);f.glass(.35,1.65,.55,1.55,.03);f.box(.22,1.78,.42,.55,0,.12,trim);for(const s of[.22,1.65])f.box(s,s+.13,.55,1.55,0,.07,trim);f.box(-.15,2.15,1.75,1.87,0,.28,trim);
    for(const[k,q]of[[-1,[[0,0,-3],[0,0,0],[0,1.8,0],[0,1.8,-3]]],[1,[[2,0,0],[2,0,-3],[2,1.8,-3],[2,1.8,0]]]])f.put(q,[k,0,0],[[0,0],[3,0],[3,1.8],[0,1.8]],0x7e7767,1);
    f.put([[-.15,1.87,.28],[2.15,1.87,.28],[2.15,2.35,-3.4],[-.15,2.35,-3.4]],[0,.99,.13],[[0,3.7],[2.3,3.7],[2.3,0],[0,0]],L.TILE[2],4)}
  if(works){const x=cx+14,z=cz-6,b=y+h+rh-6*slope-.4;box(x,z,b,1.7,1.7,7.2,0x5a3c20,3);for(const q of[1.2,6.2,7.1])box(x,z,b+q,2,2,.26,trim,0);box(x,z,b+7.36,1.3,1.3,.5,L.IRON,0)}
  if(sail){const x=cx-19,z=cz+4,b=y+h+rh-4*slope-.3;box(x,z,b,1.1,1.1,2.1,0x7e7767,1);box(x,z,b+2.1,1.3,1.3,.16,trim,0)}
  if(boards){const x=cx-15,z=cz-4,b=y+h+rh-4*slope-.3;box(x,z,b,.9,.9,1.9,0x5a3c20,3);box(x,z,b+1.9,1.1,1.1,.14,trim,0)}
}
// a plank crate, s across, turned by a
function quayCrate(K,x,z,y,s,a){
  const W=0x6e5433,u=[Math.cos(a)*s/2,Math.sin(a)*s/2];
  for(let k=0;k<4;k++){const t=a+k*Math.PI/2,nx=Math.sin(t),nz=Math.cos(t),f=K.face(x+(nx-nz)*s/2,z+(nz+nx)*s/2,y,nx,nz,k*3+s);f.wall(0,s,0,s,W,5);
    for(const h of[0,s-.11])f.box(0,s,h,h+.11,0,.03,W,5,1.25,true,true,false);for(const q of[0,s-.11])f.box(q,q+.11,.11,s-.11,0,.03,W,5,1.25,false,false)}
  const p=[[-1,1],[1,1],[1,-1],[-1,-1]].map(([i,j])=>[x+i*u[0]+j*u[1],y+s,z-i*u[1]+j*u[0]]);K.quad(p,[0,1,0],[[0,0],[s,0],[s,s],[0,s]],W,5,1.1);
}
// The market's clock tower: cut stone, a door to the south, slit windows up the stairs, a dial on each side and an open belfry
function quayClockTower(K,tx,tz,y){
  const L=QUAY_LOOK,W=4.4,H=16.9;
  for(const[nx,nz]of[[0,1],[0,-1],[-1,0],[1,0]]){
    const f=K.face(tx+nx*W/2-nz*W/2,tz+nz*W/2+nx*W/2,y,nx,nz,tx+nx*3),M=W/2,b=K.face(tx+nx*2.65-nz*2.65,tz+nz*2.65+nx*2.65,y,nx,nz,tx);
    b.wall(0,5.3,-.3,1.05,L.STONE2,2);b.put([[0,1.05,0],[5.3,1.05,0],[4.85,1.35,-.45],[.45,1.35,-.45]],[0,.83,.55],[[0,0],[5.3,0],[4.8,.5],[.5,.5]],L.STONE,2);
    const door=nz>0?[{a:M-.72,b:M+.72,c:0,d:3.1,r:.66,deep:.3}]:[],slit=[5.1,8.6].map(h=>({a:M-.24,b:M+.24,c:h,d:h+1.35,r:.2,deep:.3}));
    f.pierced(0,W,-.3,4.4,door,L.STONE,2);f.pierced(0,W,4.4,7.6,[slit[0]],L.STONE,2);f.pierced(0,W,7.6,H,[slit[1]],L.STONE,2);
    for(const q of slit){f.arch(q,.2,L.TRIM,0);f.reveal(q.a,q.b,q.c,q.d,.3,L.STONE,2,.7,false);f.glass(q.a,q.b,q.c,q.d+.2,-.26,false,4);f.box(q.a-.12,q.b+.12,q.c-.12,q.c,0,.12,L.TRIM)}
    for(const q of door){f.arch(q,.34,L.TRIM,0);f.wall(q.a,q.b,0,3.8,L.DOOR[3],5,-.26);for(const h of[.9,2.6])f.box(q.a+.06,q.b-.06,h,h+.1,-.26,-.2,L.IRON);f.box(M-.03,M+.03,0,3.8,-.26,-.22,L.IRON);for(const k of[-1,1])quayLamp(f,M+k*1.35,2.7,1.3)}
    for(const h of[4.4,7.6,11.9])f.box(-.12,W+.12,h-.1,h+.1,0,.14,L.TRIM);for(const k of[0,1])for(let i=0,h=1.4;h<H-.5;h+=.5,i++){if(h>4&&h<4.5||h>7.2&&h<7.7||h>11.5&&h<12)continue;const t=i%2?.78:.5;f.box(k?W-t:0,k?W:t,h,h+.47,0,.06,L.STONE,2,.88+.24*rnd(i,k+nx*3+nz*5))}
    // the dial in a square of moulded stone, its hands at twenty past ten
    const c=14.4,a=1.32;for(const[s0,s1,h0,h1]of[[M-a-.24,M+a+.24,c+a,c+a+.24],[M-a-.24,M+a+.24,c-a-.24,c-a],[M-a-.24,M-a,c-a,c+a],[M+a,M+a+.24,c-a,c+a]])f.box(s0,s1,h0,h1,0,.16,L.TRIM);f.wall(M-a,M+a,c-a,c+a,L.STONE2,2,.02,.7);
    for(let i=0;i<8;i++){const p=[0,1,2].map(j=>{const t=(i*2+j)*Math.PI/8;return[Math.cos(t),Math.sin(t)]}),q=[[0,0],...p];f.put(q.map(e=>[M+e[0]*a*.97,c+e[1]*a*.97,.06]),[0,0,1],q.map(e=>[.0625+e[0]*.0605,.125+e[1]*.121]),0x9a917c,9)}
    const hand=(t,l,v)=>{const sx=Math.sin(t),cy=Math.cos(t);f.put([[M-cy*v-sx*.2,c+sx*v-cy*.2,.09],[M+cy*v-sx*.2,c-sx*v-cy*.2,.09],[M+cy*v*.4+sx*l,c-sx*v*.4+cy*l,.09],[M-cy*v*.4+sx*l,c+sx*v*.4+cy*l,.09]],[0,0,1],[[0,0],[.1,0],[.1,1],[0,1]],0x0b0e10,0)};hand(TAU*10.33/12,.68,.075);hand(TAU/3,1.02,.05);
    f.box(-.1,W+.1,H-.4,H-.2,0,.18,L.TRIM);for(let s=.2;s<W;s+=.4)f.box(s-.09,s+.09,H-.2,H,0,.26,L.TRIM,0,.92,false,false);f.box(-.3,W+.3,H,H+.22,0,.42,L.TRIM,0,1,false,true);
  }
  quayLookout(K,tx,tz,y+H+.22,L.STONE,L.TILE[0],4.1,3.5,2,[2.05],.86,2.7);
  // the bell, and the vane
  for(const[nx,nz]of[[0,1],[0,-1],[-1,0],[1,0]]){const f=K.face(tx+nx*.5-nz*.5,tz+nz*.5+nx*.5,y+H+1.5,nx,nz);f.put([[-.1,0,.1],[1.1,0,.1],[.78,.85,-.22],[.22,.85,-.22]],[0,.3,.95],[[0,0],[1,0],[1,1],[0,1]],0x3f3016,0);f.wall(.3,.7,.85,1.5,L.TIMBER,5,-.3);const v=K.face(tx+nx*.05-nz*.05,tz+nz*.05+nx*.05,y+H+6.5,nx,nz);v.wall(0,.1,0,1.25,L.IRON,0);
    // a boat turning over the roof
    if(nz){const e=nz>0?1:-1,X=q=>.05+e*q,sh=q=>v.put(e>0?q.map(p=>[X(p[0]),p[1],.02]):[...q].reverse().map(p=>[X(p[0]),p[1],.02]),[0,0,1],[[0,0],[1,0],[1,1],[0,1]],L.IRON,0);
      sh([[-.5,1.25],[.45,1.25],[.7,1.5],[-.6,1.5]]);sh([[-.02,1.5],[.03,1.5],[.03,2.45],[-.02,2.45]]);sh([[.08,1.58],[.62,1.58],[.08,2.4],[.08,2.4]]);sh([[-.46,1.58],[-.07,1.58],[-.07,2.2],[-.07,2.2]])}}
}
// A market stall: a counter of crates under a striped canopy on turned posts. f: the side the aisle is on
function quayStall(K,x,z,y,k,f,kitchen){
  const L=QUAY_LOOK,cloth=kitchen?0x8a5a14:L.CLOTH[k%4],FR=[0x9c3a0c,0x2f4a10,0x8c6a14,0x7a1410,0x4a2140,0x6a7a1c];
  const box=(bx,bz,b,W,D,H,c,part,g=1,top=part)=>{for(const[nx,nz]of[[0,-1],[0,1],[-1,0],[1,0]]){const l=nz?W:D;K.face(bx+nx*W/2-nz*l/2,bz+nz*D/2+nx*l/2,b,nx,nz,bx).wall(0,l,0,H,c,part,0,g)}K.face(bx-W/2,bz+D/2,b,0,1).put([[0,H,0],[W,H,0],[W,H,-D],[0,H,-D]],[0,1,0],[[0,0],[W,0],[W,D],[0,D]],c,top,g)};
  box(x,z,y,1.24,3.2,.9,kitchen?L.TIMBER:[0x24382c,0x22343f,0x57503f,0x4a2018][k%4],5,1.2);box(x,z,y+.9,1.5,3.4,.08,0x6a5334,5,1.2);
  // the produce: crates tipped towards the aisle, and more stacked behind
  if(!kitchen)for(let i=0;i<4;i++){const z0=z-1.63+i*.82,z1=z0+.76,c=FR[(k*2+i)%6],n=[f*.5,.866,0];
    for(let j=0;j<2;j++){const xa=x+f*(.72-j*.68),xb=xa-f*.64,h=y+.98+j*.3,l=.36,a=[xa,h+.12],b=[xb,h+l],W=0x6e5433;
      const top=[[a[0],a[1],z1],[a[0],a[1],z0],[b[0],b[1],z0],[b[0],b[1],z1]],uv=[[z1,0],[z0,0],[z0,.7],[z1,.7]],flip=f<0,o=q=>flip?[q[1],q[0],q[3],q[2]]:q;K.quad(o(top),n,o(uv),c,12);
      const front=[[a[0],h-(j?.3:0),z1],[a[0],h-(j?.3:0),z0],[a[0],h+.15,z0],[a[0],h+.15,z1]],back=[[b[0],h-.3,z0],[b[0],h-.3,z1],[b[0],h+l+.03,z1],[b[0],h+l+.03,z0]];
      K.quad(o(front),[f,0,0],o([[z1,0],[z0,0],[z0,.4],[z1,.4]]),W,5,1.15);if(j)K.quad(o(back),[-f,0,0],o([[z0,0],[z1,0],[z1,.7],[z0,.7]]),W,5,.9);
      for(const g of[-1,1]){const zz=g>0?z1:z0,q=[[a[0],h-.02,zz],[b[0],h-.02,zz],[b[0],b[1]+.03,zz],[a[0],h+.15,zz]],w=f*g<0;K.quad(w?q:[q[1],q[0],q[3],q[2]],[0,0,g],w?[[0,0],[.6,0],[.6,.4],[0,.2]]:[[.6,0],[0,0],[0,.2],[.6,.4]],W,5)}}}
  for(const px of[-1.12,1.12])for(const pz of[-1.68,1.68])box(x+px,z+pz,y,.09,.09,2.42,kitchen?0x5b4a30:0x51422c,5);
  // the canopy: two slopes of canvas and a valance all round
  const z0=z-1.82,z1=z+1.82,r=y+2.92,e=y+2.4,W=1.42,l=Math.hypot(W,r-e);
  for(const g of[-1,1]){const q=[[x+g*W,e,z1],[x+g*W,e,z0],[x,r,z0],[x,r,z1]],uv=[[z1,0],[z0,0],[z0,l],[z1,l]],n=[g*(r-e)/l,W/l,0];K.quad(g>0?q:[q[1],q[0],q[3],q[2]],n,g>0?uv:[uv[1],uv[0],uv[3],uv[2]],cloth,10);K.quad(g>0?[q[1],q[0],q[3],q[2]]:q,[-n[0],-n[1],0],g>0?[uv[1],uv[0],uv[3],uv[2]]:uv,cloth,10,.75);
    const v=K.face(x+g*W,z+g*1.82,e-.24,g,0);v.wall(0,3.64,0,.26,cloth,10);const w=K.face(x+g*W,z-g*1.82,e-.24,-g,0);w.wall(0,3.64,0,.26,cloth,10,.01,.7);
    const t=K.face(x-g*W,z+g*1.82,e-.24,0,g);t.put([[0,0,0],[2*W,0,0],[2*W,.24,0],[0,.24,0]],[0,0,1],[[0,0],[2*W,0],[2*W,.3],[0,.3]],cloth,10);t.put([[0,.24,0],[2*W,.24,0],[W,.24+r-e,0],[W,.24+r-e,0]],[0,0,1],[[.4,0],[.4,1],[.4,.5],[.4,.5]],cloth,10,.9)}
}
