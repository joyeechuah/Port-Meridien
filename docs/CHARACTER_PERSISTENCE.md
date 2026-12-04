# Character persistence

Milestone 5A schema proposal for Claude Code review. The baseline is `origin/main` at `638a98c`. The implementation starts after Milestone 4 and after Claude Code agrees to the field names, identifier format, and palette IDs in the draft PR.

## Release boundary

The game continues to use the existing `save.outfit`, save version 3, storage key, renderer, and backup path in 5A. The foundation consists of callable logic and tests. Boot, autosave, Wardrobe, Model Detail, and cloud reconciliation have no new call sites. A save produced by the current game must produce the same JSON bytes under 5A for the same input and save generation.

## Proposed `save.char2` version 1

```json
{
  "v": 1,
  "body": "masc",
  "outfit": {
    "hair": "crop",
    "top": "breton",
    "outer": "none",
    "bottom": "default",
    "shoes": "loafers"
  },
  "colors": {
    "hair": "espresso",
    "top": "ecru",
    "outer": "olive",
    "bottom": "navy",
    "shoes": "espresso"
  }
}
```

The record is optional. A save with legacy appearance alone omits `char2`. `save.v` and `save.outfit` have their existing meanings. `body` uses the foundation selection IDs `masc` and `fem`. The proposed record covers body selection and five wardrobe slots. The current builder has no separate skin-tone token contract.

`outfit` and `colors` both use `hair`, `top`, `outer`, `bottom`, and `shoes`, matching the preview builder's `setOutfit(outfit, colors)` input shape. `default` selects a foundation piece, or the material's default in the color map. `none` denotes no outer layer. Store an outer color even when the slot is empty, and keep a color when switching between modular and foundation pieces. The current coastal palette IDs are `ecru`, `navy`, `terracotta`, `teal`, `olive`, `sand`, `ochre`, and `espresso`. The renderer owns the mapping from those IDs to colors.

IDs are 1–24 ASCII characters, beginning with `a`–`z` and followed by lowercase letters, digits, `_`, or `-`. The reserved unsafe object-property names `__proto__`, `constructor`, and `prototype` are excluded. IDs identify choices independently of GLB paths, node names, and pack availability. The save layer accepts syntactically valid future IDs as written. The render adapter receives available choices from its caller and can choose a fallback for an unknown body, garment, or color. The adapter produces a separate result and never persists it. An unavailable garment does not invalidate its saved color.

The reader validates known version 1 properties individually. It omits a malformed property and keeps valid siblings. Safe unknown properties can be carried as opaque JSON within the record limit. A future positive safe-integer version is carried as opaque JSON with its version and fields intact. A renderer that cannot interpret that version uses the legacy look. Neither reading nor rendering downgrades it. The outer record must be a JSON object with an own version field. The proposed maximum is 2,048 UTF-8 bytes for the serialized `char2` object and 24 root keys. Reject oversized or structurally invalid records before a candidate write. When carrying opaque JSON, inspect own keys and exclude unsafe property names at every depth.

## Foundation API proposal

| Operation | Contract |
| --- | --- |
| `char2Clean(raw)` | Read a stored record under the version and size rules above. Return sanitized version 1 data, bounded opaque future data, or no record. |
| `char2ResolveForRender(record, appearance)` | Resolve against caller-supplied choices and fallbacks. The caller has the catalogue and can account for body and pack availability. |
| `char2FromLegacy(snapshot, recipes)` | Derive a version 1 record using the existing `outfit` and caller-supplied recipes for `palms`, `stripe`, and `club`. Preserve any existing valid record and leave the input snapshot and legacy outfit intact. The result is deterministic on repeated migration and uses no runtime asset lookup. |
| `buildChar2Candidate(snapshot, appearance)` and `commitChar2Appearance(appearance)` | Validate a complete proposed draft and build a candidate from the latest save. Commit synchronously through `saveWriteFull(snapshot)`, the full snapshot writer used by `persistFull()`. Report success, invalid input, blocked state, or storage failure. |

A candidate changes the appearance fields only, copies the submitted appearance, and retains all other fields in its source snapshot, including opaque top-level fields already present. Reject invalid drafts and unsupported version replacements before any write. The commit checks inactive tabs and account-restore state. It updates the in-memory appearance only after the full write succeeds and takes the generation from the existing writer. The 5A helper schedules no backup. Keep the `persistFull()` no-argument behavior and its existing callers. Its gameplay hooks can mutate the live save before a write, so a candidate uses the shared snapshot writer directly.

Legacy saves before version 3 and version 3 saves without `char2` continue through the existing load path. An explicit migration can derive an appearance for the UI without persisting a format upgrade. The Wardrobe UI can stage edits in a detached draft and resolve its own fallbacks. Apply, Reset, avatar refresh, and backup scheduling belong to 5B.

## Ghosts and storage failure

Normal local saves attempt the whole snapshot, then retry with `ghost: {}` and enter a five-minute lite period if the first attempt fails. The lite retry has no reason to strip `char2` from a supplied snapshot. The appearance commit uses one full write and does not enter lite mode. At a quota boundary where the old snapshot fits and the additional bytes do not, abort the appearance commit and retain the previous disk bytes, ghost laps, generation, and lite timer.

