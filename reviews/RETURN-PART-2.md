Verdict: REVISE
77dd066f99cea05e7096d5ec81016d01a32c48c8

First round. Base BATCH-254 27350d567. By reading only, plus pure scripts of my own; nothing ran against a database.
The stock quantities, the cents, the locks, the second place and the migration are right. Two things in "what is still owed" are not.

## Blocking defects

### 1. "No" also closes goods that were not owed, and then swallows a later raise of the order (high)
`packages/canonical-model/src/line-stock.ts:1744-1749`; the same rule in `module-runtime-interpreter.ts` `figureStockTotalSql` (`backAgain`) and `reservation-line-figures.ts` `shippedOf`.
`notAgain` is always the whole returned quantity, also when the order did not owe those goods again. I ran `lineStockFigures` on it:

| ordered | taken | back "No" | still owed | right |
|---|---|---|---|---|
| 5 | 7 | 2 | 0 | 0 |
| then raised to 6 | 7 | 2 | **0** | 1 |
| then raised to 7 | 7 | 2 | **0** | 2 |
| then raised to 8 | 7 | 2 | **1** | 3 |

Two ordinary ways to get there:
- Ship 7, the customer lowers the order to 5, the page says "2 to put back". 2 come back; "No, they are no longer owed" is the only true answer.
- Ship 7, 2 come back "No", and a person lowers the line to 5 so that the order and its bill say 5.

The customer then wants 2 more and the line is raised to 7. 5 are with the customer and 7 are ordered, but the page says 0 owed, Take says "Nothing on this record is left to take from stock", planning demands 0 and nothing is held. No reader disagrees, so nobody is warned. To get 2 a person must type 9, and is then billed for 9. The record promises "take again by raising the order".
**Fix:** only what the return really left owed may be closed. For example, store the closed quantity per return line at confirm (ordered less out after the return, never more than the part, never below zero), and settle what a later lowering of the line does to it, so that a raise after a lowering counts in full. Every reader must take the same number.
**Test:** both paths above, then raise to 6 and 7: owed 1 and 2 on the page, in Take, demand, hold and the shipped figure. The unit test at `line-stock-part-returns.test.ts:188` stops at 5 and never raises.

### 2. Rolling the change back turns every part return into a whole return (high; one click)
`packages/postgres-provider/src/customization-service.ts:5915` (`rollback`), `line-stock-guard.ts:152-157`.
"Roll back the latest change" keeps the rows and restores the old design. That design's return has no lines, so every reader asks only "is there a confirmed return?". The guards in `rollback` (open items, signatures, permissions) do not look at stock returns, and the added storage is of the kind that may be reversed.
Scenario: ordered 7, taken 7, 2 back "No", then roll back. The slip now reads as wholly back. The order owes 7 again although 5 are with the customer; Take prepares 7 more, planning demands 7 and the hold takes 7. The "No" is forgotten. The other 5 can no longer come back: `inventory_return_basis` (0231:185-189) refuses a second return under a whole-return design.
The stock ledger itself stays right; what is owed is wrong by the whole slip, silently.
**Fix:** refuse this rollback in words once a confirmed return has its own lines (and any other route to a design without them), or let every reader count the stored lines whatever the design says. The refusal is the smaller one.
**Test:** upgrade, part return, rollback: refused, and the figures unchanged; before any part return it still rolls back. One control that removes the refusal. The packet has no rollback test and the record does not mention rollback.

## Non-blocking notes
- **Money, please fix in the same round:** the "Bill lines" button bills each line's full stored amount. 7 x 5.00, 2 back for good, not billed yet: the invoice is 35.00 for 5 kept. This is the older rule and Customize says so, but the return review and order page say only "Nothing is credited", which reads as "nothing to do". One sentence is enough until BILL-TAKEN-1: "The order still bills the ordered quantity; change the line if fewer are to be billed." That advice is only safe after defect 1.
- Damaged place named on an order line: Take ships it, and the hold holds it (`line-stock-hold.ts` `freeAt` does not read the status). It needs a person to choose that place on the order; no list offers it as available, no Take or re-hold moves there by itself. Medium-low, as before the packet. Own follow-up: refuse, or warn, when a sale line names a place that is not Usable.
- A wrong "No" on a confirmed return cannot be undone, only worked around by raising the order, which raises the bill.
- With "No" and no place, a hold can still be placed for the rest of the order, but the hold sentence is only shown for "Yes".
- `line-stock-position-read.ts` `billedLines`: it checks the reader's right only for bill types with a button released today, while the database function returns lines on any live bill. A line on a bill of a type whose button was removed can be named to a person who may not read that type. It shows only that a bill exists; no number, amount or customer.
- `take-quantities.ts` `placesOf` turns every read error into "no places", so the choice disappears without a word. Say that the places could not be read.
- "The company's own places": where Location is shared by companies, all places are listed. Right for that design, but the words are wrong there.
- After an upgrade, an old return still waiting (no lines) returns everything still out and has no answer; it counts as "owed again". Safe, and worth one sentence in the record.
- The clicked journey installs a prepared design; the click on the change itself is covered by `staff-part-returns*.test.ts`.

