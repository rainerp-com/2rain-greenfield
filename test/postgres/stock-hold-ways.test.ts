// postgres-suite: postgres-854 (estimate 170 s)
/**
 * LOT-TRACE-1: every way out of the built-in documents, by hand. Paint lots X
 * (10) and Y (10) and 10 rags without a number lie at one place. X is held.
 * An adjustment down, a transfer, a count, a hold for an order and a shipment
 * each refuse X and pass Y; a return to the supplier passes X only where the
 * hold allows it. Of 20 paints 10 are free. Two people at one moment: a posting
 * is before the hold or it is refused.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openDailyStock } from '../helpers/daily-stock-world.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { tickHolds } from '../helpers/stock-hold-world.js';
import { refused } from '../helpers/tracked-documents.js';
import {
  OTHER_PLACE,
  trackedStockWorld,
  words,
} from '../helpers/tracked-stock-world.js';

const ns = 'northstar.app';
const HELD = /INVENTORY_STOCK_HELD|is held since \d{4}-\d{2}-\d{2}/u;

test('LOT-TRACE-1 ways out', { timeout: 900_000 }, async (t) => {
  await withOrderEntryFixture(async (f) => {
    const w = await trackedStockWorld(f);
    const scope = {
      tenantId: f.app.runtime.identity.tenantId,
      environmentId: f.app.runtime.identity.environmentId,
    };
    const paint = await w.item('batch', 'Paint');
    const rag = await w.item('none', 'Rag');
    const manager = await f.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) => Promise.resolve(view.principalId),
    );
    await tickHolds(
      f.pool,
      [scope.tenantId, scope.environmentId],
      manager,
      f.scope,
      'hold',
      'release',
    );
    await openDailyStock(f.pool, scope, ['stockHold']);

    /** The functions as the app calls them: its login, its person. */
    const as = async <T>(
      run: (
        query: (sql: string, values: unknown[]) => Promise<T[]>,
      ) => Promise<T[]>,
      role = 'north_star_runtime',
    ): Promise<T[]> => {
      const db = await f.pool.connect();
      try {
        await db.query('BEGIN');
        await db.query(`SET LOCAL ROLE ${role}`);
        await db.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
          [scope.tenantId, scope.environmentId, manager],
        );
        const rows = await run(
          async (sql, values) => (await db.query(sql, values)).rows as T[],
        );
        await db.query('COMMIT');
        return rows;
      } catch (error) {
        await db.query('ROLLBACK');
        throw error;
      } finally {
        db.release();
      }
    };
    const hold = (
      what: { readonly lot: string } | { readonly place: string },
      supplier = false,
      company: string = f.scope,
    ) =>
      as((query) =>
        query('SELECT platform.stock_hold_set($1,$2,$3,$4,$5,$6)', [
          company,
          'lot' in what
            ? JSON.stringify([{ item: paint, lot: what.lot }])
            : '[]',
          'place' in what ? what.place : null,
          supplier,
          'Cracked seals',
          randomUUID(),
        ]),
      );
    const standing = async () =>
      (
        await f.pool.query<{ id: string }>(
          'SELECT hold_id::text AS id FROM platform.stock_holds h WHERE NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id)',
        )
      ).rows.map(({ id }) => id);
    const release = async () => {
      const ids = await standing();
      await as((query) =>
        query('SELECT platform.stock_hold_release($1,$2,$3,$4)', [
          f.scope,
          ids,
          'Tested, it is good',
          randomUUID(),
        ]),
      );
    };
    const post = async (
      type: 'adjustment' | 'transfer',
      lines: readonly (readonly [
        item: string,
        lot: string | null,
        quantity: string,
        from: string | null,
        to: string | null,
      ])[],
    ) => {
      const recordId = randomUUID();
      const at = new Date().toISOString();
      const header = await f.create(
        'inventory_transaction',
        {
          actor_id: 'fixture',
          effective_at: at,
          recorded_at: at,
          reason_code: 'SETUP',
          reason_narrative: 'By hand',
          source_id: recordId,
          source_type: 'inventoryTransaction',
          state: `${ns}:option.inventory_transaction_state_draft`,
          type: `${ns}:option.inventory_transaction_type_${type}`,
        },
        {},
        true,
        recordId,
      );
      for (const [index, [item, lot, quantity, from, to]] of lines.entries())
        await f.create(
          'inventory_transaction_line',
          {
            item_id: item,
            ...(from && { from_location_id: from }),
            ...(to && { to_location_id: to }),
            line_number: String(index + 1),
            quantity,
            unit_id: 'EA',
            ...(lot && { tracking_number: lot }),
          },
          { transaction: recordId },
        );
      return w.operate('inventory_transaction_post', header, 'manager');
    };
    const home = f.location;

    // Bought, so that a part of X can go back to the supplier.
    const order = await w.buy([
      [paint, '20', '3'],
      [rag, '10', '1'],
    ]);
    const [paints, rags] = order.lines as [string, string];
    await (
      await w.task(w.purchasePage(order.orderId), 'receive_lines_known', {
        receive_lines_location: home,
        receive_lines_currency: 'CAD',
        [`receive_lines_quantity@${paints}`]: '20',
        [`receive_lines_cost@${paints}`]: '3',
        [`receive_lines_numbers@${paints}`]: 'X = 10\nY = 10',
        [`receive_lines_quantity@${rags}`]: '10',
        [`receive_lines_cost@${rags}`]: '1',
      })
    ).confirm();
    assert.deepEqual(await w.stock(paint), { X: '10', Y: '10' });
    await hold({ lot: 'X' });

    await t.test(
      'an adjustment down and a transfer refuse it, and pass another lot',
      async () => {
        for (const [type, to] of [
          ['adjustment', null],
          ['transfer', OTHER_PLACE],
        ] as const) {
          const quantity = type === 'adjustment' ? '-1' : '1';
          assert.match(
            await refused(post(type, [[paint, 'X', quantity, home, to]])),
            HELD,
          );
          // Both or neither: a held line takes the other one with it.
          assert.match(
            await refused(
              post(type, [
                [paint, 'Y', quantity, home, to],
                [paint, 'X', quantity, home, to],
              ]),
            ),
            HELD,
          );
          await post(type, [[paint, 'Y', quantity, home, to]]);
        }
        assert.deepEqual(await w.stock(paint), {
          X: '10',
          Y: '8',
          'Y@other': '1',
        });
        // More of it may come in; that takes nothing away.
        await post('adjustment', [[paint, 'X', '1', null, home]]);
        assert.equal((await w.stock(paint)).X, '11');
      },
    );

    await t.test(
      'a count that finds less of it is refused, one that finds it all is not',
      async () => {
        const counted = (missing: string) =>
          w.count(home, (lines) =>
            Promise.resolve(
              new Map(
                lines.map(({ id, number, expected }) => [
                  id,
                  number === missing ? String(Number(expected) - 1) : expected,
                ]),
              ),
            ),
          );
        assert.match(await refused(counted('X')), HELD);
        await counted('Y');
        assert.deepEqual(await w.stock(paint), {
          X: '11',
          Y: '7',
          'Y@other': '1',
        });
      },
    );

    await t.test(
      'it is not offered, not reserved and not shipped',
      async () => {
        const offered = await f.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            f.app.runtime.stockNumbers.onHand(view, {
              company: f.scope,
              itemId: paint,
              locationId: home,
              asked: ['X'],
            }),
        );
        assert.ok(offered !== 'withheld');
        assert.equal(offered.held, 1);
        assert.deepEqual(
          offered.rows.map(({ number, free, held }) => [number, free, held]),
          [
            ['Y', '7', undefined],
            ['X', '0', true],
          ],
        );
        const ship = async (lot: string) => {
          const sale = await w.sell([[paint, '2']]);
          const line = sale.lines[0]!;
          const run = await w.task(w.salesPage(sale.orderId), 'ship_lines', {
            ship_lines_location: home,
            ship_lines_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
            ship_lines_reference: 'TRK-1',
            [`ship_lines_quantity@${line}`]: '2',
            [`ship_lines_numbers@${line}~${lot}`]: '2',
          });
          return /name="preparedId"/u.test(run.review)
            ? words(await run.confirm())
            : words(run.review);
        };
        await ship('X');
        assert.equal((await w.stock(paint)).X, '11', 'a held lot was shipped');
        const said = await ship('Y');
        assert.equal((await w.stock(paint)).Y, '5', said.slice(0, 600));
      },
    );

    await t.test(
      'back to the supplier only where the hold allows it',
      async () => {
        const check = (supplier: boolean) =>
          as(
            (query) =>
              query('SELECT north_star_internal.stock_hold_check($1,$2,$3)', [
                f.scope,
                JSON.stringify([
                  {
                    item: paint,
                    lot: 'X',
                    place: home,
                    places: [home],
                    quantity: '1',
                  },
                ]),
                supplier,
              ]),
            'north_star_module_runtime',
          );
        await assert.rejects(check(true), /stockHold\.held/u);
        await release();
        await hold({ lot: 'X' }, true);
        await check(true);
        await assert.rejects(check(false), /stockHold\.held/u);
        // A stricter hold beside it counts too.
        await hold({ lot: 'X' });
        assert.equal((await standing()).length, 2);
        await assert.rejects(check(true), /stockHold\.held/u);
      },
    );

    await t.test('a posting is before the hold, or it is refused', async () => {
      await release();
      for (let turn = 0; turn < 4; turn += 1) {
        const before = Number((await w.stock(paint)).X);
        const [taken, held] = await Promise.allSettled([
          post('adjustment', [[paint, 'X', '-1', home, null]]),
          hold({ lot: 'X' }),
        ]);
        assert.equal(held.status, 'fulfilled', JSON.stringify(held));
        const after = Number((await w.stock(paint)).X);
        assert.equal(after, taken.status === 'fulfilled' ? before - 1 : before);
        assert.match(
          await refused(post('adjustment', [[paint, 'X', '-1', home, null]])),
          HELD,
        );
        await release();
      }
    });

    await t.test(
      'a posting that is still open keeps the hold waiting',
      async () => {
        const db = await f.pool.connect();
        try {
          await db.query('BEGIN');
          await db.query('SET LOCAL ROLE north_star_module_runtime');
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
            [scope.tenantId, scope.environmentId, manager],
          );
          await db.query(
            'SELECT north_star_internal.stock_hold_check($1,$2,false)',
            [
              f.scope,
              JSON.stringify([
                {
                  item: paint,
                  lot: 'X',
                  place: home,
                  places: [home],
                  quantity: '1',
                },
              ]),
            ],
          );
          let done = false;
          const holding = hold({ lot: 'X' }).then(() => {
            done = true;
          });
          await new Promise((resolve) => setTimeout(resolve, 700));
          assert.equal(done, false, 'the hold slipped past an open posting');
          await db.query('COMMIT');
          await holding;
          assert.equal((await standing()).length, 1);
        } finally {
          db.release();
        }
      },
    );

    await t.test(
      'a place holds goods without a number, and the places inside it',
      async () => {
        await release();
        const entity = w.target.entities.find(
          ({ entityId }) => entityId === `${ns}:entity.location`,
        )!;
        const inside = w.target.relations.find(
          ({ relationId }) => relationId === `${ns}:relation.location_parent`,
        )!;
        await f.pool.query(
          `UPDATE north_star_module."${entity.physicalTableName}" SET "${inside.relationColumn.physicalName}"=$1 WHERE record_id=$2`,
          [home, OTHER_PLACE],
        );
        await hold({ place: home });
        for (const [item, lot, at] of [
          [rag, null, home],
          [paint, 'Y', OTHER_PLACE],
        ] as const)
          assert.match(
            await refused(post('adjustment', [[item, lot, '-1', at, null]])),
            HELD,
          );
        await post('adjustment', [[rag, null, '1', null, home]]);
        await release();
        await post('adjustment', [[rag, null, '-1', home, null]]);
      },
    );

    await t.test(
      'without the tick, closed, or in a company that is not theirs nothing is held',
      async () => {
        const other = randomUUID();
        await assert.rejects(
          hold({ lot: 'X' }, false, other),
          /stockHold\.denied/u,
        );
        await f.pool.query(
          "UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp() WHERE permission_id='northstar.roles:permission.holds_stock'",
        );
        await assert.rejects(hold({ lot: 'X' }), /stockHold\.denied/u);
        await f.pool.query(
          "UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id='northstar.roles:permission.holds_stock'",
        );
        await hold({ lot: 'X' });
        await openDailyStock(f.pool, scope, ['stockHold'], false);
        await assert.rejects(hold({ lot: 'Y' }), /stockHold\.notOpen/u);
        // What is held stays held while the part is closed, and can be let go.
        assert.match(
          await refused(post('adjustment', [[paint, 'X', '-1', home, null]])),
          HELD,
        );
        await release();
        await post('adjustment', [[paint, 'X', '-1', home, null]]);
      },
    );
  });
});
