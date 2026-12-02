# Port Meridien — Character & Wardrobe 2.0 Technical Proposal

> **Status:** Technical architecture & rollout proposal (Phase 2.4 deliverable). The Character Foundation is available in isolated previews. The shared appearance builder and Wardrobe rollout remain planned.
> **Baseline:** Builds directly on the shipped experimental 19-bone rigged humanoid (`assets/models/characters/humanoid-proto-1.glb`, `tools/blender/humanoid_proto.py`) and the existing `#wardrobe` fitting room (`fittingScene` in `js/screens.js`).

---

## 1. Goals & Constraints

Port Meridien pairs open-world coastal driving with Sims-style life simulation (wardrobe customization, social relationships, home design, and multiplayer Play Together). Character & Wardrobe 2.0 upgrades the player character and `#wardrobe` screen while preserving every existing invariant:

- **Strict CSP & three.js r128:** Plain glTF 2.0 `.glb` assets only (no Draco, meshopt, WebAssembly, or `blob:` workers).
- **Classic default safety:** Zero `.glb` requests in `Classic`, and `Enhanced Vehicles` skips all character GLBs (loading vehicles and harbour boat only); automatic procedural fallback (`makePerson()` / `footModel()`) if any character asset fails or times out.
- **Zero save regressions:** Existing `save.outfit` (`port-meridien-v1`) remains valid forever and round-trips cleanly across Classic and Enhanced World sessions, verified with unit/integration tests covering legacy outfits plus partial, malformed, or unknown `save.char2` slot IDs.
- **Provenance & reproducibility:** Every new character/garment `.glb` must be generated deterministically from repository Blender scripts (`tools/blender/`) with recorded source provenance, licensing notes in `docs/ASSET_INVENTORY.md`, and SHA-256 verification tests.
- **Mobile-first budgets:** Safe vertex-uniform bone count (`<= 19` bones), tight draw-call and triangle budgets, and deterministic Blender generation under `tools/blender/`.

---

## 2. GLB Character Preview in Existing `#wardrobe` (`fittingScene`)

Currently, `#wardrobe` (`js/screens.js`) renders the procedural `footModel()` preview inside an isolated `fittingScene` / `fittingRenderer` canvas (`#fitCanvas`) with drag-to-orbit turntable controls.

