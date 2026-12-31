Verdict: REVISE
befd315103181118a6f1212d9bc78612f5abd862

Read by READ-BLOCKS-PROOF-1, 31 December 2026, by git only. Nothing was run; what follows is read in the code of this commit.
In short: the tests are good and nothing in the program changes. But this piece IS its record, and the record tells the owner two things that are not so. Both musts are cured in the record and one test file.

## Musts

**M-1. "All eleven jobs can be run by a company today" is not true for a company that signs in.**
The tests go through `openCustomizeService` and the demo manager, where nothing is closed. In the real sign-in (`packages/postgres-provider/src/staff-review-kinds.ts`, and migration 0277) not one of the eleven can be set up as it is here:
- Never opened, not even by the installer (`STAFF_KINDS_NEVER_OPENED`): `saveWorkflow`, so (f); `saveLogicBlock`, so the queries of (i), (j) and (k).
- Closed until a review of its own (`STAFF_KINDS_AFTER_OWN_REVIEW`): `declareStartingValue` (a), `declareLinkLater` (b), `addBookingSlotTasks` with corrections and `addLinkedStep` (c), `addLinkedStep` (d, e), `declareLineFill` (h).
- Closed parts of a kind (`STAFF_PARTS_CLOSED`, `onNoForm`): `linksAgree` (a), `whenThen` (b), one press for each linked record, `perLinked` (g), linked records on a paper (h).
The record has only the general line "Everything that was closed in the real sign-in stays closed", beside a headline that says the opposite. The orders ask for "what stays closed" on top. An owner who reads this could promise the jobs to a customer.
Cure, record only: say that the eleven run on the blocks as built, set up without the walls of the sign-in, and that none can be set up by a signed-in owner today; add for each row what it waits for (a column, or the list above).

**M-2. (d): the sold thing stays in stock, and neither the record nor the test says so.**
"Hand over" moves the pump to "Sold" and touches no stock. The program says so itself where the rule "Sold only while free" stands: "“Sell” takes nothing out of stock ... make a slip of the sale" (`test/postgres/sell-home.test.ts`). This company leaves that rule out (`RULES` is not in `SELL_STEPS`), so here nobody is even told. The table gives (d) one limit, "Refusal has no words", and item 9 names (e) alone. The file's head says stock is read, but (d) never reads it. The list of missing blocks is chosen from this table, so the more common case, a sale, is missing from it.
Cure: in (d) assert `y.pieces()` after the sale, after the taking back and after the second sale (as I read it 3/0 each time), under CANNOT BE SET UP as in (e). In the record: a person posts the slip of the sale, and reverses it when the sale is taken back; (d) goes into item 9.

## Shoulds (S-1 to S-3 with the musts, they are a line each)
- S-1. (f) "Three visits the first morning" is not what the test shows: two the first morning (Mill Lane 2, Quay 7), none the second, one the third (Quay 7), none the fourth; three in all.
- S-2. Item 8 has better words than "not offered". There IS a total of what was billed, and a rule on it is refused with "A rule cannot read “...”: billing does not lock the record. Show it on the page instead." (`MADE_TOTAL_SENTENCES.inRule`, `made-totals.ts`). Quote it: it also says what the cure must bring, a fact that locks. One line more in `blocks-proof-refusals.test.ts`.
- S-3. Items 8 and 9 have no test and are not marked "Seen by hand" as others are. Test them (no step of Repairs or Sales takes stock, as `stepsOfMove` does for (b)), or mark them.
- S-4. (h) works out the places of six words on the paper and throws them away (`void at`). Assert that they rise, so that a device is printed above its own questions. "Printed with questions and remark" is proven; that the ANSWER is printed is not.
- S-5. (b) asks only that "Sent by" is filled in. Nothing shows what happens when the transfer named there is still a draft. Try it and say which.
- S-6. `blocks-proof-morning` takes `today` once and has a lift that is due tomorrow. If the company's day turns while it runs, that lift is due and the test is red by chance. Make it 80 days instead of 89, or keep the edge and read `today` just before the first morning.
- S-7. Row (a): "4 of each left" is of three things; the thin hose leaves too, on a line of its own.

## Looked at and found right
- RULE ZERO: nothing in `packages/`, `apps/` or `db/` is changed. Trades and types are named in tests alone.
- Each row (a) to (k) has a test that turns red if the job does not work: a refusal and its opposite stand side by side in (a), (b), (c), (d), (e), (g) and (h); (f) counts runs and visits over four mornings with two hosts at one moment; (i), (j) and (k) compare whole answers.
- Worked out again by hand and the same as in the tests: (g) 12 times 120.00, then 126.00, and the three days of the visits; (i) 7.00 beside 10.00, 90.00 beside 120.00, and exactly four fifths is not told; (j) 70, 40, 30 and 80 the next day; (k) 1,000.00, 440.00, 1,180.00, 180.00 over, and 50.00 under. (a), (b), (c) and (e) agree with the record too.
- "Cannot be set up": items 1 to 7 and 10 to 16 rest on an asserted refusal, or say "seen by hand" where they do not. The step catalogue holds no step that moves goods between two places or writes stock off; its "Write off what is left" is about money owed.
- The fault of item 16 is asserted in today's words and has its note on the board.
- `proof-world.ts`, `proof3-world.ts`: `papers` is off unless asked for, and is switched on as other helpers do. A workflow or a query is now sent alone, in its place in the order. The files that use the helpers without either are not touched by it.
- Generated lists: the seven files stand once each, suites 910 to 915 in package.json, ci.yml and run-matrix.sh. Provisional, for the join.
- No migration, function, login, right or table, as the record says.

## For the owner
Nothing to decide here. Which closed kinds are opened, and when, stays the owner's yes.
