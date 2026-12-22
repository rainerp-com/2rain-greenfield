Verdict: REVISE
Reviewed: 948383df3e5d6f27fb9936d1093578d5601717ca (docs/design-notes/SUPPLIER-CREDIT.md), checked against the code of part A at ee28fed2bb5fa0f502617a54e421e52cb4d3a634.

# SUPPLIER-CREDIT-1, design read: GO WITH CHANGES

The main idea is right: goods leave at the cents they came in at, the clearing account waits, the credit clears it, and only the difference goes to "Price difference". Part B may be built after the design note says the ten things below. Change 2 is a defect in part A, which is already written.

## The entries by hand (10 at 5.00, 4 back)
| Step | Debit | Credit |
|---|---|---|
| Arrival | Stock 50.00 | Clearing 50.00 |
| Bill | Clearing 50.00 | Payable 50.00 |
| Return | Clearing 20.00 | Stock 20.00 |
| Credit of 18.00 | Payable 18.00, Price difference 2.00 | Clearing 20.00 |
| Or credit of 22.00 | Payable 22.00 | Clearing 20.00, Price difference 2.00 |

After 18.00: stock 30, payable 32, difference 2, clearing 0. After 22.00: payable 28, difference -2, clearing 0. Both right.
3 at 3.3333 (10.00) credited one by one clears 3.33 + 3.34 + 3.33 = 10.00. Right only while no credit is voided (change 1).

## Required changes
**1. Cents after a voided credit.** Void the second of those three credits (3.34) and enter it again: the formula now gives 3.33, the total is 9.99 and clearing never reaches 0. If the first is voided while the second stands, the total becomes 10.01. Clear instead "the cents due for all live credited units including this one, less the cents live credits already cleared", so the last part takes what is left. Test: void the first and the middle credit, then credit again.

**2. The bill for the rest can become impossible (part A, already built).** 2 at 1.335 arrive at 2.67; one unbilled unit goes back at 1.34, so 1.33 waits; the supplier's bill for the other is 1.34 and 0181 refuses it for ever (`billClaim.partialCost`). "A bill after a return is for what is left, exactly" is therefore false whenever cents do not divide this way. Let the unbilled return leave the rest at quantity left x unit cost, rounded once, and take the other cents itself (all of them for the last part); the stock line, the settlement, the frozen cost and the check of 0231 must use the same figure. Test with 2 at 1.335 and 4 at 1.335.

**3. The refusal on a moved average, and its way out.** Ledger totals stay right in every case I worked, and item value never became "Unstated" inside the books. But one rounding cent blocks the last units: 3 at 3.335 (10.01), two sold at 3.34 each, 3.33 left, the last goes back at 3.34 and is refused. "Send back fewer" does not help there, and "put back what was taken" is no answer for goods that were sold. Name a way out that works and test it, for example: send back the others, take the last out with "Take stock" at the value stock holds, and use an ordinary typed credit for it.
The rule also allows odd averages: 10 at 5.00, 6 sold, 10 at 8.00, 10 sold leaves 4 worth 28.57; sending 3 back at 5.00 leaves one unit at 13.57. Show the value and average that remain in the review before Confirm. The note must also say why this return does not follow the kernel's rule `COST_LAYER_PART_CONSUMED` (no receipt reversal after a later issue).

**4. Undo, and a supplier who sends new goods instead of a credit.** "Receive again as a new arrival" is wrong for billed goods: the new arrival waits for a bill that never comes, the return waits for a credit that never comes, and the old bill can never be voided. Add a "put back" of a sent-back line at its own cents against the clearing account, never more than what is not yet credited, using RETURN-PART-1's line shape. If that is left for later, say it plainly before Confirm and list both waiting amounts. For unbilled goods a new arrival is fine.

**5. Where a billed return is stored.** The table `stock_clearing_returns` of the design was not built: part A stores an unbilled return as a settlement and refuses a billed one. A billed return cannot go into `bill_clearing_settlements`, because its units would exceed the arrival's and `bill_lock_receipts` would raise. Name the new append-only table with `billed` in it, and give the credit its own reason code: under `openItem.issue` the bill rules would refuse it, and 0182 would treat its void as a bill void. `bill_clearing_reconcile` (0180) must change too: clearing = still to be billed less credit expected, shown as two figures.

