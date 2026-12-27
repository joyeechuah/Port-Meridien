# Character & Wardrobe 2.0: handover

Updated 24 December 2026. Keep this short and current. It holds no credentials, account details or player saves.

## Owner and state

- **Development owner**: Claude Code (taken over from Codex on 3 December 2026).
- **Active branch**: none. The [roadmap](../ROADMAP.md) has the current state of 5B.
- **Ownership**: Claude Code owns the character assets, Blender pipeline, rig, animation, garment validation and character runtime. Codex owns persistence, the Wardrobe UI (Milestone 4) and multiplayer appearance sync.

## Milestones

| Milestone | State |
| --- | --- |
| 1-3A Foundation bodies, shared appearance builder, modular slice (2 hairstyles, Breton, overshirt, shorts, loafers, leg and ankle patches) | Merged (#178 and earlier) |
| Independent asset validation | Merged (#180): `tools/blender/validate_wardrobe.py`, `tests/character-validation.spec.js`, `docs/character-validation/` |
| Item 7: runtime hardening of the #178 review findings | Merged (#182) |
| 5A: persistence foundation (`save.char2` schema, sanitiser, passive retention) | Merged (#183), owned by Codex: [CHARACTER_PERSISTENCE.md](CHARACTER_PERSISTENCE.md) |
| 3B: twelve styles (Swept, Parted, Bob, Curly; Camp Shirt, Polo, Sleeveless Coastal Top; Bomber; Chinos, Coastal Skirt; Low-top Sneakers, Boat Shoes) | Merged (#184) |
| Base-character look pass: arms and hands, Walk/Run, Sit, a more realistic face with a blink | Merged (#188). Owner review of 5 December 2026 |
| Foundation slot colours: the foundation hair, bottom and footwear take their slot colours | Merged (#191, Claude Code) |
| 4 Wardrobe UI | Merged (#192, 7 Dec 2026). The first-drive fitting room previews a detached draft using the final catalogue and Studio controls |
| 5B: production persistence (Apply, local and cloud sync, reconciliation, rollout) | Built and switched off: the saved copy and its recovery (#203), ownership and cloud reconciliation (#226), storage limits (#237), the saved look in the world (#228), Apply and Reset with the guest note (#247). Turning it on waits for the Firestore rules ([RULES_RELEASE.md](RULES_RELEASE.md)), a check of storage eviction on a real device and the owner's approval |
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

Found in passing: the wardrobe's hair, bottom and footwear colours also did nothing on foundation pieces, only on modular styles. The owner decided (4 December 2026) that foundation pieces take their slot colours, with the controls left enabled. See Foundation slot colours below.

## Milestone 3B

- Twelve styles in both packs, each checked by the harness on both bodies. The three 3A asset defects are fixed (fem Breton, fem patches, the overshirt's sleeve passing into its side panel).
- Packs are 179,108 B (masc) and 179,140 B (fem), under the 180,000 B limit. The largest combination is 3,030 triangles and every combination is 7 draws or fewer.
- The Polo was rebuilt after the owner's Studio review (5 December 2026): a collar turned down onto the yoke all round, its points either side of a centred placket. Before, it had two upright collar tabs and a shaded patch to one side of the centre line.
- The bomber's arm mask removes the arm skin down to the wrist, so its sleeve holds no forearm. The mask's safety check counts the Hand joint as part of the arm.
- The foundation's Idle, Walk and Run hold both upper arms 0.05 rad further from the body (owner decision, 5 December 2026), on both bodies so they keep shared tracks. The bare wrist had crossed the bottoms in clip crossfades (fem 10 poses, masc 6), and on fem the bomber's cuff with it. Both now pass, and no `defect` entry is open. The foundation GLBs have new hashes; their geometry and the Sit clip are unchanged.

The details are in `docs/character-validation/README.md`.

## Base-character look pass

From the owner's Studio review of 5 December 2026. Both bodies keep identical animation tracks. Before and after sheets for both bodies are in `docs/character-foundation/look-pass/`.

- **Arms and hands**: the arms are lofted from shoulder, biceps, elbow, forearm and wrist rows, so they taper instead of being tubes. Each hand has a palm block and a thumb. The garments needed no refit: the packs rebuild byte for byte and the harness passes.
- **Walk and Run**: the stance is narrower (thighs 0.035 rad inward in Walk and 0.045 rad in Run, the feet turned back to stay level). The Run swings are scaled down: the thigh now swings from -0.65 to +0.44 rad, against -0.90 to +0.70 before (measured in the GLBs). Walk keeps its ±0.40 rad stride. Run keeps a flight of 0.089 m (masc) and 0.091 m (fem), and the feet touch down within 3-7 mm. `ARM_SPREAD` is kept.
- **Sit**: the hands rest on the thighs, so they show in front views. The hips, spine, head, shoulders and legs are the prototype's, so the bench and helm attachments are unchanged. The forearm turns at most 0.4 rad sideways at the elbow: a first solve that turned it 1.02 rad pushed the elbow's skin through the overshirt's sleeve, and one with no sideways turn bent the wrist through the bomber's cuff. The fingertips clear the skirt's hem by 6.1 mm (fem) and 10.4 mm (masc) at the lowest breath; the hands rest 16-22 mm above the trousers.
- **Face**: smaller eyes with a round pupil, a lighter inner iris, a dark limbal ring and a catchlight; an upper lid with lashes and a crease; a lofted nose with nostrils; shaped lips and a mouth line. The slit pupils are gone.
- **Blink**: a `Blink` morph target on the body mesh closes the upper lids (no new bone; the rig keeps 19). The Studio blinks every 2.2-6 s at random: 0.07 s to close, 0.04 s shut, 0.12 s to open. A skin rebuilt for an outfit's masks and patches carries the morph target with it, so the lids still close; `tests/character-appearance.spec.js` checks the rate and the patched skin.
- **Budgets** (owner decisions, 5 December 2026):
  - The foundation limit rises from 200,000 B to 205,000 B. The bodies are 200,448 B (masc, was 196,936) and 202,200 B (fem, was 198,684), with 2,990 and 3,038 triangles. Pruning constant animation channels (about 30 KB, but a different track layout) was offered as an alternative and not chosen.
  - `tests/character-foundation.spec.js` compares only Sit's non-arm tracks with the prototype, so the arms can differ and the hands show.
  - The packs are unchanged. The largest combination is now 3,188 triangles (masc) and 3,194 (fem) against 3,200, at 7 draws.

## Foundation slot colours

The owner's decision of 4 December 2026, made after 3B. All in `tools/character-preview/` (`appearance.js`, `preview.js`, `index.html`).

- **Runtime**: with no pack style in its slot, the foundation `Hair`, `BottomGarment` and `Footwear` take the slot's coastal colour, as the foundation top already did. Their baked shading is kept and the colour replaces its hue, the same way as the top. The colour is baked into a copy of the piece's vertex colours, made once per body, piece and colour and shared by every instance; the cache releases it when it is disposed. "Style default" brings back the baked colours. A pack style worn in the slot takes the colour itself and hides the foundation piece, which keeps its own colours.
- **Soles**: the footwear's soles keep their baked colours. A piece splits into two bands where its vertex brightness jumps by more than 2x, and the colour reaches the band with more vertices. Only the footwear has such a jump: 3.7x between the uppers (102 vertices) and the soles (42), against at most 1.3x within any other piece, the prototype's included.
- **Studio**: each slot's colour menu stays on while the slot shows its foundation piece. Only the outerwear's is off, while no outerwear is worn.
- **Unchanged**: the palette IDs, the catalogue IDs, the `save.char2` schema, the assets and every budget. `tests/character-hardening.spec.js` checks both bodies: each piece's pixels and vertex colours, the soles, shared geometry, the return to baked colours, and the hidden piece under a pack style.

## Before the foundation bodies go live in the game

- **Seating**: the foundation's seat contact is 0.406 m above the rig's origin, not the 0.44 m that `sitPose` and `boatSeatPose` assume. The bodies would sink 34 mm into benches and float 26 mm above the boat's helm cushion. The offset belongs to the rig.
- **Foot sliding**: in Walk the planted foot moves back at 1.26-1.27 m/s (masc) and 1.40-1.47 m/s (fem) while the game moves walkers at 1.9 m/s, so feet slide 0.43-0.64 m/s. Since the look pass the Run soles come no lower than 1.9-7.2 mm above the ground, so the harness finds no planted foot to measure in Run.

## Risks

- The [Milestone 5B plan](CHARACTER_5B_PLAN.md) calls out mixed-version protection and exact quota checks as release blockers. It is a proposal for owner approval before implementation.

- The harness samples 281 poses per body. It does not prove clearance between samples.
- The game still uses `humanoid-proto-1.glb`.
- No device measurements exist yet. Use `docs/character-validation/DEVICE_PROCEDURE.md`.
- Coverage checks follow the point that covered each vertex at bind pose. A garment that slides far over the body could escape the check. Triangle crossings remain the backstop.
- A new outer style needs its own `ARM_MASKS` entry. Without one it removes nothing; with a wrong one, the pack is refused.
- The packs have about 860 B left under the 180,000 B limit. Another style needs savings elsewhere or a reviewed budget.
- The bodies have 2,800 B (fem) and 4,552 B (masc) left under 205,000 B, and the largest outfit is 6 triangles under 3,200. More body detail needs a reviewed budget or the channel pruning.
- The blink lives in the Studio's appearance code. The game, which still uses the prototype, has none. Any code that rebuilds the skin's geometry must carry its morph attributes, or the lids collapse while blinking.

## Next actions

1. The owner reviews and merges the Milestone 4 preview. It opens from the existing fitting room and discards its draft on close.
2. Milestone 5B adds Apply, Reset, live avatar refresh, and appearance saving and cloud reconciliation.
