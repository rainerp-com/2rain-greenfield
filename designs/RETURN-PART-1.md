# RETURN-PART-1: put back part of a slip

Design only. Everything below was found by reading; no test, build or database was run.
Read on: BATCH-251L `cacd284d7`, UNIT-STOCK-2 `29d36b80b`, BATCH-252 (both joined, 0224 = unit stock books), BILL-TAKEN-1 `8d0eec183`,
TAKE-QUANTITY-1. Line numbers are BATCH-252 unless a branch is named. `mig` = `db/migrations`, `pp` = `packages/postgres-provider/src`,
`cm` = `packages/canonical-model/src`, `cu` = `packages/customization/src`.

Example used throughout: a slip took 7 of an item for 35.00. The customer brings 2 back. Today only all 7 can come back.

## 1. What exists today

**Slice 5 of BILL-SHIPPED-1 is right about**
- One return per posting: unique index `inventory_full_return_source` (mig 0100:3-5). One per movement: `inventory_one_movement_return` (0101:2, now 0104:63).
- The database accepts only an exact opposite quantity for every movement of the slip: `inventory_reviewed_movements` (0101:147; latest 0221:220, return block :284-299).
- Versions v1-v6 of `documentStock` are taken (v6 = unit transfer). v7 is free.
- The cents formula: cents due for everything returned so far, less cents already returned.
- BILL-TAKEN-1 needs no change, **on one condition it did not state**: the return's stock facts must keep `source_line_id` = the
  original slip line. `stock_line_out` sums by that column. If the return line's own ID were stored there, bills would still see 7 out.

**Slice 5 misses these. A build from its list alone would be wrong.**

| # | Where | What goes wrong after a part return |
|---|---|---|
| 1 | `stock_outcome_one_mirror` (0146:28) | A third "only one" rule. The second part return fails. |
| 2 | `inventory_return_basis` (0100:48) | Hides the slip once any return exists. The second part cannot be read at all. |
| 3 | `stock_books_write` (0202:23), `stock_book_document` (0224:35) | The journal can only copy the WHOLE original. Called without an original, a return would be booked as a **goods receipt** (credit to the receipt clearing account). Silent. |
| 4 | `stock_release_hold` (0169:541) | Releases a held return as a copy of the whole original. |
| 5 | `stock_books_reconcile` (0169:434) | Expects equal and opposite cents at the original's line numbers. Reports false differences. |
| 6 | `stock_require_receipt_returnable` (0165:272, test at :292) | "Any return exists" counts as fully back. After 2 of 7 come back, the goods receipt under the 5 still out could be reversed. Silent. |
| 7 | `ledger_record_pl`, `partsNotIncluded` (0215:86) | The job page stops warning about the 5 parts still out. |
| 8 | Planning demand, `figureStockTotalSql` (`pp/module-runtime-interpreter.ts` ~13490-13540) | The whole slip is cancelled: an order for 7 shows demand 7 again instead of 2. |
| 9 | `pp/reservation-line-figures.ts:426-442` | Same yes/no question; the hold for the line is computed as if nothing was taken. |
| 10 | `cm/line-stock.ts` `lineStockPosition`, `pp/line-stock-draft.ts` (take; put back: "This slip has already been put back."), `pp/line-stock-hold.ts:307-378` | All three treat "returned" as yes or no. |

**Needs no change** (they work per movement): `inventory_document_matches`, `inventory_finish_document`, `inventory_book_history` (0221),
`stock_ship_relief` (0169), `stock_movement_complete` (0224), `inventory_value_costs` (0225), `replayInventoryValue`
(`pp/inventory-valuation.ts`, already scales a partial reversal), `fixed_asset_entry_stands`, `putBacksWaiting`.
Two returns at once are already queued by the kernel: item+place locks first, then the slip header row lock. Posting runs read committed.
SUPPLIER-RETURN-1 is not on origin yet; its design (OLD-PRS-1) works on built-in goods receipts, not on slips.

## 2. Options

**A. New return version v7 with its own lines (chosen).** v3 stays: whole slip only.
Cost: one migration, one new table per design, the readers above. Breaks if one yes/no reader is missed, so the readers land before anything can publish v7.

**B. Let v3 carry an optional quantity.** Smaller schema change. Goes wrong: published designs would change meaning without being
republished, and the exact-copy rule protecting every existing return would be loosened for all of them.

**C. Put back all 7, then take 5 again automatically.** Almost no kernel work. Goes wrong: the 5 go out again at **today's** average cost,
so the job's cost changes although nothing moved; it needs two postings that can fail in between; the bill's claim and the dates become false.

