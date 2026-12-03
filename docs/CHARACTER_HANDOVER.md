# Character & Wardrobe 2.0: handover

Updated 3 December 2026. Keep this short and current; it holds no credentials, account details or player saves.

## Owner and state

- **Development owner**: Claude Code (taken over from Codex on 3 December 2026).
- **Latest main**: `ebbcc38` (#178, modular Character Studio wardrobe). Its Tests and Pages runs passed.
- **Active branch**: `claude/character-validation-suite`, the independent validation suite (this document's PR).
- **Other open PRs**: #179 (Codex, driving and HUD, draft). It shares no files with this work.

## Milestones

| Milestone | State |
| --- | --- |
| 1-3A Foundation bodies, shared appearance builder, modular slice (2 hairstyles, Breton, overshirt, shorts, loafers, leg and ankle patches) | Merged (#178 and earlier) |
| Independent asset validation | This PR: `tools/blender/validate_wardrobe.py`, `tests/character-validation.spec.js`, `docs/character-validation/` |
| Item 7: runtime hardening of the #178 review findings | Not started. Next PR after this one merges |
| 3B: twelve styles (Swept, Parted, Bob, Curly; Linen Camp Shirt, Polo, Sleeveless Coastal Top; Bomber; Chinos, Coastal Skirt; Low-top Sneakers, Boat Shoes) | Not started. Waits for the item 7 PR |
| 4 Wardrobe UI, 5 `save.char2`, 6 device validation | Not started; each waits for the one before to merge with green CI |

## Item 7 findings still open (from the #178 review)

Confirmed defects:

- An asset request that never settles blocks `setOutfit` and disposal.
- Skin mesh identification depends on mesh order (`getObjectByProperty("isSkinnedMesh")` in `equipWardrobe`).
- No attribute-format check before skin patches are concatenated. The new spec checks the shipped files; the runtime still doesn't.
- The foundation top's colour controls have no visible effect.

Defensive improvements:

- The arm-removal region is hard-coded in `keepBaseTriangle`. The new spec now checks that the region removes only upper-arm, forearm and shoulder faces.
- A documentation path contains a literal TAB (`docs/ASSET_INVENTORY.md`, line 99).

Each fix needs a regression test, and the verified behaviours must keep working: corrupt-file fallback, retry, overlapping requests, dispose during load, palette independence, shared geometry, and no resource growth.

## Known asset defects (fix in 3B)

- fem Breton: underarm pinch under the aim override.
- Overshirt (both bodies): the sleeve passes into the side panel during arm swing.
- fem patches: touch the loafer collar at peak Run flexion.

The details and renders are in `docs/character-validation/README.md`. Each is a `defect` entry in `tools/blender/wardrobe_validation_rules.json`, which must be removed when it's fixed.

## Risks

- The harness samples 284 poses per body. It does not prove clearance between samples.
- The game still uses `humanoid-proto-1.glb`. When the foundation bodies go live, the seat offset in `sitPose` and `boatSeatPose` must change: the foundation's seat contact is 0.406 m, not 0.44 m. Walk feet slide about 0.64 m/s at the game's walking speed.
- No device measurements exist yet. Use `docs/character-validation/DEVICE_PROCEDURE.md`.
- Coverage checks follow the point that covered each vertex at bind pose. A garment that slides far over the body could escape the check. Triangle crossings remain the backstop.

## Next actions

1. Merge this PR after review (owner approval).
2. Item 7 hardening PR.
3. Milestone 3B assets, checked with the harness and spec.
