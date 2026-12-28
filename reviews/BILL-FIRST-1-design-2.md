Verdict: ACCEPT
40e96d0955390f70a7bf0e55de2d95fe50e00ab1

Read: the difference 91ca5daa0..40e96d095 of the design, the rulings, and commit b7f44788b as code. Git reads only, no tests run. No design read is needed again. Take-along 1 and 2 are not optional: each has a cure and a test, and the code read should ask for both.

## The eight points
1. The day: closed as ruled. 10 filters of 10 December with a take on 14 December at 09:00 come in on 14 December, right after 09:00, said before the yes. The cost rule is untouched. See take-along 3.
2. Mark ready: closed. It runs through its own operation with progress and the cap; M7 is lifted for made records only.
3. Older arrival in a plan: closed. The IDs stand on the claim before the writer asks; none or an older one is refused (120.00 new beside 120.00 old). The new column may be empty for voids and old rows.
4. Locks: closed. Waiting jobs and hosts come before the plan. See take-along 4.
5. Held entry: the promise is right, the function named for it is the wrong one. See take-along 2.
6. The yes above a limit: closed both ways. See take-along 1 for what the way by hand leaves behind.
7. Goods back without an order: closed. 2 of 10, 24.00, capped by the arrival. See take-along 5.
8. The order's price: closed where the bill line has a link to an order line (13.00 against 10.00 is refused when it is empty). See take-along 6.
The take-alongs of the first read are all in the text.

## Take along
1. **Must: a paper that is not Booked but whose goods came in is seen by nobody (wrong stock).** Two ways:
   - Void: P-7 came with 10 at 12.00, its bill is void, "Take back" makes the paper Entered and it "counts as no other". The arrival still stands. The supplier's paper is typed again as P-8 with the same number and booked: 20 filters and 240.00 in stock for 10 that came, and 120.00 owed without a bill for ever. P-7 itself cannot be booked again, because its order or arrival was already made once.
   - By hand: P-7 of 6,000.00 goes by hand because of the limit and stays unbooked. P-8 with the same number then passes `noOther`, and goods and bill stand twice.
   - Cure, in the data of the two sets: `noOther` takes a list of stages. "Take back" leads to a stage "Bill void", which still counts; from there the arrival's own button makes the next bill. The way by hand starts with a move of its own ("Go by hand") under the same guard, into a stage that counts. The number is free again only when the goods went back too; if no existing condition can say that, write it under "Out".
   - Tests: P-8 is refused after the void, and after the way by hand; the bill made again from the standing arrival gives 120.00 once.
2. **Must: R5 is planned in a function these arrivals do not use.** A document's receipt is booked and held in `stock_book_document_v7` (last text 0301, the look at the closed month at its end). `stock_books_receive_whole` (0261) serves the built-in goods receipt only. The first read named 0261; that was my mistake. Put `stock_book_document_v7` on the list instead. It also books slips and their returns, so ask there for arrivals in a list only. The mark "in a list" may only make it stricter; without the mark it stays as today. Sending back and finishing already refuse a closed month. Tests as declared: closed month and missing account, each through a document.
3. When the arrival moves to a later day, its bill can stand before it: bill of 10 December, goods on 14 December. "Costs owed" then shows 120.00 the other way for four days, over a month end too. The line above the yes says so. If the bill's price differs from the arrival's, `billPrice.beforeGoods` refuses; the review must then offer the arrival's day for the bill as well, or the chain has no way on.
4. A job that begins to wait between the locks and the posting would still be waited for after the plan. Compare the list again after the locks and say "try again"; `lockStepRecords` has `never` for this.
5. Sending back without an order line is allowed only where the arrival's type has no progress link, asked by the compiler. The database's own look (`stockAccounting.returnOrderLine`) passes a return that counted nothing, so an ordered line would stay closed in silence. As with finished goods, only drafts may be edited (`editOnlyDrafts`), because progress no longer keeps the lines.
6. "Always asked" holds only with the link. Where the arrival's type counts on an order, refuse the choice "arrival only" for a bill line type without a link to the order line.

## The list of functions
Complete with one exchange: `stock_book_document_v7` (0301) for `stock_books_receive_whole` (0261). All are internal or keep their callers; nobody gets a new right. The column `bill_clearing_claims.movements` is readable by no login: the table is closed to the runtime roles. No function is new. "The same paper" needs none; the guard's reading as the module's role is existing practice, and a person without the right to read learns only that another one exists, as ruled.

## Part 1 as code (b7f44788b): right
- Reach: only documents that receive, send back or take in again (finished goods are such a receipt), and the built-in goods receipt. Counts, transfers, slips, customer returns, merges and unit hand-overs get no number and keep the provisioned one.
- The type's own number wins, then the company's, then the provisioned 7. The number comes from the release the press is pinned to.
- The closed stock period is asked afterwards by the same call as before. A closed ledger month still holds the entry by hand, as before.
- Nothing chosen: no key in the definition or the surface projection and no higher reader, so those bytes are unchanged. Only words in Customize changed.
- `staff_member_closed_part` is 0396's text plus one line; the part is closed in the real sign-in.
