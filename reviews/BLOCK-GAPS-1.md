Verdict: REVISE
bbaaea0a3a9cba10b7b2e9f5a4a14f7c3f2c60a9

Scope of REVISE: the note and its data only (five answers, the description of cause 1, one hole in the test). The three build lanes need not wait for it.

# Independent design review: BLOCK-GAPS-1

Read on `origin/packet/BLOCK-GAPS-1`, against BATCH-258 `41284b110`, GREEN-TAG-1 `88d578bd1`, BOOKING-EDGES-1 `44162d458`, BILL-TAKEN-1 `1caa7f2b6`, RETURN-CREDIT-1 `5c430b2ce`. Run here, pure functions only: the three-in-one company composed and compiled, the trigger check asked, the evidence texts compared with four other branches. No database, no test suite.
Paths: `CU/` `CM/` `CO/` `PG/` as in the note.

The direction is right: seven causes, facts and doors first. What is wrong would have sent the first lane to the wrong place.

## 1. Are the answers true?

About 40 of 231 pairs were compared with code. Every cited text exists. Counts are as stated: 159 / 39 / 32 / 1.

**Wrong or misleading**
1. **raise+price says "refused ... never by both". Not true, and it is money.** Only a *collect* button is refused beside a rate plan (`CM/document-generation.ts:1792-1816`, `CU/apply/billing-binding.ts:316`). "Bill lines" and "Bill time" beside a rate plan are accepted with a caution (`CU/existing-record-cautions.ts:31`; `CU/record-additions.ts`, comment on `billed()`: "a rate plan ... does not refuse the invoice"). `billProblem` and `timeProblem` never look at `billingPlans`. Answer: together, with the limit "nothing compares the two; the author and approver are warned".
2. **price+time**: the text it cites ("bill it one way") refuses two *time buttons*, or a collected type. A rate plan and "Bill time" on one type are both accepted. Same correction. The sentence "a price rule does not read clocked time" is true; "refused" is not.
3. **stage+paper is marked T without a limit.** `customerDecisionRefusal` (`CO/documents.ts:329`) refuses the customer's yes on an action with an approval, asked values, any rule, a linked step, an engine or posting step, a stock hold, a calculation reading the stage, an automation listening to that move, any condition automation on the type, a cancelling move of a booked type, a line type, or a landing stage that stays editable. It is `t`.
4. **paper+auto** gives half of it. The compiler also *refuses* the customer's yes where an automation listens. That half belongs to cause 1, which therefore closes more than its 8 pairs.
5. **stock+auto** "nor does a confirmed slip": half true. Compiled here: on "Goods receipts" the stage "Received" IS offered to automations today. The slip that takes parts is not, for one small reason: its move to "Ready", made by the draft step, is unknown to the trigger check (`Workflow trigger does not resolve on ...custom_jobs_lines_stock_slip`). The writer already records it (`PG/line-stock-draft.ts:193`). That is HAPPENED-1's cheapest slice.

**Two statements in the note to correct**
- Cause 1, "only the press runs every block": a linked move already runs rules, approval (and uses it up), stock hold and waiting slips, calculations, totals and booking release, through the same `prepareMutationOnClient` (`PG/module-runtime-interpreter.ts:3365`). It lacks three things: the posting rule, counting, and steps of its own. And the single state writer's check exists: `PG/record-state-move.ts`, with a census in `test/architecture/record-state-writers.test.ts`. The note names neither. ONE-DOOR extends them.
- "the second writer in `0127`": the live bodies are `contact_decide` in **0203** and `contact_decision_edge` in **0205**. A lane that starts from 0127 would undo HOLD-WRITERS-1 and CANCEL-EFFECTS-1.

