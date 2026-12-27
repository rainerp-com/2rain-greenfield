# TASKS-MAKING — ten of the forty everyday tasks, a fabrication shop from a quote to its own frame

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/TASKS-MAKING` from `packet/BATCH-277` 3d865036a. Tests and records only: no product file, migration, reader, role, permission, account or tax rule. Every amount below is the text's own and was reached to the cent; what is wrong or missing is about words, people and one press.

## Questions for the owner
1. **Task 35.** A frame we made becomes our own equipment. May it go straight from 1200 Inventory to 1500 Equipment at its cost (96.90), and into the register, by one confirmed act? By hand today it passes through 5000 Cost of sales for a moment, and a person types the 96.90. The accounts used here were 1500, 1590 and 6200.
2. **Finding A.** A person of the shop floor is given a role in one company, and such a role sees only the name, number and unit of an item. To be told what is still owed on an order they must also learn whether the item is kept in stock. May the program use that one fact for them? It is a slightly wider read. The unit alone, which stops them from typing what arrived, is on the open list already and needs no yes.

## Result
| Task | Result | In one sentence | Closed parts used |
|---|---|---|---|
| 11 Quote to order | PASS | 1,240.00 for 4 by one press, once; cancelled, it can be ordered again, once | `declareDocumentGeneration` |
| 12 What 5 frames need | **WRONG** in its undo | 20 and 5, then 16 and 4 as expected; a cancelled work order still says 16 and 4 are to order (B) | `declareStructure`, `declareLineFill`, `declareLineStock`, `declareItemFlow`, `declareJournalCostObject`, `extendLifecycle` with `stock` and `waitsFrom` |
| 13 Request and approval | PASS | 468.00; Omar is offered no yes, Nora refuses with a reason, he changes it, she agrees | none of its own review |
| 16 Receive in two parts | **MISSING** for Omar | 356.00 and 8 to come, 468.00, one arrival back, again; Omar cannot type a received line, the owner can (A) | `goodsBack` for its undo; the rest is the ready-made company's own |
| 22 Freight, matching, payment | PASS | 16.80 and 6.60 of freight, a bar 14.70, a kit 23.10, 491.40 paid; all of it undone and done again | `declareStockCosts`, `declareOpenItem`, `declareOpenItemApplication`, `declareOpenItemPosting` |
| 25 Material | PASS | 409.50 on the work order, 58.80 and 23.10 left; all back, and again | as 12 |
| 32 Part of a project | PASS WITH ANOTHER SET-UP | 1,500.00, 30 %, 3,500.00 to go; more than 100 % is refused; void, 0 % | `declareDocumentGeneration` with `share`, `addDerivedValue` with `kind=made` |
| 33 Frames into stock with numbers | **MISSING** for Omar | 5 at 96.90, 484.50, work order 0.00, payable 75.00, undone and again; five presses, and the owner types each line (A) | `finishedGoods` (`receiveStock`, `sendStockBack`), `declareDocumentGeneration`, `declareStockCosts` |
| 34 Ship in two parts | **MISSING** for Omar | 1 owed, then 0; 1,240.00, cost 387.60; one back is 96.90 and a credit of 310.00; Omar is not told what is owed (A) | the ready-made company's own |
| 35 One frame for ourselves | PASS WITH ANOTHER SET-UP, by hand; the one act is **MISSING** (C) | frames 0, Equipment 96.90, nothing this month, 4.04 the next; undone and again | none |

Closed parts are kinds that wait for their own review and parts inside a kind (`staff-review-kinds.ts`). The everyday kinds (fields, links, lists, stages, approvals, totals) wait only for the opening itself. `declareOpenItemPosting` is on the list that is never opened by name; it comes only with the ready form of a bill or a payment.

## Findings
- **A. A role in one company cannot type a quantity of goods, and is not told what is owed** (16, 33, 34; money and stock stay right, nothing is written). What a person sees: at a received or finished line “Enter a positive quantity in the selected item's base unit.”, though 2 EA is right; on an order “Order lines taken and still owed Not shown to you.” What is right: the line is saved, and 1 is owed. Checked twice: with the role as rows, and with the same role published live and given by the owner's signed decision, which names one company and must (`0118`, `company_mode` `required`). General block: what the program itself reads of a shared record for a check or a figure, for any trade that receives goods. Where: `module-runtime-interpreter.ts`, `#authorizeValidationReads` and the linked operands near 14056 ask for the whole item, though `item_base_unit` stands in `shared-names.ts`; `line-stock-position-read.ts`, `itemFacts`, asks for the item by `item_get`.
- **B. A cancelled record still asks for goods** (12). A person sees on the cancelled work order “Steel bar: 16 EA still to order.” Right: nothing. The store's own list is right (Committed 0), and no order is offered from there. General block: what is still to order for a record (WAITING-STOCK-1, PART-FOR-JOB-1), for a cancelled repair as well. Where: `ordered-for-read.ts` 410 works `toOrder` out without asking the stage it has just read.
- **C. From stock to our own equipment** (35). Refused: `fixedAsset.costLineRefused`. General block: one confirmed act for a made or bought item (part 11 of the map), for a rental yard's new loader as well. Where: `platform.fixed_asset_register` (0344) takes only a posted debit on an equipment account; `fixed-asset-service.ts`, `bookkeeping/fixed-assets.ts`.
- **D. A second account of the kind “expense” stops every bill that charges one** (task 1 as the text says it; met in 22 and 33). With 6200 Depreciation added as `expense` the carrier's bill is refused: `ledger.ambiguousRole`, “More than one active account matches this posting.” Right: the bill goes to 6000. Way round, used here: 6200 as `other_expense`. General block: which account of a kind a bill uses when the company has several. Where: `open-item-capability-executor.ts` 2806, `ledger-refusals.ts`. For TASKS-BOOKS.

