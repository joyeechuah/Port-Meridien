# Port Meridien — Rigged Humanoid GLB Architecture (Experimental Prototype)

> **Status:** Experimental prototype enabled via **Pause → MODEL DETAIL → Enhanced World (Experimental)** (`localStorage["port-meridien-models"] = "world"`) or URL override `?models=glb&char=glb` (off by default; Classic procedural character remains the default).  
> **Generator:** `tools/blender/humanoid_proto.py` (Blender 5.3, byte-for-byte deterministic).  
> **Asset:** `assets/models/characters/humanoid-proto-1.glb`.  
> **Next Phase Proposal:** See [docs/CHARACTER_WARDROBE_2_PROPOSAL.md](CHARACTER_WARDROBE_2_PROPOSAL.md) for Character & Wardrobe 2.0 (male/female bases, modular wardrobe slots, `#wardrobe` GLB preview, and future NPC/multiplayer rollout).

---

## 1. Design Goals

Port Meridien blends GTA-style open-world driving & exploration with The Sims 4-style life simulation (wardrobe customization, social conversations, moods, sitting/resting, 16 named Old Quay residents, and multiplayer Play Together avatars). Moving from procedural box/sphere figures to rigged GLB humanoids requires an architecture that:

1. **Works under strict CSP & three.js r128**: plain glTF 2.0 binary (no Draco, meshopt, WebAssembly, or `blob:` workers).
2. **Stays mobile-friendly**: `<= 5,000` triangles and `<= 200 KB` per base character, `<= 19` skinning bones (well under mobile WebGL `MAX_VERTEX_UNIFORM_VECTORS` limits even on low-end GPUs).
3. **Supports modular Sims-style wardrobe & 16+ unique NPCs** without duplicating skeletons or animation clips per outfit.
4. **Preserves all existing gameplay**: on-foot movement & collision radius, bench/furniture sitting (`SIT.on`), gun hand attachment, boat boarding, camera framing, save compatibility, and automatic procedural fallback.

---

## 2. Reusable 19-Bone Humanoid Rig Standard

Coordinate frame matches Port Meridien's walker (`js/people.js`): **metres, glTF Y-up, facing `+Z`, character-left `+X`, soles planted on `y = 0`, height `~1.74 m`**.

```text
Hips (y = 0.94 m, root translation for vertical bob & Sit drop)
├── Spine (1.08 m)
│   └── Chest (1.24 m)
│       ├── Neck (1.44 m)
│       │   └── Head (1.52 -> 1.74 m)
│       ├── Shoulder.L -> UpperArm.L -> Forearm.L -> Hand.L
│       └── Shoulder.R -> UpperArm.R -> Forearm.R -> Hand.R
├── Thigh.L -> Shin.L -> Foot.L
└── Thigh.R -> Shin.R -> Foot.R
```

- **Uniform bone budget:** 19 bones × 4 `vec4` rows = 76 vertex uniform vectors (safe on every WebGL 1/2 mobile GPU, where the minimum spec is 128).
- **Consistent rest pose:** neutral A-pose with slight relaxed elbow bend so linear blend skinning (LBS) avoids shoulder/elbow candy-wrapper collapse during both walking swings and seated lap poses.

---

## 3. Modular Clothing & Facial Geometry Architecture

The prototype separates the character into **5 modular `SkinnedMesh` sub-meshes** bound to the single `Armature`:

| Sub-mesh | Role | Runtime Customization Strategy |
| --- | --- | --- |
| `SkinBody` | Head with sculpted 3D facial geometry (nose bridge/tip, brow ridge, recessed eye sockets + sclera/iris, lips, ears, jawline), neck, exposed forearms, sculpted hands + thumbs | Vertex-color AO + base skin tint; future iterations can add jaw/blink/smile glTF morph targets (`targetNames`) for conversational mood expressions |
| `Hair` | Sculpted coastal swept hairstyle | Swappable modular hair mesh bound to `Head` bone; dynamically tinted per NPC / wardrobe selection |
| `TopGarment` | Tailored shirt/jacket torso + rolled sleeves | Base linear white vertex-color AO multiplied by `material.color` (`OUTFITS[i].shirt`); future garments (blazer, hoodie, sundress, uniform) bind to the exact same 19 bones |
| `BottomGarment` | Pelvis & tailored trousers/chinos | Base linear white vertex-color AO multiplied by `material.color` (`OUTFITS[i].pants`); swappable with shorts/skirt meshes |
| `Footwear` | Low-top coastal sneakers planted at `y = 0` | Tintable sneaker/loafer/boot swap bound to `Foot.L/R` + `Shin.L/R` |

