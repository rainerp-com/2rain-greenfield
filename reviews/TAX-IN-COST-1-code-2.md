Verdict: ACCEPT
eb603675ed702ba5a13932c36fae87b9eedda167

Second and last code read: only the difference 47d8c5d0d..eb603675e. Git reads only; no test, control, database or CI was run by me. Amounts marked "worked out" follow the functions' arithmetic, by hand and with small scripts. `0402` = `db/migrations/0402_tax_in_cost.sql`.

## Blocking
None. F1, F2 and F3 are cured, each at its cause, each with a test on the amounts of the first read.

## Small
1. **The bound of F3 is wider than rounding ever needs** (0402:678-700, `AND abs(cents)<=moves`; `document-stock-back-cost.ts`, `lastOfItem`). One cent for each movement since the arrival, without a ceiling. In 200,000 random histories (3 to 20 goods, up to 5 takes and returns, tax 7 %) the real drift was never more than 0.02. So a real difference such as the 0.50 of point 1 is refused after 3 movements, but goes to Price difference without a word after 50. No money is lost: the credit shows it there. Say it in the record, or put a ceiling of a few cents beside the count. No new round needed.
2. **`posting-kernel-guarantees.md` line 23** is true but short. The rule sits in the row on tax, while it holds for every billed arrival, with or without tax (the record says so). Two things are missing there: only a billed line takes the cents, and the credit puts them on Price difference.
3. **The record on F1** says the cent "stands on Price difference". That is so for goods. For a credit by line of an expense bill it goes to that line's own account, which is right too.
4. **`void-claim-digest` was not run** after its quoted text grew. By reading it is the same line and the same change as before (0402:575); it had to grow because the restated `stock_books_send_back` brought a second `'sourceHeaderRevision',revision,` (0402:817). The longer text stands once.
5. **For the join:** 0402 now also states 0261's `stock_books_send_back`. BILL-FIRST-1, MADE-COST-1, CASH-BASIS-1 and BATCH-286, as fetched here, do not. The rest of the first read's part on joining stands, above all the two functions MADE-COST-1 renames.

## F1, a cent no line weighs for: cured
`tax_compute_credit` now gives a component without any weight in this credit a null registration, only in the copy handed to `tax_allocate_printed`, so it is shared by the tax alone. The totals that are stored and returned are not changed by it.

Worked out with other odd cents: 5 %, line 1 of 10.00 claimed in full, line 2 of 10.50 claimed by half. Tax 1.03, claimed 0.76, not claimed 0.27 (all on line 2: goods 10.77).

| Order | Credit | Owed less | Goods | Claimed given back | Price difference |
|---|---|---|---|---|---|
| line 2 first | line 2 | 11.03 | 10.77 | 0.27 | 0.01 debit |
| | line 1 | 10.50 | 10.00 | 0.49 | 0.01 credit |
| line 1 first | line 1 | 10.50 | 10.00 | 0.50 | 0.00 |
| | line 2 | 11.03 | 10.77 | 0.26 | 0.00 |

Both orders give back 0.76 claimed and end at 0.00. In 200,000 random pairs of lines, credited in four parts in random order, both parts always ended exactly at the bill's and never went below 0. A void withdraws the credit's evidence, so the next credit counts as if it had not been; their test voids and repeats each credit in both orders.

## F2, a return over two bills: cured
`stock_return_one_bill` now asks about any bill of the arrival (0402:665), the same question `stock_receipt_position` asks; the third argument is gone everywhere.

- **Untaxed bill first** (their test): 6 without tax, 4 with. 8 is refused with "at most 6"; then 6, 2 and 2 with credits, Price difference 2.02 - 1.01 - 1.01 = 0.
- **Taxed bill first** (worked out): 6 at 12.00 with 3.60 claimed and 5.04 not, then 4 without tax; stock 125.04. 8 is refused, at most 6. 6 leave at 75.02, credit 80.64, claimed 3.60 back, Price difference 2.02 credit. 4 leave at 50.02, credit 48.00, Price difference 2.02 debit. Ends at 0.00, and all claimed tax is given back.
- **Goods first:** 3 used, 7 left: 7 is refused, 6 go, then 1 on the other bill. As long as goods of the arrival can go back, the bill with most left holds some, so the refusal always leaves a way on.
- A void of a credit changes neither what a bill has left nor the guard.

