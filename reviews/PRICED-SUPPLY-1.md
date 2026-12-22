Verdict: ACCEPT
9c40a591b8dd4f6b793adeacba870aede719a04d

Independent review, round 5: the packet's own commits after a85fbd36d (fc1b47135, 11e491e12 and three record commits; only the record changes after 11e491e12). Asked for: the two wordings, (i) and (ii), in ROUND-254.md. Read in the clone; the sentence functions, the billing list and the 600-character limit were also run with node on a git archive copy. No database, no suite.

## Blocking defects
None.

## The two sentences, as they now read
1. **Amount before its discount** (order 100.00, 10 % copied): "... gives 90.00 with “Percent off” 10 copied; it was not billed. If this is the amount before the discount, bill an amount after the discount, such as Net. Otherwise change the line, or the amount or discount this button bills." True (it says "if") and clear.
   The form says it beside the billed amount: "Amount is the amount before Percent off: a line is not billed when such a discount is copied. To bill after the discount, choose an amount after the discount, such as Net." Only when the design shows it; a typed amount alone says nothing, which is right.
2. **Half a cent, no discount** (order 5.13, invoice 5.12): "... it was not billed. Bill this line on a document that does not price its lines, or change its quantity or price." Both figures are named, and "Correct the line" is gone for every calculated amount.
The approver's text is unchanged. It says the two amounts must be equal to the cent, names each pair, and does not say that the amount is before the discount. The ruling asked for the press and the form only.

## Did anything but words change
No. `billedAmountDiffers` still returns nothing exactly when the two cents are equal; its new argument picks only the sentence. No amount, rounding, right, stored line, button, mapping key or migration changed. The sentence goes through the same reader check.

## Tests and controls
- The press test is real: Quantity x Unit price calculated without rules on PostgreSQL, 0.5 x 10.25. It is refused naming 5.13 and 5.12 with the way out, and never "Correct the line". The same order at 2 x 10.25 bills 20.50, and with 10 % copied it is told to bill an amount after the discount.
- The rest of that test is only indented differently. The unit tests check the form's sentence both ways, said and not said.
- 21 controls. One follows its changed line with the same meaning. All 21 entries on the four changed code files find their text once. No test is weakened.

## The record
Complete and exact in Status, controls (21/21, run again at 11e491e12), gate counts and claimed paths; it says openly that the whole unit, integration and architecture folders were not run again after the wordings. One gate is missing: the production build that ROUND-254.md asks of every lane from 19:57Z (`tsc --project tsconfig.build.json`). The batch must run it.

## Non-blocking notes
1. With very long names the reason is lost again. When a line stays on its draft and its name plus the record's name come to more than about 95 characters (each is cut at 60), the page shows only "1 more like this." and "... stays on its open invoice". The longer sentence caused this: it did not happen at a85fbd36d with one discount. It is still refused aloud. Fix when convenient: in `oneSentenceEach`, shorten the names before dropping the only reason.
2. An order with our own Cost and a CALCULATED Amount: the form says "Amount is the amount before Percent off, Buying discount ... choose an amount after the discount". For the supplier's discount that amount is Cost. The owner still has to choose Cost by name, and the approver reads it. Better: leave out a discount that belongs to another amount of the line.
3. From round 4, still true: two amounts worked out side by side are not mentioned; two buttons onto two invoice types bill the same line twice (older than this packet).

## Join notes, brought up to date
- **BILL-TAKEN-1** (now 2e368b836) already holds both wordings (11e491e12); only the record is newer here, and it joins without a conflict. **The money trap is closed there:** `chosen` is the taken figure for a part taken, and the comparison came along with it. Keep its `billedFieldId` in the new argument, not `bill.lines.amountFieldId`.
- **HOURS-TO-BILL-1** (now ed0178408): the same, both wordings are in it and it joins without a conflict. Time onto a priced document stays refused. With BILL-TAKEN-1 keep all three line kinds; rungs 121, 122 and 145.
- **BILLING-FOLLOWUPS-1** (now 582aa305a): as before, `ci.yml`, `package.json` and `reachability-producers.ts` conflict: keep producer order. The refusal of a priced invoice in `collectProblem` must survive; their branch does not have it.
- In the first two joined trees every control on the billing files still finds its text once.

# From round 4 (a85fbd36d), unchanged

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

## Not verified
No suite, control, PostgreSQL test or production build was run by me; the press, the issue check and the notes were read, not executed. The joined trees were made in memory and searched, not compiled.