**Checked and true** (S): stage+time (no stage is read at clock in, `0133:289`), stage+cost, line+approval, rule+booking, rule+count, rule+raise, rule+price, rule+cost, rule+time, approval+cost, booking+raise, booking+paper, booking+calc, stock+price, count+raise, count+price, count+calc, count+paper, price+calc, cost+paper, cost+calc, cost+auto, time+paper, time+auto. (B) step+booking. (R) approval+step, step+count, step+books, step+paper, stock+paper, books+paper, rule+stock, paper+calc.
**T pairs that looked too good and hold:** rule+step, step+calc, approval+books, rule+auto, rule+books.
**Evidence that proves nothing though the sentence is right:** link+booking cites a line about capacity edits (`booking-binding-schema.ts:278`); approval+booking cites "This lifecycle has no action named".

## 2. Cause 1: who writes a stage

| Writer | Where | Runs | Skips compared with a press |
|---|---|---|---|
| Press | `transitionRecordState`, called by `executeMutationOnClient` | all | - |
| Linked move | `#runLinkedMove`, same file :3365 | rules, approval, hold, slip, calculation, totals, bookings | posting rule (`postRuleStep`), counting (`progress_apply` after the receipt), its own steps |
| Stock documents | `transitionDocumentStock`, `PG/document-stock.ts:610` | approval, bookings | rules, posting rule, hold, calculation, steps |
| Parts slip Ready / Discard | `moveState`, `PG/line-stock-draft.ts:167` | approval, bookings | the same |
| Issue, apply, void | `PG/open-item-capability-executor.ts:1238` | approval, bookings | the same |
| Built-in orders | `fulfillment-lifecycle.ts:773`, `purchasing-order-lifecycle.ts:173`, `settlement-capability-executor.ts:1621, 1679` | approval, bookings | the same |
| Journal | SQL definer, live in 0154 | its own | all of it |
| Card payment | SQL, 0117 (three updates) | its own | all of it |
| Customer's yes | `platform.contact_decide` (0203) with `contact_decision_edge` (0205) | grant, proof, printed version, waiting slip | every block; the compiler refuses the designs instead |

For the engines skipping is safe today, because the compiler lets no rule bind to a stage an engine moves (`guardableMachineIds`). Leave them.

**Smallest safe first slice.** Two parts, no money, no customer:
(a) one function for what follows the UPDATE of a generic move (totals, posting rule, counting, steps), called by the press and by the linked move. Behaviour unchanged, every refusal stays.
(b) lift ONE refusal: *an action that needs an approval may also do a linked step* (`CM/linked-step.ts:401`). Both halves run already. One trap: the approval is bound to the record's image, not to the step. A step added by a later release would then run on an approval given before it existed. The compiled step must be part of what is approved (only for actions that have one, so all others keep their bytes), and the approver reads the step in words.

**Whose rights**
- *Linked step*: the person who presses, both actions' permissions, in the record's own company, at the locked policy epoch, as `#authorizeLinkedMove` does. Never the design's.
- *Engine*: the person who pressed the engine's action, and only the moves that action declares. No change.
- *Customer's yes*: the contact has no staff right. The door acts on the released link plus the issuer, whose live rights are read again (`contact_recipient`: active account, right to issue links, view of the record). That covers moving a designated edge. It does **not** cover holding stock, posting, starting a step or an automation: nobody with that right has said yes. Until the owner rules, all those refusals stay.