**6. Lock order.** The design states none, and one natural order deadlocks: a credit that locks the return first and then the bill it lowers meets a bill void that locks the bill first and then the arrival's clearing row. Write this rule: credit record, then the bills it lowers, then the clearing rows of the arrivals in ascending order, then the closed-through row; read again after the lock. The return takes its stock locks, then order lines, orders and receipt lines in the bill's order, then the clearing rows. Under that lock `billed` frozen at the return is safe against an issue or a void at the same moment, and two people crediting one return are safe. If billed or not billed differs from what the review showed, refuse with "review again". Test both races.

**7. The account can be reached by other ways.** Posting rules, counter accounts, bills, credit choices, Customize and the assistant's drafts do not offer the role. But a manual or opening journal can post to it, and the fixed-asset register accepts any account of class expense for depreciation (0191, 0206), which includes this one. The owner's approval was only for returned billed goods. Let the ledger writer refuse this role without the credit's own claim, as it does for the stock accounts, with a control for a journal and one for depreciation; otherwise the owner must be told and agree.

**8. The permission text.** It is the same mechanism as Take and Put back, and no grant row changes. But a role that holds every permission gets it at its next assignment, so "held by nobody until the owner names it" is false. Either mark it to be given by name only (the existing block of 0216), or correct the design and the approver's text.

**9. Checks the credit must state.** Same company, supplier and currency as the order; amount above 0; not dated before the return; quantity at most what was sent back less live credits; no void of the bill while a billed return stands, checked after the lock. Show other unused credits of that supplier, so the same goods are not credited once by a typed credit and again by this one. List returns the supplier refuses to credit, because they wait for ever.

**10. Every reader of a stock movement, and companies without stock in the books.** A new movement effect unknown to `inventory_value_costs` (0225) or `inventory_book_history` (0221) hides the whole company's stock value. The design names two reconciliations only; list all: the check in 0168, `inventory_reviewed_movements`, `stock_require_append`, `stock_book_document`, `stock_movement_complete`, `stock_ship_relief`, `stock_release_hold`, `stock_books_reconcile` and the TypeScript replay. Or reuse an existing effect. Also say what happens when stock is not in the books, or the arrival came before they began: goods move at their arrival cost, no journal, nothing waits, "The goods sent back" is not offered, and the refusal has its own words (today it would be `returnAccount`, which misleads).

## Section 1 of the design
- 1.1 True: the released app has no `stockBinding`; the built-in bill has no ledger. The record must say the billed case is for Customize documents only.
- 1.2, 1.3, 1.4, 1.5 True (0164, 0169, 0181; 0231 accepts only an issue as source; partial claims are refused).
- Roles: true that only the reserved name existed. Permission: true except change 8.

## Worked and found sound
- A second arrival at another price: each return uses its own arrival's cents.
- Bill voided before the return: then the goods are unbilled. Bill paid before the credit: the credit stays open for that supplier.
- Return dated before the bill: clearing is only temporarily odd. Before a later sale: refused by the cost order. Closed period: refused in words.
- Payables, ageing and statements change only with the credit, and agree. Another currency works per currency, given change 9.
- Freight and landed cost are not in the posted cost of these receipts, so they cannot move the return's cents. If that is ever built, returns need their share.
- An existing company gets nothing by itself: a person adds the account, with their right to do so. Code 5100 may be taken; two active accounts of the kind are refused as ambiguous.
- Part A changes nothing I could find for a release that does not bind its receipts.
- Nothing is specific to one industry.

## Join traps
- **CREDIT-PART-1**: renames `open_item_post_plan` and `open_item_post_facts` and caps all credits on an invoice at its total. Wrap, do not replace; a credit above the bill must stay partly unused; its line credit must not become a second way to clear.
- **MONEY-TO-BANK-1**: replaces `open_item_post_account_plan` whole. Do not edit that function in part B, or one of the two is lost.
- **LOT-SERIAL-2**: also uses number 0237 and edits the receipt and posting services. Its numbers must travel with a sent-back line.
- **BOOKED-STOCK-1**: replaces `stock_movement_complete`. The joined function must know the new return, and the return must pass the same "booked stock stays" check.
- **RETURN-PART-2**: also uses 0237, replaces `inventory_part_return_matches` and `stock_return_within_issue`, and may take the same new `documentStock` version number.

## Not verified
No test was run and nothing was changed. The figures come from the formulas in the code, worked by hand and with a small calculation; the deadlock is read from the lock order, not reproduced. Not worth holding for, but to be listed: a supplier who bills all 10 after 4 already went back unbilled cannot be recorded on one bill.
