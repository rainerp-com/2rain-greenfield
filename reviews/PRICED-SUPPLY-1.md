Verdict: ACCEPT
a85fbd36d913ed9600347968cd7d89579700fb53

Independent review, round 4. Range: the four commits after cd2916579 (a4ec90d04, 9fbcf7430, 2a54eb3f6, a85fbd36d; the last only joins two record texts). Ruling: "PRICED-SUPPLY-1, ROUND 3" in ROUND-254.md. Read in the clone. The pure functions, the billing list and the binder were also run with node on a git archive copy; no database, no test suite.

## Blocking defects
None. The one open defect of round 3 is closed at the cause: nothing guesses any more.

## The result decides: every path
| Path | What holds it |
|---|---|
| Bill, first press | `docgen-bill.ts` runs the invoice's own rules, then compares cents with cents (`billedAmountDiffers`), before the zero, negative and tax branches |
| Bill again on an open draft | every line that is new, moved or drafted under another button goes through the same loop; one that differs keeps its old draft line, and issue refuses that invoice. A line nobody touched still equals the amount it was checked against |
| Issue after the draft was changed | issue refuses when the draft line, the order line, the customer or the currency moved since the press (`#suppliedFence`); it never prices again |
| Order line changed while the press runs | all lines are held at the revision that was read, else "Something changed while you were billing" |
| Design written by hand | the check is in the press, not in the form, so it cannot be left out. The binder also refused, when I ran it: two discounts into one field, the same discount off a price that already has it, one part of a price as the amount, the invoice amount written directly, nothing of the price copied |
| Assistant | it drafts through the same builder as the form; it cannot press such a button |
| Collect, billing plans | still refuse an invoice that prices its lines |
| Release made before this version | it could not hold such a button (refused then); a new one needs rung 121, so an older runtime refuses it |
Both amounts are in one currency: the binder ties the billed amount, every copied amount and the invoice to it. A blank order amount is skipped and named; one with more than 2 decimals is refused.

## Amounts worked out (invoice rules: no charge, percent off, amount off)
| Line | Order amount billed | Invoice gives | Outcome |
|---|---|---|---|
| 2 x 50.00, 10 % | 90.00 | 90.00 | billed |
| the same, order keeps only 100.00 | 100.00 | 90.00 | refused |
| the same, order amount 90.01 | 90.01 | 90.00 | refused |
| 2 x 45.00 (already net), 10 % again | 90.00 | 81.00 | refused |
| 2 x 50.00, 7.35 off | 92.65 | 92.65 | billed |
| 2 x 50.00, 10 % and 5.00 off | 85.00 | 85.00 | billed |
| 2 x 50.00, no charge or 100 % | 0.00 | 0.00 | not billed, and named |
| the same, order still says 100.00 | 100.00 | 0.00 | refused |
| 1 x 10.25, 50 % (5.125) | 5.12 | 5.12 | billed |
| 2.375 x 19.99, 12.5 % | 41.54 | 41.54 | billed |
| 3 x 33.33, 33.333 % | 66.66 | 66.66 | billed |
| 0.5 x 10.25, no discount, order without rules | 5.13 | 5.12 | refused (note 1) |
| 0.5 x 10.27, no discount, order without rules | 5.14 | 5.14 | billed |
| 6.00 off a line of 5.00, or 150 % | any | none | refused |

## The owner's choice
- Filled in only when exactly one value fits AND has the same name; the page says why. Two candidates, or one with another name, is an open question. I listed all 14 mappings of the fixture onto the priced invoice: no exception.
- An open question is refused in the shared builder, so also for the AI drafter ("Choose what fills Amount off: Amount off, Buying price, or none."). A field that comes filled in may be left unanswered; the approver still reads the pair.
- The approver reads each pair, each blank with "is not carried over", and which of Amount and Net is billed.

## Taxed documents
Unchanged: a discount on either side is refused, and nothing here picks a tax treatment.

