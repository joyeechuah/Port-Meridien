# Vehicle models | Second pass

## Design review

The baseline is main at `13357b1`. The design pass compared each existing Blender model with its procedural counterpart in Old Quay. The parked cameras show the same paint, wheel centres and road. The player version of the van falls back to the sedan shape. The police cruiser uses the actual patrol car in both modes.

| Car | What the before views show | Plan |
| --- | --- | --- |
| Sports coupé | The blue bonnet continues under the windscreen. The glazing makes the seats look detached. The headlamps break up at the corners. | Frame a dark cabin, give the rear quarters more weight and sweep the lamps round a fuller nose. |
| Luxury sedan | Four handles sit on a continuous silver flank. The rear reads as a single slab below two thin lights. | Delineate the doors, give the side glass a bright border and separate the boot, lamp housings and lower bumper. |
| SUV | The tall sides have little relief, the tyres disappear into the dark green arches and the front markers dominate the lamps. | Wrap the wheel openings with dark cladding, add a lower step and give the grille and tailgate clearer edges. |
| Supercar | The glass takes on the orange of the deck. The intake breaks into three lines and the rear is close to the coupé. | Use a low canopy with a longer rake, a tapered intake and a dark rear light panel below the louvres. |
| Police cruiser | The patrol stripe disappears into the doors. The lightbar has little contrast against the roof. | Keep the patrol beacons and anchors, draw a navy sweep with a teal accent and repeat navy on the boot. |
| Delivery van | Blank cargo sides, a sliver of rear lamp and an unframed screen make the cab hard to read. | Add pressed panels, door tracks and hinges, delineate the cab and use upright rear light clusters. |

Keep all four wheel positions and tyre sizes. Shape the openings around them. The existing wheels, animated lights, paint, plates and points of attachment stay under game control. All six designs use original geometric details without badges.

## What changed

The first in-game comparison exposed missing lamp faces. The Blender materials were double-sided and hid an error in the order of the vertices. The game uses single-sided materials. The kit now builds the faces the right way round and omits the hidden back of the light and grille bands. The door seams follow the cross-sections of each body. The bonnet ridges are part of the body mesh. The mirrors, side mouldings, lamps and wheel surrounds have their own profiles.

The exterior now has a dark inner surface behind the glass. This stops paint showing through and replaces the block seats that used to emerge through the solid deck. This trades a view into the model for a darker window even at the lightest tint. The game still applies window tint and uses its own separate first-person cockpit. Linear colours stay in floating point until export. The paint and bright trim share a less metallic palette.

The GLBs retain the original names, axes, wheel clearances, light and plate anchors. The lowest and highest Y coordinates, wheelbase, track and tyre radius match the previous records for each model. Wheels, custom parts and moving lights remain procedural. Model Detail still defaults to Classic, which fetches no GLBs. Choose Enhanced Vehicles or Enhanced World in Pause to see the replacements. Existing liveries and contrast roofs that require procedural cars still use them. No runtime scripts, saves, cloud services or dependencies changed.

The SUV uses the original mirror stalk reach with larger painted caps. The first revision measured 2.324 m across the mirrors and failed the game's collision width check. The adjusted model measures 2.260 m against a 2.040 m profile, leaving 110 mm of overhang on each side. The hero car integration tests now check the body and trim on each side independently.

The reference photos guided the proportions, window lines and body curves. The sports cars have different silhouettes. The coupé has a rounded fastback and raised front wings. The supercar has a shorter bonnet, a forward cabin and a separate graphite lip around the intake. The sedan's glazing sweeps down to a short boot. A dark roof and a more upright rear window distinguish the SUV. The white patrol car carries Port Meridien’s navy sweep, a thin teal accent and a small eight-point compass on each rear door. Its beacons, animated by the game, sit on a slim cradle.

The side views exposed gaps under three rear bumpers. The rear trim now follows the rising floor. A ray test checks for daylight above it. Further checks keep the supercar bonnet clear of the windscreen and the lettering inside both patrol car door seams. In the parked models, the lowest tyre point at each of the 24 wheel positions was within 0.001 mm of ground level. The existing game wheels stay in use, including the simple solid discs on traffic cars.

