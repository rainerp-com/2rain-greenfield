Verdict: ACCEPT
97b53a8aedbc505a1cb0112ac2af270b07b89017

STEPS-2, addition of 2026-12-23: only f587ee432..97b53a8ae (8 files) was read here. Everything below "Round 2" was judged at 8e3663f05. Read only, nothing was run.

## The difference f587ee432..97b53a8ae
- Blocking defects: none. No engine, posting, lock, right or stored choice changed. Only words, one eligibility question, controls and the record.
- The button a refusal names is now asked first: the person's own right to that action, in the company of the page, through the same question every page asks (`previewTaskEligibility`). A "no", a failed answer or no company leaves it out.
- It gives nothing away. Only the label of an action the person may press is said. Otherwise the page says "No other action that you may press leads to the stage", which does not tell whether one exists. No record is named or read for it.
- The three small points about words are done: "it does not bill either" or "it takes no parts either", a way on for a job whose lines are all 0.00 (followed to Done in W8), and the approver is told when the invoice's page has no table of lines.
- The control of the stock engine was wrong in the earlier tip, and my reading missed it. The database already refuses its commit in the review (0105), so P4 never reaches the old words. It now names the five tests it stops.
- All 49 controls of STEPS-1 and STEPS-2 match once with existing titles, here and in the tree git makes with 263. The two open points "before the last commit" are closed; the gates are the lane's own report.

## Merging it into batch 263 (read against 088454c48)
Yes, it may be merged. The product code merges by itself. Two conflicts, neither in product code:
1. `test/unit/g16-linked-reads-s2.test.ts`: keep 263's side everywhere. Its places in the list (7, 6, 4, 10) are right for its 13 files; this packet's (6, 5, 8) are wrong there. `step-postings.ts` is already in 263's list.
2. `docs/execution/packets/STEPS-2.md`: take this packet's gates and limits, keep what 263 added.
Then run in 263: `step-posting-words`, `step-posting`, both unit files, and the control `step-stock-commits-alone`. 263 has its old form now, which would not be red for the reason it names.

## Small points of the difference (none holds up the merge)
1. No test shows that a button the person may not press is left out: the tests press as Ana, who may do all. Add one with a person without the right to "Write off", and a control that drops the question.
2. "It does not bill either" compares the exact step. If the other action bills by another button's step, the sentence is untrue.
3. Point 6 of the join list below (empty end stages) does not stand any more: in 263 every action must have an end stage.

## Round 2, judged at 8e3663f05 (kept as written)

STEPS-2, review round 2 (round 1 is kept as STEPS-2.r1.md). Judged: d48884b07..8e3663f05, 44 files. The tip moved from 0f12849b4 to 8e3663f05 while I read ("nothing to take or to bill"); that commit is judged too. Read only: no test, database, browser or function was run in this round.

## Blocking defects
None left. Two things must be done before the packet is final, both loud and small: "Before the last commit", points 1 and 2.

## The first question: did a new choice come in?
No. `patch.ts`, `schemas.ts`, `apply/` and `db/` have no change at all in this round. The withdrawn "only when there is something" is nowhere. The tick "also set the document date" drafts the date step that already existed, as a second patch in the same change; it is not a stored option. `tells`, `parts` and `writesEntry` are worked out, never chosen. STEPS-EMPTY-1 and TAKE-AND-BILL-1 stand only as open points in the record.

## Round 1, point by point
- B1, cured. The person and the approver read the customer, the document date and the due date, or "No due date"; the approver also reads the lines. An earlier day, another month and a passed due date are said in words. All of it is in the bound figures; a change means nothing happens, and the page names it ("What changed: the due date"). W1, W2, W6. An approver without the right to the lines or the customer is refused in the decision itself, not only on the page.
- B2, cured. Customize warns when no step dates the invoice, and offers the date step. It also says it when the date step is taken off. The approver of the change reads the same. Each refusal named in the brief has its own words, and a test follows them to Done: no date (W3, W7), closed period (B3), inactive account and missing tax account (B7), nothing new to bill (W4).
- S1, cured. "How to undo it" goes by the press's own request. A job finished another way says nothing; a void invoice and returned parts are left out (W5).
- S2, cured, and the lane corrected me. Issue by hand takes the customer's key only for a credit that names an invoice. The pair that crossed is the number series and the journal counter. Both sides now take one key for the series before the books. L2 has two connections that really wait, and without the key PostgreSQL must end one of them.
- S3, cured: the asker, the approver and the person who presses read "It holds only for" that day.
- S4, cured: currency, tax code, posting role, unit and given numbers are not offered, and are refused in a design that did not come from the form.
- S5, cured by the last commit: said when the step is added and again at the refusal, with what to do and the name of another button (W4, W8).
- The two new controls (the stock engine committing by itself, the same request twice) and the test of an approved list that issues (W6, pressed twice, one invoice) are there and genuine by reading.

## Engines, postings, older tests, older data
- One engine line is new: the key before the number in `#issue`, as point 4 allowed. No posting, amount, tax or stock code changed.
- Older tests: only shard lines, one count of numbers (B4, because B7 now issues one invoice before it) and the new undo sentence. Nothing weakened. Two STEPS-1 controls follow moved text with the same mutants.
- Older approvals and releases still open: the new parts are optional, and a list that does not issue has the same digest as before.

