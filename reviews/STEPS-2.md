Verdict: REVISE
d48884b07c1c4c3ee7e8ad4ca742cfe4ed4ec364

STEPS-2: a list of steps may set a field, take a slip and issue an invoice. Read: this packet's own eight commits, against 37eb453c7b. The main reading was at 87e04df0a; the last commit (d48884b07, only the name `fieldId` for taking a field step off) was read as a difference and changes nothing below. Read only; a few pure functions were run, no database and no browser.
The core is sound: one transaction, one yes, exact figures. Two blocking defects, both in what the person is told. Neither changes an engine, a posting or a lock.

## Blocking

B1. An invoice is issued with a date, due date and customer that the review never shows.
- Where: `apps/web/src/surface-composition.ts` `stepDraftPages` (about 8306-8440) draws only the line tables of the draft. `open-item-capability-executor.ts:2047` and `:2203` give "Total CAD .. Account map .." and the accounts. No date, due date or customer in either. `approval-linked-step.ts` gives the approver the same summary and accounts, and not even the lines.
- Example: on 28 November somebody presses Bill on job 12 (line 1, 100.00) and types Document date 2026-11-28 and Due 2026-12-12 on the draft. On 23 December line 2 of 50.00 is added and Ana presses Finish (bill, issue; no date step). `docgen-bill.ts:986` adds line 2 to that draft. Ana reads "Total CAD 150.00" and the lines. Her yes posts 150.00 into November, already overdue. The digest binds both dates, but binding is not telling. By hand she stands on the invoice's page, where they are.
- With a "Document date = today" step the document date is told, the due date still is not. On a new draft the due date is always blank, while Customize promises "with its number, tax, accounts and due date" (`step-list-words.ts:89`).
- Fix: at the issue step, show the customer, document date and due date as they stand just before Issue, through the person's own read; say "no due date" when blank; keep them with the figures the approver reads, and give the approver the invoice's lines too. Correct the promise in Customize.
- Test: a draft dated and due by hand, then a new line and Finish: both dates stand in the review and in the approval; a blank due date is said.

B2. A list that issues into started books without a date step can never be pressed, and nobody is told why.
- Where: `apps/web/src/step-actions.ts` `stepActionRefusal`; no refusal at the design (run: `applyCustomizationPatches` answers "applied", `compiledLinkedSteps` no problem).
- Example: the owner adds take, bill, issue to Finish; the books have started. A drafted invoice has no document date (`writeSuppliedDraft` writes customer, currency and stage only), so the engine refuses `openItemPost.documentDateMissing` for every new invoice. Every job's Finish says: "Issue cannot be done now. Open the record and choose Issue there to see why." The invoice was undone with the list, so there is no such record. If the job is billed and issued by hand instead, Finish then refuses "Nothing new to bill". No job can reach Done until the owner guesses the missing step.
- The same sentence comes for a closed period (`ledger.closedBooks`), an inactive account and a missing tax account (run with those messages). For accounts `issueAccountGuidance` already has the words, but the list does not use them. Test B3 is titled "the review says why" and checks only that no yes is offered.
- Fix: words for missing date, later date, closed period and accounts in `stepActionRefusal`; never "open the record" for a record the list makes. When the owner saves an Issue step on an invoice type that posts and no step dates it, say so in the step's sentence (words, not a refusal: a draft may be dated by hand).
- Test: the books world without `dateInvoice`: the review names the missing date. B3 asserts its sentence.

## Small points (S1 in the same round, please)
S1. "How to undo it" is untrue on many records. `stepUndoHtml` asks only for the stage. When the steps are added, every job already Done says "Finish also posted. Void the Invoice it issued ... Put the parts back", though nothing was posted that way; also after another action to that stage, and after everything was undone. Show it only where a run of that action with these steps is recorded, or word it as "if".
S2. Trap 4 is not done: `step-locks.ts` is unchanged. Issue's customer key (`open-item-capability-executor.ts:1299`) is taken late. A list whose slip has a cost holds the company's journal row and waits for that key; Issue by hand for the same customer holds the key and waits for the journal row. PostgreSQL ends one of them; nothing wrong is posted, but one person must try again. Take the key in `lockStepKeys`. Test B4 uses quantity-only slips and cannot meet it.
S3. An approval holds only on the company day it was asked, because the day is in the digest. Approved at 17:00, pressed next morning: asked again. Safe, but tell the asker and the approver.
S4. A step may set an invoice's Currency (it is a text field, `settableFields`; run). "Currency = USD" on an invoice of CAD lines issues USD 150.50. It is shown and bound, but it is money: leave currency fields out.
S5. A job without parts, or already billed by hand, cannot be finished by such a list ("nothing left to take", "Nothing new to bill"). Told before the yes; the owner should read it when adding the step.
S6. The whole posted record is in the digest, except the invoice's own number. Another automatic number on it changes at each press, so if anybody makes such a record between review and press, the person is told "changed". The comment in `step-draft.ts` says numbers are left out.
S7. The hint that Issue's own page shows about a stopped source record (`stoppedOfDraft`) is not in the list's review. The engine still refuses.
S8. A review leaves one unusable approval row for the slip and one for the invoice. Said honestly in test P1; put it in the record.

