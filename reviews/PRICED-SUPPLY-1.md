Verdict: REVISE
69b26211c4676044f7afade215165311fe6f159d

Independent review, first round, by reading only. Range: the packet's own commits 49ad9d70b..69b26211c, plus the hand resolutions in the merge 49ad9d70b (lists and `change-title.ts`; both sides kept, nothing lost). Design read: designs/OLD-PRS-1.md, PRICED-SUPPLY-1 slice 1.

The arithmetic is sound: I found no way for a drafted line to store a wrong discounted amount, or for a discount to be taken twice. What is wrong is around it: a refused line can disappear from an invoice while the page says "done", and the approved text promises that a discount is "never missed" on a button that can miss one.

## Blocking defects

**1. A discounted line can drop off its draft invoice, and the page says "done".**
When a press withdraws an old draft line and refuses to draft it again, the withdrawal commits (`packages/postgres-provider/src/docgen-bill.ts`, "N2") and the reason goes only into `capabilityResult.notes`. The Task page reads `result.trust` and `result.readBack` and prints "...: done" (`apps/web/src/surface-composition.ts:5051-5096`); nothing in `apps/web` shows these notes. That gap is older than this packet, but the packet adds two new refusals to it that ordinary edits reach, and one of them replaces a press that used to work.
- Taxed invoice, worked before: an order with priced lines A 20.00 and B 100.00, billed onto one taxed draft (120.00 before tax). Then 10% off is given on B. Issue refuses because the source changed, and the approved text says "then press again". Before this packet the press re-drafted B at 90.00. Now it takes B off the draft, refuses B, commits and says "done". The invoice issues at 20.00 before tax. 90.00 is not billed and nobody was told.
- Priced invoice: a plain order with A 20.00 and B 2 x 50.00, typed Amount 100.00, 10% off. Billed: 20.00 + 90.00. B's price is corrected to 60.00 and the typed Amount is left. Press: B is withdrawn, refused ("quantity and price give 120 before any discount"), the page says "done", and the invoice issues at 20.00.
The record (claim 2: "refused by name") and the preview ("a line that does not is refused") promise the person is told. On a first press that is true (the refusal is thrown). On a second press it is not.
Fix: show the committed answer's notes on the Task result, and do not head a press that drafted nothing with a plain "done". BILL-TAKEN-1's review asks for the same fix (its defect 1): one fix closes both, whichever lands first.
Test: bill two lines, add a discount to one, press again, and find the refusal sentence in the page's HTML; add a control that removes the notes from the page. `priced-supply.test.ts` only refuses on first presses, so it cannot see this.

**2. The approved text says a discount is "never missed", but a listed button can miss it, silently, on every press.**
`packages/customization/src/priced-bill-copies.ts:44-55` leaves out a discount field with no field of the same name, and `pricedBillProblem` (`packages/canonical-model/src/priced-supply.ts`, `gross`/`missing`) requires only the quantity and price to be filled. So the choice IS listed. The file comment ("the binder then refuses a mapping that cannot be priced, so it is never listed") and the record ("no match or two matches means the mapping is not listed") are false for discount fields.
Scenario: the order line has a typed Amount and a column "Discount %"; the invoice line has "Percent off". Customize and the AI drafter list "... copying Quantity, Unit price". Order: 2 x 50.00, Amount 100.00, Discount % 10. Press: the source amount equals the gross, so the check passes and the invoice says 100.00. The customer is charged 10.00 too much and the press says nothing. The same happens when the button names a gross amount of a line whose OTHER amount is priced by rules with differently named fields: there the release itself knows the discount.
The preview does say "Nothing is copied into Percent off, so it stays blank", but directly after "a line that does not is refused, so a discount is never missed or taken twice" (`packages/customization/src/render.ts`, `pricedBillWords`). For a "before discount" amount the check cannot see a discount that was not copied.
Fix, smallest:
- say "never missed" only when the source amount is after its discount, or when every discount field of the document is copied. Otherwise say: "A discount on the order line is not carried over; the line is billed before discount.";
- put the same words in the listed description, so that the form and the AI drafter see them ("Percent off stays blank"). A source with no discount column is a legitimate choice, so do not simply hide the mapping;
- where the source line type has pricing rules of its own and the button names an amount before discount, require its discount fields to be copied, or refuse a line that has one;
- correct the comment and the record.
Test: rename the plain order's column, list the targets, check the description and the preview; press with 10 in that column. No test covers this today: `short_invoice` is pressed only from the priced order, whose amount is already after discount.

