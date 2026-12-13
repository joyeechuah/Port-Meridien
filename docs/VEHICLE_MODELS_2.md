# Vehicle models | Second pass

## Design review

The baseline is main at `13357b1`. The design pass compared each existing Blender model with its procedural counterpart in Old Quay. The parked cameras show the same paint, wheel centres and road. The player version of the van falls back to the sedan shape. The police cruiser uses the actual patrol car in both modes.

| Car | What the before views show | Plan |
| --- | --- | --- |
| Sports coupé | The blue bonnet continues under the windscreen. The glazing makes the seats look detached. The headlamps break up at the corners. | Frame a dark cabin, give the rear quarters more weight and sweep the lamps round a fuller nose. |
| Luxury sedan | Four handles sit on a continuous silver flank. The rear reads as a single slab below two thin lights. | Delineate the doors, give the side glass a bright border and separate the boot, lamp housings and lower bumper. |
| SUV | The tall sides have little relief, the tyres disappear into the dark green arches and the front markers dominate the lamps. | Wrap the wheel openings with dark cladding, add a lower step and give the grille and tailgate clearer edges. |
| Supercar | The glass takes on the orange of the deck. The intake breaks into three lines and the rear is close to the coupé. | Use a low canopy with a longer rake, a tapered intake and a dark rear light panel below the louvres. |
| Police cruiser | The patrol stripe disappears into the doors. The lightbar has little contrast against the roof. | Keep the patrol beacons and anchors, brighten the side band and repeat blue on the boot. |
| Delivery van | Blank cargo sides, a sliver of rear lamp and an unframed screen make the cab hard to read. | Add pressed panels, door tracks and hinges, delineate the cab and use upright rear light clusters. |

Keep all four wheel positions and tyre sizes. Shape the openings around them. The existing wheels, animated lights, paint, plates and points of attachment stay under game control. All six designs use original geometric details without badges.

## What changed

The first in-game comparison exposed missing lamp faces. The Blender materials were double-sided and hid an error in the order of the vertices. The game uses single-sided materials. The kit now builds the faces the right way round and omits the hidden back of the light and grille bands. The door seams follow the cross-sections of each body. The bonnet ridges are part of the body mesh. The mirrors, side mouldings, lamps and wheel surrounds have their own profiles.

The exterior now has a dark inner surface behind the glass. This stops paint showing through and replaces the block seats that used to emerge through the solid deck. This trades a view into the model for a darker window even at the lightest tint. The game still applies window tint and uses its own separate first-person cockpit. Linear colours stay in floating point until export. The paint and bright trim share a less metallic palette.

The GLBs retain the original names, axes, wheel clearances, light and plate anchors. The lowest and highest Y coordinates, wheelbase, track and tyre radius match the previous records for each model. Wheels, custom parts and moving lights remain procedural. Model Detail still defaults to Classic, which fetches no GLBs. Choose Enhanced Vehicles or Enhanced World in Pause to see the replacements. Existing liveries and contrast roofs that require procedural cars still use them. No runtime scripts, saves, cloud services or dependencies changed.

The SUV uses the original mirror stalk reach with larger painted caps. The first revision measured 2.324 m across the mirrors and failed the game's collision width check. The adjusted model measures 2.260 m against a 2.040 m profile, leaving 110 mm of overhang on each side. The hero car integration tests now check the body and trim on each side independently.

## Build and verify

