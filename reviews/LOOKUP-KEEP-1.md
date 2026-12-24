Verdict: ACCEPT
27bc978d825410235bd88bccef76b216881b735f
# LOOKUP-KEEP-1: independent review, round 3 (Critical), 24 December
Read: the diff 3171c08ce..27bc978d8. By reading only; nothing was run. No later commit was on the branch. Rounds 1 and 2 stand in this branch's history (5a3c37cb4, 360250b49). The code is accepted. The two points under "Before BUILT" are small and need no new round.

## Round 3

**R1, a typed price dropped in silence: cured.** Each way:
- **Page, saved line:** no box; "not shown to you" stands there, in the table, in the job's own fields and in the parts renewed in place. It is left out of the "Required" check. A value sent for it all the same is refused by the field's name, "Nothing was saved", and the save stops. Test: a clerk types 45.00 on a new line; reopened there is no box; 50.00 sent by hand is refused; quantity 1 to 2 gives 45.00 and 90.00.
- **Page, new line:** the box is there and 45.00 is stored. An import makes records the same way; by reading only, no import was run.
- **Direct call, and so the assistant:** 50.00 typed by the clerk is stored, 50.00 and 150.00, tested by a direct call. An "empty" for a hidden value still changes nothing and is not mentioned; that is the ruling of round 1.
- **Button:** a value asked at the press is stored as typed. A step writes the design's values, not a person's box. Neither changed in this round.
- Controls: `start-offers-an-empty-box`, `start-drops-what-was-typed`, and `start-page-sends-what-is-hidden` on its new text.

**Does the answer tell the price or cost? No.** The new words name only the field. The refusal comes before anything is compared with what is stored, so a right and a wrong guess read the same.

**What else changed, as ordered in the lane note**
- A proposal that empties a hidden price cannot be approved by somebody who may not see it: "valueHidden" in words, nothing written, the request stays open, and somebody who sees the price decides it. Test (80.00 stays, then goes) and control.
- The approver reads that the field stays hidden after the rule is taken off or changed, on new records too.
- No migration, grant, permission, account or tax. Nothing else in product code.

**Older tests and controls.** No test is weaker. The old-cost tests now use a line of their own, and two-sided amounts are still compared. All 914 controls on files this packet touches name text that is there exactly once. ONE CONTROL IS GONE, see 1.

## Before BUILT
1. `start-count-tells-the-price` was taken out in 27bc978d8, and no commit or record says why. It proved a claim ordered in round 1: a count of parts above 30.00 is hidden with the price. The code (`total.filter` in `totalsOnRead`) and the test (`dear_items`) are still there. Put the control back, or say in the record why it can not turn red.
2. The new sentence promises more than the code does (`STAYS_HIDDEN`, `starting-value-offers.ts`). The guard after a rule is off covers item costs and agreed prices. For a source on a type the company built itself, the protection is a check of the roles when the design is changed, and it reads only rules that are still on.
   Example: the owner's "Materials" has a cost of 20.00, a part started as "Cost of Material 20.00 plus 60 %". The rule is taken off; later a new role may read parts and not materials. Nothing refuses that role, and it reads 20.00 in the old evidence, although the approver had read that it stays hidden. While the rule is on, the same role is refused.
   Cheapest: say the sentence only where the source is an item cost or an agreed price, and elsewhere: "who may read this type from now on also reads what it was made from". Better, later: the role check also asks about former rules.
3. The record is still the one of round 2. It lacks: round 3, the older server under Limits, the test of claim 10. All three were ordered.

## Not blocking
- Not new, and missed by me in rounds 1 and 2: the card of a waiting or old approval shows the proposed values as they were typed (`recordApprovalFacts`), also a price the reader may not see. A manager proposes 50.00 on a line; a clerk who may read the job but not the cost reads "Item price 50.00" on the request. It is what a person typed, never the cost or the evidence. EXT-FIELDS-1 names the same gap for customers as not checked. One cure for both: leave withheld fields out of the card and say so. Do it at the join, because READ-SCOPE-1 needs the same.
- Round 2, point 5 stands (a field in between that later becomes a calculation of a cost); I found no change in Customize that does it.

## For the join
**Reader 211** (`STARTING_VALUE_OPERATION_READER`), for operations. READ-SCOPE-1 has query reader 219. Keep both in the closed lists. Both packets take test shards from 356 on (here 356 to 362): pack again. Also company-rule-pins and part-pairs.json.

**HISTORY-1.** It shows only what the person's own read of the record returns and does not name as withheld. The evidence stays withheld after the rule is off, as long as `formerStarts` survives the merge of `agreed-prices.ts`, `request-runtime-view.ts` and `request-runtime-view-service.ts`. Add one joined test: rule off, a clerk opens "Changes" of the old line and reads neither 20.00, 32.00 nor "plus 60 %". Point 2 above is seen there too, for sources on own types.

**READ-SCOPE-1, the owner's tick.** The engine leaves room; nothing stored changes. The tick must:
- take the price, and what is worked out from it, out of BOTH sets (cost and agreed prices), never the evidence, cost or mark-up;
- also work for a rule that was taken off;
- pass the companies into `emptiedUnseen`, else a manager in one company who is a technician in another gets the stricter answer.
The page needs nothing more: it follows `withheldFieldIds`, so the box comes back for whoever has the tick. `STAYS_HIDDEN` must then name the tick. READ-SCOPE-1 refuses a save that names a field hidden from a role; this packet stores what is typed for a price hidden by the cost right. Keep the two apart, and test one of each after the join.

## Gates still open
- A full CI run: GitHub shows none for this branch.
- This packet's 28 controls and the seven older ones seen red: no result is written down.
- The record (point 3), its status and CI tier lines.

## Not verified
Nothing was run: the page test, the approval test and the controls are read, not seen green or red. The pair list, the digests of claim 10 and the timings are the lane's word.