## Build and verify

Use Blender 5.3.1 from the repository root. The assets on main were built with 5.3.0. A different exporter version can change the file hash. All six files matched byte for byte on repeated builds with the installed exporter.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/blender/build_vehicles.py -- --all --verify-deterministic
npm run lint
export PORT=4175
npx playwright test tests/vehicle-glb-asset.spec.js tests/models-asset.spec.js tests/models-render.spec.js tests/models.spec.js tests/model-settings.spec.js --project=chromium
npx playwright test tests/vehicle-glb.spec.js tests/vehicle-glb-integration.spec.js tests/glb-integration-coverage.spec.js --project=chromium
npx playwright test tests/vehicle-glb-render.spec.js tests/models-render.spec.js --project=webgl
```

In PowerShell use `$env:PORT='4175'` instead of the export command. The Chromium project filters out tests tagged `@webgl`. The last command exercises those separately. The local WebGL run used Chromium with Direct3D 11 on the Intel GPU.

[The generator](../tools/blender/build_vehicles.py) builds the original geometry and two 16 × 1 PNG palettes locally. No imported models, branding, fonts or textures were used. [The quantiser](../tools/blender/glb_quantize.py) copies embedded image data when repacking the geometry. It preserves float positions, packs normals as signed bytes with `KHR_mesh_quantization` and stores colours as normalised unsigned bytes. No external decoder is required. The glTF validator reported zero errors and warnings across all six files. The asset checks read index counts, nodes, palette dimensions, formats and hashes from the exported files. A visibility test checks the centre and four corners of each player plate from outside the bumpers.

## Asset costs

The ceilings remain **200,000 bytes, 5,000 triangles and three meshes per vehicle**. Each GLB has one primitive in each of Body, Trim and Glass. Draws count one main pass over those three meshes. Wheels, other runtime parts and shadow passes are extra. Exact SHA-256 values and per-mesh counts are in the [inventory](ASSET_INVENTORY.md) and [build records](../tools/blender/vehicles/).

| Vehicle | Bytes | Triangles | Meshes | GLB draws |
| --- | ---: | ---: | ---: | ---: |
| Sports coupé | 173,684 → 126,840 | 3,884 → 4,220 | 3 → 3 | 3 → 3 |
| Luxury sedan | 175,740 → 127,020 | 4,152 → 4,468 | 3 → 3 | 3 → 3 |
| SUV | 185,424 → 134,464 | 4,228 → 4,576 | 3 → 3 | 3 → 3 |
| Supercar | 171,636 → 128,412 | 3,720 → 4,308 | 3 → 3 | 3 → 3 |
| Police cruiser | 174,588 → 148,644 | 3,768 → 4,516 | 3 → 3 | 3 → 3 |
| Delivery van | 146,492 → 112,456 | 3,444 → 3,652 | 3 → 3 | 3 → 3 |

The six GLBs together fell from 1,027,564 to 777,836 bytes, a 24.3% reduction. Existing filenames mean clients may retain the previous files until their cache refreshes.

## Performance

Windows 11, Core i5-1155G7, 16 GB RAM, Intel Iris Xe via Direct3D 11, Playwright 1.63.0 Chromium, 960 × 540, scale 1, default shadows, Enhanced Vehicles. A seeded test drive on the Old Quay straight starts at (618, 162), heading north at 8 m/s. It moves the player and chase camera through the scene at a fixed step of 1/30 s. The harness places 13 sedans, five vans and two police cruisers in two rows ahead of the driver. Holding traffic positions to the same path isolates renderer cost from route changes. This is a controlled rendering comparison. It does not measure traffic AI throughput or sustained performance on a physical phone.

The script waits for all six assets in each fresh context, warms up for 60 frames, then measures 180 animation intervals with real WebGL draws. Draw calls and visible triangles include shadow passes. The table uses the median across three runs per build. FPS is calculated from elapsed time for the 180 frames. Frame time is the median individual interval in each run.

| Main → final build | Main at `13357b1` | Revised |
| --- | ---: | ---: |
| FPS by run | 33.25, 37.25, 36.62 | 37.91, 38.59, 37.91 |
| Median FPS | 36.62 | 37.91 |
| Mean frame interval (ms) | 27.31 | 26.38 |
| Median frame interval (ms) | 33.3 | 33.1 |
| Draw calls | 595 | 595 |
| Visible triangles | 1,625,760 | 1,637,736 |

The drive at `11f26ba`, before the police markings changed, submitted 11,976 extra triangles per frame (0.74%) with the same draw count. The run order was original, revised, revised, original, original, revised. Both builds used the same browser session and request handling. The harness checked the total bytes of the six loaded files against the build records.

Earlier trials varied enough to rule out a reliable speed claim. Separate batches on an early build measured 37.64 → 31.14 median FPS. Alternating builds gave 43.21 → 43.92 before the mirror adjustment, 45.20 → 43.05 afterwards and 47.59 → 53.48 on the first photo reference pass. These short samples on one laptop do not establish sustained performance on other devices.

## Matched gameplay views

The pictures are WebGL canvas captures with the HUD and surrounding traffic hidden. The vehicle faces north at (620, 116), seed 5527 and scale 1. Each row uses matched camera position, rotation, field of view, paint selection and canvas size. The three-quarter camera uses 32°, the side profile 26° and the rear portrait 45°. The side view uses an alternate paint selection and the sunlit side of the vehicle. The chase views use the game's parked camera at 14:00 and 22:30, with the lights on at night. Desktop is 864 × 486. Portrait is an emulated 390 × 844 viewport.

### Sports coupé

A curved fastback roof runs into the rear deck. Raised front wings frame a lower bonnet, with a small vent behind each front arch.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![Sports coupé, Three-quarter, classic](images/vehicles-2/gt-photo-classic.jpg) | ![Sports coupé, Three-quarter, before](images/vehicles-2/gt-photo-before.jpg) | ![Sports coupé, Three-quarter, after](images/vehicles-2/gt-photo-after.jpg) |
| Side profile | ![Sports coupé, Side profile, classic](images/vehicles-2/gt-side-classic.jpg) | ![Sports coupé, Side profile, before](images/vehicles-2/gt-side-before.jpg) | ![Sports coupé, Side profile, after](images/vehicles-2/gt-side-after.jpg) |
| Chase, 14:00 | ![Sports coupé, Chase, 14:00, classic](images/vehicles-2/gt-day-classic.jpg) | ![Sports coupé, Chase, 14:00, before](images/vehicles-2/gt-day-before.jpg) | ![Sports coupé, Chase, 14:00, after](images/vehicles-2/gt-day-after.jpg) |
| Chase, 22:30 | ![Sports coupé, Chase, 22:30, classic](images/vehicles-2/gt-night-classic.jpg) | ![Sports coupé, Chase, 22:30, before](images/vehicles-2/gt-night-before.jpg) | ![Sports coupé, Chase, 22:30, after](images/vehicles-2/gt-night-after.jpg) |
| Portrait | ![Sports coupé, Portrait, classic](images/vehicles-2/gt-phone-classic.jpg) | ![Sports coupé, Portrait, before](images/vehicles-2/gt-phone-before.jpg) | ![Sports coupé, Portrait, after](images/vehicles-2/gt-phone-after.jpg) |

### Luxury sedan

A longer sweep of glass meets a short boot. The lower door crease rises towards the rear wheels and the upper intake tapers at the corners.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![Luxury sedan, Three-quarter, classic](images/vehicles-2/sedan-photo-classic.jpg) | ![Luxury sedan, Three-quarter, before](images/vehicles-2/sedan-photo-before.jpg) | ![Luxury sedan, Three-quarter, after](images/vehicles-2/sedan-photo-after.jpg) |
| Side profile | ![Luxury sedan, Side profile, classic](images/vehicles-2/sedan-side-classic.jpg) | ![Luxury sedan, Side profile, before](images/vehicles-2/sedan-side-before.jpg) | ![Luxury sedan, Side profile, after](images/vehicles-2/sedan-side-after.jpg) |
| Chase, 14:00 | ![Luxury sedan, Chase, 14:00, classic](images/vehicles-2/sedan-day-classic.jpg) | ![Luxury sedan, Chase, 14:00, before](images/vehicles-2/sedan-day-before.jpg) | ![Luxury sedan, Chase, 14:00, after](images/vehicles-2/sedan-day-after.jpg) |
| Chase, 22:30 | ![Luxury sedan, Chase, 22:30, classic](images/vehicles-2/sedan-night-classic.jpg) | ![Luxury sedan, Chase, 22:30, before](images/vehicles-2/sedan-night-before.jpg) | ![Luxury sedan, Chase, 22:30, after](images/vehicles-2/sedan-night-after.jpg) |
| Portrait | ![Luxury sedan, Portrait, classic](images/vehicles-2/sedan-phone-classic.jpg) | ![Luxury sedan, Portrait, before](images/vehicles-2/sedan-phone-before.jpg) | ![Luxury sedan, Portrait, after](images/vehicles-2/sedan-phone-after.jpg) |

### SUV

The dark roof and window band sit above a strong shoulder. Wheel surrounds, recessed handles and a low step break up the tall sides.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![SUV, Three-quarter, classic](images/vehicles-2/suv-photo-classic.jpg) | ![SUV, Three-quarter, before](images/vehicles-2/suv-photo-before.jpg) | ![SUV, Three-quarter, after](images/vehicles-2/suv-photo-after.jpg) |
| Side profile | ![SUV, Side profile, classic](images/vehicles-2/suv-side-classic.jpg) | ![SUV, Side profile, before](images/vehicles-2/suv-side-before.jpg) | ![SUV, Side profile, after](images/vehicles-2/suv-side-after.jpg) |
| Chase, 14:00 | ![SUV, Chase, 14:00, classic](images/vehicles-2/suv-day-classic.jpg) | ![SUV, Chase, 14:00, before](images/vehicles-2/suv-day-before.jpg) | ![SUV, Chase, 14:00, after](images/vehicles-2/suv-day-after.jpg) |
| Chase, 22:30 | ![SUV, Chase, 22:30, classic](images/vehicles-2/suv-night-classic.jpg) | ![SUV, Chase, 22:30, before](images/vehicles-2/suv-night-before.jpg) | ![SUV, Chase, 22:30, after](images/vehicles-2/suv-night-after.jpg) |
| Portrait | ![SUV, Portrait, classic](images/vehicles-2/suv-phone-classic.jpg) | ![SUV, Portrait, before](images/vehicles-2/suv-phone-before.jpg) | ![SUV, Portrait, after](images/vehicles-2/suv-phone-after.jpg) |

### Supercar

The cabin sits farther forward. The lower windscreen edge clears the bonnet ridges and the side intake has a raised graphite lip.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![Supercar, Three-quarter, classic](images/vehicles-2/super-photo-classic.jpg) | ![Supercar, Three-quarter, before](images/vehicles-2/super-photo-before.jpg) | ![Supercar, Three-quarter, after](images/vehicles-2/super-photo-after.jpg) |
| Side profile | ![Supercar, Side profile, classic](images/vehicles-2/super-side-classic.jpg) | ![Supercar, Side profile, before](images/vehicles-2/super-side-before.jpg) | ![Supercar, Side profile, after](images/vehicles-2/super-side-after.jpg) |
| Chase, 14:00 | ![Supercar, Chase, 14:00, classic](images/vehicles-2/super-day-classic.jpg) | ![Supercar, Chase, 14:00, before](images/vehicles-2/super-day-before.jpg) | ![Supercar, Chase, 14:00, after](images/vehicles-2/super-day-after.jpg) |
| Chase, 22:30 | ![Supercar, Chase, 22:30, classic](images/vehicles-2/super-night-classic.jpg) | ![Supercar, Chase, 22:30, before](images/vehicles-2/super-night-before.jpg) | ![Supercar, Chase, 22:30, after](images/vehicles-2/super-night-after.jpg) |
| Portrait | ![Supercar, Portrait, classic](images/vehicles-2/super-phone-classic.jpg) | ![Supercar, Portrait, before](images/vehicles-2/super-phone-before.jpg) | ![Supercar, Portrait, after](images/vehicles-2/super-phone-after.jpg) |

### Police cruiser

A navy stripe runs low along the doors and rises above the rear wheels. A teal line follows its upper edge. The lettering fits inside both front door seams. The game still animates the red and blue beacons.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![Police cruiser, Three-quarter, classic](images/vehicles-2/police-photo-classic.jpg) | ![Police cruiser, Three-quarter, before](images/vehicles-2/police-photo-before.jpg) | ![Police cruiser, Three-quarter, after](images/vehicles-2/police-photo-after.jpg) |
| Side profile | ![Police cruiser, Side profile, classic](images/vehicles-2/police-side-classic.jpg) | ![Police cruiser, Side profile, before](images/vehicles-2/police-side-before.jpg) | ![Police cruiser, Side profile, after](images/vehicles-2/police-side-after.jpg) |
| Chase, 14:00 | ![Police cruiser, Chase, 14:00, classic](images/vehicles-2/police-day-classic.jpg) | ![Police cruiser, Chase, 14:00, before](images/vehicles-2/police-day-before.jpg) | ![Police cruiser, Chase, 14:00, after](images/vehicles-2/police-day-after.jpg) |
| Chase, 22:30 | ![Police cruiser, Chase, 22:30, classic](images/vehicles-2/police-night-classic.jpg) | ![Police cruiser, Chase, 22:30, before](images/vehicles-2/police-night-before.jpg) | ![Police cruiser, Chase, 22:30, after](images/vehicles-2/police-night-after.jpg) |
| Portrait | ![Police cruiser, Portrait, classic](images/vehicles-2/police-phone-classic.jpg) | ![Police cruiser, Portrait, before](images/vehicles-2/police-phone-before.jpg) | ![Police cruiser, Portrait, after](images/vehicles-2/police-phone-after.jpg) |

### Delivery van

Pressed cargo panels, hinges, a door track and a lower step give the van depth. Upright lamps frame the two rear windows.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![Delivery van, Three-quarter, classic](images/vehicles-2/van-photo-classic.jpg) | ![Delivery van, Three-quarter, before](images/vehicles-2/van-photo-before.jpg) | ![Delivery van, Three-quarter, after](images/vehicles-2/van-photo-after.jpg) |
| Side profile | ![Delivery van, Side profile, classic](images/vehicles-2/van-side-classic.jpg) | ![Delivery van, Side profile, before](images/vehicles-2/van-side-before.jpg) | ![Delivery van, Side profile, after](images/vehicles-2/van-side-after.jpg) |
| Chase, 14:00 | ![Delivery van, Chase, 14:00, classic](images/vehicles-2/van-day-classic.jpg) | ![Delivery van, Chase, 14:00, before](images/vehicles-2/van-day-before.jpg) | ![Delivery van, Chase, 14:00, after](images/vehicles-2/van-day-after.jpg) |
| Chase, 22:30 | ![Delivery van, Chase, 22:30, classic](images/vehicles-2/van-night-classic.jpg) | ![Delivery van, Chase, 22:30, before](images/vehicles-2/van-night-before.jpg) | ![Delivery van, Chase, 22:30, after](images/vehicles-2/van-night-after.jpg) |
| Portrait | ![Delivery van, Portrait, classic](images/vehicles-2/van-phone-classic.jpg) | ![Delivery van, Portrait, before](images/vehicles-2/van-phone-before.jpg) | ![Delivery van, Portrait, after](images/vehicles-2/van-phone-after.jpg) |
