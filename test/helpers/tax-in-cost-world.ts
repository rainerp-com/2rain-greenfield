/**
 * TAX-IN-COST-1 on PostgreSQL: `withBillPrice`'s company with sales tax on its
 * supplier bills, and a paper nobody ships, "Zorbel note", for what a carrier or
 * a workshop charges: it bears tax, names a job and can add its cost to stock.
 * Tax A is 5 % and claimed back, tax B 7 % and not; both are invented.
 */
import assert from 'node:assert/strict';

import {
  draftRecordAdditions,
  draftSalesTax,
  openDocument,
  salesTaxTargets,
} from '../../packages/customization/src/index.js';
import {
  BILLS,
  billPriceApplication,
  JOBS,
  makingDesign,
} from './bill-price-design.js';
import { withBillPrice, type BillPriceWorld } from './bill-price-world.js';
import { changed, type Json } from './part-for-record-designs.js';
import { dayOf, T } from './supplier-credit-world.js';
import { supplierTaxApplication } from './supplier-tax-design.js';
import { supplierTaxShop, TAX_A, TAX_B, TAX_H } from './supplier-tax-world.js';

export const NOTE = 'custom_zorbel_note';
const NOTES = `northstar.app:entity.${NOTE}`;

/** The purchase design with tax, its jobs making goods, and the Zorbel note. */
export function taxInCostDesign(): Json {
  const jobs = changed(
    supplierTaxApplication().authored,
    draftRecordAdditions(supplierTaxApplication().authored, JOBS, {
      recordCost: true,
    }),
  );
  const making = makingDesign(
    changed(jobs, {
      kind: 'declareStockCosts',
      entity: BILLS,
      billPrice: true,
    }),
  );
  const patches = [
    ...openDocument(
      NOTES,
      'Zorbel note',
      'northstar.app:entity.party',
      'ZN',
      'debit',
      'payable',
    ),
  ];
  const posting = patches.pop()!;
  const noted = changed(making, {
    kind: 'changeSet',
    patches: [
      ...patches,
      {
        kind: 'addLink',
        entity: `${NOTES}_lines`,
        label: 'Job',
        target: JOBS,
      },
      {
        ...posting,
        costObjectLink: `northstar.app:relation.${NOTE}_lines_job`,
      },
    ],
  });
  const targets = salesTaxTargets(noted);
  const target = targets.find((one) => one.invoice === NOTES);
  assert.ok(target, 'the form does not offer the Zorbel note');
  const taxed = changed(
    noted,
    draftSalesTax(targets, {
      invoice: NOTES,
      otherCredits: target.otherCredits.map((one) => one.entity),
      printedLimit: '2',
    }),
  );
  return changed(taxed, { kind: 'declareStockCosts', entity: NOTES });
}

export type TaxInCostWorld = Awaited<ReturnType<typeof onTop>>;

export const withTaxInCost = (
  slug: string,
  run: (world: TaxInCostWorld) => Promise<void>,
) =>
  withBillPrice(
    slug,
    async (w) => run(await onTop(w)),
    billPriceApplication(taxInCostDesign()),
  );

async function onTop(w: BillPriceWorld) {
  const shop = await supplierTaxShop({
    ...w,
    // Both worlds open this account and this supplier: once is enough.
    account: (code, role) =>
      w.account(
        code === '5100' ? '5101' : code,
        role === 'purchase_price_variance' ? 'other_expense' : role,
      ),
    supplier: (name) =>
      name === 'ACME' ? Promise.resolve(w.supplierId) : w.supplier(name),
  });
  const { code } = shop.taxes;
  const rates = { [TAX_A]: '5', [TAX_B]: '7', [TAX_H]: '7' };
  await code('A-AND-B', [TAX_A, TAX_B], undefined, rates);
  await code('JUST-A', [TAX_A], undefined, rates);
  await code('JUST-B', [TAX_B], undefined, rates);
  // The same 7 %, of which the company set that half is claimed.
  await code('A-AND-HALF', [TAX_A, TAX_H], undefined, rates);
  await code('JUST-HALF', [TAX_H], undefined, rates);
  // One tax, claimed whole on what this code is for.
  await code('HALF-WHOLE', [TAX_H], undefined, rates, { [TAX_H]: '100' });
  // 5 % that is not claimed, as on a carrier's 50.00.
  await code('FIVE-NOT', [TAX_B], undefined, { [TAX_B]: '5' });
  /** A Zorbel note of one line, for a job when one is named, not issued. */
  const note = async (amount: string, tax: string, job?: string) => {
    const id = await w.create(
      NOTE,
      { name: 'Note', currency: 'CAD', document_date: dayOf() },
      { supplier: w.supplierId },
    );
    await w.create(
      `${NOTE}_lines`,
      {
        line_number: '1',
        item: 'northstar.ledger:role.expense',
        amount,
        tax_code: tax,
      },
      { parent: id, ...(job && { job }) },
    );
    return id;
  };
  const issueNote = `northstar.app:operation.${NOTE}_action_issue`;
  /** The stock facts of one bill: whole, still here, and each part that is gone. */
  const facts = async (bill: string) =>
    (
      await w.pool.query<{ row: string }>(
        `SELECT concat_ws(' ',a.amount_minor,s.stocked_minor) AS row FROM platform.stock_cost_additions a
           JOIN platform.stock_cost_shares s USING (tenant_id,environment_id,company_id,addition_id)
          WHERE a.source_record_id=$1 AND a.split='bill' ORDER BY a.recorded_at,a.amount_minor`,
        [bill],
      )
    ).rows.map(({ row }) => row);
  /** What the settlements of one bill keep: price and tax, each in cents. */
  const settled = async (bill: string) =>
    (
      await w.pool.query<{ row: string }>(
        `SELECT concat_ws(' ',s.clearing_minor,s.price_variance_minor,s.tax_variance_minor) AS row FROM platform.bill_clearing_settlements s
           JOIN platform.bill_clearing_claims c USING (tenant_id,environment_id,company_id,claim_id)
          WHERE c.record_id=$1 AND s.reversal_of IS NULL ORDER BY s.clearing_minor DESC,s.bill_line_id`,
        [bill],
      )
    ).rows.map(({ row }) => row);
  return {
    ...w,
    taxes: shop.taxes,
    taxed: shop.draft,
    back: shop.back,
    credit: shop.credit,
    refused: shop.refused,
    note,
    issueNote,
    facts,
    settled,
    billType: T.bill,
  };
}
