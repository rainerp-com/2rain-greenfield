Verdict: REVISE
82b47a081376c48197ee49d698c2974fe621a3f2

Read against 9918e64e14, by git alone. Nothing was run by me.

## Must
1. **The control that guards against a left-out control can no longer succeed.** `rf1-control-in-no-matrix` in test/evidence/RUN-FASTER-1.expected-red.json names the test it must break: "up to 512 controls are dealt to two matrices of at most 256, each once; 513 are refused". This commit renames that test (test/architecture/evidence-on-demand.test.ts:738) and leaves the manifest as it was. The runner asks that every named test passes once the code is put back (test/helpers/expected-red.mjs:615), so the control now always ends red. Nobody would be told: the entry is unchanged, so no landing selects it, and the plain check looks only at the source text, which is still there once. The record's "the 13 controls still find their text once" is true and does not cover this.
   **Cure:** put the new test name in that entry, and "four matrices" for "two" in its claim. The entry is then a changed one, so the runs select it; run it once by "Evidence on demand" and write the result in the record.

## Shoulds
1. The run of the branch (52961467465) was still queued when I read, its selection not begun. So five controls over four matrices are not yet seen on GitHub. Wait for its last job, "Every selected control ran", before the join, or let the run of the cure stand for it.
2. In the tally test every red case is in part A or B. One case with part D left out (skipped, no total, one name) would hold the new parts too.

## Read and found right
- Rights and secrets: both workflows still have only `contents: read`; no secret, no new action, no new trigger; the actions are pinned to the same commits, and checkouts keep no credentials. Control names still reach the shell through the environment only.
- Left out or counted green: names are dealt by index over four parts, each name once, at most 256 a part; 1,025 are refused. The last job waits for all four, runs after a red one too, and is red for a missing job, a red, stopped or skipped part that had names, a name in no part, or a name twice. A missing list is refused as well.
- An older commit with the new workflow: parts C and D are empty and skipped, and its own tally counts A and B, which are all it has. An older workflow with the new script: the tally lacks lists C and D and is red, never green.
- The steps of the four jobs are the same in each workflow. 4 x 4 at a time is 16, as before.
- The other test names that the 13 controls on these files declare still exist.
- RULE ZERO: no page, block, engine or document type is touched. No migration, function, login, right or table.

## The owner's list
Nothing to decide.
