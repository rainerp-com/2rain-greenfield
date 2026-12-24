Verdict: ACCEPT
e2ea0d9b9548b345b6f61ad3205ca077c5168361

Code review, round 2, by reading only: this piece's own changes since a5b790f53. The later tip 3a7695b46 was read too: tests and one older control only, nothing in it changes this verdict.
Both blockers are closed at the cause. Two things must be done before the join (section 2).

## 1. Closed
- **B1, a credit read as deposit money.** `sharesOf` now adds up the live application lines of the documents that say money came in (`isMoneyReceived`: posted to money alone), and tells the rest of the applied figure as "credits of ..., which are no deposit". By hand: bill 4,000.00, deposit part 800.00, credit 1,000.00, no payment: 0.00 applied, credits 1,000.00. Then 800.00 applied: 800.00 and 1,000.00. The money test asserts both sentences. Who may not read the payments is told so, not 0.00.
- **B2, another currency or customer for the rest.** Refused by the press, in words that name the earlier bill, and by the database (rule 9 of 0274, under the line's lock). A void frees it. A merged customer is followed (`open_item_party_now`: same record and same "brought back" rule as `record-merge-state.ts`; granted to nobody; a loop ends). Page and Close keep the bills' own currency: CAD 6,000.00 left, though the record says USD now.
- **S1.** A line billed whole reads "Billed whole ... Nothing is left to bill"; shares under a whole-line button leave CAD 6,000.00 in sight. **S2.** A bill of a kind the application no longer has: not shown. **S3.** "remove it from that draft". **S4.** The range is gone from the bill's text. **S5.** "comes to 0.00 more up to 33 %".
- **Caps.** The database is asked past every press: 101 %, a cent over, a cent short at 100 %, a cent over the deposit, another currency, another customer. All refused, and one good share passes.
- **Two jobs.** A merge does not move linked records; an unfinished one blocks it. So no open task reaches a closed job that way. A test shows both cases (`record-stays`).
- **Restated functions:** only rule 9 was added.

## 2. Before the join
- **C1. Control `el-above-the-caps` breaks the SQL instead of the rule.** Its replacement ends in `END $$;`. The controls are applied with JavaScript's `replace`, which turns `$$` into `$`; other manifests write `$$$$` for that reason (CLOSE-1, X5-DOCGEN-3). The migration then fails to load, and the control is red for the wrong reason or refused. Leave `END $$;` out of both texts (`original` must still occur once), or double the signs. I read this from the other manifests and `remerge-packet.sh:44`; I did not run it.
- **C2. The record.** "CONTROLS" is still a bare word: fill in the results of all 23. The answer about merging two jobs stands only in the test, not in the record as ruled. The decision "a deposit in another currency cannot be typed" should add that the record's currency can change, and what happens then. `billed-shares-buttons` 6/0 and `record-stays` 11/0 are counts from before the new cases.

## 3. Small, not blocking
- After a merge, a finished record keeps the old customer's ID. If one of its bills is voided later, the press compares the old ID with the merged one and says "billed to another customer already ... set the customer back". Setting the NEW customer is what works. Follow the merge for the record's own customer too, or say that. It refuses, so no money is wrong.
- `record-merge-owed.ts` now also counts a line billed WHOLE as open when its amount was raised after Issue, in every app with "Bill lines". That is right, and it reaches apps without shares: say it in the record.
- `pretendMerged` writes the merge document by hand; no test bills the rest after a real merge.
- The older control in MERGE-RECORDS-1 follows its line in 3a7695b46, so the join must take that commit, not e2ea0d9b9 alone.

## 4. Join notes
As in round 1. MANY-MAKERS-1 with 369d6ddef must be in the join (it cures `priced-supply`). 0274 stays after 0273. Regenerate shards, CLASSIFIED, ci.yml, package.json and both snapshots.

## 5. Not verified
Nothing was run: no test, control, digest, click or CI. Every `original` of EVERY-LINKED-1, MANY-MAKERS-1, BILLED-CHARGE-1, BILL-TAKEN-1 and X5-DOCGEN-3 occurs once at e2ea0d9b9 (checked by script). Round 1's findings that held were not read again.
