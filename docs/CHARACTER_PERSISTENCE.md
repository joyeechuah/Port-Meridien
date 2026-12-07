# Character persistence

Milestone 5A runs alongside 3B. Milestone 5B follows Milestone 4. Claude Code reviewed the schema in draft PR #183, and the owner approved passive retention of existing `char2` records. The baseline is `origin/main` at `638a98c`.

The [Milestone 5B plan](CHARACTER_5B_PLAN.md) proposes the production commit, compatibility safeguards, quota tests, and rollout for owner approval.

## Release boundary

The game continues to use `save.outfit`, save version 3, the existing storage key, and the current renderer. Boot and snapshot writers retain an existing valid `char2` object opaquely. Wardrobe and gameplay never create, migrate, render, or edit the record in 5A. Saves without `char2` produce the same JSON bytes for the same input and save generation.

## Proposed `save.char2` version 1

```json
{
  "v": 1,
  "body": "masc",
  "shirt": "light",
  "outfit": {
    "hair": "crop",
    "top": "default",
    "outer": "none",
    "bottom": "default",
    "shoes": "loafers"
  },
  "colors": {
    "hair": "espresso",
    "top": "default",
    "outer": "olive",
    "bottom": "navy",
    "shoes": "espresso"
  }
}
```

The record is optional. A save with legacy appearance alone omits `char2`. `save.v` and `save.outfit` have their existing meanings. `body` uses the foundation selection IDs `masc` and `fem`. `shirt` is the foundation shirt palette (`light`, `dark`, `coral`, or `default`). `colors.top: "default"` leaves the foundation top using that palette. The current builder has no separate skin-tone token contract.

`outfit` and `colors` both use `hair`, `top`, `outer`, `bottom`, and `shoes`, matching the preview builder's `setOutfit(outfit, colors)` input shape. For hair, top, bottom, and shoes, `default` selects the foundation piece. For outer, `none` omits the layer and `default` is a malformed style. `default` in the color map uses the piece's default color. Store an outer color even when the slot is empty, and keep a color when switching between modular and foundation pieces. The current coastal palette IDs are `ecru`, `navy`, `terracotta`, `teal`, `olive`, `sand`, `ochre`, and `espresso`. The renderer owns the mapping from those IDs to colors.

IDs are 1–24 ASCII characters, beginning with `a`–`z` and followed by lowercase letters, digits, `_`, or `-`. The reserved unsafe object-property names `__proto__`, `constructor`, and `prototype` are excluded. IDs identify choices independently of GLB paths, node names, and pack availability. The save layer accepts syntactically valid future IDs as written. The render adapter receives available choices from its caller and can choose a fallback for an unknown body, garment, or color. The adapter produces a separate result and never persists it. An unavailable garment does not invalidate its saved color.

The reader validates known version 1 properties individually. It omits a malformed property and keeps valid siblings. Safe unknown properties can be carried as opaque JSON within the record limit. A future positive safe-integer version is carried as opaque JSON with its version and fields intact. A renderer that cannot interpret that version uses the legacy look. Neither reading nor rendering downgrades it. Passive retention accepts only a JSON object with an own positive safe-integer `v`, no unsafe property names at any depth, and a serialized UTF-8 size of at most 2,048 bytes. It carries the entire record as JSON data through the existing paths. The ordinary save serializer still controls JSON formatting. Structurally invalid or oversized records are omitted. The dormant v1 reader separately validates known fields for explicit callers.

## Foundation API proposal

| Operation | Contract |
| --- | --- |
| `char2Clean(raw)` | Read a stored record under the version and size rules above. Return sanitized version 1 data, bounded opaque future data, or no record. |
| `char2ResolveForRender(record, appearance)` | Resolve against caller-supplied choices and fallbacks. The caller has the catalogue and can account for body and pack availability. |
| `char2FromLegacy(snapshot, recipes)` | Derive a version 1 record using the existing `outfit` and caller-supplied recipes for `palms`, `stripe`, and `club`. Each recipe specifies a `shirt` palette, for example `light`, `coral`, and `dark`, respectively. Preserve any existing valid record and leave the input snapshot and legacy outfit intact. The result is deterministic on repeated migration and uses no runtime asset lookup. |
| `buildChar2Candidate(snapshot, appearance)` and `commitChar2Appearance(appearance)` | Validate a complete proposed draft and build a candidate from the latest save. Commit synchronously through `saveWriteFull(snapshot)`, the full snapshot writer used by `persistFull()`. Report success, invalid input, blocked state, or storage failure. |

