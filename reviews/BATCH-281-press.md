Verdict: ACCEPT
e194e363aa07c18e7b0f7d69c915be8f6d18a960

Read: all product code of 6d7f7878b..e194e363a (one commit, 254dc941c): `document-stock-executor.ts`, `request-context.ts`, `built-in-order-over.ts`, migration 0376 and the snapshot; then the tests and controls of the range. By git alone; nothing was run, so the times (12.6 s, 6.8 s) are the lane's.

## Blocking
None.

**1. What is asked once, and for how long**
- *The rights and the lines of the document* (`withManyReads`, `request-context.ts:584`): the reads by which the person must see each line, item, place and cost now share one read-only REPEATABLE READ transaction, opened after the document itself was read. The rights are read once in it; the same question with the same arguments is answered once. The answer lives in that one transaction object and ends with it, before anything is written. It never reaches the next step, press or request.
- *The accounting day of the goods* (`stock_cost_movement_guard`, 0376): once for each movement written, no longer once for each cost of the item. It lives in one call of the trigger. It depends only on the company and the time of that movement.
- *Not kept:* the document's own reading, the cost, the figures, the posting.

**2. Something changes between the question and the last line**
- *Right, role, membership, rule of own records:* each moves the policy epoch. When the reads end, the live epoch is compared in a new transaction; if it moved, every line is read again, each by itself. Then the posting takes `lock_current_policy_epoch` and refuses unless it is the epoch the request came in with (`lockReviewedStockPolicy`, `inventory-posting-service.ts:2233, 3992`), and asks the rights again in SQL (`requireDocumentReads`, `:2247`). That door is unchanged and holds all of it. Before, a right withdrawn after a line had been read was caught only there; now also earlier.
- *Session:* verified when the reads open and when they end, and with its row locked in the posting. An ended session cannot post.
- *Company, or a record that changes hands:* header, line, item, place and cost are compared by revision under the posting's locks (`:2264-2270`). A change ends in `DocumentReferenceChanged`: read again once, posted only if the reviewed digest is the same. The snapshot can only see something as older than it is; the lock then says so.
- *Hold, closed month, state of a lot:* never part of these reads. They are asked by the posting and its triggers under their locks, as before.

**3. Whose answer it is**
- The object belongs to one call; nothing is shared between requests. It refuses a second tenant or environment. Another person or another request ends it and opens a new one. The rights are kept by epoch, tenant, environment and person; a read by release, query, every argument, the narrowing plans and the companies. Document and operation are arguments or outside.
- An AI employee and scheduled work do not take this way: each read is asked live as before (`document-stock-executor.ts:240-245`). Even if one did, `authorize` never answers them from a snapshot. Workflows do not reach this executor.
- Inside a list of steps, an import or a lent connection it does nothing: the reads run on the press's own transaction, as before.

**4. Stock**
- The posting is not touched: same locks in the same order, one transaction, so no half press. Two presses at once meet at the same locks; the reads take none.
- A line twice, numbers and lots: the loop is the old one, moved into a function; its memory of what was seen starts empty on each run, so a second run asks everything again. The words of a refusal are the same.
- The guard's text is 0348's with two lines changed (`today`). The question "does a later cost stand" is still asked for each cost, with the same three refusals and the same words. The day is asked only where the item has such cents, as before, so a company without books is asked nothing. Snapshot and migration agree; no later migration states it again.

**5. Who else uses it**
- `withManyReads` has one caller. The executor serves every document that moves stock (issue, return, receipt, sent back, taken back, a finish and its undo): review, press, second try and the reading back after the posting. After the posting the reads open a new snapshot, so they see what was booked.
- The guard runs for every movement but the two halves of a transfer: the same answer for all.
- `builtInOrderOver` (lines of a sales and a purchase order) asks first without archived records, then with them. A live order is answered by the first; an archived one gives an empty answer, no error, and is asked as before. Who may not read the order is told nothing, as before. Only a stage is read; no figure changes.

**6. Test and control**
- The test withdraws the right between two lines. Without the second reading `lines` stays "first ALLOW, second ALLOW" and the test is red with the control's sentence. The same happens if the comparison at the end is taken away.
- Three older controls of the guard moved to 0376. All 147 controls on the files of this range find their text exactly once, and none still points at the guard's old text in 0348 or 0261.
- `role-sends-email` is the same test indented again, with a larger test disk. The control of the links to send again has a quick test of the same right.

## Filed
1. No test says that an AI employee and scheduled work are asked at each read here. Two things hold it today (the branch and `authorize`), so no control is asked for.
2. If a refused read cannot be written down as evidence, the inner reads fail, no longer the page around them (`failReadSnapshot` speaks to the nearest one). The error still goes up, so the review or the press stops; only a page part that swallows errors would hide it, and I found none on this way.
3. `numbers-many-most` still allows 45 s for each press. With the new times a lower bound would keep the gain.
4. BATCH-281.md does not name this change, nor `stock_cost_movement_guard` among the functions stated more than once (last in 0376).
