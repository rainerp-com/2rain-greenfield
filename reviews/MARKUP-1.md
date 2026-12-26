Verdict: REVISE
eac3ca6dcf663130f4f2f8f64fefcaef22cc68f7
# MARKUP-1: code review (base packet/BATCH-274 2d55460ef; read only, nothing was run)
FOR THE LANE. (REVISE is the publish script's word for "not accepted".) The build is good: one exact rounding, currencies compared, B1, B2 (a) and R1 to R8 of the design read are there. Five points give a wrong amount, a wrong figure, a failed save or a cost away; each cure is small. MRI = `packages/postgres-provider/src/module-runtime-interpreter.ts`, CM = `packages/canonical-model/src`.

## Blocking
**C1. The note does not fit its own field; then the note is lost or the save fails.** "… comes from" is made as `type: 'text'` (`packages/customization/src/apply/declare-starting-value.ts:132`), which is varchar(240) (`CM/record-field.ts:82`). `sinceThen` (`CM/starting-value.ts:218`) writes up to two names, five amounts and a long sentence, and nothing shortens it. The tests use short names ("Cost", "Paid", "Worked out").
Example: field "Cost of outside work", cost 1200.00 to 1350.00, line on an issued bill: 243 characters. "What the subcontractor asks", agreed: 246. PostgreSQL refuses it (22001).
- Ordinary save (MRI 6868): the retry saves without the note. The cost says 1350.00, the note still "1200.00 plus 25 %", and nobody is told of the 187.50.
- A decided change (MRI 6883) has no retry: the approved cost cannot be written at all.
- A line worked out again because its job changed (MRI 9849): a job with no starting value of its own has no retry either, so the edit of the JOB is refused with a database error.
Cure: `sinceThen` and `typedOver` always give at most 240 characters: shorten the name (or the advice) first, never an amount. Tests: a name of 80 characters with amounts of 7 digits, on a draft, issued, agreed, and through the job.

**C2. A company's own calculation that sets the cost runs after the price was made.** `resolveStartingValues` reads the cost from what was typed (MRI 6988); the calculations run later, in the preparation (MRI 10689), and only formulas are worked out again. For price lists this is refused by name (`CM/logic-block-use.ts:233`, "runs before a calculation"); the new source on the record itself is missing there.
Example: a calculation makes the cost at least 120.00. A person enters 100.00: stored cost 120.00, price 125.00 with the note "Cost 100.00 plus 25 %", where 150.00 is meant. With an empty cost the price stays blank and the bill button leaves the line out. On an edit from 120.00 to 135.00 by the calculation the note says nothing, then or later. The same when it sets the rate or distance that "Worked out" is made of.
Cure: `logicBlockTargetProblem` also refuses a field that a starting value without a `relationId` reads (`sourceFieldId`, `atLeastFieldId`), directly or through `platformDerivationEdges`. One test for each, in both orders of the two changes; one control (money).

**C3. A price typed after the cost changed keeps the old difference.** With an unchanged cost `keepSince` puts the old text back (MRI 7043) although the PRICE changed in this write; its own comment says "when neither the cost nor the price changed".
Example: price 150.00, cost 120.00 to 135.00, note "makes 168.75, 18.75 more than here". The person types 160.00: the note still says 18.75 more, true is 8.75. Typed as 168.75 it still says 18.75 more. On an agreed line whose price is changed with a yes to 160.00: "it stays at 150.00 … 18.75 more: put the difference on a line of its own"; whoever does so charges 178.75 instead of 168.75.
Cure: keep the old text only when the price is the same too; otherwise go through `sinceSaid`, as after a changed cost, when the old note held a "Since then". Tests: 160.00, 168.75 and back to 150.00; agreed.

**C4. The currency of the job can be changed afterwards, and the looked-up amount goes with it.** The comparison is made only when a value is looked up (MRI 7517). Nothing holds the currency still: a total or a formula over such money must have a currency that is required and fixed at creation (`requireFrozenCurrency`, `CM/line-totals.ts:2813`); the new rule asks nothing (`CM/line-totals.ts:3472`).
Example: order in CAD 120.00, job in CAD: cost 120.00, price 150.00. The job's currency is set to USD: the page says USD 120.00 and USD 150.00 with the same note, a later save of the line changes nothing, and the bill takes the job's currency (`packages/postgres-provider/src/docgen-bill.ts:936`): USD 150.00. The record promises "compared at each save".
Cure: where a rule compares currencies (`currencies` is written), the field that names the target's own currency must be required and fixed at creation, by the check that exists and in its words; Customize names the way ("fixed at creation" exists as a choice). A source's currency needs nothing: a copy is of its moment. The fixture and the shop of S33 fix it first. One test, one control (money).

**C5. The tick is allowed when the hidden cost is a visible amount plus a percentage of the design.** `workedOutOfSeen` (`CM/role-reads.ts:618`) follows only `startingValueCopies`, which leaves the source out as soon as there is a percentage or a table. The ruling B2 (b) said: seen when everything it is worked out from is seen, through any steps.
Example: Cost starts as the ordered amount plus 10 %; Price starts from Cost by the hidden table. The role sees the ordered amount 120.00 and the price 165.00; the tick is accepted. By B2 (a) the 10 % can be read, so the cost is 132.00 and the mark-up 25 %; another line at 50.00 then tells its hidden cost of 40.00.
Cure: for a rule with `percent` follow its source as well; for one with a table, the source together with both fields of the table. Extend the existing test and control.

## What was asked and holds
- Arithmetic: 0.33 at 25 % is 0.41, 100 of them 41.00; minus percentages, 0.00, no cost, table edges ("up to" includes its amount) and a gap in the table are right. A price per case against one per piece: a cost converted from entered units cannot be a source (`CM/quantity-entry.ts:412`).
- Create, page, import, assistant, raised and filled lines go through one function; a source, a lowest value and a table in another currency leave the field empty.
- Notes and refusals name no amount to who may not see it; a hidden field is refused on writing, so the table cannot be tried out through the tick; the price's own percentage is refused for the tick, also when changed later.
- Ordered against posted: draft, issued, void and a cheaper bill are each counted once; this packet changes no code there. A price typed over is never overwritten; emptied, it is worked out again on a draft.
- Company B: bytes and readers of old rules are the same; taking the rule off keeps values, and the notes stay guarded. The 7 controls and the 5 moved ones break what they name.

## Filed (no round)
- After a void the note goes on saying "on an issued bill, so it stays" until the cost changes again; emptying does work then.
- Emptied on a drafted bill while the cost is empty too, or no row of the table covers it: the price is blank and the line leaves the draft at the next press, named there; the record's "never billed as nothing" is a little too wide.
- "Ordered cost" (SMALL-GAPS-271, unchanged): a first bill of 60.00 for an order of 120.00 takes the whole order's place, so 60.00 to come is in no figure; a supplier's credit does not bring the order back. The page says "60.00 less". Belongs in that record or a packet of its own.
- A currency emptied in the same save is compared with the old one (`currencyAt`, MRI 7541).
- A cost asked at the press of a move writes no "Since then" (named under Limits for the lookup, not for the note).
