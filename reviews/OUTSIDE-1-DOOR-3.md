Verdict: ACCEPT
f5abc3b279d803fbf9bfec877098869fecae5c49

Third read of OUTSIDE-1-DOOR: only 76c3d2e551..f5abc3b279. Git reads only; I ran nothing. No blocking point.

## The blocking point is cured
- **Every way I named is followed** in `writesOf` (`outside-costs.ts`): what a step sets, what it puts on an added line, fixed words of a page button, a bill's words (also of a bill that collects from several types), and a button's `mark`.
- **Company rules:** steps are read through `mergedSteps`, so a step that a rule proposes counts as any other. The unit test gives the same digest for both.
- **One walk:** the digest (`fillsOf`) and the list of costs (`costPartsOf`) both take their writes from `writesOf`, so a writer added there reaches both.
- **Can they differ?** Not in what the design writes. Calculations still stand in two lists: `MADE_OF` in `outside-door.ts` and `costPartsOf`. Today the first holds all of the second. The answers differ on purpose: the digest is of one design, the costs are of all that were live.

## The four small points are done
1. The archive trigger takes the doors by `door_id`, one by one; the snapshot has the same text.
2. The hold on the company's row at the yes has a test with two sessions.
3. The order of buttons no longer changes a digest.
4. The wide control now accepts only `1 !== 16`.
The two sentences for the owner are in the record; what the yes does not cover is also in the signed words, tested to the letter.

## Did it bring anything new?
- **A refusal that is too wide:** none found. A line charged at a price made of cost and mark-up stays offered; only one charged at the bare cost, or at a field that once held it, is refused.
- **Words that name something withheld:** no. What put a cost there is told by the label of the action. Fixed words go into a digest and are not written out.
- **A design that worked and is now refused:** none on main, for main has no "Show outside" yet. On this branch, a view that shows such a line or total must take it off, which is what we want.

## Does each test go red without its cure? (by reading; the author ran the controls)
- Steps taken out: 5 of the 16 forms fall together, `11 !== 16`, and the line's rate is offered. Right.
- The other order of doors: the trigger holds the later door, so the second session cannot take it. Right.
- No hold: the archive ends before the yes, sees no open door, and the door is live again after the company comes back. Right.
- Fixed words, bill words, mark, rule and moved button have no control of their own, but each has a form or case that fails without it.
- All 50 originals stand exactly once in their file; the count is right (2685 = 2643 + 42).

## Seen and not built: harm to a real company before COST-FOLLOW-1? None blocks
Nothing goes out while the door is closed. Beyond that, none of these carries what an item costs:
- `addLine.relations`: no. Links on a line; lines and linked records stay in.
- `parentRelationId`: no. It says which record the line belongs to; its amounts are followed by their own fields.
- `numberFieldId`: no. The line's number.
- `shortfall.toFieldId`: no. A quantity that is missing, on a line.
- `unit.toFieldId`: no. The name of a unit, on a line.
- `stampFieldIds`: no. The date or time of the press.
- `backLinkRelationId`: no. A link to the record it was made from; links stay in.
- `describeFieldId`: no. Quantity, slip, hours, rate or share as billed, on a line. It can name an employee, so follow it before lines open.
- `draftNameFieldId`: no. The customer, and the total that customer is billed.
- `links` of an opened record: no. Links to the record of the step or to what was booked.
All of them must be on the general list before the door's word is stored, for adding one later changes the digests and asks owners for a new yes.
**Not checked:** the full run, the join with batch 286, and the cost of the trigger under load.
