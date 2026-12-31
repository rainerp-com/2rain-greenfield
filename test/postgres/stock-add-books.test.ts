// postgres-suite: postgres-660 (estimate 80 s)
/**
 * STOCK-ADD-1 in a company that keeps its stock in the books, on PostgreSQL. By
 * hand: 10 found at 4.00 are 40.00; two taken off leave at the average, 8.00, so
 * 32.00 stays; two more found come in at that same average: 40.00 again.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { fulfillmentTable } from '../../packages/postgres-provider/src/fulfillment.js';
import { COMPANY } from '../agent/agent-world.js';
import { placeButtons } from '../helpers/as-saved.js';
import { withBooks } from '../helpers/cost-home-designs.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { firstStock } from '../helpers/first-stock-world.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  boxes,
  correcting,
  correctingPages,
  notSaidBefore,
  sentence,
  whileItWaits,
} from '../helpers/stock-correct-world.js';
import { nameStockSetupForDemoManager } from '../helpers/stock-setup-fixture.js';

test(
  'stock in the books: a number alone, and its cost where nobody knows it',
  { timeout: 300_000 },
  async (t) => {
    const authored = withBooks();
    placeButtons(['item', 'addStock'], ['item', 'takeOffStock'])(authored);
    await withEphemeralPostgres(
      'stock-add-books',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          authored,
          undefined,
          'stock-add-books',
          connection,
          pool,
        );
        try {
          const s = await firstStock(w as never, pool);
          const [tenantId, environmentId] = w.scope as [string, string];
          const boss = await w.runtime.entry.run(w.manager, (view) =>
            Promise.resolve(view.principalId),
          );
          await nameStockSetupForDemoManager(
            pool,
            { tenantId, environmentId },
            boss,
          );
          await openStockDifferences(pool, true, 'openingStock');
          await s.setUp();
          await pool.query(
            "UPDATE platform.inventory_posting_configurations SET adjustment_reason_requirement='codeOnly',revision=revision+1 WHERE legal_entity_id=$1",
            [COMPANY],
          );
          const c = correcting(w.runtime as never, COMPANY);
          const drills = await w.item('DRILL');
          const nails = await w.item('NAILS');
          const target = await governedStorageTarget();
          const pages = correctingPages(w.origin, COMPANY, 'manager');
          /** Over HTTP: the document as it is stored beside its review. */
          const said = async (
            way: 'addStock' | 'takeOffStock',
            typed: Readonly<Record<string, string>>,
          ) => {
            const { facts, yes } = await pages.look(way, nails, {
              ...typed,
              reason: 'THEFT',
              happened: 'Somebody took them',
            });
            const { done, words } = await yes();
            assert.ok(done, `${way} ${JSON.stringify(typed)}: ${words}`);
            assert.deepEqual(
              await notSaidBefore(pool, target, nails, way, facts),
              [],
              'STOCK-ADD-CURE the document holds what the review did not say',
            );
            return facts.get('What one costs');
          };
          const on = (
            way: 'addStock' | 'takeOffStock',
            answers: Readonly<Record<string, string>> | null,
          ) => c.read(way, drills, answers, 'manager');

          await t.test(
            'not open here yet: said before anything is typed',
            async () => {
              await openStockDifferences(pool, false);
              assert.match(
                sentence(await on('addStock', null)),
                /is not open here yet\. Nothing was changed/u,
              );
            },
          );
          await openStockDifferences(pool);
          const counts = await s.counts();

          await t.test('several places: the one chosen is said', async () => {
            assert.deepEqual(
              boxes(await c.read('addStock', nails, null, 'manager')),
              ['quantity', 'place', 'cost'],
            );
            const place = w.main;
            assert.equal(
              await said('addStock', {
                place,
                quantity: '2',
                cost: 'CAD 2.00',
              }),
              'CAD 2.00',
            );
            await said('takeOffStock', { place, quantity: '1' });
            await said('takeOffStock', { place, quantity: '1' });
            const places = target.entities.find(
              ({ entityId }) => entityId === 'northstar.app:entity.location',
            )!;
            await pool.query(
              `UPDATE ${fulfillmentTable(places)} SET ${places.archive.archivedAtColumn}=now() WHERE record_id<>$1`,
              [place],
            );
          });

          await t.test(
            'found, and nobody knows what one costs: asked',
            async () => {
              assert.deepEqual(boxes(await on('addStock', null)), [
                'quantity',
                'cost',
              ]);
              const without = await on('addStock', { quantity: '10' });
              assert.deepEqual(boxes(without), ['quantity', 'cost']);
              assert.match(
                (without as { problem: string }).problem,
                /Fill in “What one costs”/u,
              );
              const wrong = await on('addStock', {
                quantity: '10',
                cost: 'four',
              });
              assert.match(
                (wrong as { problem: string }).problem,
                /“four” is not what one costs/u,
              );
              const { seen, yes } = await c.look(
                'addStock',
                drills,
                { quantity: '10', cost: 'CAD 4.00' },
                'manager',
              );
              assert.match(
                JSON.stringify(seen),
                /CAD 40\.00 goes from 5200 5200 to Inventory/u,
              );
              assert.equal((await yes())?.kind, 'done');
              assert.deepEqual(await counts.balances(), {
                stock: 4000,
                differences: -4000,
              });
            },
          );

          await t.test('known by now: a number alone, both ways', async () => {
            for (const way of ['addStock', 'takeOffStock'] as const)
              assert.deepEqual(boxes(await on(way, null)), ['quantity']);
            const { seen, yes } = await c.look(
              'takeOffStock',
              drills,
              { quantity: '2' },
              'manager',
            );
            assert.match(
              JSON.stringify(seen),
              /CAD 8\.00 goes from Inventory to 5200 5200/u,
            );
            const key = randomUUID();
            const answers = await Promise.all([yes(key), yes(key)]);
            assert.deepEqual(
              answers.map((one) => one?.kind),
              ['done', 'done'],
              JSON.stringify(answers),
            );
            await s.agree('3200');
            await c.done('addStock', drills, { quantity: '2' }, 'manager');
            await s.agree('4000');
          });

          await t.test('the page books the same as the button', async () => {
            const { rows } = await pool.query<{ entry: string }>(
              `SELECT string_agg(l.side||' '||a.account_code||' '||l.amount::text,', ' ORDER BY l.side DESC,a.account_code) AS entry
                 FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                 JOIN platform.ledger_entries e USING (tenant_id,environment_id,company_id,entry_id)
                WHERE l.company_id=$1 GROUP BY e.entry_number ORDER BY e.entry_number`,
              [COMPANY],
            );
            await counts.post(
              await counts.adjustment([{ item: drills, quantity: '-2' }]),
            );
            const last = await pool.query<{ entry: string }>(
              `SELECT string_agg(l.side||' '||a.account_code||' '||l.amount::text,', ' ORDER BY l.side DESC,a.account_code) AS entry
                 FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
                 JOIN platform.ledger_entries e USING (tenant_id,environment_id,company_id,entry_id)
                WHERE l.company_id=$1 GROUP BY e.entry_number ORDER BY e.entry_number DESC LIMIT 1`,
              [COMPANY],
            );
            // Three of the nails before, and three of the drills.
            assert.equal(rows.length, 6);
            assert.equal(rows[4]!.entry, 'D 5200 800, C 1200 800');
            assert.equal(last.rows[0]!.entry, rows[4]!.entry);
            await s.agree('3200');
          });

          await t.test(
            'what it books changed since it was read: nothing',
            async () => {
              const { yes } = await c.look(
                'takeOffStock',
                drills,
                { quantity: '1' },
                'manager',
              );
              // Meanwhile all eight go, and eight others come in at 6.00 each.
              await c.done(
                'takeOffStock',
                drills,
                { quantity: '8' },
                'manager',
              );
              await c.done(
                'addStock',
                drills,
                { quantity: '8', cost: 'CAD 6.00' },
                'manager',
              );
              await s.agree('4800');
              const again = await yes();
              assert.equal(again?.kind, 'refused', JSON.stringify(again));
              assert.equal((again as { reason: string }).reason, 'changed');
              await s.agree('4800');
            },
          );

          await t.test(
            'what the review said is what is written, in the books too',
            async () => {
              assert.equal(
                await said('addStock', { quantity: '3', cost: 'CAD 2.00' }),
                'CAD 2.00',
              );
              // Known by now: nobody is asked what one costs, and it is not read.
              const more = { quantity: '1', cost: 'CAD 9.00' };
              assert.equal(await said('addStock', more), undefined);
              assert.equal(await said('takeOffStock', more), undefined);
              // 3 stand at 2.00 beside the drills.
              await s.agree('5400');
              await said('takeOffStock', { quantity: '3' });
              await s.agree('4800');
            },
          );

          await t.test('more than there is: said before the yes', async () => {
            assert.match(
              sentence(await on('takeOffStock', { quantity: '9' })),
              /^There are fewer there than you take off\. Nothing was changed\.$/u,
            );
            await s.agree('4800');
          });

          await t.test(
            'other figures behind the lock book nothing',
            async () => {
              const { yes } = await c.look(
                'takeOffStock',
                drills,
                { quantity: '1' },
                'manager',
              );
              const answer = await whileItWaits(
                pool,
                {
                  tenantId,
                  environmentId,
                  legalEntityId: COMPANY,
                  itemId: drills,
                  locationId: w.main,
                },
                yes,
                () =>
                  pool.query(
                    "UPDATE platform.ledger_accounts SET label='Broken and lost' WHERE company_id=$1 AND account_code='5200'",
                    [COMPANY],
                  ),
              );
              assert.equal(
                answer?.kind,
                'refused',
                'STOCK-ADD-1 it booked figures nobody read',
              );
              assert.equal((answer as { reason: string }).reason, 'changed');
              await s.agree('4800');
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