Even a small record can exceed a fixed quota by one byte. Before 5B adds `char2` to normal autosaves and restores, it needs a policy that prevents the new field from causing earlier ghost loss. The proposed policy is a full-only attempt for those saves when the appearance field participates, with an explicit retry path for storage failure. Verify the exact quota boundary in save-limits tests and exercise ghost retention alongside the existing fallback case.

## Reconciliation design for 5B

Keep the record inside the existing `saves/{uid}.save` JSON string. Continue using the document revision and Firestore transaction for the whole save. The existing UTF-8 cap is 900,000 bytes, exclusive. Place no appearance data in the summary.

Treat an appearance change as player progress for loss protection and for detecting whether an unowned copy is fresh. Resolve it independently of the existing gameplay progress chooser. For each UID, remember the last confirmed canonical appearance pair of `char2` and `outfit`. Update that baseline only after a durable adoption or an acknowledged upload, using the snapshot that was sent.

| Same-account state | Proposed resolution |
| --- | --- |
| Local appearance matches the baseline and remote changed | Adopt the remote pair in a full local write. |
| Remote appearance matches the baseline and local changed | Keep the local pair and upload using the current document revision. |
| Both edited and the resulting pairs match | Keep the shared selection. |
| Both edited and the pairs differ | Ask which entire appearance to keep. A transaction conflict supplies the current document and revision for a new comparison. Skip upload while the appearance decision is pending. |
| Missing baseline or unsupported data | Treat distinct present records as unresolved. Preserve opaque newer records. Absence in an old backup does not signal deletion. An explicit reset can publish a supported default record. |

Run this comparison before any equal-progress short circuit, automatic restore, or upload that could overwrite the chosen appearance. Preserve the policy when gameplay and appearance both changed. On local failure retain the old in-memory state, disk bytes, and confirmed baseline. Keep the upload pending until the durable write succeeds. Bind requests, drafts, and baseline metadata to the active UID and session. Clear or invalidate them on account changes and sign-out. Check ownership before equal-progress reconciliation or first upload to an empty account. A prior owner's appearance can transfer only through the existing explicit progress choice.

## Mixed-version behavior

| Scenario | Observed behavior or proposed 5B policy |
| --- | --- |
| Current game reads old or current save without `char2` | It follows the existing migration and normalization and renders `save.outfit`. The 5A call sites are identical. |
| Current game, including switched-off 5A, opens a newer local save | The raw disk value exists until a write. Boot copies an allowlist into memory. The first normal write drops unknown top-level keys, including `char2`. |
| Current game restores a newer backup | `clApply` initially copies cloud fields into a disk snapshot. After reload, the boot allowlist drops them from memory. A later normal local write omits them, and a later upload can replace the backup without those keys. |
| 5B-aware game opens an old save | Render the legacy outfit and leave the new field absent until a deliberate write. Preserve old progress and the legacy outfit. |
| 5B-aware and older clients use the same account | The revision protects from an unseen concurrent write. An older client that has read the latest revision can still upload an appearance-free snapshot. Recovery needs a surviving aware copy. Inner JSON preservation is outside the current rules contract. |

The 5A foundation preserves unknown top-level fields when given a candidate snapshot that includes them. The shipped 5A boot and persist path still uses the current allowlist. Changing passive retention would change current load and write behavior for existing blobs with extra fields. Document and test that boundary in 5A. Resolve older-writer data loss before enabling sync in 5B. Release stamping can reduce stale clients while an already-running old tab still has its previous logic.

## Gemini research review

The report predates the current main tip. The current code confirms the boot allowlist, full snapshot writer, cloud revision transaction, account ownership checks, palette IDs, and missing rollback in the suggested mutate-then-persist cloud example. The proposal adopts versioning, named palette IDs, render-time fallback, and the candidate-before-write pattern.

The report's sample sanitizer rebuilds future versions as version 1 and measures UTF-16 code units. The proposed reader preserves future versions and measures UTF-8 bytes. Renderer ownership removes the proposed copied catalogue, and storage omits malformed fields instead of inserting render defaults. The proposal keeps outer colors even for `none`, omits `char2` on legacy saves, and leaves skin-tone and separate hair-palette IDs out pending a builder contract. Account checks and per-account baselines are prerequisites for a cloud adoption. An upload that loses a revision race requires a fresh comparison, and does not justify an automatic overwrite when both devices edited.

## Verification

On the proposal checkout, a Node VM probe exercised the unchanged boot and `persist()` code. It produced identical save bytes against `638a98c` for a fresh save, the October release fixture, and a v3 save with a ghost and `save.outfit`. On both versions, a synthetic future save kept its raw bytes on disk until the first write, then lost `char2` and an unrelated unknown key while keeping the ghost and legacy outfit. The existing save-limit spec passed all four tests with `PORT=4174`.

Use VM tests for byte-for-byte legacy saves against the baseline, malformed fields, unknown IDs, future versions, bounded data, repeat migration, write failure, generation, and exact quota boundaries. Run the existing targeted save, ghost, Model Detail, and cloud specs unchanged. Extend the existing Firestore emulator suite to prove that a `char2` record inside the save string still uses the existing owner, revision, and summary constraints.
