# Crowds: many more people on the pavements (design for roadmap step 2)

Proposed 8 December 2026 by the coordinating Claude session. This is a plan for review: no code changes come with it.

## Why

Roadmap step 2 asks for the city at full size, with pedestrians on the pavements. Today a phone shows at most 10 people at once: 6 in Old Quay and 4 on the country verges. A computer shows 18: 10 and 8. More districts need far more, without making the game slower on a mid-range phone.

## How people are drawn today

Each person is a `THREE.Group` of six meshes, built by `pedModel` and `figureLook` in `js/people.js`:
- the body, with legs-colour hips, the shirt, the neck and the hair;
- the head, with its own material and a painted face texture that blinks (`faceTex`, `faceBlink`);
- two legs;
- two arms.

Clothes and skin colours are baked into each merged shape as vertex colours, so every clothing mix has its own geometry (`PED_LOOKS`). The body and the head cast real shadows.

**Measured on `b51f25b`.** WebGL test project, desktop settings with 2048 px shadows, parked on the road out of the garage. People were added in a grid in front of the camera, and `renderer.info` was read for a single `renderer.render`:

| People in view | Draw calls | Triangles drawn |
| --- | --- | --- |
| 6 | 468 | 1,305,002 |
| 10 | 500 | 1,319,466 |
| 40 | 740 | 1,427,946 |
| 100 | 1,220 | 1,644,906 |

- **Per person:** 8 draw calls (6 meshes, plus 2 shadow casts) and 3,616 triangles (2,540 in view, plus 1,076 in the shadow map).
- **These counts don't depend on the device.** How long they take does, and that was not measured here: SwiftShader isn't a phone.
- **At 100 people,** the people alone would add 800 draw calls, more than the whole scene uses today. That's why phones are capped at 6.

The cap isn't only about drawing. The people of Old Quay are the game's named characters (`PEOPLE` in `js/life.js`): you talk to them, befriend them, give them lifts, and they remember being knocked down. Each needs its own state, and a face you can read up close.

## The design: two kinds of people

