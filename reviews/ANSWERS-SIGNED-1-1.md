Verdict: ACCEPT
90ded06dbc9288f4e5112558bbd8c2558cbee212

ANSWERS-SIGNED-1, read once, by git only, against packet/BATCH-304 at 2654399549. Nothing was run: what the record says it ran is taken as its word, and GitHub's run of the controls is the measure.

## Musts
None.

## What was looked at, and holds
- **RULE ZERO.** The text, the verifier and the migration know no record type, page or trade. The bakery is in the tests alone.
- **One text (ruling 1).** Draft, review page, worker, approval and verifier all come to `reviewedText`. The parts stand in the order they had. For a workflow the review now always stands last; the draft had it before what comes back, the approval did not.
- **The verifier trusts no text (ruling 2).** It makes the comparison and the words from the stored rows and compares the whole text and both digests. An answered upgrade is held to the digest of its bytes and to its ID, and each change to its digest. The shipped version behind the live design is found by the same go-lives as in 0490 and in the lineage reader. Where the two could ever differ, the yes is refused, not given.
- **One row for one review.** A candidate revision belongs to one upgrade (0032, still so after 0390), so `staff_reviewed_rows` cannot meet two upgrades.
- **The reading right (ruling 3).** One function, asked with the company and the place of the request, for one preparation, executable by the verifier alone. The helper is executable by no login.
- **The count (ruling 4).** It is stored with the review by the same insert as the text (the worker's insert takes every column of the row it is given), and the verifier uses that count and no other.
- **A refused yes (ruling 5).** `staff_refuse_approval` can only say no, only for a release or a change, only while the yes is valid, and not where a receipt stands. It takes the session lock that recording takes, so two passes at one moment end in one receipt. The approval is rolled back whole before the refusal is written. The person can say yes again afterwards.
- **Other readers of receipts.** None of those looked at takes a refused receipt of a release or a change for a yes; an approval still needs a receipt of its own transaction.
- **`staff_storage_plan_waits`** is 0223's text with the one condition more, and 0223 was the last to state it. The condition only bites after a step back: while the plan's design is live, the callers do not ask about it.
- **Still closed.** Both triggers of 0490 stand. The server refuses as long as either of them is on.
- **The owner's list** agrees with the migration: one column, three new functions (one of them internal), one function gone, one stated whole again. No table right, login, role or clock.

## Shoulds
1. **A row that was altered is refused without a word.** `altered()` in `reviewed-additions.ts` throws a plain error, and `refusedForGood` knows only `ReleaseApprovalError` and `CustomizationServiceRefusal`. So a change or an upgrade whose bytes do not give its digest or its ID is tried again until the yes runs out. The person then reads "the confirmation expired before it was processed. Review the decision again", and every further yes ends the same way. The worker reports the yes as refused, without the reason. Nothing wrong is approved, and the rows cannot be altered in ordinary use, so this is no must; but it is what ruling 5 asks for, and the record says "what the verifier itself refuses is written at once". Cure: let it be a `ReleaseApprovalError` with `REVIEWED_DIFF_MISMATCH`, and try it with a payload altered under its old ID (the test today gives the altered row a new, fitting ID, so it does not come here).
2. **Two controls turn red with the same words.** `refused-and-nobody-told` expects "a text with another word was approved", which is not what happens there: nothing is approved, and only the receipt is missing. `verifier-trusts-the-text` expects the same line. Cure: a message of its own on the receipt's assertion in `answers-signed-refused.test.ts`, and that one in the control.

## For the joiner
- 0498 is taken on packet/OWNER-WHEN-STUCK-1 and packet/PROGRAMS-SIGNED-1 too, and 0499 on the latter. By name, no function is stated by two of the three.
- PROGRAMS-SIGNED-1 takes `workflowLabels` out of `customization-service.ts` right beside the helpers that this piece takes out. Both removals must survive: `withReuseReport`, `withWorkflowReview` and `workflowLabels` are all gone from that file afterwards. `test/architecture/reviewed-text.test.ts` turns red if the first two come back.
- The control `credit-limit-approval-old-count` and the two of SIGNIN-KEY-1 name lines in their new places; keep these versions.

## The owner's list
Nothing to add to the record. Its three points before answers open are right and belong in the question to the owner: there is no page to answer on in the real sign-in, there is no step back there, and the yes would open nothing until the first is built. Credit limits were tried on the text alone and not through a yes, so that way needs its own walk before they open there.