Use Blender 5.3.1 from the repository root. The assets on main were built with 5.3.0. A different exporter version can change the file hash. All six files matched byte for byte on repeated builds with the installed exporter.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/blender/build_vehicles.py -- --all --verify-deterministic
npm run lint
export PORT=4175
npx playwright test tests/vehicle-glb-asset.spec.js tests/models-asset.spec.js tests/models-render.spec.js tests/models.spec.js tests/model-settings.spec.js --project=chromium
npx playwright test tests/vehicle-glb.spec.js tests/vehicle-glb-integration.spec.js --project=chromium
npx playwright test tests/vehicle-glb-render.spec.js tests/models-render.spec.js --project=webgl
```

In PowerShell use `$env:PORT='4175'` instead of the export command. The Chromium project filters out tests tagged `@webgl`. The last command exercises those separately.

[The generator](../tools/blender/build_vehicles.py) builds the original geometry and two 16 × 1 PNG palettes locally. No imported models, branding, fonts or textures were used. [The quantiser](../tools/blender/glb_quantize.py) copies embedded image data when repacking the geometry. It preserves float positions, packs normals as signed bytes with `KHR_mesh_quantization` and stores colours as normalised unsigned bytes. No external decoder is required. The glTF validator reported zero errors and warnings across all six files. The asset checks read index counts, nodes, palette dimensions, formats and hashes from the exported files. A visibility test checks the centre and four corners of each player plate from outside the bumpers.

## Asset costs

The ceilings remain **200,000 bytes, 5,000 triangles and three meshes per vehicle**. Each GLB has one primitive in each of Body, Trim and Glass. Draws count one main pass over those three meshes. Wheels, other runtime parts and shadow passes are extra. Exact SHA-256 values and per-mesh counts are in the [inventory](ASSET_INVENTORY.md) and [build records](../tools/blender/vehicles/).

| Vehicle | Bytes | Triangles | Meshes | GLB draws |
| --- | ---: | ---: | ---: | ---: |
| Sports coupé | 173,684 → 127,092 | 3,884 → 4,220 | 3 → 3 | 3 → 3 |
| Luxury sedan | 175,740 → 127,356 | 4,152 → 4,468 | 3 → 3 | 3 → 3 |
| SUV | 185,424 → 135,052 | 4,228 → 4,576 | 3 → 3 | 3 → 3 |
| Supercar | 171,636 → 127,072 | 3,720 → 4,220 | 3 → 3 | 3 → 3 |
| Police cruiser | 174,588 → 140,908 | 3,768 → 4,188 | 3 → 3 | 3 → 3 |
| Delivery van | 146,492 → 112,456 | 3,444 → 3,652 | 3 → 3 | 3 → 3 |

The six GLBs together fell from 1,027,564 to 769,936 bytes, a 25.1% reduction. Existing filenames mean clients may retain the previous files until their cache refreshes.

## Performance

Windows 11, Core i5-1155G7, 16 GB RAM, Intel Iris Xe via Direct3D 11, Playwright 1.63.0 Chromium, 960 × 540, scale 1, default shadows, Enhanced Vehicles. A seeded test drive on the Old Quay straight starts at (618, 162), heading north at 8 m/s. It moves the player and chase camera through the scene at a fixed step of 1/30 s. The harness places 13 sedans, five vans and two police cruisers in two rows ahead of the driver. Holding traffic positions to the same path isolates renderer cost from route changes. This is a controlled rendering comparison. It does not measure traffic AI throughput or sustained performance on a physical phone.

The script waits for all six assets in each fresh context, warms up for 60 frames, then measures 180 animation intervals with real WebGL draws. Draw calls and visible triangles include shadow passes. The table uses the median across three runs per build. FPS is calculated from elapsed time for the 180 frames. Frame time is the median individual interval in each run.

The first three original runs recorded 41.55, 37.38, 37.64 FPS. The three revised runs taken later recorded 31.14, 31.22, 29.12 FPS. Their medians were 37.64 and 31.14 FPS. Given the difference, a second check alternated the actual GLBs from main and this change in one Chromium session. The order was original, revised, revised, original, original, revised. Both sets used identical request handling.

| Alternating test | Original | Revised |
| --- | ---: | ---: |
| FPS by run | 44.64, 43.21, 41.55 | 43.92, 41.40, 45.78 |
| Median FPS | 43.21 | 43.92 |
| Mean frame interval (ms) | 23.14 | 22.77 |
| Median frame interval (ms) | 16.7 | 16.7 |
| Draw calls | 595 | 595 |
| Visible triangles | 1,625,760 | 1,628,568 |

The first alternating comparison measured a 1.6% increase in median FPS. After the SUV mirror adjustment, another six runs used the same order with the final assets. The traffic mix included no SUVs.

| Preliminary mirror test | Original | Revised |
| --- | ---: | ---: |
| FPS by run | 59.36, 45.20, 40.01 | 43.05, 45.39, 40.46 |
| Median FPS | 45.20 | 43.05 |
| Mean frame interval (ms) | 22.12 | 23.23 |
| Median frame interval (ms) | 16.7 | 16.7 |
| Draw calls | 595 | 595 |
| Visible triangles | 1,625,760 | 1,628,568 |

The mirror comparison measured 4.8% lower median FPS. The drive submitted 2,808 additional triangles per frame (0.17%) and the same number of calls in both alternating comparisons. The two comparisons disagree on the direction of the FPS change. The variation between runs warrants a longer drive on another GPU before drawing conclusions about sustained speed.

## Photo reference pass

The sedan has a longer sweep into the boot. The SUV has a dark roof and a higher shoulder. The coupé has a curved roof and raised wings. The supercar places the cabin farther forward and the cruiser uses a blue and gold check band with geometric lettering. The photographs informed proportions only.

Three new alternating runs per build measured 47.59, 48.45, 47.38 FPS on main and 59.36, 53.22, 53.48 on the revised models. Median FPS was 47.59 → 53.48. Mean intervals were 21.01 → 18.70 ms and median intervals were 16.7 ms for both. Calls remained at 595 and triangles rose from 1,625,760 to 1,637,736. The spread in the earlier measurements makes a speed gain uncertain.

## Matched gameplay views

The pictures come directly from the WebGL canvas with the HUD and surrounding traffic hidden. All use (620, 116) facing north, seed 5527 and scale 1. The chase camera uses the game’s parked settings, including extra space for the SUV. Daylight, the 32° front three-quarter and the 45° rear portrait use 14:00. The night view uses 22:30 with lights on. Desktop is 864 × 486. Portrait uses an emulated 390 × 844 viewport. The capture check compared camera position, quaternion, field of view and canvas size for every group.

### Sports coupé

A longer fastback, wider mirrors and a dark cabin separate the blue body from the glazing. The nose keeps a deep central intake.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![Sports coupé, Three-quarter, classic](images/vehicles-2/gt-photo-classic.jpg) | ![Sports coupé, Three-quarter, before](images/vehicles-2/gt-photo-before.jpg) | ![Sports coupé, Three-quarter, after](images/vehicles-2/gt-photo-after.jpg) |
| Chase, 14:00 | ![Sports coupé, Chase, 14:00, classic](images/vehicles-2/gt-day-classic.jpg) | ![Sports coupé, Chase, 14:00, before](images/vehicles-2/gt-day-before.jpg) | ![Sports coupé, Chase, 14:00, after](images/vehicles-2/gt-day-after.jpg) |
| Chase, 22:30 | ![Sports coupé, Chase, 22:30, classic](images/vehicles-2/gt-night-classic.jpg) | ![Sports coupé, Chase, 22:30, before](images/vehicles-2/gt-night-before.jpg) | ![Sports coupé, Chase, 22:30, after](images/vehicles-2/gt-night-after.jpg) |
| Portrait | ![Sports coupé, Portrait, classic](images/vehicles-2/gt-phone-classic.jpg) | ![Sports coupé, Portrait, before](images/vehicles-2/gt-phone-before.jpg) | ![Sports coupé, Portrait, after](images/vehicles-2/gt-phone-after.jpg) |

### Luxury sedan

Door returns now align with the handles. A bright border outlines the glass, and the grille and rear lamps sit in separate housings.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![Luxury sedan, Three-quarter, classic](images/vehicles-2/sedan-photo-classic.jpg) | ![Luxury sedan, Three-quarter, before](images/vehicles-2/sedan-photo-before.jpg) | ![Luxury sedan, Three-quarter, after](images/vehicles-2/sedan-photo-after.jpg) |
| Chase, 14:00 | ![Luxury sedan, Chase, 14:00, classic](images/vehicles-2/sedan-day-classic.jpg) | ![Luxury sedan, Chase, 14:00, before](images/vehicles-2/sedan-day-before.jpg) | ![Luxury sedan, Chase, 14:00, after](images/vehicles-2/sedan-day-after.jpg) |
| Chase, 22:30 | ![Luxury sedan, Chase, 22:30, classic](images/vehicles-2/sedan-night-classic.jpg) | ![Luxury sedan, Chase, 22:30, before](images/vehicles-2/sedan-night-before.jpg) | ![Luxury sedan, Chase, 22:30, after](images/vehicles-2/sedan-night-after.jpg) |
| Portrait | ![Luxury sedan, Portrait, classic](images/vehicles-2/sedan-phone-classic.jpg) | ![Luxury sedan, Portrait, before](images/vehicles-2/sedan-phone-before.jpg) | ![Luxury sedan, Portrait, after](images/vehicles-2/sedan-phone-after.jpg) |

### SUV

A high shoulder, dark wheel surrounds and a wider lower step give the tall body a clearer stance. The tailgate has a high lamp and release.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![SUV, Three-quarter, classic](images/vehicles-2/suv-photo-classic.jpg) | ![SUV, Three-quarter, before](images/vehicles-2/suv-photo-before.jpg) | ![SUV, Three-quarter, after](images/vehicles-2/suv-photo-after.jpg) |
| Chase, 14:00 | ![SUV, Chase, 14:00, classic](images/vehicles-2/suv-day-classic.jpg) | ![SUV, Chase, 14:00, before](images/vehicles-2/suv-day-before.jpg) | ![SUV, Chase, 14:00, after](images/vehicles-2/suv-day-after.jpg) |
| Chase, 22:30 | ![SUV, Chase, 22:30, classic](images/vehicles-2/suv-night-classic.jpg) | ![SUV, Chase, 22:30, before](images/vehicles-2/suv-night-before.jpg) | ![SUV, Chase, 22:30, after](images/vehicles-2/suv-night-after.jpg) |
| Portrait | ![SUV, Portrait, classic](images/vehicles-2/suv-phone-classic.jpg) | ![SUV, Portrait, before](images/vehicles-2/suv-phone-before.jpg) | ![SUV, Portrait, after](images/vehicles-2/suv-phone-after.jpg) |

### Supercar

A longer windscreen meets a pressed bonnet. The tapered air intake, louvres and shallow V in the tail lamp distinguish the supercar from the coupé.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![Supercar, Three-quarter, classic](images/vehicles-2/super-photo-classic.jpg) | ![Supercar, Three-quarter, before](images/vehicles-2/super-photo-before.jpg) | ![Supercar, Three-quarter, after](images/vehicles-2/super-photo-after.jpg) |
| Chase, 14:00 | ![Supercar, Chase, 14:00, classic](images/vehicles-2/super-day-classic.jpg) | ![Supercar, Chase, 14:00, before](images/vehicles-2/super-day-before.jpg) | ![Supercar, Chase, 14:00, after](images/vehicles-2/super-day-after.jpg) |
| Chase, 22:30 | ![Supercar, Chase, 22:30, classic](images/vehicles-2/super-night-classic.jpg) | ![Supercar, Chase, 22:30, before](images/vehicles-2/super-night-before.jpg) | ![Supercar, Chase, 22:30, after](images/vehicles-2/super-night-after.jpg) |
| Portrait | ![Supercar, Portrait, classic](images/vehicles-2/super-phone-classic.jpg) | ![Supercar, Portrait, before](images/vehicles-2/super-phone-before.jpg) | ![Supercar, Portrait, after](images/vehicles-2/super-phone-after.jpg) |

### Police cruiser

The patrol band returns across the boot. The roof beacons and their animation remain on the original traffic car.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![Police cruiser, Three-quarter, classic](images/vehicles-2/police-photo-classic.jpg) | ![Police cruiser, Three-quarter, before](images/vehicles-2/police-photo-before.jpg) | ![Police cruiser, Three-quarter, after](images/vehicles-2/police-photo-after.jpg) |
| Chase, 14:00 | ![Police cruiser, Chase, 14:00, classic](images/vehicles-2/police-day-classic.jpg) | ![Police cruiser, Chase, 14:00, before](images/vehicles-2/police-day-before.jpg) | ![Police cruiser, Chase, 14:00, after](images/vehicles-2/police-day-after.jpg) |
| Chase, 22:30 | ![Police cruiser, Chase, 22:30, classic](images/vehicles-2/police-night-classic.jpg) | ![Police cruiser, Chase, 22:30, before](images/vehicles-2/police-night-before.jpg) | ![Police cruiser, Chase, 22:30, after](images/vehicles-2/police-night-after.jpg) |
| Portrait | ![Police cruiser, Portrait, classic](images/vehicles-2/police-phone-classic.jpg) | ![Police cruiser, Portrait, before](images/vehicles-2/police-phone-before.jpg) | ![Police cruiser, Portrait, after](images/vehicles-2/police-phone-after.jpg) |

### Delivery van

Upright rear lamp clusters, two rear panes, hinges and a lower step tie the doors together. Pressed lines divide the cargo sides.

| Camera | Procedural | Original GLB | Revised GLB |
| --- | --- | --- | --- |
| Three-quarter | ![Delivery van, Three-quarter, classic](images/vehicles-2/van-photo-classic.jpg) | ![Delivery van, Three-quarter, before](images/vehicles-2/van-photo-before.jpg) | ![Delivery van, Three-quarter, after](images/vehicles-2/van-photo-after.jpg) |
| Chase, 14:00 | ![Delivery van, Chase, 14:00, classic](images/vehicles-2/van-day-classic.jpg) | ![Delivery van, Chase, 14:00, before](images/vehicles-2/van-day-before.jpg) | ![Delivery van, Chase, 14:00, after](images/vehicles-2/van-day-after.jpg) |
| Chase, 22:30 | ![Delivery van, Chase, 22:30, classic](images/vehicles-2/van-night-classic.jpg) | ![Delivery van, Chase, 22:30, before](images/vehicles-2/van-night-before.jpg) | ![Delivery van, Chase, 22:30, after](images/vehicles-2/van-night-after.jpg) |
| Portrait | ![Delivery van, Portrait, classic](images/vehicles-2/van-phone-classic.jpg) | ![Delivery van, Portrait, before](images/vehicles-2/van-phone-before.jpg) | ![Delivery van, Portrait, after](images/vehicles-2/van-phone-after.jpg) |
