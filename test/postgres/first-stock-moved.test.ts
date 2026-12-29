// postgres-suite: postgres-855 (estimate 50 s)
/**
 * FIRST-STOCK-1 on PostgreSQL: a company that never keeps its stock in the books
 * counts pieces as before, though the accounts could be chosen. Once stock has
 * moved they cannot be any more: that is said before the yes, and refused past it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withoutOrders, withPurchases } from '../helpers/cost-home-designs.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { CHOSEN, firstStock } from '../helpers/first-stock-world.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { nameStockSetupForDemoManager } from '../helpers/stock-setup-fixture.js';

test(
  'FIRST-STOCK-1: without the books nothing changes, and stock that moved stays out of them',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'first-stock-moved',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          withPurchases(withoutOrders()),
          undefined,
          'first-stock-moved',
          connection,
          pool,
        );
        try {
          const s = await firstStock(w, pool);
          const [tenantId, environmentId] = w.scope as [string, string];
          await nameStockSetupForDemoManager(
            pool,
            { tenantId, environmentId },
            await w.runtime.entry.run(w.manager, (view) =>
              Promise.resolve(view.principalId),
            ),
          );
          const c = await s.counts();
          await openStockDifferences(pool, true, 'openingStock');
          const item = await w.item('PUMP');
          const before = await s.review(CHOSEN);
          assert.ok(before?.kind === 'reviewed');
          const counted = async (physical: string) => {
            const step = await c.reviewed([{ item, physical }]);
            assert.equal(await c.preview(step), null, 'a cost is asked for');
            const done = await c.confirm(step, null);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.deepEqual(await c.entry(step.recordId), []);
          };
          await t.test('pieces are counted without a cost', async () => {
            await counted('10');
          });
          await t.test('and the accounts come too late', async () => {
            assert.deepEqual(await s.offered(), []);
            const shown = await s.review(CHOSEN);
            assert.ok(shown?.kind === 'refused');
            assert.match(
              shown.message,
              /^Stock has moved in this company already, so it can no longer be kept in the books\./u,
            );
            // A yes from before the count, sent after it.
            assert.match(
              await s.confirm(before.inputs),
              /stockAccounting\.nonEmpty/u,
              'stock without a cost came into the books',
            );
            assert.deepEqual(await s.stored(), []);
          });
          await t.test('counting goes on', async () => {
            await counted('9');
            const { rows } = await pool.query(
              'SELECT FROM platform.ledger_entries',
            );
            assert.equal(rows.length, 0);
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
