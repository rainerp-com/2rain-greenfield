Verdict: REVISE
305a3d5509bd02473d94c25cbf0c0172532fc4cf

Design read: GO WITH CHANGES. Go on building; the publishing script knows only ACCEPT and REVISE on line 1.

Design read, by reading only, against packet/BATCH-263 (088454c48). This is the design for the corrected job. The direction is right: shares inside the Bill button that exists, "bill up to" instead of "this much more", figures frozen on the claim, no new account, tax rule or right. Go on, with 1 to 6 settled before the migration is written.

## The answers that hold
- **Not rebuilt:** `linkedHereIn` and `linesIn` are used as they are. What `stays` adds is really missing; FACTS-1 lists it as left open.
- **The arithmetic:** agreed x percent, half a cent up, less what live bills charge. The last bill takes the exact rest, and a void in any order comes out right as long as the claim stores the STEP (40, then 60), not the "up to" figure. Say that in the record.
- **Two people, and the same press twice:** right, through the button's own key and the line's lock (0262).
- **An app without it:** both keys absent, no byte changes.

## Money: change before code final
1. **The second bill cannot be made today.** The percent stands on the line, so typing 100 after the first bill changes the line. (a) With `lock` declared, `requireNotInvoiced` refuses every edit of a line on an issued invoice (docgen-invoiced-guard.ts:131). (b) Without it the press skips the line: "already on an issued invoice. Void that invoice" (docgen-bill.ts:1168-1181). Decide by field: after an issued share the percent may change, never below what is billed; the agreed amount and the deposit may change only by a rule you state; tax code, customer and currency may not. Join with BILLED-CHARGE-1, which edits the same guard.
2. **The unbilled 60 % disappears from sight.** `unbilledLinesRead` takes a line with any issued claim as billed whole (unbilled-lines-read.ts:524), so after 4,000.00 of 10,000.00 the Close and Issue pages say nothing is left to bill, and 6,000.00 is lost in silence. It must say 6,000.00. Go through every reader of a claim: `unbilled-lines-read`, `record-invoiced-read`, `line-account-read`, `docgen-open-drafts`, the credit plan. One test each.
3. **The key.** `open_item_supplied_lines_consumed_key` allows one live claim per supply key, and a line has one key. Say the new key. Keep the first five parts where they are (readers take the record from part 3) and add the share's own part last. "Billed so far" and the caps must sum by SOURCE LINE over every button and invoice type, not by one button's key prefix. Else a second invoice type, or a button taken off and added again, bills another 100 %.
4. **Credits are not mentioned.** An issued bill that is paid is corrected by a credit note, not a void. 0262's credit rows follow only claims with a quantity, so a credit of 1,000.00 on the first bill frees nothing. That may be the rule (it is today's for whole lines), but then the page says "Billed so far 4,000.00, of which 1,000.00 credited" and how that money is billed again. Never let "billed so far" be silent about it. Exact test.
5. **Agreed amount lowered.** 4,000.00 billed at 40 %, then agreed becomes 5,000.00 and up to 60 %: 3,000.00 - 4,000.00 = -1,000.00. The design refuses only when the bills exceed the whole agreed amount. Refuse every step below zero in words, and say a step of 0.00 bills nothing. After a raise, "Billed so far 40 %" is no longer true (4,000.00 of 20,000.00): show the amount and today's agreed amount beside the frozen percent.
6. **The deposit is a figure, not a deduction.** The press freezes 800.00, but a person applies the receipt by hand and may apply 0.00 or 2,000.00. "Deposit used 800.00 of 2,000.00" is then untrue. Keeping it off the bill's lines is right (tax, no new account). So: (a) say "To take off this bill: 800.00" and beside it what IS applied, read from the applications; (b) the Apply page opens with 800.00 filled in, or the page says to type it; (c) the database holds the deposit cap as well, live deposit shares never above the agreed deposit (the design's list of database rules leaves it out); (d) refuse a deposit above the agreed amount, or in another currency; (e) a void while the receipt is applied behaves as today: name the step. Tell the owner plainly that taking it off is a second yes.
7. **Between press and Issue.** A draft of 40 % is open and somebody types 60. Issue must refuse, or bill exactly the frozen 4,000.00. State which, and test it. The invoice line's amount changed by hand on the draft must never be issued with a claim that says 4,000.00.
8. **Older release and rollback.** Right that the DATABASE refuses whole and share on one line. Do it for both orders and for rows written by a runtime that does not know shares; "whole" is a `consume_once` claim whose `sources` name the line. Also test: roll back with a share on a draft, press the old button, go forward again. The total is never above 10,000.00.
9. A phase that is a record of its own, not a line, has no lines to share. The brief speaks of "a phase". Say in the record that the phase is a line, or that the phase record carries one line.

## Part 1, `stays`: change
10. **Do not trap old open tasks.** "Every write that leaves a linked record outside the wanted stages" also refuses a new note on, or a step forward of, a task that was already open when the rule came. Refuse only a write that BRINGS a record outside: made, reopened, brought back, linked, an answer changed from good to bad.
11. **Lock strength.** Two people save two tasks of one job. Both hold the job `FOR SHARE`, and if either write then changes the job (a total, a linked step) they deadlock. ADR-0094 point 9 takes the header `FOR NO KEY UPDATE` for that reason. Use the lock the write will need anyway, `FOR SHARE` only where nothing writes the job, and take several parents in ID order. Test two at once with a total on the job.
12. If another action also leads to the "closed" stage, an open task can be there without this rule. Say so to the approver.

## Still to be answered (the design leaves it open)
"A total over records a button made" is said to come later. The claims already give "billed so far" without storing a total. If nothing more is needed, write that and close it; do not build a second stored figure.

## Not verified
Nothing was run. No code of this packet existed when I read it.
