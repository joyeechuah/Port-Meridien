# Harbour Square | Old Quay

## Direction

Harbour Hall takes its cues from a 1930s passenger terminal. A long cream canopy and bands of blue glass lead the eye to a single stepped centre above the doors. A brass and ivory sail marks the entrance. The sides facing the road have deep sunshades and shutters. From the café, the turquoise borders and brass diamonds lead past the fountain to the colonnade. The palette combines sun-faded coral, dark marine blue, brass and limestone.

The reference is the playable island on `8aec032`, particularly the view from the café and the west approach. Old Quay has colourful shop awnings but flat paving, repeated windows and blank signs. The hall reads as a pale box. Its portal sits behind its surround and a solid slab hides the fountain water. The cockpit also has flat instruments and heavy pillars, but six vehicle families already have alternative Blender bodies. One public square reaches walkers, seated players and drivers without disturbing wheel, livery or camera contracts.

## Scope and cost, set before modelling

- Use the existing 40 × 24 m hall, 32 m portico and 4.85 m basin radius. Keep steps within the portico obstacle. Pair larger forms readable at 100 m with details visible at 10 m.
- Keep Classic and Enhanced Vehicles independent of scenery downloads. Repair the two obscured surfaces and dress the existing plaza slabs in every mode. Enhanced World can swap both landmarks as a single transaction. Keep the old forms until the whole file is usable.
- The 960 × 540 Enhanced World west walk drew 1,236,243 triangles in 397 calls. Aim below 1% of those triangles for the whole replacement, at most four model draws and one pavement draw. One small repeating tile, no new lights or per-frame traversal. Keep the two landmarks together below the cost of two existing harbour boats (400 kB). Check culling before adding LOD.
- Keep every road, terrain height, floor sample, obstacle, crossing, seat, marker and interaction. The hall remains an exterior. Keep simulation, multiplayer, save data and graphics settings independent of the model. No map expansion or change to the earlier city proposal.

On 13 December 2026 the owner approved a limit of fewer than 400,000 bytes and fewer than 12,000 triangles per scenery GLB in Enhanced World only. Vehicle limits remain at most 200,000 bytes, 5,000 triangles and three meshes per vehicle.

## Build and verify