## Checked and right
- **Cents**, by my own arithmetic: 23.33 for 7 in parts 2, 1, 4 = 6.67, 3.33, 13.33; 10.00 for 3 = 3.33, 3.34, 3.33; 0.01 for 3 = 0, 0.01, 0; zero cost = 0. 60,000 random issues in random parts: the parts always add up to the issue, none negative. The clicked journey: 4 left at 13.34, cost of sales 16.66. The part uses the cost it went out at, so a later cost change moves nothing; another place moves no cent.
- **Two at once:** the draft locks the order and the slip; one return waits per order; posting locks item and place, then the order, then the original movement, and sums again under that lock. Two returns, or a return against a Take, cannot bring back more than is out. A bill or a credit moves no stock.
- **Discarded returns** are ignored by every reader. The page, Take, demand, hold and shipped figure use the same rule in every case I computed (so all share defect 1).
- **The other place:** another company's, archived, or Usable is refused at draft, review and posting; made Usable after the draft is refused at confirm. The database takes another place only if the confirmed return names it on that line.
- **Migration:** both replaced functions differ from their last live bodies (0231; nothing in 0232 to 0236 restates them) only by the place. Every older clause, search path and right is kept. No new grant to a runtime role. A new design needs it, an old one runs unchanged on it.
- **Upgrade:** old whole returns stay whole; unvalued companies take the quantity-only path; nothing is upgraded without its owner's own change and approval. No new permission. Cost is not shown on the slip or return page.
- **The removed guard protected nothing:** both callers of `stillOut` test the state and `returned` first. Removing it is right, and the control's text occurs exactly once.
- **Controls:** all 7 new ones have their text exactly once and break a real protection. The four re-pointed ones are the same mutation; only the file name changed. None is empty. Missing: a control for each defect above.
- Generic: no trade word in runtime code, the assistant can draft the choice, no owner ruling was taken.

## "Found on the way": the reading is right
- `addForeignKey` checks the rows that are there as `north_star_module_materializer`. Row security is forced, and that role gets a read policy only on facts, company-owned tables and the company master (`module-storage-materializer.ts`, about 2367). A shared table looks empty to it, so any row that already has a value in the new link fails the check.
- **Who:** any owner who adds a link to a shared Location, Item or Party on a type in use. A new optional link that is empty on every row should pass; it fails when a row has a value, and the release check's own probe rows are enough. It fails loudly at go-live, with nothing wrong stored. A link to the same company-owned type is not hit, which is why `customize-link-later.test.ts` is green.
- **Narrowest cure:** give that one role the same read policy (this tenant and environment, SELECT only) on the *target* table of the link being added, from inside `addForeignKey`, and add it to the expected catalog. No right for runtime roles, no INSERT. It is a new read right for an internal role, so the owner or orchestrator must rule; its own small packet with a test on a type with rows. Do not skip the check of existing rows.

## Join notes
- **Numbers that clash with BATCH-256 (ed1214fc2):** migration 0237 is taken, next free 0241. Reader 147 is taken (`LAYOUT_FILL_SURFACE_READER`), next free 152; `reader-rungs.ts` merges without a conflict, so nobody is told. Shards 221 to 225 are taken, up to 247. Move the five controls that name the 0237 file with it.
- **Text conflicts with BATCH-256:** `ci.yml`, `pilot-composition-root.ts`, `component-registry.ts`, `package.json`, `linked-document-draft.ts`, `record-additions.ts`, `run-matrix.sh`, `expected-red-live-target.test.ts`, `reachability-producers.ts`. Regenerate the snapshot; add up the classified-control count.
- **Functions:** no other packet named restates `stock_return_within_issue` or `inventory_part_return_matches`. Whoever does later must keep the place clauses.
- **CREDIT-PART-1** (in BATCH-256): do the two JOIN marks (`line-position.ts`, `owner-clicks-put-back.test.ts`). The filled-in credit draft (ROUND-254) is then owed.
- **BILL-TAKEN-1:** shares `line-stock.ts`, `line-stock-position-read.ts`, `take-quantities.ts`, `line-position.ts`. Its `stock_line_out` must count ordered goods out less all that came back, whatever the answer. Its 0231 and readers 145, 146 are taken.
- **LOT-SERIAL-2:** its `quantitiesOf` returns a list of parts per line, and `draftPutBack` here reads one text per line; they share that function. A part return must carry the slip line's lot or serial. Its 0237 and readers 147, 148 clash.
- **SUPPLIER-CREDIT-1:** restates `inventory_return_basis` (0239), renames `inventory_reviewed_movements` and `stock_book_document` to `..._v7` behind a wrapper, and adds `documentStock/v8`; this packet's place stays v7 only. 0237 to 0240 and reader 147 clash.
- **MERGE-RECORDS-1:** restates `inventory_reviewed_movements`, `stock_book_document` and `stock_books_reconcile` (0238), not the two here. If it runs after SUPPLIER-CREDIT-1 it overwrites that packet's two wrappers without an error; it must then restate the `_v7` bodies. It also re-points three RETURN-PART-1 controls in the same file as this packet. Test a part return to another place after the item was merged.
- **BOOKED-STOCK-1:** shares `inventory-posting-service.ts` and the interpreter; its 0231 needs a new number. Set-aside goods must stay out of its holds too.

## Not verified
No test, build, control, browser or database ran. Defect 2 and "Found on the way" are read from the code, not reproduced. The lock order of a return against a bill, a credit or a stock count at the same moment was followed in part, not proven. The other packets were read only for functions, numbers and shared files.