**Proposed integration:**
1. **Shared appearance builder:** Use **one** shared appearance builder (`buildChar2Appearance(char2, outfit)`) for both `#wardrobe` preview and live gameplay (`FOOT.m`) so slot visibility, colors, and proportions never drift between preview and world.
2. **Mode-aware preview builder:** When `MODEL_STATE.mode === "world"` and `CHAR_GLB.ready` (or once `loadModel(CHAR_MODEL)` resolves), `wardrobeOpen()` builds a preview rig using a lightweight `cloneSkinnedGltf()` helper (re-binding each cloned `SkinnedMesh` to a cloned `THREE.Skeleton` so the preview never mutates `FOOT.m`'s live bone matrices).
3. **Turntable & live idle motion:** Play the shared `Idle` clip inside `drawFitting(dt)` (`previewMixer.update(dt)`) while keeping the existing pointer/touch drag rotation, camera framing (`1.76 m` full-body + optional head/torso zoom toggle when editing hair or face), and lighting rig.
4. **Clean GPU disposal:** On `wardrobeClose()`, dispose all cloned preview materials and any dynamic face canvas textures while keeping the cached source `BufferGeometry` intact, gated by a repeated open/close disposal regression test verifying zero geometry/texture leaks.
5. **Fallback:** In `Classic`, `Enhanced Vehicles`, or if GLB loading failed, `#wardrobe` renders the existing procedural preview unchanged.

---

## 3. Male & Female Base Bodies on the Shared 19-Bone Rig

To avoid duplicating animations or fragmenting gameplay sockets (`Hand.R` pistol, bench `Sit`, boat helm):

- **Shared `Armature` (exact 19 bones, identical rest bone lengths and hierarchy):**
  `Hips -> Spine -> Chest -> Neck -> Head`, `Shoulder.L/R -> UpperArm.L/R -> Forearm.L/R -> Hand.L/R`, `Thigh.L/R -> Shin.L/R -> Foot.L/R`.
- **Two base body cages (`Body_Masc`, `Body_Fem`):**
  - Gated on identical bind pose, joint transforms, attachment sockets (`Hand.R` pistol, bench/boat `Sit`), and shared animation clips (`Idle`, `Walk`, `Run`, `Sit`).
  - Identical `1.74–1.76 m` standing height, soles planted at `y = 0`, facing `+Z`.
  - Distinct natural silhouette proportions (shoulder width, ribcage taper, waist-to-hip ratio, clavicle/jaw sculpting) authored in `tools/blender/humanoid_kit.py`.
  - Both cages share identical joint pivot positions so `Idle`, `Walk`, `Run`, `Sit`, and future interaction clips retarget with zero foot sliding or hip offset drift.

---

## 4. Natural Proportions, Facial Features & Modular Hairstyles

Moving beyond the blocky prototype silhouette while staying readable at both `#wardrobe` close-up and third-person chase distance:

- **Natural coastal proportions:** Refined head-to-body ratio (~7.2–7.5 heads), contoured neck/collarbone transition, tapered forearms/calves, and clear garment lapel/hem silhouettes.
- **Facial appearance & lightweight morphs:**
  - Dedicated UV-mapped face region on `SkinBody` driven by the existing `faceTex()` equirectangular/planar stylized canvas pipeline (crisp sclera, iris color choice, pupil, catchlight, brow shape, and open/blink swap) — zero external image downloads.
  - Up to **4 optional glTF morph targets** (`Smile`, `Blink`, `BrowLift`, `JawRelax`) for subtle mood/conversation expressions without extra bones.
- **Modular `Hair_*` slots (bound to `Head`):**
  - Initial set of 6–8 deterministic coastal hairstyles (`Hair_Swept`, `Hair_Crop`, `Hair_Parted`, `Hair_Bob`, `Hair_Ponytail`, `Hair_Curly`, plus `Hair_Cap` / hat-compatible trim).
  - Vertex-color AO multiplied by user-selected hair color (`hairCol`).

---

## 5. Modular Garment & Accessory Slots

Exported as separate `SkinnedMesh` parts in deterministic Blender scripts (or a compact modular catalog `.glb` per body type):

| Slot | Examples | Skinning / Attachment |
| --- | --- | --- |
| `Top_*` | Linen camp shirt, Breton tee, polo, sleeveless coastal top | Weighted to `Hips`, `Spine`, `Chest`, `Shoulder/UpperArm.L/R` |
| `Outer_*` | Bomber jacket, open linen overshirt, light blazer *(optional layer)* | Weighted over `Top_*` with slight normal offset (`+4–6 mm`) |
| `Bottom_*` | Tailored chinos, rolled shorts, coastal skirt, slim jeans | Weighted to `Hips`, `Thigh.L/R`, `Shin.L/R` |
| `Shoes_*` | Low-top sneakers, suede loafers, boat shoes, sandals | Weighted to `Shin.L/R`, `Foot.L/R` (soles pinned at `y = 0`) |
| `Acc_*` | Sunglasses, wristwatch, crossbody strap *(optional)* | Rigid-weighted to `Head`, `Forearm.L`, or `Chest` |

---

## 6. Skin Tone & Clothing Color Customization

- **Curated Mediterranean palettes + legacy presets:**
  - Skin tone swatches (8–10 natural tones applied via sRGB-faithful `material.color.setHex()` + matching `faceTex()` base fill).
  - Hair color swatches (black, espresso, chestnut, sandy blonde, silver, auburn).
  - Per-slot garment color swatches (terracotta, sea-glass teal, navy, ecru linen, olive, charcoal, sun ochre).
- **One-click `OUTFITS` presets preserved:** Selecting any existing outfit card (`Palms`, `Stripe`, `Club`, etc.) immediately sets the matching slot combination and palette colors.

---

## 7. Animation Set (`Idle`, `Walk`, `Run`, `Sit` & Interactions)

- **Core locomotion (retained):** `Idle` (subtle breathing + weight shift), `Walk`, `Run`, `Sit` (bench & boat helm).
- **Planned interaction clips (Phase 2.5+):**
  - `Talk` / `Wave`: gentle upper-body conversational gesture during Old Quay dialogue and parties.
  - `AimPistol`: upper-body right-arm aim pose replacing manual quaternion overrides where available, while preserving `Hand.R` world-space socket attachment.
  - `BoatHelm`: seated two-hand wheel grip synced with boat steering input.
  - `KitchenWork`: rhythmic counter prep pose for Market Kitchen shifts.
- All clips stay baked at 24–30 fps with linear/quaternion compression and short loop lengths (`0.6–2.4 s`) to keep `.glb` size minimal.

---

## 8. Clothing Deformation & Clipping Prevention

Preventing skin poke-through during `Run`, `Sit`, and `AimPistol` is handled at build time in Blender rather than expensive runtime cloth physics:

1. **Automated weight transfer:** `tools/blender/humanoid_kit.py` transfers bone weights from the base body cage to every garment mesh using Blender's `DATA_TRANSFER` (`POLYINTERP_NEAREST`) modifier, guaranteeing identical deformation at elbows, hips, and knees.
2. **Under-garment visibility masks:** Split `SkinBody` into logical regions (`HeadNeck`, `ArmsExposed`, `LegsExposed`) or hide covered inner body faces when full-sleeve jackets or long trousers are equipped so underlying skin cannot clip through bent joints.
3. **Automated Blender pose, transition & tolerance gate:** Add a deterministic verification script that evaluates `Idle`, `Walk`, `Run`, `Sit`, and clip transitions across **both** `Body_Masc` and `Body_Fem` with layered garments (`Top_*` + `Outer_*` + `Bottom_*`), hair, and accessories, asserting measurable tolerances (`<= 2 mm` inner-body protrusion, foot grounding within `[-0.005 m, +0.015 m]` along glTF Y-up `minY` / Blender Z-up `minZ` at rest, and valid `Hand.R` pistol socket clearance).

---

## 9. Mobile-Safe Budgets, Whole-Frame Profiling & LOD Strategy

| Target | Triangles (Active) | Bones | Draw Calls | Textures | Target GLB Size |
| --- | --- | --- | --- | --- | --- |
| **Player Hero (`LOD0`, `#wardrobe` + `FOOT`)** | `<= 3,200` tris across active equipped slots | `19` (76 `vec4` uniforms) | `<= 7` | Vertex-color AO + 1 shared `256×128` (`512×256` desktop) face canvas | `<= 220 KB` base + `<= 180 KB` modular pack |
| **NPC / Peer Mid-Far (`LOD1`, > 18 m)** | `<= 1,100` tris merged or Classic procedural fallback | `19` or rigid procedural | `<= 3` | Vertex-color AO only | Shared pack, zero extra downloads |

- Under `GRAPHICS: SMOOTH` (`save.gfx === 2`) or when `ADAPTIVE` resolution drops below threshold, distant NPCs/peers automatically stay on Classic procedural figures while the player hero retains `LOD0`.
- Before expanding beyond the player-only slice, measure whole-frame draw calls, GPU texture memory, frame time on physical mobile hardware, and repeated `#wardrobe` preview disposal cycles.

---

## 10. Backwards Compatibility with `OUTFITS` & `save.outfit`

- **Never break `save.outfit`:** `save.outfit` (`"palms" | "stripe" | "club"` etc.) remains the canonical fallback field in `port-meridien-v1` and cloud saves.
- **Additive optional `save.char2` field:**
  ```js
  // Example compact schema (optional; omitted when using default preset)
  save.char2 = {
    body: "masc",      // "masc" | "fem"
    skin: 0xc49a7a,    // validated palette hex
    hair: "swept",     // hair slot id
    hairCol: 0x2a1d16,
    top: "camp",       // top slot id
    outer: "none",     // optional jacket id
    bottom: "chinos",  // bottom slot id
    shoes: "sneaker",  // shoe slot id
    acc: "none",       // accessory id
    cols: { top: 0x327e76, outer: 0x262e45, bottom: 0xc3aa88, shoes: 0x624b39 }
  };
  ```
- `cleanSave()` validates every key/value against allowlists and falls back cleanly to the `OUTFITS` preset mapped from `save.outfit` if any field is missing, unknown, or from an older save.

---

## 11. Future NPC & Multiplayer Integration

- **Multiplayer (`Play Together`):**
  - Extend `netState()` with an optional compact `ch` appearance tuple (e.g. `body/hair/top/bottom/shoes` indices + packed hex colors), keeping packet size minimal and completely ignored by Classic-mode peers.
  - Align the simultaneous rigged peer budget with the current **4-player room** (`<= 3` remote rigged peers + 1 local player) using a shared geometry pool (`cloneSkinnedGltf`) with automatic disposal on peer disconnect (`netDropModel`).
- **Named Old Quay Residents (`PEOPLE`):**
  - Map the 16 named residents' existing `pedLook` profiles onto deterministic Character 2.0 slot + palette recipes so every resident keeps a recognizable coastal identity without per-NPC `.glb` files.
  - Keep country-road walkers and distant crowd figures on lightweight `LOD1` / Classic procedural meshes until physical mobile GPU profiling confirms headroom.

---

## 12. Recommended Implementation Sequence

Phase 2.5a Milestone 1 is limited to both offline-authored bodies, the shared rig, and isolated preview evidence. Milestone 2 is the shared appearance builder. See [the foundation contract](CHARACTER_GLB_ARCHITECTURE.md#phase-25a-milestone-1--character-foundation).

1. **Phase 2.5a — Wardrobe 2.0, Player Base Bodies & Physical Mobile Profiling Gate:** Implement `tools/blender/humanoid_kit.py` (`Body_Masc`, `Body_Fem`, initial 6 hairstyles, 4 tops, 2 jackets, 3 bottoms, 3 shoes), `#wardrobe` GLB `fittingScene` preview using the shared appearance builder, `save.char2` schema + `cleanSave()` backwards compatibility, and Playwright + `@webgl` regression tests (opt-in under `Enhanced World`). Gate subsequent multi-character phases on physical Android/iOS GPU profiling of whole-frame draw calls, texture memory, frame time, and repeated `#wardrobe` preview disposal.
2. **Phase 2.5b — Multiplayer Avatar Sync:** After the physical-device profiling gate passes, add compact optional `ch` field in `netState()`, pooled peer `cloneSkinnedGltf` rendering (`<= 3` remote rigged peers in the 4-player room) with disposal tests, and Classic-peer compatibility tests.
3. **Phase 2.5c — Named Old Quay NPCs:** Opt-in Character 2.0 visuals for named residents with distance `LOD1` fallback, keeping `Classic` as the default until real-device benchmarks confirm headroom.
