# BATCH-250C — STORAGE-RETIRE-2 joins batch 249; failed staff go-lives settle themselves; storage reviews stay off by default

Status: STOP (round 2 review REVISE, item D1; one control has an undeclared kill; gates listed under "Not run" did not run; a follow-up lane continues here)
CI tier: pending full
Critical paths touched: `module-storage-materializer.ts`, `db/migrations/0215` (renumbered), `0216` (new; fix round 1 edits it in place, it is on no main). No grant added or widened. Stops: none.

## Start (what exists, what is missing, the slice)
- Exists: STORAGE-RETIRE-2 `4dcb3e015` (accepted) accounts refused, lapsed and withdrawn storage; review J1-J3, blocking item 3, items 5-9 open.
- Missing: a lock timeout before `convergeInertTable`'s `LOCK TABLE`; a busy storage lock read as STORAGE_REFUSED; in-flight generations not guarding convergence; an approved review whose go-live failed for good leaving the company ANOTHER_REVIEW_PENDING until an operator; a released request reading open 23 h.
- Slice: one materializer guard set and one worker settle step inside the existing release pass; no new change kind, no AI path, no grant.

## Claims
1. Join: STORAGE-RETIRE-2 merged in one commit; its migration is 0215 (after BATCH-249's 0214); its four controls and record-claim re-pointed by `renumber-migrations`; conflicts take BATCH-249's side. Merged BATCH-249 `ee31a7a89` again before the final push.
2. J1: `convergeInertTable` sets the search-key rebuild's 5 s `lock_timeout` before `LOCK TABLE`; a busy table ends the preparation with 55P03 (a worker WAIT).
3. J2: MIGRATION_LOCK_TIMEOUT is a WAIT on the review path and (fix round 1) on the go-live path: no attempt spent, never STORAGE_REFUSED, never given up by lock contention alone.
4. J3: a staff review cannot go live again on the same generation (0163, 0033). An upgrade preparation can be approved again, so tables of any company's non-root, never-live generation in IN_ATTEMPT/RECONCILING/READY_TO_SWAP (or expired after an attempt that changed stored tables) are never converged over and their options never abandoned.
5. Item 3, no operator: in its release pass (`staff_review_generations_to_release` / `_released`, 0216) the worker sets EXPIRED the generation of a staff review whose approval it never runs again (terminal or consumed outcome, give-up, expired approval, moved fence) with no swap receipt, no SWAPPED/AMBIGUOUS outcome or history, not the live pointer. EXPIRED never swaps and is no root (0216 reader clause). Its storage is accounted when no generation of its release ran an in-attempt step other than `addColumn` or committed a backfill batch; otherwise named and unaccounted (an operator; follow-up 1). Nothing is dropped.
6. Item 6: releasing a lapsed review no longer resets `updated_at`.
7. R1/R4: an option an unsettled plan admits is never abandoned; on the staff path a refused record type whose tables held the admission probes is refused at once with the plain next step (before: a raw 42703, retried, finally INTERNAL).
8. Items 5a, 7/8, 9 as before: a down worker stops every review step (`staff-signin.md`); `MODULE_STORAGE_ABANDONED_CHANGES_HIGH` past 200; no owner path in the staff deployment moves the pointer back.

## Fix round 1 (review `ct11-state/reviews/BATCH-250C.md`, REVISE on 2d741e863)
- S1 fixed for a sibling generation only: another retired RELEASE naming the same field still accounts the leftovers (round 2 D1, open). `attempted` is decided per target release (any generation of it). Test: a sibling generation, never attempted, beside a failed choice-field go-live (materializer) and the same on the staff path (pass cut after staging, staged again, approved, given up; next review STORAGE_REFUSED naming it).
- S2 fixed: a committed backfill checkpoint of any generation of the release counts (read per company: the table is scope-bound). Test: a backfill cut after its first batch.
- S3 partly (round 2 D3, open): settle takes the pointer FOR SHARE first; the 0216 comment corrected. Still open, by reading: `loadAttemptRecord` judges storage readiness before the switch locks the pointer, so a settle that commits between the two is not seen (low).
- S4 fixed: while any in-flight plan cannot be read, no option is abandoned (its fallback names only created tables, never the altered live ones).
- S5 partly (round 2 D2, open): settling writes a give-up row with why (approval lapsed / go-live ended / another change went live first); the drafting screen shows it ("did not go live and will not be retried"). Shown only while the live fence is the approval's, as every give-up; the "another change went live first" row is recorded, not shown.
- S6 fixed: both settle functions compare `t`,`e` with the session scope (`IS DISTINCT FROM` in plpgsql, so an unset scope answers nothing). Same SECURITY DEFINER, `search_path`, no GRANT/REVOKE change. `staff-review-lapse-race` now calls the release step in its own scope.
- J2 fixed (go-live half). Section 3: controls for a switched attempt (a SWAPPED outcome with no receipt) and distinct kills for settle and no-root; a review that went live is asserted READY_TO_SWAP and unreleased at the end. 2.3-2.7 are announced, not fixed: listed under "no" below.

## Decisions
- Snapshot regenerated on an en_US.UTF-8 cluster (the pinned image's default), as the brief required.
- A failed attempt that changed stored tables is never accounted: accepting a tightening would let a later go-live pass the catalog check while saves are refused.
- Settle is staff-review only: an upgrade preparation admits another approval. 0216 is provisional; integration renumbers.
- `staff-review-lapse-race` C: the forged held approval carries the live fence (the worker settles one it never runs); its assertion is unchanged.

## Controls (test/evidence/BATCH-250C.expected-red.json, 19 entries; 18/19 red and restored on GitHub at a1466dbed, run 50906046807)
convergence-lock-bounded -> 2; busy-storage-lock-waits, busy-storage-lock-go-live-waits -> 3; in-flight-tables-never-converged, unreadable-in-flight-keeps-options -> 4; tightened-attempt-never-accounted, sibling-generation-never-accounts, cut-backfill-never-accounted, settle-failed-go-live, settle-only-dead-approvals, settled-go-live-no-root, settle-never-a-switched-attempt, settle-waits-for-switch, settle-tells-the-owner, settle-list-own-company, settle-own-company -> 5; released-request-stays-closed -> 6; unsettled-options-not-abandoned, not-converged-refuses-plainly -> 7. Re-pointed at 0216 earlier: STORAGE-RETIRE-2 lapsed/withdrawn/lapse-waits, BUILDER-PENDING-1 builder-pending-interrupted.

## Gates
GitHub run 50906046807 (a1466dbed): 18 controls passed; `in-flight-tables-never-converged` FAILED: its mutation also stops the S4 test, which the entry does not declare. By reading, it removes the only read that sets the unreadable flag; the failure text is NOT confirmed (GitHub's log does not show it; a scratch-copy run failed in setup), so no kill was added.
- Controls on the laptop. At a1466dbed, red and restored: unreadable-in-flight-keeps-options, tightened-attempt-never-accounted, settle-own-company, settle-list-own-company, STORAGE-RETIRE-2 lapse-waits-for-approval. Before the last test and manifest edits: sibling-generation-never-accounts, cut-backfill-never-accounted, in-flight-tables-never-converged. FAILED: settle-waits-for-switch, whose restored (unmutated) settle test went red after about 65 min on an overloaded laptop; the cause was not captured. It passed on GitHub.
- PostgreSQL: module-storage-in-flight-guard 8/8, module-storage-transition 25/25, staff-review-recovery 1/1, staff-review-lapse-race 1/1, staff-settle-failed-go-live 1/1 (restored runs; one local red, above).
- tsc exit 0 (before the last commit); eslint and prettier clean on touched files; `regen-shared --check` current; `pack-postgres-shards --check` no moves; `expected-red validate` OK (4701 entries, 417 manifests); `check:schema` PASS (216 migrations, en_US.UTF-8).
- Not run after fix round 1: `test/architecture/expected-red-live-target.test.ts`; staff-revise-after-lapse, staff-field-preview, staff-storage-refusal, staff-review-requests, module-storage-retired-generation, -retired-cost-first-party, -revise-after-refusal; test:unit, test:architecture, test:compiler, test:integration; full CI.

## Not verified
The "Not run" list above. A coordinator that died leaving no outcome and no give-up keeps the company waiting until the worker's retry limit gives the attempt up. Choice-field writers other than the interpreter: by reading only. S3's remaining window (a switch that read readiness before the settle and locks the pointer after it) by reading only.

## Ready to switch on by default: no, because
1. A go-live that changed stored tables inside its attempt and then failed is settled but stays unaccounted, so every company's storage change is refused, naming it, until an operator acts ; and when another retired release names the same field it is wrongly accounted instead (round 2 D1).
2. A failed platform UPGRADE go-live left IN_ATTEMPT/RECONCILING/READY_TO_SWAP keeps every staff storage review ANOTHER_REVIEW_PENDING (0207's predicate; settle is staff-review only), and the screen does not say "approve the upgrade again" (review 2.2; not fixed here).
3. Such a failure that altered an existing object refuses everyone without the naming sentence (2.3); another company's keeps its table names in flight for good, so that label reads "still being prepared for review" and never clears (2.4).
4. Every ALTER in a preparation other than the convergence still waits for its table lock without limit under the one storage lock (2.5).
5. Cost not measured: no code moves a generation to SWAPPED, so every past go-live stays READY_TO_SWAP and `loadInFlightTables` reads them all on every check (2.7).
6. The same label with another type is still refused (FIELD-ID-CHOICE); a refused record type cannot be revised under the same label on the staff path (claim 7).
7. One gateway test per choice-field writer kind (the earlier review's item 9) is missing; the settle notice "another change went live first" is recorded but not shown (fence filter).
8. Full CI on the joined tree has not run. The go-live half of J2 is fixed; S1, S3 and S5 are partly open (round 2 D1-D3).
The flip, when those close: `apps/api/src/staff-main.ts:475` default `'no-storage'` -> `'on'` (and the comment at 469-474, which still says STORAGE-RETIRE-1); `docs/operations/staff-signin.md:31` "`no-storage` (the default)" -> "`on` (the default)" and drop the "Keep `no-storage`" sentence; `test/postgres/staff-storage-refusal.test.ts` part 4 and its second test assert the explicit `no-storage` setting instead of the default; `test/helpers/staff-browser-fixture.ts:267` comment.

## Test it yourself
PostgreSQL via Docker, then:
- `node --import tsx --test test/postgres/staff-settle-failed-go-live.test.ts` (about 10-20 min): lapsed and given-up approvals stop blocking storage reviews with no operator step and are shown as not gone live; a busy storage lock waits without spending an attempt (review and go-live); a switched attempt and a live review are never settled; another company's scope changes nothing; a cut-and-restaged choice field that failed after its storage ran refuses the next review, naming it.
- `node --import tsx --test test/postgres/module-storage-in-flight-guard.test.ts` (about 90 s): J1, J3, R1, S1, S2, S4 and the tightened-attempt naming.

## Filed
1. Heal a failed go-live that tightened a live table without an operator. 2. FIELD-ID-CHOICE for record types too. 3. Converge a refused record type on the staff path. 4. Settle failed upgrade go-lives (or say "approve the upgrade again"). 5. Bound every preparation ALTER's lock wait (2.5). 6. Measure or filter past go-lives in `loadInFlightTables` (2.7).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BATCH-250C","base":"ee31a7a89a3084f67d7a8043fb519ccb07095910","head":"a1466dbedad791693f2fce3847b0f7e501d19d49","changedPaths":[".github/workflows/ci.yml","apps/api/src/staff-decisions.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","db/migrations/0215_storage_ever_active_releases.sql","db/migrations/0216_staff_settle_failed_go_live.sql","db/schema.snapshot.json","docs/decisions/ADR-0011-compiled-module-storage-transitions.md","docs/execution/packets/STORAGE-RETIRE-2.md","docs/operations/staff-signin.md","package.json","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/module-storage-materializer.ts","packages/postgres-provider/src/staff-field-preview.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BATCH-250C.expected-red.json","test/evidence/BUILDER-PENDING-1.expected-red.json","test/evidence/STORAGE-RETIRE-1.expected-red.json","test/evidence/STORAGE-RETIRE-2.expected-red.json","test/helpers/module-storage-gateway-write.ts","test/helpers/module-storage-retire-harness.ts","test/helpers/reachability-producers.ts","test/postgres/docgen-bill.test.ts","test/postgres/module-storage-in-flight-guard.test.ts","test/postgres/module-storage-retired-cost-first-party.test.ts","test/postgres/module-storage-retired-generation.test.ts","test/postgres/module-storage-revise-after-refusal.test.ts","test/postgres/module-storage-transition.test.ts","test/postgres/staff-books-start.test.ts","test/postgres/staff-review-lapse-race.test.ts","test/postgres/staff-revise-after-lapse.test.ts","test/postgres/staff-settle-failed-go-live.test.ts","test/postgres/staff-sole-owner-approval.test.ts","test/unit/retired-plan-cache.test.ts"],"symbols":[]}
```
