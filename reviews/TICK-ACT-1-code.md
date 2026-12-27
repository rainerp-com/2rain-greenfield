Verdict: REVISE
7e02a6143d9ddf72a20ad7572f7bb40c532f270b
Own difference: c2f7ab6d565d (merge base with SMART-LIST-1) to that head. By reading only; nothing was run. Two blocking points, both on ticked MOVES. Paying, issuing, reminders and drafts held up where I read them.

## Blocking

**1. A ticked move leaves out every warning the same move gives on its own page.**
- Where: `packages/postgres-provider/src/tick-run.ts:67` takes five doors of the operation gateway; `previewMoveWarnings` and `previewMoveStop` are not among them. The review (`apps/web/src/tick-actions.ts:1141` `whatHappens`) says only "Open becomes Closed", plus records that follow (`previewFollows`, `tick-run.ts:287`).
- What the single press says before its yes: `apps/web/src/surface-runtime.ts`, `heldWarning` (from about 10330 to 10445): the owner's own "warn" conditions and the credit figures (`previewMoveWarnings`), money still held for the record, what is not billed, parts out or not billed, the record the move opens beside itself, a move that posts nothing (`unpostedMoveSentence`). The board uses the same function, and the assistant asks `previewMoveWarnings` (`operations-agent/src/session.ts:1873`). `ordered-for-end.ts` calls it the sentence "before the yes on every door".
- A condition with "warn" is not a refusal, so the rehearsal does not find it. `canonical-model/src/tick-actions.ts:300` leaves out moves with steps or an approval, but not moves with warnings.
- Example: a rental shop puts "Close the ticked orders" on its list. Order R-12 has a deposit of 500.00 held and 180.00 not billed; R-15 has a customer 2,300.00 over a limit the owner set to "warn". On its own page each says so and the person stops. Ticked with three others, the page says "5 rows, Out becomes Closed" and all five close. No page ever told the person.
- Contract point 4 ("the review is the press itself") and the entry's sentence "as by the button on its own page" (`step-catalog.ts:451`) are not true for these moves.
- Cure: one shared function gives the sentences of a move for a record (the body of `heldWarning`); the single page, the board and this runner call it. In the runner they go into `said` of the row and into the digest (`digestOf`, `tick-run.ts:169`), so that a figure that moved is asked again. If a sentence cannot be had here, that move is not offered on ticked rows, with the reason in Customize.
- Test: a type no code names, a move with a "warn" condition, and one record with held money: both sentences stand on the ticked review; the amount changes between review and press: asked again.

**2. A move that writes to the books is offered as one that does not, and "all or none" cannot work for it.**
- Where: `canonical-model/src/tick-actions.ts:300` to 325 offers every move under the entry `move` and never looks at `postingRules`. A company's posting rule posts on exactly such a move (`record-move-after.ts`, `postRuleStep`).
- (a) What it does is not said. `effects` (`tick-actions.ts:670`) comes from the kind alone, and `move` has none; the same text goes to the approver (`customization/src/ticked-button.ts`, `tickedButtonSentences`) and above the yes. Ruling 52: every entry says truly what it does. Example: "Post" on 20 expense claims of 40.00: 20 journal entries, 800.00, and neither page says "It posts to the books". I found no journal on the single move's page either; that is older, but here one yes covers up to 50 entries.
- (b) `all` is offered. The rows run in one transaction without `planJournalEntries` (only `settle-rows.ts` calls it here), and the entry writer refuses a second entry without a plan (`ledger.oneEntryPerTransaction`, migration 0326). Two claims ticked: always refused, with "This step already wrote a journal entry; a posting rule cannot add a second." Nothing wrong is written, but a company can approve and switch on a button that works for one row only. The same holds for the rule's reverse step.
- Cure: in the one walk, a move that is a rule's post or reverse step is marked as one that posts: `effects` says "It posts to the books" to approver and presser, and only `each` is offered (as for `issueBill`), or `all` with a plan of all entries. Best with the amounts of the entry in the review.
- Test: a type no code names with a posting rule: two rows with `each`, two entries; Customize refuses `all` in words; the sentence is on both pages.

## Looked at and right
- Twice: keys come from the form's key and the row or the group (party and currency), never its place; `did` is asked before rights and again after an error; "not known yet" for a lost answer; `each` goes on after 20 s under the same yes. Two people in opposite order: locks first, one result (test in `ticked-rows.test.ts`).
- Changed after it was ticked: revision, company and archived are compared under the locks for moves, fields and issue; `settle` reads again under party keys and row locks, and settles the balance it told; the digest holds the button's revision, answers, parts, sums and follows, and is compared before the commit.
- Row 3 of 5: `all` is one transaction and names the row; `each` names done, refused, left, changed, unknown and waiting apart. Issue and reminders are `each` only, settle and drafts `all` only.
- Rights: the act's own operations, for each row and company, at review and at press; another company's row is answered like one that is not there; hidden fields of a bill stop settling altogether; a figure not seen by all is not added up.
- Bounds: 50 rows, 20 reminders, 10 groups, 8 questions, 8 buttons; more is refused in words, never cut.
- RULE ZERO: runner, page and Customize form name no engine, page or record type; the list of acts comes from the catalogue; the button is a stored member that Customize names, changes and takes off. The hand-made pages are deleted. Clicked proof on a type no code names is there.
- Tests moved: `payment-run` 13 and 13 cases with the same amounts, refusals and other company; `ready-to-check` 12 to 14, reminders 9 to 12, buying safety 9 to 10; no skip added. `uncertainFailure` was moved unchanged.
- Migration 0380: ticked buttons closed in the real sign-in.

## Filed
- `apps/web/src/tick-actions.ts:487`: a form sent again when none of its rows can be opened any more (somebody archived them since) says "Nothing was done" without asking `did`. Ask `doneBefore` there, as for a button that went.
- `tick-actions.ts:1153`: a value the person may not see is shown as "nothing becomes 5". Say "not shown to you". I did not check whether the write of a hidden field is refused.
- `move` with `all` has clicked and PostgreSQL proof for `each` only; `all` is proven for fields and settle. Add one with a number series given by the move.
- A paid-in-part bill used to be told with what is still to pay; now only "it changed, was done or was taken off".
- The record names controls still to run (`mp-company-forgotten`, `bm1-review-pays`, three of REPEAT-BILL-1 and others) and no full CI run: owed before the join.

## Not read
The calculation in `buying-needs.ts` before line 640 and `buying-orders.ts` (`make`); `line-cost-move.ts`, `give-numbers-action.ts`, `time-correction-action.ts`, `step-engines.ts` and `step-button.ts` (they came with BUTTON-ACTS-1); `prepared-source*.ts`, `reminder*.ts`, `open-document*.ts` sources; the Customize form's own HTML; assistant drafts; `ci.yml`; starters; the moved tests of made parts, numbering and clock corrections beyond counting cases; most evidence files.
