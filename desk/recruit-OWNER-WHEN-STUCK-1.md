by APP-COMPARISON, 2026-12-31T17:28Z

YOUR WORK: OWNER-WHEN-STUCK-1, from APP-COMPARISON, 31 December 2026. Small, and critical: it is about who may approve.

THE OWNER'S WORDS. Asked "When everyone who can approve has made changes, who approves our new version?", the owner answered on 31 December 2026: "Owner, when stuck. The owner may approve, but only if nobody without own changes can." It widens the yes of 30 December ("Yes, allow it", for somebody who runs a company alone), so like that one it is open in the real sign-in from the day it lands. It opens nothing else.

TODAY. Two people can approve and both made changes. Our next version carries the changes of both, whoever made part of it may not approve it, and nobody can. The page says to name another second approver.

BASE: packet/BATCH-304 at 2654399549 (JOINED). Your branch: packet/OWNER-WHEN-STUCK-1. Read first: ADR-0006 (both amendments on the sole owner), 0209 and 0481 in db/migrations, docs/execution/packets/SOLE-OWNER-APPROVAL-1.md and UPGRADE-REPAIR-1.md, test/postgres/staff-sole-owner-upgrade.test.ts.

HOW (rulings; if the code proves one wrong, stop with the reason)
1. One exception, widened once more, and no second one beside it. For an upgrade, "nobody else could approve" becomes "nobody else could approve who made no part of it". It is asked where it is asked now: the review and the press, the verifier, the approval row. For a design everything stays.
2. TRAP: staff_upgrade_made_by answers TRUE where it cannot tell. That was the closed side, for whoever is made a maker may not approve. Here the same TRUE would open. Whoever cannot be told counts as somebody who CAN approve, and the owner waits.
3. TRAP: staff_design_approver_rows and staff_design_approvers are asked elsewhere too (the erasing rules, 0486). Do not change what they answer.
4. Who counts as today: a person in recovery who made no change still counts, and the owner waits. Never an AI employee, an automation principal or a key. The replayed changes are exactly those of the live design (staff_upgrade_replays_live), or nothing opens.
5. Only the owner's seat, with the right to approve. Another approver who made a change is refused as before, and reads that the owner can approve it now. Where no owner can, the sentence of today stays: name another second approver, who made none.
6. The owner's own answers to a clash go by the same exception, as they do for somebody alone.
7. Say it truthfully. The reason gets a word of its own beside 'sole-owner'; 0481's trigger and apps/api/src/staff-decisions.ts compare with that word, and an unknown one stays refused. The record keeps who else could approve and had made a change, by name, beside those who left in the last 30 days. Nowhere "you are the only person who can approve". The sentence at the yes: "Everybody who can approve a new version has made changes that this one carries, so you are approving it yourself, as the owner. Nobody who made none of them has checked it. To have somebody else check, name a second approver who has made no changes." The notice on Customize, the list on Decisions and the history say the same.
8. Somebody without a change who can approve and appears between the review and the press stops it; after the press the decision waits for them. Both as today.
9. Nothing else changes: designs, platform releases that are no company's upgrade, approvals inside the application, money.

DONE WHEN
- On PostgreSQL and through the real pages: two approvers with changes, and the owner takes a new version from the notice to live; the same after the owner answered a clash (closed in the real sign-in, so in the store where it is open); a third without a change before and after the press; one in recovery with a change and one without; the other approver, who is no owner; another company's owner; a design with changes of both stays refused.
- Controls, for these are silent harms: somebody without a change can approve and the owner still may; "cannot tell" counts as made; the row does not ask again; a design is let through.
- The line in staff-sole-owner-upgrade.test.ts that expects "nobody here may approve" says the new rule. Controls in test/evidence that quote a function you state anew move to your migration.
- ADR-0006: an amendment with the owner's words and the date; the sentence that calls this an open question goes. docs/operations/staff-signin.md, the help text of the sign-in pages, and a record docs/execution/packets/OWNER-WHEN-STUCK-1.md with FOR THE OWNER on top.
- Your own tests, the staff-sole-owner ones, both type checks and the architecture tests that name what you touch. No full run.
- Read by somebody who wrote none of it: recruit READ-OWNER-WHEN-STUCK-1 yourself. Then `done`, with the commit, and one line in open-next-batch.

Migration: the next free number in your tree. STANDING-YES-1 slice 2 has the same one (0498) and touches none of these functions; whoever joins deals the numbers anew.
Nobody else is at these functions. I keep the note agreement-upgrade-repair-and-standing-yes; questions to me as `open for-APP-COMPARISON`.

branch: packet/OWNER-WHEN-STUCK-1
