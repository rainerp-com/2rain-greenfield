Verdict: REVISE
81e287370d72a94c83ca7919ef663ce085d85a5c

Round 1. Read against main 28e63b0b0. The branch has a later commit (a58d58c6c, three older controls); I stayed on
81e287370. Everything below comes from reading the code. Nothing was run.

## What is sound
- The ordinary case adds up by hand: 400.00 + 100.00 + 25.00 + 11,300.00 = 11,825.00, cost 9,400.00.
- Every function restated in 0294 was compared with its last text: only the loss parts were added, no guard is missing.
- The new parts are closed in the real sign-in, in the SQL list and the TypeScript list alike.
- Tests exist for: same key twice, two people at once, a closed day, a date before hand-over or to come, a payment or
  credit on the invoice, an exchanged unit, unknown cost, a later booking.

## MONEY OR STOCK, BLOCKING (1)
**M1. With a replacement price of 0.00 the undo leaves the issued rent invoice standing, and says nothing.**
packages/postgres-provider/src/press-steps.ts:729-732; runtime/src/semantic-operation-gateway.ts:4227-4230, 7751.
- Example: rent 500.00 and delivery 25.00 are due, price 0.00. "Bill losses" has nothing to bill and goes on;
  `chargedBefore` hands the invoice of "Generate charges" to Issue, so 525.00 is issued (receivable 525.00, income
  525.00). Press Undo: `takeBackPlan` looks for the invoice only in the receipt of "Bill losses", finds none and skips
  it (`if (!recordId) continue`). Hire, unit, line and stock (9,400.00) go back; the 525.00 invoice and its entry stay.
- For the same reason a payment or credit on that invoice is neither looked for nor named (rule 6, settled 15).
- Fix: find the invoice the Issue step really posted (its own receipt, or fall back to the charging step as the press
  did). If an issued step's record cannot be found, refuse the undo. step-postings.ts looks it up the same way.
- Test: price 0.00, report, undo: invoice void, both opposite entries present, balances as before; and once with a
  payment on it: refused and named. Today's 0.00 test never undoes and does not assert that the invoice is issued.

## MONEY OR STOCK, NOT BLOCKING (2)
**M2. Two units under two roles on one order, rent by the order's own dates: losing one stops the rent of both.**
billing-quote.ts:510 and 1242 (`endOfLoss`) take the last loss of the record, not of the role the rule is about.
Example: 100.00 a day for the order, unit A lost on day 5, unit B out until day 10: 500.00 billed instead of 1,000.00.
Fix: do not end such a rule while another unit is out, or refuse to offer it. The record does not state this case.

**M3. A minimum term keeps charging after the loss.** billing-quote.ts:1259-1275 changes only `bill`; service-use.ts
:204-208 still takes the later of the loss and the end of the minimum term. Example: 28 days minimum at 25.00 a day,
lost on day 10: the service ends on day 28 (700.00), not day 10 (250.00). The record says the rent ends with the loss
"whatever the price rule says of an early return". Either is defensible; decide it, say it on the page, and test it.

## OTHER, BLOCKING (3)
**O1. A loss reported for today is refused if the clock passes a minute between reading and Confirm.**
press-steps.ts:185-197 (`least(end of day, now)`, taken anew at the yes); rate-price-words.ts:160 (length in minutes,
written on the invoice line); step-draft.ts:289 (that text is in the digest); gateway 4094/4118 (digest compared).
- Example: out ten days ago at 09:00, lost today. Read at 10:00:30, line says "... 1 hour 1 minute"; Confirm at
  10:01:10 says "... 2 minutes": refused as changed, although all amounts are equal. Reading it again starts the same race.
- Fix: bind the end moment that was read and use it at the yes (still checking it is not in the future).
- Test: report for today, move the clock 70 seconds between review and yes: accepted, same amounts.

**O2. The undo is refused when another booking of that unit has begun, the very case of settled point 16.**
0294_lost_unit.sql:289 calls `booking_check_handover` (0088), which counts a confirmed booking that contains now once
the restored hire is past its agreed end.
- Example: hire agreed until 5 days ago and still out; the next booking runs from 2 days ago to 4 days ahead; lost 3
  days ago. The report works and marks that booking. Undo: `booking.capacityTaken`, nothing is put back. That booking
  existed before the report and does not rely on it. The only way out is to cancel or move the other customer's booking.
- Fix: for the take-back of a loss, do not count bookings that were there before the press and were not handed over.
- Test: the existing "began after the loss and before the press" case, followed by its undo.

**O3. Rent on a draft invoice that a person edited stops the report, and the advice given does not help.**
billing-generate.ts:2532 with billing-page-facts.ts:116-131. Settled point 5 asks that rent on a draft be billed once
and the report go on.
- Example: week one, 400.00, is on a draft; the office changes its date, or adds a 15.00 line. Report lost: "A person
  changed its draft invoice. Open the record and generate its charges there." Doing so leaves the draft edited, so the
  next press is refused again. Only issuing or removing the draft helps, and the sentence does not say so.
- Fix: leave the edited draft and bill the rest, or at least say "issue or remove draft X". Mildest of the three.
- Test: edit the draft, then report: 400.00 is billed once in all, or the refusal names a way out that works.

## OTHER, NOT BLOCKING (9)
- O4. A rule by the record's own dates that was invoiced past the loss refuses (`billing.negativeDifference`) instead of
  naming invoice and amount and going on. Example: 1,000.00 billed ahead, lost half way. Not tested, not in the record.
- O5. Lock order in `takeBackPlan`: invoice, unit and line rows are locked (from :310 on) before the stock locks (:935),
  against its own comment. Two people can block each other; one is told to try again. Nothing is half done.
- O6. A booking that began after the loss and has already ended, but may still go out late, is neither named nor marked.
- O7. The amount billed past the loss (such as "400.00 too much on INV-7") is shown but is not part of what the yes binds.
- O8. The undo follows the action's steps as designed today. If the owner removed a step since, that part is skipped
  silently. Refuse, or read the steps of the release of the press.
- O9. Repeating a 0.00 press with the same key may answer "changed" instead of the stored result. Nothing is doubled.
- O10. "Found" pressed by hand on the unit makes it bookable again while its 9,400.00 stays out of stock. The page should
  say to use the undo.
- O11. `refuseTwoInvoices` (gateway 7795) refuses when the charges join a draft and the losses do not. The sentence is
  helpful, but settled point 5 asks for a result.
- O12. The record says "gates green in lane", but its Gates section still holds the placeholder "GATES".

## Claims without a test or control
- No control breaks: the void inside the undo, the 0.00 price path, the replay, or the amount of the cost entry.
- Settled 3 and rule 7 (the replacement line takes the tax code of the rent) have no test and are not listed as open.
- "A missing right refuses the whole undo", another legal entity, and another tenant are not tested for this action.
- The older controls now pointing at 0294 keep their mutations in the part I compared.

## Not verified
- Nothing was run: no tests, controls, build, browser journey or CI. The three blocking refusals and M1 are by reading.
- Tax on the invoice lines; deposits held; the words for a later booking the person may not see.
- Read only in part: customization ai-draft, render, linked-step and booking-slot-losses; the unit test files.
- The page tells a person without a right to wait for "somebody who may do every step"; I found no name or role of
  who can confirm (settled 7), but did not trace every path.
- I saw the file name of another trial brief in a folder listing and did not open it. I opened no hidden-example file.

## Count
Money or stock: 1 blocking, 2 not blocking. Other: 3 blocking, 9 not blocking.
