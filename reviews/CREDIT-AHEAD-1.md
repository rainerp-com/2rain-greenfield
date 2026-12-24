Verdict: ACCEPT
bcee3090a8543b232cd9222fbbf4a912d63d6140

Code review, round 2, by reading only (nothing was run). Read: only this packet's own changes since 64aa296b3 (85a303c01, bcee3090a). Both blockers are closed. The new check at Issue also refuses some drafts that are right. It does so openly and no money goes wrong, but fix points 1 to 3 before the join. The later merge of PAUSE-RENT-1's repair is not covered here.

## The blockers
- **B1, closed.** `unusedTimeProblem` works out what is due again at the review and inside `#issue`, under the lock of the invoice, which every other line credit takes too. 300.00 by hand after the draft: refused, "at most CAD 36.00 is still due". Once that credit is voided, the same draft can be issued. A typed credit note used since: refused. Two at the same moment: the draft stands only when it was first.
- **B2, closed.** 336.00 or 400.00 by hand on the rent line leaves nothing; 310.00 leaves 26.00; the whole amount is named, and what counts for another line is said. By hand: 336.00 on the rent line, then corrected to day 5 (600.00 + 72.00 too much): 336.00 more, right.
- **Several drafts of one press:** either can be issued first; the second stays right (day 10, two invoices: 1,000.00 + 120.00 and 300.00 + 36.00).

## Does the check refuse anything that is right?
| Case | Answer |
|---|---|
| credit by hand on a line of another record, or on another charge that is not billed too much | not refused, not counted: right |
| credit by hand on the same rent line for another reason (100.00 for damage) | refused with the rest that is due; pressed again it drafts the rest and says so: as ruled |
| the person's own extra line on the draft | not touched |
| goodwill note without lines, for another reason, used on the invoice after the draft | **refused, whatever its amount** (point 1) |
| the same, used on the record's OTHER invoice | **refused as well** (point 1) |
| the person who issues may not read the rule's quote | **refused, with untrue words** (point 2) |

## Before the join
1. **Goodwill.** 20.00 for a late delivery stops a right draft of 336.00. That follows the design read (nobody can say what it was for), and by hand is the way out. But the text ends "Remove this draft and press again", and pressing again drafts nothing: leave that sentence out there. `now.typed` also looks at every invoice of the record: a note used on the first invoice stops the draft for the second, and "used on this invoice already" is not true of it. Ask only about the invoice this credit names.
2. **Rights.** The quote has a permission of its own, and the check reads it as the person who issues. Without it `planUnusedTime` answers with no amounts, and Issue says "By now nothing is due any more. ... you do not have permission to read its quote. Remove this draft": a right draft would be thrown away. When the amount could not be worked out, say only that, and who can issue it; never "nothing is due", never "remove". Say in the record that issuing such a draft needs this right.
3. **Words for who may not read.** The refusal uses `typed.text` and `notes[0].text`: number and amount of a credit note the person may not be allowed to read. Use `plain` there, as the press (`saidOf`) and `#creditWarnings` do.

One test each for 1 (the other invoice) and 2, and a control for the typed note at Issue (`if (now.typed)`): it has a test but no control.

## The small points of round 1
Swap and two invoices in one press: tested on PostgreSQL, amounts right. Lock order: record, then invoices, for this press, its Issue and the credit for goods. The approver's sentence names the day of the press. Controls: 18, each text there exactly once, each named test exists. **Still open:** the record (results, 18 controls, PAUSE-RENT-1, the lock order, the day of the credit).

No migration, right, account, tax rule or change to the income date in this round.
