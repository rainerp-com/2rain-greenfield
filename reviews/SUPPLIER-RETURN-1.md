Verdict: ACCEPT
e7441755001d0858b948dec5066d6cd096e04e64

Independent review, round 2. Round 1 accepted beca640e4 and three fixes were ruled in FIX-252. Read: the seven commits after the two merges, and what the merges changed by hand. By reading; no repository test was run. The packet's own value replay (`inventory-valuation.ts`, extracted at this SHA and at cdc352561) was run outside the repository on cases of my own.

## Blocking defects
None. No silent defect of medium or higher severity found.

## The three ruled fixes
1. Cents: CLOSED at the cause, in the one shared replay (`inventory-valuation.ts:264-289`). Worked out with values in cents:
   - 3 at 3.3333 back 1+1+1: 3.33, 3.34, 3.33; 0 units, 0.00 left (before the fix: 0.01 left, "Unstated").
   - 7 at 10.01 back 2, 2, 3: 20.02, 20.02, 30.03; 0.00 left. 7 at 10.015 (70.11): 20.03, 20.03, 30.05; 0.00 left.
   - Two receipts of one item (3 at 3.3333 and 3 at 1.6667) sent back in turns: each closes on its own cents; 0.00 left.
   - Two parts stored the old way at 3.33 and 3.33, then the last: it takes 3.34; 0.00 left.
   - A correction between two returns counts as already back; 0.00 left. A return cannot be voided or reversed, so that case cannot arise.
   - Clearing account: a company with stock in the books still refuses a return, so no ledger cents exist to disagree.
   - One rule: the arithmetic is that of `stock_part_minor` and `putBack` in RETURN-PART-1. That packet is not in this base, so it could not be called. The record says so.
2. Words before confirming: CLOSED. Both figures come from the value page's own replay, after the value page itself was asked under the person's rights; a person refused there gets a sentence with no figures. Shown on the Return to supplier review and on a drafted return's own page. It never refuses. See notes 1 to 5.
3. Minus: CLOSED at the cause. The line is stored as -3, a plus is refused at the post, and the live check and the rebuild both compare the line with its movement directly. Received, left to bill, open to receive, list totals and generic or assistant sums over receipt lines therefore count it as goods out. The person still reads the 3 they typed.

## Also checked
- More than is left, and two at once: the bounds, the billed floor and the order lock are unchanged since round 1, and BATCH-253 did not alter them by hand. The race tests remain.
- Migration 0236: the same single INSERT into `platform.capability_engine_grants` as reviewed in round 1, only the number changed. Table and columns are still those of 0192. The row equals its mirror in `capability-engine-grants.ts`. No function, trigger, GRANT, REVOKE or explicit lock.
- Merges: hand changes are the migration number, the shard number, a pinned comment, the control's path and regenerated files. The second `0223_inventory_value_costs` is gone; 0225 stays.
- No new account, no variance role, no tax or currency choice. No permission added in this round.
- Retry and resume: the reviewed minus is kept with the task, so a resumed task writes the same line. An older saved task would write a plus and be refused, not posted.

## Non-blocking notes
1. A cent can still be short when goods of the same receipt are also sold. 3 at 3.3333: 1 back (3.33), 1 sold (3.34, half of 6.67), 1 back (3.34) leaves -0.01 on 0 units, and the product reads "Unstated" from then on. Only where the company has stored costs. The person is told first (3.34 leaves, 3.33 is held). Over 744 made-up orders of sales and returns of one receipt this happens in 118, against 318 before the fix, so the fix improves it; but this one order was 0.00 before. Curing it means letting the last units take what is left, which is a price difference: for the variance ruling, not this lane. The claim "parts add up to the cent" is true of the receipt, not of the stock beside sales; one sentence in the record would help.
2. One wrong explanation (`unstatedByReturn`, `short === undefined`). When the value is lost because a freight charge now falls on a receipt without a cost, the sentence reads "0 received without a cost go back, while only 5 on hand are without a cost". Example: 5 received at a known cost, 5 with none, 5 billed with freight, the first 5 sent back. The conclusion is true, the reason is not. Give this case its own words.
3. "The cost they were received at" includes a share of freight when the order has a bill with charges, so the figure can be higher than the receipt line's cost.
4. Where a stored cost is withheld from the person, the check uses the same reduced view as their value page. It can then say nothing although the full value would be lost. No withheld figure leaks.
5. The check places the return at the present moment. A draft dated earlier can give another figure. The warning is not worked out again at confirm, and the assistant's confirmation card does not carry it (both disclosed).
6. Notes 4 to 10 of round 1 stand as listed in the record.

## Controls
Twelve; each `original` occurs exactly once at this SHA. The five new ones remove the protection they name, and their expected words match the tests. `supplier-return-rebuild-leg-dropped` was re-pointed because its line went away; it still breaks the return leg of the rebuild and expects the same error. Not run here.

## Join notes
- 0231 to 0235 must be joined first: the runner accepts only consecutive numbers, so this branch alone does not install. If 0236 moves, change the file name, the control's path, and the comments in `capability-engine-grants.ts`, `expected-red-live-target.test.ts` and `posting-kernel-guarantees.md`.
- RETURN-PART-1: no conflict expected in `inventory-valuation.ts` (its changes there came from OWNER-DISTRIBUTION-1, already in this base). Stored returns bypass the new rule and are counted as already back, so the two fit. Best kept as one shared function once both are in.
- Shards 203 and 204 are provisional. Compile the release once at the join and recheck the pinned counts, digests and page goldens.
- `surface-composition.ts` and `composedTaskInputReview` gained an optional last argument and `operationNotice`; keep both when another lane adds a review.

## Not verified
No test, typecheck, control or browser was run here; the lane's counts are its own claims. Hosted CI has not run. The notice was not seen in a browser. Items tracked by single unit were not examined.