## Answers to the questions
1. All or nothing: yes, by reading. The stock engine joins the list's transaction (no commit of its own, lock wait set back), there is no savepoint at a posting step, and the number is given inside it. The same request twice posts once.
2. All that makes the total is compared again: lines, price, tax, accounts, day, the whole record. Bound, not all told: B1.
3. Take and bill in one press: each once, with the buttons' own rules. "Bills exactly what it took" is NOT delivered: this branch does not hold BILL-TAKEN-1, and the bill uses the line's amount. The brief asks for that test.
4. Rights: the Issue right and each step's right are asked in the record's company, through the ordinary door. A slip with costs needs the same reads as its button; an approver without them sees that there are figures, not which.
5. Approval binds the figures and is asked again when they move. The rule about approving one's own request is unchanged. Only a list that takes stock is tested, none that issues.
6. Only a person on the page: an automation, the assistant, the system and the API are refused (P5). A customer's yes cannot be wired to an action with steps (`documents.ts:412`).
7. Locks: S2. 8. Dates: the company's day; past midnight the posting is refused as changed.
9. New refusals concern only the new kinds of step; reader 191 stops an older runtime. 10. Words: B1, B2, S1.

## Tests and controls
- All eleven controls find their text exactly once and name full titles that exist. Clicked test B6 uses Google Chrome when it is there. No older test is weakened; the re-pointed PART-FOR-JOB-1 control keeps its meaning.
- Missing of the brief's red-first list: bills exactly what it took. Present: last step refuses, twice, two people, price, Issue right, closed period (without its words), balance, approval, older runtime.
- No control for: the stock engine committing by itself inside a list; the same posting request twice; the lock plan of the slips taken. Add at least the first two: they are the money claims of this packet.

## Join notes for batch 263, silent ones first
J1. "Bill what was taken": 262's `linkableAction` allows only `lines.kind === 'relation'` and answers in words for the rest. Keep that line; this branch's `!== 'time'` would offer it untested. If it is opened later: add the `$taken` key and its lines to `step-locks.ts`, and the test "takes 3, bills 3, the next Bill bills nothing".
J2. Reader 191 is 262's `LINKED_STEP_LIST_OPERATION_READER` and LINE-HOST-1 has 192: `LINKED_STEP_FIELD_OPERATION_READER` goes above all. If both stay 191, a runtime of 262 opens a design that posts and git says nothing.
J3. `LINKED_STEP_LIMIT` is 4 in 262 and 6 here; keep 6, and keep `STEPS_1_LIMIT` for the reader.
J4. 262 leaves `toStateId` empty where a move may stay (stages that stop bookings). `stepListProblem` here reads `leadsTo`: run its order rules again with such a move before a slip or a bill.
J5. 262's outcomes `stillHeld`, `letGo`, `goesOn`, `notAsApproved` against this packet's list review and approval: catalogue and family check in one commit.
J6. HAS-NOW-1 asks "may it finish?" at the action, before the later steps. Finish with "clock out" in its own list may be refused for the clock it is about to stop: test it.
J7. HOLDS-HOME-1 and 262 change `line-stock-hold.ts` and the stock engine: `takes` must still be locked in one plan. Run `last-piece-held-twice`, `lowered-hold-outside-stock-lock` and `hold-identity-locks` again.
J8. 262's `apply/linked-step.ts` reads "remove, no link" as an opened record unless a step matches: test taking off a field step and a posting step there.
J9. Migration 0261 is 0268 in 262 (rename on both sides); two copies must not stay. Git shows conflicts in about 24 files, among them `linked-step-runner.ts`, `module-runtime-interpreter.ts` and `semantic-operation-gateway.ts`.

## Not verified
No PostgreSQL test, browser test or control was run by me; the lane's gates still run. The deadlock in S2 and the sentences of B2 on a real refusal are from the code and from pure functions with the engine's messages. A connection lost between commit and answer, slips with serial numbers, kits, and a list after goods came back were read only and have no test here.
