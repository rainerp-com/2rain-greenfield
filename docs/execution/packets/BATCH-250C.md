# BATCH-250C — STORAGE-RETIRE-2 joins batch 249; failed staff go-lives settle themselves; storage reviews stay off by default

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Critical paths touched: `module-storage-materializer.ts`, `db/migrations/0215` (renumbered), `0216` (new). No grant added or widened. Stops: none.

## Start (what exists, what is missing, the slice)
- Exists: STORAGE-RETIRE-2 `4dcb3e015` (accepted) accounts refused, lapsed and withdrawn storage; review J1-J3, blocking item 3, items 5-9 open.
- Missing: a lock timeout before `convergeInertTable`'s `LOCK TABLE`; a busy storage lock read as STORAGE_REFUSED ("rename it"); in-flight (non-root, past preparation) generations not guarding convergence; an approved review whose go-live failed for good leaving the company ANOTHER_REVIEW_PENDING until an operator; a released request reading open 23 h.
- Slice: one materializer guard set and one worker settle step inside the existing release pass; no new change kind, no AI path, no grant.
- Follow-ups (listed below): operator-free healing of a go-live that tightened a live table; FIELD-ID-CHOICE; in-place revision of a refused record type on the staff path.

## Claims
1. Join: STORAGE-RETIRE-2 merged in one commit; its migration is 0215 (after BATCH-249's 0214); its four controls and record-claim re-pointed by `renumber-migrations`; conflicts take BATCH-249's side; staff-signin no longer reads as permission. Merged BATCH-249 `ee31a7a89` again before the final push.
2. J1: `convergeInertTable` sets the search-key rebuild's 5 s `lock_timeout` before `LOCK TABLE`; a busy table ends the preparation with 55P03 (a worker WAIT).
3. J2: MIGRATION_LOCK_TIMEOUT is a WAIT: the claim is given back, no attempt spent, never STORAGE_REFUSED.
4. J3 traced: a staff review cannot go live again on the same generation (one approval per staff preparation, 0163; a terminal outcome ends every storage step, 0033). An upgrade preparation can be approved again, so the guard is built: tables of any company's non-root, never-live generation in IN_ATTEMPT/RECONCILING/READY_TO_SWAP (or expired after an attempt that tightened) are never converged over and their options never abandoned.
5. Item 3 settled by the worker, no operator: in its existing release pass (`staff_review_generations_to_release` / `_released`, 0216) a staff review whose approval the worker never runs again (terminal or consumed outcome, recorded give-up, expired approval, or moved fence) with no swap receipt, no swap in history and not the live pointer has its generation set EXPIRED. EXPIRED can never swap (readiness needs READY_TO_SWAP; `loadGeneration` refuses it) and is no root (0216 reader clause). When: the first worker pass after the give-up, expiry or terminal outcome. By whom: the staff worker. Storage: accounted when its attempt ran only generated columns (search key, folded); otherwise named and unaccounted (an operator; see follow-up 1). Nothing is dropped.
6. Item 6: releasing a lapsed review no longer resets `updated_at`; it stays closed.
7. R1/R4 (item 5): the choice-option half of F1 has a test and control. Staff-path record type revised after a lapse: the worker's admission probes write into the prepared tables, so they held rows and are never converged; the same label is now refused at once with the plain next step (before: a raw 42703 at a column GRANT, retried, finally INTERNAL), and another label goes live.
8. Item 5a documented: a worker that is down stops every review step (`staff-signin.md`).
9. Item 7/8: one log line `MODULE_STORAGE_ABANDONED_CHANGES_HIGH` past 200 abandoned changes (about 1.8 s warm per check); cache warming outside the lock not done (not small: the lock defines the snapshot).
10. Item 9, by reading: no owner path in the staff deployment moves the pointer back. `rollback`/`recover('revert')` exist only on the Customize screen mounted for LOCAL_DEMO identity (`composition-root.ts:347`) and the operator CLI (`customize-cli.ts:121`); the pilot ERP mounts neither.

## Decisions
- Snapshots from a C.UTF-8 cluster: on en_US.UTF-8 (glibc 2.39) `check:schema` fails on the unchanged base (overload order of `attest_booking_approval`); C.UTF-8 passes on the base, so that is the proof cluster. Both snapshots regenerated; the replay snapshot is byte-identical.
- A failed attempt that ran a step other than `addColumn` is never accounted: accepting a tightening would let a later go-live pass the catalog check while saves are refused.
- Settle is staff-review only: an upgrade preparation admits another approval.
- 0216 is provisional; integration renumbers.
- `staff-review-lapse-race` C: the forged held approval now carries the live fence (it copied A's pre-swap fence, which the worker never runs and now settles); its assertion is unchanged and its control re-run red.
- Typecheck red on the first BATCH-249 head (`posting-rule-customize-form.test.ts:221`) was fixed here; BATCH-249 then landed the same fix, so the file is not in this diff.

## Controls (test/evidence/BATCH-250C.expected-red.json, 10/10 red and restored)
convergence-lock-bounded -> 2; busy-storage-lock-waits -> 3; in-flight-tables-never-converged -> 4; tightened-attempt-never-accounted, settle-failed-go-live, settle-only-dead-approvals, settled-go-live-no-root -> 5; released-request-stays-closed -> 6; unsettled-options-not-abandoned, not-converged-refuses-plainly -> 7. Re-pointed at 0216 and re-run: STORAGE-RETIRE-2 lapsed/withdrawn/lapse-waits, BUILDER-PENDING-1 builder-pending-interrupted.

## Gates (sandbox, Node 22.22.2)
- typecheck (tsc, 5120 MB) exit 0 at the head; `pnpm lint` exit 0; `pnpm format` exit 0 (`f60a488cc`) and touched files clean at the head; `regen-shared --check` current; `pack-postgres-shards --check` exit 0; `expected-red validate` OK (4692 entries, 417 manifests); `git diff --check origin/main HEAD` clean; `check:schema` PASS (216 migrations, C.UTF-8; PASS on the unchanged base first).
- test:architecture 386/399. The 13 reds: 12 are the sandbox's (fake docker: harness-kill and leak sweeps, matrix locks and leases, the ADR-0011 enumeration), the same 12 red on base `ee31a7a89` (dependency-boundaries 8, repository-hygiene 1, tenant-completeness 1, test-lock-observability 2); the 13th (expected-red-live-target: four controls on a replaced definition) is fixed, 13/13. The leak-victim fixture hung on both trees and was killed by hand on both.
- test:unit: compile-perf 5/5, core 2785/2785, walkthroughs 477/479 (one 90 s isolated-compile limit under parallel load; `logistics-discovery` alone 89/89). test:compiler 235 pass, 0 fail (1 skipped). test:integration 465 pass, 0 fail (2 skipped).
- PostgreSQL, each file whole on the head (two at a time): module-storage-transition 25/25, -retired-generation 4/4, -retired-cost-first-party 1/1, -revise-after-refusal 8/8, -in-flight-guard 4/4 (new); staff-review-recovery 1/1, staff-settle-failed-go-live 1/1 (new), staff-revise-after-lapse 1/1, staff-review-lapse-race 1/1, staff-storage-refusal 2/2, staff-approver-raise 1/1, staff-field-preview 5/5, staff-review-requests 1/1, staff-second-approver 1/1, staff-supplier-confirm-negatives 1/1, from-blank-sale 1/1, from-blank-purchase 1/1, staff-books-start 2/2, staff-sole-owner-approval 2/2, docgen-bill 20/20. Before the fixes the merged tree ran the first 15 of those green.
- Controls re-run on the join: STORAGE-RETIRE-2 13/13, STORAGE-RETIRE-1 4/4, BUILDER-PENDING-1 builder-pending-interrupted 1/1.

## Not verified
Full CI. Hosted runners dispatched: none. Snapshots come from a C.UTF-8 cluster, not CI's en_US one (see Decisions); CI's check:schema confirms them. A coordinator that died leaving no outcome and no give-up keeps the company waiting until the worker's retry limit gives the attempt up. Choice-field writers other than the interpreter: by reading only.

## Ready to switch on by default: no, because
1. A go-live that tightened or rewrote a live table inside its attempt and then failed is settled (not pending) but its leftovers stay unaccounted, so every company's storage change is refused, naming it, until an operator acts.
2. The same label with another type is still refused (FIELD-ID-CHOICE).
3. A refused record type cannot be revised under the same label on the staff path (claim 7); the sentence says so, but it surprises.
4. Full CI on the joined tree has not run.
The flip, when those close: `apps/api/src/staff-main.ts:475` default `'no-storage'` -> `'on'` (and the comment at 469-474); `docs/operations/staff-signin.md:31` "`no-storage` (the default)" -> "`on` (the default)" and drop the "Keep `no-storage`" sentence; `test/postgres/staff-storage-refusal.test.ts` part 4 and its second test (lines 46, 369-443: the default screen shows `STAFF_STORAGE_REVIEWS_OFF`) assert the explicit `no-storage` setting instead of the default; `test/helpers/staff-browser-fixture.ts:267` comment.

## Test it yourself
PostgreSQL as in the brief (`PATH=/tmp/fakebin:$PATH`), then:
- `node --import tsx --test test/postgres/staff-settle-failed-go-live.test.ts` (about 5 min): an approved review whose approval expired, and one whose go-live was given up after its storage ran, each stop blocking the company's next storage review with no operator step, and the next review goes live; a busy storage lock waits without spending an attempt; a lapsed review stays closed.
- `node --import tsx --test test/postgres/module-storage-in-flight-guard.test.ts` (about 30 s): a busy table ends a preparation within the timeout; a failed go-live's tables are never converged over; another company's staged option is not abandoned; a failed go-live that tightened a live table is named.

## Filed
1. Heal a failed go-live that tightened a live table without an operator. 2. FIELD-ID-CHOICE for record types too. 3. Converge a refused record type on the staff path (admission probes make it non-empty).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BATCH-250C","base":"ee31a7a89a3084f67d7a8043fb519ccb07095910","head":"9c40cf6fe8d5fdc41a49343102d3284736625fe2","changedPaths":[".github/workflows/ci.yml","db/migrations/0215_storage_ever_active_releases.sql","db/migrations/0216_staff_settle_failed_go_live.sql","db/schema.snapshot.json","docs/decisions/ADR-0011-compiled-module-storage-transitions.md","docs/execution/packets/STORAGE-RETIRE-2.md","docs/operations/staff-signin.md","package.json","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/module-storage-materializer.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BATCH-250C.expected-red.json","test/evidence/BUILDER-PENDING-1.expected-red.json","test/evidence/STORAGE-RETIRE-1.expected-red.json","test/evidence/STORAGE-RETIRE-2.expected-red.json","test/helpers/module-storage-gateway-write.ts","test/helpers/module-storage-retire-harness.ts","test/helpers/reachability-producers.ts","test/postgres/docgen-bill.test.ts","test/postgres/module-storage-in-flight-guard.test.ts","test/postgres/module-storage-retired-cost-first-party.test.ts","test/postgres/module-storage-retired-generation.test.ts","test/postgres/module-storage-revise-after-refusal.test.ts","test/postgres/module-storage-transition.test.ts","test/postgres/staff-books-start.test.ts","test/postgres/staff-review-lapse-race.test.ts","test/postgres/staff-revise-after-lapse.test.ts","test/postgres/staff-settle-failed-go-live.test.ts","test/postgres/staff-sole-owner-approval.test.ts","test/unit/retired-plan-cache.test.ts"],"symbols":[]}
```