### Why Separate Skinned Meshes + Shared Skeleton?
- **Zero re-rigging:** any new clothing mesh exported with matching vertex group names (`Hips`, `Spine`, `Chest`, `UpperArm.L/R`, etc.) binds directly onto the existing `THREE.Skeleton` via `skinnedMesh.bind(skeleton)`.
- **Zero texture overhead:** vertex-color ambient occlusion + per-material color tinting produces rich Mediterranean clothing variation with zero image downloads or canvas texture allocations.

---

## 4. Embedded Skeletal Animations & Runtime State Machine

All 4 locomotion/life-sim clips are baked as seamless looping glTF Actions (`NLA_TRACKS`) inside `humanoid-proto-1.glb`:

| Clip | Duration | Seamless Loop | Gameplay Trigger (`js/people.js`) |
| --- | --- | --- | --- |
| `Idle` | `2.40 s` (72f @ 30 fps) | Yes | `!SIT.on && speed < 0.35 m/s` (gentle breathing, subtle head/weight shift) |
| `Walk` | `1.00 s` (30f @ 30 fps) | Yes | `!SIT.on && 0.35 <= speed < 3.4 m/s` (heel-toe stride, counter arm swing, vertical bob) |
| `Run` | `0.67 s` (20f @ 30 fps) | Yes | `!SIT.on && speed >= 3.4 m/s` (forward torso lean, high knee drive, bent-elbow pump) |
| `Sit` | `2.00 s` (60f @ 30 fps) | Yes | `SIT.on` (hips dropped `-0.40 m`, 88° thigh flex, 85° knee flex, seated breathing) |

Runtime cross-fading uses `THREE.AnimationMixer` with `0.18 s` smooth transitions (`crossFadeTo`), keeping foot placement grounded and preventing sudden snaps between walking, sprinting, stopping, and sitting on Old Quay benches or apartment furniture.

---

## 5. Reusable NPC Architecture Roadmap (Next Phase)

Before promoting the prototype beyond `?models=glb&char=glb` to Old Quay's 16 residents and Play Together peers:

1. **Shared clip & geometry caching:** load `humanoid-proto-1.glb` once via `js/core.js` `loadModel()`; clone only the lightweight bone hierarchy (`Skeleton` + `SkinnedMesh` binding, ~19 bones per active NPC) while sharing all `BufferGeometry` buffers and `AnimationClip` tracks across all 10 visible Old Quay pedestrians.
2. **LOD & mobile cap:** on touch devices (`isTouch`), keep at most `6` active animated skeletal NPCs within `45 m`, transitioning distant NPCs (`> 45 m`) to static/procedural low-poly stand-ins or throttled mixer updates (`15 Hz`) to maintain `60 FPS`.
3. **Shader warm-up:** compile the `SkinnedMesh` `USE_SKINNING` shader variant inside `warmUp()` (matching `carGlbWarm()` / `boatWarm()`) before promoting to default.
4. **Facial expressions & lip-sync:** add 3 lightweight glTF morph targets (`Blink`, `Smile`, `Talk`) on `SkinBody` driven by `TALK` state and `needsMood()` without adding any extra draw calls.
5. **Weapon & prop sockets:** attach `GUN.m` directly to the `Hand.R` bone matrix so aiming/firing tracks skeletal arm poses accurately.

## Phase 2.5a, Milestone 1 — Character Foundation

The two isolated foundation assets expose five named skinned meshes per character. The body mesh is named Body_Masc or Body_Fem. It contains separate skin and FaceDetailsSurface primitives so a skin tint can leave the eyes, brows and lips readable. Hair, TopGarment, BottomGarment and Footwear are separate meshes. The neutral short-sleeve outfit covers the torso and legs. These cages supply exposed skin, so future sleeveless or short garments will need matching additional skin regions.

The Armature keeps the prototype's 19 joint names, rest transforms, hierarchy and inverse bind matrices. The five mesh objects are scene roots that reference that same skin. Both bodies export the same animation tracks. The foundation uses shared sole-contact adjustments for Idle and Walk, keeps lift in Run, and retains the prototype's Sit timings and its hips, spine, head, shoulder and leg tracks. Idle, Walk and Run also hold both upper arms 0.05 rad further from the body than the prototype (3B), so the wrists clear the hips in clip crossfades. The look pass (owner decision, 5 December 2026) narrows the Walk and Run stance, shortens the Run stride, and rests the hands on the thighs in Sit, so Sit's arm tracks no longer match the prototype's. The aim quaternions and Hand.R attachment can use the same bind axes. The bench and helm still use the existing Sit attachment offsets.

