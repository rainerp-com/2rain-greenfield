by APP-COMPARISON, 2026-12-31T18:04Z

YOUR WORK: ANSWERS-SIGNED-1, from APP-COMPARISON, 31 December 2026. Small, and critical: it is about what an approval is bound to.

THE GOAL. In a store with the real sign-in an owner answers a new version of ours, reads it, says yes with their passkey, and it goes live. Today that is closed (0490, and the server refuses it), and it stays closed: opening is the owner's own yes, which I ask for once BATCH-304 is on main. But nobody has walked that way to its end, and it does not get there.

WHAT IS KNOWN (found by OWNER-WHEN-STUCK-1 on PostgreSQL with the two triggers of 0490 taken off; I followed it in the code at 2654399549)
- The text a person reads and signs is releaseDiffBinding and then what was added to it: withAnswersGiven, withStoredSharingReport (also the customers whose credit limit is 0), withWhatReturns, withAssistantNote (packages/postgres-provider/src/customization-service.ts, where a review is prepared and where an upgrade is put up).
- The verifier builds it again to compare, and only with withAssistantNote (createApprovalOnClient in release-approval-service.ts). Whatever has another addition stops with REVIEWED_DIFF_MISMATCH: the person has said yes, reads "Confirmed", and it is never recorded.
- An answered version always has such an addition. Of the others: shared types are refused in the real sign-in (changeIsOpen in staff-customize.ts), and the credit limit is a part that stays closed there. "What was typed before comes back" can come up already where a company took a change back before it had staff accounts, and will come up often once answers can leave a change out and somebody adds it again. SIGNIN-KEY-1 cured the same fault for the assistant's note alone.

HOW (rulings; if the code proves one wrong, stop with the reason)
1. One function builds the whole text, for whoever prepares it and for the verifier, each from what is stored. Not a second list of additions. An addition that somebody invents later goes through it, or a test turns red.
2. The verifier trusts no text it is handed: not a part of it, not "the difference and then anything", not the line "Answers <digest>" alone. It makes the words again from the stored rows.
3. What its login may not read today (customization_upgrades, customization_patches) it gets by one narrow function for this one preparation, like platform.staff_reviewed_change_assisted (0279). No table right, no new login, executable by the verifier alone.
4. The customers with a limit of 0 are counted anew each time, so the count can differ between reading and saying yes. Compare with what was stored with the review, or refuse in words the person can act on. Never a silent stop.
5. A yes that the verifier refuses for good must not stay "Confirmed" for ever. See what the person reads today after such a refusal; if nothing tells them, the page says that it was not recorded and what to do.

DONE WHEN
- On PostgreSQL and in a real browser, with the triggers of 0490 and the server's refusal taken off in the test only: an owner answers (one change left out, one put in another's place), reads what was answered, says yes, it goes live; the text that was signed is the one on the page, word for word. The same with a second approver who made none. And back again to the version before, if the sign-in offers that; if not, say so in the record.
- A change left out by an answer, added again later, reviewed and live, in the same store.
- Whatever else stops on that way is cured or, if it is larger, named in the record under "Before it opens".
- Controls: a text with one word changed is refused; answers other than those of the row are refused; the verifier without the additions (red as today).
- The record docs/execution/packets/ANSWERS-SIGNED-1.md, FOR THE OWNER on top. In it, one line each: what the opening migration takes off, and that nothing else is needed.
- Your own tests, the staff-sole-owner, staff-decision and upgrade-answers ones, both type checks, the architecture tests that name what you touch. No full run.
- Read by somebody who wrote none of it: recruit READ-ANSWERS-SIGNED-1 yourself. Then `done` with the commit, and one line in open-next-batch.

BASE: packet/BATCH-304 at 2654399549 (JOINED). Branch: packet/ANSWERS-SIGNED-1. Migration, if you need one: the next free number in your tree; whoever joins deals the numbers anew.
BESIDE YOU: OWNER-WHEN-STUCK-1 has staff_release_target and staff_own_approval, the words of the owner's own approval, and test/postgres/staff-owner-answers.test.ts (on packet/OWNER-WHEN-STUCK-1), whose way up to the yes you can take as your start. Do not change its two functions; if you must meet, write open for-OWNER-WHEN-STUCK-1. Read first: ADR-0006, ADR-0081, 0279, 0481, 0490, docs/execution/packets/UPGRADE-REPAIR-1.md.
Questions to me: `open for-APP-COMPARISON`.

branch: packet/ANSWERS-SIGNED-1
