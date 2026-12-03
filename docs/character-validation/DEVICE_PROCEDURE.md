# Device measurement procedure: Character & Wardrobe

Use this procedure for Milestone 6. It needs real phones. CI runs on SwiftShader, so its timings say nothing about device performance, and none of its numbers should be reported as device results.

## Devices and setup

- At least one mid-range Android phone (Chrome) and one iPhone (Safari), plus one low-end Android if available. Record each model, OS, browser version, battery level and whether it is charging. Run on battery, not charging.
- A release build of the Pages site, or `node tests/support/server.js` reached over the local network. Record the commit, and use the same commit on every device.
- Close other apps. Set the screen brightness to 50%. Let the phone cool to room temperature between runs.
- Android: chrome://inspect remote debugging for performance traces. iPhone: Safari Web Inspector timelines. Note that remote tracing adds overhead.

## Measurements

Repeat each measurement five times and report the median and the worst run.

1. **Cold load**: clear site data, load the page, open the Wardrobe. Record the time to the first frame with the character, and the bytes transferred for the foundation and the pack (Network panel). Confirm Classic mode makes no GLB requests, and Enhanced Vehicles makes no character GLB requests.
2. **Warm load**: reload with the HTTP cache warm and repeat.
3. **Wardrobe entry latency**: from the tap on WARDROBE to the first frame with the character rendered.
4. **Frame time**: a 60-second recording each of standing in the Wardrobe; walking Old Quay with the character visible; running; and sitting on a bench. Report the frame-time distribution (median, 95th and 99th percentile), long frames over 50 ms, and the draw calls and triangles from `renderer.info`. Expected limits: 7 draws and 3,200 triangles for the character.
5. **Repeated customisation**: change one slot every 2 seconds for 3 minutes, cycling through every catalogue style and colour. Record JS heap and `renderer.info.memory` (geometries, textures) at the start, every minute, and after leaving the Wardrobe. They must return to the starting counts.
6. **Disposal**: leave the Wardrobe and confirm the preview's resources are released (`renderer.info.memory`) and that the world keeps rendering.
7. **Sustained and thermal**: 15 minutes of walking and driving with the customised character. Record frame time at minutes 1, 5, 10 and 15, and note any thermal warning or browser tab reload.

## Reporting

Use one table per device: measurement, median, worst, limit, pass or fail. Attach the traces. Say which measurements were not taken and why. A result that wasn't measured on a phone is reported as not measured, never estimated from desktop or CI.
