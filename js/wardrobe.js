// Port Meridien: the fitting room's Wardrobe 2.0 preview and detached appearance draft.
// One of the game's scripts in js/, loaded in order by index.html; they share one global scope (see docs/CODE_LAYOUT.md).
"use strict";
if(window.__gameOff)throw window.__gameOff;

const WARD_SLOTS={hair:"Hair",top:"Top",outer:"Outerwear",bottom:"Bottom",shoes:"Footwear"};
const WARD_STYLE_NAMES={
  crop:"Crop",ponytail:"Ponytail",swept:"Swept back",parted:"Side part",bob:"Bob",curly:"Curly",
  breton:"Breton striped tee",camp:"Camp-collar shirt",polo:"Polo",sleeveless:"Sleeveless coastal top",
  overshirt:"Open linen overshirt",bomber:"Bomber jacket",shorts:"Rolled shorts",chinos:"Turned-up chinos",skirt:"Coastal skirt",
  loafers:"Loafers",sneakers:"Low-top sneakers",boat:"Boat shoes",
};
const WARD_COLOR_NAMES={ecru:"Ecru linen",navy:"Harbor navy",terracotta:"Terracotta",teal:"Sea-glass teal",
  olive:"Olive",sand:"Warm sand",ochre:"Sun ochre",espresso:"Espresso"};
const WARD_BODY_NAMES={masc:"Male",fem:"Female"},WARD_SHIRT_NAMES={light:"Light linen",dark:"Dark navy",coral:"Coral"};
const WARD_ANGLES={front:0,"three-quarter":-.68,side:-Math.PI/2,rear:Math.PI};
/** @typedef {{cache:any,actor:any,bodyRequest:number,outfitRequest:number,loadedBody:string,draft:ReturnType<typeof char2ResolveForRender>,motion:HTMLSelectElement|null,view:HTMLSelectElement|null}} WardDraftSession */
/** @type {WardDraftSession|null} */
let wardDraft=null;

// The appearance builder and its catalogue (tools/character-preview), imported once and shared by the fitting room's
// preview and the player in the world (js/people.js charLookLib): one copy of each module, from the one pair of URLs the
// Pages build stamps (tests/support/stage-site.js).
/** @type {Promise<any[]>|null} */
let wardStudioLoad=null;
function wardStudio(){
  // Keep the Studio modules lazy and use project-relative asset URLs on GitHub Pages.
  if(!wardStudioLoad){const studio="../tools/character-preview/",appearance=studio+"appearance.js",wardrobe=studio+"wardrobe.js";
    wardStudioLoad=Promise.all([import(appearance),import(wardrobe)]).catch(e=>{wardStudioLoad=null;throw e})}
  return wardStudioLoad;
}

/** @param {string} name @param {string[][]} options @param {string} value */
function wardMenu(name,options,value){
  const label=document.createElement("label"),menu=document.createElement("select"),caption=document.createElement("span");
  caption.id="ward-label-"+name.toLowerCase().replaceAll(" ","-");
  caption.textContent=name;menu.setAttribute("aria-labelledby",caption.id);
  label.append(caption,menu);
  for(const [id,text] of options)menu.add(new Option(text,id));
  menu.value=value;
  $("wardDraftControls").append(label);
  return menu;
}

/** @param {Record<string,unknown>} choices @param {Record<string,string>} names @returns {string[][]} */
function wardOptions(choices,names){
  return Object.keys(choices).map(id=>[id,names[id]||id]);
}

/** @param {WardDraftSession} s */
async function wardDraftOutfit(s){
  if(!s.actor||s.loadedBody!==s.draft.body)return;
  const actor=s.actor,request=++s.outfitRequest;
  $("wardDraftStatus").textContent="Loading outfit…";
  let available=false;
  try{available=await actor.setOutfit(s.draft.outfit,s.draft.colors)}catch(_){}
  if(wardDraft!==s||actor!==s.actor||request!==s.outfitRequest||s.loadedBody!==s.draft.body)return;
  $("wardDraftStatus").textContent=actor.body==="prototype"?"Foundation unavailable. Showing the prototype.":
    available?"Preview ready":"Style pack unavailable. Showing the foundation.";
}

/** @param {WardDraftSession} s */
async function wardDraftBody(s){
  const request=++s.bodyRequest,body=s.draft.body;
  $("wardDraftStatus").textContent="Loading character…";
  let actor;
  try{actor=await s.cache.create({body,shirt:s.draft.shirt})}catch(_){}
  if(wardDraft!==s||request!==s.bodyRequest){actor?.dispose();return}
  s.actor?.dispose();s.actor=actor;s.loadedBody=body;
  FOOT.m.G.visible=!actor;
  if(!actor){$("wardDraftStatus").textContent="Character preview unavailable.";return}
  actor.setShirtPalette(s.draft.shirt);
  actor.play(s.motion.value);
  actor.root.rotation.y=WARD_ANGLES[s.view.value];
  fittingScene.add(actor.root);
  await wardDraftOutfit(s);
}

