/**
 * SALES-TAX-T7A: the finished supplier design (`supplier-credit-design`) with
 * the sales tax form pressed on its bills, which turns the credit for goods
 * sent back on in the same change, and "Tax on journal lines". A printed tax
 * may differ by 2 cents. Rates are entered by the tests and invented.
 */
import assert from 'node:assert/strict';

import {
  applyCustomizationPatches,
  draftSalesTax,
  parseCustomizationPatch,
  salesTaxSentences,
  salesTaxTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { installableRelease } from './combined-business.js';
import { supplierCreditDesign } from './supplier-credit-design.js';

type Row = Record<string, unknown>;
export const JOURNAL = 'northstar.app:entity.bookkeeping_draft';

let made: ReturnType<typeof build> | undefined;
function build() {
  const { base, authored, patches, bills } = supplierCreditDesign();
  const targets = salesTaxTargets(authored);
  const target = targets.find((one) => one.invoice === bills);
  assert.ok(target, 'the form offers the supplier bill');
  const choice = {
    invoice: bills,
    // The agreed credit names no goods: its code is typed by hand.
    otherCredits: target.otherCredits.map((one) => one.entity),
    printedLimit: '2',
  };
  const added = [
    draftSalesTax(targets, choice),
    { kind: 'declareJournalTax', entity: JOURNAL } as CustomizationPatch,
  ].map((change) => {
    const parsed = parseCustomizationPatch(change);
    assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    return parsed.patch;
  });
  const all = [...patches, ...added];
  const applied = applyCustomizationPatches(base, all, undefined, true);
  assert.ok(
    applied.status === 'applied',
    JSON.stringify(applied).slice(0, 900),
  );
  return {
    base,
    before: authored,
    authored: applied.authored as Row,
    patches: all,
    added,
    bills,
    target,
    says: salesTaxSentences(target, choice),
    compiled: installableRelease(all),
  };
}
/** The design as an installable release, made once in a process. */
export const supplierTaxApplication = () => (made ??= build());
