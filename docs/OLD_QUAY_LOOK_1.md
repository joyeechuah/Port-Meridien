# Old Quay at street level

The western approach now passes between stone piers, palms and orchard walls. The street kit changes along the avenue. Terracotta planters, painted signs and seats lead to workshop tables and a flower kiosk across the road. Two rows of trees frame the walk to Harbour Hall. Four lanterns light the compass fountain. The trees, building details and street furniture use the existing tile batches. A single atlas carries the new signs.

## How to read the comparison

The left image shows `13357b1`, the tip of main when the worktree was created. The right shows this branch. The 11 supplied pictures guided the framing. Their camera transforms were unavailable, so each pair uses the same reconstructed position, target, field of view and hour. The additional gateway, Gallery, sunset and fountain views use the same procedure. Both modes use 1152 × 648 captures without the HUD or traffic.

## Old Quay Dash

Windows 11, Intel Core i5-1155G7, 16 GB, Iris Xe, Chromium on Direct3D 11. Three alternating baseline and branch runs per mode on port 4175. Each page verified the loaded version of `js/world.js` and the Enhanced World runs waited for the Hall swap. Only that script differed between builds. The camera followed 120 evenly spaced positions on the actual route at 1.55 m above the road, 68° field of view and 13:00 local game time. Each run started with 30 warm-up frames. Traffic and the player mesh were hidden to measure scenery. These are renderer measurements in desktop Chromium at three viewport sizes. They do not predict physical phone frame rates.

Draws and triangles include shadow passes. Values are medians of three runs, each using its median frame counts and elapsed time for 120 frame intervals. The last column gives the median of the three 95th-percentile frame times. Arrows run from baseline to branch.

| Mode | View | Draws | Triangles | FPS | FPS range before | FPS range after | p95 ms |
|---|---|---:|---:|---:|---:|---:|---:|
| Classic | 960×540 | 277 → 278 | 1,220,594 → 1,255,819 | 36.9 → 37.5 | 29.2–40.5 | 37.5–39.1 | 50.0 → 50.0 |
| Classic | 844×390 | 289 → 290 | 1,229,618 → 1,262,532 | 44.7 → 45.6 | 44.3–47.7 | 43.7–45.6 | 33.5 → 33.5 |
| Classic | 390×844 | 244 → 244 | 1,181,962 → 1,227,989 | 47.7 → 47.1 | 46.8–50.4 | 45.6–48.3 | 33.4 → 33.4 |
| Enhanced World | 960×540 | 279 → 280 | 1,213,833 → 1,249,621 | 38.3 → 40.7 | 33.7–39.1 | 37.9–40.7 | 37.3 → 33.8 |
| Enhanced World | 844×390 | 288 → 291 | 1,222,884 → 1,256,030 | 46.2 → 47.7 | 45.9–47.7 | 44.7–47.7 | 33.5 → 33.5 |
| Enhanced World | 390×844 | 235 → 237 | 1,176,361 → 1,221,441 | 48.0 → 48.3 | 46.5–48.7 | 47.4–49.3 | 33.5 → 33.4 |

The largest draw increase was three calls in Enhanced World landscape (1.04%). Classic portrait lost 0.6 FPS, within the observed run ranges, with no change in p95 frame time. These short runs do not establish a speed gain.

## Regression checks

The separate WebGL regression uses five fixed stops, no moving actors, a daylight camera and the normal six-frame scenery visibility update. Its baseline maximum was 347 draws on SwiftShader. The revised maximum was 348. The test caps this at 381, the last whole number within 10% of the baseline.

[Route and scenery checks](../tests/old-quay-look.spec.js) compare individually hashed exports for roads, event waypoints, checkpoint distances and gates, landmarks, job points and pedestrian edges. The four browser exports (two modes on two builds) were byte-identical. The combined JSON SHA-256 was `f2f85fa6229555a42e8d34ae6db908d06a5ce6fb44bad03e49a70fe3136bbf92`. The serializer omits circular adjacency links. The existing world baseline fixture was left intact.

