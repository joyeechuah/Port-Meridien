# Milestone 5B character persistence plan

[Milestone 4](https://github.com/joyeechuah/Port-Meridien/pull/192) is merged. The owner approved the four 5B product decisions on 8 December 2026, with approval of the local mirror limited to its direction. The appearance revision, interrupted-write recovery rule, and tests below are a proposal for separate owner approval before the mirror is built. The catalogue is final after 3B (#184), the look pass (#188), and the foundation slot colours (#191). This plan extends the [5A persistence contract](CHARACTER_PERSISTENCE.md) and its release blockers.

## Apply, Reset, and the first-drive Wardrobe

- Keep the existing first-drive entry. The wardrobe stages a detached draft, with a saved v1 appearance as its starting point when one exists. A legacy-only save can preview its deterministic legacy recipe without acquiring a `char2` record until the player applies.
- **Apply** validates the complete v1 candidate against the latest owned snapshot. The same snapshot retains gameplay progress, ghost laps, and `save.outfit`. Commit through the full-only 5A writer contract. Update the in-memory appearance and generation only after the full write succeeds. An identical applied draft needs no write and schedules no backup.
- **Reset** stages the saved legacy outfit's foundation defaults, using the M4 recipe. Palms uses `light`, stripe uses `coral`, and club uses `dark`. Outerwear uses `none`, the other styles use `default`, and all slot colours use `default`. The player can inspect the result, Apply it, or close and discard it. A Reset becomes a published default only through a successful Apply. Keep the supported `char2` record as the explicit result so a reset can reconcile across devices. A future format that this client cannot edit stays available for a compatible client.
- For an applied save, **Wear & drive** enters the game with the applied look and preserves `save.outfit`. Keep the current three-outfit flow for an unapplied save and the saved legacy outfit for fallback rendering.
- Keep render fallbacks separate from the draft's stored IDs. Changing one slot preserves untouched valid IDs, safe extension fields, and retained colours, even if this build cannot render them. A newer opaque record uses the legacy look and blocks Apply and Reset on this client. Loading, closing, or showing a fallback never saves it.

## Local commit and avatar refresh

Use `buildChar2Candidate` and the `commitChar2Appearance` full-only contract as the basis. Before a commit, recheck the draft's owner, active tab, current save generation, and account-restore state. Build from the latest snapshot within that operation. Report a blocked or failed write in the room and retain the draft for retry. Leave the previous bytes, generation, lite timer, live avatar, and backup queue intact. Sign-out and owner changes invalidate open drafts and any pending refresh.

After a durable Apply or accepted restore, pass the resolved appearance to a fresh player instance through the shared appearance builder. Swap it at a safe transition after the instance is ready and still belongs to the same player and save generation. Discard and dispose stale loads. If the required assets fail, show the existing fallback and keep the chosen appearance for a later render retry. Refresh is scoped to the local player. Apply stays off, including for the pilot, until the chosen look renders on the player in the world. Claude Code owns that runtime work and verifies seating and walking and running foot contact noted in the [handover](CHARACTER_HANDOVER.md).

Queue the normal account backup after the successful full local commit. Coalesce it with later durable changes for the same UID and session. Pin each upload to the snapshot, local generation, and remote revision it actually sends. A late acknowledgement only confirms that snapshot. Pending restore, an unresolved appearance choice, an ownership change, or a failed local save blocks the appearance upload. Keep the local selection and show its sync status if the cloud write fails.

## Cloud reconciliation and ownership

Keep `char2` in the existing `saves/{uid}.save` JSON string, with the current exclusive 900,000-byte UTF-8 limit. Keep the account-owned transaction and sequential revision. Leave the summary's field allowlist unchanged. Run appearance reconciliation before equal-progress shortcuts, automatic restores, or uploads, and keep the existing gameplay progress decision.

Per UID, retain the last durably adopted or acknowledged pair of `char2` and `outfit`. Compare complete pairs against that baseline. Canonicalisation is for comparison. Stored safe opaque data must survive unchanged.

| State | Proposed result |
| --- | --- |
| Only the account pair changed | Adopt the account pair in a full local write. |
| Only the local pair changed | Retain local and upload against the observed account revision. |
| Both pairs changed and agree | Confirm the shared pair after durable adoption or acknowledgement. |
| Both pairs changed and differ | Ask which complete pair to keep. Hold automatic writes until that answer and any gameplay choice are resolved. |
| Baseline missing or one record is opaque | Preserve both candidates and ask when the pair cannot be resolved safely. An absent `char2` in a legacy backup never means delete or reset. |

If the transaction loses a revision race, fetch that revision and recalculate both decisions. Revalidate the accepted choices at commit against the active UID, session, local generation, and remote revision. Only after a full write commits should the local generation, avatar, and confirmed baseline advance. Preserve this browser's local ghost laps on a restore as in 5A. Recheck ownership even for equal gameplay progress and for an empty backup in the new account. A previous owner's appearance can transfer only with the existing explicit progress-transfer choice. Invalidate in-flight operations and discard stale replies on owner or tab changes.

## Binding release blockers

### 1. Protect against mixed-version writers

The current revision check establishes that a client read a revision. A pre-5A client can then replace that revision with a whole save that lacks `char2`. Its normal local writes can also replace the legacy storage key. The plan requires a tested guard at both boundaries before enabling the first 5B Apply. Time spent waiting for cached clients to age out is insufficient.

- **Approved local direction.** Keep the normal gameplay snapshot and protect only `char2` in an owner-bound mirror under a key legacy clients never write. Keep the existing gameplay and ownership rules when an older client saves progress. The mirror protects the last committed appearance for the same owner, even if the legacy snapshot has a newer gameplay generation. Keep the existing `save.char2` v1 shape and its opaque retention rules.
- **Cloud proposal.** Add a protection marker and writer-revision proof outside the `save` string on protected documents. Enter protected mode in the same transaction that first publishes the appearance. Rules for a protected update must require the marker to remain and the proof to bind to the *new* sequential revision. The old full-document writer omits these fields. An update that retains a stale proof still fails. A protected restore with a missing or structurally invalid appearance must preserve the local protected pair or surface a recovery decision. Valid opaque records follow the reconciliation table. The proof distinguishes the shipped legacy write paths. Rules do not validate nested JSON or turn a client-supplied marker into an authentication mechanism.
- **Deletion.** Retain the existing intentional delete permission for the signed-in, non-anonymous owner. The game has no Firestore save-delete call. Drop the proposed protected deletion service and test that other users and anonymous clients remain denied.

**Cloud release tests.** In the emulator, run the actual 5B, 5A, and pre-5A write shapes from two clients. After the old writer reads the latest revision, reject a whole replacement that omits the protection fields and a partial update that retains a stale proof. Verify the protected document, appearance, and revision survive both attempts. Separately verify that the supported writer preserves `char2` inside the save string and that intentional deletion remains available only to the signed-in owner.

#### Local mirror protocol proposal for separate approval

- **Appearance revision.** Store the owner, last committed appearance, and its monotonically increasing revision in the mirror. Only a durable appearance change advances it. Ordinary gameplay writes leave it alone. A same-owner main snapshot may carry a receipt for a 5B appearance attempt. A receipt or a higher gameplay generation alone gives no authority to replace the mirror. Bind guest recovery to the existing local ownership rules and require the usual explicit progress transfer before applying a guest appearance to a signed-in account.
- **Commit and recovery.** Propose staging a pending appearance with a unique attempt ID alongside the previous committed mirror entry, then writing the full main candidate, then promoting the pending mirror entry. Promotion is the acknowledgement point. Before it, keep the previous appearance authoritative and hold avatar refresh and backup. After an interruption before promotion, discard the pending appearance and recover the previous committed appearance, including absence on first Apply, against the newest owned gameplay snapshot. Preserve gameplay and ghosts when restoring the appearance view. After promotion, recover the committed mirror even if a legacy tab has since stripped the main copy. An abandoned attempt never publishes. Each write can fail independently. A rejected full write must preserve the pre-write main bytes. If promotion fails after the main write, recovery takes the previous appearance from the mirror and retains the latest owned progress and ghosts. It must never restore an older whole snapshot over a newer legacy write. If a two-key design cannot satisfy the agreed failure guarantees, return to the owner with the alternative before building.
- **Tests for approval.** Interrupt and restart after staging, after the full main write, and after promotion. Inject quota failure independently at staging, full write, and promotion, including a first Apply with no prior `char2`. Check the recovered appearance, latest owned progress, ghost laps, and absence of an avatar refresh or upload for an unacknowledged edit. Repeat with a stale legacy tab that writes a higher gameplay generation, a legacy restore, an overlapping supported edit, and a sign-out or account switch at each write boundary. Include valid opaque appearance data and rollback. Assert that only a committed same-owner appearance is recovered, and that no foreign mirror is adopted.

### 2. Verify exact quota boundaries for Apply, restore, and lite autosave

5A already observed the ordinary lite writer strip ghosts sooner after adding a synthetic appearance. Keep the existing lite fallback and warning for routine gameplay autosaves. A successful lite save retains the committed appearance and gameplay progress and drops ghost laps. Explicit Apply and appearance-changing restores or reconciliations use full-only writes. If either fails, preserve the previous committed save and withhold backup of the failed change. Keep a visible retry state for unsaved progress. Ghost laps remain subject to the lite fallback.

**Release tests.** Generate full snapshots with seeded ghost laps and synthetic `char2` records, including multibyte text in safe extension data. Include the mirror, ownership metadata, and any pending entry in the measured storage cost. Exercise Apply, appearance-changing restore, and gameplay autosave separately at the exact legacy capacity, one byte below the full candidate requirement, and the exact full candidate requirement. Failed full writes must preserve the previous save, ghost laps, generation, lite timer, baseline, and pending-upload state. Exact-fit full writes retain the ghost data and appearance. At the lite boundary, verify that the gameplay autosave keeps progress and the committed appearance, drops ghost laps, and warns. Exercise the inclusive 2,048-byte appearance limit and the cloud cap at 899,999 and 900,000 UTF-8 bytes separately.

**Quota details still to settle.** Verify temporary mirror overhead and cleanup, behavior on a pre-existing lite save, retry and storage-recovery UI, and when confirmed local changes can resume backup. Measure actual browser quota and eviction behavior in addition to deterministic boundary fixtures. Define a recovery path for storage denial or eviction. Ghost laps from an earlier lite write remain unavailable.

## Firebase rules and staged release

Proposed rules work keeps non-anonymous owner-only access, validates the optional protection fields and new-revision proof, and keeps protection in force on updates to protected documents. Retain intentional owner deletion, the exclusive UTF-8 size cap, sequential revision, server timestamp, and summary allowlist. Demonstrate compatibility and account isolation with the emulator. Production Firebase rules, data changes, and service deployment require the owner's separate approval.

1. Ship and verify the protective reader, writer, ownership, and reload/recovery paths with Apply and protected cloud publishing disabled. Use emulator and test accounts for the failure matrix.
2. Keep Apply off for every player, including the pilot, until Claude Code's in-world player runtime renders the chosen look. Verify it in the world after leaving the fitting room and after reload on the agreed devices. Enable an approved pilot only after that gate and both release blockers pass. Confirm local apply/restore and save/reload behavior, preview fallback, and stalled or denied backup behavior.
3. Promote after the pilot passes. Keep the protective reader and write gate in the rollback release. If release behavior is wrong, disable editing and new appearance publishing first. Preserve protected local appearance and cloud snapshots, keep a compatible read or fallback path, and leave the older writers blocked from overwriting protected cloud documents. Use a corrective release for recovery.

## Multiplayer and decisions to agree before code

5B leaves a validated, resolved local appearance and a stable distinction between stored and renderable IDs. Multiplayer continues through its existing appearance behavior. A later multiplayer proposal defines the peer payload and version control, disconnect and cross-version fallback, trust boundaries, interest and asset loading, and device budgets. Keep account identifiers, cloud revision markers, progress, and full saves out of any future avatar payload.

| Decision | Agreement needed |
| --- | --- |
| Apply/Reset behavior, legacy exit, lite gameplay autosave and intentional owner deletion | Owner approved on 8 December 2026. Apply and appearance-changing restores stay full-only. |
| Asset IDs, catalogue compatibility and palette IDs | Claude Code and Codex review the current contract. Any ID change needs the owner's agreement. |
| `save.char2` schema, local mirror protocol, and cloud protocol fields | The appearance-only mirror direction is approved. Owner approval of its appearance revision, recovery rule, and tests precedes implementation. Codex and Claude Code review compatibility. The plan keeps v1. |
| Avatar refresh inputs and future multiplayer avatar payloads | Claude Code and Codex agree on the local runtime contract. Owner review precedes a new wire format. |
| Representation, seating, foot contact, and rendering budgets | Claude Code measures and reviews the world integration. Any budget or validation threshold change goes to the owner with measurements. |
| Firebase changes and rollback | Owner approval for the design and separate production approval. Codex verifies persistence and account isolation. |

The implementation PR should include tests for the Wardrobe actions, durable commits, avatar-load ordering, quota boundaries, mixed-version attempts, reconciliation conflicts, account transitions, and the rollback path. This planning PR changes documentation only.
