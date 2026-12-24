Verdict: REVISE
64aa296b399dc5ccb58a9acdb9b6b806870f0633

Code review, round 1, by reading only (nothing was run). Read: this packet's own part (64ac96ee4..64aa296b3), and where it changes the text of FEE-28-1 and PAUSE-RENT-1. The calculation is right and the build is careful. Two ways remain in which the same money is given back twice; both come from credits made by hand, and both fixes are small.

## Blockers
**B1. A draft made before a credit by hand is still issued after it.** (`unused-time-plan.ts` `unusedTimeRows`; `open-item-capability-executor.ts` `#issue`.)
Back after 10 days, 336.00 too much. The button drafts 300.00 + 36.00. Before anybody issues it, somebody credits 300.00 on the rent line by hand and issues that. Then the draft is issued. Its lines are held only to the record's revision and the use cursor, and a credit by hand changes neither; the database allows it (600.00 is under 1,000.00). Given back: 636.00 for 336.00. Afterwards the page is silent: billed less the button's own credit is 700.00, what the time costs. A typed credit note used on the invoice after the draft does the same.
The review of Issue does list "Credits already taken off this invoice", but it does not say that they are for the same time, and it refuses nothing. RETURN-CREDIT-1 has exactly this check for goods: `#returnedQuantity`, at the review and again inside `#issue` under the invoice's lock, "refused when it no longer holds". It reads only `returnCreditBindings`, so a draft for time passes unasked.
Fix: ask the same there for a credit whose lines carry this button's key. Work out what is due now with this draft left out, and refuse in words when a line takes more than that, or when a typed credit was used on the invoice since ("remove this draft and press again"). A release without the button asks nothing, so the rollback test stays right.
Tests first, on PostgreSQL: press, 300.00 by hand on the rent line, Issue refused; the same with a typed credit note of 336.00. One control.

**B2. A credit by hand that is larger than its own charge is counted only in part, and the sentence names the smaller amount.** (`unused-time.ts` `unusedTimeCredits`.)
The page says "Billed 336.00 ahead for time that is not used". A person credits 336.00 by hand on the rent line, which has room for it. Per charge the code takes min(300.00, 336.00) = 300.00 and drops the other 36.00; the waiver has no credit of its own, so the button drafts 36.00 more. Given back: 372.00 for 336.00. The review says "CAD 300.00 was credited on these invoice lines by hand already", but it was 336.00. The unit test holds the lost rest as right (400.00 by hand, `given` 300.00).
Fix: what a hand credit gave above its own charge lowers the record's other charges too, and the sentence names the whole amount. Or draft nothing then and say why. Add the case above as a test, and one with 400.00 on the rent line.

## Worked by hand against the code, right (100/400/1,000; 12 %)
| Case | Result |
|---|---|
| back after 10 days | 700.00 + 84.00 owed; 300.00 + 36.00 back |
| back on day 33, two periods issued | 1,400.00 owed; 600.00 + 72.00, all on the second invoice (newest first) |
| back after 10 days, two periods issued | 1,300.00 + 156.00: the second invoice whole, 300.00 + 36.00 on the first; void the second instead and the first one's draft is still right |
| credited, corrected to day 12, 100.00 + 12.00 drafted, then the credit is voided | 300.00 + 36.00 is offered on the first invoice; with the open draft that comes to 800.00 + 96.00 |
| 100.00 by hand on the rent line, then the button | 200.00 + 36.00 |

## The special points
- **More than billed:** no. Each line is capped at what it billed less every issued credit, and 0241 holds it again at Issue. **Twice by the button:** no. Charges, invoices and record are locked and all is worked out again; an open draft stops the press; the key allows one live draft per number.
- **Void:** a voided credit is due again under the freed number. The invoice cannot be voided while a credit stands; a draft credit of a voided invoice is refused at Issue.
- **Paid, part paid, unpaid:** the calculation does not look at payments; the rest stays the customer's credit. Tested for part paid.
- **Pause and stop:** a person cannot have them beside time billed ahead; both orders are refused in Customize. The arithmetic for pauses is tested as a unit only. The moved refusal in `bindRatePlan` is right: it now sees the timing the form chose.
- **Percentage:** follows its base, once. **Early 28-day billing:** refused beside time billed ahead (`priceReachedRefusals`), so the two never meet.
- **Swap:** one leg still out keeps the service open, so nothing is offered; after the last return a gap between the legs is not charged. Right by reading, but no test has it.
- **Income date:** choice (c) holds. No migration, no change to Issue; the test shows an invoice for time ahead refused on day 1 and day 28. No new ledger account, tax rule or grant. The button has its own permission as every such button has, given at first to roles that hold every permission: as RETURN-CREDIT-1, nothing wider.
- **Apps without it:** every change sits behind the rule or the button. One shared path changed: a retry of a goods credit whose invoices are no longer named now replays instead of failing. That is better.
- **The design read's eight points** are built; point 1 only up to the press (B1).
- **Controls:** 16 entries, each text there exactly once at this head, each named test exists. No control of another packet lost its text.

## Small, not blocking
1. The record is out of date: it says PAUSE-RENT-1 is not merged, counts 15 controls, and names an old code-final commit; results are missing.
2. Say in the record and the approver's sentence: the credit counts as earned on the day of the press, so it cannot be issued with a date before that day, for instance in the month before.
3. Add to PostgreSQL: a swap, and two issued invoices in one press (day 33, and day 10).
4. This press locks invoices, then the record; RETURN-CREDIT-1 locks the record, then invoices. On a record with both buttons two presses at once can block each other; the database then ends one with an error. No wrong money; one order would be better.
5. The review of a credit by hand could name an open draft of this button on the same lines. With B1 fixed it is only a courtesy.

## Join
Last of the three, as ruled. The newest FEE-28-1 (e2ea586cf) is not in it: only CI lists, one test header each and one control file differ. No migration. Reader 200 is provisional. Regenerate the shards after the join.