The on-foot survey completed 123 segments across the pavement network, crossings, outer footways and square with traffic and pedestrians removed. [Access tests](../tests/old-quay-access-regressions.spec.js) drive the Dash for both traffic sides and exercise the Gallery entrance, exit and prompt. Courtyard planting is deferred.


## Classic · 13:00

| View | Before | After |
|---|---|---|
| West gateway | ![West gateway before](images/old-quay-look-1/classic-day-gate-before.jpg) | ![West gateway after](images/old-quay-look-1/classic-day-gate-after.jpg) |
| East gateway | ![East gateway before](images/old-quay-look-1/classic-day-east-before.jpg) | ![East gateway after](images/old-quay-look-1/classic-day-east-after.jpg) |
| Plan | ![Plan before](images/old-quay-look-1/classic-day-top-before.jpg) | ![Plan after](images/old-quay-look-1/classic-day-top-after.jpg) |
| Southeast | ![Southeast before](images/old-quay-look-1/classic-day-aerial-se-before.jpg) | ![Southeast after](images/old-quay-look-1/classic-day-aerial-se-after.jpg) |
| Northwest | ![Northwest before](images/old-quay-look-1/classic-day-aerial-nw-before.jpg) | ![Northwest after](images/old-quay-look-1/classic-day-aerial-nw-after.jpg) |
| West approach | ![West approach before](images/old-quay-look-1/classic-day-street-edge-before.jpg) | ![West approach after](images/old-quay-look-1/classic-day-street-edge-after.jpg) |
| West avenue | ![West avenue before](images/old-quay-look-1/classic-day-street-main-w-before.jpg) | ![West avenue after](images/old-quay-look-1/classic-day-street-main-w-after.jpg) |
| East avenue | ![East avenue before](images/old-quay-look-1/classic-day-street-main-e-before.jpg) | ![East avenue after](images/old-quay-look-1/classic-day-street-main-e-after.jpg) |
| Auto Gallery | ![Auto Gallery before](images/old-quay-look-1/classic-day-gallery-before.jpg) | ![Auto Gallery after](images/old-quay-look-1/classic-day-gallery-after.jpg) |
| Hall approach | ![Hall approach before](images/old-quay-look-1/classic-day-street-square-before.jpg) | ![Hall approach after](images/old-quay-look-1/classic-day-street-square-after.jpg) |
| Fountain | ![Fountain before](images/old-quay-look-1/classic-day-lit-before.jpg) | ![Fountain after](images/old-quay-look-1/classic-day-lit-after.jpg) |

## Classic · 18:30

| View | Before | After |
|---|---|---|
| West approach | ![West approach before](images/old-quay-look-1/classic-sunset-street-edge-before.jpg) | ![West approach after](images/old-quay-look-1/classic-sunset-street-edge-after.jpg) |
| East avenue | ![East avenue before](images/old-quay-look-1/classic-sunset-street-main-e-before.jpg) | ![East avenue after](images/old-quay-look-1/classic-sunset-street-main-e-after.jpg) |
| Hall approach | ![Hall approach before](images/old-quay-look-1/classic-sunset-street-square-before.jpg) | ![Hall approach after](images/old-quay-look-1/classic-sunset-street-square-after.jpg) |

## Classic · 22:00

| View | Before | After |
|---|---|---|
| West gateway | ![West gateway before](images/old-quay-look-1/classic-night-gate-before.jpg) | ![West gateway after](images/old-quay-look-1/classic-night-gate-after.jpg) |
| Southeast | ![Southeast before](images/old-quay-look-1/classic-night-aerial-se-before.jpg) | ![Southeast after](images/old-quay-look-1/classic-night-aerial-se-after.jpg) |
| West avenue | ![West avenue before](images/old-quay-look-1/classic-night-street-main-w-before.jpg) | ![West avenue after](images/old-quay-look-1/classic-night-street-main-w-after.jpg) |
| Hall approach | ![Hall approach before](images/old-quay-look-1/classic-night-street-square-before.jpg) | ![Hall approach after](images/old-quay-look-1/classic-night-street-square-after.jpg) |
| Fountain | ![Fountain before](images/old-quay-look-1/classic-night-lit-before.jpg) | ![Fountain after](images/old-quay-look-1/classic-night-lit-after.jpg) |

