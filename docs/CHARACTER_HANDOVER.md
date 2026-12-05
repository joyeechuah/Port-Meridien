# Character & Wardrobe 2.0: handover

Updated 5 December 2026. Keep this short and current; it holds no credentials, account details or player saves.

## Owner and state

- **Development owner**: Claude Code (taken over from Codex on 3 December 2026).
- **Latest main**: `9861bdf` (#183, Milestone 5A persistence foundation by Codex; see [CHARACTER_PERSISTENCE.md](CHARACTER_PERSISTENCE.md)).
- **Active branch**: `claude/wardrobe-3b`, Milestone 3B (this document's PR).
- **Ownership**: Claude Code owns the character assets, Blender pipeline, rig, animation, garment validation and character runtime. Codex owns persistence, the Wardrobe UI (Milestone 4) and multiplayer appearance sync.

## Milestones

| Milestone | State |
| --- | --- |
| 1-3A Foundation bodies, shared appearance builder, modular slice (2 hairstyles, Breton, overshirt, shorts, loafers, leg and ankle patches) | Merged (#178 and earlier) |
| Independent asset validation | Merged (#180): `tools/blender/validate_wardrobe.py`, `tests/character-validation.spec.js`, `docs/character-validation/` |
| Item 7: runtime hardening of the #178 review findings | Merged (#182) |
| 5A: persistence foundation (`save.char2` schema, sanitiser, passive retention) | Merged (#183), owned by Codex: [CHARACTER_PERSISTENCE.md](CHARACTER_PERSISTENCE.md) |
| 3B: twelve styles (Swept, Parted, Bob, Curly; Camp Shirt, Polo, Sleeveless Coastal Top; Bomber; Chinos, Coastal Skirt; Low-top Sneakers, Boat Shoes) | This PR |
| Base-character look pass: arms and hands, Walk/Run, Sit, a more realistic face with a blink | Not started (Claude Code). Owner review of 5 December 2026; before Milestone 4 |
| 4 Wardrobe UI | Not started (Codex). Waits for 3B and the base-character look pass |
| 5B: production persistence (Apply, local and cloud sync, reconciliation, rollout) | Not started (Codex). Waits for Milestone 4 and the final catalogue |
| 6 device validation | Not started. Waits for 5B |

## Item 7: the #178 review findings (merged in #182)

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

Found in passing, not fixed: the wardrobe's hair, bottom and footwear colours also do nothing on foundation pieces, only on modular styles. The owner decided (4 December 2026) that foundation pieces take their slot colours, with the controls left enabled. Claude Code makes that runtime change after 3B.

## Milestone 3B

- Twelve styles in both packs, each checked by the harness on both bodies. The three 3A asset defects are fixed (fem Breton, fem patches, the overshirt's sleeve passing into its side panel).
- Packs are 179,108 B (masc) and 179,140 B (fem), under the 180,000 B limit. The largest combination is 3,030 triangles and every combination is 7 draws or fewer.
- The Polo was rebuilt after the owner's Studio review (5 December 2026): a collar turned down onto the yoke all round, its points either side of a centred placket. Before, it had two upright collar tabs and a shaded patch to one side of the centre line.
- The bomber's arm mask removes the arm skin down to the wrist, so its sleeve holds no forearm. The mask's safety check counts the Hand joint as part of the arm.
- The foundation's Idle, Walk and Run hold both upper arms 0.05 rad further from the body (owner decision, 5 December 2026), on both bodies so they keep shared tracks. The bare wrist had crossed the bottoms in clip crossfades (fem 10 poses, masc 6), and on fem the bomber's cuff with it. Both now pass, and no `defect` entry is open. The foundation GLBs have new hashes; their geometry and the Sit clip are unchanged.

The details are in `docs/character-validation/README.md`.

## Before the foundation bodies go live in the game

- **Seating**: the foundation's seat contact is 0.406 m above the rig's origin, not the 0.44 m that `sitPose` and `boatSeatPose` assume. The bodies would sink 34 mm into benches and float 26 mm above the boat's helm cushion. The offset belongs to the rig.
- **Foot sliding**: in Walk the planted foot moves back at 1.26 m/s (masc) and 1.39-1.46 m/s (fem) while the game moves walkers at 1.9 m/s, so feet slide 0.44-0.65 m/s. Run is close (5.70 against 5.4 m/s).

## Risks

- The harness samples 284 poses per body. It does not prove clearance between samples.
- The game still uses `humanoid-proto-1.glb`.
- No device measurements exist yet. Use `docs/character-validation/DEVICE_PROCEDURE.md`.
- Coverage checks follow the point that covered each vertex at bind pose. A garment that slides far over the body could escape the check. Triangle crossings remain the backstop.
- A new outer style needs its own `ARM_MASKS` entry. Without one it removes nothing; with a wrong one, the pack is refused.
- The packs have about 860 B left under the 180,000 B limit. Another style needs savings elsewhere or a reviewed budget.

## Next actions

1. The owner reviews and merges this PR.
2. The base-character look pass (Claude Code), from the owner's review of 5 December 2026:
   - arms: thin tubes with tiny hands;
   - Walk and Run: too wide a stance, and an extreme run stride;
   - Sit: the forearms point forward, so the hands vanish in front views;
   - face: slit pupils and no blink; the owner chose a more realistic style with a blink.
   Any byte limit it needs raised goes to the owner with measured costs first. Changing the arms means refitting and re-validating every garment.
3. Foundation pieces take their slot colours (Claude Code, after 3B). The Studio already has one colour menu beside each slot, in place of the linked Color slot and Slot color menus; it is off while the slot shows a foundation piece. The Body menu reads Male and Female, and the View menu says Angled for three-quarter.
4. Milestone 4 (Codex) builds the Wardrobe UI on the final catalogue.
