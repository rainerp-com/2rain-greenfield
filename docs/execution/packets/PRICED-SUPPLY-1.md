# PRICED-SUPPLY-1 — Bill puts lines onto a document that prices its own lines, and a discount is taken once

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending
Branch `packet/PRICED-SUPPLY-1` from `packet/BATCH-251L` b242149d0 with `packet/RENTAL-FORMS-1` merged. Money: Critical. No migration, permission, role or grant. Surface reader rung 121 (provisional: 120 is BILL-TAKEN-1's).

## What existed, what was missing, what this builds
- Existed: pricing rules on any owner-built line (no charge, percent off, amount off, once, half to even: `line-pricing.ts`), and the Bill button (`billProblem`, `docgen-bill.ts`). A priced SOURCE line already billed its discounted amount onto a plain invoice.
- Missing: a priced TARGET was refused (`PRICED_LINES_NOT_SUPPLIED`), so the invoice could not show the discount, and an order with a typed amount could not be discounted when billed.
- Built: the button copies what the price is made of (quantity, unit price, discount fields), and the invoice's own pinned rules price the line, once, by the same evaluator a typed line uses.
- No new change kind: the existing `copy` list of `declareDocumentGeneration`. The Customize billing choice and the AI drafter share one catalog, which now lists priced documents with their copies filled in; no AI exception.
- Works for any owner-built record with lines. Nothing names an industry.

## Claims
1. The invoice line stores, totals and posts the amount after its discount; the discount stays readable on the line. A priced order and an order with typed amounts give the same invoice and journal.
2. A discount is never missed or taken twice. The source amount is the check: if it is itself priced it is after discount and must equal the invoice's result; otherwise it is before discount and must equal the invoice's gross (a half-cent tie may have rounded either way). A line that does not agree is refused by name and nothing is drafted.
3. The binder refuses, in a sentence: a price operand that is not copied; an already discounted amount copied as the price while a discount is copied; one part of a price named as the amount; an amount copied into a plain number or another currency; an invoice line that converts units or computes from its header or dates.
4. A line with a discount is refused on a taxed document, whichever side holds the discount. A line without one is billed and taxed as before.
5. A release with such a button needs rung 121, so an older runtime refuses it instead of billing the gross.
6. Collect writes quantity x price itself. It accepted a priced invoice and would have skipped its rules; it now refuses one with the existing sentence. (Defect found by reading; not reproduced on PostgreSQL.)

## Owner may change (rulings taken by the orchestrator)
- **Tax on a discount is yours to decide.** Until then a discounted line on a taxed bill is refused: "has a discount, and how tax applies to a discount is not decided yet". This also stops something that worked before: a priced order line with a discount, billed onto a taxed plain invoice, was taxed on the discounted amount.

## Decisions
- A no-charge or 100% off line comes to 0.00 and is skipped and named, as Bill already does for zero (N6); it does not appear on the invoice.
- The invoice line must have exactly one priced value, its amount. A discount field that is not copied stays blank; the preview says so.
- The catalog matches discount fields by rule and other fields by equal name; no match or two matches means the mapping is not listed.

## Joining BILL-TAKEN-1 (it edits the same files)
- `lines.kind: 'taken'` computes quantity x price itself, so `billProblem` must refuse a priced document for it: return `PRICED_LINES_NOT_SUPPLIED` when the line type is priced and `bill.lines.kind === 'taken'`. Then pass `pricedBillProblem` relation lines only (`amountFieldId` does not exist on taken lines, so typecheck stops a careless join).
- `docgen-bill.ts`: keep the pricing block on the relation path, before the zero check.
- Kept small in files others own: `docgen-bill.ts`, `document-generation.ts`, a comment in `open-item-capability-executor.ts`.

## Follow-ups (not built)
Billing plans onto priced documents (still refused); added charges, progress schedule, retainage; tax on a discount; pricing on taken and collected lines; a no-charge line shown at 0.00; other text (item name) copied by the catalog's choice.

## Controls (`test/evidence/PRICED-SUPPLY-1.expected-red.json`), 6/6 red and restored in the sandbox at 8d4fd29e6
`priced-supply-bills-discounted-amount`, `priced-supply-amounts-must-agree`, `priced-supply-discounted-gross-refused`, `priced-supply-taxed-discount-refused`, `priced-supply-collect-refused`, `priced-supply-reader-rung`.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
- Clean: typecheck; eslint and prettier on touched files; `regen-shared --check`; `expected-red validate` (4902 entries).
- PostgreSQL, 0 failed: `priced-supply` 1/1 (new, about 60 s, 174 MB peak), `line-pricing-posting` 2/2, `docgen-bill` 20/20, `builder-line-billing` 4/4, `billable-sources` 10/10.
- Unit folder: 3350 of 3351 (`priced-supply` 9/9 is new). The one failure, "the tree is packed", came from the join: BATCH-251L and RENTAL-FORMS-1 both put a file on shard 186 (710 s against 480). Fixed by moving `owner-clicks-rental` to 189 and this packet's file to 190; that file then passes 14/14. BATCH-252 has it on 191: take BATCH-252's numbers.
- Three integration and compiler files that read Bill or the surface manifest: 70/70.
- Architecture folder, file by file: all pass but six cases that need real Docker or a lease this sandbox cannot record: the matrix lock case in `repository-hygiene`, two lease cases in `test-lock-observability` (both files fail the same way without this change), and three planted-container cases in `dependency-boundaries` (not compared with the base).

## Not verified
Full CI. No browser test clicks this billing choice: the catalog, its key and its draft are unit tested, and the press runs through the operation gateway, not a signed-in page. The rest of the integration and compiler folders was not run.

## Test it yourself
1. In Customize, build an order and an invoice whose lines have Quantity, Unit price, Percent off, Amount off, No charge and Amount, and price both Amounts (`test/helpers/priced-supply-fixture.ts` has the exact changes).
2. Add a Bill button and choose the mapping that ends "copying Quantity, Unit price, Percent off, Amount off, No charge". Read the preview, approve, go live.
3. On an order enter 2 x 50.00 at 10% off and press Bill: the invoice line says 10 and 90.00. Issue it: the journal says 90.00.
4. Or watch it (1 minute): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/priced-supply.test.ts`

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PRICED-SUPPLY-1","base":"49ad9d70b00047317fb1aa1469e5146da53cbc3e","head":"03299f879452c9740789fc142236c5a909e63b97","changedPaths":[".github/workflows/ci.yml","package.json","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/index.ts","packages/canonical-model/src/priced-supply.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/document-generation-draft.ts","packages/customization/src/priced-bill-copies.ts","packages/customization/src/render.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/open-item-capability-executor.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/evidence/PRICED-SUPPLY-1.expected-red.json","test/helpers/priced-supply-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/owner-clicks-rental.test.ts","test/postgres/priced-supply.test.ts","test/unit/priced-supply.test.ts"],"symbols":[{"path":"packages/canonical-model/src/priced-supply.ts","name":"priceSuppliedLine"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"pricedBillProblem"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"takesDiscount"},{"path":"packages/canonical-model/src/priced-supply.ts","name":"DOCGEN_PRICED_SURFACE_READER"},{"path":"packages/customization/src/priced-bill-copies.ts","name":"pricedBillCopies"}]}
```
