# BATCH-250C — STORAGE-RETIRE-2 joins batch 249; failed staff go-lives settle themselves; storage reviews stay off by default

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Critical paths touched: `module-storage-materializer.ts`, `db/migrations/0219` (the only new migration; provisional number). No grant added or widened. Stops: none.

## Start (what exists, what is missing, the slice)
- Exists: STORAGE-RETIRE-2 `4dcb3e015` (accepted) accounts refused, lapsed and withdrawn storage; review J1-J3, blocking item 3, items 5-9 open.
- Missing: a lock timeout before `convergeInertTable`'s `LOCK TABLE`; a busy storage lock read as STORAGE_REFUSED; in-flight generations not guarding convergence; an approved review whose go-live failed for good leaving the company ANOTHER_REVIEW_PENDING until an operator; a released request reading open 23 h.
- Slice: one materializer guard set and one worker settle step inside the existing release pass; no new change kind, no AI path, no grant.

## Claims
1. Join: STORAGE-RETIRE-2 merged in one commit; its migration is 0218 on BATCH-250; its four controls and record-claim re-pointed by `renumber-migrations`; conflicts take BATCH-249's side. Merged BATCH-249 `ee31a7a89` again before the final push.
2. J1: `convergeInertTable` sets the search-key rebuild's 5 s `lock_timeout` before `LOCK TABLE`; a busy table ends the preparation with 55P03 (a worker WAIT).
3. J2: MIGRATION_LOCK_TIMEOUT is a WAIT on the review path and (fix round 1) on the go-live path: no attempt spent, never STORAGE_REFUSED, never given up by lock contention alone.
4. J3: a staff review cannot go live again on the same generation (0163, 0033). An upgrade preparation can be approved again, so tables of any company's non-root, never-live generation in IN_ATTEMPT/RECONCILING/READY_TO_SWAP (or expired after an attempt that changed stored tables) are never converged over and their options never abandoned.
5. Item 3, no operator: in its release pass (`staff_review_generations_to_release` / `_released`, 0219) the worker sets EXPIRED the generation of a staff review whose approval it never runs again (terminal or consumed outcome, give-up, expired approval, moved fence) with no swap receipt, no SWAPPED/AMBIGUOUS outcome or history, not the live pointer. EXPIRED never swaps and is no root (0216 reader clause). Its storage is accounted when no generation of its release ran an in-attempt step other than `addColumn` or committed a backfill batch, and (round 2) no other retired release explains what it left; otherwise named and unaccounted (an operator; follow-up 1). Nothing is dropped.
6. Item 6: releasing a lapsed review no longer resets `updated_at`.
7. R1/R4: an option an unsettled plan admits is never abandoned; on the staff path a refused record type whose tables held the admission probes is refused at once with the plain next step (before: a raw 42703, retried, finally INTERNAL).
8. Items 5a, 7/8, 9 as before: a down worker stops every review step (`staff-signin.md`); `MODULE_STORAGE_ABANDONED_CHANGES_HIGH` past 200; no owner path in the staff deployment moves the pointer back.

## Fix round 1 (review `ct11-state/reviews/BATCH-250C.md`, REVISE on 2d741e863)
- S1 fixed for a sibling generation (a sibling release: round 2 D1). `attempted` is decided per target release (any generation of it). Test: a sibling generation, never attempted, beside a failed choice-field go-live (materializer) and the same on the staff path (pass cut after staging, staged again, approved, given up; next review STORAGE_REFUSED naming it).
- S2 fixed: a committed backfill checkpoint of any generation of the release counts (read per company: the table is scope-bound). Test: a backfill cut after its first batch.
- S3 fixed with round 2 D3: settle takes the pointer FOR SHARE first.
- S4 fixed: while any in-flight plan cannot be read, no option is abandoned (its fallback names only created tables, never the altered live ones).
- S5 fixed with round 2 D2: settling writes a give-up row with why (approval lapsed / go-live ended / another change went live first).
- S6 fixed: both settle functions compare `t`,`e` with the session scope (`IS DISTINCT FROM` in plpgsql, so an unset scope answers nothing). Same SECURITY DEFINER, `search_path`, no GRANT/REVOKE change. `staff-review-lapse-race` now calls the release step in its own scope.
- J2 fixed (go-live half). Section 3: controls for a switched attempt (a SWAPPED outcome with no receipt) and distinct kills for settle and no-root; a review that went live is asserted READY_TO_SWAP and unreleased at the end. 2.3-2.7 are announced, not fixed: listed under "no" below.

