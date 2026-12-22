# PRICED-SUPPLY-1 — Bill puts lines onto a document that prices its own lines, and a discount is taken once

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending
Branch `packet/PRICED-SUPPLY-1`; `packet/BATCH-253` 3fe4ec9f6 and `claude/older-controls-254` a970f63e3 merged. Review round 1 (REVISE at 69b26211c) is answered below. Money: Critical. No migration (0242 unused), permission, role or grant. Surface reader rung 121 (provisional: 120 is BILL-TAKEN-1's).

## What existed, what was missing, what this builds
- Existed: pricing rules on any owner-built line (no charge, percent off, amount off, once, half to even: `line-pricing.ts`), and the Bill button (`billProblem`, `docgen-bill.ts`). A priced SOURCE line already billed its discounted amount onto a plain invoice.
- Missing: a priced TARGET was refused (`PRICED_LINES_NOT_SUPPLIED`), so the invoice could not show the discount, and an order with a typed amount could not be discounted when billed.
- Built: the button copies what the price is made of (quantity, unit price, discount fields), and the invoice's own pinned rules price the line, once, by the same evaluator a typed line uses.
- No new change kind: the existing `copy` list of `declareDocumentGeneration`. The Customize billing choice and the AI drafter share one catalog, which now lists priced documents with their copies filled in; no AI exception.
- Works for any owner-built record with lines. Nothing names an industry.

## Claims
1. The invoice line stores, totals and posts the amount after its discount; the discount stays readable on the line. A priced order and an order with typed amounts give the same invoice and journal.
2. A discount the button can see is taken once. The source amount is the check: if it is itself priced it is after discount and must equal the invoice's result; otherwise it is before discount and must equal the invoice's gross (a half-cent tie may have rounded either way). A line that does not agree is refused by name and stops the whole press: nothing is drafted.
3. The binder refuses, in a sentence: a price operand that is not copied; an already discounted amount copied as the price while a discount is copied; one part of a price named as the amount; an amount copied into a plain number or another currency; an invoice line that converts units or computes from its header or dates; an amount before discount when the source line's own rules name a discount that is not copied (both fields named, whatever they are called).
4. A line with a discount is refused on a taxed document, whichever side holds the discount. A line without one is billed and taxed as before.
5. A release with such a button needs rung 121, so an older runtime refuses it instead of billing the gross.
6. Collect writes quantity x price itself. It accepted a priced invoice and would have skipped its rules; it now refuses one with the existing sentence. (Defect found by reading; not reproduced on PostgreSQL.)

7. A press never takes a line off a draft in silence. A line that cannot be billed again stays on its draft; issue refuses that invoice until it is corrected. A removed line, one that left the billable states, one that now comes to 0.00, or one drafted under earlier button rules (issue would not refuse it) goes, and is named.
8. What a press says is on the page after it and stays in its receipt. A press that drafted nothing never reads "done"; one with notes reads "done, with notes".

## Review round 1: what changed
- Defect 1: reproduced red (the line left the draft). Fixed in `docgen-bill.ts`; shown by `apps/web/src/press-notes.ts` on the Task result, the plain record page and the board; the assistant gets the same notes. A refused press now shows its own sentence (BILL-TAKEN-1's 8d0eec183 taken unchanged, so its merge is clean).
- Defect 2: "never missed" is gone. The list and the approved text say which discount stays blank and that it is not carried over; the binder refuses the known case (claim 3); the catalog matches discounts by rule, also under other names.
- Taxed priced document: its own control. Notes 1 (fail closed when a line's rules cannot be read) and 7 (wording) fixed.
- Older behaviour changed by the ruling: `docgen-bill.test.ts` D15b and the tax code case expected the refused line to be withdrawn; they now expect it to stay. D15c (new) keeps "a removal commits beside a refusal"; control `docgen2-withdraw-rolled-back` points there. X5-DOCGEN.md says so. Collect now names a line it takes off and does not draft again.

## Owner may change (rulings taken by the orchestrator)
- **Tax on a discount is yours to decide.** Until then a discounted line on a taxed bill is refused: "has a discount, and how tax applies to a discount is not decided yet". This also stops something that worked before: a priced order line with a discount, billed onto a taxed plain invoice, was taxed on the discounted amount. Taxed drafts made before this version still issue as they were drafted; only a new press refuses.

## Decisions
- A no-charge or 100% off line comes to 0.00 and is skipped and named, as Bill already does for zero (N6); it does not appear on the invoice.
- The invoice line must have exactly one priced value, its amount. A discount field that is not copied stays blank; the preview says so.
- The catalog matches discount fields by rule and other fields by equal name; no match or two matches means the mapping is not listed.

## Joining BILL-TAKEN-1
- `billProblem` must return `PRICED_LINES_NOT_SUPPLIED` for a priced line type when `bill.lines.kind === 'taken'`, and pass `pricedBillProblem` relation lines only. Keep the pricing block on the relation path, before the zero check.
- Use `pressNotes` for the page: put sentences in `outcome.notes`, nothing else is needed. Keep `stale`/`kept` for its rows. Its rung comes after 121.

## Follow-ups (not built)
A Task of several steps finished after a restart does not repeat the notes of a step done before it (a Bill button is one step); a changed pricing rule does not make an open draft stale (the digest leaves it out); the drafter's 2000-character limit on `billMapping` fails loudly for very long mappings; a before-discount amount billed onto a document WITHOUT pricing rules is not warned about; no taxed document in the catalog. Billing plans onto priced documents (still refused); added charges, progress schedule, retainage; tax on a discount; pricing on taken and collected lines; a no-charge line shown at 0.00; other text (item name) copied by the catalog's choice.

## Controls, 14/14 red and restored in the sandbox (`test/evidence/PRICED-SUPPLY-1.expected-red.json`)
Older: `priced-supply-bills-discounted-amount`, `-amounts-must-agree`, `-discounted-gross-refused`, `-taxed-discount-refused`, `-collect-refused`, `-reader-rung`. New: `-taxed-copied-discount-refused`, `-refused-line-kept`, `-unfenced-line-goes`, `-page-shows-notes`, `-nothing-drafted-not-done`, `-known-discount-copied`, `-blank-listed`, `-blank-approved`.
In X5-DOCGEN-2, re-pointed and red and restored: `docgen2-withdraw-rolled-back`, `docgen2-header-fence-skipped`, `docgen2-header-tax-unfenced`.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- Clean: typecheck; eslint and prettier on touched files; `regen-shared --check`; `expected-red validate` (5094 entries).
- PostgreSQL, 0 failed: `priced-supply` 2/2 (120 s, peak 192 MB of data directory), `docgen-bill` 21/21, `billable-sources` 10/10, `docgen-raise` 27/27, `builder-line-billing` 4/4, `line-pricing-posting` 2/2, `board-held-money` 1/1, `owner-clicks-repair` 1/1 (a browser clicks Bill lines).
- Unit folder 3487/3487. `surface-data-binding` 172/172. Compiler and the other integration files: 543/543, two of them (the compile time budget) rerun alone on an idle machine.
- Architecture folder: 398 of 404. The six failures are the ones recorded before this round, which need real Docker or a lease this sandbox cannot record: one case in `repository-hygiene`, two in `test-lock-observability`, three in `dependency-boundaries`.

## Not verified
Full CI. No browser clicks the priced billing choice; the notes were read in the HTML of the Task page the handler returns. The notes on the plain record page and the board have no page test, and the assistant's copy has a unit test only. The four files of `claude/older-controls-254` were not run again.

## Test it yourself
1. In Customize, build an order and an invoice whose lines have Quantity, Unit price, Percent off, Amount off, No charge and Amount, and price both Amounts (`test/helpers/priced-supply-fixture.ts` has the exact changes).
2. Add a Bill button and choose the mapping that ends "copying Quantity, Unit price, Percent off, Amount off, No charge". Read the preview, approve, go live.
3. On an order enter 2 x 50.00 at 10% off and press Bill: the invoice line says 10 and 90.00. Change the order line's price only and press again: the page names the line and why, and the invoice keeps it. Correct the order, press, then issue.
4. Or watch it (1 minute): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/priced-supply.test.ts`

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PRICED-SUPPLY-1","base":"3fe4ec9f67bd691e4c1b9cc4082b1868d4e404ed","head":"50b67e0224f62d079129fbfada296e30abfe9a84","changedPaths":[".github/workflows/ci.yml","apps/web/src/component-registry.ts","apps/web/src/press-notes.ts","apps/web/src/surface-composition.ts","apps/web/src/surface-runtime.ts","docs/design-notes/X5-DOCGEN.md","package.json","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/priced-supply.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/document-generation-draft.ts","packages/customization/src/priced-bill-copies.ts","packages/customization/src/render.ts","packages/operations-agent/src/session.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/docgen-collect.ts","packages/postgres-provider/src/open-item-capability-executor.ts","test/architecture/repository-hygiene.test.ts","test/architecture/surface-grammar-conformance.test.ts","test/evidence/G15-PRICE-DATES.expected-red.json","test/evidence/LINKED-STEP-S2.expected-red.json","test/evidence/ONBOARDING-IMPORT-1-s1.expected-red.json","test/evidence/PRICED-SUPPLY-1.expected-red.json","test/evidence/REPORTS-1-s1.expected-red.json","test/evidence/STORAGE-DEADLOCK-1.expected-red.json","test/evidence/UI-CUSTOM-1-s1.expected-red.json","test/evidence/UI-GAPS-1.expected-red.json","test/evidence/X5-DOCGEN-2.expected-red.json","test/helpers/priced-supply-fixture.ts","test/helpers/reachability-producers.ts","test/integration/surface-data-binding.test.ts","test/postgres/billable-sources.test.ts","test/postgres/customer-price-form.test.ts","test/postgres/docgen-bill.test.ts","test/postgres/price-lists.test.ts","test/postgres/priced-supply.test.ts","test/postgres/rate-price-form.test.ts","test/postgres/record-import.test.ts","test/postgres/tasks-refused.test.ts","test/unit/priced-supply.test.ts","test/unit/task-refusal-certainty.test.ts"],"symbols":[{"path":"packages/canonical-model/src/priced-supply.ts","name":"priceSuppliedLine"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"pricedBillProblem"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"takesDiscount"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"DOCGEN_PRICED_SURFACE_READER"},{"path":"packages/customization/src/priced-bill-copies.ts","name":"pricedBillCopies"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"discountsNotCopied"},{"path":"packages/customization/src/priced-bill-copies.ts","name":"blankDiscounts"},{"path":"apps/web/src/press-notes.ts","name":"pressNotes"}]}
```
