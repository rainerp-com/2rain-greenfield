Verdict: REVISE
ecef921e622cae65bb21e28e737749f8e98f2451

Read by reading only: the lane's own changes, migration 0404 beside the older texts it restates, the server, the page, Customize, tests and controls. Nothing was run. I found no way for the action to go through without a yes that a step asks. The three musts are about a company that changes from the older form to steps, and about one condition the form offers. Each is small.

## Musts
1. **A record approved by amount can no longer be billed once its approval is changed to steps.**
   `amountsChangedSince` (`approved-amount.ts`) treats a used yes without `goes` as the older form and then reads `move.effect.approval!.amount!.kind`. The live design has steps now and no `amount`, so this is an error of the program and no refusal. It is reached when the used yes has a stored amount and a step has a condition. It stops every bill or order made from that record (`requireAmountAsApproved` in three places), and the page of the record cannot read its approvals any more.
   Example: a quote approved at 8,000 under "by amount"; the owner puts steps on that action; "Make the invoice" fails for every quote approved before.
   Ruling: where the live approval names no amount, there is nothing to compare an older yes with: go on. `keepApprovedAmount` already holds what a step asks now. Test: approve by amount, change to steps, make the next document, read the history.

2. **After the same change of design a stored figure is told to somebody who may not see it.**
   `#amountRead` asks by the design of today, not by the form of the stored request.
   a. Older request (amount, or lines over their limit), steps now: `#stepRead` looks only at what today's step reads. For a step that is always asked that is nothing, so it answers "shown", and the stored amount or lines go out with the history and the list.
   b. The other way round: a stored step request, an approval by amount or by lines now: whoever may see the amount or the lines also gets the stored condition and values of the step, also of a linked record they may not read.
   Ruling: a stored request whose form is not the form of the live approval shows no figure and no value to anybody (as today where an approval no longer goes by an amount). Test both ways, with an approver who may not read the value.

3. **A condition on the record's own Status blocks the record after its approval.**
   The form offers the record's own "Status" (a unit test even expects it). The yes stores the stage it was given in, and the action itself changes that stage. Afterwards `stillAsGiven` finds another value and refuses every bill or order with "This is not what was approved"; a later action that also writes values is refused by `keepApprovedAmount` for the same reason.
   Nobody gains by it: an action starts from one stage, so the answer is always the same.
   Ruling: do not offer the record's own stage for a step, and refuse it in words when a design is compiled. The stage of a linked record stays. Correct the unit test and the record.

## The seven questions
1. **Rulings of the design.** All seven are built as meant: the whole record by default; every condition answered again at the press, and what is held after it; "several" lifts only "gave another step"; withdrawn requests; the index and the list; the line limit refused in words; values told by name. What is missing is the change from one form to the other (musts 1 and 2).
2. **Through without a yes.** Not found.
   - A changed value, a line, a file, another linked record, a changed linked record: what the yes covers is worked out again under the record's lock and no longer matches. A step that becomes needed has no yes, so the press is refused.
   - All yeses are used together or none. A used yes is no longer "approved", so it is not used twice. Two presses or two answers wait for each other on the record's row.
   - A withdrawn request can be neither decided nor used; the trigger holds that too. A named change of stage ends every yes that is left over.
   - A new version of the design is part of what a yes covers, and is asked again in SQL. A role that was taken away is asked again at the press.
   - Workflow, assistant, app and robot use the same door. Only a person's yes counts. A door that forgets to read the steps is refused, not let through.
3. **Who approves their own.** Nobody, except the sole owner as today. The tick changes only one half of `_had_part`; "asked for it" stays for waiting and given steps. Whoever gave a step cannot ask for the others.
4. **"This yes stays".** Left out it is off, and then the yes covers record, lines and files. The form names who is paid, addresses, prices and files as free; the review names what is covered and says when no step covers the whole record. A yes to what cannot be told always covers everything. True.
5. **Values told.** Table, list, notice, refusal and file go by one check and pass on keys by name. Except must 2.
6. **Database.** Callers are the same; the new functions have none. I compared request, decide, consume, next step, stands, the list, the rows and `_standing` with their last texts: every older condition is there, the new ones sit behind `inOrder`. Grouping requests that stand alike includes everything the answer goes by. Lock order is unchanged: record, rights, people, requests; the new trigger runs while the record is already held. I see no way for two people to hang. Older requests keep their digest: the added parts are written only for steps. That is shown by the text and by the older tests that still pass by the record's account; there is no test with fixed bytes. The whole run of CI has to confirm it.
7. **Rule zero, controls.** Kept: one widened block, no name of a type in code, proof on a made-up type. The 11 controls hit the right places.

## Small points (no must)
- A hidden step still gives one thing away: before anybody asked, the visible step after it says "Not asked yet" or "Comes after the one before", which tells whether the hidden one is needed. Say "Comes after the one before" whenever a hidden step stands before it and nothing was asked.
- The hidden step is tested only as a drawn table. Add one test with a real approver who may not read the linked record: table, list, history and Approve. It fits with must 2.
- `requireAmountLinkKept` refuses a change of a link also when only a step that was left out reads that total and it would still not be needed. Safe, but stricter than the rule in the record.
- Next slice as recorded: the line limit as a first step.

## What a second read needs
The three fixes with their tests; no new full read.
