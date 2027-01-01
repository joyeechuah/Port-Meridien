# Release the Firestore save rules

**Owner only, after approval.** This release publishes [firestore.rules](../firestore.rules) to Cloud Firestore for **Save my progress**. It covers the wardrobe and Life 2 writer checks together. The Pages workflow does not publish rules. Keep protected publishing, Wardrobe Apply and new Life 2 writes off throughout. Each needs a separate go-ahead.

**Done on 29 December 2026.** The owner published the rules, then checked a backup from one browser and its restore in another.

## What this release allows

Publishing the rules changes nothing in the game by itself. It lets these features be switched on later, each in its own pull request:

| Feature (switch) | What it waits for |
| --- | --- |
| Gym workouts (`LIFE2_GYM`) | Nothing. It saves no new data, so it was released on its own (29 December 2026) |
| Boatyard and Lifeguard (`LIFE2_CAREERS`) | This release, checked in two browsers. Both are done, so the jobs were released on 29 December 2026 |
| Hygiene (`LIFE2_HYGIENE`) | This release, which is done. Released on 2 January 2027. It changes within minutes of play, so it makes nearly every save a guarded one |
| Bathroom and fitness pieces (`LIFE2_PIECES`), rooms (`LIFE2_ROOMS`) | This release, and the decision on protecting furniture from older builds ([#267](https://github.com/joyeechuah/Port-Meridien/pull/267)). If that decision adds guard fields of its own, it needs a second rules release |
| Wardrobe Apply (`WARD_APPLY`) | This release, protected publishing (`CL_PROTECTED_PUBLISH`) and the 5B checks in the [roadmap](../ROADMAP.md) |

**The rules go first.** With the rules from before this work, one shift at a new job makes the account refuse every later backup, credits included (see "What was checked locally").

## Before publishing

1. Open the [Firebase console](https://console.firebase.google.com/) with the owner account. Select the existing game project. Compare the **Project ID** in Project settings → General with `FIREBASE_CONFIG.projectId` in [js/screens.js](../js/screens.js). [CLOUD_SETUP.md](../CLOUD_SETUP.md) uses `port-meridien` as an example. The checked-in client uses **`port-meridien-cc723`**.
2. Open **Firestore Database → (default) → Rules**. This is the database used by `app.firestore()` for `saves/{uid}`. Stop if either identifier differs or the database is missing. Do not create a project or database.
3. **Back up the published rules first.** Open the current published version, check for anyone else's unpublished edits, then copy the entire published text into a private plain-text file named with the project, database and date. Record the release time/version. Reopen the file and compare it with the console, including the first and last lines. Keep it available through the rollout. This file backs up access policy only.
4. Compare the backup with the approved candidate. Stop for review with Claude Code if you see unrelated live changes, a draft in progress, a different game build or new rule changes since testing. Check **Usage** for room under the quotas below. Confirm there are no protected writers already active and agree on the rollback window.
5. Leave **Realtime Database** alone. [database.rules.json](../database.rules.json) governs Play together rooms. Neither guard changed that file or uses those rooms. No Realtime Database release, Auth setting, index or data migration is required.

## Publish

1. Open the [reviewed file at bcfbc8b](https://github.com/joyeechuah/Port-Meridien/blob/bcfbc8b2b377cf8d62289679499a88978d320d53/firestore.rules). It is still the same as the file on `main` (checked at `07ae610`, 29 December 2026). Use **Copy raw file**. The first line declares version 2. Check that both `validWriter` and `validLifeWriter` and the final deny rule are present.
2. Recheck the project and database at the top of **Rules**. Replace the editor contents with the whole file. Review the difference against the backup. If validation reports an error, stop and keep the old release. Do not relax a rule to get past an error.
3. Select **Publish** once and confirm if prompted. Record the time and verify the newly published version. Allow up to **one minute** for new queries and listeners and **ten minutes** for active listeners. Use fresh pages for testing. See [Firebase console publishing](https://firebase.google.com/docs/rules/manage-deploy) and [Firestore propagation](https://firebase.google.com/docs/firestore/security/get-started).

## Check in two browsers

Use a dedicated Google test account and two **clean** browser profiles or devices. Never clear a player's storage. Use the [published game](https://joyeechuah.github.io/Port-Meridien/).

1. In A, choose **Save my progress → Sign in with Google**. In the garage, phones may put the button under **Options**. Allow the sign-in popup. Verify the account and first backup.
2. Make a recognizable change, such as earning credits. Note the total and car. Open the cloud panel and choose **Back up now**. Look for **Backed up** and a recent time. Reload A and verify progress remains.
3. In B, sign in with the same account before playing. Let it restore and reload. Compare credits and car with A. Ghost laps stay local. If offered conflicting progress, stop and check the profiles before choosing anything.
4. If A says **Not backed up**, check the panel and B. Refresh both browsers first: a tab opened before 22 December 2026 can queue another backup by itself while the clock runs. A local reload alone cannot prove a cloud write. If a normal backup or restore still fails, keep both copies, record the time and message, pause rollout and use the rollback criteria below.

Only this live check can confirm production Google sign-in, the selected database, propagation and a real second-device restore. Do not create protected saves in production to test the rules.

## Roll back

If ordinary accounts can no longer back up or restore after propagation, stop further releases. Check the target, connectivity and quota first. Keep protected publishing, Wardrobe Apply and the Life 2 switches off. If protected saves might already exist, **pause and consult Claude Code before reverting**. An older policy refuses every backup that carries a proof, so those accounts would stop backing up. Once a Life 2 feature is live, switch the feature off in the game instead: its data stays in the save and backups go on.

During the agreed window, reopen the same project's **Firestore Database → (default) → Rules**. Verify nobody published another change. Replace the entire editor with the verified private backup, compare, **Publish**, allow the same propagation time and repeat the two-browser check. Record the rollback time. This changes access going forward. It neither rewinds saved progress nor recovers overwritten data.

While writes are denied, players may see **Not backed up**, or **CLOUD SAVE: CHECK** in the pause menu. Local play can continue while another device still sees the previous backup. Ask players to keep the original browser data, refresh to the latest version and retry once the policy is confirmed. Avoid choosing a stale copy or clearing storage.

## What was checked locally

The [successful Pages run](https://github.com/joyeechuah/Port-Meridien/actions/runs/50768220236) used `bcfbc8b`. The browser checks use the same client scripts and Firebase JS 10.12.2 with a simulated Google identity and the Firestore emulator. The fixture supplies the SDK locally, permits the emulator connection in the test browser and blocks external requests. It exercises the sign-in controls, `fbAdapter`, server reads and transactions. The real popup and production security policy remain live checks.

| Case | Emulator result |
| --- | --- |
| First backup and current build without proofs | A new owner backup accepts revision 1, then revision 2 with the ordinary five fields. The correct credits and cars return after browser storage is cleared. The phone layout also completes the first write with automatic time. |
| Previously saved progress | An existing pre-guard save remains accessible to its owner. Signed-out, anonymous and different-account access is denied. |
| Cached build against a protected document | The pre-guard client at `6909554` reads revision 2. A subsequent unguarded transaction for either proof gets HTTP 403. The account stays at revision 2 and the local edits remain. |
| A shift at a new job, these rules | With the jobs switched on, a finished Boatyard shift backs up with both Life 2 fields and each later backup advances the proof. A clean device gets the job, its shift and the credits. With the jobs switched off again, the record stays and backups go on. |
| A shift at a new job, earlier rules | The rules at `fb94c3a` refuse that backup and the two tried after it with HTTP 403. The account keeps the save from before the shift, and the game shows **NOT BACKED UP**. Run once by hand on 29 December 2026; the row above runs in CI. |
| Same account, mixed writers | Both devices can save before protection. After one adds either proof or both, full and partial writes that drop, repeat or advance only one required proof fail. A server read after every denial confirms the original fields. Advancing every required proof succeeds. |

**What an old browser can tell the player.** In [the cached client](https://github.com/joyeechuah/Port-Meridien/blob/690955406b3a2eba39a7caf1b414b82120452704/js/screens.js#L1766-L1775), `clUpload` catches rejection. [`clLine` and `clRender`](https://github.com/joyeechuah/Port-Meridien/blob/690955406b3a2eba39a7caf1b414b82120452704/js/screens.js#L1865-L1897) show **NOT BACKED UP** and the SDK message in the panel. The failure is visible, but the detail can be technical. A rules release cannot add an upgrade prompt to cached JavaScript. In the [current client](../js/screens.js), `clReconcile` checks saves before applying them, `clUpload` explains protected progress or a protected look when it blocks an upload, and `clLine` / `clRender` show the failure. Tell affected players to retain local data and update the game before retrying.

The proofs prevent incompatible updates. The signed-in save owner may still delete the document. Rules do not parse the JSON string or authenticate the game version. A writer capable of supplying fresh proofs is responsible for preserving the contents.

## Spark budget

- **Zero extra rule reads.** The rules inspect `resource`, `request.resource` and the signed-in identity. They make no `get`, `exists` or `getAfter` calls to other documents. The [pricing guide](https://firebase.google.com/docs/firestore/pricing) explains dependent reads.
- **One document per account.** A server comparison or restore reads one document. Each successful `clTransaction` reads that same document once and writes it once, proofs included. Budget **2 reads and 1 write** for a typical backup including the comparison. In [js/screens.js](../js/screens.js), `clSync` rereads when `CL.observed` is unknown after a real commit. Add reads for sign-ins, comparisons and [transaction retries](https://firebase.google.com/docs/firestore/manage-data/transactions).
- **Auto time.** The [clock regression](https://github.com/joyeechuah/Port-Meridien/blob/fddd425e23cf94e78423d5f302305f92d9396279/tests/cloud.spec.js#L468) simulates one hour after sign-in with the real backup scheduler and a fake account. Switching from Morning to Auto was the only edit. On `bcfbc8b` the client made **120 writes** and still had a backup pending. With the fix it made **1 write** for the mode change and **0** for automatic ticks. The time still travels with the next real backup. In separate simulations, gaining a credit every minute went from **120 to 60 writes**. Gaining a credit every five seconds stayed at **120 writes**, so the busy-session estimate below still applies. These are simulated client writes, excluding initial sign-in.
- **Daily capacity.** [Free Firestore quotas](https://firebase.google.com/docs/firestore/quotas) are 50,000 reads and 20,000 writes per project per day for one free database, resetting around midnight Pacific. At the nominal `clChanged` 30-second interval, 100 continuously changing player-hours cost about **24,000 reads and 12,000 writes**. Writes reach the limit first at about **167 player-hours** without other traffic. Manual backups, hiding the page and reconnecting can add work. Check actual usage and headroom, including 1 GiB stored and 10 GiB/month outbound. The emulator cannot show live demand.

## Rule language and limits

- `rules_version = '2'` supports [functions and local bindings](https://firebase.google.com/docs/firestore/security/rules-conditions). Three nonrecursive helpers each run one level deep with at most one `let` (limit 10). Two nested match blocks are below 10. The default deny uses the version 2 recursive wildcard.
- The [rules language](https://firebase.google.com/docs/rules/rules-language) documents type tests, comparisons, arithmetic, Boolean operators and the conditional expression. [Map.keys](https://firebase.google.com/docs/reference/rules/rules.Map) and [List.hasAny, hasAll and hasOnly](https://firebase.google.com/docs/reference/rules/rules.List) check field sets. [Request.time](https://firebase.google.com/docs/reference/rules/rules.firestore.Request) matches a server timestamp.
- [String.toUtf8](https://firebase.google.com/docs/reference/rules/rules.String) returns bytes. [Bytes.size](https://firebase.google.com/docs/reference/rules/rules.Bytes) counts those bytes. The emulator accepted 899,999 and denied 900,000 including multibyte text. The fixed metadata leaves room under the 1 MiB document limit.
- [Firestore rule limits](https://firebase.google.com/docs/firestore/quotas) allow 256 KB of source, 250 KB compiled, 1,000 evaluated expressions per request and 10 document access calls per operation (20 total per transaction). This source is 3,172 bytes in Git. Both-proof paths passed emulator evaluation with no dependent reads. Exact production compiled size and expression counts were not measured. Check console validation before publishing.

## Repeat the local checks

[CI](../.github/workflows/test.yml) runs both Node rules suites and the Chromium save-client tests in a separate job using Firebase CLI 16.0.1, Temurin 25.0.5+8.0.LTS and the demo project below. The cached-build check remains manual. To reproduce the job locally, use a disposable checkout with `npm ci`, Playwright Chromium, Java 25 and the [Firebase CLI](https://firebase.google.com/docs/emulator-suite/install_and_configure) installed. The Firestore suite clears the demo database between cases. Do not use a shared emulator or a real project.

In PowerShell from the tested checkout, start fresh emulators. The temporary config keeps both checked-in rule files together.

```powershell
$dir = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
Copy-Item -LiteralPath firestore.rules,database.rules.json -Destination $dir.FullName
$config = Join-Path $dir.FullName 'firebase.json'
'{"firestore":{"rules":"firestore.rules"},"database":{"rules":"database.rules.json"},"emulators":{"ui":{"enabled":false},"firestore":{"host":"127.0.0.1","port":8080},"database":{"host":"127.0.0.1","port":9000}}}' | Set-Content -Encoding ascii $config
firebase emulators:start --config $config --project demo-port-meridien-rules --only 'firestore,database'
```

Wait for both emulators. In a second PowerShell window at the same checkout, run these in order. Stop if any command fails.

```powershell
$env:FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080'
$env:FIREBASE_DATABASE_EMULATOR_HOST = '127.0.0.1:9000'
$env:PORT = '4175'
node --test tests/firestore-rules.emulator.node.cjs tests/database-rules.emulator.node.cjs
npx playwright test tests/firestore-client.emulator.spec.js --project=chromium --workers=1
```

For the cached-client check, leave those same emulators running. Use a fresh directory with no server running on port 4175. Copy **only the browser test** into the historical game. Keep the current rules loaded.

```powershell
$old = New-Item -ItemType Directory -Path (Join-Path $env:TEMP ([guid]::NewGuid().ToString()))
$archive = Join-Path $old.FullName 'game.tar'
git archive --format=tar --output=$archive 690955406b3a2eba39a7caf1b414b82120452704
tar -xf $archive -C $old.FullName
Copy-Item tests/firestore-client.emulator.spec.js (Join-Path $old.FullName 'tests')
Push-Location $old.FullName
try {
  npm ci
  $env:PM_CACHED_BUILD = '6909554'
  npx playwright test tests/firestore-client.emulator.spec.js --project=chromium --workers=1 --grep 'cached build'
} finally {
  Remove-Item Env:PM_CACHED_BUILD -ErrorAction SilentlyContinue
  Pop-Location
}
```

Each cached test expects one rejected Firestore commit. Stop the emulators with Ctrl+C when finished.