| | Residents (today's people, unchanged) | Crowd (new) |
| --- | --- | --- |
| Who | The 16 named people of Old Quay; 6 near you on a phone, 10 on a computer | Anonymous passers-by, in Old Quay and every new district, and the country walkers |
| Drawn as | Today's meshes, faces that blink, real shadows | Instanced batches, simple faces, blob shadows |
| Talk, friends, lifts | Yes | No |
| Knocked down, crimes, police | As today | The same rules as today (`pedStep`, `crime("ped")`, the violence setting) |

### Drawing the crowd

1. **Four instanced meshes** draw every crowd member: body, head, legs and arms. Each leg and each arm is one instance, two per person. That's **4 draw calls, plus 1 for blob shadows, however many people there are**, against today's 8 per person.
2. **Colours:** the crowd shapes are rebuilt from the same `crowdShape` profiles, but each vertex stores a **colour slot** (shirt, trousers, skin, hair, shoes) instead of a baked colour.
   - Each instance stores an **outfit index** in an `InstancedBufferAttribute`.
   - The shader, patched with `onBeforeCompile`, passes the outfit and slot to the fragment shader. There, it reads the colour from a small palette texture: one row per outfit, one texel per slot. A texture read in the fragment shader works on every WebGL 1 and 2 device. Vertex-shader texture reads and large uniform arrays don't: the lit material already uses many vertex uniforms, and WebGL 1 only guarantees 128.
   - The material sets `customProgramCacheKey`, and the built-in `instanceColor` is not used, so the two can't multiply.
3. **Faces:**
   - **Version 1:** crowd heads use a plain skin-coloured head with two eye marks in vertex colour; no texture and no blinking. At more than about 15 m, a painted face is a few pixels anyway.
   - **Later, if the owner wants it:** a small face atlas (4 skin tones) with a per-instance offset.
4. **Animation:** the limbs stay rigid and swing as today. Each frame, for each visible person, compose the limb matrices from the person's position, heading and swing phase.
   - **Beyond 50 m:** freeze the swing.
   - **Beyond 30 m:** update every second frame.
   - Use `setUsage(THREE.DynamicDrawUsage)` on `instanceMatrix`.
5. **Culling:** test each person's bounding sphere against the camera frustum. Pack only visible people into instances `0..count-1`, and set `mesh.count`, never above the allocated capacity. An unculled instanced mesh still runs the vertex shader for people off screen.
6. **Shadows:** the crowd sets `castShadow = false`. One instanced mesh of soft blob decals sits just above the pavement, with `depthWrite: false`.

### Moving the crowd

- **The walking logic:** `pedStep` mixes walking with drawing; it sets `p.m.G`, the limbs and the pool. Split it into:
  - a step that updates `p.x`, `p.z`, `p.h`, `p.ph`, `p.st` and `p.fall`;
  - a draw step: today's for residents, the instance writer for the crowd.

  Behaviour stays identical, and the existing tests cover it.
- **Where they walk:** crowd members use the same pavement graph (`PED_NODES`, `PED_EDGES`) and crossings. Each new district adds its own graph.
- **The countryside:** the country walkers (`VERGE`, `docs/COUNTRY_WALKERS.md`) are already anonymous. They become the first crowd members. Today they borrow residents' looks, so a country walker can look exactly like a named person; the crowd's own outfits end that.
- **Simulation cost:** `pedClear` loops over all traffic for each person waiting at a crossing, and `footClear` queries obstacles each step. For 100 people, measure the simulation cost separately from drawing. If needed, update people beyond 60 m less often.

### Budgets (proposed, to be confirmed on a real phone)

| | Phone | Computer |
| --- | --- | --- |
| Residents near you | 6 (as today) | 10 (as today) |
| Crowd in view | 40 | 100 |
| Extra draw calls for the crowd | 5 | 5 |
| Crowd triangles in view (at about 2,500 each) | about 100,000 | about 250,000 |

If a phone can't hold 40 at a steady frame rate, lower the crowd count on AUTO and SMOOTH first, then reduce the crowd shapes' segments.

## Steps (one PR each)

1. **Measurement first.** Add a `?crowd=N` switch that adds N anonymous people using **today's** meshes. Then measure on a real mid-range Android phone and an iPhone with `?perf`, at 0, 10, 40 and 100:
   - frame rate;
   - p95 frame time;
   - draw calls.

   This gives the baseline the instanced version must beat.
2. **The instanced crowd renderer, used by the country walkers.**
   - **Tests:** draw calls stay the same from 0 to 100 crowd members; each instance shows its outfit's colours (a pixel test, like the Wardrobe colour tests); knocking one down still counts as a crime and follows the violence setting.
   - **Phone check:** measure with `?perf` as in step 1.
3. **Old Quay's crowd.** Residents stay; crowd members fill the pavements to the budget.
4. **New districts** use the crowd from the start.

## Decisions for the owner

1. The crowd budgets: 40 on a phone and 100 on a computer, to be confirmed by step 1's measurement.
2. Crowd faces: simple faces in version 1, or the face atlas from the start.
3. Whether you can talk to crowd members, for example a short line with no friendship. The proposal is no: talking stays with the named residents.

## Sources

- **Outside research:** Gemini (web), 8 December 2026, in `.claude/briefs/gemini-names-crowds-replay.md` and the follow-up on r128 instancing. To verify before relying on it:
  - unofficial guidance of about 50–100 draw calls a frame on phones;
  - WebGL 2 on about 97% of browsers (caniuse/StatCounter, Sept to Nov 2026);
  - three.js r128 support for custom `InstancedBufferAttribute`s read through `onBeforeCompile`.
- **Measured here:** the draw-call and triangle figures above. Frame times on phones are **not yet measured**.
