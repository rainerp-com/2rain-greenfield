# ROAD-SIGNED-1 — one step back in the real sign-in, asked for, read and signed like a change

Status: BUILT
CI tier: pull request
Lane 2026-12-31, `packet/ROAD-SIGNED-1` from `packet/ANSWERS-SIGNED-1` 63154e2bc6. Critical: which version is live, and who says yes to it. Which blocks make this? None: it is Customize itself and the general "read it and say yes" step, the platform the blocks run on. Nothing here names a record type, a page or a trade.
**This is part A.** Part B, answering a new version of ours on the page, follows on the same road and stays closed.

## FOR THE OWNER
- **A change that went wrong can be taken back, also in the real sign-in.** Whoever may change the application opens Customize, reads what one step back takes away, and asks for it. Somebody else reads it on Decisions and says yes with their passkey, and the staff worker makes the version before live. The same for a new version of ours.
- **Nothing typed is lost.** It is hidden, and there again when the same change is made again.
- **Nobody gets round anything with it.** Whoever asks does not approve it, unless they are the owner and nobody else can. Where it would give a right back, make a role wider or take an approval away, whoever asks must hold that right, or be the owner; this is asked at every step until it is live.
- **OPEN FROM THE DAY THIS LANDS**, decided by the desk on 31 December 2026 (board: `agreement-desk-openings-answers-and-programs`, point 2). The worst it could do: two people together take the latest change back by mistake. Then they make the same change again, and what was typed is there again.
- **A yes that came too late now says so.** Where the terms of a change changed, or something else went live, between the yes and the worker, the page says it and nothing is approved. Before, the person waited and was told nothing.
- **New in the database** (migration 0499, provisional number): two functions for the login of the pages, behind a verified session: `platform.staff_request_step_back` (asks) and `platform.staff_step_back_state` (what the page shows: whether there is one, what stops it as counts, the name of a colleague who asked already, how the person's own last request ended). One for the staff worker: `platform.staff_review_request_kind`. Two columns: the kind of a request, and who asked for a step back. No table right, login, role, tick or clock.

## HOW
- **One road.** The request of 0207 carries a kind, `change` or `stepBack`; queue, lease, limits, withdrawal, lapse and refusal are its rows and functions. The shared functions are changed in place, one checked text each, so a newer text of another piece stays; a text that is not there once stops the migration.
- **One engine.** `#stepBack` holds every refusal of a step back. `rollback` (a store without sign-in) presses it; the staff worker asks it when it prepares and again when it goes live, as the person who asked.
- **The text** is `reviewedText` in the direction it has, with one addition, `stepBack` (`step-back-text.ts`): what goes and comes back, made by the verifier from the two designs; what is under way is counted once and kept with the review (`reviewed_counted`), as the customers at 0 are.
- **What it goes back to** comes from the database: the release whose go-live the live one followed, by the evidence its own approval named. The worker cannot name another, nor another person who asked.
- **What it asks of whoever asks**: `staff_step_back_needs`. Any difference in an approval of a record type that stays asks for the owner's seat, also where one comes back: stricter than a change is.
- **The same change again** after a step back may be sent again by whoever made it; before, it read "already sent for review".

## KNOWN, AND LEFT
- The very same change, added again by ANOTHER person as the first thing after a step back, still reads "Someone else already drafted this change. They can send it for review." Any other wording or a second change goes. Older than this piece.
- A new version of ours that was stepped back from is put up again for a decision in the worker's next pass, as every version that waits. It is not live before somebody says yes to it again, and it may stay there. One that a company had answered is not put up again by itself, and Customize says so (UPGRADE-REPAIR-1).
- One step only. A second one is refused as in a store without sign-in, and the page offers none.
- A person who may not read a record type reads "It also changes something that you may not open" in place of its name.

## CONTROLS (`test/evidence/ROAD-SIGNED-1.expected-red.json`)
`step-back-asker-approves`, `step-back-row-asks-again`, `step-back-of-another-version`, `step-back-right-comes-back`, `step-back-worker-does-more`, `step-back-worker-names-another`, `step-back-goes-live-unasked`, `changed-terms-told-to-nobody`. Six controls of BATCH-250A, BATCH-267, OWNER-ACTIVATION-1 and SIGN-SLOT-CUSTOMIZE-S1 name the same rule where it stands now.

## FOR THE JOINER
0499 goes after OWNER-WHEN-STUCK-1 (it states `staff_release_target` and `staff_own_approval` whole) and after PROGRAMS-SIGNED-1. If one of them has the higher number, these lines are gone without a red there; `staff-step-back` and `-guards` turn red.

## TEST IT YOURSELF
`node --import tsx --test test/postgres/staff-step-back.test.ts`: an owner in a browser adds a field, somebody types in it, the owner takes it back with the passkey, adds it again, and what was typed is there. `-second`: another person approves it, and a refused one says why. `-version`: a new version of ours taken back. `-guards`: everything that is tried past the pages.
