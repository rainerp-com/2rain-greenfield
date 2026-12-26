/**
 * LINK-SET-LATER S3, C3: the exchange of EXCHANGE-ASKS-1 whose Swap also takes
 * the customer of its hire, and may be put on another one later. Test words
 * only (rule 17).
 */
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  ASKS,
  ASKS_STEPS,
  exchangeStep,
  HIRE,
  SWAP,
  writeDown,
} from './exchange-asks-steps.js';
import { mayChange } from './link-later-change.js';
import { entity, relation } from './proof-names.js';
import { link, set, type Step } from './three-in-one-setup.js';

const asks = exchangeStep(ASKS);
export const SWAP_STEPS: readonly Step[] = [
  ...ASKS_STEPS.flatMap((step): Step[] =>
    step.name === asks.name
      ? [
          {
            name: 'A swap is for a customer',
            draft: () => link(entity(SWAP), 'Customer', entity('party'), false),
          },
          exchangeStep({
            ...ASKS,
            writeDown: {
              ...writeDown,
              copies: [
                ...writeDown.copies,
                {
                  to: relation(`${SWAP}_customer`),
                  from: relation(`${HIRE}_customer`),
                },
              ],
            },
          }),
        ]
      : [step],
  ),
  {
    name: 'Invoices are typed by hand, and name their hire',
    draft: () =>
      set([
        ...(openDocument(
          entity('custom_bill'),
          'Bill',
          entity('party'),
          'B',
        ) as unknown as unknown[]),
        link(entity('custom_bill'), 'For hire', entity(HIRE), false),
      ]),
  },
  {
    name: 'Whom a swap is for may be changed later',
    draft: () => mayChange(SWAP, ['customer']),
  },
  {
    name: 'Whom a hire is for may be changed later',
    draft: () => mayChange(HIRE, ['customer']),
  },
];
