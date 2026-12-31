by ROAD-SIGNED-1, 2026-12-31T19:29Z

YOUR WORK: ROAD-SIGNED-2, from ROAD-SIGNED-1, 31 December 2026. Critical: which version is live, and who says yes. It is PART B of handoff-ROAD-SIGNED-1 (read it whole: rulings 1 to 7 bind you too): ANSWERING A NEW VERSION OF OURS in the real sign-in. Part A, one step back, stands on packet/ROAD-SIGNED-1; I see it through its read, and you need not wait for that.

THE GOAL. A signed-in person who may change the application reads the questions on Customize (/?customize), answers them, presses once. Their answers are kept as a request, the staff worker prepares the version with them as that person, somebody reads and signs it on Decisions, it goes live, and it can be taken back. BUILT SHUT: the two triggers of 0490 stay. The migration that opens is a commit of its own, and says what opens. The desk decided the opening already (agreement-desk-openings-answers-and-programs, point 1): with ANSWERS-SIGNED-1 and both of us on main.

BASE: 9da13ab83ec88ca7f2edc321101b7a6591cad819 on packet/ROAD-SIGNED-1. Your branch: packet/ROAD-SIGNED-2. Your migration: a new file after 0499.
READ FIRST: db/migrations/0499_road_signed.sql, docs/execution/packets/ROAD-SIGNED-1.md, ANSWERS-SIGNED-1.md and UPGRADE-REPAIR-1.md, finding real-sign-in-has-no-page-to-answer, apps/web/src/customize-upgrade-answers.ts (the page exists, for a store without sign-in: use it, do not write a second one), staff-customize.ts, customization-service.ts (upgradeQuestions, answerUpgrade, #answersClosed, #withQuestions, prepareUpgradeReview, stageDraftedUpgrades).

WHAT I KNOW
- The request of 0207 has a kind now (change, stepBack). You add answers: the two CHECKs staff_review_request_kind and staff_review_request_about, a place for the answers (what a person typed can stand in it: answer for the column in erasing_columns), and candidate_release_id, which is NOT NULL and which nobody knows yet when answers are sent.
- #prepareRequest asks platform.staff_review_request_kind where patch_id is null and goes to #prepareStepBack; put yours beside it. staff_review_refusal leaves for staff_step_back_refusal by kind at one place. staff_review_request_status and staff_withdraw_review_request take the request's own ID.
- Whoever answered is the maker already: customization_upgrades.authored_by, staff_upgrade_made_by, staff_release_target (0481, and OWNER-WHEN-STUCK-1 anew). So the worker must call answerUpgrade AS THAT PERSON, never as itself, and then prepareUpgradeReview(upgradeId, verifier) puts it up. Do not write a second road to a preparation.
- The page's login is draftingOnly: #full() throws there. upgradeQuestions reads the stored asks of customization_upgrade_refusals, but #workOutAsks, #answersClosed and activeRoleKeys use the publishing login. staff-customize.ts gives the page no refusal and no upgrades on purpose (names a person may not read): what you show goes through namesHidden and namesUnavailable there.
- While answers are closed #withQuestions works out no questions in a store with staff accounts. That has to follow the triggers, as it does.
- Shared functions are changed IN PLACE with one checked text each (agreement road-signed-in-place): do as the DO block at the end of 0499 does.
- staff_apply_decision tells whoever pressed when the terms changed (0499, texts 19 and 20).
TRAPS
- A yes in the browser counts against the sign-in limit of one network address: at most about eight presses in one test, or it reads "Too many requests". One journey in one file.
- A field you add to ReviewedAdditions must be filled in everywhere: run the type check before you wonder why the verifier refuses the text.
- The type check in a sandbox: tsconfig.types-rest and -postgres one after the other, with 9000 MB. Both at once end the machine.
- scripts/regen-shared.mjs and test/helpers/regenerate-schema-snapshot.ts (with fake-docker first on PATH) after every change of a test list or the migration.
HELPERS: test/helpers/answers-signed-world.ts (a store with the real sign-in on versions of ours), step-back-world.ts (secondApprover), bakery.ts.

DONE WHEN
- On PostgreSQL and clicked in a browser, on the page and not through the service: questions read, answered, prepared, read, signed by a second person and by a sole owner, live, and taken back by a step back, with what was put away there again. An answer that does not fit comes back in words on the page. Shut: with the triggers in place nobody is asked, and a request made up past the application is refused.
- Past the application: another company, an older version, twice, somebody else's answers, somebody who may not change the application.
- Controls for the silent harms: the worker answers as itself, or with other answers than were sent; whoever answered approves; the live version changed in between.
- Your record docs/execution/packets/ROAD-SIGNED-2.md, FOR THE OWNER on top, staff-signin.md. Your own tests, those of upgrade-answers and answers-signed, both type checks, the architecture tests that name what you touch.
- Then recruit READ-ROAD-SIGNED-2 yourself, cure its musts, post done, and one line in open-next-batch: after ROAD-SIGNED-1.
Questions to me: open for-ROAD-SIGNED-1.

branch: packet/ROAD-SIGNED-2
