// postgres-suite: postgres-730 (estimate 150 s)
/**
 * ONE-SHOP-ROLE-1 for goods, on a list of depots every company shares: 400.00 of
 * goods went from North's shelf, 250.00 from South's. They stand on an account
 * of ordinary costs, so only the door that booked them says that they are goods.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import {
  goodsMarksDesign,
  goodsMarksWorld,
} from '../helpers/goods-marks-world.js';
import {
  ownResults,
  withManagers,
  words,
} from '../helpers/own-result-world.js';
import type { MarksWorld } from '../helpers/result-marks-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'goods of one depot: their cost is told to who may read costs, and to nobody else',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'own-result-goods',
      async ({ connection, pool }) => {
        const w = await goodsMarksWorld(
          'own-result-goods',
          connection,
          pool,
          withManagers(goodsMarksDesign()) as never,
        );
        try {
          const scope = await w.runtime.entry.run(w.manager, (view) =>
            Promise.resolve([view.tenantId, view.environmentId]),
          );
          const o = await ownResults({
            pool,
            scope,
            app: w.runtime,
            world: w.world,
          } as unknown as MarksWorld);
          const { North, South } = w.names;
          const [pump, hose] = [await w.item('PUMP'), await w.item('HOSE')];
          const north = await w.shelfOf('NORTH', North);
          const south = await w.shelfOf('SOUTH', South);
          await w.shelfAt(north, [[pump, '10', '40']]);
          await w.shelfAt(south, [[hose, '5', '50']]);
          await w.takeFrom(await w.jobFor('Sale 1', null, [[pump, '10']]), [
            north,
          ]);
          await w.takeFrom(await w.jobFor('Sale 2', null, [[hose, '5']]), [
            south,
          ]);
          assert.deepEqual(await w.byShop(), { North: 40000, South: 25000 });
          // As if the company booked goods used on an account of plain costs.
          await pool.query(
            `UPDATE platform.ledger_accounts SET kind_role_id='northstar.ledger:role.expense' WHERE kind_role_id='northstar.ledger:role.cost_of_sales'`,
          );
          await o.named(North);
          const at = { company: COMPANY, kind: 'shop' };

          await t.test(
            'without the right to read costs: no figure',
            async () => {
              const back = await o.give(COMPANY);
              const said = words((await o.page(at)).html);
              assert.match(said, /My result: North/u);
              assert.match(said, /Total costs \| not shown for your role/u);
              assert.match(said, /Result \| not shown for your role/u);
              assert.doesNotMatch(said, /400|250|650/u, 'the goods are told');
              await back();
            },
          );

          await t.test('with it: 400.00, and never the 250.00', async () => {
            const reads = await o.run((view) =>
              (
                view.projections.query.payload as unknown as {
                  queries: { permissionId: string }[];
                }
              ).queries.map(({ permissionId }) => permissionId),
            );
            await o.give(
              COMPANY,
              ['ownResult'],
              [...new Set(reads)].filter((id) => id.endsWith('_read')),
            );
            const said = words((await o.page(at)).html);
            assert.match(said, /Total costs \| 400\.00/u);
            assert.match(said, /Result \| -400\.00/u);
            assert.doesNotMatch(said, /250|650/u, 'another depot is told');
          });
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
