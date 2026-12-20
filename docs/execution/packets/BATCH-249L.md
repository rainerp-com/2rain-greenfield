# BATCH-249L — batch 249's landing branch

Status: BUILT (landing branch; full CI is this pull request's)
CI tier: pending full
Branch `packet/BATCH-249L` from `origin/packet/BATCH-249` (`12dfe062d`, its integrator's tree). Added here: main (`445dcc0cf`, batch 248 landed), BATCH-249C's last commits (`2d6d7bc79`), and CI-SPEED-4 (`07608230b`) as one merge commit.

## What the batch carries
PUBLISH-RETRY-1, BATCH-249A (HOLD-EDIT and what it joins), BATCH-249B (TASKS-SURVIVE-3), BATCH-249C (POSTING-RULES-3, INTERCOMPANY-REVERSAL-ASSET-1), CI-SPEED-4. Each has its own record and its own independent review; the integrator's record is `BATCH-249.md`.

## The join of CI-SPEED-4
- Its side in the three conflicting hunks, then `regen-shared`: batch 249's six new unit files were placed by the generator (79, 81 and 81 files), PostgreSQL shards 163-170 are back in the root `test` command.
- Review item M1: `unit-part-file-doubled` is anchored at the head of part 3's list, which never moves; run red and restored on this tree.

## Checks on this tree (laptop)
Typecheck 0 errors; expected-red validate OK (4673 entries, 416 manifests); `regen-shared --check` current; shards packed (170); `git diff --check` clean; test union: 407 PostgreSQL files and 917 top-level names, none missing, none doubled; unit-parts, hygiene and reachability tests 44/44.

## Not verified before the pull request
The three-part unit matrix has never run on GitHub. The integrator's remaining PostgreSQL files were still running when this branch was cut; the full run covers every one of them.