**Fail closed.** The compile refusal and the run-time refusal are two locks; lift both in the same commit or neither. Unknown binding key = refused. One transaction; any part that refuses undoes both moves. The run-time backstop `linkedMoveBypassesRule` stays until posting itself is wired.
**One at a time, in this order:** approval+step; step+count (needs the child receipt first); step+books (only with date and figures read before the yes); step+paper M11 (name the open customer links that end); customer's yes last, one block at a time, after a design read of its own.
**Never lifted:** M9 (staff completing A decides in the customer's place), M10's second half (an engine edge with a step).

## 3. Cause 5: facts

`guardMove.requires` with refuse or warn, stored as `transition.conditions`, decided by `unmetConditions` under the row lock, IS the list of facts: `linkedIn`, `notBooked` (BOOKING-EDGES-1), `linesIn`, `partsTaken`, `clocksStopped` (GREEN-TAG-1). `move-condition.ts` does not exist on BATCH-258. **A FACTS lane cut from 258 would build a second way. Cut it from GREEN-TAG-1.**

**Smallest true slice:** one table of facts in place of the `if` chain (id, on which types, what it answers, which reads it needs, its sentence), the five existing kinds moved into it with unchanged bytes and words, and two new facts: `linkedHereIn` ("every record that links here is in these stages", which closes step 8 of the repair business) and `countedInFull` (from `PG/progress-remaining.ts`). One reader: actions. "Nothing left to bill" is next, on BILL-LINES-STAGE-1's `unbilled-lines-read.ts`, not on a new sum.

**How a fact carries its right**
- Each fact names the read queries it rests on. The decision is made by the server; the sentence is built only from what this person may read. Otherwise the owner's sentence, or "Something on this record is not finished". No figure, count, item, name or type.
- **A leak that exists already:** `partsFact` names item and quantity without asking (GREEN-TAG-1 lists it itself). FACTS-1 closes it.
- A refusal still tells one bit, and repeated tries narrow a threshold (COST-HIDDEN-1 found the same). So **no cost, margin or price fact** in this slice.
- *Filter*: a filter on a fact the person may not read is left out and named as withheld, as COST-HIDDEN-1 does; a list its author narrowed by it is refused whole. *Paper*: the fact's read right for whoever makes it, plus the owner naming it on that paper. *Formula*: not at all; a stored result keeps no right.
- Slice 1 refuses all three readers in words.

**Locks.** `linkedHereIn` holds the parent and looks at its children, while a linked step holds the child and takes the parent. Read the children `FOR SHARE NOWAIT` in ID order and answer "try again" on a conflict. A plain read lets a child reopen in the same moment.

## 4. Cause 6: happened, beside 1 and 5?

Yes, no shared source file. Step (i) needs no SQL: tell the trigger check about the slip's Ready move, and "Taken" and "Returned" are heard, because the writers already record them. Step (ii) is the clock.
- *Transaction*: the fact is written by the engine's own SQL through `north_star_internal.engine_facts`, with the invocation it writes in the same transaction (deferred key: no receipt, no commit). Never from TypeScript afterwards.
- *Loops*: an automation only makes records, chains stop at depth 3, a self-caused start is dropped. Safe as long as that holds. STEPS-1 must carry the causation on, or a step starts at depth 0 and the limit is blind.
- *Timers*: a value a timer enters starts nothing (E3). "Fallen due" and "low" are not clocks of this kind: leave them out.
- *Not in the slice*: signatures. The person behind the event would be the customer.

## 5. Causes 2, 3, 4

Order: right, with one change. HAPPENED-1 need not wait for STEPS-1: "parts taken, so make the follow-up record" is useful today and takes its place beside 1 and 2.

**The stored hold (BOOKING-EDGES-1), so that HAS-NOW-1 extends it.** Good already: append or close only, one writer (`record_hold_write`), one reader (`record_holds_of`), holder and held as type plus record, taken by and at, company in the key. Three things now, while no table exists on main:
1. a column `source` (`step`, `exchange`, `opened`), checked and part of the open-row index. Today the kind is read from `booking_id IS NULL`; the opened record would be a third unnamed kind;
2. validity decided per source in `record_hold_counts`, so a later source without a link adds a branch and rewrites none. `relation_id` stays required for these three;
3. nobody reads the table directly, and each holder is returned as an object with room for `source` and `since`.
No quantity and no planned end on it: stock and booking judge those. HAS-NOW-1 must not copy bookings or clocks into this table; it widens the reader.

**What BILL-TAKEN-1 and RETURN-CREDIT-1 leave for QUANTITY-1**
- one stored quantity per billed line in the item's stock unit, tied to its origin line (`open_item_supplied_lines.origin_line_id`, `quantity`);
- one "Quantity back" on a credit line, BILL-TAKEN-1's field; RETURN-CREDIT-1 names it instead of adding one;
- `stock_line_out` and `open_item_credited_claims` as the only reads of "still out" and "taken back"; the lock per origin line is the lock of the future account;
- a line billed whole, or credited without a quantity, reads as **not known**, never as 0;
- one function for the sentence `creditWithoutQuantityWords`.

## 6. Who owns which files

| | ONE-DOOR-1 | FACTS-1 | HAPPENED-1 |
|---|---|---|---|
| Start from | BATCH-258 | **GREEN-TAG-1**, then BATCH-258 merged in | BATCH-258 |
| Owns | new `PG/record-move-after.ts`; `PG/record-state-move.ts`; `PG/posting-rule-step.ts`; `PG/move-approval.ts`; `CM/move-approval.ts`; `CO/linked-step-admission.ts`; the census test | `CM/move-condition.ts`, `PG/move-conditions.ts`, `CU/guard-move.ts`; new `CM/record-fact.ts`, `PG/record-facts.ts` | `CM/engine-transition-moves.ts`, `CM/engine-facts.ts`, `CM/workflow-trigger-events.ts`, `CM/time-clock.ts`, `CO/workflows.ts`; one new migration |
| In shared files | interpreter **lines 2500 to 3600 only** (no neighbour has a change there); `CM/linked-step.ts` only the refusal at :401 | none in the interpreter; ask for a hook if one is missing | none in the interpreter, the gateway or any stock file |
| Keeps out of | `linked-step-runner.ts` (GREEN-TAG-1, BOOKING-EDGES-1), `document-stock*.ts` (MERGE-RECORDS-1), `documents.ts` | `record-holds.ts`, `docgen-*` | `document-stock*.ts`, `booking*.ts` |

Every lane touches `render.ts`, `ai-draft.ts`, `targets.ts` and `customize-screen.ts` (five to seven lanes each): words go into the lane's own new file, with one import and one call there. Numbers are provisional: migrations after 0256, readers after 169, shards by the integrator. GREEN-TAG-1's `record-holds.ts` and `record-hold.ts` are the withdrawn version: FACTS-1 must not build on them.

## 7. The test

**Yes, a block can slip through, shown here.** GREEN-TAG-1 makes rule+time and rule+stock untrue ("nobody is clocked in", "parts taken" can be asked there). Run against that branch, the evidence check asks for neither: the constant `GUARD_MOVE_REQUIREMENT_KINDS` is unchanged, since the new kinds stand in the schema. Six answers hang on that one line. Also, a new kind added to an old block passes once it is named, though its connections are new.
**One cheap improvement:** beside the list of change kinds, compare the *choices inside* the connecting kinds, read from the parsed schemas: `guardMove.requires`, `transition.conditions`, the linked step's operation kinds, the workflow triggers, `documentGenerations[].target.kind`, the total's sources. Each choice names the pairs it answers; an unnamed choice fails. About 40 lines, no database.

## 8. Reserved for the owner (listed, not solved)
1. On whose authority a customer's yes may hold stock, post, start a step or an automation.
2. Whether a signature or a customer's yes may start an automation, and with whose rights.
3. An approver would agree to a step on a record they may not read. No right is added, but they must know: the text names type and action only.
4. Which right means "may see costs" (COST-HIDDEN-1 asks it too). No cost fact before that.
5. Rule and approval by amount; the person a record names as approver; "only my own records"; labour cost in the books.
6. Whether clocking in on a closed or cancelled record is refused, or allowed with a warning.

## Not verified
Nothing was run on PostgreSQL: the lock orders and the approval trap are read from code. That a customer-started automation would fail for want of rights is inferred. The other 190 pairs, the appliance table and the cost sizes were not checked. BOOKING-EDGES-1 round 5 is unfinished work; its table may change. Full CI of this packet.
