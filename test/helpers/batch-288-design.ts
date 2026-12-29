/**
 * BATCH-288: one company with all three changes of its costs. Its suppliers'
 * papers come first and bear a tax of which a part is not claimed back; its jobs
 * make goods out of what came, with the hours of a worker; it bills, it pays and
 * it is paid. Made in Customize only; no runtime code knows one of these names.
 */
import assert from 'node:assert/strict';

import {
  draftSalesTax,
  draftSettlement,
  salesTaxTargets,
} from '../../packages/customization/src/index.js';
import {
  billFirstDesign,
  bookIt,
  D,
  id,
  link,
  looseArrivals,
  looseBills,
  looseReturns,
  make,
  makes,
  PLAIN,
  R,
} from './bill-first-design.js';
import { madeCostDesign } from './made-cost-designs.js';
import {
  JOB_INVOICE,
  OUTSIDE,
  withCreditAndInvoice,
} from './part-for-record-bills.js';
import { changed, type Json } from './part-for-record-designs.js';

export const PAID_OUT = 'custom_loose_payments';
export const PAID_USE = 'custom_loose_payment_uses';
export const MONEY_IN = 'custom_job_money';
export const CREDIT_USE = 'custom_loose_credit_uses';
export const MONEY_USE = 'custom_job_money_uses';

const settles = (
  authored: Json,
  label: string,
  target: string,
  uses: string,
  prefix: string,
): Json => {
  const change = draftSettlement(authored, label, {
    target: id('entity', target),
    applicationLabel: uses,
    prefix,
  });
  assert.ok(change, label);
  return changed(authored, change);
};
/** What “Book it” does with goods that came without an order. */
const BOOKED = [
  { operation: makes(R.paper, D.arrival) },
  {
    operation: `${D.arrival}_update`,
    madeBy: makes(R.paper, D.arrival),
    set: `${D.arrival}_received_at`,
    day: `${R.paper}_came_on`,
  },
  {
    operation: `${D.arrival}_action_mark_ready`,
    madeBy: makes(R.paper, D.arrival),
  },
  {
    operation: `${D.arrival}_action_receive_stock`,
    madeBy: makes(R.paper, D.arrival),
  },
  { operation: makes(D.arrival, D.bill), madeBy: makes(R.paper, D.arrival) },
  {
    operation: `${D.bill}_update`,
    madeBy: makes(D.arrival, D.bill),
    set: `${D.bill}_document_date`,
    day: `${R.paper}_dated`,
  },
  { operation: `${D.bill}_action_issue`, madeBy: makes(D.arrival, D.bill) },
] as const;

export function togetherDesign(): Json {
  let design = looseReturns(
    looseBills(
      looseArrivals(
        billFirstDesign({
          from: withCreditAndInvoice(madeCostDesign()),
          taxed: true,
        }),
        true,
      ),
    ),
  );
  design = changed(design, {
    kind: 'declareStockCosts',
    entity: id('entity', D.bill),
    billPrice: true,
  });
  // The bill of goods, and one for work done outside, both bear sales tax.
  for (const bill of [D.bill, OUTSIDE]) {
    const targets = salesTaxTargets(design as never);
    const target = targets.find(
      ({ invoice }) => invoice === id('entity', bill),
    );
    assert.ok(target, `the tax form does not offer ${bill}`);
    design = changed(
      design,
      draftSalesTax(targets, {
        invoice: target.invoice,
        otherCredits: target.otherCredits.map((one) => one.entity),
        printedLimit: '2',
      }),
    );
  }
  for (const patch of [link(D.bill, 'Arrival', D.arrival, false)])
    design = changed(design, patch);
  for (const patch of [
    make(
      'Make the arrival at once',
      R.paper,
      D.arrival,
      'paper',
      {
        fields: PLAIN,
        links: [
          ['location', 'location'],
          ['supplier', 'supplier'],
        ],
      },
      {
        fields: [
          ['description', 'description'],
          ['quantity', 'received'],
          ['unit', 'unit'],
          ['unit_price', 'unit_cost'],
          ['amount', 'amount'],
          ['tax_code', 'tax_code'],
        ],
        links: [
          ['product', 'product'],
          ['place', 'stock_location'],
        ],
      },
      'received_at',
    ),
    make(
      'Make its bill',
      D.arrival,
      D.bill,
      'arrival',
      { fields: PLAIN, links: [['supplier', 'supplier']] },
      {
        back: 'delivery',
        fields: [
          ['received', 'billed'],
          ['unit', 'unit'],
          ['unit_cost', 'price'],
          ['amount', 'amount'],
          ['tax_code', 'tax_code'],
        ],
        links: [['product', 'product']],
      },
      undefined,
      'eachPress',
    ),
  ])
    design = changed(design, patch);
  design = bookIt(design, BOOKED);
  design = settles(
    design,
    'Loose payments',
    D.bill,
    'Loose payment uses',
    'LP',
  );
  return settles(design, 'Job money', JOB_INVOICE, 'Job money uses', 'JM');
}
