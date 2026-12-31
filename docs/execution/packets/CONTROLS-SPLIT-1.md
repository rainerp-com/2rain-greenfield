# CONTROLS-SPLIT-1 — a landing of up to 1,024 changed controls runs them all

Status: BUILT
CI tier: pull request
Branch `packet/CONTROLS-SPLIT-1` from main at batch 301. Workflow, its script and its tests: no program, migration or dependency. **RULE ZERO:** no page, block or engine is touched. Changes `.github/`, so it is read before it lands.

## What was wrong
After batch 301 main selected 645 controls and ran **none** (run 52950071506): GitHub takes 256 jobs in one matrix, there were two, and the selection stopped. Batch 303 would meet the same.

## What changed
- `evidence.yml` and `main-evidence.yml` deal the names to four matrices, `control` to `control-d`. 16 jobs run at once together, as before (four of 4, not two of 8). The steps of all four are the same, word for word; a test holds it.
- The last job still compares what ran with what was selected, now over four parts. 1,025 names are refused as 513 were.
- An older commit named in a dispatch brings its own script, which knows two parts: the other two are then empty and skipped.
- No new permission: both workflows only read.

## Gates
- `evidence-on-demand` and `main-push`: every name once for 1, 2, 5, 512, 645 and 1,024 names; 1,025 refused; the tally red for a missing job, a red, a stop, a left-out matrix, a name in none and a name twice.
- The 13 controls that stand on these files still find their text once.

## Left
- Not seen on GitHub with more than 512 names: the first landing that has them shows it. The 645 of batch 301 are with the desk, in two halves.

## Test it yourself
Actions, "Evidence on demand", Run workflow on this branch, mode `controls`, five names: jobs stand under four matrices, and "Every selected control ran" says `5 selected controls ran and succeeded (2 + 1 + 1 + 1)`.
