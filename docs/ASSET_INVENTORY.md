# Commercial asset inventory

Updated 14 November 2026. Scope: runtime and tracked assets on the merged Port Meridien island implementation through Old Quay, the harbour, procedural boat sound, renderer warm-up and the first pedestrians. This is an evidence register, **not** a certificate of authorship, trademark availability or commercial-sale permission. Earlier source/version notes below remain historical evidence where explicitly described; new gameplay additions have been reclassified rather than presumed cleared.

## External runtime dependencies and fonts

| Asset | Exact use/source | Licence evidence | Release action |
| --- | --- | --- | --- |
| three.js r128 / 0.128.0 | `vendor/three.min.js` (copied from the npm package; byte-identical to cdnjs's r128, same SRI hash in index.html) | `vendor/three.LICENSE`: MIT, copyright 2010–2021 three.js authors; [upstream](https://github.com/mrdoob/three.js/blob/r128/LICENSE) | Bundled 28 Nov 2026. Keep the licence file beside it. |
| Firebase 10.12.2 app compat | cdnjs, lazy cloud setup | Matching npm package declares Apache-2.0; [SDK licence](https://github.com/firebase/firebase-js-sdk/blob/master/LICENSE) also contains third-party notices | Preserve applicable licence/NOTICE content for the exact distributed bundle. Cloud disabled by empty configuration today. |
| Firebase 10.12.2 auth compat | Same CDN/version | Same evidence | Same; service terms are separate from SDK licence. |
| Firebase 10.12.2 firestore compat | Same CDN/version | Same evidence; upstream includes protobuf BSD notice | Check bundled third-party notices, not just package-level SPDX. |
| Barlow 400/600/700 | `fonts/barlow-*.woff2` and `fonts/fonts.css` (latin, latin-ext, vietnamese; from @fontsource/barlow 5.3.0) | `fonts/OFL.txt`: copyright 2017 The Barlow Project Authors, SIL OFL 1.1 | Bundled 28 Nov 2026; the WOFF2 files in the repository are the pinned binaries. |
| Barlow Condensed 600/700/800 | `fonts/barlow-condensed-*.woff2` (from @fontsource/barlow-condensed 5.3.0) | Same family project, OFL 1.1 | Same. |
| System fallback fonts | system-ui, -apple-system, Segoe UI, Arial Narrow, Arial, Helvetica, sans-serif; CSS and canvas text | Resolved from the user's device; no font files supplied by this repo | Do not copy OS font binaries into the release. Use licensed bundled Barlow for consistent downloadable rendering if needed. |

MIT permits commercial distribution subject to its notice condition. OFL permits software bundling under its conditions, including retaining licence/copyright and not selling the font alone. Firebase's package declaration does not replace review of its embedded notices. Sources were checked alongside local dependency metadata; latest upstream Firebase licence is not proof of every historical bundle's exact contents.

## Recorded music — provenance confirmed

Jo Yee generated all five recordings with Google Flow Music under a Google AI Pro plan (Flow Music Plus) on 7 December 2026, replacing the first soundtrack. She keeps the generation receipts in her private records. Each file is cut so it ends where its loop's crossfade finishes (`js/media.js`), re-encoded as 48 kHz MP3, with the download's tags and cover image removed.

| File | In-game title/use | SHA-256 |
| --- | --- | --- |
| `audio/showroom.mp3` | Dusk at the Seaside Boutique (7 December 2026); wardrobe, garage and dealer | `0ce7a1d76adb4ae3f70ff336e38b40487ab411b0ec0482011838bb2cb8539292` |
| `audio/cruise.mp3` | Mediterranean Afternoon (7 December 2026); free driving | `4d1497958ccb504162384b021f38253799d5f4fae0009588103d1a7604041be3` |
| `audio/highway.mp3` | Neon Harbour Run (7 December 2026); races | `153fe3d48e4f4c54eb5cd73658b98f802d27664cfa4df76e0e4cbe75cd2bd132` |
| `audio/reveal.mp3` | Morning Harbour Cue (7 December 2026); opening flyover, playing on into the Wardrobe room | `2620bf525f68bea0ef1a47dae0b4c196febd498dbdd8c40ffc46cd421e0560f9` |
| `audio/chase.mp3` | Midnight Ostinato (7 December 2026); police pursuits | `d71ca5079b5961a77cc1f2ec2574640779982dc75e23d1f48082bf0d626acd21` |


## Code-generated sound and imagery

The current implementation constructs the harbour boat, Old Quay environment and NPC pedestrians procedurally in `index.html`. The inspected runtime code does not import an additional boat-engine sample, pedestrian 3D-model file or character texture pack for these features. The inventory still needs a final shipped-file scan before commercial release; this statement does not independently certify asset ownership. Confirm inherited White Isle Drive code/assets and contributor or generator terms.

| Asset group | Generators/content | Source/licence status |
| --- | --- | --- |
| Engine, tyre/skid, brush, impact, UI beep; boat motor/water wash | Shared Web Audio oscillator/filter/noise graph: `audioInit`, `audioUpd`; boat mode passes motor-like rpm/throttle and speed-based wash to the existing graph; walking sets car volume to zero | Synthesized by repository code, **no newly licensed recorded outboard sample**. Document authorship/contributor chain. This is an audio approximation, not a separate dedicated boat recording. |
| Fallback procedural music | `makeMusic`: Cala Lounge and Coast Road; generated instruments/reverb/sequencing | Repository code describes these as original; provenance evidence still belongs in release records. The old comment saying “no audio files” is contradicted by the five MP3s listed above. |
| Favicon | Inline road-symbol SVG data URL | Repository markup; no external icon package found. |
| Sky/cloud/terrain | `cloudTex`, `groundDetailTex`, terrain vertex colours | Canvas/noise generation in repository. |
| Roads and buildings; Old Quay district | `asphaltTex`, road gutter canvas, lighting pool gradient; `buildOldQuay` creates six blocks: town houses, market stalls, clock tower and three warehouses from `js/quay.js`, the Harbour Iron Gym, garden housing, Harbour Hall, civic square, fountain and house rows | Procedural geometry/canvas textures made in repository; verify original code provenance and any inherited source rights. No external building or city-model asset was introduced by this feature. |
| House/dealer screens and signs | `tvTex`, Auto Gallery canvas sign | Repository drawing code and system font text. |
| Vegetation/water | `grassTex`, `waveNormalTex`, `foamTex` | Repository procedural textures. |
| Stone and road signage | `stoneTex`, `signAtlas` | Repository drawing code; signs use Arial/Helvetica fallbacks. |
| Car surfaces/instruments | metal texture, `gaugeTex`, environment map, body/material canvases, plate textures, wheel badge canvas | Repository drawing code; inspect actual badges, silhouettes and plate wording as well as make/model strings before sale. |
| Light/smoke/race graphics | radial sprite texture, smoke canvas, finish banner canvas | Repository drawing code. |
| HUD/maps/icons | CSS, canvas paths, text and Unicode symbols | Repository code; fonts above; no separate icon library found. |
| 3D world, vehicles and pedestrians | Procedural scenery, harbour boat/pier, improved player walker, traffic, hero cars and Old Quay NPCs (`pedLook`/`pedModel`; five meshes per NPC with shared geometry/material) | Repository geometry construction; 24 fictional make/model display names are approved and deployed, **not trademark-cleared**. Refer to `CAR_TRADEMARK_SEARCH_WORKSHEET.md` and the 144-entry `CAR_TRADEMARK_EVIDENCE_LOG.csv` (unchecked). Audit silhouettes, badges and plates separately before sale. No external rigged character model is loaded for the first pedestrian release. |
| Photo mode outputs | Runtime screenshots generated from the scene | Derived from all displayed assets; no independent asset clearance. |

## New feature-specific asset and graphics provenance

| System / merge | Runtime asset production and dependencies | Commercial-distribution review |
| --- | --- | --- |
| Initial-drive GPU warm-up (#18) | `carLights()` creates existing lights before first play; `warmUp()` uploads existing procedural/canvas textures and compiles scene shaders during the final loader step. `WARM` reports texture count, failures and elapsed milliseconds | Creates **no new third-party artwork, music or model**. Retain correct three.js MIT notices and distinguish SwiftShader measurements from real-phone performance. New shader variants may still arise from later cars, quality changes or WebGL context restoration |
| Boat/pier and sound (#12, #20) | `buildHarbour` / `boatPlace` create boat hull, timber pier, bollards and a code-generated wake. `boatUpdate` uses `audioUpd` for a speed-sensitive synthetic motor and water noise, through the existing Web Audio nodes | No separate boat audio sample was added to the inspected source; verify synthesis code provenance, not a fictional recording licence. Continue checking boat visual references, any sign design and third-party sound libraries if introduced later |
| Old Quay district (#21) | `buildOldQuay` lays out the blocks, garden, hall, square, fountain, planters and props. `js/quay.js` builds the town houses, shopfronts, tiled roofs, market stalls, clock tower and three warehouses in code, with one shader material that reuses `gymTexture`, and draws the shop names and the clock's dial on a canvas (`quaySignMap`; the shop names are invented) | Verify inherited procedural code and whether any signage/font artwork is derived from outside marks. No downloaded town building pack or texture atlas is evidenced by the current generator code |
| Old Quay pedestrians (#24) | `buildPeds` constructs 72 graph nodes, 72 pavement segments and 14 crossing edges; up to 10 adult NPC meshes (6 on touch devices). `pedLook` builds clothes, hair, skin, limbs as combined geometric meshes; `PED_MAT` is shared | No third-party rigged humanoid model or texture file is evidenced for these NPCs. Record provenance of procedural character code. Real-device GPU/mobile limits remain unverified; no NPC voice lines or spoken dialogue are shipped in this version |
| Blender harbour boat, `MODEL DETAIL` / `?models=glb` only (experimental) | `assets/models/harbour-boat-1.glb`, generated by `tools/blender/harbour_boat.py` (see below); loaded by `vendor/GLTFLoader.js` only when opted in via Pause → `MODEL DETAIL` (`localStorage["port-meridien-models"]`) or `?models=glb`. Off by default (`Classic`): without opt-in neither file is fetched and the boat is the procedural one above | The model is **generated from repository code**, with no downloaded model, texture, reference image or add-on; its 2 tiny palette pictures are written by the same script. GLTFLoader is three.js r128's own file (MIT, same `vendor/three.LICENSE`). Review the boat's silhouette for resemblance to real products, like the cars, before sale |
| Blender vehicle pipeline prototypes (`sports-coupe-2.glb`, `luxury-sedan-2.glb`, `suv-2.glb`, `supercar-2.glb`, `hatchback-1.glb`, `muscle-coupe-1.glb`, `roadster-1.glb`, `police-cruiser-2.glb`, `delivery-van-2.glb`), `MODEL DETAIL` / `?models=glb` only (experimental) | Generated by `tools/blender/build_vehicles.py` + `tools/blender/vehicle_kit.py` (see below); share the existing `js/core.js` loader (`MODELS`, `loadModel`, `vendor/GLTFLoader.js`) when `MODEL DETAIL` is `Enhanced Vehicles`/`Enhanced World` or `?models=glb` is set. Off by default (`Classic`) | Original repository Blender Python geometry with no downloaded model, texture, reference image or add-on. Retain `vendor/three.LICENSE` MIT notice alongside `vendor/GLTFLoader.js`. Review silhouettes before commercial sale |

### Blender model files

Harbour Hall and the compass fountain are original repository assets for Enhanced World. The geometry, lettering, palette and paving were made from scratch with no imported fonts, pictures or models. The project retains its existing rights and licence terms. See [Harbour Square](HARBOUR_SQUARE.md) for the build and capture notes.

Each file records what made it, so it can be made again and checked. The model, vehicle and harbour square asset tests check these files.

| File | Generator and command | Blender | SHA-256 | Size | Triangles | Draw calls |
| --- | --- | --- | --- | --- | --- | --- |
| `assets/models/harbour-square-1.glb` | `tools/blender/harbour_square.py` ([build](HARBOUR_SQUARE.md)) | 5.3.0 | `d6abaec63285d8b0d54351c5a303fa71c5e84dbde977096c42048be46c84d917` | 266,608 bytes | 5,932 (hall 3,010, glazing and lettering 146, basin 1,380, water 1,396) | Four opaque draws |
| `assets/models/harbour-boat-1.glb` | `tools/blender/harbour_boat.py`: `blender --background --factory-startup --python tools/blender/harbour_boat.py -- --out assets/models/harbour-boat-1.glb --stats tools/blender/harbour-boat-1.stats.json` (`tools/blender/README.md`) | 5.3.0 | `7523378d5d09668e6b8a4840308fced14579a3bdc704ac596febab086a1dc40b` | 199,088 bytes | 4,015 (hull and fittings 3,979, windscreen 36) | 2 meshes, plus the game's own wake: 3 |
| `assets/models/vehicles/sports-coupe-2.glb` | `tools/blender/build_vehicles.py`: `blender --background --factory-startup --python tools/blender/build_vehicles.py -- --vehicle sports-coupe --verify-deterministic` (`tools/blender/README.md`) | 5.3.1 | `7eef221d71eb53be067764fb9841cdcaa774af4eb41349a9cc65bfdea75cb538` | 144,264 bytes | 4,566 (Body 2,096, Trim 2,310, Glass 160) | 3 meshes, 3 draws (retains procedural wheels/calipers, plates, tips, wings & dynamic lamp glow) |
| `assets/models/vehicles/luxury-sedan-2.glb` | `tools/blender/build_vehicles.py`: `blender --background --factory-startup --python tools/blender/build_vehicles.py -- --vehicle luxury-sedan --verify-deterministic` (`tools/blender/README.md`) | 5.3.1 | `e978221fe13a47e13d8bdc952c5f05296fd5515efb7640905d9efe762d25d2e4` | 150,532 bytes | 4,868 (Body 2,344, Trim 2,364, Glass 160) | 3 meshes, 3 draws (retains procedural wheels & traffic collision footprint) |
| `assets/models/vehicles/suv-2.glb` | `tools/blender/build_vehicles.py`: `blender --background --factory-startup --python tools/blender/build_vehicles.py -- --vehicle suv --verify-deterministic` (`tools/blender/README.md`) | 5.3.1 | `cf8f562344340afa16e07e8cd2fd2b952ceae80103524ce83a205f5dc3e7ac84` | 154,080 bytes | 4,910 (Body 1,992, Trim 2,758, Glass 160) | 3 meshes, 3 draws (retains procedural wheels/calipers, plates, tips, wings & dynamic lamp glow) |
| `assets/models/vehicles/supercar-2.glb` | `tools/blender/build_vehicles.py`: `blender --background --factory-startup --python tools/blender/build_vehicles.py -- --vehicle supercar --verify-deterministic` (`tools/blender/README.md`) | 5.3.1 | `3fb5bdb47e9b974c0f52a335864baf48566ecc024137d4893f6ac5240ed6bafc` | 149,308 bytes | 4,724 (Body 2,072, Trim 2,492, Glass 160) | 3 meshes, 3 draws (retains procedural wheels/calipers, plates, tips, wings & dynamic lamp glow) |
| `assets/models/vehicles/police-cruiser-2.glb` | `tools/blender/build_vehicles.py`: `blender --background --factory-startup --python tools/blender/build_vehicles.py -- --vehicle police-cruiser --verify-deterministic` (`tools/blender/README.md`) | 5.3.1 | `af792d96f5fc7b095dd7716c66abd709274f1fa347a9498d35d7939917c9ad54` | 173,420 bytes | 4,968 (Body 1,904, Trim 2,904, Glass 160) | 3 meshes, 3 draws (retains procedural wheels & flashing red/blue roof beacons) |
| `assets/models/vehicles/delivery-van-2.glb` | `tools/blender/build_vehicles.py`: `blender --background --factory-startup --python tools/blender/build_vehicles.py -- --vehicle delivery-van --verify-deterministic` (`tools/blender/README.md`) | 5.3.1 | `0dc3a094e57c6e0e190a40887252cbe055b043727d4d3842e95f08226e71d431` | 139,732 bytes | 4,152 (Body 1,672, Trim 2,384, Glass 96) | 3 meshes, 3 draws (retains procedural wheels & traffic collision footprint) |
| `assets/models/vehicles/hatchback-1.glb` | `tools/blender/build_vehicles.py`: `blender --background --factory-startup --python tools/blender/build_vehicles.py -- --vehicle hatchback --verify-deterministic` (`tools/blender/README.md`) | 5.3.1 | `8a494b020d7b07981ac880cdcdf4e3abb7618dfd2141a809711a4664480a90e5` | 145,368 bytes | 4,638 (Body 2,320, Trim 2,158, Glass 160) | 3 meshes, 3 draws (retains procedural wheels/calipers, plates, tips, wings & dynamic lamp glow) |
| `assets/models/vehicles/muscle-coupe-1.glb` | `tools/blender/build_vehicles.py`: `blender --background --factory-startup --python tools/blender/build_vehicles.py -- --vehicle muscle-coupe --verify-deterministic` (`tools/blender/README.md`) | 5.3.1 | `55e4f901d05d139eac6f1409de4029eed955a100c468422d582b60c6f5fbd44f` | 141,828 bytes | 4,600 (Body 2,264, Trim 2,176, Glass 160) | 3 meshes, 3 draws (retains procedural wheels/calipers, plates, tips, wings & dynamic lamp glow) |
| `assets/models/vehicles/roadster-1.glb` | `tools/blender/build_vehicles.py`: `blender --background --factory-startup --python tools/blender/build_vehicles.py -- --vehicle roadster --verify-deterministic` (`tools/blender/README.md`) | 5.3.1 | `90b98537f8ae590b282a2c8ca669edeabea75c06a7ef4accfa8a1a972476065a` | 134,296 bytes | 3,960 (Body 1,880, Trim 2,040, Glass 40) | 3 meshes, 3 draws (retains procedural wheels/calipers, plates, tips, wings & dynamic lamp glow) |
| `assets/models/characters/humanoid-proto-1.glb` | `tools/blender/humanoid_proto.py`: `blender --background --factory-startup --python tools/blender/humanoid_proto.py -- --verify-deterministic` (`tools/blender/README.md`, `?models=glb&char=glb` experimental only) | 5.3.0 | `bcd5656d5361f29192d710cbf1892d207f69985f4fe99c49396f74c27762433c` | 155,940 bytes | 2,002 (SkinBody 846, Hair 168, TopGarment 516, BottomGarment 312, Footwear 160) | 5 modular skinned meshes, 19 bones, 4 animations (`Idle`, `Walk`, `Run`, `Sit`) |
| `assets/models/characters/body-masc-1.glb` | Original deterministic geometry and vertex colors in `tools/blender/humanoid_kit.py`, built on the repository's prototype rig; Idle, Walk and Run hold the upper arms 0.05 rad further out than the prototype. Look pass (5 December 2026): shaped arms, hands with a palm and thumb, a narrower Walk and Run, a shorter Run stride, Sit hands on the thighs, eyes with iris and pupil, a nose, lips and a Blink morph target. Isolated preview only. | 5.3.0 | `d82f168a142cfaa5da020fd4b30acbe48d2d408fa9532e16d2f156ab0aca9458` | 200,448 bytes | 2,990 | Body_Masc, 5 skinned meshes / 6 draws, 19 bones, 0 textures, 4 clips, 1 morph target (Blink) |
| `assets/models/characters/body-fem-1.glb` | Original deterministic geometry and vertex colors in `tools/blender/humanoid_kit.py`, built on the repository's prototype rig; Idle, Walk and Run hold the upper arms 0.05 rad further out than the prototype. Look pass (5 December 2026): shaped arms, hands with a palm and thumb, a narrower Walk and Run, a shorter Run stride, Sit hands on the thighs, eyes with iris and pupil, a nose, lips and a Blink morph target. Isolated preview only. | 5.3.0 | `00c95a886e1082fb3140b28837cf24756f6310ce69c4a4c42957969c37879127` | 202,200 bytes | 3,038 | Body_Fem, 5 skinned meshes / 6 draws, 19 bones, 0 textures, 4 clips, 1 morph target (Blink) |

**What is not implemented as a shipped asset:** no separate walking footstep recording, imported human GLB/FBX, recorded outboard motor, NPC voice/dialogue or police/weapon asset as of this revision. The separate city world is still proposed. `docs/CHARACTER_ASSET_OPTIONS.md` describes potential licensed/CC0 sources and must not be read as an inventory of loaded assets.

## Tooling and transitive dependencies

[DEPENDENCY_INVENTORY.md](DEPENDENCY_INVENTORY.md) lists all 173 lockfile package entries with version, declared licence and registry source. Direct tooling: @playwright/test 1.63.0 (Apache-2.0), ESLint 9.39.4 (MIT), globals 15.15.0 (MIT), plus the Firebase/three packages used to serve matching offline test fixtures. These are development dependencies, not a reason to include node_modules in a game package. Browser binaries and CI runner software are external test infrastructure and not shipped assets here.

The lock inventory is metadata, not a full notice bundle. Before shipping any package beyond index.html/audio and chosen vendored runtime files, inspect its actual licence files and embedded notices. No broad “all assets cleared” conclusion is supported by this repository.

## Release blockers and records

1. Recorded-music provenance is closed for the five MP3s listed above.
2. The 24 fictional display names are approved and in code, but perform actual trademark searches and obtain appropriate jurisdiction-specific review; the evidence log currently marks every register task `not_checked`. Separately review car shapes, grilles, badges, plates and marketing renders.
3. Prepare THIRD_PARTY_NOTICES and licence copies for the exact release files; pin/hashes for fonts and vendored JS.
4. Confirm ownership/contributor permissions for inherited project code and generated assets. Missing project LICENSE does not require making the game open source; it means this audit cannot infer a distribution grant from the repo.
5. Capture a final shipped-file manifest with hashes, including the current procedural boat, Old Quay, pedestrians, music and fonts. Re-audit any new police, city, imported-character or recorded-audio assets when introduced; do not treat this inventory as permanent clearance.

## Modular Character Studio packs

Original deterministic procedural assets generated with Blender 5.3.1 from
`tools/blender/wardrobe_kit.py`. The four supplied Gemini concept sheets
inform silhouettes and color direction. The packs contain original mesh
geometry and vertex colors and use the same terms as the project-authored
Character Foundation assets. They are served by the local Character Studio.

| Pack | Bytes | SHA-256 |
| --- | ---: | --- |
| wardrobe-masc-1.glb | 179108 | cdd6bb16d8da05ea90e486f19d684a974a184fcaa0f3af75d3425bd75a3f159f |
| wardrobe-fem-1.glb | 179140 | 3e11c4e8d38205227fe38fe5e42206683a89ff6d9c6cc6d53f816abeba767bc4 |