The live game continues to load its established prototype under Enhanced World. The foundation GLBs load only in a test-owned preview with the same pinned/SRI-verified Three.js r128 and GLTFLoader. Compare the [prototype](character-foundation/humanoid-proto-1.png), [Body_Masc](character-foundation/body-masc-1.png) and [Body_Fem](character-foundation/body-fem-1.png). The pose sheets include a reference seat. The existing browser tests separately exercise the live bench and helm.

Each base stays under 205,000 bytes (raised from 200,000 by the owner on 5 December 2026 for the look pass), 3,200 active triangles and 7 draws, with 19 bones, 6 active draws and zero textures. These are asset measurements. Physical-phone frame pacing and layered outfit fit remain future validation.

The isolated appearance builder below uses these meshes for its first palette workflow.

## Phase 2.5a, Milestone 2 — Shared Appearance Builder

Run the repository test server with npm start and open http://127.0.0.1:4173/tools/character-preview/. Select a body, shirt palette and animation beside the default reference. Closing the preview disposes the selected character. Reopening builds a fresh instance from the same cache. The studio uses the pinned r128 scripts with SRI and is outside GitHub Pages staging.

The factory in tools/character-preview/appearance.js accepts a loader that transfers ownership of fresh, unrendered GLTF results. Use createAppearanceCache(url => loader.loadAsync(url)). The asynchronous create({ body, shirt }) method returns a character with root, body, clips and mixer plus setShirtPalette, play, update and dispose. Treat cached clips and geometry as read-only. Unknown body or palette options select the defaults. If a foundation is unavailable the cache tries the existing humanoid prototype. It returns null when both loads fail, so a future game caller can keep its procedural character. Failed loads can be retried.

| Owner | Resources |
| --- | --- |
| Asset cache | The loaded source scenes, original geometry, one neutral shirt geometry per loaded body, clips, source materials and texture maps. Equal concurrent requests share one load. Cache disposal rejects while a creation or live instance is active. |
| Character instance | Its cloned object hierarchy, one deduplicated skeleton with cloned bones and bind inverses, one mixer and cloned materials. Disposal stops actions, uncaches the root, removes it from the scene and releases its materials and bone texture. |

The default shirt retains its original vertex colors and material factor. The alternate geometry recovers relative shading from the exported color layer and stores it in grayscale, independent of the original hue. A selected palette supplies a single sRGB-to-linear material factor. Both geometries remain shared within their body cache. Other material slots retain their original appearance, including FaceDetailsSurface. The shipped GLBs and their size budgets remain intact.

Run tests/character-appearance.spec.js in the Chromium and WebGL projects for placement, palette pixels and resource lifecycle coverage. The WebGL test checks both bodies against their original default render, tests three palette choices under fixed lighting and warms both shirt geometries before measuring 24 cycles. Live Wardrobe, layered garments and physical-phone GPU validation are later work.

## Phase 2.5a, Milestone 3 — Modular Character Studio

Open **Modular wardrobe** in the local Character Studio. Both foundations can wear every item in this slice. The pack loads when a modular option is first selected. The foundation outfit uses its original geometry and colors. Use the View menu to rotate both characters. The studio and packs are outside GitHub Pages staging.

| Slot | New styles in this slice | Deferred |
| --- | --- | --- |
| Hair | Crop, Ponytail | Swept, Parted, Bob, Curly |
| Top | Breton striped tee | Linen camp shirt, polo, sleeveless coastal top |
| Outerwear | Open linen overshirt | Bomber jacket |
| Bottom | Rolled shorts | Chinos, coastal skirt |
| Footwear | Loafers | Low-top sneakers, boat shoes |

Each wardrobe pack contains body-fitted pieces, the visible inner shirt panels, and bare-leg and ankle patches. The hairline and footwear are fitted separately for each foundation. On equip, the builder hides the original slot, binds the replacement to the instance's existing skeleton and clones only the material. The overshirt uses the matching sleeve-free panel for the selected shirt. An indexed, cache-owned skin geometry combines the required patches and drops the covered upper-arm faces. A missing or invalid pack leaves the foundation visible and can be requested again.

