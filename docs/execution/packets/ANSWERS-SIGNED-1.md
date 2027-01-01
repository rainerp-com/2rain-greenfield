# ANSWERS-SIGNED-1 — what a person signs is what the verifier makes again, word for word

Status: BUILT
CI tier: pull request
Lane 2026-12-31, `packet/ANSWERS-SIGNED-1` from `packet/BATCH-304` 2654399549. Critical: what an approval is bound to. Which blocks make this? None: this is signing in and the general "read it and say yes" step, the platform the blocks run on. Nothing here names a record type, a page or a trade.

## FOR THE OWNER
- **In the real sign-in, a yes to a version that was answered is now recorded, and it goes live.** Before, the person read "Confirmed" and nothing happened. The same fault hit a change that brings back what was typed before; that one could happen today, and is cured as well.
- **Nothing new is open.** Answering a new version stays closed in the real sign-in until you say yes.
- **A yes that cannot be recorded says so.** The page then reads "Not recorded, and nothing was approved or changed", with the reason and what to do. A yes that nobody took over in five minutes says that too.
- **New in the database** (migration 0505; 0498 in its own branch), all for the login that already records approvals, and no other: `platform.staff_reviewed_rows` lets it read the saved change, or the new version with the changes it carries, of one review (it takes the place of `staff_reviewed_change_assisted`, which is gone); `platform.staff_refuse_approval` lets it write "not recorded, and why", never a yes. `north_star_internal.release_shipped_version` is a helper that no login may call. One new column, `release_activation_preparations.reviewed_counted`: what was counted for the words of a review. No table right, login, role, tick or clock.
- **One older stop on that way is cured too**: where a company took a change with a new field back before it had staff accounts, its next change with a new field could not be put up for a review there ("another review is pending"). `staff_storage_plan_waits` (0223) is stated whole again in 0505 with one condition more: a plan that went live waits for nothing.

## BEFORE IT OPENS
- **The opening migration takes off exactly this:** the two triggers `upgrade_answers_closed`, on `customization_upgrades` and on `release_approvals`. The server asks for those triggers itself, so no code is changed with them.
- **For the signing nothing else is needed. For the answering there is: in the real sign-in there is no page to answer on.** Its Customize page offers neither the questions nor the press, and the login behind it may not do what an answer needs (the release lock, the names of all roles, what is under way). It needs a road like the one of a review: the person's answers are kept as a request, and the staff worker prepares the version with them. A piece of its own (board: `real-sign-in-has-no-page-to-answer`). Until it is there, the yes to open would open nothing.
- **There is no step back in the real sign-in**, for no version and no change, and not by an operator either: the login that writes it there lost that right. So whoever answers cannot go back to the version before. Older than this piece, and worth its own piece before answers open.
- Where a company took a change back before it had staff accounts, and the very same change is the first thing somebody adds again there, it reads "Someone else already drafted this change". It goes as soon as another change is live. Older than this piece.
- What was left out keeps its name: a field that was put away cannot be added again under the same name, and the page says so (UPGRADE-REPAIR-1). It can under another name.
- A review whose text is refused stays on Decisions until it is withdrawn or runs out. A new version of ours that is refused so is not put up a second time on the same live design. No way there is known: it takes altered rows, or a server that words the comparison otherwise in between.
- A company's own programs (PROGRAMS-SIGNED-1) are signed beside this text, as a term of their own, so `ReviewedAdditions.workflow` stays empty for the worker and for the verifier. Agreed with that piece on the board.

## HOW
- **One function makes the text**: `reviewedText` (`reviewed-text.ts`): the comparison, the answers, customers at 0, a shared record type, what comes back, the assistant's sentence, a program's review. The draft, the review page, the worker, the approval and the verifier all call it. The words are the same as before, byte for byte.
- **The verifier reads the rows itself** (`reviewed-additions.ts`) and compares; no text it is handed is taken for true. A row whose bytes do not give its digest, or its ID, is refused. The shipped version that the live design stands on is found by the go-lives behind it, as 0490 does.
- **A new addition** is one more field of `ReviewedAdditions`: it does not compile until worker and verifier fill it in, and `test/architecture/reviewed-text.test.ts` turns red where words are added elsewhere.
- **Customers with a limit of 0** (ruling 4): the count is kept with the review and the verifier compares with that one, so a customer who changes in between stops nothing. Credit limits stay closed in the real sign-in; tried on the text alone, not through a yes.
- **Refused for good**: what the verifier itself refuses is written at once as `not-applied`, with one of two reasons. What may pass by itself (a database that is not reachable) is tried again as before. The page asks after 35, 95 and 310 seconds.

## CONTROLS (`test/evidence/ANSWERS-SIGNED-1.expected-red.json`)
`verifier-without-the-answers` (red as before this piece), `verifier-without-what-returns`, `verifier-trusts-the-text`, `refused-and-nobody-told`, `plan-that-went-live-waits`. Four controls of CREDIT-LIMIT-2, SIGNIN-KEY-1 and UPGRADE-REPAIR-1 name the same rule where it stands now.

## TEST IT YOURSELF
`node --import tsx --test test/postgres/answers-signed.test.ts`: an owner in a browser adds two fields, answers a new version of ours (one left out, one under another name), reads it on Decisions, says yes with the passkey, it is live; a later version carries the answers on; what was left out is added again under another name. One of the two fields was taken back before the store had staff accounts, so its text says what comes back.
`test/postgres/answers-signed-refused.test.ts`: a second approver who made none; one word changed, and other answers in the row, are refused and the page says so; then the true one goes live.

## RAN HERE
- New: `answers-signed`, `answers-signed-refused` (PostgreSQL and a real browser), `reviewed-text` (unit and architecture). All five controls red as they say; so are the re-pointed ones. By hand in a tree of their own, not by the runner: GitHub's run of the controls is the measure.
- Neighbours on PostgreSQL: `staff-signin`, `staff-decision-registry`, `release-approval`, `staff-sole-owner-upgrade`, `staff-sole-owner-approval`, `staff-second-approver`, `staff-assistant-spending`, `credit-limit-again`, `erasing-columns`, `upgrade-answers`, `upgrade-answers-instead`, `upgrade-answers-clicks`, `staff-label-key-review`, `staff-customize-page`, `staff-part-returns`, `staff-upgrade-storage-waits`, `customization-boot-and-record-upgrade`.
- Both type checks, eslint and prettier on what changed, `regen-shared --check`, `check-expected-red.sh`, the architecture tests that name these files. Not here: `check-records.sh` (it needs the whole history) and one control of the matrix lock (it needs a real Docker).

For the joiner (done, 0505 now): 0498 also stands on packet/OWNER-WHEN-STUCK-1 (`owner_when_stuck`), so one gets another number. The two share no function; `staff-decisions.ts`, `staff-identity-http.ts` and the database picture meet in different lines. `staff_storage_plan_waits` is stated whole here (from 0223).

## READ
ACCEPT at 90ded06dbc, no musts (claude/review-ANSWERS-SIGNED-1-1). Its two shoulds are cured after it: a row that was altered is refused with a word to the person (tried), and `refused-and-nobody-told` has words of its own (red again). Not tried through a yes: credit limits; that way needs its own walk before they open in the real sign-in.
