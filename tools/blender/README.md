# Blender model files

Scripts that build some of the game's models in Blender and export them as GLB files under `assets/models/`. The game
draws them only with `?models=glb` in its address (experimental, off by default; `js/core.js` MODEL FILES). Without the
switch the game never asks for a model or its loader, and everything keeps the look it is built with in code.

Nothing here is published: GitHub Pages serves only `assets/` and the game's other files (`tests/support/stage-site.js`).

## The harbour boat

`harbour_boat.py` makes `assets/models/harbour-boat-1.glb`: an original 6.4 m sport motorboat (deep-V hull with a rub
rail and spray rails, a cockpit with a teak sole, a curved wrap-around windscreen, a dash with instruments and a
wheel, two bucket seats and a stern bench, a stainless bow rail, navigation lights, a swim platform and ladder, and
an outboard). It is built entirely from code: no downloaded model, texture or reference image.

Reproduce it (Blender 5.3, from the repository root):

```sh
blender --background --factory-startup --python tools/blender/harbour_boat.py -- \
  --out assets/models/harbour-boat-1.glb --stats tools/blender/harbour-boat-1.stats.json
```

The same script and Blender version give the same file, byte for byte (8 of 8 builds, with and without
`--threads 1`). That depends on `cutter_object` putting the cockpit's cutter in a fixed order: Blender's bevel lists
its faces in an order that changes from run to run, and the boolean passes that on to the exported file. The file's
SHA-256 is in `harbour-boat-1.stats.json` and `docs/ASSET_INVENTORY.md`, and `tests/models-asset.spec.js` checks they
match it. Add `--renders <dir>` for four EEVEE renders of it.

### How it fits the game

- **Same frame as the boat built in code** (`js/people.js` buildHarbour): metres, glTF Y up, bow towards +Z, port +X,
  keel at y -0.45 under the group's origin. It stays inside the boat's collision footprint (`boatFoot`: z -3.61 to
  +3.23, x within 1.18), which doesn't change.
- **Only the look changes.** `boatSkin` puts the model's two meshes into the same `BOAT.m` group and keeps the
  game's own wake; physics, camera, pier, the save and play-together messages are as before. Friends' copies of
  the boat change with it. The shapes built in code are then freed, with the materials nothing else uses (the pier
  shares two of them).
- **Budget**: about 5,000 triangles (3,975), two meshes so the boat and its wake are three draw calls, a plain GLB
  under 200 KB (196,912 bytes). No Draco or meshopt: the page's security policy allows no `blob:` workers or
  WebAssembly, and three.js r128 has no meshopt or WebP support anyway.
