Verdict: REVISE
cd291657910920f54ddb33a51f15bb93c94ac555

Independent review, round 3, by reading only. Range: the five commits after f4e3aa9ac (7b5ecc0b4, 156c01cee, ee1f3dc0e, cd9a0a0e0, cd2916579). Ruling: "PRICED-SUPPLY-1, ROUND 2" in ROUND-254.md.

Defect 2 of round 2 (names in notes) is closed. Defect 1 is closed for the example in the ruling, and one function now decides for all four places. But the test inside that function, "computed from the same quantity and price", is too narrow on one side and not enough on the other. I proposed that wording myself in round 2; it does not hold for two ordinary designs.

## Blocking defect

**1. `billedPricing` (`packages/canonical-model/src/priced-supply.ts`) still picks the wrong discount in two designs. One is new in this round.**

**a. A real discount on the billed amount is no longer seen: the customer is overcharged. New; f4e3aa9ac refused or copied it.**
The function compares the ENTERED fields behind the priced value with those behind the copied quantity and price. When the order's Amount is typed, a value priced from Amount has only {Amount} behind it, never {Quantity, Unit price}.
Design (supported: `line-pricing.ts` calls the gross "a list amount, or quantity x unit price", and `line-pricing.test.ts` prices a single field): order line with Quantity, Unit price, typed Amount, "Rebate percent", and Net = Amount less Rebate percent. The invoice prices Quantity x Unit price with "Percent off".
Line: 2 x 50.00, Amount 100.00, Rebate 10, Net 90.00.
- Bill by Amount: the rule is not counted, so the binder accepts the button without the rebate. The press agrees at 100.00 and posts 100.00. The order itself says 90.00. This breaks the round-1 ruling: a discount the release knows must be copied or refused, "also for columns with different names". At f4e3aa9ac the rebate was copied, or its absence refused. The list and the approved text do warn ("a discount on the line is not carried over"), but the press says only "done".
- Bill by Net: the list no longer copies the rebate either. The button is still listed, and every discounted line is refused ("is 90 after its discount, but ... gives 100"). At f4e3aa9ac this button billed 90.00. So no listed button can bill this line right.

**b. A supplier's discount taken off the SAME price still reaches the customer.**
Design: Cost = Quantity x Unit price less "Buying discount" (we buy at a discount off the list price; common in distribution). Amount = Quantity x Unit price. The customer has their own plain "Percent off" on the line.
Line: 2 x 50.00, Buying discount 40, Percent off 5.
- Cost and Amount have the same entered fields, so the supplier's rule counts. In the list the rule still wins over the equal name (`byRule.get(to) ?? from`). The invoice posts 60.00 instead of 95.00 and shows our 40%.
- The binder refuses the right pair ("Percent off" into "Percent off") because it demands Buying discount there.
The approved text names the wrong pair, but the list composed it and offers no other. The new `both_order` test passes only because its Cost uses another price field.

Fix, small, in the one function and its two users:
- a rule also counts when the value it prices is worked out from the billed amount itself (the named field stands behind it). For an amount that is already after discount, the rules behind it always count, as at f4e3aa9ac;
- in the list, a source column with the same name as the document's discount is used before a rule with another name;
- the binder refuses only when the document's matching discount field is left BLANK. When the button fills it from another column, that is the owner's answer, and the approved text names the pair.
What stays: a Cost off the same price with no customer discount column looks exactly like a customer's Net. No rule can tell them apart. Keep today's behaviour (the pair is copied and named) and put it under "Owner may change"; the way out is a "Percent off" column of the customer's own on the order line.
Tests: design a (the rebate is copied by the list; a button by Amount without it is refused; Net bills 90.00) and design b (95.00, never 60.00; the right pair is accepted). One control each. The ruling asked for a control in both directions; only `-known-discount-copied` guards this one, and its fixture (Net from Quantity x Unit price) cannot see a.