## Fix round 2 (REVISE on a1466dbed; joined BATCH-250 `d853d63ed` first, f175df208)
- D1: decided by object. `loadFailedAttemptObjects` collects, for every never-live non-root release of every company, the exact names its attempt applied (not `addColumn`) plus every backfilled column; no retired plan explains one unless an accounted root claims it, on both paths and beside an unreadable plan. Tests (a)-(e).
- D2: a closed change is shown for 7 days whatever went live since, marked from the row's own sentence; the author's line reads "Approved, but it did not go live: <reason>" (`NOT_LIVE`: the list stops waiting), read from the give-up row, so `staff_review_request_status` is unchanged; the page says what works (draft again with a difference, or after the application changed). No re-send path.
- D3: the switch reads its generation again after the pointer lock; not READY_TO_SWAP takes DEFINITIVE_BLOCKING_FAILURE. D4: 5 s `lock_timeout` in the settle. D5: a design naming a column that holds a failed go-live's backfilled default (own company, not live) is refused INERT_STORAGE_CONFLICT.
- Section 3: 0219 comment corrected (a step is not waited for); unreadable-plan pass-over excludes D1's names; an ALTERED leftover now gets the plain sentence; words tested on the served page and the banner; while any in-flight plan is unreadable no choice field can drop an abandoned option anywhere (loud, safe); `loadInFlightTables` cost still unmeasured, and D1 adds two reads per company with a go-live (filed 6); record brought up to date.
- `settle-waits-for-switch` red after 65 minutes on the laptop: no hole in the settle found. By reading, the test's owner session is never refreshed and ends after 30 idle minutes, so a run that slow is refused for that reason; D3 was a real but separate hole.
- `sibling-generation-never-accounts`: D1 alone now also holds the check, so its test additionally asserts the plain column is unaccounted.