- **Materials**: one opaque material whose colour and baked ambient occlusion are vertex colours (linear, from the
  same sRGB hex values the game's code uses), with a 16x1 palette texture for each kind of surface's roughness and
  metalness (glTF metallicRoughness) and a second 16x1 palette as the emissive map that lights the navigation lights
  at night. The windscreen is the second, transparent material.
- **Loading**: `vendor/GLTFLoader.js` is three.js r128's own loader, byte for byte, from the same npm package as
  `vendor/three.min.js` (MIT, `vendor/three.LICENSE`), added to the page only when a model is asked for and checked
  against its hash. `js/core.js` modelReader loads pictures through an `<img>`: r128's default in Chrome fetch()es
  them from `blob:` addresses, which the page's `connect-src` refuses.

- **A smooth change of look**: the shader programs of the hull and the windscreen are built with the others during
  the game's warm-up, for stand-ins (`js/people.js` boatWarm) whose settings must match the model's materials; the
  model then takes over the stand-ins' materials. If one of the model's materials changes (a new kind of picture,
  colours with alpha, one side or two), change its stand-in too. `tests/models-render.spec.js` fails if changing
  the look builds any program, or if the model is drawn with one its stand-in didn't have.

### Measuring it

```sh
node tools/blender/measure.cjs 5 > results.json
```

This draws both boats from the same camera, at the same hour and picture size, then changes the look while sailing
at full speed, in a new browser each time. It uses this computer's GPU (through Direct3D 11, so Windows only), and
stops if it gets a software renderer. Close other programs first, and compare several runs: they vary. The numbers
say nothing about a phone; use `?perf` there (`docs/PERFORMANCE_COMPARISON_PROTOCOL.md`).

### Changing it

Change the script, regenerate with the command above, and give the file a new name (`harbour-boat-2.glb`, and
`BOAT_MODEL` in `js/people.js`): only the game's scripts are cache-stamped when the site is published, so a changed
model under the same name could be served stale beside new code. Update the stats file, the hash in
`docs/ASSET_INVENTORY.md`, and run
`npx playwright test tests/models.spec.js tests/models-asset.spec.js tests/models-render.spec.js`.

## Reusable Vehicle Asset Pipeline (`tools/blender/vehicle_kit.py` & `build_vehicles.py`)

All experimental vehicle GLBs under `assets/models/vehicles/` are built by a single deterministic Blender 5.3 pipeline (`vehicle_kit.py` + `vehicles/*.py` specs + `build_vehicles.py` CLI). They reuse the shared `?models=glb` loader in `js/core.js` (`MODELS`, `loadModel`, `modelsReady`, `modelFree`, `modelFailed`, `vendor/GLTFLoader.js`) and share one 16×1 `metallicRoughness` + 16×1 `emissive` palette texture layout across all archetypes so swapping in multiple vehicle models compiles **zero extra WebGL shader programs**.

The [second vehicle pass](../../docs/VEHICLE_MODELS_2.md) keeps the original filenames and game anchors. The exporter runs `glb_quantize.py` to pack normals and vertex colours, preserving the two embedded PNG palettes. Reproduce the recorded files with Blender 5.3.1 from the repository root.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/blender/build_vehicles.py -- --all --verify-deterministic
```

Add `--renders <dir>` for 4-angle EEVEE studio inspection renders (`front_3q`, `rear_3q`, `side`, `top_3q`), or `--vehicle <name>` to build a single archetype.

### Vehicle budgets & runtime integration

| Vehicle (`assets/models/vehicles/`) | Game class | Size (`<= 200,000 B`) | Triangles (`<= 5,000`) | Meshes (`<= 3`) | SHA-256 |
| --- | --- | --- | --- | --- | --- |
| `sports-coupe-2.glb` | `gt` (hero coupé) | `144,264 B` (`140.9 KiB`) | `4,566` (`Body` 2,096, `Trim` 2,310, `Glass` 160) | `3` | `7eef221d71eb53be067764fb9841cdcaa774af4eb41349a9cc65bfdea75cb538` |
| `luxury-sedan-2.glb` | `sedan` (hero & traffic) | `150,532 B` (`147.0 KiB`) | `4,868` (`Body` 2,344, `Trim` 2,364, `Glass` 160) | `3` | `e978221fe13a47e13d8bdc952c5f05296fd5515efb7640905d9efe762d25d2e4` |
| `suv-2.glb` | `suv` (hero SUV) | `154,080 B` (`150.5 KiB`) | `4,910` (`Body` 1,992, `Trim` 2,758, `Glass` 160) | `3` | `cf8f562344340afa16e07e8cd2fd2b952ceae80103524ce83a205f5dc3e7ac84` |
| `supercar-2.glb` | `super` (hero supercar) | `149,308 B` (`145.8 KiB`) | `4,724` (`Body` 2,072, `Trim` 2,492, `Glass` 160) | `3` | `3fb5bdb47e9b974c0f52a335864baf48566ecc024137d4893f6ac5240ed6bafc` |
| `hatchback-1.glb` | `hatch` (hero hatchback) | `145,368 B` (`142.0 KiB`) | `4,638` (`Body` 2,320, `Trim` 2,158, `Glass` 160) | `3` | `8a494b020d7b07981ac880cdcdf4e3abb7618dfd2141a809711a4664480a90e5` |
| `muscle-coupe-1.glb` | `muscle` (hero muscle coupé) | `141,828 B` (`138.5 KiB`) | `4,600` (`Body` 2,264, `Trim` 2,176, `Glass` 160) | `3` | `55e4f901d05d139eac6f1409de4029eed955a100c468422d582b60c6f5fbd44f` |
| `roadster-1.glb` | `roadster` (hero open roadster) | `134,296 B` (`131.1 KiB`) | `3,960` (`Body` 1,880, `Trim` 2,040, `Glass` 40) | `3` | `90b98537f8ae590b282a2c8ca669edeabea75c06a7ef4accfa8a1a972476065a` |
| `police-cruiser-2.glb` | `police` (patrol cruiser) | `173,420 B` (`169.4 KiB`) | `4,968` (`Body` 1,904, `Trim` 2,904, `Glass` 160) | `3` | `af792d96f5fc7b095dd7716c66abd709274f1fa347a9498d35d7939917c9ad54` |
| `delivery-van-2.glb` | `van` (traffic commercial van) | `139,732 B` (`136.5 KiB`) | `4,152` (`Body` 1,672, `Trim` 2,384, `Glass` 96) | `3` | `0dc3a094e57c6e0e190a40887252cbe055b043727d4d3842e95f08226e71d431` |

- **Preserved gameplay & customization**: exact `PROF` wheelbases/wheel-arch alignment, procedural animated wheels & brake calipers, customizable plates, exhaust tips, rear wings, dynamic paint + finish + per-car window tint, dynamic night headlights & brake lights (`headM`/`tailM`), Play Together multiplayer sync, and clean procedural fallbacks.
- **Shader warm-up**: `carGlbWarm()` compiles matching stand-in materials inside `warmUp()` when `?models=glb` is active, and subsequent vehicle GLBs reuse the shared palette textures.
- **Versioning**: when changing a vehicle's attachment points or loader contract, bump its filename version (`-2.glb`) and update `CAR_GLB_SPECS` in `js/cars.js` so browsers never pair a cached GLB with updated script anchors.

Benchmark on a hardware GPU (Windows D3D11):

```sh
node tools/blender/measure-vehicle.cjs
```

Run verification tests:

```sh
npx playwright test tests/vehicle-glb-asset.spec.js tests/vehicle-glb.spec.js tests/vehicle-glb-integration.spec.js
```

## Experimental Rigged Humanoid Prototype (`humanoid-proto-1.glb`)

`humanoid_proto.py` generates `assets/models/characters/humanoid-proto-1.glb`: an original 1.76 m rigged Mediterranean humanoid with a 19-bone reusable Armature, 5 modular skinned meshes (`SkinBody` with 3D facial geometry, `Hair`, `TopGarment`, `BottomGarment`, `Footwear`), and 4 embedded looping animations (`Idle`, `Walk`, `Run`, `Sit`). See [docs/CHARACTER_GLB_ARCHITECTURE.md](../../docs/CHARACTER_GLB_ARCHITECTURE.md) for modular clothing and reusable NPC architecture details.

Reproduce and verify determinism (Blender 5.3, from repository root):

```sh
blender --background --factory-startup --python tools/blender/humanoid_proto.py -- --verify-deterministic
```

Add `--renders <dir>` to render `Idle`, `Walk`, `Run`, and `Sit` studio poses.

- **Opt-in experimental flag:** `?models=glb&char=glb` (off by default; neither default gameplay nor plain `?models=glb` requests it).
- **Budget:** `155,940 B` (`152.3 KB <= 200 KB`), `2,002` triangles (`<= 5,000`), `19` bones, `5` modular skinned meshes, plain glTF 2.0 (no Draco/meshopt/WASM), SHA-256 `bcd5656d5361f29192d710cbf1892d207f69985f4fe99c49396f74c27762433c`.
- **Verification tests:** `npx playwright test tests/character-glb.spec.js`.

## Character Foundation

Run with Blender 5.3.0 from the repository root:

```sh
blender --version
blender --background --factory-startup --python-exit-code 1 --python tools/blender/humanoid_kit.py -- --verify-deterministic
```

The generator reuses the prototype rig, mesh builder, animation authoring and exporter. It writes the two body GLBs and matching SHA-256 and budget statistics. It samples both shoe silhouettes before export and applies one shared contact curve to both characters. The source profiles, geometry and clothing are original to the repository.

`create_animation_clips` takes an optional `adjust(name, t, rots, hips)` hook; the foundation uses it for its narrower Walk and Run stance, its shorter Run stride and its Sit arms, and the prototype passes none, so its GLB is unchanged. The face's Blink is a shape key exported as a glTF morph target without normals (`export_morph_normal=False`); the Studio drives it at a resting rate. Each body stays under 205,000 bytes (owner decision, 5 December 2026).

To reproduce the visual evidence, set CHAR_FOUNDATION_PREVIEWS to an output directory and run npx playwright test tests/character-foundation-render.spec.js --project=webgl. This captures equivalent standing views, face close-up, Walk, Run and Sit using the repository's Three.js r128 loader, and a `-look.png` sheet per body with Studio-like views, the face with eyes open and shut, and arm, hand and seated-hand close-ups. The [pose sheets](../../docs/character-foundation/) include the prototype for comparison. The tests also record rig and pose measurements.
