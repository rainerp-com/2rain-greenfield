Verdict: ACCEPT
fed57069ae41c05ab81650e17bbd2c5b3e30a65a

Read with git show, diff and grep only, against 2d55460ef. No test was run by the reviewer; times and green counts are the lane's.

## Blocking
None.

## What was checked
- Tests and records only: nothing under packages, apps or db differs. ci.yml holds the same shards plus 595 and 596. No older assertion is removed. `proof-world.ts` splits a change above 100 members (refused before) and leaves out button IDs that the service gives itself; `stocked` only gains an option.
- Figures worked out again, all as the record has them:
  - (a) 2 x 20.00 + 64.00 = 104.00. (c) 2 x 2 = 4, 2 x 8 = 16, 2 x 4 h = 8.00; 4 less 1 on the shelf = 3 to order.
  - (d) Mon A 8; Tue A 4, C 4; Wed B 6, D 2; Thu D 2; C 2 days spare, D 0. 8 less 5 = 3, finished 0, opened again 3. (e) 0.5 x 30.00 = 15.00.
  - (i) 2.5 x 40.00 = 100.00; 200.00 less 10 % = 180.00 + 9.00 = 189.00; 600.00 on 4500; 150.00 less 45.00 = 105.00.
  - S40: 330 + 3 x 90 = 600.00; 4 days 330.00 (below 360.00); together 930.00. S5: 1 July + 30 = 31 July; 5 July + 14 = 19 July.
  - The totals of PROOF-2-list.md add up: 44, 41, 41, 126.
- Time: 877 s and 326 s, both under 1,068. No dependence on the hour or on midnight found: the plan starts at least 8 days ahead, the days of today are compared with "not before", the clock of work starts 20 days back.
- No real business name. No product code, so no industry word in it.

## The places of the four faults (all four are the program's, not the set-up's)
**(5) The opened record without its unit.**
- `packages/canonical-model/src/opened-record.ts:51-62` (`comesBackBy`) and `:64-88` (`openingStep`): only Return and Exchange know what is booked; a move answers `booked: null` (line 87). Hold, Confirm and Hand over are not opening steps at all. `packages/customization/src/opened-record.ts` (`bookedLinks`) therefore offers no link to the booked thing on a move.
- Written once, at the press: `packages/postgres-provider/src/opened-records.ts:511-520` (`linksOfOpened`). Nothing fills it later.
- Same fault: every move that opens a record on something that books, also when the booking is held before the move; and an exchange does not change what an earlier opened record names.
- A set-up that lets only an agreed hire book makes this certain, but the other order would not cure it.

**(7) The exchange of another kind, without a reason.**
- `packages/customization/src/booking-slot-exchange.ts:311-333`: the choice is the whole list (line 323, no filter) and the note is `required: false` (331). The setting itself (`slotExchangeChoices`, top of the file) has no place for a kind or a reason.
- `packages/postgres-provider/src/booking-capability-executor.ts:1184-1185` refuses only the same unit. `db/migrations/0293_booking_corrections.sql:375-377` (`WHEN 'swap'`) refuses only the same unit or a wrong stage. The last one is where every door passes (page, assistant, before and after the hand-over).

**(10) The transfer refused with INVENTORY_STOCK_ACCOUNTING_INCOMPLETE.** Checked with care, because `stock-accounting-rails` has a green transfer in such a company. It is green only because the test's own release puts a `stockBinding` on the operation (as `test/helpers/mirror-undo-world.ts:97-110` does). The shipped operation has none (`packages/domain/src/inventory/definition.ts`, about 1650-1690) and no form of Customize sets one, so the page's press is the same as this test's and is refused too.
- `packages/postgres-provider/src/stock-accounting-approval.ts:11-12`: no binding, no approval.
- `packages/postgres-provider/src/inventory-posting-capability-executor.ts:513-521`: the transfer branch passes only that; the adjustment beside it uses `#approval` (555-568), which makes its binding itself where the company keeps stock in the books (`stock-difference.ts:178-232`). That is the pattern for the cure.
- `packages/postgres-provider/src/inventory-posting-service.ts:3582-3595`: without an approval `stock_finish_legacy` is never called, so no neutral outcome is written; the check at commit refuses (`db/migrations/0299_stock_differences.sql:138`; words at `inventory-posting-service.ts:13851-13858`).
- `stock_finish_legacy` already writes the neutral outcome (`0164_stock_books_ship.sql`, from 411), but it wants the binding in the release (426-432). A binding made by the program needs that line to accept it, as `stock_finish_difference` does.
- Same fault by reading, not run: the built-in goods receipt (`receiving-capability-executor.ts:498`) and the built-in shipment (`fulfillment-capability-executor.ts:345`) take the same way. "Put away" in the Warehouse opens this same transfer document.
- The other half, "Kept at" of a saved record: `module-runtime-interpreter.ts:23448-23460`; a link is never in the writable set of an update, for every record type.

**(12) The credit of a bill with two income accounts, all off one.**
- `packages/customization/src/linked-document-draft.ts:1614-1636` (`lineCreditOf`): line by line only where the bill has one account and no line role. `:1606-1607`: the credit made instead allows one account.
- The posting already allows a lined credit several income accounts (`packages/customization/src/open-item-posting.ts:44-47`), so the cure lies in the draft and in what a credit line may name.
- It is a known limit, not a slip in posting: the form says it (`LINE_CREDIT_LEFT_OUT`, line 1639, shown at `apps/web/src/component-registry.ts:5090`). The money is still off the wrong account, and nobody is told when the credit is written.
- Same fault: a supplier's bill whose lines choose between cost accounts has no credit line by line at all (`direction === 'receivable'` in the same function; `STAFF_CREDIT_ROLES`, `packages/canonical-model/src/record-members.ts:431`).

**The yes/no that starts from another record:** `packages/customization/src/starting-value-offers.ts:91` gives `boolean` where adding a field knows `yesNo`; used at `apply/declare-starting-value.ts:115`. The kind is not missing, its name is wrong.

## For the lanes that repair them
The tests say "TODAY WRONG" or "A GAP" with "Expected" beside it. A cure turns these red by itself: (10) the transfer, and the yes/no. These stay green after a cure that is a new choice, until the lane adds the choice to `proof3-company.ts` and turns the assertion: (7) kind and reason; (12), because the test chooses Revenue itself; (10) "Kept at"; (8); and (5) if the cure is opening on Hold instead of filling the link.

## Filed
- (f) "also once it is held and out": the test reads the check after Confirm, not after the hand-over. True by the code above.
- (g) "no delivery and collection job": the set-up leaves out the step for a collection job, and the exchange already opens the check (one step opens one record). The empty list shows that nothing comes by itself, not that nothing can be set up.
- `proof3-cured`: the title of S5 says 1 July is due 15 July; the test and the record have 5 July and 19 July.
- `proof3-refusals` calls the shares on a bill of two accounts "TODAY WRONG"; the record calls it a gap (11).
- PROOF-2-list.md: MAKE 21 stands under "Wrong today" though its row passes; REPAIR S18 is counted as whole while its row still reads "but for the role".
- Record (12) asks that the credit should say so: the design form does; the credit itself does not.

## Runs wanted
- `repository-hygiene`, the matrix lock test, with a real Docker.
- In the full run: every other proof-* and proof2-* file that uses `proof-world.ts` or `proof-hire-stock.ts`, and the hosted time of shard 596 (880 s estimated, 188 s below the limit).
