/**
 * PRICES-HOME-1: a wholesaler's trade order priced from the catalog, with an
 * Amount a person states, and a button that bills it. Made of Customize changes on
 * any application; the names are a test case only.
 */
import { readFileSync } from 'node:fs';

import {
  change,
  entity,
  field,
  party,
  relation,
} from './line-pricing-fixture.js';

export const shippedAuthored = () =>
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;

const line = (name: string) => field(`trade_order_lines_${name}`);
/** `invoice`: a type of customer invoice that is there already. */
export const tradeOrderChanges = (invoice: string) => [
  change({
    kind: 'addRecordType',
    label: 'Trade order',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
    pricedLines: {
      label: 'Lines',
      quantityLabel: 'Pieces',
      fields: [
        {
          label: 'Amount',
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
      ],
    },
  }),
  change({
    kind: 'addLink',
    entity: entity('trade_order'),
    label: 'Account',
    target: party,
  }),
  change({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Bill',
    source: entity('trade_order'),
    target: {
      kind: 'bill',
      document: invoice,
      counterparty: relation('trade_order_account'),
      currency: { fieldId: field('trade_order_currency') },
      lines: {
        kind: 'relation',
        relation: relation('trade_order_lines_parent'),
        amount: line('amount'),
      },
      earned: { kind: 'pressDay' },
    },
  }),
];
