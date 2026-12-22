# CONTROLS-MAIN-1: older expected-red controls prove again what they claim

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending
Base `packet/BATCH-252` `0cf8313d3`. Tests and evidence only: no product file, migration, permission or grant changed. No product fault found.

## What was wrong, what changed, what was measured
1. `bank-reopen-permission`: the extra test ("a deposit voided after its month was reconciled") reopens March as a person who
   holds only the reopen permission. The mutation asks for the reconcile permission, so that person is refused
   (`ledger.unavailable`). A true break of the same claim: declared. 2 killed.
2. `described-apply-dispatch` and 3. `described-repairable-authority`: the tests make one row per change kind. New kinds bring
   new rows, and each new row breaks for the declared reason (applied by the wrong kind; repairable flag inverted). Declared for
   `declarePermissionByName` (red on main) and `declareLabourCost` (new on this base, not in the main run). 6 and 7 killed.
4. `parent-relation-only-header-branch`: the extra test expects the refusal about totals of lines. Under the mutation a linked
   record is taken for the header, so the refusal about header reads answers first. A true break: declared. 5 killed. The change
   is still refused there, for the wrong reason; the test's own sentence ("was admitted") says more than happened.
5. `builder-review-interruption` (the survivor). STORAGE-RETIRE-2 review F2 (`0a6de6a5a`) moved the clean-up of an interrupted
   review from `#retireGeneration` into SQL (`platform.staff_review_generation_released`, now in 0223). The control still
   mutated the old statement, which since then serves platform upgrades only. The protection was never missing, only its witness.
   - It now removes the worker's call of that function. The named test reads the stored generations: the interrupted one is not
     EXPIRED. 1 killed. `builder-pending-interrupted` already held the function's own UPDATE.
   - The old statement had a gap of its own: nothing tested an upgrade whose staging is cut before its own clean-up runs. New
     scene in `staff-approver-raise.test.ts` and new control `upgrade-cut-storage-retired`. RESULT_UPGRADE
6. The three reds on AI-NEW-RECORD-1 do not fail on this base. That run (`b76ae8660`) held the manifests from before
   `edb8596e0` (CONTROLS-249-REPAIR), which declared the two extra kills and made the offered-again control remove both guards.
   Nothing changed here; that branch gets the fix when it is joined. Run on this base: RESULT_SIX
7. `linked-move-atomic` proved only that a denial is raised. Renamed `linked-move-denial-raises` with an honest claim, and:
   - `linked-move-own-transaction` (new, as designed): the linked move runs as its own command and commits first. M-T17 dies on
     its stored-state sentence, "the visit moved although the delivery rolled back". 1 killed.
   - `linked-move-refusal-swallowed`, as designed, was measured and dropped. The confirm fails and neither record moves, so the
     stored states agree and only the error's name differs: the product fails safe, as the review expected.
   - `linked-move-refusal-kept-half` replaces it: the refusal is swallowed and the first move's database role and action are put
     back, so the first move can finish. New test M-T18 compares both stored records. RESULT_HALF

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
GATES

## Controls for the orchestrator to run
`bank-reopen-permission`, `described-apply-dispatch`, `described-repairable-authority`, `parent-relation-only-header-branch`,
`builder-review-interruption`, `upgrade-cut-storage-retired`, `linked-move-denial-raises`, `linked-move-own-transaction`,
`linked-move-refusal-kept-half`.

## Test it yourself
- `bash scripts/check-expected-red.sh --run described-apply-dispatch` (under a minute, no database) ends with `6 killed` and
  `expected-red: OK`.
- With PostgreSQL: `bash scripts/check-expected-red.sh --run linked-move-own-transaction` (about 6 minutes) ends with `1 killed`.

## Decisions
- Two controls beyond the brief: the upgrade gap (5) and the replacement in (7). Each tests a stored state.
- The interrupted upgrade is simulated: a test trigger refuses the clean-up, as if the process had died. No process is killed.

## Not verified, and follow-ups
- Nothing ran on GitHub. The other older controls were not run again on this base.
- A new change kind makes 2 and 3 undeclared again each time. The scaffold could add the kills itself.
- `linked-approval-atomic` (LINKED-STEP-MOVE-2) should be renamed by its own lane, as its review says.
