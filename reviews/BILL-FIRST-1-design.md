Verdict: REVISE
91ca5daa0706d3818bd690c9bd70fa9afeff561b

Read only, no tests run. The direction is right (general blocks, one transaction, ordinary doors). Points 1 to 7 need a decision in the design; 8 is small but about money. Line numbers are those of 91ca5daa0.

## Points, by weight

1. **An item that moved after the arrival's day cannot be received by the chain at all.**
   - Case: 20 filters are on the shelf and 3 were taken on 14 December at 09:00. The paper says 10 filters at 12.00 came on 10 December and is entered on 14 December. Set to 10 December 00:00 the arrival is refused by the cost order; 14 December becomes 00:00, before the 09:00 take, and is refused too; 15 December is the future. No day works, and the 120.00 cannot be entered. The same with two papers in the wrong order: once the one of 12 December is booked, the one of 10 December for the same item is refused. `stockBack` 30 changes nothing.
   - Code: `stock_require_append` (0299:371, called from `stock_books_receive_whole` in 0261) raises `stockAccounting.costOrder` for any later valued movement of the item; the same rule is in `document-stock-cost.ts:210-226`. By hand a person can type a time after the last movement; the chain's 00:00 cannot. The lane's proofs only use new items (REED, LATE7, LATE8, LOOSE).
   - Cure: 00:00 stays where none of the items moved on or after that day; if one moved on that very day, the time is right after its last movement (for today: the moment of the press). State in the design that goods cannot be dated before the item's last movement, and let the refusal name the earliest day that works. The owner should know the consequence: goods of 30 November whose item moved on 1 December cannot be booked in November. One proof on an item with older stock and a take after the arrival's day, one with a take on the same day.

2. **"Mark ready" is the move that records progress, and that is refused as a step.**
   - Case: the arrival made by the chain is marked ready without `progress_apply`. The arrival has no live link to its order line: the bill of 120.00 is then refused (`billClaim.originAmbiguous`), the order still shows 10 to come, and the cap against receiving 13 on an order of 10 was never asked.
   - Code: `lifecycle-receive.ts:88-101` (`apply: 'Mark ready'`); `linked-step-admission.ts` rule M7, "A move that records progress cannot be a linked step yet"; `stepListProblem` in `linked-step.ts` refuses a move after an action. The design lists Mark ready as allowed and names neither rule.
   - Cure: say that a move of a record made in the list goes through its own operation (`#invokeOne`) with progress and its cap, and lift M7 and "moves first" only for such records. A test and a control: the allocation stands, and too many is refused.

3. **"Only where every arrival it clears was written by this very transaction" cannot be read at the moment it is asked.**
   - Case: a bill clears 120.00 of this press and 120.00 of an arrival of last week. When the journal writer asks `ledger_entry_planned`, the bill's `bill_clearing_settlements` do not exist yet. A check "no older arrival among them" finds nothing and passes, so the older arrival's rows are locked after the books row, out of order.
   - Code: `open_item_post_claimed` (0348) writes the claim (without movement IDs), then calls `open_item_post` and with it the writer, and only then writes the settlements.
   - Cure: read the arrivals from the bill's stored lines through the entitlements, or write their movement IDs on the claim before the writer runs. None found = refused. Control: the mixed bill above.

4. **Receiving locks other people's records after the plan.**
   - Case: a job waits for these 10 filters. The chain holds the item and the company's books row and then waits for the job's row; somebody finishing that job holds it and waits for the item. PostgreSQL ends one of the two, or everybody who posts in the company waits. The promise "after the plan no row is waited for but what LEDGER-ENTRIES-1 names" does not hold.
   - Code: `inventory-posting-service.ts:2793` (`waitingHosts`) and `:2847` (`lockArrivalHosts`, `line-stock-hold.ts:2172-2230`, FOR UPDATE).
   - Cure: take both with the rows in `#lockStepList`, before the plan, as `line-put-back.ts` (about :655) does. One two-session test.

5. **A closed ledger month does not refuse the arrival; it holds its entry.**
   - Case: the ledger of November is closed, the stock period is still open. A paper for goods of 30 November is entered on 2 December. The receipt succeeds with a held outcome and no entry; Issue then says "The arrival of these goods still waits for the books. Release it first", about an arrival that the undo has just removed. A list with `moveGoods` and no Issue commits stock without its 120.00, against promise 1. A missing account does the same.
   - Code: 0261 about :957 (`hold_reason` `ledgerClosed`, `missingMap`); `refusal-words.ts:1109`.
   - Cure: in a list, an arrival whose entry would be held refuses, with the month or the missing account named. A test for each of the two reasons.

