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

## The hero GT coupé (`hero-coupe-1.glb`)

`hero_coupe.py` makes `assets/models/hero-coupe-1.glb`: an original Mediterranean grand-tourer sports coupé matching the `gt` car class footprint (`PROF.gt`: wheelbase `2.80 m`, half-width `0.95 m`, wheel radius `0.36 m`, Y-up, nose toward `+Z`, road at `y = 0`). It reuses the same `?models=glb` loader in `js/core.js` (`MODELS`, `loadModel`, `modelsReady`, `modelFree`, `modelFailed`, `vendor/GLTFLoader.js`) as the harbour boat above.

Reproduce it (Blender 5.3, from the repository root):

```sh
blender --background --factory-startup --python tools/blender/hero_coupe.py -- \
  --out assets/models/hero-coupe-1.glb --stats tools/blender/hero-coupe-1.stats.json
```

Repeated runs produce identical bytes (verified SHA-256 `5578a6c3992b8b896074f53f88347181a29e51fffa0ae2e2a224d2d04ddfc583`).

### Vehicle budget & runtime integration

| Metric | Budget | Measured (`hero-coupe-1.glb`) |
| --- | --- | --- |
| File size (plain GLB, no Draco/WASM) | `<= 200 KB` | `70,052 B` (`68.4 KB`) |
| Triangle count | `<= 5,000` | `1,248` |
| Meshes / draw calls | `<= 3` | `3` (`BodyPaint`, `TrimDetails`, `Glass`) |
| Dynamic paint & wheels | Preserved | `BodyPaint` dynamically tinted via `car.paint(hex)`; procedural animated wheels & brake calipers retained |
| Shader warm-up | Zero runtime compile stutter | `carGlbWarm()` compiles matching stand-in materials inside `warmUp()` when `?models=glb` is active |

Benchmark on a hardware GPU (Windows D3D11):

```sh
node tools/blender/measure-vehicle.cjs
```

Run verification tests:

```sh
npx playwright test tests/vehicle-glb-asset.spec.js tests/vehicle-glb.spec.js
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
