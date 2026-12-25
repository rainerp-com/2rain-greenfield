# BATCH-249L — batch 249's landing branch

Status: BUILT (landing branch; full CI is this pull request's)
CI tier: full https://github.com/arpabove/arp/actions/runs/50675249833
Branch `packet/BATCH-249L` from `origin/packet/BATCH-249` (`12dfe062d`, its integrator's tree). Added here: main (`445dcc0cf`, batch 248 landed), BATCH-249C's last commits (`2d6d7bc79`), and CI-SPEED-4 (`07608230b`) as one merge commit.

## What the batch carries
PUBLISH-RETRY-1, BATCH-249A (HOLD-EDIT and what it joins), BATCH-249B (TASKS-SURVIVE-3), BATCH-249C (POSTING-RULES-3, INTERCOMPANY-REVERSAL-ASSET-1), CI-SPEED-4. Each has its own record and its own independent review; the integrator's record is `BATCH-249.md` when its lane has written it.

## The join of CI-SPEED-4
- Its side in the three conflicting hunks, then `regen-shared`: batch 249's six new unit files were placed by the generator (79, 81 and 81 files), PostgreSQL shards 163-170 are back in the root `test` command.
- Review item M1: `unit-part-file-doubled` is anchored at the head of part 3's list, which never moves; run red and restored on this tree.

## Checks on this tree (laptop)
Typecheck 0 errors; expected-red validate OK (4673 entries, 416 manifests); `regen-shared --check` current; shards packed (170); `git diff --check` clean; test union: 407 PostgreSQL files and 917 top-level names, none missing, none doubled; unit-parts, hygiene and reachability tests 44/44.

## Not verified before the pull request
The three-part unit matrix has never run on GitHub. The integrator's remaining PostgreSQL files were still running when this branch was cut; the full run covers every one of them.

## First full PR run (50639313586, the run cited above): 201 jobs green, three red; reachability and the gate red by them
- `PostgreSQL commercial workflows`: page work ceilings exceeded (Confirm 362 statements of 302), by the Task journal of TASKS-SURVIVE. Fixed by BATCH-249D; no ceiling is raised.
- `Browser runner`: `OPERATION_REVIEW_EXPIRED` was not accounted for in the message census. Declared with its PostgreSQL driver.
- `Operations browser runner`: a refused payment kept its Task "running" for two minutes and blocked a new one on the same invoice. A product fault, fixed by BATCH-249E.

## Second full PR run (50675249833, the run cited above): 206 jobs green, 0 red
On `eac667b46`: the three fixes above, BATCH-249F (249E's refused-payment fault with review R1 fixed) and BATCH-249G ("task: confirm" 19 transactions of 21, 260 statements of 302; no ceiling raised).

## Added after that run
- Review G1 (BATCH-249G): the signed-in staff servers' pools (ERP, drafting, contact reader, identity) get the same error listener as the composed runtime's, so a database connection that ends never ends them; worker, verifier and installer pools stay as they were (a worker holding a lock may rightly stop). `tasks-survive-staff` gains the subtest "a database connection that ends, idle or busy, never ends a staff ERP process; the next page loads" (9/9 locally, nothing left running); control `b249l-staff-erp-survives-a-terminated-backend`, red and restored locally. The line-fill door ends the invocation's shared read like the other three doors. The listener lives in its own module, `@north-star/postgres-provider/pool-client-errors` (it imports only `pg`); the composed runtime re-exports it. Importing it from the composed runtime pulled `local-demo-actor` into the pilot and redded `pilot-identity-boundary` on GitHub (run 50684359425).
- Retired-generation contention retries until a 60-second deadline instead of 5 tries (main controls run 50636529094 found the restored suite red there); control `retired-collision-never-accepted` red and restored locally.
- The final records of BATCH-249D, -249E, -249F and -249G. The pull request's own full run on this head is the one that lands it.
