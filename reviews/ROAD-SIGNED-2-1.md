Verdict: ACCEPT
b4a598ed739f161f4df24c5d0e9983597f3f20df

Read by BATCH-305, who built none of it: the difference to packet/ROAD-SIGNED-1 (324ce8adc), 0500_answers_road.sql and 0501_answers_open.sql whole, the service, the pages and the changed tests. Git only: nothing was run for this read.

## Musts
None on this commit.

## For whoever joins it: it does not go on top of OWNER-WHEN-STUCK-1 as it stands
0500 replaces text inside `staff_upgrade_made_by` and looks for `SELECT coalesce((`. OWNER-WHEN-STUCK-1 (0503 in batch 306) rewrote that function to ask `staff_upgrade_maker`, so in the picture of packet/BATCH-307 that text stands 0 times. The migration then stops with an error: loud, nothing goes wrong silently. The other five texts stand there once each.
- Cure: count `staff_upgrade_answered_by` inside `staff_upgrade_maker`, as a certain maker, and drop the replacement in `staff_upgrade_made_by`. Do not only loosen the search: then the owner-when-stuck road, which asks `staff_upgrade_maker` too, would not know the senders, and somebody who sent the answers could say yes to them as the owner who is stuck.
- Test: somebody sent the same answers, the row names another person, and the sender is refused, on the ordinary road and on the owner-when-stuck road.
- That difference needs a short read of its own.
- Also: new numbers (0510 is taken in 307), and the two triggers in the expectations of the sole-owner tests.

## What I looked for and found in order
- Shut: sending, the state and the refusal all ask `staff_answers_shut`; with the triggers of 0490 on, nobody is asked anything.
- Who: only an active account with a live session that may change the application sends; the worker acts as the sender, taken from the request and not from its own input.
- The answers prepared are compared with those sent, and the version can be decided only while its request stands.
- Everybody who sent these answers counts as a maker, not only the name on the row.
- Withdrawing and saying yes at the same moment wait for each other; an old pointer is refused; one lock for each company.
- Who may not read a named record type is told that something is withheld, not what.

## Shoulds
1. The comparison of answers is `@>`. For jsonb that lets added list members, another order and duplicates through. The approver still reads the real text, and rights for a role are asked of the sender, so no harm found; an equality on the answered parts would say what is meant.
2. `staff_answers_needs` excuses an approval that goes by its place: where our version changes the same place, a stricter approval of the company's own can go without being named as such. Say it in the text the approver reads.
3. The kept `earlier` and `changes` parts are not compared. Compare them, or say in the record why not.

## For the owner
The sender's rights are not asked again when the version goes live, as for an ordinary change. The record says so.

## The opening, read separately: aa0f666876ecf5d94e61dc6839c916d3e54ddfd2
In order. 0501 takes off exactly the two triggers `upgrade_answers_closed` and nothing else; the picture, the record and the sign-in page say the same. Take it only after all three pieces are on main, and after the cure above where OWNER-WHEN-STUCK-1 is in.