## Checked, no defect found
- Which price: the source line's own stored quantity, unit price and discount fields, read in the same transaction and re-checked FOR SHARE at the same revision before commit. Nothing is looked up from a price list or by date, so there is no expired or future price here. A later change makes the draft line stale (line revision), and issue refuses it.
- No price or quantity: refused by name, never zero. Not a number, percent over 100, discount larger than the line, too large a value: refused by name. A blank source amount is skipped, as before.
- Unit and party: quantities copy only within one base unit; a document line that converts units is refused; the customer link is checked as before. The source amount must equal quantity x price, so a price per box times pieces cannot pass unless the order itself says so.
- Currency: price and amount off copy only as amounts in the currency being billed; a plain number is refused in both directions. No currency rule was decided.
- Rounding: the same evaluator as a typed line, once, half to even, from the exact gross. A typed gross may differ only by the direction of a half-cent tie. The other computed cells of the line are stored too, so page, header total and journal read the same stored amounts.
- Twice: an amount already priced cannot be copied as the price while a discount is copied; a source that worked the discount out in its own formula, or by hand, does not agree and is refused.
- Seen before posting: the press asks for confirmation (without amounts) and writes a draft only. The person sees price, discount and amount on the draft, and confirms the total at issue. Editing the drafted line by hand re-prices it, and issue then refuses it because its revision moved. Void and leaving the hold states work as before.
- Who sees it: the copied unit price and discount become readable to anyone who may read the invoice; the owner approves the list of copied fields. I found no per-field read rule in the repository that this could go around. A cost field could be copied only if the owner names it so.
- No migration, grant, permission, role, or new AI exception. The form and the drafter use the same catalog and the same key. No industry word in runtime code.
- Collect now refuses a priced document. This is right: it wrote quantity x price itself.
- Tax on a discount was not decided; it is refused from both sides, as the orchestrator ruled, and stands under "Owner may change".

## Non-blocking notes
1. `lineDerivations` returns an empty list when it finds no create operation for the line type; the press would then bill the source amount without the rules. I found no such release, but it should fail closed: the binder knows the line is priced.
2. Taxed drafts made before this version, from a priced order line with a discount, stay "covered" and still issue with tax on the discounted amount. Only a new press refuses. Say so under "Owner may change".
3. `billDeclarationDigest` does not include the document's pricing rules. After a rule change an open draft keeps the old result and the press says "Nothing new to bill". The amount is what was stored, so nothing silent, but list it.
4. The AI drafter's `billMapping` is limited to 2000 characters, and the key now holds every copy. Very long record names could pass on the screen and be refused for the drafter. It fails loudly; raise the limit or shorten the key.
5. The catalog lists no taxed document and none with a posting role per line (as before), so "priced documents are listed" holds only for plain, untaxed ones.
6. One line that does not agree stops the whole first press. The record's step 3 should say so.
7. "the invoice's own pricing" is said whatever the document is called.

## Controls
All six remove the protection they name and each `original` occurs once. All 133 older mutations on the files this packet changed still occur exactly once; none was re-pointed. Gap: `priced-supply-taxed-discount-refused` switches off the whole test and stops at its first assertion, so nothing guards the second half alone (a discount copied onto a taxed priced document). Nothing guards defects 1 and 2.

## Join notes (into packet/BATCH-253 64b706de5, from an in-memory merge)
- Text conflicts: ci.yml, package.json, run-matrix.sh, reachability-producers.ts, `test/postgres/owner-clicks-rental.test.ts`, and `packages/customization/src/render.ts`.
- `render.ts`: git interleaves two new functions (`existingRecordSentences` of BUILDER-EXISTING-1 and `pricedBillWords`). Keep both whole. Both add sentences to the same Bill preview: read the result once, together with `olderRecordsBillingSentence`.
- Shards: BATCH-253 uses numbers up to 199. Keep its 191 for `owner-clicks-rental`, give `priced-supply.test.ts` a free place, then run regen-shared.
- BUILDER-EXISTING-1 offers billing on record types already in use through the same catalog, so priced invoices now appear there too. Older order lines whose typed amount already has the discount off will be refused; its "older records" sentence should mention that.
- Reader rung: BATCH-253's highest is 119 and BILL-TAKEN-1 (not joined yet) claims 120. Number them in the order they land. If this packet lands first with 121, BILL-TAKEN-1 must not keep 120, or a runtime that lacks it would be allowed to read its release.
- BILL-TAKEN-1: conflicts in `document-generation.ts`, `docgen-bill.ts`, `document-generation-draft.ts`, `projections.ts` and the lists. By meaning:
  - `billProblem` must refuse a priced document for `lines.kind: 'taken'`, and pass only relation lines to `pricedBillProblem`; add a test and a control for that refusal, since that path computes quantity x price itself;
  - `billingTargets(taken = true)` must not add `copy`; the billing key gets both optional parts without one being read as the other;
  - in the press, keep pricing on the relation path, before the zero check, and keep the described-text cell beside `copied` (both sides rewrote `cells`);
  - the rule that skips the line's own calculations in `totals` must not loosen the check on BILL-TAKEN-1's describe field.
- PRICE-FORMS-2: only lists and the rental journey's header line overlap. Its prices are rate plans; billing plans onto priced documents stay refused (`compiler/src/billing.ts`). Keep that refusal.
- TAKE-QUANTITY-1: only lists overlap. It changes how much leaves stock, not the billed amount: this button still bills the whole ordered line.
- OWNER-PURCHASE-2: only lists and `repository-hygiene.test.ts` overlap. It works on supplier bills; this button binds receivables only.
- After joining, run again: `docgen-bill`, `builder-line-billing`, `line-pricing-posting`, `priced-supply`, `billable-sources`, and BATCH-253's builder-existing tests.

## Not verified
Nothing was run: no test, control or page. Defect 1 is read from the press, the issue fence and the Task handler; defect 2 from the catalog and the binder. The lane's counts are its own. No browser test clicks this billing choice (the record says so). The merge was computed in memory, and only `render.ts` was read in detail.
