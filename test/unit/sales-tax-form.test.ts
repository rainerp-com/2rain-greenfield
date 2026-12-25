/**
 * SALES-TAX-T3A: the ready form's catalog, the one change it drafts, and what
 * it says. No rate, place or "taxed or not" is in any of it: a tax code is a
 * word a person types.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { salesTaxForms } from '../../apps/web/src/customize-sales-tax-form.js';
import { documentTaxRefusal } from '../../apps/web/src/document-tax-refusals.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  applyCustomizationPatches,
  draftLinkedDocument,
  draftSalesTax,
  draftSettlement,
  parseCustomizationPatch,
  preparePatchForRecording,
  renderReleaseDiff,
  salesTaxSentences,
  salesTaxTargets,
} from '../../packages/customization/src/index.js';
import { linesWithoutTaxCode } from '../../packages/postgres-provider/src/open-item-capability-executor.js';

type Json = Record<string, unknown>;
const ns = 'northstar.app:';
const BILL = ns + 'entity.custom_customer_bill';
const CREDIT = ns + 'entity.custom_bill_credit';
const GOODWILL = ns + 'entity.custom_goodwill';
const apply = (authored: Json, change: unknown): Json => {
  const parsed = parseCustomizationPatch(change);
  assert.ok(parsed.status === 'parsed', JSON.stringify(parsed).slice(0, 600));
  const result = applyCustomizationPatches(
    authored,
    [preparePatchForRecording(parsed.patch)],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
  return result.authored as Json;
};
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const sold = apply(
  shipped,
  draftLinkedDocument(
    shipped,
    ns + 'entity.location',
    'Dispatch orders',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      stock: 'demandAndTake',
      reference: { label: 'Goods', target: ns + 'entity.item' },
      headerReference: { label: 'Buyer', target: ns + 'entity.party' },
      columns: [{ label: 'Gross', format: 'money' }],
      invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
    },
  ),
);
const credit = (label: string, creditRole: string, prefix: string) => ({
  target: BILL,
  applicationLabel: 'Use ' + label,
  prefix,
  creditRole: creditRole as never,
});
const base = (() => {
  const lined = apply(
    sold,
    draftSettlement(
      sold,
      'Bill credit',
      credit('bill credit', CREDIT_INVOICE_LINES, 'CN'),
    ),
  );
  return apply(
    lined,
    draftSettlement(
      lined,
      'Goodwill',
      credit('goodwill', 'northstar.ledger:role.revenue', 'GW'),
    ),
  );
})();
const [target] = salesTaxTargets(base);

test('the form offers an invoice with every credit of its lines, and the others to tick', () => {
  assert.equal(
    salesTaxTargets(shipped).length,
    0,
    'a company without the part',
  );
  assert.equal(salesTaxForms(salesTaxTargets(shipped)), '');
  assert.equal(target!.invoice, BILL);
  assert.deepEqual(
    target!.lineCredits.map((one) => one.entity),
    [CREDIT],
  );
  assert.deepEqual(
    target!.otherCredits.map((one) => one.entity),
    [GOODWILL],
  );
  assert.equal(target!.makers.length, 1, 'the button that bills its lines');
});

test('one change turns on the invoice and the credit of its lines; the others only when ticked', () => {
  const entities = (change: unknown) => {
    const { kind, patches } = change as { kind: string; patches: Json[] };
    assert.equal(kind, 'changeSet');
    return patches.map((one) => [one.entity, one.taxPoint]);
  };
  assert.deepEqual(entities(draftSalesTax([target!], { invoice: BILL })), [
    [BILL, undefined],
    [CREDIT, undefined],
  ]);
  const ticked = { invoice: BILL, otherCredits: [GOODWILL] };
  assert.deepEqual(entities(draftSalesTax([target!], ticked)), [
    [BILL, undefined],
    [CREDIT, undefined],
    [GOODWILL, true],
  ]);
  assert.match(
    salesTaxSentences(target!, { invoice: BILL }).join(' '),
    /“Goodwill” stays without sales tax: it gives back no tax\./u,
  );
  assert.throws(
    () => draftSalesTax([target!], { invoice: BILL, otherCredits: [CREDIT] }),
    /Choose credit notes of Customer bill/u,
  );
});

test('a button takes the code typed for it, now or later, and never another', () => {
  const { maker } = target!.makers[0]!;
  const codeOf = (app: Json) =>
    JSON.stringify(
      (app.documentGenerations as Json[]).map(
        (g) => ((g.target as Json).lines as Json | undefined)?.taxCode,
      ),
    );
  assert.throws(
    () =>
      draftSalesTax([target!], { invoice: BILL, codes: { [maker]: 'x 1' } }),
    /“x 1” is not a tax code/u,
  );
  const named = apply(
    base,
    draftSalesTax([target!], { invoice: BILL, codes: { [maker]: 'X1' } }),
  );
  assert.match(codeOf(named), /\{"code":"X1"\}/u);
  assert.deepEqual(salesTaxTargets(named), [], 'nothing is left to ask');
  // Left blank first: the form then asks only for the codes, and says so.
  const blank = apply(base, draftSalesTax([target!], { invoice: BILL }));
  assert.doesNotMatch(codeOf(blank), /code/u);
  const [later] = salesTaxTargets(blank);
  assert.equal(later!.on, true);
  assert.match(salesTaxForms([later!]), /Tax codes on Customer bill/u);
  assert.throws(
    () => draftSalesTax([later!], { invoice: BILL }),
    /Type a tax code/u,
  );
  const change = draftSalesTax([later!], {
    invoice: BILL,
    codes: { [maker]: 'X1' },
  });
  const after = apply(blank, change);
  assert.match(codeOf(after), /\{"code":"X1"\}/u);
  // Whoever approves reads which button takes which code.
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(structuredClone(blank) as never) as never,
    to: normalizeApplicationPackage(structuredClone(after) as never) as never,
    storage: [],
  });
  assert.match(
    text,
    /The button “.+” drafts its lines on “Customer bill” with tax code X1\./u,
  );
  // An answer somebody gave is never replaced.
  const again = applyCustomizationPatches(after, [
    preparePatchForRecording(
      (parseCustomizationPatch(change) as unknown as { patch: never }).patch,
    ),
  ]);
  assert.ok(again.status === 'refused');
  assert.match(again.message, /already names a tax code/u);
});

test('the lines without a code are named, and every refusal is a sentence', () => {
  assert.equal(
    linesWithoutTaxCode([{ name: 'Cleaning' }], 3),
    '“Cleaning” has no tax code. Type a tax code on that line, then issue it again. Nothing was issued.',
  );
  assert.match(
    linesWithoutTaxCode([{ number: '2' }, { name: 'Rent' }, {}], 3),
    /^Line 2, “Rent” and 1 more line have no tax code\. Type a tax code on each/u,
  );
  assert.match(linesWithoutTaxCode([{}], 1), /^Its line has no tax code/u);
  assert.match(
    linesWithoutTaxCode([{}, {}], 5),
    /^2 of its 5 lines have no tax code/u,
  );
  for (const reason of [
    'tax.codeUnavailable',
    'tax.noVersionInForce',
    'tax.companyNotRegistered',
    'ledger.unmappedRole: northstar.ledger:role.tax_payable tax-a',
  ]) {
    const said = documentTaxRefusal(new Error(reason));
    assert.match(said ?? '', /Nothing was issued\.$/u, reason);
    assert.doesNotMatch(said!, /tax-a|northstar|tax\.[a-z]/u);
  }
  assert.equal(documentTaxRefusal(new Error('tax.other')), null);
});
