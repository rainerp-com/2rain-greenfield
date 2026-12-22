# BATCH-248A — staff approval packet (r2 fixes) with HARDEN-1 and STORAGE-RETIRE-1 on batch 247

Status: BUILT (lane gates green except two PostgreSQL suites already red on the batch tip; full CI rides the orchestrator batch)
CI tier: full https://github.com/arpabove/arp/actions/runs/50626026152
Branch `packet/BATCH-248A` from `origin/claude/batch-247` (`cac1fd58e`). Tier: Critical (approvals, grants, migrations, materializer). No workflow dispatched, no PR. Stops: none.

## Merges (one merge commit each, by meaning)
1. STAFF-APPROVAL-MERGE-1 at `5bb986ed5` (`80c88b14c`); its later commits merged as they landed (`7d5fecbbd` writer classification, `cf8b59c44` the R4 mapping narrowed, `78c70bf61` its r2 record). Part 1 of this brief (r2 R1-R4) is that packet's record.
2. HARDEN-1 at `67c0fd38d` (`ed282f6ac`), with B1, M1 and M2.
3. STORAGE-RETIRE-1 at `dbb09d3b3` (`02faa8f70`).

| What | In the packet | Here |
| --- | --- | --- |
| `staff_review_requests`, `staff_approver_raise` | 0204, 0205 | 0207, 0208 (`renumber-migrations --base origin/claude/batch-247`; 30 control entries moved path only) |
| staff-review-requests, -approver-raise, -review-recovery, -storage-refusal | shards 156-159 | 165-168 (ci.yml, run-matrix.sh, package.json, producers, test-lock-observability) |
| module-storage-retired-generation | shard 135 | 135 |
| `CLASSIFIED` / tables | 1410 / 308 on the batch | 1432 / 310 (regen-shared) |
No reader rung added. `package.json` has no doubled key (checked by parse). `db/schema.snapshot.json`: the textual merge equals a local regeneration except the known order of the two `attest_booking_approval` overloads (CI's order kept).

## Hand-merged functions
- `#draft` (customization-service): STAFF's split kept; BATCH-247A's `let parsed`, `memberNamed`, the "a sharing report sent with a change" refusal and the reuse resolution sit before `#admitChange` (never inside it: the worker re-admits stored changes that carry their report). `#admitChange` carries the five `memberWhere` spreads. `oversizedChange`, the compile's three trailing arguments, `pinnedTooLarge`, `withReuseReport` merged as text.
- `withStoredSharingReport` (new, exported): the one binding of a stored sharing report, called by `#approveOrStage`, `reviewChange` and the worker's `#prepareRequest`. Unit test in `upgrade-staging-retry`.
- `staffReviewNotReproducible` (new): the worker's NOT_REPRODUCIBLE catch no longer swallows PUBLISH-SPEED-3-CLEANUP's leftover codes (`VERIFICATION_PROBE_RECORDS_LEFT_LIVE`, `VERIFICATION_PROBE_RECORD_UNREADABLE`); every other integrity error stays NOT_REPRODUCIBLE (the packet's recorded decision). Unit test. Decision: narrowed by excluding the leftover family, not by listing evidence codes, so a failing verification still reads "not reproducible".
- `#executeForPersist` / `#persistEvidence` (release-verification-service): `beforePersist` (the worker's witness) runs inside the returned persisting step, so only after the probe cleanup succeeded; existing evidence returns before it. PUBLISH-SPEED-3-CLEANUP's `publish-speed-3-evidence-after-cleanup` re-pointed to that step (same mutation).
- `runStaffWorkerPass` (staff-decisions): HARDEN-1's body; the staging catch carries `detail` beside the fixed sentence.
- `workerLogDetail` moved to `packages/postgres-provider/src/worker-log-detail.ts` (text unchanged; staff-decisions re-exports it); the provider's worker log lines (orphan not retired, request failed, storage login, not reproducible, staging failure reason) and staff-main's connection and LISTEN lines use it. `worker-log-keeps-prefixed-password` follows the file.
- `staffFieldPreview` banner list: one `StaffBannerNotice` union of HARDEN-1's named give-ups, waits, staging refusals and request lines; component-registry kept both filters and `const named = entry.attempt` verbatim.
- `staff-signin.md`: one paragraph merged word by word (HARDEN-1's account paragraph plus STAFF's installer and staging sentences).
- `staff-storage-refusal` step 3: STORAGE_REFUSED became PREPARED; the different field and the raced field drafted again now both go live (the inert column reused).

## Owed fixes
- HARDEN-1 B1: `give-up-for-verified-attempt` now spans the verified clause and the swapped refusal and kills on attempt K (swapped, unverified): "a give-up was written for an attempt whose switch committed". The verified attempt's assertion accepts either refusal name.
- HARDEN-1 M1: `STAFF_SERVICES_NO_WORKER …` on stderr at start without a worker; the doc; Customize's approved-request sentence ("nothing goes live while no staff worker runs"). Unit test.
- HARDEN-1 M2: an internet-facing service refuses to start while `~/.pgpass` or `~/.pg_service.conf` exists in the account's home, naming the file (the shared-account acceptance still accepts). Unit test.
- STORAGE-RETIRE-1: storage reviews stay off by default. The Customize guard "An interrupted review needs recovery" no longer exists on this tree (STAFF-DRAFTS-1 replaced it with the worker retiring an interrupted review's storage before it claims; the upgrade orphan retirement is already scoped to the same candidate): nothing to narrow.
- Found on the batch tip and fixed: `test/unit/publish-set-review.test.ts:338` omitted the required `submission` argument (type error).

## Gates (lane, sandbox PostgreSQL 16, Node 22.23.5; the 22.22.2 pin not installed)
- typecheck (tsc, 5120 MB) exit 0 and eslint clean on all 57 changed `.ts`/`.mjs` files, at `78c70bf61`'s code; prettier clean on every changed file; `regen-shared --check` current; `expected-red validate` OK (4501 entries, 396 manifests); `package.json` parsed with no doubled key.
- Unit (changed files): `surface-runtime-contract`, `linear-text`, `publish-set-review`, `staff-activation-failure-text`, `staff-services`, `upgrade-staging-retry`: 123/123.
- `test/architecture/**` (whole directory, sandbox) at `90736c8d1`: 387/396. The 9 failures all fail the same way on the batch tip `cac1fd58e` or come from the sandbox: 2 in `module-press-law` (`fixed-asset-review.ts` domain import, `receiving-section.ts`), `test-reachability` "CI assigns each executed-file artifact", 3 in `dependency-boundaries` and 1 in `repository-hygiene` (the fake docker), 2 `test-lock-observability` lease tests (root can write the unwritable lease). `record-creation-writers` failed at the first run (`02faa8f70`; the staff packet's preparation writer was unclassified) and passes since the packet classified it.
- PostgreSQL at the merged code (sandbox, up to five suites at once on four cores): staff-storage-refusal 2/2 (454 s), staff-owner-activation-recovery 1/1 (436 s; header says 350 s, so the estimate is low), staff-review-requests 1/1 (360 s), staff-approver-raise 1/1 (419 s), staff-review-recovery 1/1 (447 s), staff-second-approver 1/1 (322 s), application-grants 4/4, verification-cleanup-order 2/2, shared-record-type 1/1, publish-set 1/1, staff-field-preview 5/5 (977 s), staff-guided-refund-review 2/2 (731 s).
- Red, not from these merges: **staff-owner-activation** 0/1 and **staff-supplier-confirm-negatives** 0/1. Both verify a supplier bill-and-payment design, and the probe cleanup fails: here in the worker (`MODULE_ARCHIVE_RESTRICTED: record has active dependent records`), on the batch tip `cac1fd58e` at Send for review (403) and "cleanup archived 1651 of the 1640 records verification created". Both pass on the staff branch alone. This is batch 247's verification cleanup; it needs an owner there.
- module-storage-retired-generation 3/4: step 3 (five concurrent prepares) gets one `MIGRATION_LOCK_TIMEOUT` under load; it also fails 2 of 3 runs on STORAGE-RETIRE-1's own tip in this sandbox, so it is a timing-sensitive test, not a merge defect.
- Controls re-pointed here, red as declared and restored: `give-up-for-verified-attempt` (rebuilt, B1), `publish-speed-3-evidence-after-cleanup`, `worker-log-keeps-prefixed-password` (file moved): 3/3. STAFF-APPROVAL-MERGE-1's 15 plus the two corrected ones: 17/17 at `5bb986ed5` (its record).

## To run on GitHub
- Shards 165-168 and 135, the PostgreSQL files above, `test/architecture/**`, unit core.
- Controls not run here: the 30 entries the renumbering moved path only (OWNER-SEAT-2 2, OWNER-SEAT-3 6, ROLE-PUBLISH-SIGNED-1 4, STAFF-APPROVAL-MERGE-1 5, STAFF-DRAFTS-1 5, BUILDER-REVIEW-1 4, BUILDER-PENDING-1 1, X42-S0 1, X42-S2 2); the STAFF-APPROVAL-MERGE-1 ones ran at 5bb986ed5 before the rename.

## Not proven
- Full CI and Node 22.22.2; browser suites (none run), including the ~30 on the staff drafting fixture, whose constructor changed (a `storageReviews` option, a fixture-only `offerWithheldReviews` switch).
- The 30 renumbered control entries (path only) after the rename; HARDEN-1's other 11 and STORAGE-RETIRE-1's 4 controls on the merged tree.
- `test/postgres/fresh-tenant-full-replay-schema.snapshot.json` (not regenerated; neither side changed it, but two migrations were added); `check:schema` ran only as a regeneration diff.
- The ERP and worker processes started for real (`staff services`, the new stderr line), and the `~/.pgpass` refusal outside the unit test.
- The supplier design cleanup defect above is reported, not diagnosed.

## Test it yourself
1. Sandbox PostgreSQL as in the brief, then `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/staff-storage-refusal.test.ts` (about 6 min): a sign-out during staging leaves a column, and a different field still goes live; with storage reviews off, a new field shows why it is not offered for review, and an old press reads the same sentence.
2. `node --import tsx --test test/unit/staff-services.test.ts`: no worker listed says nothing goes live; a `~/.pgpass` beside the ERP refuses, naming the file.
3. `… test/postgres/module-storage-retired-generation.test.ts` (about 1 min): abandoned storage no longer blocks the next change.
