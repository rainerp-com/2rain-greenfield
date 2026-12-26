Verdict: REVISE
e2f92741f588ca4ed7ab0d865da5aef2d1bbf966 (design 2e33a7a1110b5c338a1b05839669d3788a774fb4, base a17fc4750)

Read with git only; nothing was run. The figures below follow from the text of the functions, so each needs its red test first.

The core is right. The entry balances, the parts sum to the bill, the pool per item is the right place to ask "still here", the void is the exact mirror, and a bill at the receipt price keeps its bytes. Four points give wrong money or stop correct work.

## Blocking

**1. A bill with two differing lines counts twice in finished goods.**
0328 lets several `stock_cost_additions` share one ledger entry (unique on `(entry_id,bill_line_id)`). `north_star_internal.stock_finish_lines` (0288, not restated) joins `named n LEFT JOIN stock_cost_additions d` on `entry_id`, so every cost line of that entry is returned once per addition.
- Scenario: parts A and B, 10 each in at 12.00, all 20 taken for order J: 240.00 on J. The bill says 13.00 on both lines: +20.00 on J, so J holds 260.00.
- Result: the finish counts 240.00 + 2 x 20.00 = 280.00. Stock gets 280.00, J ends at -20.00, stock is 20.00 too high. With a cheaper bill it is too low. `stock_finish_held_guard` reads the same count and sees nothing. An expense line for J on the same bill (labour 60.00) is doubled too.
- Cure: restate `stock_finish_lines` so an entry's net is counted once (aggregate or EXISTS in place of the join). The question "is this the made item" must then be asked per bill line, not per entry. Check every other reader that joins additions on `entry_id`.
- Red test: a two-line bill, then a finish: 260.00, J at 0.00. The same with one expense line for J.

**2. A taxed goods bill at another price stops the order from being finished.**
`stock_finish_plan` (0288) raises `stockFinish.taxed` when a counted line comes from a document with tax. Until now a goods bill put nothing on J. Now its difference does.
- Scenario: 10 in at 12.00, all taken for J; bill 13.00 plus 5% tax, all claimed back. J gets +10.00, no tax. J can no longer be finished until the bill is voided, and the message tells the person to enter the bill without naming the record, which it never did. The same bill at 12.00 does not block.
- Cure: leave the difference of a bill's own price (`split='bill'`) out of that question; it is before tax. An expense line for J on the same bill keeps today's refusal.
- Red test: both cases.

**3. Goods sent back from an arrival that is only partly billed.**
The design allows 6 of 10 to be billed. `stock_receipt_position` then answers "billed" for the whole arrival, with 6 units and 78.00.
- Scenario: 10 in at 12.00, 6 billed at 13.00: stock 126.00, clearing 48.00 open for the other 4. The 4 unbilled pieces go back.
- Result: 52.00 leaves stock in place of 48.00, so the 6 left stand at 74.00 and not 78.00. A supplier credit of 52.00 is awaited that will never come, and 48.00 stays open in received-not-billed. Sending back 7 is refused although 10 are here. Billing the 4 later at another price is refused too (goods went back).
- Cure: decide in the design which part goes back. Simplest: unbilled pieces first, at receipt cost, against received-not-billed; the rest from the billed part at the bill's price; one return may use both. Or refuse in words while an arrival is partly billed, and file the rest.
- Red test: 4 back (stock 78.00, clearing 0.00, no credit due) and 7 back (48.00 + 39.00, credit due 39.00), or the refusal.

**4. Stock below zero on past days, after a cheaper bill was voided.**
`stock_cost_movement_guard` refuses a take dated before a bill only while the difference stands. After the void neither fact stands, but both entries keep their dates.
- Scenario: 10 in on 1 Dec at 12.00; bill of 1 Dec at 11.00: -10.00; void on 5 Dec: +10.00. On 6 Dec a take of all 10 is entered with date 3 Dec and leaves at 120.00.
- Result: the stock account is 110.00 - 120.00 = -10.00 on 3 and 4 Dec with no goods there. The brief says never below zero. Freight could only leave a positive rest, so this is new.
- Cure: also refuse a take dated before the day of an undo that puts value back, and name the bill.
- Red test: this scenario, the balance read per day.

## Build in (no round)

- Lock order. Bill Issue and Void take the item rows, then the clearing rows. `delivery_undo_hold` (0311) takes clearing rows first and items after. They can wait for each other: an error after 4 seconds, no wrong money. Take the items first there too. The sentence "no two of them wait for each other" is not true until then.
- Lock order, not proven either way: Issue holds order lines FOR SHARE and then takes items; receiving posts stock first and may lock order lines afterwards through `progress_apply`. Prove it with two connections: receive the rest of an order line beside the Issue of its bill.
- Two bills on one arrival at different prices: 6 at 13.00 and 4 at 14.00. A return leaves at the mean, 13.40, and names only one bill for the credit. The sum is right in the end, but the design says "at the billed price of their line". Correct the sentence, or name both bills.
- Marks. The new cost line carries the job, not the shop or department. That equals what a take does today (0326 has no stock part). Say so in the record, so that nobody expects it in the result per shop.
- A job that was archived since the take: the ledger refuses the line (`ledger.costObjectUnavailable`). Show the person words that fit a bill; the existing ones speak of a stock take.
- Write the amendment to ADR-0093 paragraph 3 and the changed rows of posting-kernel-guarantees (receipt and return cost, 20/21/58), with who decided and when.
- Red tests still missing, beside those above:
  - The independent model (`stock-cost-random`) with bills at higher and lower prices, voids, returns and freight, checked per day against the ledger.
  - Two connections: take beside Issue, return beside Issue, take beside Void.
  - Freight and price difference on the same goods, voided in either order: each counted once.
  - Rounding: 3 pieces, 1 gone, differences of 0.01, 0.02 and 1.00, up and down; two lines of one item with opposite signs.
  - Cheaper bill that would take the item below zero, today and on an earlier day: refused, nothing written.
  - Closed month for the bill and for the void; a bill dated before its goods.
  - A person without the right to see cost: no figure in the review, the refusal or the summary; a person without the permission to add cost.
  - Item merged since; two items merged before the bill.
  - An older design and a built-in bill: same digest and same rows.

## Filed

- A bill dated before its goods, and a first bill for an arrival of which goods already went back, stay refused at another price. Safe, but common in practice; name it to the owner.
- A customer return, or a take undone, after the bill: its part of the difference stays on the job (5.00 in the example of 5 pieces). Same rule as freight (FREIGHT-COST-1).
- The difference is dated on the bill's day, also for goods taken later; same as freight.
- Freight split by value still weighs the receipt price, not the billed one.
- Once a part is in finished goods, a later difference stays in cost of sales on the order. Same as freight; the order page shows it.
- Sending back the last pieces after others left at the average can be refused: 5 left at 62.50, 65.00 needed. It is safe; the words should say what to do.

## Checked and right

- 10 here: 130.00. At 11.00: 110.00. 5 of 20 gone: 7.50 in stock, 2.50 gone. All gone: 10.00 on the job. 6 of 10 billed: 6.00.
- Rounding is half up on the size, the rest by largest remainder: the parts always sum to the difference.
- Shop moves, lots and serials do not change the answer, because the pool is per item and currency. Goods made into a product, scrapped, counted short or hired out count as gone.
- Void: exact mirror, refused once stock left, was merged or waits for the books. "Undo cost" cannot take a bill's difference out.
- The digest covers the plan, and the plan is made again after the locks: a take in between asks the person anew.
- Without the permission or the right to read cost, today's refusals stand unchanged.
- Built-in bills are not touched.
