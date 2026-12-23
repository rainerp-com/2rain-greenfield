Verdict: REVISE
dd8bdb2461eda5e28107a0631bda41c77be0173e

Independent review, round 3, by reading (round 2 is kept as `BILL-TAKEN-1.r2.md`). Range: the packet's own commits after 0f92dfe00 (696ac41f4 to dd8bdb246) and what the merge 5e6ad5b2a changed by hand. Merged packets were not reviewed again. Small scripts of pure functions ran on an extracted copy; no database, no test suite.

Defect 2 is closed at the cause. The typed-bill amounts are closed. The database side is byte for byte the file reviewed twice. Defect 1 is closed for every route that makes the BUTTON, but one kind of AMOUNT still falls through on all of them.

## Blocking defect

**1. A line total kept in a fixed currency is never seen, so its discount is billed away without a word.**
`takenLineTotals` (`priced-bill-copies.ts`, the `canonicalize(a.currency) !== canonicalize(price.currency)` filter) and `comparedAmounts` (`taken-billing-words.ts`, the same filter) count only amounts whose currency is DECLARED the same way as the price. The price of this button always reads the order's own currency field. An amount declared "always CAD" is another declaration, also on an order that is in CAD, and is dropped in silence.
Run with the real Customize functions and the compiler: an order type with Quote (order currency) and "Agreed total" as a money field fixed to CAD.
- The choice reads "what was taken × Quote", nothing about Agreed total. `totals` is empty, so nothing is asked and `total` is null.
- The design check (`unnamedTakenTotal`) passes, because it uses the same list.
- `comparedAmounts` returns no amounts and `unnamed: null`: nothing on the page, before Confirm or in the press.
- The approver's text does not contain "Agreed total".
- The design with this button compiles completely, so it can go live. (A CALCULATED amount in a fixed currency cannot: the compiler refuses it. Only a typed one falls through.)
- Naming it by hand is refused ("Agreed total is in CAD; bill it in CAD"), so the owner cannot even repair it.

Numbers: order in CAD, 10 at 5.00, Agreed total 45.00. Take 10, press: 50.00. The customer pays 5.00 too much and nobody was told.
How it is reached: the assistant is told that money is "either fixed (one code for every record, such as a CAD deposit) or stored" (`ai-draft-kinds.ts`, addField), and "add an agreed total in CAD to the order lines" is an ordinary request. The clicked field form has no money type, so the assistant is the normal way to add such a field later. It is narrower than round 2, but the harm is the same and just as silent.
Claim 4 ("whichever way the button was made") and the ruling "a discount is never billed away in silence" are not met.

Fix: list every live amount of the line, whatever its currency. One declared the same way is compared as now. One fixed to a code is compared when the record's currency is that code (the press and the page both know it); otherwise it is named: "Agreed total is in CAD and this order is in USD, so it was not compared." It may be named as the total under the same rule. The form, the assistant, the approver and `unnamedTakenTotal` use the one list.
Tests: "Agreed total" fixed to CAD, 45.00 typed, on a CAD order (both amounts before and after the press) and on a USD order (named as not compared). One control that puts the currency filter back.

## Defects of round 2
- **Defect 1, the route:** closed for the form (`lineBillingTotal` page), the assistant (`billTotal`), a change set handed over by hand, alone or in a set, an import (it drafts through the same check), and an earlier button without a total (page, before Confirm, each press that drafts). An amount for the whole line is no longer offered as a price, and is refused at design. The design check reads the finished set, so an amount added after the button in the same set counts. A recorded change replays as before: the declaration's schema is unchanged and the check is asked of new drafts only.
- **Defect 2:** closed. I ran `changedLineSentence` with the packet's own decimal and cent functions against a small model of the press: about 8,500 sentences over random orders of take, part back, press, refused press, issue, void, edit up, down and price, draft line off, draft removed, button moved to another type. Billed, on draft and still to bill always equal what the records say, and no slip line had two live claims. With the draft count taken out, the model finds the old fault at once.
- **Typed bills:** an amount needs the bill lines' right on the page and in the press; the press protects it twice (the sentence and its `about`).
- **Database:** 0231 and 0237 are the same blob; 0232 to 0236 do not touch its functions. No grant changed.

## Not blocking, one line each
- An amount added LATER to a button that already names a total is not compared and not mentioned, on the page or to the approver of that change; the button cannot be pointed at another total. Say it at the review of the new field.
- When the only other amount is no total (a unit cost), it is chosen by itself and cannot be refused: every press then says "10 at 5 is 50.00, not the line's Unit cost of 3.00". A warning that is always there is not read. "None of them is the total" should be an answer, shown to the approver.
- On a REFUSED press after an order was lowered below what was taken (7 billed, 3 more taken, lowered to 4): "nothing more of it is to bill", yet the next press bills those 3. And when only a part of what is left was taken, "once it is taken" is missing. Both only on refused presses.
- The assistant's own yes to a press shows no warning beforehand; it reads the notes afterwards. The record page does both.
- The form's first page says "earned on the day you press it" and corrects it in the next sentence; true, but better per choice.

