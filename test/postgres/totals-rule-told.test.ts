// postgres-suite: postgres-768 (estimate 120 s)
/**
 * TOTALS-RULE-1 on PostgreSQL: who is told what is left. The limit holds for
 * everybody. The figures are told as the page of the record tells them: not to
 * a person who sees only the records that name them, whose page has no total.
 * What others took is not said. An amount a limit counts cannot be hidden.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  entity,
  field,
  relation,
  roleReadsRelease,
  shop,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';

const POOL = 'custom_pool';
const DRAW = 'custom_draw';
const SPARE = 'custom_spare_draw';
const amount = {
  label: 'Quantity',
  type: 'decimal',
  scale: 2,
  required: true,
};
const record = (label: string, more: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const link = (from: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: entity(from),
  target,
  label,
});
const total = (label: string, from: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(POOL),
  value: {
    kind: 'total',
    label,
    relationId: relation(`${from}_pool`),
    operator: 'sum',
    aggregandFieldId: field(`${from}_quantity`),
    showOn: ['page'],
  },
});
const limit = (taken: string, message: string) => ({
  kind: 'declareTakenLimit',
  entity: entity(POOL),
  total: field(`${POOL}_${taken}`),
  atMost: field(`${POOL}_quantity`),
  message,
});

const TYPES = [
  record('Pool', [amount]),
  record('Draw', [amount]),
  record('Spare draw', [amount]),
  link(DRAW, entity(POOL), 'Pool'),
  link(SPARE, entity(POOL), 'Pool'),
  link(DRAW, entity('party'), 'Taker'),
  total('Drawn', DRAW),
  total('Spared', SPARE),
];

test('an amount a limit counts is never hidden, in either order', () => {
  const spared = limit('spared', 'The spare pool has no more.');
  const hiding = {
    kind: 'declareRoleReads',
    roleKey: TECHNICIAN,
    entity: entity(SPARE),
    hiddenFields: [field(`${SPARE}_quantity`)],
  };
  const refusal = /“Quantity” cannot be hidden from “Technician”/u;
  assert.match(String(shop(...TYPES, spared, hiding).said), refusal);
  assert.match(String(shop(...TYPES, hiding, spared).said), refusal);
});

test('what is left is told as the page tells it', { timeout: 600_000 }, (t) =>
  withEphemeralPostgres(
    'totals-rule-told',
    async ({ connection }) => {
      const release = roleReadsRelease(
        ...TYPES,
        limit('drawn', 'The pool has no more.'),
        {
          kind: 'declareRoleReads',
          roleKey: TECHNICIAN,
          entity: entity(DRAW),
          hiddenFields: [],
          ownBy: relation(`${DRAW}_taker`),
        },
      );
      const url = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      // Served as the application is: it says that no policy narrows a read.
      const runtime = await startRuntime(url, 'totals-rule-told', {
        compiledApplication: release,
      });
      const w = await roleReadsWorldOf('totals-rule-told', release, {
        ...worldOver(
          runtime,
          String(connection.database),
          url,
          'totals-rule-told',
        ),
        close: () => runtime.close(),
      } as never);
      try {
        const pool = await w.made(POOL, { name: 'Pegs', quantity: '500' });
        await w.made(DRAW, { name: 'May', quantity: '480' }, { pool });
        const take = (who: typeof w.ana, quantity: string) =>
          w
            .made(
              DRAW,
              { name: 'June', quantity },
              { pool, taker: who.worker },
              who,
            )
            .then(
              () => 'done',
              (error: Error) => error.message,
            );

        await t.test('who sees all is told the figures', async () => {
          assert.match(
            await take(w.ana, '21'),
            /The pool has no more\. Pegs: 20 is left: “Quantity” is 500 and “Drawn” is 480 already\./u,
          );
        });
        await t.test(
          'who sees only their own is stopped without one',
          async () => {
            const stopped = await take(w.ben, '21');
            assert.match(stopped, /The pool has no more\./u);
            assert.doesNotMatch(stopped, /is left|480|500|Pegs/u);
            assert.equal(await take(w.ben, '20'), 'done');
            assert.match(await take(w.ben, '1'), /The pool has no more\./u);
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
