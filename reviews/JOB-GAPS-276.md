Verdict: ACCEPT
c90593f436468e061c05fd75b7662ff6cf10c399

## Delta 50f60bfd0 to c90593f43 (by reading; no test run here)
No blocking point. The branch tip 6042bc342 adds one corrected count in the record and nothing else. No SQL changed.

**Product code**
- `givenNumbersOf` leaves out the number a lookup writes by itself. Only a new choice gets narrower; a text condition and older designs are untouched. Cures point 1 of the earlier Filed list.
- `costsOf` is made public and only read. With it the form, the preview and the approver say that a price made of a cost is then hidden, on every line, from people who may not see costs. Words only: no right, amount or stored design changes, and a fill without such a price reads as before. Cures point 2 of that list.

**The two crossings, now on PostgreSQL**
- **Copied cost:** shown. The person is a technician without the cost right and with no field hidden from the role, so the withholding comes from the followed cost. The owner sees both figures, 41.73 only from the history; the technician sees neither on the sheet, on the line or from the assistant, and the read names the price as withheld.
- **Several steps in one press:** shown for a line, a price and a photo. The first extra lacks nothing, the second does; it is refused in its words, and the first, the second and the round all stay "new". The review of plain linked steps does not ask these conditions, so by the code it is the writer that refuses.
- **Approval:** shown for all three: refused in the same words and the record stays "new"; a whole record passes.

**Filed (no round)**
- The cost test sets the copied price by hand to 41.73 and back to 37.31, so it would also pass if the fill had copied nothing. It proves the hiding; the copying is proved in `job-gaps-276`.
- The steps and approval tests take a refusal at any point of the way (review, asking or press) and do not say which. With an approval, a task removed after the yes is refused because the record changed since, not by the condition.
- The new sentence names costs only. A price made of one agreed with a customer is hidden in the same way without being told, and so is one whose starting value is declared after the fill.

**At the join, besides the list below:** `job-gaps-276-rights` (4) and `line-host` (it pins rungs 240 and 241, so it follows a renumbering). The record says full CI, the other PostgreSQL files, browser specs and `check:language-coverage` were not run.

---

# Earlier read, ACCEPT at 50f60bfd0
50f60bfd0ef5418f0176f4b4fe223a954df38530

Code review of `610cd3762..50f60bfd0`, by reading only: no test was run here. The record's gates are still open (`@@GATES@@`), so this acceptance is of the code and not of a green run.

## Blocking
None.

## What was checked, and why it holds
- **Who may see the price.** `#lineFillRequest.authorize` asks `fieldsWithheldFrom` for both amounts and both currency fields, in the company of the record. It runs inside `#openLineFill`, so again at the press. A withheld one gives null and only "you may not see it"; that sentence comes whether or not the list has a price, so nothing is inferred. The page, the assistant and the stored result all take the same rows and notes. Hiding the price on the list while the role would still read its copy is refused (`copiedInto`).
- **A copied cost** is still followed as a cost: `copiesOf` now reads the fill's amounts, so the new line and what is worked out from it are withheld. A price agreed with a customer goes the same way.
- **Currency.** Both headers are locked FOR UPDATE and read in the transaction of the press. The digest holds the header's revision, the whole source header, the lines and the resulting rows, so a changed currency, price or right gives `stalePreview`. No currency on either side is never "the same". A later change of the list's currency does not touch lines already copied.
- **"Same source once"** (append) is keyed on revisions only, so two persons who see different things still have the same key: no second set of lines.
- **Conditions 2 and 3** are asked by `requireConditionsMet` in `transitionRecordState`, after the UPDATE and in its transaction; a refusal rolls back. **Condition 4** is a guard rule on the stored row, asked by the same generic press. Only published files count, and these are never deleted (0087), so there is no race with a removal. The files rule does not lock editing as a signature does (`rulesWaitingFor` takes signature slots only).
- **0327** against 0325 (0326 does not state the function): the text is identical but for one comment and four new rows. Nothing closed opens; `textGiven` naming a number is refused, so `numberGiven` cannot be reached under the older name.
- **Older designs.** `amounts` is absent unless chosen and `hasLine` is a new kind; no older declaration is rewritten. Queries name tenant and environment, and the fill also its company.

## Filed (no round)
1. `record-fact.ts` `givenNumbersOf`: does not leave out the "looked up" number beside a starting value (`referenceValueFieldId`), which only the system writes. An owner who picks it gets an action that a record without a lookup can never pass. It refuses loudly. Cure: leave those fields out, as `lineFillGuardedFields` does.
2. When the list's price starts from an item's cost, the price field on ALL lines of the filled type becomes withheld from people without the cost right, also prices typed by hand. That is the safe side and the rule for buttons too, but neither the form nor the approver's text says it. One sentence is enough.
3. A return to an earlier release without the fill: a price made of a cost, already copied, is no longer followed on those lines, because `copiesOf` reads the live release only. The same holds today for buttons that make records; cure both together, as `formerStarts` does for starting values.
4. `readLineFillPreview`: the comment says a hidden amount is no part of the digest. The lines are filtered, but the source header (`template`) and a value worked out from the price on the source line can still be in it. It is a hash, and before this packet it held everything. Filter the header too, or say less.
5. `numberGiven` on a price withheld as a cost tells a person without that right that it is empty, never its value.
6. `amountCurrency` has no sentence in `LINE_FILL_SENTENCES`: an amount whose currency stands anywhere but on the line or its record is refused by the compiler with a code.
7. Tests: the followed cost is proved on a hand-made view, not on PostgreSQL; an approval, several steps in one press and an automatic follow-up are covered by the single writer, not by a test of their own; the stale review is tested for the record's currency, not for a change on the list.

## To run at the join
- `test/unit/job-gaps-276`, `staff-review-kinds`, `credit-limit`, `company-rule`, `item-costs`, and the unit tests of role reads, starting values and line fill.
- PostgreSQL: `job-gaps-276` (6), and the older suites of line fill (append and restore), role reads, starting values, signed move and credit limit.
- The seven controls of this packet and the older ones its record names.
- If another batch states `staff_member_closed_part` too: one last text with the rows of both, then `staff-review-kinds` and the schema snapshot. Renumber 0327 and rungs 240 and 241 if taken.
- Types, lint, `regen-shared --check`, architecture (with the six that need Docker or a user who is not root), language conformance.