## Set-up that differs from the text
- 11, 12: an order or work order is cancelled only once it is open, so it is opened first. 12: the parts button fills an empty list, so for 4 the two lines are taken off first. “On hand” is read on Stock by item.
- 16: “to come” is On order on Stock by item. The undo is a return to the supplier.
- 32: Design 1,000.00 and Build 4,000.00 (the text names no split); 80 % more is asked as “up to 110 %”. “3,500.00 to go” is one figure through the total of what the button billed; without it each phase says its own.
- 33: one finish for each number; five numbers in one press are refused: “... one line at a time: one item, one quantity. Take the other lines off.” The cost stands in 5000 and 6000 until then and comes back.
- 35: an order to ourselves that is never billed takes F-005 (a work order holds its parts, and “cannot hold numbered stock yet”), a journal moves 96.90 from 5000 to 1500, and that journal is put in service.

## Set up by the test, not by a person
- Tasks 1, 2, 3 the short way. The owner's 60,000.00 is not posted, so the bank stands at -491.40.
- Nora is the demo's manager in the owner's seat. Omar and Priya are the demo's other person with one role at a time: both roles pass the form of a role and are given as rows, because each would be a change of its own of about 2.5 minutes.
- The month is the last one that has ended with a 30th day. The program's own clock, the day of the books and the moment a cost joins stock are moved day by day; other clocks of the database are not.
- The code of a review that a page fills in for “Add cost to stock” is read from the same plan function.

## Gates
- PostgreSQL 16 (en_US.UTF-8), Node 22.24.0: `tasks-making` 18 of 18 (17 parts and the outer test), 506 s alone. Two earlier green runs, 577 s and 555 s; the drafts are now made in a second process while the application starts, no check was dropped. One database of 2,048 MB; its peak was not measured.
- Typecheck, eslint, prettier, `regen-shared --check`, `pack-postgres-shards --check` (shard 729, provisional): green.
- `repository-hygiene`, `test-reachability`, `ci-tiers`, `pack-postgres-shards`: 68 of 69. Red: `matrix lock and legacy-process waits fail busy at their bounded deadline`, which needs a real Docker, for the orchestrator to run.
- No control: nothing of the product changed.

## Not verified
Hosted CI; the pages by clicking (a press here is the operation its page sends, payments go through the page's own form); a file or a paper; the depreciation of the next month really posted.

## Filed
- Omar gets “Access denied” on Stock by item and the Buying worklist, also with the reads of sales, counts and shipments added; which read is missing was not looked for, the owner reads the list here.
- “Cost-object reporting since” names the real day, not the day the cost began.

## Test it yourself
1. Give a colleague a role in one company with goods receipts. They type a received line with 2 EA: refused. You type the same: saved.
2. Open a work order with parts nobody has, cancel it, read “still to order”.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/tasks-making.test.ts` (about 9 minutes here).
