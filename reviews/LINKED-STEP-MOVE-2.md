Verdict: REVISE
e1010c927b92b36c4dbb7f227f39b0bf66e4e919

Round 2. Read: the first review (at 9ec5c0e5e), then only the five commits after it, and for the "same fault elsewhere" question every comparison in `render.ts` and the apply code behind it. By reading only; nothing was run.

**B1 of round 1 is closed at its cause.** What is left is one point: the ruling also asked for the same fault in other blocks, fixed or listed by name. The record says workflows are "compared by content already". They are not: the trigger is left out. It is an old fault (the same lines are on `main`), not made by this packet. It is a change of a few lines.

## Blocking

**B2 (medium). A workflow can get another trigger and the approver is told nothing, or something untrue.**
- Where: `packages/customization/src/render.ts:1100-1121`. A workflow counts as unchanged when `bodyDigest` and `grants` are equal; `trigger` is not compared. `saveWorkflow` replaces the workflow with the same ID (`apply/workflow.ts:12-25`). `bodyDigest` covers the script, its tests, the author and the executable (`workflow-bundle.ts:22-31`), not the trigger. The tests' events do not hold a condition, "once / each time", or a date offset, and do not tell "from any stage" from "from Reserved" (`workflow-trigger-events.ts`, `fixtureEventMatchesTrigger`).
- Second half: when the digest does differ, the sentence always ends "A posted goods receipt starts it." (`render.ts:1117`), although there are five other kinds of trigger. The workflow review joined to the text (`workflow-review.ts`) never names the trigger either. The Customize list of workflows does, but only for live ones.
- Scenario 1: "chase-late-invoice" runs 30 days after the due date. It is saved again with the same script and tests and an offset of 1 day before. The bound text reads "No change a person would see. Stored data: nothing changes.", then the script. It goes live and every customer is chased before the invoice is due.
- Scenario 2: the assistant writes it again with new tests, starting when Total is above 10 instead of above 1,000. The text reads "Updates workflow ... A posted goods receipt starts it."
- How likely: scenario 1 needs byte-equal tests, so a typed draft more than the assistant. Scenario 2 is certain for every workflow not started by a receipt, new ones included. Some operations a workflow uses run without asking a person.
- Why here: the ruling named notification blocks; the record answers that workflows are the notification block and are safe. An integrator would believe it.
- Fix: compare the trigger too (canonical form), and say it in words in place of the fixed receipt sentence: record type, stage, date field with its offset, condition with "once" or "each time", by label. For a change, say the old and the new one. Correct the record.
- Test: in `test/unit/linked-move-approval.test.ts`, or beside `workflow-triggers.test.ts`, render from and to with the same body and grants and (a) another offset, (b) another condition, (c) once against each time. The text must not match /No change a person would see/ nor /posted goods receipt/, and must name the new trigger. One control that leaves the trigger out of the comparison.
- If the orchestrator prefers a separate packet: correct the record's sentence, name the gap at the top of the record, and this branch is fit to join as it is.

## Round 1 defects

- **B1, closed.** `linkedStepSentences` compares the whole step (operation, link, kind). An exchange says what comes, what goes, and the full sentence of the new step. A hand-over exchanged for a move has another ID and was right already. Draft page, Approved page, stored text and chat all carry the one rendered text; A7 reads the first three through PostgreSQL, and I followed the chat (`assistant-endpoint.ts:887-890`).
- **The new test fails without the fix**: with the ID-only comparison both step loops skip, no other part speaks, and `said()` meets the fallback sentence.
- **N1, closed.** An approval put on or taken off a move that a live step does names the first record too. **N2, closed** in effects, sections, chat and Decisions title. **N3 and N4** answered as asked.
- Nothing new is wrong. The new lines only add text; no compile rule, grant or runtime path changed. A draft that waits for approval over the upgrade may get another text and must be reviewed again (fails closed).

## The list of other blocks, checked one by one

