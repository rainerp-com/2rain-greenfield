// postgres-suite: postgres-855 (estimate 50 s)
/**
 * FIRST-STOCK-1 on PostgreSQL: a company that never keeps its stock in the books
 * counts pieces as before, though the accounts could be chosen. Once stock has
 * moved they cannot be any more: that is said before the yes, and refused past it.
 * The first count says so once, before its press. And while no record type takes or
 * brings in stock, a move between own companies is refused before a form is filled.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { companyMoveEngines } from '../../packages/postgres-provider/src/company-move-step.js';
import { COMPANY } from '../agent/agent-world.js';
import { companyMoves, VAN } from '../helpers/company-move-world.js';
import { withoutOrders, withPurchases } from '../helpers/cost-home-designs.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { CHOSEN, firstStock } from '../helpers/first-stock-world.js';
import { ns } from '../helpers/part-for-record-designs.js';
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
          const FIRST =
            "Do you want this company's stock in the books? Choose the two accounts first; after the first count it is no longer possible.";
          const counted = async (physical: string, first = false) => {
            const step = await c.reviewed([{ item, physical }]);
            const shown = await c.preview(step);
            if (first) {
              assert.ok(shown?.kind === 'preview', JSON.stringify(shown));
              assert.equal(shown.summary, FIRST);
              assert.equal(shown.carries, undefined);
              assert.deepEqual(
                shown.rows.map((row) => row.slice(1)),
                [['Sample PUMP', `${physical} EA`]],
              );
            } else assert.equal(shown, null, 'a cost is asked for');
            const done = await c.confirm(step, null);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.deepEqual(await c.entry(step.recordId), []);
          };
          await t.test('pieces are counted without a cost', async () => {
            // Opening stock entered as an adjustment is asked the same.
            const opening = await c.preview(
              await c.adjustment([{ item, quantity: '10' }], 'OPENING'),
            );
            assert.ok(opening?.kind === 'preview', JSON.stringify(opening));
            assert.equal(opening.summary, FIRST);
            await counted('10', true);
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
          await t.test(
            'goods between own companies: what is missing is said first',
            async () => {
              const scoped = async <T>(run: (db: PoolClient) => Promise<T>) => {
                const db = await pool.connect();
                try {
                  await db.query('BEGIN');
                  await db.query(
                    "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
                    w.scope,
                  );
                  const answer = await run(db);
                  await db.query('COMMIT');
                  return answer;
                } finally {
                  db.release();
                }
              };
              const m = await companyMoves(
                {
                  ...w,
                  ns,
                  pool,
                  location: w.main,
                  scope: { t: tenantId, e: environmentId },
                } as never,
                { scoped } as never,
              );
              await m.company(VAN, 'Van', false);
              await m.open();
              const LACKS =
                /^Goods cannot be moved between your companies yet: no record type of your design takes stock or brings it in\. In Customize, /u;
              const [send] = companyMoveEngines({
                moves: w.runtime.companyMoves,
                queryGateway: w.runtime.queryGateway,
              });
              const asked = await w.runtime.entry.run(w.manager, (view) =>
                send!.read(view, { company: COMPANY } as never, {}, {
                  filled: false,
                  search: {},
                } as never),
              );
              assert.ok(asked?.kind === 'refused', JSON.stringify(asked));
              assert.match(asked.sentence!, LACKS);
              // And a form that was filled in all the same moves nothing.
              await m.refused(
                m.goods(COMPANY, VAN, [{ item, quantity: '1' }]),
                LACKS,
              );
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