6. **A bill that needs a yes can never get it.**
   - Case: Issue needs Purchasing lead above 5,000.00 and the paper says 6,000.00. The chain stops and undoes everything, so there is no bill on which Purchasing lead could say yes. Pressing again gives the same answer. An order whose Open needs a yes is the same.
   - Code: BILL-CONTROL-1, "The yes is bound to the stored bill and its lines".
   - Stopping is what the brief asks, and is right; the way on is missing. Cure: the refusal names the way by hand, both ready-made sets keep the buttons for it, and one test walks it to the end. Better, if cheap: the company may choose that the list ends at the drafted bill, which then waits for its yes.

7. **Goods that came without an order cannot be sent back, though the design says nothing there reads the order.**
   - Case: 2 of 10 arrived broken, 24.00. "No orders" offers no way to send them back, and the supplier's credit for goods needs such a return.
   - Code: `goodsBackSource` in `supplier-return-draft.ts` refuses without `postedDeliveryPath` ("Its lines are not received against the lines of an order, so nothing says which order line opens again"), and that path needs the progress link; the draft makes a required "Order line". `open-item-returned-goods.ts` needs the return. In the database only the order-line comparison (0250, restated in 0342) reads progress, and it passes when there is none.
   - Cure: let the arrival stand alone there too (no order line, no progress, quantity still capped by the arrival), with one test: 2 back, 24.00. Or put it under "Out" in plain words and correct the sentence; then "No orders" is not ready for a company that sends goods back.

8. **With `'arrival'`, an order's price can slip past unseen.**
   - Case: the order says 10.00, the arrival and the bill say 13.00 for 10. The bill line's own link to the order line is left empty. Today that is refused (`orderLineMismatch`). With the choice, supplier, item, unit and currency agree and 130.00 is issued; the company's question about a price 30 % above the order is not asked, because a line that names nothing passes unless the company chose otherwise.
   - Code: `bill_issue_exact_review` (0181); BILL-CONTROL-1.
   - Cure: where the arrival line has a live order line and the bill line type has a link to it, the bill line must name that same line. Extend the control "an order hidden by the choice" with the price.

## Take along
- `stockBack` "for all": `enforceBackdate` stands at one place for every movement (`inventory-posting-service.ts:3129`, `:6759`), so the company-wide number would also widen, or with 0 narrow, counts, transfers by hand, merges and unit hand-overs. Let it reach documents that move goods only; the others stay at 7. `sayLateStock` (:6717) uses the same number.
- `farDates.days` is required today; it becomes optional beside `stockBack`.
- The key of `noOther` is missing from the lock order: before the rows, in a statement of its own, so the look after it sees what the other wrote. Name "P-7" only to a person who may read that paper; else "another one". Reading papers the person may not see would need a function of its own and the owner's yes.
- After a void of the bill the paper stays Booked, so the same number is refused for ever. The ready-made sets need a move out of Booked that the rule lets through.
- The arrival's day must be in the digest itself: `figuresDigest` (`step-actions.ts:432-459`) replaces a day with time in the summary by "at the press".
- Stock keys from "every item and place these lines name": where the place comes from elsewhere (a default, the order), the press would say "try again" for ever. Refuse such a list when it is designed.
- Items with serial or lot numbers: say whether the paper carries them, or refuse in words.
- `listEntries` (`entry-plan.ts`) and `issuePlanned` know receivables only and give no plan for a supplier's bill; both need the payable side, and the bill's number series in the plan.
- Say that one bill cannot hold an arrival with an order beside one without: a bill type links to one kind of arrival line, and a kind with progress always names its order.

## Right as it stands
- The owner's example to the cent on a new item: 10 December stock / costs owed 120.00, 14 December costs owed / payable 120.00.
- Two entries with two days in one transaction are possible: each entry is asked for its own day, closed month, start of the books, accounts and balance. The plan replaces only the rule of one entry.
- A lost answer (press key), two people at once (row lock), and a yes that covers what was read.
- Without an order, goods that never came cannot be billed as goods, and an arrival is not billed twice: the entitlement and its settlements stop both. A part billed and a void work from the arrival's cost.
- Rights: every step through its own operation, asked again in the database; no rule, workflow, assistant or company code can start a posting step.
- The closed stock period and the start of the books stay the wall behind the longer limit.
- Rule zero: every block is general; no code names a type.
- No new grant is needed for what the design describes; restated functions keep theirs.
