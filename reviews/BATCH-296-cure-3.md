Verdict: ACCEPT
02bd5a3b81fa7c37bc63a26774496b728a885a05

Read: bb2b6047dc..02bd5a3b81 (two commits) by git only; nothing was run, so the times and the budget numbers are not mine to confirm. Both musts of BATCH-296-cure-2 are cured.

## Musts
None.

## The two cures
1. **step-deadline:** the list reader asks for no context any more. Who may be asked together is decided in `serving-gateways.ts`; an AI employee and scheduled work go the old way. The other place that makes such a reader (a workflow's, `workflow-engine-reads.ts`) gives no `together`, so a workflow's robot is now asked one by one there too: stricter than before.
2. **authorizeOwnOrWholeType** stays in the snapshot that asks the rights together. Its decisions (company, role reads, list) are all of kinds a snapshot may answer.

## The three questions
1. **Does anything behave otherwise after `exit` became `run(undefined, ...)`? Only the fault is gone.**
   - `getStore()` gives undefined inside, as it did, and every reader of the two stores takes undefined as "none".
   - Leaving a page's snapshot leaves `requestEvidence` as it was, so a denial that could not be recorded still fails the page. Work in a snapshot of its own reports to that one, whose end throws it on; afterwards the page's is back.
   - A release load is detached from both, as before: it neither ends a page's snapshot nor waits for its turn, and its fault fails no single page.
   - What used to get the page's snapshot back waited for a turn its own caller held. Nothing that worked can have relied on that. No other `exit` of this kind is left in packages, apps or test.
2. **Can `withoutPageSnapshot` keep a read in a snapshot it should have left? No.**
   - Only a snapshot that `withManyReads` itself opened is marked. Called inside a page's snapshot it opens none and marks none, so the question leaves the page as before.
   - Copying a record and moving stock from a document do use `withManyReads`. If this question is asked there it now stays with the other reads, which were in that snapshot already; the same live check at the end throws all of it away when a right moved.
   - A decision that must be live (an AI employee, scheduled work, an act, anything without a known kind) still leaves on its own, inside the policy gateway. That holds for copying a record too, which does not sort them out beforehand.
3. **Is a right judged on an older epoch than the caller compares? No.** The snapshot opens after the request began, so its epoch is the request's or newer. `authorizeOwnOrWholeType` compares it with the request's at each list, and the asker compares the scope's again. The live epoch must still be the same at the end, or all is asked again with a new asker. The rows' own read then refuses any epoch but the request's. The epoch only goes up, so all of them are one.

The unit test is a real proof: it opens the second snapshot before the first wait, and checks both that one question stays and that any other leaves. All 43 control texts that quote a changed file match exactly once, before and after.

## Shoulds
1. **record-parts-budget:** `data-known` is also printed for a list that is "Not shown to you." or "could not be read just now", so the new check does not yet show that the two lists were read. Cure: also refuse those two sentences (`PART_STATE_WORDS`) in that part. The first half is now stricter: every list but the two of the assistant must cost nothing more. Make the numbers tight as planned.
2. **The end of the snapshot has no time limit:** still open. It is said to be on the board (`snapshot-end-has-no-limit`); I did not look there.

## For the owner's list
Nothing new: no function, right, login or table.