## Open limit, for the owner: STEPS-TWO-ENTRIES-1
Round 1 of this review missed this; the lane found it. The books take one entry in a transaction. In a company that keeps its stock in the books, one action can therefore not take parts at cost AND issue the invoice. Example: a job with one part at cost 12 and an invoice of CAD 21. Finish is refused each time and nothing is posted. The owner, the approver of the change and the person pressing read why and what to do (L1). It is not a silent fault, so it does not block. But the headline use of this packet works only where stock is counted without cost, or is not in the books. Tell the owner so in these words.

## Before the last commit
1. The control `step-refusal-has-a-way` no longer matches. It looks for `  if (names.inList)` in `apps/web/src/step-actions.ts`; the last commit made that line `if (names.inList && names.press)`. It matches 0 times; the other 48 controls of STEPS-1 and STEPS-2 match once, and all their test titles exist. Point it at the new line with the same meaning and see it red.
2. The record says "BUILT (gates green)" while `@@GATES@@` and `@@NOTVERIFIED@@` still stand in it, and its claim 6 does not name W8. Fill them in from real runs.

## Small points
1. "Or press “Write off”, which leads to the same stage without it" names every other action between the same stages. For a job without parts but with CAD 200 of labour, that button also bills nothing, and nobody says so. Add: "it does not bill either", when that is so. It may also name a button this person may not press.
2. A job whose lines are all 0.00 gets the engine's own sentence ("Every line ... is 0.00 or blank; nothing was billed"), without the way on that "nothing new to bill" has. A warranty job meets this.
3. If the owner has taken the lines table off the invoice's page, the list of lines for the approver is empty and nothing says so. `tables` is then `[]`, and "Its lines could not be shown here" appears only when it is missing. Treat an empty list as missing.
4. More than 60 lines: the approver reads "And N more lines", not the lines. Acceptable, but write it down.
5. Words for a date after today, a date before the books start and a line without tax code have a unit test only; nobody followed them to Done.
6. Issue by hand of a draft that holds lines of the same job can still end in "try again" on one side. This is not new, and the record says it.

## For batch 263 (5bae90340 has the other four pieces). Silent ones first
1. Two operation readers are both 191 in the same file: 262's `LINKED_STEP_LIST_OPERATION_READER` and this packet's `LINKED_STEP_FIELD_OPERATION_READER`. Put this packet's above every rung in use, 192 included. Equal numbers merge without a word, and an older runtime would then open a list that posts.
2. In `linkableAction` keep 262's `lines.kind === 'relation'` and its refusal of "bill what was taken". This packet's `!== 'time'` would offer it untested. Keep this packet's `default` branch beside it, or taking the slip is no step any more.
3. `LINKED_STEP_LIMIT` is 4 in 263 and 6 here: keep 6, and keep `STEPS_1_LIMIT` 4 for the reader.
4. `lockIssueNumbers` must stand right before the one call of `open_item_allocate_number`. 263 changed the lines just above it (the caught refusal of `open_item_mark_supplied`). Run L2 again.
5. That caught refusal brings new keys (`openItem.supplyOverTaken` and those of credit lines). Test that each has its own words inside a list; otherwise it falls to the general sentence.
6. The new "press another button" compares the end stages of two actions. Where 262 leaves the end stage empty, two empty ones look the same and the page names a wrong button. Leave such actions out.
7. 263's `recordReadState` no longer takes `readBackQueryId` and can answer `undeclared`. Follow it in `approval-linked-step.ts` and in the approver's right to the figures. In `move-approval-service.ts`, 263's `boundSteps` AND this packet's stored `stepFigures` must both go into the digest and the decision.
8. The outcomes `stillHeld`, `letGo`, `goesOn` and `notAsApproved` go into the catalogue and the family check together.
9. HAS-NOW-1: Finish with "clock out" in its own list must not be refused for the very clock it stops.
10. "Remove, no link" means an opened record in 263's `apply/linked-step.ts`: test taking off a field step and a posting step.
11. Which fields a step may set: test the unit and quantity fields that QUANTITY-1 and LINE-HOST-1 bring. None may be offered.
12. Stock locks: `takes` stays in one lock plan. Run `last-piece-held-twice`, `lowered-hold-outside-stock-lock` and `hold-identity-locks`.
13. Migration 0261 here is 0268 there: one copy. New shards, then `pack-postgres-shards.mjs` and `regen-shared.mjs`. Git shows 31 conflicts; run all 49 controls of STEPS-1 and STEPS-2 again after the join.
14. When a list can make a credit, test `creditedCustomers`; no test can reach it today.
15. Keep the owner's direction of 23 December in the plan, and add no choice while joining.

## Not verified
- No test, control, browser run or full CI run was seen by me; the lane's gates were still open. The mutants were read, not run.
- That L2 is red without the key: by reading the lock order only.
- The joined tree with 263: I read both sides and the list of conflicts, not a joined result.
- What the hosted card page does when it numbers a receipt beside a list: it takes no key for its series, as the record says.