From the repository root with Blender 5.3 on the path, use the following command. Omit `--blend` for a runtime-only rebuild. Put the editable scene outside the site.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/blender/harbour_square.py -- --blend ../Harbour-Square.blend
PORT=4175 npx playwright test tests/harbour-square.spec.js tests/old-quay.spec.js tests/old-quay-access-regressions.spec.js
```

In PowerShell set `$env:PORT='4175'` first and omit the inline assignment on the test command.

The script starts from an empty scene. The five-bay colonnade has a wider central opening of about 5.8 m so both wall lanterns remain visible from the steps. The stepped parapet rises to 16.34 m. Glazed bowls, a low brass cap and eight pairs of static water arcs sit within the 4.85 m obstacle. Lettering is drawn from strokes in the generator. All geometry, colours, lettering and paving are original to the project. No third-party art, fonts or texture licences were added.

- **Source.** The editable scene keeps the fountain 65 m south of the hall. The script checks duplicate faces, areas and normals. The architectural details include open surfaces for single-sided rendering. Local UVs repeat every four metres and overlap intentionally. Use a separate unwrap for a future lightmap.
- **Export.** Each landmark returns to its own ground pivot before Y-up export. Vertex colours carry the contact shade. The untextured GLB drops UVs. The repository's `glb_quantize.py` packs normal and colour bytes. No new decoder, shader or library is needed. Two background builds in Blender 5.3.0 produced the same SHA-256 in [the inventory](ASSET_INVENTORY.md). The glTF validator reported zero errors and zero warnings.
- **Runtime.** In Pause, choose Model Detail, then Enhanced World, or use `?models=glb&char=glb`. Only that mode requests the GLB. The existing loader owns timeouts and late disposal. Until all four named parts pass validation, a separate group draws the Classic hall and fountain. The swap releases only that group's geometries. Opaque stone and water use the exported standard materials. Fanlights, pier lamps and sign lettering join the town's existing day and night material. The hall and basin cast shadows. Both landmarks retain independent frustum culling.
- **All modes.** The door clears its surround. The Classic fountain's new hollow coping leaves the water surface at 0.87 m, 2 cm below the rim. The town batches keep both wall lanterns, their dusk response, the flagpole and the flag in place during a model swap. The generator omits its former lower flag so only one flies. A seeded 256 × 256 tile, diamond inlays and stone bands share one paving mesh. The six original slab tops still drive foot contact. The apron spans the grass to the steps, 1 cm above the terrain. No new obstacle, seat, loading screen, save field, per-frame update or network message.

## Gameplay comparisons

Both columns use Enhanced World. Direct captures from the game's WebGL canvas omit the HTML overlays. The test harness positions the player and uses the in-game camera and projection. Positions below are the car or walker in metres, with heading in radians. The desktop canvas is 960 × 540. The portrait canvas is 390 × 844.

| View | Before | After |
| --- | --- | --- |
| From the cafés · 650, 153 · 3.025 | ![Before, square](images/harbour-square/base-square.jpg) | ![After, square](images/harbour-square/after-square.jpg) |
| Approach · 646, 111 · 2.83 | ![Before, walk](images/harbour-square/base-walk.jpg) | ![After, walk](images/harbour-square/after-walk.jpg) |
| Same approach at 22:30 | ![Before, night](images/harbour-square/base-night.jpg) | ![After, night](images/harbour-square/after-night.jpg) |
| Basin at 16:00 · 649, 141 · 2.45 | ![Before, basin](images/harbour-square/base-basin.jpg) | ![After, basin](images/harbour-square/after-basin.jpg) |
| Steps · 655, 97 · π | ![Before, door](images/harbour-square/base-door.jpg) | ![After, door](images/harbour-square/after-door.jpg) |
| Chase · 620, 116 · π | ![Before, chase](images/harbour-square/base-chase.jpg) | ![After, chase](images/harbour-square/after-chase.jpg) |
| Driver · 620, 104 · π | ![Before, driver](images/harbour-square/base-driver.jpg) | ![After, driver](images/harbour-square/after-driver.jpg) |
| Long view · 655, 180 · π | ![Before, distant](images/harbour-square/base-distant.jpg) | ![After, distant](images/harbour-square/after-distant.jpg) |
| Portrait at 16:00 · 650, 153 · 3.025 | ![Before, mobile](images/harbour-square/base-mobile.jpg) | ![After, mobile](images/harbour-square/after-mobile.jpg) |

### Classic rim check

The view below compares the original PR with the reviewed Classic fountain, at the same approach and 16:00 lighting as the basin view above. The original water disc stood 3.3 cm above the solid cap. The revised pool sits inside a hollow rim.

| Original PR (1c36920) | Revised Classic |
| --- | --- |
| ![Water above the rim](images/harbour-square/classic-old-basin.jpg) | ![Recessed water](images/harbour-square/classic-new-basin.jpg) |

## Measurements

The baseline used the two unmodified runtime scripts from `8aec032`. The comparison used the same Playwright fixture, local server, Chromium, Three.js r128, 1× resolution, shadows and Enhanced World settings. Random seed 5527, sky clock 5, 13:00 unless labelled. The game left the garage, parked by the square and used its own chase, driver and on-foot cameras. Moving traffic meshes were hidden for the stills. All nine pairs agreed in position, orientation and field of view to three decimal places.

| View | Calls before | Calls after | Triangles before | Triangles after |
| --- | ---: | ---: | ---: | ---: |
| Chase | 391 | 393 | 1,190,885 | 1,192,613 |
| Driver | 374 | 376 | 1,148,477 | 1,150,205 |
| Café | 391 | 395 | 1,159,575 | 1,164,079 |
| Walk | 343 | 345 | 1,095,231 | 1,096,959 |
| Steps | 344 | 346 | 1,139,941 | 1,141,669 |
| Night | 348 | 350 | 1,102,781 | 1,104,509 |
| Basin | 276 | 280 | 1,080,579 | 1,085,083 |
| Long view | 409 | 413 | 1,191,363 | 1,195,867 |
| Portrait | 179 | 183 | 1,071,626 | 1,076,130 |

The largest increase was 4,504 triangles (under 0.43%) and four draws. Culling removes the fountain on the approach. A second model for distance would add bytes and a transition at this scale. Revisit LOD if other civic buildings are added.

| Cost | Before | After |
| --- | ---: | ---: |
| Scene geometry attribute and index bytes | 46,190,406 | 46,124,454 |
| Walk renderer geometry / texture counts | 407 / 96 | 411 / 97 |
| Scenery download in Enhanced World | 0 | 266,608 bytes |
| Extra runtime script bytes, LF, uncompressed | 0 | 5,155 |
| Median grid time per 20,000 queries | 6.6 ms | 4.1 ms |
| Obstacle callbacks per sweep | 147,062 | 147,062 |
| Local garage load, one software run | 14.95 s | 15.16 s |
| Median completed software draw | 3,100.6 ms | 2,422.9 ms |
| Software draws per second, mean throughput | 0.32 | 0.40 |

The scene count sums unique geometry arrays, excluding driver overhead, temporary resources and cached templates. The single new RGBA8 paving tile costs about 341 KiB with mipmaps. Classic and Enhanced Vehicles request no additional model. The grid test swept x = 645 + i mod 20, z = 85 + i mod 70 with radius 3 m in each view. The runtime collision code is unchanged.

Windows SwiftShader software timings include a blocking pixel read after each of nine warmed walk draws. Garage load measures fixture open to garage with automatic drawing suppressed. CPU contention varied during these runs. The single load times and software draw spread do not establish a startup penalty or a speed-up. See the hardware measurements below.

### Real-time hardware check

Chromium on Windows, Intel Iris Xe via Direct3D 11, real frame loop and traffic, same scale, shadows, seed and 960 × 540 west walk. Three fresh contexts per build in the order baseline, change, change, baseline, baseline, change. After 60 warm-up frames, record 180 intervals between animation callbacks per run. Values below are medians across runs.

| Metric | Baseline | Change |
| --- | ---: | ---: |
| Frames per second | 36.75 | 38.18 |
| Mean frame interval | 27.21 ms | 26.20 ms |
| Median frame interval | 33.3 ms | 33.2 ms |
| 95th percentile interval | 33.6 ms | 33.5 ms |
| Open to garage on localhost | 13.47 s | 10.02 s |
| Obstacle grid per 100,000 queries, 15 batches | 39.9 ms | 44.2 ms |
| Draw calls at end of run with traffic | 398 | 385 |
| Visible triangles at end of run with traffic | 1,233,499 | 1,199,627 |

The runs spanned 36.38 to 37.25 FPS before and 34.30 to 39.00 FPS after. Traffic, shader cache and host load varied. Use the matched stills above to isolate the cost of the new scenery. Obstacle query timings overlapped (22.4 to 65.9 ms before and 21.4 to 61.3 ms after) and every run yielded the same 4,413,612 callbacks including warm-up. These short local runs cannot establish a speed-up or predict mobile or cold network performance.

## Validation and limits

Windows checks passed with zero lint or type errors, 11 Node tests, five harbour square checks and nine Old Quay and access tests. The surface test initially hit the Classic stone surround in front of the door. The new tests check the water level, shared flag, both wall lanterns at night, the first surface in front of the door and pool, asset bounds, delayed replacement, unchanged obstacles, floor samples and benches, the lighting response and rejection of an unrelated GLB. The PR's six Linux shards run the complete Chromium and drawn WebGL suites.

The fountain streams are static. No extra light sources or particle systems run in the square. The flag and water use opaque geometry. The colonnade is decorative and the hall remains closed. Portrait emulation cannot establish sustained phone performance. A physical phone run through the square with warm and cold caches should precede any change to the default model setting.
