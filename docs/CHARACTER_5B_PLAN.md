# Milestone 5B character persistence plan

Proposed for owner approval. Implementation starts after [Milestone 4](https://github.com/joyeechuah/Port-Meridien/pull/192) merges and the owner approves this plan. The catalogue is final after 3B (#184), the look pass (#188), and the foundation slot colours (#191). This plan extends the [5A persistence contract](CHARACTER_PERSISTENCE.md) and its release blockers.

## Apply, Reset, and the first-drive Wardrobe

- Keep the existing first-drive entry. The wardrobe stages a detached draft, with a saved v1 appearance as its starting point when one exists. A legacy-only save can preview its deterministic legacy recipe without acquiring a `char2` record until the player applies.
- **Apply** validates the complete v1 candidate against the latest owned snapshot. The same snapshot retains gameplay progress, ghost laps, and `save.outfit`. Commit through the full-only 5A writer contract. Update the in-memory appearance and generation only after the full write succeeds. An identical applied draft needs no write and schedules no backup.
- **Reset** stages the current legacy outfit's foundation defaults, using the approved recipe for that outfit. The player can inspect the result, Apply it, or close and discard it. A Reset becomes a published default only through a successful Apply. Keep the supported `char2` record as the explicit result so a reset can reconcile across devices. A future format that this client cannot edit stays available for a compatible client.
- Keep the three legacy outfits for unopened wardrobes, legacy-only saves, and fallback rendering. Once an appearance is applied, the room can continue into the game using it. The existing Wear outfit action remains the legacy path for saves without an applied appearance. For an applied save, the exit preserves both appearance fields. Confirm this transition and the Reset recipe with the owner before implementation.
- Keep render fallbacks separate from the draft's stored IDs. Changing one slot preserves untouched valid IDs, safe extension fields, and retained colours, even if this build cannot render them. A newer opaque record uses the legacy look and blocks Apply and Reset on this client. Loading, closing, or showing a fallback never saves it.

## Local commit and avatar refresh

Use `buildChar2Candidate` and the `commitChar2Appearance` full-only contract as the basis. Before a commit, recheck the draft's owner, active tab, current save generation, and account-restore state. Build from the latest snapshot within that operation. Report a blocked or failed write in the room and retain the draft for retry. Leave the previous bytes, generation, lite timer, live avatar, and backup queue intact. Sign-out and owner changes invalidate open drafts and any pending refresh.

After a durable Apply or accepted restore, pass the resolved appearance to a fresh player instance through the shared appearance builder. Swap it at a safe transition after the instance is ready and still belongs to the same player and save generation. Discard and dispose stale loads. If the required assets fail, show the existing fallback and keep the chosen appearance for a later render retry. Refresh is scoped to the local player. World activation requires the renderer-owner review below, including the measured seating offset and walking and running foot contact noted in the [handover](CHARACTER_HANDOVER.md).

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

- **Local proposal.** Use a versioned canonical snapshot namespace for protected saves. A single full-only commit writes the new authoritative snapshot, under a key old clients never write, and leaves the previous legacy snapshot available for recovery. The payload keeps the existing `save.char2` v1 shape. On restart, a valid, owned protected snapshot takes precedence. Subsequent writes to the legacy key cannot replace its appearance. Conflicting legacy gameplay progress goes through an explicit recovery choice. A damaged protected snapshot prompts recovery, so a silent fallback to old bytes cannot masquerade as a Reset. Retain the existing cross-tab guard for protected writers and test transitions and rollback. This storage policy and its quota cost require owner agreement.
- **Cloud proposal.** Add a protection marker and writer-revision proof outside the `save` string on protected documents. Enter protected mode in the same transaction that first publishes the appearance. Rules for a protected update must require the marker to remain and the proof to bind to the *new* sequential revision. The old full-document writer omits these fields. An update that retains a stale proof still fails. A protected restore with a missing or structurally invalid appearance must preserve the local protected pair or surface a recovery decision. Valid opaque records follow the reconciliation table. The proof distinguishes the shipped legacy write paths. Rules do not validate nested JSON or turn a client-supplied marker into an authentication mechanism.
- **Deletion.** Existing rules let the signed-in owner delete directly. Protected documents need an explicit, owner-authorised deletion path that legacy clients cannot invoke accidentally. The proposed rule denies direct client deletes for protected documents and leaves unprotected ownership behavior intact. Before enabling protection, agree on the deliberate deletion experience and vetted privileged implementation, including confirmation and the existing privacy expectations.

**Release tests.** Use two tabs and an emulator-backed two-device test with the actual 5B, 5A, and pre-5A write shapes. After the old writer reads the current revision, attempt a whole replacement, a partial update carrying the stale proof, and a legacy deletion. The cloud document, appearance, and revision must survive all three. Exercise the supported deletion path separately for the signed-in owner, and deny other owners and anonymous clients. Test a legacy local autosave and restore against the new namespace during sign-out, recovery, and rollback. Confirm the protected pair survives and no account can adopt another account's appearance implicitly.

### 2. Verify exact quota boundaries and settle the ghost policy

5A already observed the ordinary lite writer strip ghosts sooner after adding a synthetic appearance. The existing lite fallback still drops ghost laps. The proposed 5B policy is a full-only write for explicit appearance Apply, all restores or reconciliations that would write a protected appearance, and autosaves of a protected snapshot. On failure, keep the last durable snapshot and unsaved progress in memory with a visible retry state. Suppress a cloud upload of that undurable candidate. Legacy-only saves retain their existing policy. Confirm this change to autosaves and the low-storage experience with the owner.

**Release tests.** Generate full snapshots with seeded ghost laps and synthetic `char2` records, including multibyte text in safe extension data. At the exact legacy capacity, at one byte below the protected candidate requirement, and at the exact candidate requirement, exercise Apply, restore, and the protected autosave branch separately. Include existing keys and both snapshots in migration tests when the chosen storage policy keeps both. Failed writes must leave the original disk bytes, ghost laps, generation, lite timer, baseline, and pending-upload state intact. Exact-fit writes must retain the full ghost data and appearance. Exercise the inclusive 2,048-byte appearance limit and the cloud cap at 899,999 and 900,000 UTF-8 bytes separately. Confirm the existing legacy-only lite test remains meaningful.

**Quota policy still to settle.** Approve the protected storage holder, duplicate legacy-copy retention and eventual removal, behavior on a pre-existing lite save, handling of a full restore while old and candidate snapshots coexist, retry and storage-recovery UI, and when confirmed local changes can resume backup. Measure actual browser quota and eviction behavior in addition to deterministic boundary fixtures. Define a deliberate recovery path for storage denial or eviction. Ghost laps cannot be recovered from an earlier lite write that already removed them.

## Firebase rules and staged release

Proposed rules work keeps non-anonymous owner-only access, validates the optional protection fields and new-revision proof, makes protection sticky, and restricts protected direct client deletes. Retain the exclusive UTF-8 size cap, sequential revision, server timestamp, and summary allowlist. Agree on deliberate protected deletion, any privileged service, and its approval and audit trail before activating protection. Demonstrate compatibility and account isolation with the emulator. Production Firebase rules, data changes, and service deployment require the owner's separate approval.

1. Ship and verify the protective reader, writer, ownership, and reload/recovery paths with Apply and protected cloud publishing disabled. Use emulator and test accounts for the failure matrix.
2. Enable for an approved pilot only after both blockers pass and the owner, persistence reviewer, and character runtime owner agree on their contracts. Confirm local apply/restore and save/reload behavior, preview fallback, world rendering on the agreed devices, and stalled or denied backup behavior.
3. Promote after the pilot passes. Keep the protective reader and write gate present in the rollback release. If release behavior is wrong, disable editing and new appearance publishing first. Preserve existing protected local and cloud snapshots, keep a compatible read or fallback path, and leave the older writers blocked on protected cloud documents. Use a corrective release for recovery. Never redeploy a legacy ruleset that lets an older writer replace or delete protected data.

## Multiplayer and decisions to agree before code

5B leaves a validated, resolved local appearance and a stable distinction between stored and renderable IDs. Multiplayer continues through its existing appearance behavior. A later multiplayer proposal defines the peer payload and version control, disconnect and cross-version fallback, trust boundaries, interest and asset loading, and device budgets. Keep account identifiers, cloud revision markers, progress, and full saves out of any future avatar payload.

| Decision | Agreement needed |
| --- | --- |
| Apply/Reset behavior, legacy exit, local protection and low-storage policy | Owner and Codex before implementation. |
| Asset IDs, catalogue compatibility and palette IDs | Claude Code and Codex review the current contract. Any ID change needs the owner's agreement. |
| `save.char2` schema, protected local namespace, and cloud protocol fields | Owner, Codex, and Claude Code agree on compatibility. The plan starts from v1. |
| Avatar refresh inputs and future multiplayer avatar payloads | Claude Code and Codex agree on the local runtime contract. Owner review precedes a new wire format. |
| Representation, seating, foot contact, and rendering budgets | Claude Code measures and reviews the world integration. Any budget or validation threshold change goes to the owner with measurements. |
| Firebase changes and rollback | Owner approval for the design and separate production approval. Codex verifies persistence and account isolation. |

The implementation PR should include tests for the Wardrobe actions, durable commits, avatar-load ordering, quota boundaries, mixed-version attempts, reconciliation conflicts, account transitions, and the rollback path. This planning PR changes documentation only.
