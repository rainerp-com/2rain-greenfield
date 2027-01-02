/**
 * CHARGE-SPEED-1: credit notes that name no line are asked for the invoices of
 * all rows of a page at once. Each row is told of its own invoices alone, and
 * one credit used on two invoices of a row stays one sum, as before.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  looseCreditsOn,
  type CreditReads,
  type OnClient,
} from '../../packages/postgres-provider/src/billing-credited.js';
import {
  askingAlone,
  readPageRows,
} from '../../packages/postgres-provider/src/charge-page.js';

const USES = [
  { invoice: 'i1', record: 'c1', number: 'C-1', cents: 1000 },
  { invoice: 'i2', record: 'c1', number: 'C-1', cents: 250 },
  { invoice: 'i3', record: 'c1', number: 'C-1', cents: 7 },
  { invoice: 'i3', record: 'c2', number: 'C-2', cents: 400 },
  { invoice: 'i4', record: 'c3', number: null, cents: 30 },
];
const entity = (entityId: string) => ({
  entityId,
  physicalSchema: 's',
  physicalTable: entityId,
  schema: 's',
  table: entityId,
  legalEntity: { column: 'company' },
  columns: ['number', 'amount'].map((canonicalFieldId) => ({
    canonicalFieldId,
    physicalName: canonicalFieldId,
  })),
});
const reads = {
  storage: {
    entities: [entity('credit'), entity('use'), entity('invoice')],
    relations: [
      ['from', 'credit'],
      ['to', 'invoice'],
    ].map(([relationId, targetEntityId]) => ({
      relationId,
      sourceEntityId: 'use',
      targetEntityId,
      relationColumn: { physicalName: relationId },
    })),
  },
  operations: [
    {
      openItem: {
        item: {
          credits: {
            invoice: { entityId: 'invoice' },
            creditors: [],
            uses: [
              {
                credit: { entityId: 'credit', numberFieldId: 'number' },
                application: {
                  entityId: 'use',
                  amountFieldId: 'amount',
                  sourceRelationId: 'from',
                  targetRelationId: 'to',
                },
              },
            ],
          },
        },
      },
    },
  ],
  scope: { tenantId: 't', environmentId: 'e', company: 'c' },
} as unknown as CreditReads;

test('CHARGE-SPEED-1: a credit without a line is told to the row whose invoice it was used on', async () => {
  let asked = 0;
  let role = 'north_star_runtime';
  const client = {
    query(sql: string, values?: readonly unknown[]) {
      if (/ROLE/u.test(sql) && !/GROUP BY/u.test(sql))
        role = sql.includes('RESET')
          ? 'north_star_runtime'
          : 'north_star_module_runtime';
      const fact = {
        current_role: role,
        session_role: 'north_star_runtime',
        superuser: false,
        bypass_rls: false,
      };
      if (!sql.includes('GROUP BY')) {
        const answer = { rows: [fact], rowCount: 1 };
        return Promise.resolve(
          sql.includes(';') ? [{ rows: [], rowCount: null }, answer] : answer,
        );
      }
      asked += 1;
      const of = values!.at(-1) as string[];
      const rows = USES.filter((use) => of.includes(use.invoice))
        .map((use) => ({ ...use, cents: String(use.cents) }))
        .sort(
          (a, b) =>
            (a.number ?? '~').localeCompare(b.number ?? '~') ||
            a.invoice.localeCompare(b.invoice),
        );
      return Promise.resolve({ rows, rowCount: rows.length });
    },
  };
  const onClient = ((run: (c: typeof client) => unknown) =>
    Promise.resolve(run(client))) as unknown as OnClient;
  const invoices: Record<string, string[]> = {
    first: ['i1', 'i2'],
    second: ['i3'],
    third: ['i4'],
    fourth: ['i5'],
  };
  const page = () =>
    readPageRows(Object.keys(invoices), 4, (row) =>
      looseCreditsOn(onClient, reads, 'invoice', invoices[row]!),
    );
  const together = Object.fromEntries(await page());
  assert.equal(asked, 1);
  assert.deepEqual(
    together,
    {
      first: [{ number: 'C-1', cents: '1250' }],
      second: [
        { number: 'C-1', cents: '7' },
        { number: 'C-2', cents: '400' },
      ],
      third: [{ number: 'A credit note', cents: '30' }],
      fourth: [],
    },
    'a row is told of a credit of another',
  );
  const alone = Object.fromEntries(
    await askingAlone(async () => {
      const found = new Map<string, unknown>();
      for (const [row, ids] of Object.entries(invoices))
        found.set(row, await looseCreditsOn(onClient, reads, 'invoice', ids));
      return found;
    }),
  );
  assert.deepEqual(alone, together);
});