async function wardDraftOpen(){
  if(state!=="WARDROBE"||tabIdle||clOverlayOpen()||wardDraft)return;
  /** @type {WardDraftSession} */
  const s={cache:null,actor:null,bodyRequest:0,outfitRequest:0,loadedBody:"",draft:null,motion:null,view:null};
  wardDraft=s;
  show("wardLegacy",false);show("wardDraft",true);
  $("wardrobe").classList.add("ward-preview");
  $("wardTitle").textContent="Wardrobe 2.0";
  $("wardDraftStatus").textContent="Loading preview…";
  $("wardPanel").scrollTop=0;
  $("wardDraftClose").focus({preventScroll:true});
  try{
    const [[{createAppearanceCache,BODY_ASSETS,SHIRT_PALETTES},{CATALOGUE,COASTAL_COLORS}],Loader]=
      await Promise.all([wardStudio(),modelLoader()]);
    if(wardDraft!==s)return;
    const loader=modelReader(Loader);
    s.cache=createAppearanceCache(url=>loader.loadAsync(new URL(url.slice(1),document.baseURI).href));
    const slots=Object.keys(WARD_SLOTS);
    const styles=Object.fromEntries(slots.map(slot=>[slot,new Set(Object.keys(CATALOGUE[slot]))]));
    const fallback={v:1,body:"masc",shirt:({palms:"light",stripe:"coral",club:"dark"})[OUTFITS[lookIndex].id]||"default",
      outfit:Object.fromEntries(slots.map(slot=>[slot,slot==="outer"?"none":"default"])),
      colors:Object.fromEntries(slots.map(slot=>[slot,"default"]))};
    s.draft=char2ResolveForRender(save.char2,{styles,colors:new Set(Object.keys(COASTAL_COLORS)),fallback})||fallback;
    const bodies=Object.fromEntries(Object.entries(BODY_ASSETS).filter(([id])=>Object.hasOwn(WARD_BODY_NAMES,id)));
    const body=wardMenu("Body",wardOptions(bodies,WARD_BODY_NAMES),s.draft.body);
    const shirt=wardMenu("Shirt color",[["default","Default"],...wardOptions(SHIRT_PALETTES,WARD_SHIRT_NAMES)],s.draft.shirt);
    s.view=wardMenu("View",[["front","Front"],["three-quarter","Angled"],["side","Side"],["rear","Rear"]],"three-quarter");
    s.motion=wardMenu("Animation",[["Idle","Idle"],["Walk","Walk"],["Run","Run"],["Sit","Sit"]],"Idle");
    body.onchange=()=>{s.draft.body=body.value;void wardDraftBody(s)};
    shirt.onchange=()=>{s.draft.shirt=shirt.value;s.actor?.setShirtPalette(shirt.value)};
    s.view.onchange=()=>{if(s.actor)s.actor.root.rotation.y=WARD_ANGLES[s.view.value]};
    s.motion.onchange=()=>s.actor?.play(s.motion.value);
    const colors=[["default","Style default"],...wardOptions(COASTAL_COLORS,WARD_COLOR_NAMES)];
    for(const slot of slots){
      const outer=slot==="outer",name=WARD_SLOTS[slot];
      const style=wardMenu(name,[[outer?"none":"default",outer?"None":"Foundation"],...wardOptions(CATALOGUE[slot],WARD_STYLE_NAMES)],s.draft.outfit[slot]);
      const color=wardMenu(name+" color",colors,s.draft.colors[slot]);
      style.dataset.slot=slot;color.dataset.color=slot;
      color.disabled=outer&&style.value==="none";
      style.onchange=()=>{
        s.draft.outfit[slot]=style.value;color.disabled=outer&&style.value==="none";
        void wardDraftOutfit(s);
      };
      color.onchange=()=>{s.draft.colors[slot]=color.value;void wardDraftOutfit(s)};
    }
    if(document.activeElement===$("wardDraftClose"))body.focus({preventScroll:true});
    await wardDraftBody(s);
  }catch(_){if(wardDraft===s)$("wardDraftStatus").textContent="Character preview unavailable."}
}

function wardDraftClose(){
  const s=wardDraft;if(!s)return;
  wardDraft=null;
  s.actor?.dispose();s.cache?.dispose();
  FOOT.m.G.visible=true;
  $("wardDraftControls").replaceChildren();
  show("wardDraft",false);show("wardLegacy",true);
  $("wardrobe").classList.remove("ward-preview");
  $("wardTitle").textContent="Choose your outfit";
  $("wardPreview").focus();
}

$("wardPreview").onclick=wardDraftOpen;
$("wardDraftClose").onclick=wardDraftClose;
