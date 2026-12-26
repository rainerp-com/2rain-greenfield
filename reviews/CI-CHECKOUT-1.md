Verdict: ACCEPT
ea650ec22637fc1d39428ab87907d95b2d973000

Third read: only 4ca7829e6 and ea650ec22, on the merge of main 135f330ca (batch 276). By reading, plus a search of my own over the test sources as git holds them; no project test and no workflow was started. The results of run 51999012266 were read on GitHub.

## Can a job still lack a commit its tests read?
**No, I find none.** Two jobs have not yet shown it on GitHub: "Customization rules browser runner" (cured here, red before) and "Unit walkthroughs" (cancelled before it ended). Both have the fetch step.

| Checked | Finding |
|---|---|
| Every test outside `test/architecture` | 1,842 test and spec files; 349 reach a file that names an older commit. |
| Wider search: every quoted path, in any place, tried from six directories | It takes some helpers the finder passes over, for example `drafting-kind-choice.ts`, `subprocess-compile.ts`, `navigation.ts`, `part-pairs-generate.ts`. None of them reaches a named commit. The other extra links lead to tests that are only mentioned as text. |
| Paths built from parts to a helper or fixture | None. |
| Browser specs that name commits | Four, and each job has the step: `customize-inspection` (`browser-rules`, now 6 commits instead of 4), `customize-journey-screens` (`browser-customization`), `dispatch-day` (`browser-surfaces`), `stage-total` (`browser`). |
| Batch 276 (223 test files new or changed) | No new commit, no new `git` read. Its new tests reach older commits only through `application-before-stock-count-workflow.ts`, by ordinary import. |
| Short names | None that git would read; the ones left stand in comments, a report's text and the one known label. |
| Full names | All are in this branch's history. |

A commit that were missing all the same makes its job red with the plain sentence, never green.

## The two cures
- 4ca7829e6: the import without `.js` is how `postgres.ts` beside it writes its own. The finder still follows it (it tries the name with `.ts`). In run 51999012266, on that commit, types, lint, unit parts and nine browser jobs were green.
- ea650ec22: `RUN_BY_PATH` takes an optional `./` and nothing else changes. The test names the spec and the helper, so it is red without the cure.

## Correction of my earlier reads
I wrote that no other reader was missed. That was wrong: `customize-inspection` runs a helper as `require('./test/helpers/...')` inside a command, and I did not follow that. Run 51999012266 found it.

## Run 51999012266 (on 4ca7829e6, before the last cure)
317 jobs green, one red (the rules browser job), 398 cancelled after it. Shard 123 was green; 499 and 291 were cancelled.

## Before it lands
The full run on ea650ec22 (52001659488, waiting when I read) green to the end, and in it:
1. "Customization rules browser runner" and "Unit walkthroughs" green; shards 499, 291 and 123 green.
2. In a shard, a unit part and a browser job: "Check out repository" says nothing of "Deleting the contents", and its fetch brings no objects.
3. The time of both download steps, median and longest, beside main's 34 s and 232 s, and how many jobs needed a second try.

Order with CONTROLS-TRIM-1 as before: this one first, that one after it in a batch of its own, with main merged.

## Filed
- The record's table still says 4 named commits for `browser-rules` (6 now), names main 2d971abc5 as merged, and says "no run on GitHub".

---
## Earlier reads (whole text in the history of this review branch)
- 5084ff57c, REVISE: two commits named in short form (shards 499 and 123); the action downloaded the commit a second time for want of a ref; the quick selection walked the architecture tests. Token, permissions, injection, forks, tested commit and the red after four failed tries were judged right.
- 1dc86f233, ACCEPT: the three points cured; the ref cannot change the tested commit; token and permissions untouched.
