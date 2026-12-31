Verdict: ACCEPT
1cf9955eb054dea148183bd081cb37a88e510cc6

Read against 2654399549 (packet/BATCH-304), by git only. No test was run by this reader.

## Musts
None.

## Shoulds
1. **An approver can be told something untrue about the owner.** In `staff_release_target` (0498) the refusal "you made one of the changes that this new version carries, and so did everybody else who can approve. The owner can approve it now." is given wherever `staff_owner_decides` answers for an owner. That function looks at everybody except the owner and never at whether the owner made a change. Take an owner who made none and one other approver who made one: the other approver, opening the version by its ID, reads that the owner made a change too. Nothing opens wrongly by it: they are refused, and the owner can indeed approve, in the ordinary way. But ruling 7 asks for the truth, and 0481 said nothing of the kind here. Cure: give that sentence only where `o.made` holds, and for an owner who made none say only that the owner can approve it. One line in the test: an owner without a change, an approver with one.
2. **Pressed as the only one, and an approver with a change of their own is added before it is recorded.** Until now that press ended for good with "decision waits for another approver". Now the reason turns from `sole-owner` to `owner-when-stuck`, so the signed text is another one, and `staff_apply_decision` (0276) raises 'reviewed decision changed'. No receipt is written; the verifier refuses it on each pass until the proof runs out, and the owner is not told why. The same happens where one more approver with a change is added after an `owner-when-stuck` press. It fails on the safe side and a new press works. Cure: a "not applied" receipt with that reason for a signed own approval whose text changed, or, if that is left for later, a line in the record. ADR-0006 and 0209 describe only the case that ends for good.
3. **The record has the bare word GATES where the runs belong.** At this commit nothing says which tests and which controls ran, or with what result. Fill it before the join; whoever joins should not take the six controls as proved red until it says so.

## What was looked at
- **RULE ZERO**: no page, record type or trade is named. This is the approval that the blocks stand on.
- **The nine rulings.** One exception, widened, asked at the review, the press, the verifier and the row. "Cannot tell" waits: a missing upgrade gives NULL, a replayed change without its row gives "not made", and both count as somebody who can approve. `staff_upgrade_made_by` still answers TRUE there. `staff_design_approver_rows` and `staff_design_approvers` are not touched. Somebody in recovery without a change still counts. The replayed changes must still be exactly the live ones, at the terms and at the row. Ruling 7 holds except for should 1.
- **Who gets in**: only the owner's seat, with the right to approve this very target, and a person by `is_not_a_person`. A design never reaches the new part, for its upgrade is NULL. A platform release that is no company's upgrade has no changes and stays refused to its maker.
- **Two at the same moment**: the other accounts are locked and the authority lock is taken before anybody is counted, as in 0209. The row asks again and wants the same reason that was signed, so a third word, or the wrong one of the two, is refused.
- **Functions stated whole again**: 0481 is the last text of `staff_release_target`, `staff_own_approval` and `staff_upgrade_made_by`; no migration between it and 0498 changes them in place, so nobody's lines are lost. The change of 0469 in `staff_sole_owner` stands, for that function is only called.
- **The list for the owner is complete**: three new functions, all taken from PUBLIC and granted to nobody. No table, column, right, login or setting.
- **ci.yml**: the 924 changed lines are the same lines in another order; nothing is added or taken away.
- **Controls**: each of the 18 entries that quote 0481 or 0498 finds its text exactly once. By reading, the six new ones turn red at the sentence they name.
- **The tests** make their own field and people, and go from the notice through the real pages to live. The answered version is tried up to the row only, as the record says; ANSWERS-SIGNED-1 has the rest.

## For the owner
- From the day it lands, an owner can take our new version alone where everybody else who can approve made a change in it. The page says that nobody without a change has checked it, and names the others.
- The worst it could do: a fault in our new version, or in how it meets the company's changes, goes live with nobody independent having looked. An owner can also come to this by removing the approver who made no change; the approval then names that person, who removed them and when, for 30 days back.