## 3. Decision

**Build A.** In plain sentences:

1. **A return line is: this return, one line of the original slip, a quantity.** Item, place, unit, company and job always come from the
   original movement, never from the return line. One return line per slip line. Nothing typed = everything still out.
2. **Refused, never trimmed:** zero, negative, more than is out, a line of another slip, the same line twice, more decimals than the unit allows.
3. **One database rule for every version: returned total never exceeds issued.** It locks the original movement row, then sums. This
   replaces "one return per movement". The whole-slip index stays for v3 and skips v7. A v3 return after a v7 part is refused by the same sum.
4. **The cost comes back at what it went out at**, never today's average. For each original movement with cost C cents and quantity Q:
   `this return = round half up(C x returned including this / Q) - cents already returned`. The last part takes exactly the rest.
   Half up is the existing stock rule (`cm/costing/rational.ts`); billing rounds differently and is not touched.
5. **The journal is new lines, not a copy:** debit stock, credit cost of sales, for this return's cents. Both accounts and the job are
   copied from the original entry's own lines, not from today's settings. A **separate function** writes it, so `stock_books_write` cannot
   mistake it for a receipt.
6. **Job cost:** the credit names the same job. One real difference from a copy: a new line needs that job record to be live, readable and
   of a kind that may still carry cost. If it is archived, refuse: "Restore this record first, then put the parts back."
7. **Dates:** a return is never earlier than its slip. A return with cost dated before a later cost entry of the same item is refused, as
   today. So the order of saving is also the order of the cents. Quantity-only returns may still be backdated.
8. **Closed or waiting:** stock period closed: refused. Ledger closed or account inactive: this return alone waits, with its own frozen
   cents, and is released later; other parts are not blocked. Original journal still waiting: refused, as today.
9. **Retry:** the stored digest covers only this return's own lines, never "what is left". So a retry of return 1 after return 2 gives back
   return 1's receipt. "What is left" is judged only for new work.
10. **Bills (BILL-TAKEN-1):** not billed yet: less is billed. Draft bill: issuing refuses until the bill is refreshed. Issued bill: the
    claim stands and a credit is due. A bill never blocks goods coming back.
11. **Undo** a put-back by taking again. A return cannot itself be returned.

**Supplier returns: one shared rule, two postings.** Share the sum rule and the cents formula: write both as database functions that take
the allowed effects as a list. Do not share the journal, locks or checks: a supplier return moves stock out, must check stock on hand,
"not billed yet" and the receipt clearing balance, and updates the received quantity of a purchase line. SUPPLIER-RETURN-1 should not wait.
It is built on receipts, so it can adopt the shared functions when both are on one branch. Existing partial receipt and count reversals stay outside the rule.

**OWNER:** nothing reserved is decided here: no tax, no variance account, no currency rule, no wider access. No new permission; the
person needs the same draft and return permissions as today. Two product questions, neither blocking:
- **O1.** Should designs that are already published get part returns automatically? Recommend: no, by an offered upgrade the owner accepts (slice 4).
- **O2.** Crediting goods that were billed and then came back stays with BILL-SHIPPED-1 O1/O2. Recommend: show "credit due", never credit by itself.

### Worked cases (cents by the formula in point 4; computed with exact fractions)

| # | Went out | Comes back | Cents returned | Check |
|---|---|---|---|---|
| 1 | 3 for 10.00 (3.333... each) | 1, 1, 1 | 333, 334, 333 | 1000. Rounding each alone gives 999. |
| 2 | 3 for 0.01 (a third of a cent each) | 1, 1, 1 | 0, 1, 0 | 1. The two zero parts have no journal. |
| 3 | 3 for 0.02 | 1, 1, 1 | 1, 0, 1 | 2. Rounding each alone gives 3: a cent from nowhere. |
| 4 | 7 for 10.00 | 2, 3, 2 | 286, 428, 286 | 1000 |
| 5 | 6 for 10.00 | six times 1 | 167, 166, 167, 167, 166, 167 | 1000. Alone gives 1002. |
| 6 | 2.5 for 3.33 | 0.5, 2 | 67, 266 | 333 |
| 7 | 2 for 0.05 | 1, 1 | 3, 2 | 5. The half goes up first. |
| 8 | 7 for 35.00 on a job | 2 | 1000 | Job keeps 25.00 for 5 parts. Average is now 6.00: still 1000. |
| 9 | 7 for 35.00 | 3, then 5 | 1500, refused | "Only 4 is still out, not 5." |
| 10 | 4 for 0.00 | 1 | 0 | Quantity comes back, outcome `zeroValue`, no journal. |
| 11 | 7 for 35.00 | two people, 4 each, at once | 2000, refused | The second waits, then sees 3 left. |