## F3, the last goods: cured
Worked out with other odd cents: 8 at 11.75 = 94.00, tax 6.58 not claimed, 100.58 in all; 2 used, 6 go back. The bill's share of 6 is 75.435, so 75.44.

- **Bill first:** the 2 leave at 25.15 (25.145), stock holds 75.43. The difference is one cent and there was one movement, so the 6 leave at 75.43. Credit: owed 75.44 less, goods 75.43, Price difference 0.01. Its void turns each leg round; the goods stay away.
- **Goods first:** the 2 leave at 23.50; of the tax 4.94 goes to stock and 1.64 to cost of sales; stock holds 75.44. The share is the same, so nothing is adjusted and Price difference stays at 0.
- **The bill's own void** after goods left with their part is refused with words, as before. I did not follow a void of the bill after such goods were taken in again.
- **Taken in again:** they come in at what they left at (75.43), because the amount due is what really left. The rule is not asked for goods that come in.

**TypeScript and SQL agree** on each point I compared: only billed lines, the line that arrived first and then the line's id, moments cut to milliseconds, transfers and added costs not counted, the item's whole quantity at 0, the result never above 0. If they ever differ the database refuses the return (`stockAccounting.returnReview`), so a difference cannot book wrong money.

More than rounding is still refused, and the words now name the tax and its way out. In the random histories above no rounding was refused any more.

## Did a cure open something new?
- **Changed bodies.** `stock_books_send_back` is 0261's text, its last earlier one, with one statement more (0402:773); compared line by line. The new call stands after the locks and before the check, so review, check and booking use the same cents.
- **Lock order:** unchanged; the new function only reads.
- **Companies:** every table in `stock_return_last` is held to tenant, environment and company. It is revoked from PUBLIC and both runtime roles, and `stock_bills_taxed` with its new signature too. The schema snapshot shows only the owner on the new one.
- **The re-pointed controls** `late-cost-sent-back-counts-cost` and `supplier-credit-value-below-nothing` prove the same as before: same text, same change, same tests and expected failures, now on the live body. The new rule runs before that line but only takes cents within its bound, so it does not hide what they break. No other control still points at the replaced body in 0261, and every text quoted from 0402 stands there once.
- **`expected-red-live-target.test.ts`:** 2620 to 2621 is a count, not a limit, and matches the one new control, `tic-last-goods-only-rounding`. That control removes the bound and fails on "two cents were taken for the rounding of one movement": the right reason.
- **CI:** only suite 851 is new. All 851 numbers stand once; the rest of that difference is shifting between the groups.

## A job's share of tax, on a job the person may not open
**Right, and not silent.** The stock record already names the job from the day the goods were taken. The bill adds to the cost of those same goods, and the person who enters it chooses nothing. Refusing would hold up a supplier's bill over somebody else's right; booking it elsewhere would make the job's cost wrong.

What the person is told:
- **With the right to costs, not to the job:** "CAD 3.36 on a record you cannot open". So they know that it happens and how much, not where.
- **Without the right to costs:** one total for the goods of the bill. Neither the split nor the job, on the page or in the database's own answers. They are not told that a part goes to a job at all; that is the right side to err on, since it would tell them goods were used.

Whoever may open the job sees the amount on it. Another PRICE on such goods still asks for the right, which is a fair line: a price is something the person chose. Still open and small, from the first read: a job closed by a row rule or archived may show as `Record <id>`.

## Not read, not verified
- No runs of any kind; the record's 31 green PostgreSQL files and its controls are the lane's word.
- Not read again: whatever stood unchanged at 47d8c5d0d.
- The readers of posted ledger entries were not followed for the job's name. The take's own entry already names it there, so this packet adds no new place.
