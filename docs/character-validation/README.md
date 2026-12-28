# Character asset validation

`tools/blender/validate_wardrobe.py` checks the shipped Character Foundation bodies and modular wardrobe packs through animation. It is read-only: it imports the GLBs and never writes assets. [RESULTS.md](RESULTS.md) is the readable summary of the last run, and `results.json` has the full data. Both are generated; don't edit them by hand.

```text
blender -b --factory-startup --python-exit-code 1 --python tools/blender/validate_wardrobe.py -- --out docs/character-validation
```

The command needs Blender 5.3. A full run of both bodies takes about 40 seconds and exits non-zero on any open failure. `--bodies masc` limits a run to one body. `--quick` samples every fourth pose for a fast check while editing. `tests/character-validation.spec.js` rejects committed results from a quick run.

Two runs of the same assets and rules produce byte-identical files. The results record the SHA-256 of every GLB and of the rules file, so the Playwright spec fails when an asset or rule changes without a fresh run.

## What is checked

The rules live in `tools/blender/wardrobe_validation_rules.json`, not in the code. Pieces are found by mesh name prefix (`Hair_`, `Top_`, `Outer_`, `Bottom_`, `Shoes_`, `Skin_`), so a new style is checked without code changes.

### Poses

The script samples the glTF clips the way three.js r128 plays them: linear and slerp keys, looping, 0.18 s crossfades, and the game's right-arm aim override from `js/people.js`. It then lets Blender's Armature modifier deform every mesh. There are 281 poses per body (284 before the base-character look pass, whose gait puts more joints' peak flexion on the same keys):

- every authored key of Walk and Run, and every third key of Idle and Sit;
- the half-key either side of each joint's peak flexion;
- aim poses over Idle, Walk and Run;
- all 12 ordered clip changes at 25%, 50% and 75% of the fade, each from the clip's start and from its most flexed key.

Each check reports only the poses it sampled. **It does not establish clearance between samples.**

Before any garment check runs, the script compares its own joint sampler with Blender's imported actions, raw linear blend skinning with Blender's result, and its bind pose with the glTF. All three agree within 0.0013 mm. `tests/character-validation.spec.js` compares three.js skinning against 840 exported Blender probe positions in clip, fade and aim poses. The worst difference is 0.009 mm. A dropped aim override misses by 0.19 m, so the comparison catches pose errors of that kind.

### Garment checks

| Check | Pairs | What fails |
| --- | --- | --- |
| contain | inner top under outerwear; bottoms under tops and outerwear; skin under tops, outerwear and hair; leg and ankle patches under bottoms and shoes | A covered vertex passes its covering point, or a new contact appears |
| cross | hair against tops, inner tops and outerwear; face against hair; skin against bottoms and shoes; patches against outerwear; shoes against bottoms | Any new contact |
| uncovered | face against hair | Hair in front of an eye, brow or mouth vertex |
| self | every garment slot and patch | A garment passes through itself |

These terms have exact meanings:

- **Covered**: a ray along the vertex's outward normal reaches the back of the outer piece within 60 mm in the bind pose. A vertex in an open front, below a hem or beside a sleeve is not covered, because its ray escapes or first meets the front of a face. Each covered vertex keeps the face and point that covered it. In every pose it must stay behind that same point, measured along the outer surface's normal there; the protrusion limit is 0.5 mm.
- **Bind seams**: triangle intersections in the authored bind pose are reported as their own check (`bind-crossing`). They are then excluded from the animated poses, together with the triangles involved, so the animated count is only contacts that skinning introduces. A seam may slide along either piece. For a layered pair, a bind intersection by a triangle with an uncovered corner is where one piece enters the other (a leg into a shoe, the scalp at the hairline). That kind is accepted without review.
- **Outward**: all materials are double-sided, so winding doesn't say which side is outside. Each connected part of a mesh is oriented by a majority vote: away from the nearest bone, or away from the part's own centre for loose parts such as a ponytail lock. A run stops if any piece used for coverage has no clear majority.

Synthetic fixtures run first. They cover a crossing and a separation, a vertex inside and 3 mm outside, an open edge, a closed hem, an edge normal, occlusion, self-folds, colour seams and bind seams. Then fixtures on the real assets must be detected:

- an inner top pushed 60 mm through the overshirt;
- a leg patch shifted through the shorts cuff, and one inflated out of it;
- a hairstyle lowered over the eyes;
- a pistol moved onto the chest.

A validator that misses any of these stops the run.

### Other measurements

- **Slots and skin variants**: `tests/character-validation.spec.js` equips every catalogue combination on both bodies (1,680 each). It compares the visible meshes, the skin variant, the triangle counts, the patch's attribute formats, rig and bind identity, the arm mask's bone ownership, the bare leg between hem and shoe, and material independence against an oracle written from the rules.
- **Feet**: sole height in each clip, and horizontal sliding as its own measurement: the planted foot's backward speed and its spread, against the game's walk and run speeds, plus sideways speed.
- **Hand.R**: the pistol as `js/people.js` holds it, against every worn piece in the aim poses. Skin weighted mostly to the hand holds the grip and is left out.
- **Seating**: in the Sit clip, the lowest point of each piece over the seat, against the heights the game seats the rig at (benches and the modelled boat helm 0.44 m above the rig's origin; the Classic boat helm fallback 0.38 m). A new garment may not sit more than 10 mm lower than the foundation trousers.

Khronos glTF Validator, pack hashes, byte budgets, draw calls and resource release stay with `tests/character-modular.spec.js` and `tools/blender/wardrobe_kit.py --verify-deterministic`.

## Results and reviewed exceptions

Every failing check gets one of these classes:

| Class | Meaning |
| --- | --- |
| baseline | Foundation pieces only. Recorded, not a failure of the modular work |
| inherited | A modular piece fails exactly where the foundation piece it replaces fails |
| known | Reviewed and listed under `known` in the rules, with a class (`hidden`, `authored` or `defect`) and a reason |
| fail | Open. The run exits non-zero |

A `known` entry that starts passing also fails the run, so the entry has to be removed. Never add an entry to make a run pass without a review. Reviews here used close-up Blender renders of the bind pose and of the worst sampled pose.

The Milestone 3B asset pass reviewed its changes in three.js renders of the character preview's meshes (the same packs the game loads) at the worst sampled pose. It fixed the three asset defects found in Milestone 3A:

- **fem Breton**: the Breton is now cut on the foundation shirt's surface, so it fails only where the foundation shirt does (inherited, 122 poses).
- **fem leg and ankle patches**: the patches' lowest ring now sits lower and narrower inside the shoe, below the loafer collar. This also closed the ankle patch's bind-pose seam with the trouser hem on both bodies.
- **Overshirt, both bodies**: the sleeve no longer passes into the side panel in any sampled pose. The lower half of the sleeve's first two rings is reshaped (`OUTER_ARMPIT` in `tools/blender/wardrobe_kit.py`): the root ring moves out of the torso and the next ring moves in and widens. Covered arm vertices keep at least 1.82 mm (masc) and 1.99 mm (fem) inside the sleeve, up from 1.08 and 0.72 mm. The bomber shares this armpit.

The 3B styles added these reviewed entries:

- **Bomber, masc** (`hidden`, bind-crossing): the sleeve's lower wall folds under the armhole's bottom edge inside the armpit, as on the masc overshirt (whose `authored` entry now names that fold as well as the collar points). It is not visible in front, oblique, walking, running or raised-arm renders.

The foundation's arm swing was also changed, because the bare wrist crossed the bottoms in clip crossfades: fem at 10 sampled poses (up to 3.9 mm into them), masc at 6. On fem the bomber's cuff, which wraps that wrist, crossed the trousers, chinos and shorts at 5 of those poses (4.4 mm). `ARM_SPREAD` in `tools/blender/humanoid_kit.py` now holds both upper arms 0.05 rad further from the body in Idle, Walk and Run, on both bodies, so they keep shared animation tracks. Sit is unchanged. Then:

- `Skin|BottomGarment` passes on both bodies, as do its chinos and shorts counterparts, and the fem bomber cuff passes against all three bottoms. 0.015 rad already cleared every sampled pose, and the larger value leaves room between samples.
- The fem foundation's `Skin|TopGarment` baseline (78 poses) also clears, so the modular tops' inherited entries pass too. The masc shirt baselines drop from 268 to 261 poses (skin) and from 284 to 263 (self).
- Feet, seating and the right hand measure the same as before. Renders of Idle, Walk and Run, and of the overshirt's cuff at its new worst poses (masc Run 0.1333 s, fem Run 0.2667 s), show nothing new.

The bomber's arm mask removes the arm skin under the whole sleeve, down to the wrist ring (y 0.873), so the sleeve holds no forearm. The cuff's last ring closes on the wrist with the wrist's own weights, and no arm skin crosses the bomber at bind.

The base-character look pass (5 December 2026) reshaped the foundation's arms and hands, narrowed Walk and Run, shortened the Run stride and rested the hands on the thighs in Sit. No garment needed refitting: the packs are byte for byte the same, and the run has no failures. Along the way:

- **Sit, first solve**: the forearm turned 1.02 rad sideways at the elbow as well as bending. That sheared the elbow's skin through the overshirt's sleeve; three.js close-ups showed a spike of skin above the sleeve's rim, and the arm skin's clearance under the sleeve fell to 0.28 mm (masc) and -0.11 mm (fem). A solve with no sideways turn cleared the sleeve but bent the wrist so far that fem's wrist crossed the bomber's cuff (4 triangles in every Sit pose, a `fail`). The shipped solve allows 0.4 rad. Both sleeves then pass in close-ups, and covered arm vertices keep 2.73 mm (masc) and 3.03 mm (fem) inside the overshirt, up from 1.82 and 1.99 mm.
- **Overshirt arm, both bodies** (`known`, `hidden`): the worst crossing is still the arm turning against the cuff rim in Run (16 triangles masc, 28 fem; fem's worst time moved from 0.2667 s to 0.1833 s). The Sit elbow's inner fold now also touches the rim, so 203 (masc) and 234 (fem) poses report it, up from 155 and 212. Both entries' reasons were updated to say so; their class is unchanged.
- **Baselines**: the masc shirt's skin baseline drops from 261 to 215 poses and its self baseline from 263 to 252; fem's self baseline from 122 to 87.
- **Feet and seating**: in Walk the planted foot's backward speed is within 0.011 m/s of before; its sideways speed peaks at 0.36 m/s (masc) and 0.47-0.51 m/s (fem), against 0.35 and 0.35-0.64 before, as the narrower stance swings the foot in. Run's soles now stay 1.9-7.2 mm above the ground at their lowest, so there is no planted foot to measure in Run. The trousers' seat contact is unchanged; in Sit the skin's lowest point is 7 mm lower than before (the hands on the thighs), still 165 mm above the bench.

## Integration notes found by the checks

These are not failures of the modular assets:

- **Seating**: the foundation trousers' seat contact is 0.406 m above the rig's origin in the Sit clip. `sitPose` and the modelled-boat helm both place the rig 0.44 m below the seat top, so the new bodies would sink 34 mm into benches and into the modelled helm cushion. On the Classic boat fallback they would still float 26 mm above that cushion. The seat offset belongs to the rig and should come from the body when the foundation goes live.
- **Foot sliding**: in Walk the planted foot moves back at 1.26-1.27 m/s (masc) and 1.40-1.47 m/s (fem), while the game moves the walker at 1.9 m/s. Feet slide 0.43-0.64 m/s. Since the look pass the Run soles come no lower than 1.9-7.2 mm above the ground (the shorter stride keeps a 0.09 m flight), so no planted foot is measured in Run. The clips play at the same rate for every speed (`js/people.js`).

## Validating Milestone 3B styles

1. Build the new meshes into the packs with the existing names and prefixes. Add a rule only for something new: a slot, a patch, or a mask (in both the runtime and the rules: `PATCHES` and `worn_with`, `ARM_MASKS` and `arm_masks`).
2. Run the harness for both bodies and read `RESULTS.md`. Every new piece is paired automatically with the pieces it can be worn with.
3. Fix the asset for each `fail`. For something that looks acceptable, render the bind pose and the worst pose and look. Add a `known` entry only with a class and the reason the renders support.
4. Run `npx playwright test tests/character-validation.spec.js`. The combination count grows with the catalogue.
   A bind intersection between the arm skin and an outer style is not reported for a contain pair when the skin triangle has an uncovered corner, so also count the raw bind crossings between `Skin.Masked.<style>` and the style, and look at where they are.
5. Commit the regenerated `results.json` and `RESULTS.md` with the assets.

Physical-device measurement is a separate procedure: [DEVICE_PROCEDURE.md](DEVICE_PROCEDURE.md). Nothing here measures device performance, and SwiftShader timings in CI are not device evidence.