## 4. Build brief

**Base:** the batch that joins BATCH-252 with TAKE-QUANTITY-1 and BILL-TAKEN-1. If not joined yet, base slices 1 and 2 on BATCH-252 and
wait with slice 3. Migration and operation-reader numbers: next free at the join (today 0227 and 144; BILL-TAKEN-1 also has to renumber its 0224).

### Slice 1: the kernel can post a part return (no button yet)
**Migration `NNNN_document_stock_part_return.sql`**
- `inventory_movement_facts`: drop `inventory_one_movement_return`; add a plain index on the same columns. New trigger function
  `north_star_internal.stock_return_within_issue()`, before insert, effect `return`: refuse unless read committed, lock the original row
  `FOR NO KEY UPDATE`, refuse when returned + this > issued, or company/item/place/unit/job/slip line differ. Security definer; run by nobody directly.
- `inventory_document_grants`: rebuild `inventory_full_return_source` with `AND NOT (reviewed ? 'partReturn')`. v7 grants keep `originalTransaction` and add `partReturn`.
- `stock_accounting_outcomes`: new nullable column `returns_of`, foreign key, not unique. Never together with `mirror_of`.
- New `stock_returned(t,e,c,movement)`: quantity and cents returned so far. New `stock_part_minor(cost,issued,before,this)`: the formula, half up, on exact numerics.
- New `stock_books_return_part(...)`: writes the journal of point 5. Reason `stock.shipmentPartReturn`, `original_entry_id` NULL, cost line 2k-1, stock line 2k.
- Replace, starting from the **latest** body of each: `inventory_return_basis` (0100; adds returned quantity and cents for v7, unchanged for v3),
  `inventory_reviewed_movements` (0221; v7 = chosen lines, stored cents equal to `stock_part_minor`), `stock_book_document` (0224; v7 branch; v3 stays an exact copy),
  `stock_release_hold` and `stock_books_reconcile` (0169; also check per issue: returned cents = the formula on the returned total),
  `stock_require_receipt_returnable` (0165; summed returns < issued), `ledger_record_pl` (0215; same test).
- **Grants:** no table or role grant. New functions revoked from PUBLIC and both runtime roles. Replaced functions keep their existing grants
  exactly (only `inventory_return_basis` is run by `north_star_module_runtime`).

**Code**
- `cm/document-posting-schema.ts`: v7 return = v3 return plus `lines` {entity, parent, original line link, quantity}. `cm/document-posting.ts` (~310-340).
- `packages/compiler/src/document-stock-dependencies.ts`, `storage.ts:699`; `cm/document-posting-engines.ts` (`returnRoles`); a new dependency root and the new operation-reader rung.
- `pp/document-stock.ts` `readDocumentStock` (:200): read and lock the return lines, pair each with its original movement.
- `pp/document-stock-cost.ts` `mirror()` (:88) becomes the part formula; v3 must give the same bytes as before. `pp/document-stock-cost-inputs.ts` only if history lacks a field.
- `pp/document-stock-executor.ts`: `partReturn` in the review; sentence at :256 becomes "Restore 2 of 7 and reverse 10.00 of the original cost of sales…".
- `pp/inventory-posting-service.ts`: version lists (~2856-2872), return posting and `documentFacts` (fact line = slip line).
- `docs/architecture/posting-kernel-guarantees.md`: the rows naming the two indexes, same commit.
- Existing controls to retarget, never drop: `x9-return-source` (0100), `x9-valued-unique` (0104), `cos2-put-back-not-counted` (0215), and the
  direct assertions in `test/postgres/document-stock-return.test.ts:342,386`: a duplicate must still be refused, now by the sum rule.
- `test/unit/fixed-asset-depreciation.test.ts:164` lists reason codes ending in Mirror/Reversal. The new code must not end that way, because it is not a copy.

### Slice 2: every reader counts quantity, not yes/no
- `cm/item-flow.ts` `stockSettlementRead` (:255-330) also returns the return line's entity, quantity and slip-line link, or "whole" for v3. Its users:
  `cm/surface-list.ts:979`, `packages/runtime/src/semantic-query-gateway.ts:2526` (authorize the new fields too), `pp/reservation-line-figures.ts`,
  `pp/reservation-order-line.ts`, `cu/reservation-source.ts`, `cu/published-stock-access.ts:375-432`, `pp/module-runtime-interpreter.ts` `figureStockTotalSql`.
