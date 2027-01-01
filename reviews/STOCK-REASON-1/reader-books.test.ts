/**
 * READ-STOCK-REASON-1, the reader's own case (copy into test/postgres to run):
 * stock in the books, by hand to the cent: three at 0.333333 are 1.00 and leave
 * one by one until nothing stands; a closed day; goods whose cost still waits.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { placeButtons } from '../helpers/as-saved.js';
import { withBooks } from '../helpers/cost-home-designs.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { firstStock } from '../helpers/first-stock-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { correcting, sentence } from '../helpers/stock-correct-world.js';
import { nameStockSetupForDemoManager } from '../helpers/stock-setup-fixture.js';

test('the reader: in the books', { timeout: 300_000 }, async () => {
  const authored = withBooks();
  placeButtons(['item', 'addStock'], ['item', 'takeOffStock'])(authored);
  await withEphemeralPostgres(
    'reader-books',
    async ({ connection, pool }) => {
      const w = await partForRecordService(authored, undefined, 'reader-books', connection, pool);
      try {
        const s = await firstStock(w as never, pool);
        const [tenantId, environmentId] = w.scope as [string, string];
        const boss = await w.runtime.entry.run(w.manager, (view) => Promise.resolve(view.principalId));
        await nameStockSetupForDemoManager(pool, { tenantId, environmentId }, boss);
        await openStockDifferences(pool, true, 'openingStock');
        await s.setUp();
        await pool.query(
          "UPDATE platform.inventory_posting_configurations SET adjustment_reason_requirement='codeOnly' WHERE legal_entity_id=$1",
          [COMPANY],
        );
        await openStockDifferences(pool);
        const c = correcting(w.runtime as never, COMPANY);
        const place = w.main;
        const corks = await w.item('CORKS');
        const read = (way: 'addStock' | 'takeOffStock', answers: Record<string, string>) =>
          c.read(way, corks, { place, ...answers }, 'manager');
        const stock = async () =>
          (
            await pool.query<{ n: string }>(
              "SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS n FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id) WHERE a.account_code='1200' AND l.company_id=$1",
              [COMPANY],
            )
          ).rows[0]!.n;
        const ins = await c.look('addStock', corks, { place, quantity: '3', cost: 'CAD 0.333333' }, 'manager');
        console.log('OUT in', JSON.stringify(ins.seen).match(/CAD [^"]*/u)?.[0]);
        assert.equal((await ins.yes())?.kind, 'done');
        const seen = [await stock()];
        for (let i = 0; i < 3; i += 1) {
          await c.done('takeOffStock', corks, { place, quantity: '1' }, 'manager');
          seen.push(await stock());
        }
        console.log('OUT stands', seen.join(' '));
        assert.equal(Number(seen.at(-1)), 0);
        await c.done('addStock', corks, { place, quantity: '4', cost: 'CAD 2.00' }, 'manager').catch(async () => {
          await c.done('addStock', corks, { place, quantity: '4' }, 'manager');
        });
        const before = await stock();

        // A closed day: before the yes, and between the review and the yes.
        const open = await c.look('takeOffStock', corks, { place, quantity: '1' }, 'manager');
        const close = (day: string) =>
          setClosedThroughAsOwner(pool, `UPDATE platform.ledger_companies SET closed_through=${day} WHERE company_id=$1`, [COMPANY]);
        await close('current_date+1');
        const late = await open.yes();
        console.log('OUT closed at the yes', sentence(late));
        console.log('OUT closed', sentence(await read('takeOffStock', { quantity: '1' })));
        assert.equal(await stock(), before);
        await close('NULL');

        // The kernel says the cost of these goods still waits for the books.
        await pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.stock_ship_relief(t uuid, e uuid, c uuid, tx uuid) RETURNS text
          LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END $$`);
        console.log('OUT waits', sentence(await read('takeOffStock', { quantity: '1' })));
        console.log('OUT waits, too many', sentence(await read('takeOffStock', { quantity: '9' })));
        assert.equal(await stock(), before);
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
