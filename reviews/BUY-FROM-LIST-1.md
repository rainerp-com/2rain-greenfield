Verdict: REVISE
9ae9bb73617bdcbf00b8219d96cebd23ca28b38d

Round 1. Read against main 28e63b0b0. The branch had no later commit when this was written. Everything below comes
from reading the code. Nothing was run.

## What is sound
- The ordinary figures add up by hand: 10 - (3 + 4) = 3, without the open order 7, with a draft for 3 it is 0.
  5 x 0.335 = 1.675, stored as 1.68. The total adds the rounded lines.
- Never twice: one key per item, sorted, taken before the lines are read again in a read-committed transaction. A second
  person, a second supplier, a changed or archived draft and the same form twice all end in "nothing made" or "made
  before". Only this press takes that key, and after a deadlock the whole press is tried again once.
- All or none: every create runs inside one transaction and a refusal is thrown, not swallowed.
- Rights: header and lines go through their own create, asked of the person. Drafts, suppliers and prices are read only
  with the right to read the orders and their lines in that company. The three pages answer 404 without the change.
- No migration, grant or permission. Without the key nothing is written into a release.
- Closed in the real sign-in: the kind is on the "after its own review" list, the installer's command refuses it, and
  SQL admits only kinds that have a row. No row can be written for it by that command.
- All 11 controls: `original` occurs once in the file, and each removes what it names.

## BLOCKING (1)
**B1. A cancelled order counts as a draft when the record type lets a cancelled order be reopened. The item is then
never offered.** packages/postgres-provider/src/buying-orders.ts, `shapeOf`, the `before` set (about lines 150-168).
- `before` is every stage reached from the first one that can still lead to on order. It never takes away `cancelled`,
  although the same function works that set out and uses it for prices.
- The design is an ordinary one. The Orders form gives Draft, Open, Closed, Cancelled. The owner adds two actions with
  `extendLifecycle`: "Cancel draft" (Draft to Cancelled, ticked as cancelling) and "Reopen" (Cancelled to Draft). Both
  are accepted; the platform's own words speak of a cancelling action "even when a later action can reopen it".
  Then `before` = {Draft, Cancelled}. A "Reinstate" from Cancelled to Open gives the same.
- Example: minimum 10, on hand 3, on order 4, so 3 are missing. A draft for 3 is made and then cancelled. The page says
  "On drafts already: 3 EA on Supplier A ...", puts the item under "Nothing more to order ... a draft covers them", and
  refuses its tick ("need not be ordered any more"). Right is: to order 3. The item runs short, and the page says
  it is covered. Only archiving the cancelled order brings it back.
- Fix: a stage entered by a cancelling move is not `before`. `ordered-for-facts.ts` (`endedStatesOf`) already treats
  such a stage as ended. Once reopened, the order is in Draft and counts again.
- Test: that lifecycle; draft for 3, cancel: to order 3 and no draft named; reopen: to order 0. Add one control. The same
  test should cover an order sent back from Open to Draft: that branch of `shapeOf` (`edited`) has no test either, and
  without it the draft would be ordered twice.

## TO FIX IN THE SAME ROUND, NOT BLOCKING BY THEMSELVES
**N1. A draft in another unit is counted and shown in the item's unit.** `drafted` adds `l.quantity` and never looks at
`l.unit`, which the same query reads and the price rule does respect. Example: 7 EA missing, somebody typed a draft of
1 BOX of 12: the page says "1 EA on Order 5" and proposes 6 EA, so 18 come. The worklist's own "on order" has the same
older weakness, and an owner can require the base unit, so I do not block. The sentence is still untrue: show the
draft's own unit, and say that it is not counted in EA.
**N2. The last price of a cancelled order is the normal case, not the exception.** The record's limit says "unless its
cancelling move is marked". The Orders form's own "Cancel" (Open to Cancelled, linked-document-draft.ts about line 1033)
is not marked. Example: an order opened by mistake at 250.00 and cancelled at once is offered next time as
"Last CAD 250.00 ..., Order 2", and its supplier is chosen beforehand. Name the order's stage in the note, or say so in
the record.
**N3. Rules with no test or control behind them:** "one kept from them stays kept" (price), a price for a box is not
taken for one, a draft's or a cancelled order's price is not offered. The brief asked for a control for each claim about
money and rights. The code of all four reads right.

## SMALLER POINTS
- N4. "Order these first; the others follow" (more than 200 rows) is not true yet after the press: drafts do not change
  "will be there", so the same 200 rows stay first until their drafts are opened. Nothing is ordered wrongly; say
  "once their drafts are opened".
- N5. An item that has moved past row 200 between reading and Confirm is called "not short any more and was taken off".
- N6. "No price from this supplier yet" is also said when the price may not be read, was only for another unit, or the
  supplier is not among the item's last five.
- N7. The day beside the last price is cut from UTC time. An order made on 24 December at 18:30 in Edmonton reads
  "2026-12-25", while the new order's name says 2026-12-24.
- N8. After "Something changed", a supplier whose lines are all 0 stops the other suppliers' orders too ("every line is
  0, so there is no order"). The person has to start again. Leave such an order out instead.
- N9. "One kind of order at a time" limits only what the list makes. Drafts of a second owner-built record type that
  counts as on order are not seen. The record's limits name only the built-in purchase order.
- N10. A negative draft line lowers "on drafts"; the worklist counts a line never below zero.
- N11. If the "to buy" view is not found, the page says "Nothing has to be ordered now". It should say that it cannot
  read the list. I found no change that removes that view today.

## CONTROLS NOT GENUINE
None found.

## FOR THE JOIN
Rung 220; shards 355 and 356 (`stock-cost-additions` moved from 300 to 356); `company-rule-pins.json`, `part-pairs.json`,
`staff-kind-fields.json`, `new-change-kind.mjs` and the file indexes in `g16-linked-reads-s2.test.ts` clash with any
other new kind or new reader of change documents. Generate again after the merge; do not take one side.

## NOT VERIFIED
No test, control or page was run. The changed pins were not recomputed: that they are additions only is the lane's word,
and the source changes agree with it. Speed with 200 rows was not measured (names are read one after another).