## Enhanced World · 13:00

| View | Before | After |
|---|---|---|
| West gateway | ![West gateway before](images/old-quay-look-1/world-day-gate-before.jpg) | ![West gateway after](images/old-quay-look-1/world-day-gate-after.jpg) |
| East gateway | ![East gateway before](images/old-quay-look-1/world-day-east-before.jpg) | ![East gateway after](images/old-quay-look-1/world-day-east-after.jpg) |
| Plan | ![Plan before](images/old-quay-look-1/world-day-top-before.jpg) | ![Plan after](images/old-quay-look-1/world-day-top-after.jpg) |
| Southeast | ![Southeast before](images/old-quay-look-1/world-day-aerial-se-before.jpg) | ![Southeast after](images/old-quay-look-1/world-day-aerial-se-after.jpg) |
| Northwest | ![Northwest before](images/old-quay-look-1/world-day-aerial-nw-before.jpg) | ![Northwest after](images/old-quay-look-1/world-day-aerial-nw-after.jpg) |
| West approach | ![West approach before](images/old-quay-look-1/world-day-street-edge-before.jpg) | ![West approach after](images/old-quay-look-1/world-day-street-edge-after.jpg) |
| West avenue | ![West avenue before](images/old-quay-look-1/world-day-street-main-w-before.jpg) | ![West avenue after](images/old-quay-look-1/world-day-street-main-w-after.jpg) |
| East avenue | ![East avenue before](images/old-quay-look-1/world-day-street-main-e-before.jpg) | ![East avenue after](images/old-quay-look-1/world-day-street-main-e-after.jpg) |
| Auto Gallery | ![Auto Gallery before](images/old-quay-look-1/world-day-gallery-before.jpg) | ![Auto Gallery after](images/old-quay-look-1/world-day-gallery-after.jpg) |
| Hall approach | ![Hall approach before](images/old-quay-look-1/world-day-street-square-before.jpg) | ![Hall approach after](images/old-quay-look-1/world-day-street-square-after.jpg) |
| Fountain | ![Fountain before](images/old-quay-look-1/world-day-lit-before.jpg) | ![Fountain after](images/old-quay-look-1/world-day-lit-after.jpg) |

## Enhanced World · 18:30

| View | Before | After |
|---|---|---|
| West approach | ![West approach before](images/old-quay-look-1/world-sunset-street-edge-before.jpg) | ![West approach after](images/old-quay-look-1/world-sunset-street-edge-after.jpg) |
| East avenue | ![East avenue before](images/old-quay-look-1/world-sunset-street-main-e-before.jpg) | ![East avenue after](images/old-quay-look-1/world-sunset-street-main-e-after.jpg) |
| Hall approach | ![Hall approach before](images/old-quay-look-1/world-sunset-street-square-before.jpg) | ![Hall approach after](images/old-quay-look-1/world-sunset-street-square-after.jpg) |

## Enhanced World · 22:00

| View | Before | After |
|---|---|---|
| West gateway | ![West gateway before](images/old-quay-look-1/world-night-gate-before.jpg) | ![West gateway after](images/old-quay-look-1/world-night-gate-after.jpg) |
| Southeast | ![Southeast before](images/old-quay-look-1/world-night-aerial-se-before.jpg) | ![Southeast after](images/old-quay-look-1/world-night-aerial-se-after.jpg) |
| West avenue | ![West avenue before](images/old-quay-look-1/world-night-street-main-w-before.jpg) | ![West avenue after](images/old-quay-look-1/world-night-street-main-w-after.jpg) |
| Hall approach | ![Hall approach before](images/old-quay-look-1/world-night-street-square-before.jpg) | ![Hall approach after](images/old-quay-look-1/world-night-street-square-after.jpg) |
| Fountain | ![Fountain before](images/old-quay-look-1/world-night-lit-before.jpg) | ![Fountain after](images/old-quay-look-1/world-night-lit-after.jpg) |