## Who reads names and amounts
The new sentence names more (both figures, the discount's name and value). It goes through the same door as before: only a person who may read the order and its lines gets it, asked when it is written and again when it is shown; anybody else gets the plain sentence. No right is widened.

## Non-blocking notes
1. **An ordinary order without any discount is not fully untouched on a priced invoice.** An Amount calculated without rules rounds half a cent up, the invoice rounds half to even. By my count over prices from 0.01 to 10.00 that refuses 0 % of lines with whole quantities, 4.5 % with one decimal, 12.5 % with quarter hours; one such line stops the whole press. The ruling asked for "to the cent" and the record says it, nobody is billed wrongly, and plain invoices are not affected. But "Correct the line" is no way out for a calculated Amount, and "no discount was copied" is not the reason. Suggested: say "the two round half a cent differently; give the order's amount the same pricing rules, or bill it on an invoice without them". Add a press test for 5.13 / 5.12; none exists.
2. **The announced change: the refusal is true but not clear enough about the way out.** "Correct the line, or the amount or discount this button bills" does not say what an owner must do: keep an amount after discount on the order line and bill that. The form also fills in "Percent off" for an order whose Amount is calculated before discount, a button that can never bill a discounted line. Suggested, when a discount was copied and the result is lower: "If this amount is before the discount, bill an amount after discount instead."
3. "Is another amount and can differ" is said only when one amount is worked out from the other. Two amounts worked out side by side (Amount and Net both from quantity x price) are not mentioned; the discount question still is.
4. Bill onto two invoice types with two buttons bills the same line twice (the new test does it: 90.00 and 100.00). Not from this packet: the key has named the invoice type since X5. Clocked time and taken goods already look across types.

## Tests and controls
- 21 controls, no double names. All 94 entries in the repository that change a file of this round find their text exactly once. The three new and seven re-pointed ones each remove what they name; the kept draft line, the check before instead of after pricing, and the silent default with two candidates are the three the ruling asked for.
- Tests replaced, not weakened: the two for the guess are gone with it; the typed order now types the amount after discount, which is the announced change, and the old pairing is tested as refused. Review a, b, 100 %, three lines of 5.125 with the journal, and the changed amount during a press are tested on PostgreSQL.
- Nothing else changed. BATCH-253 is contained at its tip.

## Missing in the record (another lane is on it)
Status is still STOP. Not recorded for this round: the 21 controls, `billable-sources`, `docgen-raise`, `line-pricing-posting`, `board-held-money`, the browser journey, the unit, compiler, integration and architecture folders, eslint, prettier, `regen-shared --check`, `expected-red validate`. The record-claim names 2a54eb3f6 as head; its paths are complete.

## Join notes
**BILL-TAKEN-1** (20d915fe7 holds round 2, not this one). Conflicts in `ai-draft-kinds.ts`, `document-generation-draft.ts`, `render.ts`, `docgen-bill.ts`.
- MONEY TRAP in `docgen-bill.ts`: this side says `const chosen = cents(line.cells.amount)` and `let amount = chosen`; theirs sets `amount` from `takenCents(unit, price)`. `chosen` must be the taken figure when there is a unit. Taking this side's line as it is would bill the whole order line for a part taken.
- Delete `billedPricing`, `discountsNotCopied`, `blankDiscounts` and the fourth argument of `priceSuppliedLine`. Drop that argument only together with the new comparison; without it nothing checks the amount.
- `pricedBillProblem`, `chosenDiscounts`, `otherAmounts` and `lineDiscounts` are for relation lines only. A priced document stays refused for `taken`. Rungs 121 and 122.
**HOURS-TO-BILL-1** (d57ad402a already holds this tip). Time onto a priced document is refused before `timeProblem`; `pricedBillWords` takes relation lines. Keep both. With BILL-TAKEN-1 keep all three line kinds. Rung 145.
**BILLING-FOLLOWUPS-1** (7d029c2e3). Conflicts only in `ci.yml`, `package.json` and `reachability-producers.ts`: keep producer order. `render.ts` joins by itself. The refusal of a priced invoice in `collectProblem` must survive; their branch does not have it.

## Not verified
No suite, control or PostgreSQL test was run by me; the press, the issue check and the notes were read, not executed.
