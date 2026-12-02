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

The Armature keeps the prototype's 19 joint names, rest transforms, hierarchy and inverse bind matrices. The five mesh objects are scene roots that reference that same skin. Both bodies export the same animation tracks. The foundation uses shared sole-contact adjustments for Idle and Walk, keeps lift in Run, and retains the Sit pose and timings. The aim quaternions and Hand.R attachment can use the same bind axes. The bench and helm still use the existing Sit attachment offsets.

The live game continues to load its established prototype under Enhanced World. The foundation GLBs load only in a test-owned preview with the same pinned/SRI-verified Three.js r128 and GLTFLoader. Compare the [prototype](character-foundation/humanoid-proto-1.png), [Body_Masc](character-foundation/body-masc-1.png) and [Body_Fem](character-foundation/body-fem-1.png). The pose sheets include a reference seat. The existing browser tests separately exercise the live bench and helm.

Each base stays under 200,000 bytes, 3,200 active triangles and 7 draws, with 19 bones, 6 active draws and zero textures. These are asset measurements. Physical-phone frame pacing and layered outfit fit remain future validation.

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
