Verdict: ACCEPT
5e62e9bdf6ec39e562cd4604fe49059dde6be429

Code review against base 2d55460ef. By reading and by hand calculation; no repository test was run by the reviewer.

## Blocking

None.

## Checked

- **Design read B1 is cured.** Whether time can be given back is asked of the declared rule (`mayGiveTimeBack`) in all six places: Generate, the credit plan (twice), the list of unused time, the charge so far, the compiler. The rows are tested on PostgreSQL. Rulings 1 to 5 and 7 are built; 6 needs nothing, because a merge is refused while something runs.
- **Figures, worked out again at 90/330/840, all as in the record.** 61 days 2,010.00 (840 + 840 + 330). Monthly 1,020 + 990. 28 days then monthly 840, 180, 990. Then "done" 840, 1,170. Monthly then 28 days 1,020, 660, 330. The 28-day price is reached after 16 days (660 + 180), so 17 June. Ahead, back after 10 days: 840, credit 240. 3 days ahead, back on the second day: 270, credit 90. Through the 15th: 750, 930, 330.
- **Never twice, nothing skipped.** Time stays one running total with one identity from the start of the hire; a rhythm only sets when the difference is billed. After a void the exact missing amount comes back. A change on the record or its order makes old drafts stale. The new database function only reads.
- **Agreed moment.** A change of dates, of length or of the unit updates the same booking row (`changeInterval`, `swap`), and the first confirmation is read, so a running hire keeps its customer's old answer.
- **Two people at once.** No lock is added; a change typed during a press is caught by the record revision.
- **Rollback.** Identity, prices and digests come from the declared rule, so bills that stand still fit it.
- **Page, list, several units, Generate and daily run** use the same review.
- **Migration.** `staff_member_closed_part` and `staff_part_waits` are their last text (0325) plus the new rows only. Closed in the worker and in SQL. No table, role or grant on a table.
- **Company B.** Only the pins of the shared assistant guide move; its own targets are unchanged.

## Filed

1. **For the owner: "Billed ahead" can change the total when the hand-over was late.** Time billed ahead counts from the agreed start (rule of CREDIT-AHEAD-1, already tested); time billed afterwards counts from the hand-over. Agreed 1 June, out 5 June, back 11 June: 330.00 billed afterwards, 600.00 ahead. So typing "ahead" adds 270.00 on such a hire, while the form says "no price changes". The amount follows an accepted rule and the choice is opt-in, so it does not block. Add one sentence to `rhythmSentences` where "Billed ahead" is offered.
2. **For the owner: a customer's own answer can bill later than each 28 days** (by the month, more than 28 days, "when it is done"). This is ruling 1 of the design; form and approver say it.
3. The refusal about two answers names the record and its fields also to a person without the right to read them. No value is shown.
4. No test: billed ahead, then back to the company's own 28 days with "price reached", then returned. By reading the credit is right (240.00).
5. After a change from ahead to the company's rule, one extra press can be needed to close an empty period before the next early bill.

## What batch 275 must watch

- **Migration 0327 is taken twice** (CREDIT-FREES-1 at c394369f6). Renumber whichever joins second, with its schema snapshot, its own two SQL controls and the 15 older controls that name `0327_billing_rhythm.sql`, and the count of classified migrations. CREDIT-FREES-1 does not restate the two sign-in functions; if another packet does, start from the last text.
- **Reader 240 is taken twice** (PRICE-DAYS-1 at 57ba35287). Give each its own number.
- Text conflicts with PRICE-DAYS-1: package.json, canonical-model `billing.ts` and `reader-rungs.ts`, `billing-generate.ts`, the run matrix, company-rule pins, reachability producers, the line-host test. With CREDIT-FREES-1: ci.yml, the PROOF-2 list, the expected-red live target test.
- In `lineFence` keep both: `reached` and percentages from the declared plan, and `startedDays`. `otherFormLines` always gets the declared rule.
- The words about a calendar month must stay silent where the month closes on another day.
- Make the company-rule pins anew after the join, never by hand.
- **Both month rules fit together by reading.** One joined test should prove it: 930.00 a month by the calendar, 11 June to 1 August, 1,550.00 in all. Every 28 days 860.00, 690.00; through the 15th 155.00, 915.00, 480.00; by the month 620.00, 930.00.
- One joined test with CREDIT-FREES-1: a bill credited whole and freed, then billed under another rhythm, comes to the same total.

## Runs wanted

- PostgreSQL: billing-rhythm, -ahead, -units, several-units-bills and -joined, the credit-ahead files, bill-at-cap, prepared-bills, merge-running-time, staff-finished-goods-closed; after the join also price-days and the two credit-frees files.
- Unit: billing-rhythm, billing-rhythm-forms, credit-ahead-customize, staff-review-kinds, company-rule.
- The seven controls and the repaired older ones; `check:schema`; repository-hygiene as a user who is not root.
- One click-through in a browser: type a rhythm on a customer and on a hire, then press Generate charges.
