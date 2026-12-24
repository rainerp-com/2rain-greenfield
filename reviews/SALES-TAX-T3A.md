Verdict: ACCEPT
59dc569435ed975d1849a13324e3738b1fa73a8e

Read against d4d7ef6a0. By reading and by hand calculation only: no test or control was run. The branch tip was still 59dc56943 when I finished.
ACCEPT means: no silent wrong amount found. Repairs R1 and R2 must still land in the closing round, before this joins a batch.

## Blocking defects
None.

## Repairs to make before it joins (both are visible, neither books a wrong amount)

R1. A new test fails in about half of its runs.
- Where: test/postgres/sales-tax-live.test.ts:112 expects the words "“Cleaning”, line 2 have no tax code". The names come from `#draftAmounts` in packages/postgres-provider/src/open-item-capability-executor.ts:1696, which reads the lines `ORDER BY record_id`; the test makes those ids with `randomUUID()` (test/helpers/sales-tax-world.ts, `line`).
- So when line 2 gets the lower id the sentence is "Line 2, “Cleaning” have no tax code" and the test is red. The two controls that run this file are unreliable for the same reason.
- A person sees it too: the lines are named in random order, and with more than 5 blank lines it is random which 5 are named.
- Fix: sort the blank lines by line number before naming them (keep the record_id order for the digest). Test: fixed ids where line 2 has the lower id.

R2. The button that credits returned goods mixes amounts with and without tax on a taxed invoice.
- Where: packages/postgres-provider/src/return-credit-plan.ts, `takenOffInvoice` (line 837) and `let room = one.total - …` (line 1502). The file is unchanged by this packet, but the packet is what first allows a credit of a taxed invoice.
- What is left is worked out as: total WITH tax, less line credits WITHOUT tax, less other credits used WITH tax. It is compared with line amounts WITHOUT tax. It is never too small and often too large.
- Example 1 (taxes of 10% and 4%): goods 100.00, tax 14.00, total 114.00; a goodwill credit of 40.00 is used on it; everything comes back. The button drafts 74.00 and says only 74.00 is left. At Issue that is 74.00 + 7.40 + 2.96 = 84.36 and is refused, because 74.00 is left. The most that fits is 64.91 (+ 6.49 + 2.60 = 74.00), a figure no screen tells the person.
- Example 2: the same invoice, a line credit of 50.00 (57.00 with tax) and a goodwill credit of 57.00 used. Nothing is left; the button works out 114.00 - 50.00 - 57.00 = 7.00 and drafts it.
- Not silent: Issue refuses with "only … is left to credit … Lower the amount", and lowering the amount works. That is why it does not block.
- Fix: count line credits with their tax, and turn what is left into an amount without tax before fitting the lines (or stop with words that give the figure to type). Test: both examples through the button.

## Notes, not blocking
- Tax code named on a price rule that bills already: published prices stay found (`billingPricingPlan` leaves the drafted lines out), but `billingPlanDigest` (billing-quote.ts:142) changes, so earlier presses are no longer recognised as presses of this rule (billing-generate.ts:1152). In one narrow case (a daily price later removed beside a fee billed in advance, no time line yet) Generate charges refuses where it went on before. It can only refuse, never bill twice. Leave the tax codes out of that digest, as `prepared` is.
- An old paper printed again is not always the same: after a release without tax is put back, a taxed invoice prints without its tax table (`printsTax`, document-tax-print.ts:48, looks at the release in use).
- A voided bill's paper can change when a tax name or number is corrected later; T1's guard counts live bills only.
- A line whose code holds no tax prints nothing that says it was not taxed.
- `tax.assessmentInvalid` (for example more than 500 lines) has no sentence of its own.
- 0295 line 323 says "0155's posting body"; it is the one from 0102.
- Negative and discount lines on a taxed bill are still refused, as before; say so in the record.

## Tests and controls
Eleven new controls: each harms what it names, and I found none that is not genuine. The two on sales-tax-live are unreliable until R1 is fixed. The re-pointed older controls keep the same mutation, and each original text occurs exactly once in 0295. No older test is weakened: the removed "choose a tax code" refusals became positive tests, as ruled. `taxed-invoice-credited` changed on purpose, as ruled. Of company B's pins only the shared schema and words changed.
Said, but with no test or no control of its own:
- the stop at Issue for a blank code (tested, no control);
- the second look at the evidence in `open_item_post`, and `tax.creditOverDocument` (0295:422; no control);
- the row lock in `tax_assess_credit` (0295:127; two people at once is tested, no control; 0241's invoice lock covers it too);
- voiding, after tax is on, a bill issued before it (right by reading; no test);
- a taxed credit in another currency (no test);
- the credit buttons for returned goods, corrected time and rent billed ahead on a taxed invoice (no test; see R2).

## What I worked out and found right
- 3 x 33.33 = 99.99; 10% = 9.999, so 10.00; 4% = 3.9996, so 4.00; total 113.99. Receivable debit 113.99; income credit 99.99; tax payable credit 10.00 and 4.00. A void mirrors all.
- Three credits of 33.33 give 37.99, 38.01, 37.99 = 113.99: never a cent more, also with a void between them. A 0.05 line at 10% in three parts: 0.01, 0.00, 0.01.
- A credit reads the invoice's stored rate, so a code changed or switched off later does not matter. A credit of an invoice issued before tax gives no tax back.
- Issued bills are not touched. A blank line is stopped by name in the program and again by the database. Each maker of lines gives its code or stops.
- Payments, open balance, ageing, statements and credit limit read the total with tax; percent billed and unused time read line amounts without it.
- The restated functions in 0295 were compared with their last versions by script: only the tax-credit parts are new and every older guard is still there.
- No real rate or place; no new role, permission, ledger role or account kind. Declaring tax stays closed to signed-in people in the program and in SQL. Only `document_tax_printed` is granted. An older runtime refuses such a release (reader rung 219).

## For the join
- Migration number 0295 is provisional; rung 219 and test shards 289 and 356 to 358 must stay unique.
- Regenerate after merging: the schema picture, CLASSIFIED (2031), company-rule pins, part-pairs, ci.yml, package.json, run-matrix.
- T1's second round (0294: tax name unique per place, tax_granted) must be merged in, and all tax controls run again on the result.

## Not verified
Nothing was run: tests, controls, browser pages, PDF output, speed. Locks were judged from the code.