## The question from batch 256: true for this button too
- The drafted line says "7 EA · Order 1/1" (`takenDescription`, `docgen-taken.ts`): quantity, unit, slip. It never says the item or the order line's words. The stored form allows `copy` for taken lines, but neither the form nor the assistant offers it (`billingTargets`: `const copy = taken ? [] : ...`). The customer reads a bill that names no goods.
- A text typed on that drafted line raises its revision. Issue then refuses `openItem.lineSourceChanged` in `#suppliedFence` (`open-item-capability-executor.ts`, `row.line_revision !== line.revision`). No code turns that key into a sentence (`plain-refusals.ts` and `SUPPLY_REFUSALS` do not know it, here or in BATCH-257), so the person reads the general message.
- Pressing the button again replaces the line (`moved` in `docgen-bill.ts`) and drops the typed text without saying so. Nothing wrong is billed.
- Best in one place for all billing buttons: a sentence for that key, the line's own name in `describe`, and a note when a typed text is replaced.

## Controls
- All 5,250 `original` texts of the whole evidence folder occur exactly once at the tip. The nine new ones remove what they name; the re-pointed ones (`taken-total-said`, `taken-edited-line-words`, `taken-part-not-whole-line` on `total0`, `tio-return-wrong-cost`) keep their meaning. No assertion was weakened. Nothing guards the defect above.

## Join notes for BATCH-258 (on BATCH-257, seen at 8226b1899)
- **Numbers.** 257 holds migrations to 0245 and RETURN-PART-2 brings two more, so this one is about 0248; `taken-claims.test.ts` and six controls name the file. None of 0237 to 0245, nor RETURN-PART-2, SUPPLIER-CREDIT-1, BOOKED-STAGES-1 or MERGE-RECORDS-1, replaces its functions. **Rung 146 merges silently below 155**: make it the highest after RETURN-PART-2 and BOOKED-STAGES-1 (156 or more), or an older runtime accepts the release. 257 uses shards to 253.
- **Text conflicts with 257:** `ci.yml`, `package.json`, `run-matrix.sh`, `reachability-producers.ts`, `expected-red-live-target.test.ts`, `surface-composition.ts` (keep the cautions list in the longer line, and both imports), `charge-so-far.ts` (one signature), `docgen-time.ts` (take `draftReads`, `draftWords`, `invoiceTypesOf` from here), `time-billing-world.ts`, eight `three-in-one`/`time-billing` tests. With RETURN-PART-2 also `line-position.ts` and `line-stock-position-read.ts`.
- **CREDIT-PART-1.** A credit does NOT free a claim (its claim 6). Pass `credited` at two callers in `docgen-bill.ts` (the "came back" note and the refusal), one in `line-position.ts`, and in the fixed text `supplyReturnedUnsettled`. But that advice is only right when somebody wants to undo the bill. After 7 billed, 2 back and 10.00 credited nothing is wrong any more, yet rule 3 in the database refuses the other 3 until credit and bill are both voided. Nothing is overbilled; the order is stuck.
- **RETURN-CREDIT-1 makes that the normal case, so rule 3 must learn credits in the same join.** A credit line cannot carry a live row in `open_item_supplied_lines`: the unique index allows one per slip line, and `quantity > 0`, `amount_minor > 0`. It should name the invoice line (CREDIT-PART-1 does) and store the quantity taken back; the claim is found through the invoice line's own row (`line_id` gives `quantity_line_id`). Rules 2 and 3, `cameBack` and the page then compare claim less issued, not void credits with what is out. That is a migration. Today a credit line has only an amount. Goods sent again are a new slip line, billable once rule 3 is settled.
- **RETURN-PART-2.** "Not sent again" is stored on the return's line, not the order's, so it does not make lines look edited. `left` in `editedLines` must take it off: ordered 12, 7 taken, 2 back with "No", 5 billed: 5 are left, not 7. Its sentence "still bills each line as ordered" is asked only of `kind: 'relation'` buttons, so it stays off here; keep that. Two texts about billed goods that came back ("nothing was credited" and "must be voided") should become one.
- **LOT-SERIAL-2.** Take writes one slip line per number, so this button drafts one bill line per number: 5 drills at 40.00 are five lines "1 EA · Order 1/1", 200.00, all alike. One line per number is right (a claim belongs to one slip line, and a return names its number), but `takenDescription` must add the number, or nobody can tell the lines apart or credit the right one. Lots are rounded one by one: 2.5 and 2.5 at 1.23 are 6.16, not 6.15; the same is true of two slips today. Try an order with hundreds of numbers once.
- **GENERATE-POOL-1.** By reading, the press asks rights, slips and storage before it opens its transaction and uses only its own client inside; the page loads storage first. Add this press and the page's table to its pool-of-one test.
- **BOOKED-STAGES-1.** Its limit reaches Generate charges only. This button takes no `whenStates` from the form or the assistant (the schema has a gate), so it bills in any stage what a slip really took. Say so on the stage form, or offer the gate. A locked stage does not stop the press; it writes nothing on the record.
- **HOURS-TO-BILL-1** is in 257: run both press orders (`time-billing`, `bill-taken-drafts`) after the hand merge.
- **MERGE-RECORDS-1.** `unbilledLines` (`record-merge-owed.ts`) reads `target.lines.amountFieldId`, which a taken button lacks: every such order would count as unfinished for ever (or the typecheck fails). It also calls a line billed when ANY bill names it; 7 of 10 billed is not finished. It needs a term of its own: a taken slip line with goods out and no issued claim.

## Not verified
Nothing ran on PostgreSQL or in a browser; red and restored runs, counts and times are the lane's own. The defect was run on the design side, through the compiler and in `comparedAmounts`; the press is read. The model of defect 2 is my copy of the press's bookkeeping with the packet's real sentence and number functions, not the press itself.