- Right, compared by content: approval (approver, asker, stages, now values), posting rules, stages a booking holds in, resource plans, blocks, eligibility, item flows, structures, customer links, computed values, calculations, time clock rules, staff roles, held-stock settings, entered units.
- Right, a second declaration is refused: ledger posting, tax, match, document buttons, price plan versions and bindings, booking roles, line fills, progress, time entries, work logs.
- Fixed here and right: values on an approval, a new action on a lifecycle.
- **Wrong: workflows (B2).**
- **Missing from the list, not harmful today: carry-in of opening amounts** (`open-item-role.ts`, `applyDeclareOpenItemCarryIn`). It changes an open-item type under the same ID and adds a "Carry in" action with the Issue permission; `render.ts` never reads `openItems` or new actions, so alone it most likely reads "No change a person would see." The action is refused at run time until OO-2b. List it, and OO-2b must say it before it can run.
- Also missing, harmless: save checks and move rules (by rule ID; a second one is refused), files fields, upload categories, metric cards, saved views, calculated displays.

## Not blocking

- "New action on ..." has a test but no control; one line in the evidence file would do.
- The branch "the approval no longer covers ..." cannot be reached today: taking an approval off keeps the move's values.
- `linked-step-exchange-said` proves the unit text only; A7 has no control of its own. Enough.

## Controls

- The three new ones are genuine by reading: each removes the one comparison it names and dies on its own sentence. `linked-move-skipped` is renamed honestly, and the record says plainly what `linked-move-atomic` does not prove. `linked-changed-record` now dies on a state sentence; the edited test M-T4b keeps every earlier assertion (`refusedWith` asserts, it does not only return).
- For every control that mutates `render.ts`, `change-member.ts`, `change-title.ts` or `linked-step-runner.ts` (49 here), the `original` text occurs exactly once. `render.ts` as merged with BATCH-253 (2cb5443c5): 32 of 32, once each.

## What the integrator must watch, merging into BATCH-253 (2cb5443c5)

Trial merge without a checkout: eight files conflict. `render.ts`, `customize-screen.ts`, `ai-draft.ts`, `ai-draft-kinds.ts` and `targets.ts` merge by themselves.
1. `packages/customization/src/change-member.ts`: keep BOTH functions and BOTH lines in `changeMemberTitle` (`slotStockPhrase` from UNIT-STOCK-2, `linkedStepPhrase` from here). Taking this side whole breaks `changeMemberKindEffects`, which still calls `slotStockPhrase`; taking the other side titles a removal "Adds a linked step" again.
2. `packages/postgres-provider/src/change-title.ts`: keep BOTH `if` blocks (`addRatePlanVersion`, `addLinkedStep`). They share the closing brace in the conflict, so write it out twice.
3. PostgreSQL shard 189 is taken by `starter-install` (720 s) and 190 to 198 are used: give `linked-move-approval.test.ts` (260 s) the next free one, 199 today. Then regenerate `ci.yml`, `package.json`, `run-matrix.sh` and `reachability-producers.ts`; do not merge them by hand.
4. `CLASSIFIED` is 1560 there and 1542 here: count again. Also `repository-hygiene.test.ts`.
5. No migration here. `linked-approval-current` mutates `0222_named_approver.sql`; 0223 to 0227 there do not replace its functions, so the control still aims at the live text; check again if a later one joins.
6. Approver texts gain lines (new action on a lifecycle, values of an approval). I found no test that pins the whole text, but run the batch's lifecycle and approval files (`hold-edit`, `hold-writers`, `approval-composes`, `named-approver`, `move-kind`, `cancel-effects`).
7. The batch makes booking stock settings changeable under the same ID (UNIT-STOCK-2); it compares their content, so it is right. BUILDER-EXISTING-1, BILL-TAKEN-1, MENU-VISIBILITY-1 and RUNNING-CHARGE-2 also add to `render.ts`; no conflict in product code with this branch, each tried alone. Any of them that lets an owner change a block in place must compare its content.

## Not verified

- Nothing was run: no test, control or typecheck. B2 is traced through the code, not reproduced; the test above settles it.
- That the carry-in alone gives the fallback sentence (read, not rendered).
- The gate counts are the record's own; the six architecture tests that failed in the lane's sandbox still need GitHub. Full CI was not dispatched.
