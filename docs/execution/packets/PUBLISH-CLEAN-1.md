# PUBLISH-CLEAN-1 keeps trial records out of the company's work

Status: READY FOR JOIN
CI tier: pull request
- A version is tried before it goes live. Its trial records belong to a separate environment of the same tenant. They stay out of the company's lists, forms, searches and reports throughout the check.
- If the check stops midway, startup archives its leftovers before serving requests. The staff worker also checks every 30 seconds. Saving a draft may report that publishing is under way during cleanup, which can take about a minute.
- An older program could leave a trial record inside the company. If somebody subsequently changed it, the record stays and the program reports it once per run.
- No new login, permission, table, background schedule or choice opens for a user. This check is internal to the platform and works across record types.

**Branch.** `packet/PUBLISH-CLEAN-1` includes `packet/BATCH-308` at `f9fe040764`. Critical paths include `release-verification-service.ts` and migration `0513_trial_places.sql`, numbered 0522 in batch 310. See `docs/design-notes/PUBLISH-CLEAN.md`.

## Decisions
- `unfinishedChecks` reads change documents for releases that never went live. The first pass reads all relevant documents, later passes scan from five minutes before the last clean pass. Previous measurements over 251,250 documents were 114 ms and 3 ms respectively.
- `archiveUnfinishedCheck` uses the candidate release so it can clean up a type still unknown to the live release. It checks proof before each archive. Each write is audited and committed separately.
- `clearUnfinishedChecks` takes the release scope lock. A busy worker tries again on the next pass. It reports a failure and retries after 30 seconds to 30 minutes. Startup and the worker can continue after a failure.
- `trialPlaceFor` uses `platform.trial_environment` to create or find the trial environment. Only the installer can call it. It synchronizes the verification identity's rights, including revocations.
- A unique key, foreign key and check on `environments.trial_of` keep the pair in one tenant. Four triggers use `north_star_internal.trial_place_kept`. A trial environment has no active release pointer. Every other environment still requires one.
- Workflow, calendar and staff lookups omit trial environments. Programs for workflows run in the company because they create no record. The unused federation service was removed.
- Both admission paths run the scenarios in the trial environment. The company's proof names the trial proof and binds the same version and result. A retry after the first proof reuses it. The staff worker checks its witness against the digest.
- Cleanup looks in both environments for leftovers from older versions. `ownLeftoverRecordIds` looks in the company alone because `assertNoLiveRows` concerns the company's records.
- The prior comparison recorded the same 278 and 781 results and the same 50 and 60 functions for two designs in both environments. The combined check took 40.7 seconds in the trial environment and 40.4 seconds in the company, plus one or two seconds to prepare the trial release.

## Evidence and review
- Independent reviews accepted the first slice at `02bf16ff5b` and the second at `43a9a7e2ae`. The latter covers the correction to the interrupted-check fixtures. Its requested updates to the design, generated lists and database snapshot are in `8633e3597c`.
- Earlier local checks passed for both type checks, lint, formatting, generated files, `trial-place`, `trial-place-refusals`, `staff-review-recovery`, `erasing-columns` and `company-set-up-check`. Numbering, staff requests, party runtime and unfinished checks passed before BATCH-308.
- The trial-place tests simulate three interruptions and a concurrent reader on 79 pages. They also cover changes to permissions, refused archives, failure of a database guard, schema upgrades and leftovers in the company.
- Run 53104084151 at `1c9cbbf7a9` reported a stale schema snapshot in `migrations` and `module-storage-transition`. The two failed assertions in `composed-application-verification` looked in the company for trial probes.
- At `8db717112a`, the test uses the trial ID from the validated admission for the archived probes. It requires one live default in the company, zero matching archived probes there, and the original required references and unset optional fields in the trial place. The test repair received an independent code review.
- Prior controls exposed missed startup cleanup, an interrupted running check, visible trials, rights left in place and an unrelated worker proof. The mutations were restored.
- A startup with thousands of leftovers, the full suites and a post-repair preflight remain unmeasured on this branch. An earlier preflight reported five failures while files were changing.
- At `8db717112a` lint and formatting passed and all 10,430 controls named live text. The record check resolved 31 paths and four symbols, with an existing duplicate `BILLING-RULES-REDO-1` in the ledger.
- Run 53110091912 passed 57 PostgreSQL cases in six files. These include all three previously failing files, `trial-place`, `trial-place-refusals` and `company-set-up-check`.
- Run 53110096144 reproduced the declared failures and restored passing tests for all six outstanding controls covering overlapping scans, the worker pass, mismatched results, live leftovers, older programs and interrupted company setup.
- At the join run the combined build, type checks, migrations and module storage transitions against the final schema snapshot.

## Follow-up
- Three functions that depend on a live pointer were checked. The reservation guard would need another comparison if verification begins making bookings. No such scenario currently runs.
- Module size and unmatched-link checks still see the complete tables, including trials. A schema change may skip earlier trials only where a missing value reads correctly.

## Test it yourself
1. In a test company, approve a Customize change. Search and refresh a list of items in another window while approval runs. No trial item should appear.
2. Approve another change, stop the program after about ten seconds and restart it. Check for `UNFINISHED_CHECK_CLEARED` and a count. No trial item should appear in the list.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "PUBLISH-CLEAN-1", "base": "f9fe04076414c3181b801e630d21e736edab7d90", "head": "8db717112a12d0fba197f2d3f3471b425733caed",
 "changedPaths": [
  ".github/workflows/ci.yml", "apps/api/src/staff-identity.ts", "db/migrations/0513_trial_places.sql", "db/schema.snapshot.json", "package.json", "packages/postgres-provider/src/composed-application-runtime.ts",
  "packages/postgres-provider/src/customization-service.ts", "packages/postgres-provider/src/release-repository.ts", "packages/postgres-provider/src/release-verification-service.ts", "packages/postgres-provider/src/trial-environment.ts", "packages/postgres-provider/src/verification-leftovers.ts", "scripts/run-matrix.sh",
  "test/architecture/expected-red-live-target.test.ts", "test/evidence/PUBLISH-CLEAN-1.expected-red.json", "test/evidence/PUBLISH-SPEED-3-CLEANUP.expected-red.json", "test/fixtures/g2/catalog/runtime-harness.ts", "test/fixtures/g2/location/runtime-harness.ts", "test/fixtures/g2/party/runtime-harness.ts",
  "test/helpers/before-trial-places.ts", "test/helpers/composed-application-suite.ts", "test/helpers/verification-kill-child.ts", "test/helpers/verification-retry.ts", "test/postgres/company-set-up-check.test.ts", "test/postgres/composed-application-verification.test.ts",
  "test/postgres/document-numbering.test.ts", "test/postgres/own-numbering-automation.test.ts", "test/postgres/releases.test.ts", "test/postgres/staff-review-recovery.test.ts", "test/postgres/staff-review-requests.test.ts", "test/postgres/trial-place-refusals.test.ts",
  "test/postgres/trial-place.test.ts"
 ],
 "symbols": [
  {"path": "packages/postgres-provider/src/verification-leftovers.ts", "name": "unfinishedChecks"},
  {"path": "packages/postgres-provider/src/trial-environment.ts", "name": "trialPlaceFor"},
  {"path": "test/helpers/composed-application-suite.ts", "name": "assertConstrainedDomainVerificationCompleted"},
  {"path": "test/helpers/composed-application-suite.ts", "name": "assertVerificationFieldOriginCreates"}
 ]}
```
