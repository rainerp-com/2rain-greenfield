# PRICED-SUPPLY-1 — Bill puts lines onto a document that prices its own lines, and a discount is taken once

Status: STOP (round 3 gates and controls are still running in the lane)
CI tier: pending
Branch `packet/PRICED-SUPPLY-1`; `packet/BATCH-253` 3fe4ec9f6 and `claude/older-controls-254` a970f63e3 merged. Review rounds 1 (69b26211c), 2 (f4e3aa9ac) and 3 (cd2916579), all REVISE, are answered below. Money: Critical. No migration (0242 unused), permission, role or grant. Surface reader rung 121 (provisional: 120 is BILL-TAKEN-1's).

## What existed, what was missing, what this builds
- Existed: pricing rules on any owner-built line (no charge, percent off, amount off, once, half to even: `line-pricing.ts`), and the Bill button (`billProblem`, `docgen-bill.ts`). A priced SOURCE line already billed its discounted amount onto a plain invoice.
- Missing: a priced TARGET was refused (`PRICED_LINES_NOT_SUPPLIED`), so the invoice could not show the discount, and an order with a typed amount could not be discounted when billed.
- Built: the button copies what the price is made of (quantity, unit price, discount fields), and the invoice's own pinned rules price the line, once, by the same evaluator a typed line uses.
- No new change kind: the existing `copy` list of `declareDocumentGeneration`. The Customize billing choice and the AI drafter share one catalog, which now lists priced documents and asks which discount they take; no AI exception.
- Works for any owner-built record with lines. Nothing names an industry.

## Claims
1. The result decides. After the invoice's own pricing rules have worked out a line, its amount must equal, to the cent, the amount of the source line that the button bills. If not, the line is not billed; the sentence names both figures and the discount copied or missing (to a person who may read them), and the press drafts nothing. This holds for every design, listed or written by hand, and for a line drafted again. The currency is the same by the binder. An amount changed while the press runs is refused: "Something changed while you were billing".
2. The owner chooses. For each discount field of the invoice the form asks which value of the lines fills it, each by its own name, or none. Only a single candidate of the same name comes filled in, and the page says so. The pair is named in the author's preview and the approver's text; the AI drafter uses the same function, and an open question is refused, not guessed. Of an amount and another worked out from it (Amount and Net), the list and the approved text say which is billed and that the other can differ.
3. The binder refuses, in a sentence: a quantity or price that is not copied; a price that already has the SAME discount taken off; one part of a price named as the amount; an amount copied into a plain number or another currency; an invoice line that converts units or computes from its header or dates. It no longer judges which discount is right.
4. A line with a discount is refused on a taxed document, whichever side holds the discount. A line without one is billed and taxed as before.
5. A release with such a button needs rung 121, so an older runtime refuses it instead of billing the gross.
6. Collect writes quantity x price itself. It accepted a priced invoice and would have skipped its rules; it now refuses one with the existing sentence. (Defect found by reading; not reproduced on PostgreSQL.)

7. A press never takes a line off a draft in silence. A line that cannot be billed again stays on its draft; issue refuses that invoice until it is corrected. A removed line, one that left the billable states, one that now comes to 0.00, or one drafted under earlier button rules (issue would not refuse it) goes, and is named.
8. What a press says is on the page after it and stays in its receipt. A press that drafted nothing never reads "done"; one with notes reads "done, with notes".

9. A press names a line, a record, a person or an amount only to somebody who may read that record type; anybody else reads the same outcome without them.

## Review round 3: what changed
- The guess (`billedPricing`, `discountsNotCopied`) is gone; claims 1 and 2 replace it (`billedAmountDiffers`, `discountChoices`). Review a: Net bills 90.00 with the rebate; Amount bills 100.00 when the owner chose Amount. Review b: 95.00 with the customer's 5 %, and the supplier's 40 % is refused (60.00 for 95.00).
- **Changed for an owner:** an order that keeps only the amount BEFORE its discount can no longer be billed with that discount copied (100.00 on the order, 90.00 on the invoice: refused). Rounds 1 and 2 billed it. The way out is an amount after discount on the order line (Net), and billing that. Half a cent counts too: 5.125 kept as 5.13 on an order without rules is 5.12 on the invoice, and is refused.

## Review rounds 1 and 2: what still stands
- A refused line stays on its draft; the page shows a press's notes (`apps/web/src/press-notes.ts`); "never missed" is gone. `docgen-bill.test.ts` D15b and the tax code case expect the refused line to stay; D15c keeps "a removal commits beside a refusal".
- Bill and Collect ask what the person may read when a sentence is written and again when a stored result is returned (`packages/runtime/src/press-notes.ts`). The assistant cannot press an owner-built Bill or Collect button; whoever opens that must call `readablePressNotes` when a plan is repeated.

## Owner may change (rulings taken by the orchestrator)
- **Tax on a discount is yours to decide.** Until then a discounted line on a taxed bill is refused: "has a discount, and how tax applies to a discount is not decided yet". This also stops something that worked before: a priced order line with a discount, billed onto a taxed plain invoice, was taxed on the discounted amount. Taxed drafts made before this version still issue as they were drafted; only a new press refuses.
- **A cost off the same price when the customer has no discount column.** Our supplier's discount is then the only candidate for the invoice's discount field. It is never filled in by itself (other name), but the owner can choose it; the press then refuses the line unless the amount billed really is that figure.

## Decisions
- A no-charge or 100% off line whose own amount is also 0.00 is skipped and named, as Bill already does for zero (N6); it does not appear on the invoice.
- The invoice line must have exactly one priced value, its amount. A discount field that is not filled stays blank; the preview says so.
- Candidates are every value of the line of the right kind that is not its quantity, price or billed amount (calculated ones only by name or as a discount of the line's own rules). More questions, no hidden ones: an order with a second money column is asked about it for Amount off.
- The names in a refusal come from the field's ID, so a column renamed later keeps its first name there.

## Joining BILL-TAKEN-1
- `billProblem` must return `PRICED_LINES_NOT_SUPPLIED` for a priced line type when `bill.lines.kind === 'taken'`, and pass `pricedBillProblem` relation lines only. Keep the pricing block on the relation path, before the zero check.
- Notes are `PressSentence`s now (text, plain words, record types it is about): push to `notes`/`refusals` with `ofLine`, add the slip type to `told`; `storedPressNotes` stores them. Keep `stale`/`kept` for its rows. Its rung comes after 121.
- `priceSuppliedLine` no longer takes the source amount; compare its result with `billedAmountDiffers`, for a part taken against the order's price for exactly that quantity. The binder no longer calls `discountsNotCopied`.

## Follow-ups (not built)
A Bill step that is not a Task's first still shows the general refusal text; a Task of several steps finished after a restart does not repeat the notes of a step done before it (a Bill button is one step); a changed pricing rule does not make an open draft stale (the digest leaves it out); the drafter's 2000-character limit on `billMapping` fails loudly for very long mappings; no taxed document in the catalog. Billing plans onto priced documents (still refused); added charges, progress schedule, retainage; tax on a discount; pricing on taken and collected lines; a no-charge line shown at 0.00; other text (item name) copied by the catalog's choice.

## Controls, 21, round 3 runs in progress (`test/evidence/PRICED-SUPPLY-1.expected-red.json`)
New: `priced-supply-checked-after-pricing`, `-pair-approved`, `-billed-of-two-said`. Re-pointed to the new rules: `-bills-discounted-amount`, `-amounts-must-agree` (the equality check removed), `-discounted-gross-refused`, `-known-discount-copied` (an open question is never answered for the owner), `-other-amounts-discount` (a silent default with two candidates), `-blank-listed`, `-blank-approved`. Unchanged: `-taxed-discount-refused`, `-collect-refused`, `-reader-rung`, `-taxed-copied-discount-refused`, `-refused-line-kept`, `-unfenced-line-goes`, `-page-shows-notes`, `-nothing-drafted-not-done`, `-note-asks-reader`, `-stored-note-asks-again`, `-collect-note-asks-reader`.
In X5-DOCGEN-2, re-pointed in round 1 and run then: `docgen2-withdraw-rolled-back`, `docgen2-header-fence-skipped`, `docgen2-header-tax-unfenced`.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
Round 3 in progress. So far, 0 failed: typecheck; `priced-supply` 4/4; `docgen-bill` 21/21; `builder-line-billing` 4/4; `test/unit/priced-supply.test.ts` 19/19.

## Not verified
Full CI. No browser clicks the priced billing choice; the question page is tested as HTML, form in and draft out. The notes were read in the HTML of the Task page the handler returns. The notes on the plain record page and the board have no page test, and the assistant cannot press these buttons (its helper has a unit test only). The four files of `claude/older-controls-254` were not run again.

## Test it yourself
1. In Customize, build an order and an invoice whose lines have Quantity, Unit price, Percent off, Amount off, No charge and Amount, and price both Amounts (`test/helpers/priced-supply-fixture.ts` has the exact changes).
2. Add a Bill button, choose the mapping from that order's Amount, and answer which discount fills each field. Read the preview, approve, go live.
3. On an order enter 2 x 50.00 at 10% off and press Bill: the invoice line says 10 and 90.00. Change the order line's price only and press again: the page names the line and why, and the invoice keeps it. Correct the order, press, then issue.
4. Or watch it (2 minutes): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/priced-supply.test.ts`

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PRICED-SUPPLY-1","base":"3fe4ec9f67bd691e4c1b9cc4082b1868d4e404ed","head":"2a54eb3f69fa1867103a8f7e8f02f379bcc37a3f","changedPaths":[".github/workflows/ci.yml","apps/web/src/component-registry.ts","apps/web/src/customize-screen.ts","apps/web/src/plain-refusals.ts","apps/web/src/press-notes.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","docs/design-notes/X5-DOCGEN.md","package.json","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/priced-supply.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/document-generation-draft.ts","packages/customization/src/priced-bill-copies.ts","packages/customization/src/render.ts","packages/operations-agent/src/session.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/docgen-collect.ts","packages/postgres-provider/src/open-item-capability-executor.ts","packages/runtime/src/press-notes.ts","test/architecture/repository-hygiene.test.ts","test/architecture/surface-grammar-conformance.test.ts","test/evidence/G15-PRICE-DATES.expected-red.json","test/evidence/LINKED-STEP-S2.expected-red.json","test/evidence/ONBOARDING-IMPORT-1-s1.expected-red.json","test/evidence/PRICED-SUPPLY-1.expected-red.json","test/evidence/REPORTS-1-s1.expected-red.json","test/evidence/STORAGE-DEADLOCK-1.expected-red.json","test/evidence/UI-CUSTOM-1-s1.expected-red.json","test/evidence/UI-GAPS-1.expected-red.json","test/evidence/X5-DOCGEN-2.expected-red.json","test/helpers/priced-supply-fixture.ts","test/helpers/reachability-producers.ts","test/integration/surface-data-binding.test.ts","test/postgres/billable-sources.test.ts","test/postgres/customer-price-form.test.ts","test/postgres/docgen-bill.test.ts","test/postgres/price-lists.test.ts","test/postgres/priced-supply.test.ts","test/postgres/rate-price-form.test.ts","test/postgres/record-import.test.ts","test/postgres/tasks-refused.test.ts","test/unit/priced-supply.test.ts","test/unit/task-refusal-certainty.test.ts"],"symbols":[{"path":"packages/canonical-model/src/priced-supply.ts","name":"priceSuppliedLine"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"pricedBillProblem"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"takesDiscount"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"DOCGEN_PRICED_SURFACE_READER"},{"path":"packages/customization/src/priced-bill-copies.ts","name":"pricedBillCopies"},{"path":"apps/web/src/press-notes.ts","name":"pressNotes"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"billedAmountDiffers"},{"path":"packages/customization/src/priced-bill-copies.ts","name":"discountChoices"},{"path":"packages/customization/src/priced-bill-copies.ts","name":"chosenDiscounts"},{"path":"packages/customization/src/priced-bill-copies.ts","name":"otherAmounts"},{"path":"packages/customization/src/document-generation-draft.ts","name":"openDiscounts"},{"path":"packages/runtime/src/press-notes.ts","name":"readablePressNotes"}]}
```