- `cm/line-stock.ts` `lineStockPosition` (returned quantity per slip line), `pp/line-stock-hold.ts` `slipLinesOf`; TAKE-QUANTITY-1's `pp/line-stock-position-read.ts` (Put back column).
- v3 answers must stay identical.

### Slice 3: a person can click it
- `cu/apply/line-stock.ts` `mint()` (~700-1230, bindings :1018 and :1048): new designs get the return line list and v7. `cu/line-stock.ts`, `cu/render.ts:3033`,
  `cu/published-posting-requirements.ts:255`, `cu/published-stock-access.ts`: reading return lines goes with reading the return, as slip lines do today.
- `pp/line-stock-draft.ts` put back (:625-760): accepts `quantities:[{lineId,quantity}]`. `packages/runtime/src/semantic-operation-gateway.ts:2788` admits it for the put-back operation too.
- `apps/web/src/take-quantities.ts`, `surface-composition.ts:4793`: the same boxes as Take, filled with what is still out. No second component.
- The AI drafter uses the same Customize change ("Lines take stock"); no new change kind.

### Slice 4: later
- Offered upgrade for published v3 designs: adds the line table; old whole returns stay whole and count in the sum.
- SUPPLIER-RETURN-1 adopts `stock_returned`, `stock_part_minor` and the sum rule with its own effect.

**Parallel:** slices 1 and 2 share no product file if slice 1 lands the schema file `cm/document-posting-schema.ts` first (one small commit), so
they can then run side by side. Slice 3 follows both. **Hard rule: nothing may publish v7 before slice 2 is joined.** Until then Customize does not create
v7; kernel tests use a fixture. Slices 1 and 2 need the full independent review: money and stock.

### Rules to keep
Append-only facts; frozen cost; one entry per transaction; one lock order (item+place, slip header, original movement ascending); the kernel decides again,
whatever the page says; company scope on every read; nothing in plain code names an industry.

### Controls that must go red

| Control | What it removes | What must fail |
|---|---|---|
| `return-part-last-cent` | rounds each part alone | case 1 gives 999 |
| `return-part-over-issued` | the sum in the trigger | direct insert of 6 on 5 out is accepted |
| `return-part-race` | the lock on the original row | two direct transactions of 4 on 7 both save |
| `return-part-not-a-receipt` | uses `stock_books_write` | the clearing account is credited |
| `return-part-old-cost` | uses today's average | case 8 gives 1200 |
| `return-part-replay` | puts "what is left" in the digest | retry of return 1 after return 2 is refused |
| `return-part-receipt-in-use` | the old any-return test (0165) | the receipt under 5 still out can be reversed |
| `return-part-job-count` | the old any-return test (0215) | the job page says no parts are missing |
| `return-part-job-cost` | the job on the credit line | job cost stays 35.00 |
| `return-part-held-release` | the part branch in release | a held part releases 35.00 |
| `return-part-slip-line` | stores the return line's ID in the fact | a bill still offers 7 |
| `return-part-demand` | the quantity in planning | an order for 7 shows demand 7, not 2 |
| `return-part-other-slip` | the link check | a line of another slip is accepted |
| `return-part-whole-unchanged` | lets v3 be short | an old design returns less than the whole slip |

### Clicked journey
Extend `test/helpers/owner-clicks-distribution.ts` and its test, starting from a blank company:
1. Order 10 of an item that cost 5.00. Take 7 and post. Bill the 7.
2. Press Put back. The box shows 7. Type 2, post. The line shows ordered 10, taken 7, put back 2, still to take 5. The bill shows credit due for 2.
3. Put back 6: "Only 5 is still out, not 6." Nothing changed.
4. Put back with the box untouched: the 5 come back. The slip offers no more put-back.
5. Stock is back at its first quantity and value, cost of sales is 0.00, the trial balance and the stock check both agree.
6. The same on a job: take 3 for 10.00, put back 1 three times. Job cost shows 6.67, 3.33, 0.00.

## 5. Not settled by reading
- Speed of the sum on an item with very many returns; the new index should be enough, but measure it.
- Whether any stored test snapshot depends on the exact definition of the two indexes: only a full CI run shows it.
- Whether the archived-job refusal is reached before the kernel in every path. The button already needs a live record; a direct post was not traced.
- SUPPLIER-RETURN-1's real code, because it is not on origin. Compare its cents formula with point 4 when it appears.
- The "credit due" text in journey step 2 belongs to BILL-TAKEN-1's follow-up; drop that check if it is not joined yet.