A candidate changes the appearance fields only, copies the submitted appearance, and retains all other fields in its source snapshot, including opaque top-level fields already present. Reject invalid drafts and unsupported version replacements before any write. The commit checks inactive tabs and account-restore state. It updates the in-memory appearance only after the full write succeeds and takes the generation from the existing writer. The 5A helper schedules no backup. Keep the `persistFull()` no-argument behavior and its existing callers. Its gameplay hooks can mutate the live save before a write, so a candidate uses the shared snapshot writer directly.

Legacy saves before version 3 and version 3 saves without `char2` continue through the existing load path. An explicit migration can derive an appearance for the UI without persisting a format upgrade. The Wardrobe UI can stage edits in a detached draft and resolve its own fallbacks. Apply, Reset, avatar refresh, and backup scheduling belong to 5B.

## Ghosts and storage failure

Normal local saves attempt the whole snapshot, then retry with `ghost: {}` and enter a five-minute lite period if the first attempt fails. The lite retry has no reason to strip `char2` from a supplied snapshot. The appearance commit uses one full write and does not enter lite mode. At a quota boundary where the old snapshot fits and the additional bytes do not, abort the appearance commit and retain the previous disk bytes, ghost laps, generation, and lite timer.

Passive retention keeps the current retry and cooldown logic. A snapshot's total serialized size still controls whether storage accepts it. An explicitly staged appearance uses the full-only writer so the added bytes cannot trigger lite mode. Apply and any new 5B write paths must use that full-only contract.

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
| Pre-5A game opens a newer local save | Boot copies an allowlist into memory. The first normal write drops unknown top-level keys, including `char2`. |
| 5A game opens a newer save | It retains a bounded valid `char2` opaquely and continues to render `save.outfit`. Other unknown top-level keys follow the existing behavior. |
| Pre-5A game restores a newer backup | `clApply` initially copies cloud fields into a disk snapshot. After reload, the boot allowlist drops them from memory. A later normal local write omits them, and a later upload can replace the backup without those keys. |
| 5B-aware game opens an old save | Render the legacy outfit and leave the new field absent until a deliberate write. Preserve old progress and the legacy outfit. |
| 5B-aware and older clients use the same account | The revision protects from an unseen concurrent write. An older client that has read the latest revision can still upload an appearance-free snapshot. Recovery needs a surviving aware copy. Inner JSON preservation is outside the current rules contract. |

Passive retention carries only `char2` through the existing local and cloud save paths. A retained record counts as progress for the existing shared-browser ownership prompt, even if the rest of the save is fresh. Allow time for pre-5A writers to age out before 5B publishes appearances. An already-running pre-5A tab can still produce a backup without `char2`; a revision alone does not prove support for the field.

## Milestone 5B release blockers

- **Mixed-version writes.** A pre-5A tab or device can remain active after deployment and replace a backup with one that omits `char2`, even after reading the current revision. A 5A client that restores a backup without the field follows the existing whole-save restore. Verify reliable protection for mixed-version writes before 5B starts publishing appearance data.
- **Storage quota.** The synthetic record increased the full local snapshot by 121 UTF-8 bytes. At the exact pre-appearance quota and at one byte below the new full size, the ordinary writer entered lite mode, kept `char2`, and dropped ghost laps. At the exact new full size it kept both. Establish and test a 5B policy for char2-bearing autosaves and restores before enabling appearance writes. A deliberate appearance commit uses the full-only writer and leaves all existing disk bytes intact on failure.

## Gemini research review

The report predates the current main tip. The current code confirms the boot allowlist, full snapshot writer, cloud revision transaction, account ownership checks, palette IDs, and missing rollback in the suggested mutate-then-persist cloud example. The proposal adopts versioning, named palette IDs, render-time fallback, and the candidate-before-write pattern.

The report's sample sanitizer rebuilds future versions as version 1 and measures UTF-16 code units. The proposed reader preserves future versions and measures UTF-8 bytes. Renderer ownership removes the proposed copied catalogue, and storage omits malformed fields instead of inserting render defaults. The proposal keeps outer colors even for `none`, omits `char2` on legacy saves, and leaves skin-tone and separate hair-palette IDs out pending a builder contract. Account checks and per-account baselines are prerequisites for a cloud adoption. An upload that loses a revision race requires a fresh comparison, and does not justify an automatic overwrite when both devices edited.

## Verification

A Node VM probe compared the committed baseline at `638a98c` directly with the 5A checkout. Fresh, October-release, and v3-with-ghost saves match byte for byte. At the baseline, boot and the next write omit both a synthetic future `char2` and an unrelated top-level key. With passive retention, the write keeps `char2` alone. The regression spec pins the legacy bytes to baseline digests and exercises valid and invalid backup restores, both full writers, lite retry and cooldown, render fallback, migration, and the ownership prompt.

The local Firestore emulator test verifies that `char2` is accepted inside the owner save string at sequential revisions. It also checks that Firestore rejects the appearance field at the document root or inside the summary.
