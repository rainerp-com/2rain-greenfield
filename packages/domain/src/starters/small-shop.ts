import { START_THE_BOOKS } from './start-the-books.js';

/**
 * BOOKS-PARTS-1: a ready-made set for a small shop that keeps its books here:
 * the parts of the books it needs, on the page of its company. It is a saved
 * design like every starter: each part is an ordinary change a person reads and
 * approves, and rewords, moves or takes off afterwards.
 */
export const SMALL_SHOP_STARTER = {
  id: 'small-shop',
  label: 'Books for a small shop',
  description:
    'Accounts, journals, statements and closing, and a bank account checked against its statement.',
  on: 'legal_entity',
  steps: [
    {
      id: 'books',
      kind: 'parts',
      about:
        'Where the books begin: the first day, the accounts, journals and statements, and closing a month. Each company without books is offered on Today to start them.',
      name: 'Books',
      needs: [],
      parts: [
        {
          form: 'enginePart',
          part: 'northstar.ledger:part.books',
          on: { type: 'legal_entity' },
        },
        {
          form: 'change',
          change: { kind: 'declareReadySet', show: true, set: START_THE_BOOKS },
        },
      ],
    },
    {
      id: 'bank',
      kind: 'parts',
      about: 'Deposits, and a bank account checked against its statement.',
      name: 'Bank',
      needs: [],
      parts: [
        {
          form: 'enginePart',
          part: 'northstar.ledger:part.bank',
          on: { type: 'legal_entity' },
        },
      ],
    },
  ],
} as const;