The mesh data use one material per part and neutral vertex shading. The Breton bands preserve contrast inside one material using light and dark vertex values. Small folds, seams, fasteners and individual strands are simplified at this triangle budget. The four concept sheets guide form and palette. They are not shipped textures.

### Measured budgets and ownership

| Body | Foundation GLB | Wardrobe GLB | Combined download | Max active triangles | Max active draws |
| --- | ---: | ---: | ---: | ---: | ---: |
| Masc | 197,208 B | 116,428 B | 313,636 B | 3,058 | 7 |
| Fem | 198,956 B | 116,428 B | 315,384 B | 3,064 | 7 |

The test enumerates all 48 exposed combinations per body, including foundation defaults. It measures draws from the renderer on the layered outfit in Idle, Walk, Run and Sit. Both packs together are 232,856 B. Each has 19 joints and zero texture assets. The per-body wardrobe download stays below 180,000 B including all the modular pieces for that body.

After warming every combination, the test counted 461,192 bytes of index and vertex arrays on geometries exercised for Masc and a further 462,936 bytes for Fem. These sums describe the exercised CPU-side geometry arrays. They exclude unused pack sources and browser and driver allocations. The 24 create/equip/render/close cycles per body returned to 19 geometries, 2 textures and 1 program for Masc and to 38 geometries, 2 textures and 1 program with both bodies cached. Disposing the cache returned all three counts to zero. The textures in the warmed renderer are instance bone textures. The test also checks that another character keeps rendering after a preview is disposed.

### Verification

From the repository root, generate the packs and check exact reproducibility with Blender 5.3.0.

```text
blender -b --factory-startup --python-exit-code 1 --python tools/blender/wardrobe_kit.py -- --verify-deterministic
blender -b --factory-startup --python-exit-code 1 --python tools/blender/check_wardrobe.py -- --out wardrobe-validation.json
```

Both regenerated packs matched their SHA-256 digests and passed Khronos glTF Validator with zero errors or warnings. The structural test checks the distribution bytes, hashes, skin hierarchy, bind matrices, normalized weights and absence of textures, external buffers and extensions.

The Blender gate samples four phases in each of Idle, Walk, Run and Sit per body using the foundation's grounding correction. It checks triangle intersections between the inner Breton and the open overshirt with evaluated world-space meshes. The shorts probe uses signed distances only for the covered upper edge of the calf patch, with fixtures that distinguish a 3 mm intrusion from intentional exposure. The sampled garments had zero jacket intersections. The closest sampled shorts-edge probe remained 7.36 mm inside on Masc and 7.00 mm inside on Fem. Both Idle soles stayed in the resting range at about 0.14 mm and 0.44 mm above the floor.

The [WebGL comparison sheet](character-modular/outfits.jpg) shows sampled poses and angles. The browser tests separately exercise a blended Idle-to-Walk frame and the existing right-hand aim socket. In the sampled aim pose the closest overshirt triangle was 294 mm from the socket on Masc and 296 mm on Fem, above the 35 mm clearance check. These checks do not establish continuous clipping clearance or Android/iOS performance. The independent suite in [character-validation](character-validation/README.md) adds denser poses, every clip transition, the pistol in the aim poses, seat contact and horizontal foot sliding. Garments requiring new shoulder, neckline or skirt masks remain deferred.

| Gemini recommendation | Decision | Reason and evidence |
| --- | --- | --- |
| Replace active slots | Adopted | Default outfit and all exposed combinations exercise the same renderer and bind rig. |
| Cache skin geometry and sleeve masks | Adopted | Indexed arm removal and leg/ankle patches retain one skin draw. |
| Use inner-top variants | Adopted | The visible front panel keeps its stripe design under the overshirt. The collar was moved after evaluated intersections were found. |
| Bake neutral vertex shading | Adopted | One color multiplier per modular part and alternating brightness for the Breton stripes. |
| Split shared hair from fitted garments | Deferred | The measured per-body pack is 116,428 B. Separate fitting removes the shared-hair assumption for this slice. |
| Transfer weights from a full cage | Modified | Existing welded topology and analytical bone weights suffice for these items. Bind matrices and weight normalization are enforced. |
| Use nearest-face distance for all clipping | Modified | Near an open front, signed nearest-face distance can select the wrong surface. The layered-shirt gate uses triangle intersections and keeps the signed probe at the known shorts overlap. |

For Milestone 4, keep the Studio controls and compatibility rules as the reference for the production Wardrobe adapter. Add the remaining mesh variants behind the same asset and pose gates, then measure lazy loading on physical phones before promotion. Persistence remains a later milestone.