## Decisions
- Snapshot regenerated on an en_US.UTF-8 cluster (the pinned image's default), as the brief required.
- A failed attempt that changed stored tables is never accounted: accepting a tightening would let a later go-live pass the catalog check while saves are refused.
- Settle is staff-review only: an upgrade preparation admits another approval. 0219 is provisional; integration renumbers.
- `staff-review-lapse-race` C: the forged held approval carries the live fence (the worker settles one it never runs); its assertion is unchanged.

## Controls (test/evidence/BATCH-250C.expected-red.json, 24 entries; every one red and restored in this lane)
convergence-lock-bounded -> 2; busy-storage-lock-waits, busy-storage-lock-go-live-waits -> 3; in-flight-tables-never-converged, unreadable-in-flight-keeps-options -> 4; tightened-attempt-never-accounted, sibling-generation-never-accounts, cut-backfill-never-accounted, settle-failed-go-live, settle-only-dead-approvals, settled-go-live-no-root, settle-never-a-switched-attempt, settle-waits-for-switch, settle-tells-the-owner, settle-list-own-company, settle-own-company -> 5; released-request-stays-closed -> 6; unsettled-options-not-abandoned, not-converged-refuses-plainly -> 7. Round 2: failed-attempt-objects-never-explained -> D1; closed-change-shown-behind-the-fence -> D2; settled-storage-never-switches -> D3; settle-pointer-wait-bounded -> D4; failed-backfill-values-never-reused -> D5. Re-pointed at 0219 and red here: STORAGE-RETIRE-2 lapsed/withdrawn/lapse-waits, BUILDER-PENDING-1 builder-pending-interrupted; also STORAGE-RETIRE-2 unreadable-plan-refuses-only-itself.
`in-flight-tables-never-converged`: confirmed, the extra kill (S4) comes from the mutation itself (it removes the only read that notices an unreadable in-flight plan); declared with its real text. `tightened-attempt-` and `cut-backfill-never-accounted` declare the round 2 tests they also turn red.

## Gates (sandbox PostgreSQL 16, en_US.UTF-8, Node 22.22.2; all on the joined, fixed tree)
- PostgreSQL, tests passed: module-storage-in-flight-guard 15, -transition 25, -revise-after-refusal 8, -retired-generation 4, -retired-cost-first-party 1; field-id-choice-shared 3; write-fence-swap 1; staff-closed-go-live-notice 1 (new), staff-settle-failed-go-live 1, -review-lapse-race 1, -revise-after-lapse 1, -storage-refusal 2, -review-recovery 1, -review-requests 1, -field-preview 5, -label-key-review 1, -owner-activation 1, -owner-activation-recovery 1, -second-approver 1, staff-same-label-other-type 1. release-activation 13 of 15: subtest 13 and so its parent need `docker pause`, red the same way before this round.
- staff-owner-activation-recovery first came out RED here (by reading, since round 1's settle step; round 1 never ran it): it forges a stale approval, runs the worker and takes the forgery back, but the worker now closes such an approval for good. Its forgery also marks the storage released while it lasts; no assertion changed.
- expected-red-live-target and test:architecture 395 of 401: the 6 red ones need `docker ps` (4) or an unwritable folder (2; the sandbox runs as root). test:compiler 235 of 236 (1 skipped), web test:contracts 87, test:unit 3361 (core 951+873+1052, walkthroughs 480, compile-perf 5), review-request-list-browser 1.
- tsc exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `pack-postgres-shards --check` no moves; `expected-red validate` OK (4819 entries, 432 manifests); `check:schema` PASS (219 migrations).

## Not verified
BATCH-250 moved to `fd8e749ff` (four test files) after the one allowed re-merge: not merged; a scratch merge is clean and the guard, revise-after-refusal and cost files pass on it. `test:integration` as a whole, `test:performance`, `test:agent`, the other PostgreSQL files and full CI were not run. Subtest 13 of `release-activation` (it needs `docker pause`) cannot run in the sandbox. A coordinator that died leaving no outcome and no give-up keeps the company waiting until the worker's retry limit gives the attempt up. Choice-field writers other than the interpreter: by reading only.

## Ready to switch on by default: no, because
1. A go-live that changed stored tables inside its attempt and then failed is settled but stays unaccounted: every company's storage change is refused, naming it, until an operator acts (round 2: no other release hides it any more).
2. A failed platform UPGRADE go-live left IN_ATTEMPT/RECONCILING/READY_TO_SWAP keeps every staff storage review of that company at ANOTHER_REVIEW_PENDING until an operator acts (0207's predicate; settle is staff-review only), and the screen does not say "approve the upgrade again" (review 2.2).
3. Another company's failed go-live keeps its table names in flight for good, so that label reads "still being prepared for review" and never clears (2.4); while any in-flight plan is unreadable, no choice field anywhere can drop an abandoned option.
4. Every ALTER in a preparation other than the convergence still waits for its table lock without limit under the one storage lock (2.5).
5. Cost not measured: no code moves a generation to SWAPPED, so every past go-live stays READY_TO_SWAP and `loadInFlightTables` reads them all on every check, under the storage lock (2.7).
6. The same label with another type is still refused (FIELD-ID-CHOICE); a refused record type cannot be revised under the same label on the staff path (claim 7).
7. One gateway test per choice-field writer kind (the earlier review's item 9) is missing. An approved change that was closed cannot be sent again unchanged (the page says so).
8. Full CI on the joined tree has not run; nothing here was run in full CI.
The flip, when those close: `apps/api/src/staff-main.ts:475` default `'no-storage'` -> `'on'` (and the comment at 469-474, which still says STORAGE-RETIRE-1); `docs/operations/staff-signin.md:31` "`no-storage` (the default)" -> "`on` (the default)" and drop the "Keep `no-storage`" sentence; `test/postgres/staff-storage-refusal.test.ts` part 4 and its second test assert the explicit `no-storage` setting instead of the default; `test/helpers/staff-browser-fixture.ts:267` comment.

## Test it yourself
PostgreSQL via Docker, then:
- `node --import tsx --test test/postgres/staff-settle-failed-go-live.test.ts` (about 10-20 min): lapsed and given-up approvals stop blocking storage reviews with no operator step and are shown as not gone live; a busy storage lock waits without spending an attempt (review and go-live); a switched attempt and a live review are never settled; another company's scope changes nothing; a cut-and-restaged choice field that failed after its storage ran refuses the next review, naming it.
- `node --import tsx --test test/postgres/module-storage-in-flight-guard.test.ts` (about 90 s): J1, J3, R1, S1, S2, S4, D1, D5 and the tightened-attempt naming.
- `node --import tsx --test test/postgres/staff-closed-go-live-notice.test.ts` (about 6 min): the owner's page says why a closed change did not go live and how to try again; a settled go-live never switches.

## Filed
1. Heal a failed go-live that tightened a live table without an operator. 2. FIELD-ID-CHOICE for record types too. 3. Converge a refused record type on the staff path. 4. Settle failed upgrade go-lives (or say "approve the upgrade again"). 5. Bound every preparation ALTER's lock wait (2.5). 6. Measure or filter past go-lives in `loadInFlightTables` (2.7).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BATCH-250C","base":"684cb5e83026d14433ebb4bacc98bbf54234e729","head":"15ba5f3bc2e2946f039ff971f042330a1873ff05","changedPaths":[".github/workflows/ci.yml","apps/api/src/staff-decisions.ts","apps/web/src/component-registry.ts","apps/web/src/surface-runtime.ts","apps/web/test/surface-runtime-contract.test.ts","db/migrations/0219_staff_settle_failed_go_live.sql","db/schema.snapshot.json","docs/execution/packets/BATCH-250C.md","docs/operations/staff-signin.md","package.json","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/module-storage-materializer.ts","packages/postgres-provider/src/release-activation-service.ts","packages/postgres-provider/src/staff-field-preview.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/evidence/BATCH-250C.expected-red.json","test/evidence/BUILDER-PENDING-1.expected-red.json","test/evidence/STORAGE-RETIRE-2.expected-red.json","test/helpers/module-storage-retire-harness.ts","test/postgres/field-id-choice-shared.test.ts","test/postgres/module-storage-in-flight-guard.test.ts","test/postgres/owner-clicks-sale.test.ts","test/postgres/staff-books-start.test.ts","test/postgres/staff-closed-go-live-notice.test.ts","test/postgres/staff-owner-activation-recovery.test.ts","test/postgres/staff-review-lapse-race.test.ts","test/postgres/staff-revise-after-lapse.test.ts","test/postgres/staff-settle-failed-go-live.test.ts","test/postgres/staff-sole-owner-approval.test.ts"],"symbols":[]}
```
