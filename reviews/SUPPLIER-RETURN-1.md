Verdict: ACCEPT
beca640e4b1a80ee74ba9144b93a147f29d0b255

Independent review, first round, base 953185015 (BATCH-251L plus OWNER-DISTRIBUTION-1). By reading; no test was run. One small calculation ran the packet's own valuation code outside the repository.

## Blocking defects
None. No silent defect of medium or higher severity found. The two value notes below (1 and 2) are real and should be decided knowingly.

## What was checked
- More back than came in: PASS. The order line is locked, then what is left of the original receipt movement is counted. Corrections, reversals and returns share that one remainder, so ten in, three back, eight back is refused. Two at once wait for each other; the same request twice gives the first answer. A reversed receipt has nothing left. A return cannot itself be reversed or corrected.
- Part already sold or used: PASS while the company refuses negative stock (the default). Reservations are honoured.
- Cost: PASS. Status, unit cost and currency must equal the original receipt line; a typed other cost is refused.
- Bill not in: the return lowers what can still be billed. Bill in, part paid or paid: refused up to the billed quantity (`goods-receipt.ts:742`). Void and draft bills do not count. A bill and a return at the same time wait on the same order row.
- Supplier credit, payable, ledger: the packet writes none. Received less billed stays right, so the payable and the goods agree in quantity.
- Price differences, variance ledger role, tax: NOT chosen. ADR-0093 lines 431 to 451 stay open.
- A company that keeps its stock in the books: refused with a plain sentence, nothing changed (refused earlier, or at commit by the existing deferred trigger).
- Permissions: PASS. Own capability and own permission, explicit only. The receive right cannot send back; the return right cannot receive. A role with "all" does not get it; the owner seat does, because it names every permission.
- Company boundary and currency: PASS. The company comes from the stored row; bills are read for the same tenant, environment and company.
- Migration 0224: one INSERT into `platform.capability_engine_grants`. No function, trigger, table, GRANT or REVOKE.
- Reconciliation, rebuild of received quantities, receipt replay: the new role is handled in each.
- No industry word seen in runtime code.

## Non-blocking notes
1. Cents, split returns. Where a company has stored costs (it uses costed stock slips but is not enrolled in stock accounting), each return is rounded alone (`inventory-valuation.ts`). 3 units at 3.3333 sent back 1+1+1: 10.00 in, 9.99 out, 0.01 left on 0 units, and the item value then reads "Unstated: incomplete cost coverage", also after new goods arrive. With 5 at 4 also on hand the value is 20.01, not 20.00, and nothing says so. Without stored costs the value is exact. The rounding is older than this packet (part corrections do it too) and no ledger entry is wrong, but returns make it ordinary. Fix: RETURN-PART-1's rule, the amount due for all sent back so far less the cents already sent back. Test: 3 at 3.3333 back 1+1+1 leaves 0.00; with 5 at 4, 20.00.
2. Cost above the average. 10 at 4 and 10 at 8, 12 used, then 8 sent back at 8: the average holds 48 and 64 leaves. Afterwards the item value reads "Unstated" for good, and later costed slips of it get an unknown cost. The person gets no warning at the press. It follows from the ruling "frozen cost", and a receipt reversal does the same today. The orchestrator should know, and a refusal or warning belongs in slice 2.
3. Return lines store a positive quantity; correction and reversal lines a negative one. A list, report or AI total over receipt line quantity shows 13 for 10 in and 3 back (true: 7). The record says so. Built-in totals do not add these lines.
4. The billed limit is per order line, not per receipt. With two receipts and one billed, goods may go back from the billed receipt while an equal quantity stays unbilled. Quantities still agree.
5. A bill fully credited by the supplier still counts as billed, so the return is refused. Disclosed.
6. An older correction or reversal can still take received below billed, with only the receive right. Older than this packet, disclosed.
7. "Never more than is on hand" is true only while negative stock is refused.
8. On a closed order the sentence says "before receiving or correcting it"; it does not name a return.
9. The price list on the bill shows a return as one more receipt price row. Harmless.
10. About 19 older PostgreSQL test files list the receiving factory without the new one. Not all were run by the lane; watch them in the full run (customization-world, posting-rule-step, ledger-posting-coverage, open-item files, calculations-joint-posted).

## Controls
Seven. All read as genuine: each removes the protection it names. Each `original` occurs exactly once at the tip and in a trial merge with BATCH-253. They were not run here.

## Compared with RETURN-PART-1 (34b396315, accepted)
- Functions: it replaces seven (`inventory_return_basis`, `inventory_reviewed_movements`, `stock_book_document`, `stock_release_hold`, `stock_books_reconcile`, `stock_require_receipt_returnable`, `ledger_record_pl`). This packet replaces none. Nothing is replayed on top of anything, and either may land first.
- Triggers: it adds `stock_return_within_issue`, only for facts with effect 'return'. This packet writes no such facts row (its role is `supplierReturn`), so the trigger never sees it. The limits are separate: one counts what came back from an issue, this one what went back from a receipt.
- Migration numbers: its 0227 and this 0224 are both taken in BATCH-253. Its file must stay after the functions it replaces (0215, 0221). This one needs only 0192 before it.
- Reader numbers: this packet takes none. RETURN-PART-1 takes 144, which BATCH-253 already uses for running charges; that is RETURN-PART-1's to renumber.
- Both edit `inventory-posting-service.ts` and `inventory-posting-error.ts`, in different places; keep both. Its cents rule is in document stock slips only and does not cure note 1.

## Join notes for BATCH-253
A trial merge was made with 6c350416c. The branch is now 6f797a647; the five files changed since are billing, one test helper and two records, none touched here.
- Migration: 0224 is `unit_stock_books` there and 0228 is the last. Take the next free number, 0229 or later, agreed with RETURN-PART-1, STOCK-BOOKS-CARRY-2 (0224, 0225) and BILL-TAKEN-1 (0224). Change the file name, the file path in control `supplier-return-grant-row-implied`, the comments in `capability-engine-grants.ts` and `expected-red-live-target.test.ts`, and the record. The row must be in place before a release with the new capability goes live.
- `0223_inventory_value_costs.sql` here is `0225_inventory_value_costs.sql` there. Keep 0225 only; delete the 0223 copy, or the function is created twice. In `OWNER-DISTRIBUTION-1.expected-red.json` keep the 0225 path.
- Text conflicts: `ci.yml`, `package.json`, `scripts/run-matrix.sh`, `expected-red-live-target.test.ts` (recount; keep the new pinned name), `golden-renders.json` (write again), `owner-clicks-sale.test.ts` (keep shard 194).
- Shards: BATCH-253 uses up to 200 and RETURN-PART-1 196 to 199. Give new or moved files 201 or later, then run `regen-shared.mjs` and the shard packer.
- Release files: compile once at the join so only one lineage entry is added. Recheck the pinned counts (operations 195, plain edits 222, purchasing 24 operations and 28 permissions), the rental-chain digests and the golden pages.
- `inventory-posting-service.ts` merges by itself. BATCH-253 adds no new test on the role 'receipt' that would miss a return. Any later packet that does must use `isReceiptPosting`.
- If STOCK-BOOKS-CARRY-2 joins too, check that a company with stock in the books still reads this packet's sentence.

## Not verified
No test, typecheck, control or browser was run here; the lane's counts are its own claims. Full CI has not run. The screen for a real published role was not seen. Items tracked by single unit, sent back to a supplier, were not examined.
