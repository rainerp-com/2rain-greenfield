// postgres-suite: postgres-242 (estimate 110 s)
/**
 * INTERCO-STOCK-1: lots, serial numbers and companies that keep no stock in
 * their books. A number that went over is found once, in the company that has
 * it, with its history in both.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY as SHOP } from '../agent/agent-world.js';
import {
  companyMoves,
  HUT,
  RENTAL,
  VAN,
} from '../helpers/company-move-world.js';
import { openStockDifferences } from '../helpers/count-books-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';

test(
  'numbers go over with their history, and pieces without books',
  { timeout: 600_000 },
  async (t) =>
    withStockDocuments(
      'part',
      async (w) => {
        const { pool, scope } = w;
        const p = await partReturns(w, true);
        const m = await companyMoves(w, p);
        await m.company(RENTAL, 'Rental', true);
        await m.company(VAN, 'Van', false);
        await m.company(HUT, 'Hut', false);
        await m.pair(SHOP, RENTAL);
        const pump = await m.numbered('unit', [SHOP, RENTAL, VAN, HUT]);
        await m.receiveIn(SHOP, pump, [
          { quantity: '1', unitCost: '400', number: 'P-1' },
          { quantity: '1', unitCost: '600', number: 'P-2' },
        ]);
        /** [company, quantity] of every movement of a number, oldest first. */
        const history = async (item: string, number: string) => {
          const entity = w.f.storage.entities.find((e) => e.factStorage)!;
          const cols = entity.factStorage!.fieldColumns;
          const tracked = entity.columns.find((c) =>
            c.canonicalFieldId.endsWith(
              ':field.inventory_movement_tracking_number',
            ),
          )!.physicalName;
          const { rows } = await pool.query<{ c: string; q: string }>(
            `SELECT legal_entity_id::text AS c,"${cols.quantityDelta}"::float8::text AS q FROM north_star_module."${entity.physicalTableName}"
              WHERE "${cols.itemId}"::text=$1 AND "${tracked}"=$2 ORDER BY "${cols.recordedAt}",2`,
            [item, number],
          );
          return rows.map((r) => [r.c, Number(r.q)]);
        };

        await t.test(
          'a serial number is found once, where it went',
          async () => {
            await m.refused(
              m.goods(SHOP, RENTAL, [{ item: pump, quantity: '1' }]),
              /is followed by lot or serial number\. Enter the number/u,
            );
            await m.refused(
              m.goods(SHOP, RENTAL, [
                { item: pump, quantity: '1', number: 'P-9' },
              ]),
              /DEFAULT does not have that much of Pump unit P-9/u,
            );
            const { shown, moved } = await m.move(
              m.goods(SHOP, RENTAL, [
                { item: pump, quantity: '1', number: 'p-1' },
              ]),
            );
            assert.equal(shown.lines[0]!.number, 'P-1');
            assert.equal(await m.onHand(SHOP, pump), 1);
            assert.equal(await m.onHand(RENTAL, pump), 1);
            const went = await history(pump, 'P-1');
            assert.equal(went.length, 3);
            assert.deepEqual(went[0], [SHOP, 1]);
            assert.deepEqual(
              went.slice(1).sort((a, b) => Number(a[1]) - Number(b[1])),
              [
                [SHOP, -1],
                [RENTAL, 1],
              ],
            );
            await m.agrees(SHOP, 'after the pump');
            await m.agrees(RENTAL, 'after the pump');
            // It went on: by name, and nothing comes back.
            await m.move(
              m.goods(RENTAL, SHOP, [
                { item: pump, quantity: '1', number: 'P-1' },
              ]),
            );
            await m.refused({ undoes: moved.moveId }, /P-1/u);
          },
        );

        await t.test('a held number never leaves', async () => {
          const letGo = await m.hold(pump, '1', 'P-2');
          await m.refused(
            m.goods(SHOP, RENTAL, [
              { item: pump, quantity: '1', number: 'P-2' },
            ]),
            /P-2 .*is held for/u,
          );
          await letGo();
        });

        const paint = await m.numbered('batch', []);
        await t.test('the expiry date of a lot goes with it', async () => {
          await openStockDifferences(pool, true, 'lotExpiry');
          await m.receiveIn(SHOP, paint, [
            { quantity: '10', unitCost: '2', number: 'L-1' },
          ]);
          const who = await w.runtime.entry.run(
            w.manager,
            async (view) => view.principalId,
          );
          const dated = (company: string, until: string) =>
            pool.query(
              `INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,principal_id,lot,expires_on)
               VALUES ($1,$2,$3,$4,$5,'L-1',$6)`,
              [scope.t, scope.e, company, paint, who, until],
            );
          for (const company of [SHOP, RENTAL])
            await pool.query(
              `INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id)
               VALUES ($1,$2,$3,'lotExpiry',$4,true,$5)`,
              [scope.t, scope.e, company, paint, who],
            );
          await dated(SHOP, '2030-05-31');
          const four = m.goods(SHOP, RENTAL, [
            { item: paint, quantity: '4', number: 'L-1' },
          ]);
          await m.move(four);
          const { rows } = await pool.query<{ d: string }>(
            "SELECT to_char(expires_on,'YYYY-MM-DD') AS d FROM platform.stock_lot_dates WHERE company_id=$1 AND item_id=$2",
            [RENTAL, paint],
          );
          assert.deepEqual(rows, [{ d: '2030-05-31' }]);
          await dated(RENTAL, '2031-01-31');
          await m.refused(
            four,
            /Pump batch L-1 has one expiry date in DEFAULT and another in RENTAL/u,
          );
        });

        await t.test(
          'neither keeps stock in its books: pieces move, no entry',
          async () => {
            const bolt = await p.newItem();
            await m.adjust(VAN, bolt, '10');
            const before = await m.everything();
            const { shown, moved } = await m.move(
              m.goods(VAN, HUT, [{ item: bolt, quantity: '3' }]),
            );
            assert.deepEqual(
              [shown.books, shown.entries, shown.total, shown.lines[0]!.cost],
              [false, null, null, null],
            );
            assert.match(shown.told.join(' '), /without a known cost/u);
            assert.equal(await m.onHand(VAN, bolt), 7);
            assert.equal(await m.onHand(HUT, bolt), 3);
            const after = await m.everything();
            assert.deepEqual(
              [after.entries, after.outcomes, after.facts],
              [before.entries, before.outcomes, before.facts],
            );
            await m.refused(
              m.goods(VAN, HUT, [{ item: bolt, quantity: '8' }]),
              /VAN does not have that much of/u,
            );
            await m.adjust(HUT, bolt, '-1');
            await m.refused(
              { undoes: moved.moveId },
              /is no longer at .* in HUT: it has moved on since/u,
            );
            await m.adjust(HUT, bolt, '1');
            await m.move({ undoes: moved.moveId });
            assert.equal(await m.onHand(VAN, bolt), 10);
            assert.equal(await m.onHand(HUT, bolt), 0);
          },
        );

        await t.test(
          'a serial number without books, there and back',
          async () => {
            await m.adjust(HUT, pump, '1', 'P-7');
            const { moved } = await m.move(
              m.goods(HUT, VAN, [{ item: pump, quantity: '1', number: 'P-7' }]),
            );
            assert.equal(await m.onHand(HUT, pump), 0);
            assert.equal(await m.onHand(VAN, pump), 1);
            await m.move({ undoes: moved.moveId });
            assert.equal(await m.onHand(HUT, pump), 1);
            assert.equal((await history(pump, 'P-7')).length, 5);
          },
        );
      },
      true,
      'purchases',
    ),
);
