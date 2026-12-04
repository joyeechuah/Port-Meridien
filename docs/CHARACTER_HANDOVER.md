# Character & Wardrobe 2.0: handover

Updated 3 December 2026. Keep this short and current; it holds no credentials, account details or player saves.

## Owner and state

- **Development owner**: Claude Code (taken over from Codex on 3 December 2026).
- **Latest main**: `3bd7187` (#180, the independent validation suite). Its Tests and Pages runs passed.
- **Active branch**: `claude/character-runtime-hardening`, item 7 below (this document's PR).
- **Other open PRs**: #181 (Claude Code, roadside clearance, portrait HUD and dirt handling). It replaces Codex's #179, which is left as it is. Neither is part of Character & Wardrobe 2.0, and they share no files with it.

## Milestones

| Milestone | State |
| --- | --- |
| 1-3A Foundation bodies, shared appearance builder, modular slice (2 hairstyles, Breton, overshirt, shorts, loafers, leg and ankle patches) | Merged (#178 and earlier) |
| Independent asset validation | Merged (#180): `tools/blender/validate_wardrobe.py`, `tests/character-validation.spec.js`, `docs/character-validation/` |
| Item 7: runtime hardening of the #178 review findings | This PR |
| 3B: twelve styles (Swept, Parted, Bob, Curly; Linen Camp Shirt, Polo, Sleeveless Coastal Top; Bomber; Chinos, Coastal Skirt; Low-top Sneakers, Boat Shoes) | Not started. Waits for this PR to merge with green CI |
| 4 Wardrobe UI, 5 `save.char2`, 6 device validation | Not started; each waits for the one before to merge with green CI |

## Item 7: the #178 review findings

All in `tools/character-preview/` (`appearance.js`, `wardrobe.js`), with regression tests in `tests/character-hardening.spec.js`. Each test fails on the code before this PR.

| Finding | Fix |
| --- | --- |
| A model request that never settles held `setOutfit`, `create` and the cache's disposal forever | A request counts as failed after `LOAD_TIMEOUT_MS` (30 s) and is retried on the next use. A model that arrives later, or after disposal, is released. The cache can be disposed while requests are outstanding; only live instances block it |
| The body skin was the first skinned mesh in the scene | Found by its material (`Body_MascSurface`, `Body_FemSurface`) when the foundation is prepared. None, or more than one, makes the foundation invalid, so the prototype is shown |
| Skin patches were appended without checking their attribute formats | A patch whose attribute item size, normalisation or array type differs from the body skin's makes the pack invalid, so the foundation is shown |
| The arm-removal region was hard-coded in `keepBaseTriangle` | `ARM_MASKS` holds it per outer style. When a pack loads, the region must remove only faces owned by one arm's joints, the same number on each side, and only within the height of that garment's sleeve. Otherwise the pack is refused rather than leaving the arm open. The numbers stay equal to `arm_masks` in the validation rules |
| The top colour had no effect on the foundation top | With no modular top, the wardrobe's top colour now tints the foundation top and the plain inner top under outerwear. It takes precedence over the shirt palette; "Style default" returns to the palette |
| A literal TAB in a path (`docs/ASSET_INVENTORY.md`) | Fixed |

Kept working, and now covered by the same spec: corrupt and rejected packs fall back to the foundation and are retried, overlapping outfit changes keep only the last, and disposing an instance during a load leaves nothing behind. The existing specs still cover palette independence, shared geometry and steady resource counts.

Found in passing, not fixed: the wardrobe's hair, bottom and footwear colours also do nothing on foundation pieces, only on modular styles. Milestone 4 should decide whether foundation pieces take slot colours or the control is disabled for them.

## Known asset defects (fix in 3B)

- fem Breton: underarm pinch under the aim override.
- Overshirt (both bodies): the sleeve passes into the side panel during arm swing.
- fem patches: touch the loafer collar at peak Run flexion.

The details and renders are in `docs/character-validation/README.md`. Each is a `defect` entry in `tools/blender/wardrobe_validation_rules.json`, which must be removed when it's fixed.

## Before the foundation bodies go live in the game

- **Seating**: the foundation's seat contact is 0.406 m above the rig's origin, not the 0.44 m that `sitPose` and `boatSeatPose` assume. The bodies would sink 34 mm into benches and float 26 mm above the boat's helm cushion. The offset belongs to the rig.
- **Foot sliding**: in Walk the planted foot moves back at 1.26 m/s (masc) and 1.39-1.46 m/s (fem) while the game moves walkers at 1.9 m/s, so feet slide 0.44-0.65 m/s. Run is close (5.70 against 5.4 m/s).

## Risks

- The harness samples 284 poses per body. It does not prove clearance between samples.
- The game still uses `humanoid-proto-1.glb`.
- No device measurements exist yet. Use `docs/character-validation/DEVICE_PROCEDURE.md`.
- Coverage checks follow the point that covered each vertex at bind pose. A garment that slides far over the body could escape the check. Triangle crossings remain the backstop.
- A sleeveless top or a shorter-sleeved outer style (3B) needs its own `ARM_MASKS` entry. Without one it removes nothing; with a wrong one, the pack is refused.

## Next actions

1. Merge this PR after review (owner approval).
2. Milestone 3B assets, checked with the harness and spec, including the three asset defects above.
