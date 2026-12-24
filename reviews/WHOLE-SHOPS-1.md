Verdict: ACCEPT
5dd12ef5957bb132acc1d97b1cec7039279dd994

Read at 5dd12ef59 against origin/main 28e63b0b0. Reading only; nothing was run. Tests and set-up only: no product file, migration, grant, limit or older test is changed.

## Answer
The main claim holds. Both companies start blank on the deployed sign-in, identity and worker processes; the owner is alone on Staff and approves each design (`assertOwnApprovals`); the only two steps not done through a page are the hosting company's install and invitation (`assertDebts`). Every ERP request is matched one for one with what the browser sent. The final stock, invoices and trial balance are compared exactly. No blocking defect. Four corrections are asked for at the join: the first two are statements that are not true as written.

## Correct at the join
1. **The clock is described too narrowly.** The record ("for bookings and charges"), `whole-shops.ts:81-87` and the header of `whole-shop-rental.test.ts` name bookings and the charge review. The third clause of `hireClock` (`whole-shops.ts:94-95`) also moves "today" in 16 ledger functions, among them `open_item_post_account_plan` (which refuses a document dated ahead: `openItemPost.forwardDate`) and `ledger_report_page` (the trial balance). So the invoices are issued, and the balanced books are read, with the books' day 32 days ahead. Stock is not moved: hand-over, exchange and return are all recorded on the real day. No fault found behind it, and the amounts stand, but the text must say it. Not proven by this journey: stock dates over a 33-day hire, and the default date of an invoice (the test types it).
2. **A check that is named and not made.** `whole-shop-appliance.test.ts:267` says "Pressed again: nothing is billed twice." Nothing is pressed; the test reads "Invoiced from this record", 300.00. Press "Bill lines" again and expect no second draft, or change the comment.
3. **The hire journey uses 30 of 30 sign-in requests, with none to spare.** Enrol and sign in 4, six approvals 24, linking the owner's contact 2 (the list says "signing in is six"; it is four plus the link). `pendingRow` presses "Find pending decisions" again when the list has not answered within 1 second. One slow answer makes 31: "Record linked." never comes and the file is red. `waitToDecide` is called only later. Cure: call `waitToDecide(t, f, 2)` before `linkOwnContact` in the rental file. It adds no wait in the normal case and raises no limit.
4. **The stock control does not prove the stock figures.** With `ws1-exchange-stock-one-way` the exchange is refused (declared text "Exchange Machines: done"), by the database's own pairing check as far as the code shows (0254). Stock that counts two machines out never appears, so `stockAt` is never shown to turn red. Reword its claim, or use a change that leaves a wrong number on the page.

## What is not a click, complete list
- Declared: install and invitation; virtual passkeys; the scanner's stand-in; home and saved addresses opened by address; the clock (SQL that replaces database functions).
- Not declared: the Staff page is opened by address, and the owner's Staff ID and the contact's record ID (taken from the address bar) are copied into two fields (`linkOwnContact`). A person can do it, but it is "by hand" in the list's own terms.
- SQL that only reads: `netByRole`, `stockMovements`, `waitToDecide`, `assertOwnApprovals`.
- The three prices on the signed paper are never read: the test checks that the file is a PDF. The list gives them as an expected result; mark them not checked.

## Amounts
- Day 15: 2 x 400 + 100 = 900, nothing due. Day 16: 2 x 400 + 2 x 100 = 1,000, due. This follows from `reachOf` (`quote.ts:1121-1177`). It is offered then and a person presses: "billed the moment" should read "ready to bill". Nothing is sent.
- Day 33: 1,000 + min(5 x 100, 400) = 1,400; less 1,000 = 400.00. Compared exactly, as is the number of each invoice.
- Stock: 24,000 + 74 - 37 = 24,037.00. Trial balance: 1,400.00 + 24,037.00 - 24,074.00 - 1,363.00 = 0. Appliance: 300.00 - 60.00 - 240.00 = 0. Both are read from the page as a whole object, so an extra account fails; then again from storage, with revenue and cost apart (the page check adds them together).
- Looser: "the exchange costs nothing" is the absence of a button in `due()`; the exact 400.00 covers it later. The value after the hand-over (24,074.00) and after buying is read from storage only.

## Controls
- Genuine: `ws1-hire-billed-too-soon`, `ws1-job-billed-wrong-amount`, `ws1-unagreed-quote-billed`. Each original text occurs once. The record says plainly that they were run by hand and not by the runner.
- Without a control: the 1,000.00 taken off the last invoice (the most important), parts leaving at 37.00 and 60.00, the payment on both invoices, no hold before approval and signature.

## `visitCompany`
No older journey is weaker: same steps, same order, same final checks; the additions are optional. `customize` is used by nobody and the record does not name it: take it out. `valueOf` in `whole-shops-run.ts` is unused too.

## The findings, by harm to a real company
1. **A machine in repair can be hired out, without a word.** Confirmed: the test does it, a signed-in owner may send only a few kinds of change (`staff-review-kinds.ts:13`), and the booking form refuses a second record type on a machine that moves stock (`booked-record-draft.ts:425`), so a repair cannot book it either. Unsafe machine at a customer.
2. **The price signed and the price charged are typed apart and never compared.** Confirmed by the journey (both typed). A slip bills other than what was signed. The record's "Answer" leaves it out; it belongs there.
3. **A quote nobody accepted can be billed** unless "Billed in these stages" is ticked. The control shows the box is what stops it.
4. **The warranty line at 0.00 is left off the invoice.** Confirmed, `docgen-bill.ts:1720-1727`. The page says so; no money is wrong.
5. **An owner alone is locked by their own approval.** The three refusals are in the code (`surface-runtime.ts:15543`, `approval.ts:173`, `line-stock.ts:1203`). Work stops; nothing wrong is stored. The way out was not checked here.
6. **30 requests in 15 minutes.** Confirmed (`staff-identity-http.ts:600-617`). One wait on the first day.

## Time
- Red by time alone: unlikely. The hard limits are 1,700 s for the test and 1,800 s for the job. The hire needs 900 s from the first sign-in request, plus start-up and the business: I reckon 1,000 to 1,100 s on a normal runner, about 1,250 s on a slow one. The appliance shop took 1,008 s on the lane's machine and has no forced wait.
- 1,068 s (1,100 less the 32 s of shard 1's steps) bounds the number written in the tag, not the run. But a measured time above it, which is quite possible for the hire, makes `pack-postgres-shards --seconds` stop with POSTGRES_SHARD_FILE_TOO_LONG. Do not feed that file's time in without a plan.
- A split does not help much: the hire alone still needs about 30 requests, and it would no longer be one company. The smallest cure is point 3.
- On a faster runner the wait is longer than the lane ever had (perhaps 8 minutes idle). Staff sessions last 30 minutes idle, so I expect no trouble; not run.

## Not verified
Any run, hosted CI, the four reds, the counts of clicks (the sums in the list add up), the way out of the approval trap, the "Unit checks" run that was left out.
