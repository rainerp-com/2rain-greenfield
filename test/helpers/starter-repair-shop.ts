/**
 * STARTER-2: a second trade on the same steps, as test data only: a repair
 * shop with a counter. Its orders are repairs with parts, bought on parts
 * orders; no step is written for it, only its names are given.
 */
import type { StarterDefinition } from '../../packages/customization/src/index.js';
import {
  DISTRIBUTION_STARTER,
  tradeSteps,
} from '../../packages/domain/src/starters/index.js';

const NAMES: Readonly<Record<string, object>> = {
  'purchase-orders': { name: 'Parts orders' },
  'goods-receipts': { name: 'Parts received' },
  'supplier-bills': { name: 'Parts bills', prefix: 'PB' },
  'supplier-payments': {
    name: 'Parts payments',
    second: 'Parts payment uses',
    prefix: 'PP',
  },
  'sales-orders': {
    name: 'Repairs',
    header: { type: 'party', label: 'Owner' },
    lines: 'Parts and work',
    quantity: 'Needed',
    columns: [
      { label: 'Charge each', format: 'money' },
      { label: 'Charge', format: 'money' },
    ],
    item: 'Part',
    invoice: { name: 'Counter invoices', amount: 'Charge', prefix: 'CI' },
  },
  'customer-payments': {
    name: 'Counter payments',
    second: 'Counter payment uses',
    prefix: 'CP',
  },
};

export const REPAIR_SHOP: StarterDefinition = {
  id: 'repair-shop',
  label: 'Repairs with a counter',
  description: 'Parts in, repairs out.',
  on: 'location',
  steps: [
    ...(DISTRIBUTION_STARTER as StarterDefinition).steps
      .filter((step) => step.kind !== 'parts')
      .map((step) => ({ ...step, ...NAMES[step.id] }) as typeof step),
    ...(tradeSteps({
      buy: {
        step: 'purchase-orders',
        name: 'Parts orders',
        supplier: 'Supplier',
        quantity: 'Ordered',
        price: 'Unit price',
        amount: 'Amount',
      },
      receive: {
        step: 'goods-receipts',
        back: 'Parts sent back',
        again: 'Parts taken again',
      },
      bill: { step: 'supplier-bills', name: 'Parts bills' },
      pay: { step: 'supplier-payments' },
      take: { step: 'customer-payments' },
      sell: {
        step: 'sales-orders',
        name: 'Repairs',
        one: 'a repair',
        customer: 'Owner',
        item: 'Part',
        quantity: 'Needed',
        price: 'Charge each',
        amount: 'Charge',
        invoices: 'Counter invoices',
        slip: 'Repair ticket',
      },
    }) as StarterDefinition['steps']),
  ],
};
