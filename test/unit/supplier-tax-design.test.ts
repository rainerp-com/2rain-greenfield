/**
 * SALES-TAX-T7A without a database: what the form offers for a supplier's
 * bill, what the change says, and what the compiler refuses.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindOpenItems } from '../../packages/canonical-model/src/open-item.js';
import { salesTaxForms } from '../../apps/web/src/customize-sales-tax-form.js';
import {
  applyCustomizationPatches,
  draftSalesTax,
  salesTaxSentences,
  salesTaxTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  JOURNAL,
  supplierTaxApplication,
} from '../helpers/supplier-tax-design.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const BILL = `${NS}entity.custom_supplier_bills`;
const CREDIT = `${NS}entity.custom_supplier_credit`;
const PLAIN = `${NS}entity.custom_agreed_credit`;
const design = supplierTaxApplication();
const taxes = design.authored.documentTaxes as Row[];
const of = (entityId: string) =>
  taxes.find((tax) => tax.entityId === entityId)!;

test('the form turns a supplier bill and the credit for its goods on together', () => {
  assert.deepEqual(
    [design.target.supplier, design.target.lineCredits.map((c) => c.entity)],
    [true, [CREDIT]],
  );
  assert.deepEqual(
    design.target.otherCredits.map((c) => c.entity),
    [PLAIN],
  );
  const bill = of(BILL);
  assert.equal(bill.printedTaxLimitMinor, 2);
  assert.match(String(bill.printedTaxFieldId), /_tax_as_printed$/u);
  assert.equal(of(CREDIT).lineTaxCodeFieldId, undefined);
  assert.equal(of(CREDIT).printedTaxFieldId, undefined);
  assert.ok(of(PLAIN).taxPointFieldId);
  const said = design.says.join(' ');
  assert.match(said, /only a tax claimed back in full can be on such a bill/u);
  assert.match(said, /differs from ours by at most 2 cents/u);
  assert.match(
    said,
    /gives back the tax the bill was issued with, never more/u,
  );
  const html = salesTaxForms([design.target]);
  assert.match(html, /name="taxPrintedLimit"/u);
  assert.match(html, /Ask your accountant which limit to use/u);
  assert.doesNotMatch(html, /value="\d/u, 'the form suggests a limit');
});

test('a limit is a whole number of cents, and only a supplier bill has one', () => {
  for (const printedLimit of ['1.5', '-1', '12345', 'two'])
    assert.throws(
      () => draftSalesTax([design.target], { invoice: BILL, printedLimit }),
      /whole number/u,
      printedLimit,
    );
  const invoice = Object.fromEntries(
    Object.entries(design.target).filter(([key]) => key !== 'supplier'),
  ) as unknown as typeof design.target;
  assert.throws(
    () => draftSalesTax([invoice], { invoice: BILL, printedLimit: '2' }),
    /Only a supplier bill/u,
  );
  const blank = draftSalesTax([design.target], { invoice: BILL }) as {
    patches: Row[];
  };
  assert.equal(blank.patches[0]!.printedTax, undefined, 'a limit was chosen');
});

test('a printed tax has no place on a credit for goods sent back', () => {
  const change = {
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: CREDIT,
    printedTax: { limitCents: 2 },
  } as CustomizationPatch;
  const refused = applyCustomizationPatches(design.before, [change]);
  assert.match(JSON.stringify(refused), /the bill's own/u);
});

test('the journal names a tax on its lines, once', () => {
  const post = (design.authored.operations as Row[]).find(
    (o) => (o.documentPosting as Row | undefined)?.handTax,
  )!;
  const { header, handTax } = post.documentPosting as {
    header: Row;
    handTax: Row;
  };
  assert.equal(header.entity, JOURNAL);
  assert.match(
    String(handTax.taxFieldId),
    /custom_bookkeeping_draft_line_tax$/u,
  );
  const again = applyCustomizationPatches(design.authored, [
    { kind: 'declareJournalTax', entity: JOURNAL } as CustomizationPatch,
  ]);
  assert.match(JSON.stringify(again), /CUSTOMIZE_JOURNAL_TAX_INVALID/u);
});

test('a bill has no tax without the credit for its goods', () => {
  const alone = applyCustomizationPatches(design.before, [
    {
      kind: 'declareDocumentTax',
      schemaVersion: 'v6',
      entity: BILL,
    } as CustomizationPatch,
  ]);
  assert.ok(alone.status === 'applied', JSON.stringify(alone).slice(0, 500));
  const bound = bindOpenItems(
    normalizeApplicationPackage(structuredClone(alone.authored) as never),
  );
  assert.match(
    bound.status === 'refused' ? bound.message : bound.status,
    /have sales tax together or not at all/u,
  );
});

test('the limit is added and changed after tax is on, under the same review', () => {
  const apply = (from: Row, change: CustomizationPatch) => {
    const done = applyCustomizationPatches(from, [change]);
    assert.ok(done.status === 'applied', JSON.stringify(done).slice(0, 600));
    return done.authored as Row;
  };
  const plain = apply(
    design.before,
    draftSalesTax([design.target], {
      invoice: BILL,
      otherCredits: [PLAIN],
    }),
  );
  let now = plain;
  for (const [printedLimit, says, before] of [
    ['3', /until now it could not be typed/u, undefined],
    ['5', /until now 3/u, 3],
  ] as const) {
    const targets = salesTaxTargets(now);
    const target = targets.find((one) => one.invoice === BILL)!;
    assert.equal(target.printedLimit, before);
    assert.match(salesTaxForms([target]), /name="taxPrintedLimit"/u);
    const choice = { invoice: BILL, printedLimit };
    assert.match(salesTaxSentences(target, choice).join(' '), says);
    now = apply(now, draftSalesTax(targets, choice));
    for (const entity of [BILL, PLAIN])
      assert.equal(
        (now.documentTaxes as Row[]).find((tax) => tax.entityId === entity)!
          .printedTaxLimitMinor,
        Number(printedLimit),
      );
    assert.throws(
      () => draftSalesTax(salesTaxTargets(now), choice),
      /may differ by \d cents already/u,
    );
  }
  normalizeApplicationPackage(structuredClone(now) as never);
});