## Defect 1: what is closed
- One function decides for the list, the AI drafter (same catalog), `discountsNotCopied` and so the binder's sentence. The press takes the approved copies.
- The ruling's example: Percent off stays blank and is said to, the right button is accepted, the invoice stores and the journal posts 100.00 (PostgreSQL test).

## Defect 2: closed
- **When written:** every sentence that names a line, record, person or amount carries a plain version and the record types it is about. Read rights are asked before the transaction, with the same policy question an ordinary read uses, in the pressed record's company. No answer counts as no. This covers refusals, notes and the stored receipt, in Bill and in Collect. A draft of another invoice type is named only to a reader of that type too. The rate-lookup and price refusals of Collect go through the same door.
- **When shown again:** a repeat asks again before it returns the stored result, so the record page and board get filtered words. The Task page asks once more for all its steps. A Task without a company asks with none, which can only hide more.
- **Another person:** a receipt is returned only to the person who pressed (the key is bound to the principal). I found no page that shows stored results; the one other reader is a workflow reading its own automation's receipts, and a workflow cannot confirm these buttons.
- **Assistant:** my round-2 claim was wrong. It cannot plan an owner-built Bill or Collect button at all; the test now holds that, and the record says what to do when it opens.
- **Old receipts:** stored bytes are not touched. A note without `noteReads` is shown to a reader of the types and replaced by a neutral sentence for anybody else.

## Non-blocking notes
1. The record is not finished for this round: the controls line still says 14/14, "Gates" still holds the round-1 counts, and the record-claim names head 50b67e022 and lacks `packages/runtime/src/press-notes.ts`. There is no evidence in it that the new test, the new controls or any suite ran.
2. "Never bill when a line's rules cannot be read" now also covers the source line. A live release whose order line type has no create operation would stop billing, loudly; I found none.
3. Raise's own notes ("Raised PO-12.") carry no read types. They name a record the presser has just made; fine, but new sentences there must not name anything else.
4. Round-2 notes 2, 3, 4 and 6 are fixed. Note 1 belongs to BILL-TAKEN-1; 5 and 7 are listed as follow-ups.

## Controls
Six touched, all genuine: four new (`-other-amounts-discount`, `-note-asks-reader`, `-stored-note-asks-again`, `-collect-note-asks-reader`) each remove one protection and meet a named assertion; two follow their lines (`-refused-line-kept`, `-page-shows-notes`) with the same meaning. All 65 entries, old and new, that mutate an application file of this round still find their text exactly once. The reader test really removes the grant and checks the refusal, the note, the receipt, the repeat and the page, and that a reader still gets the name.

## What BILL-TAKEN-1 must take over
- Sentences are now `PressSentence` (text, plain, about). Build them with `ofLine` / `ofRecord` / `cannotBill`; a bare string no longer fits `notes` or `refusals`. Store with `storedPressNotes(sayFor(...))`, throw with `refuseWith` (it applies the 600-character limit and the reader check).
- Add the slip type and the slip line type to `told`, and to the `about` of each sentence that names a slip, a slip quantity or an item. `requireSlipRead` can stay as the gate, but it runs before the press only: a repeated press needs `readablePressNotes`, already at the end of `executeBill`.
- Put its own warnings (goods came back, does not come from stock, still taken) into the refusal when nothing is drafted: "Nothing new to bill" still drops `notes`.
- `moved` still compares `sources[0]` only; compare every source of a taken row, as issue does. A kept row keeps its claim on the slip quantity: count it, never draft beside it. A row whose line was removed by hand from a live draft now has its own sentence (`onDraft`); keep that branch.
- Shorten names with `briefName`. `billProblem` refuses a priced document for `taken`; pass only relation lines to `pricedBillProblem`, `billedPricing` and the copies. Rung after 121.
- It may merge this tip now: the open defect touches only `priced-supply.ts`, `priced-bill-copies.ts` and their tests, not the press or the notes.

## Not verified
Nothing was run. Both designs of defect 1 are traced by reading the function, the catalog, the binder and the evaluator; neither was compiled. Whether the round-2 gates were run is not in the record.
