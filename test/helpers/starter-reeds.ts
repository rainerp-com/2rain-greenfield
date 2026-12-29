/**
 * BILL-FIRST-1: the two ways of buying in a business of made-up names: its
 * orders, arrivals and bills are called otherwise, and so are their fields.
 * Test data only: no step is written for it.
 */
import assert from 'node:assert/strict';

import {
  starterNames,
  type CustomizationPatch,
  type StarterDefinition,
} from '../../packages/customization/src/index.js';
import {
  billFirstSteps,
  DISTRIBUTION_STARTER,
} from '../../packages/domain/src/starters/index.js';
import { installableRelease } from './combined-business.js';
import { company, shippedDesign } from './starter-rounds.js';

const NAMES: Readonly<Record<string, object>> = {
  'purchase-orders': {
    name: 'Reed wishes',
    header: { type: 'party', label: 'Grower' },
    lines: 'Bundles',
    quantity: 'Wished',
    columns: [
      { label: 'Unit', format: 'shortCode' },
      { label: 'Rate', format: 'exactDecimal' },
      { label: 'Sum', format: 'money' },
    ],
    item: 'Reed',
  },
  'goods-receipts': {
    name: 'Reed carts',
    header: { step: 'purchase-orders', label: 'Reed wish' },
    lines: 'Bundles in',
    quantity: 'Counted',
    item: 'Kind of reed',
  },
  'supplier-bills': {
    name: 'Grower notes',
    prefix: 'GN',
    compare: { step: 'purchase-orders', account: 'Grower', price: 'Rate' },
  },
};

export const REEDS: StarterDefinition = {
  id: 'reeds',
  label: 'Reeds',
  description: 'Reeds in.',
  on: 'location',
  steps: [
    ...(DISTRIBUTION_STARTER as StarterDefinition).steps
      .filter(({ id }) => id in NAMES)
      .map((step) => ({ ...step, ...NAMES[step.id] }) as typeof step),
    ...(billFirstSteps({
      buy: {
        step: 'purchase-orders',
        name: 'Reed wishes',
        supplier: 'Grower',
        item: 'Reed',
        quantity: 'Wished',
        price: 'Rate',
        amount: 'Sum',
      },
      receive: {
        step: 'goods-receipts',
        name: 'Reed carts',
        order: 'Reed wish',
        item: 'Kind of reed',
        quantity: 'Counted',
      },
      bill: { step: 'supplier-bills', name: 'Grower notes' },
      paper: { name: 'Grower letters' },
      loose: {
        arrivals: 'Reeds brought along',
        bills: 'Notes for reeds brought',
        prefix: 'NRB',
      },
    }) as StarterDefinition['steps']),
  ],
};

/** That business with both ways of buying, as its installed application. */
export function waysOfBuying() {
  const shop = company(REEDS);
  const take = (...ids: readonly string[]) => {
    const set = shop.draft(
      ids.map((id) => ({
        step: id,
        ...starterNames(REEDS.steps.find((step) => step.id === id)!),
      })),
    );
    assert.ok('change' in set, JSON.stringify(set));
    shop.put(set.change);
  };
  take('purchase-orders');
  take('goods-receipts');
  take('supplier-bills');
  take('supplier-papers');
  take('bill-first', 'no-orders');
  take('paper-once');
  const authored = structuredClone(shop.design());
  authored.package = shippedDesign().package;
  return {
    authored,
    compiled: installableRelease(
      shop.changes.map(({ change }) => change as CustomizationPatch),
    ),
  };
}
