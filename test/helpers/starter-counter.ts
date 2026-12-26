/**
 * STARTER-2: a second, small starter, as test data only: a repair counter
 * beside the shop's own starter in one file. It has fewer steps, its own names
 * and its own paper for the goods that leave.
 */
import type { StarterDefinition } from '../../packages/customization/src/index.js';
import { REPAIR_SHOP } from './starter-repair-shop.js';

const step = (id: string) => REPAIR_SHOP.steps.find((one) => one.id === id)!;
const papers = step('papers');

export const COUNTER: StarterDefinition = {
  id: 'counter',
  label: 'A repair counter',
  description: 'Repairs with parts from stock, billed at the counter.',
  on: 'location',
  steps: [
    step('sales-orders'),
    step('list-price'),
    step('customer-returns'),
    {
      ...step('credit-notes'),
      name: 'Money off',
      second: 'Money off uses',
      prefix: 'MO',
    } as (typeof REPAIR_SHOP)['steps'][number],
    step('return-credit'),
    {
      ...step('customer-refunds'),
      name: 'Paid back',
      second: 'Paid back uses',
      prefix: 'PBK',
    } as (typeof REPAIR_SHOP)['steps'][number],
    ...(papers.kind === 'parts'
      ? [
          {
            ...papers,
            name: 'Papers of a repair',
            about:
              'Two papers: the repair with its prices, and the repair ticket with the parts as they were typed.',
            needs: ['sales-orders'],
            parts: papers.parts.slice(0, 2),
          } as const,
        ]
      : []),
  ],
};
