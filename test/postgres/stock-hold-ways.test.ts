// postgres-suite: postgres-758 (estimate 170 s)
/**
 * LOT-TRACE-1: every way out of the built-in documents, by hand. Paint lots X
 * (10) and Y (10) and 10 rags without a number lie at one place. X is held.
 * An adjustment down, a transfer, a count, a hold for an order and a shipment
 * each refuse X and pass Y; a return to the supplier passes X only where the
 * hold allows it. Of 20 paints 10 are free. Two people at one moment: a posting
 * is before the hold or it is refused.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { traceGoods } from '../../packages/postgres-provider/src/stock-trace.js';
import { SHIP_TO } from '../agent/arrange.js';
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
      what:
        | { readonly lot: string; readonly item?: string }
        | { readonly place: string },
      supplier = false,
      company: string = f.scope,
    ) =>
      as((query) =>
        query('SELECT platform.stock_hold_set($1,$2,$3,$4,$5,$6)', [
          company,
          'lot' in what
            ? JSON.stringify([{ item: what.item ?? paint, lot: what.lot }])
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
      if (ids.length === 0) return;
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

    const tick = (mark: string, on: boolean) =>
      f.pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'clock_timestamp()'}
          WHERE permission_id='northstar.roles:permission.'||$1::text`,
        [mark],
      );
    await t.test(
      'an adjustment down refuses it, and passes another lot',
      async () => {
        assert.match(
          await refused(post('adjustment', [[paint, 'X', '-1', home, null]])),
          HELD,
        );
        // Both or neither: a held line takes the other one with it.
        assert.match(
          await refused(
            post('adjustment', [
              [paint, 'Y', '-1', home, null],
              [paint, 'X', '-1', home, null],
            ]),
          ),
          HELD,
        );
        await post('adjustment', [[paint, 'Y', '-1', home, null]]);
        assert.deepEqual(await w.stock(paint), { X: '10', Y: '9' });
        // More of it may come in; that takes nothing away.
        await post('adjustment', [[paint, 'X', '1', null, home]]);
        assert.equal((await w.stock(paint)).X, '11');
      },
    );

    await t.test(
      'who may hold collects it: it stays held where it arrives; nobody else moves it',
      async () => {
        const putty = await w.item('batch', 'Putty');
        await post('adjustment', [[putty, 'M', '3', null, home]]);
        await hold({ item: putty, lot: 'M' });
        // What is not held is moved by whoever may move stock.
        await post('transfer', [[paint, 'Y', '1', home, OTHER_PLACE]]);
        try {
          await tick('holds_stock', false);
          assert.match(
            await refused(
              post('transfer', [[putty, 'M', '1', home, OTHER_PLACE]]),
            ),
            /Only somebody who may hold stock moves it/u,
          );
          await tick('holds_stock', true);
          await post('transfer', [[putty, 'M', '1', home, OTHER_PLACE]]);
          assert.deepEqual(await w.stock(putty), { M: '2', 'M@other': '1' });
          assert.match(
            await refused(
              post('adjustment', [[putty, 'M', '-1', OTHER_PLACE, null]]),
            ),
            HELD,
          );
        } finally {
          await tick('holds_stock', true);
        }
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
        const before = await w.stock(paint);
        await counted('Y');
        assert.deepEqual(await w.stock(paint), {
          ...before,
          Y: String(Number(before.Y) - 1),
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
          // After a COMMIT it does nothing; else nobody gets this one open.
          await db.query('ROLLBACK');
          db.release();
        }
      },
    );

    await t.test(
      'a hold waits two seconds at most, and lets the others go on',
      async () => {
        await release();
        const db = await f.pool.connect();
        try {
          await db.query('BEGIN');
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [scope.tenantId, scope.environmentId],
          );
          // A long posting is under way in this company.
          await db.query(
            'SELECT north_star_internal.stock_hold_lock($1,false)',
            [f.scope],
          );
          const began = performance.now();
          const waiting = hold({ lot: 'X' }).catch((error: unknown) => error);
          await new Promise((resolve) => setTimeout(resolve, 300));
          // A third person's posting stands behind the hold, and gets through.
          await post('adjustment', [[paint, 'Y', '-1', home, null]]);
          assert.match(String(await waiting), /stockHold\.busy/u);
          const took = performance.now() - began;
          assert.ok(took > 1_500 && took < 6_000, `${String(took)} ms`);
          assert.deepEqual(await standing(), []);
        } finally {
          await db.query('ROLLBACK');
          db.release();
        }
      },
    );

    await t.test(
      'held stock covers no reservation: the rest is not taken from under it',
      async () => {
        const now = await w.stock(paint);
        for (const [lot, wanted] of [
          ['X', 6],
          ['Y', 4],
        ] as const) {
          const more = wanted - Number(now[lot] ?? 0);
          if (more !== 0)
            await post('adjustment', [
              [
                paint,
                lot,
                String(more),
                more < 0 ? home : null,
                more < 0 ? null : home,
              ],
            ]);
        }
        const sale = await w.sell([[paint, '4']]);
        const line = sale.lines[0]!;
        const id = `${ns}:dataset.fulfillment_lines`;
        const kept = w.target.entities.find(
          ({ entityId }) => entityId === `${ns}:entity.reservation`,
        )!;
        const before = await f.pool.query<{ id: string }>(
          `SELECT record_id::text AS id FROM north_star_module."${kept.physicalTableName}"`,
        );
        const at = new URL(w.salesPage(sale.orderId));
        at.searchParams.set('dataset', id);
        at.searchParams.set('selected', line);
        at.searchParams.set(`select:${id}`, line);
        await (
          await w.task(at.href, 'reserve_stock', {
            quantity: '4',
            location: home,
            reserve_number: 'Y',
          })
        ).confirm();
        // As it was kept before this item had lots: for no number.
        const lot = kept.columns.find(({ canonicalFieldId }) =>
          canonicalFieldId.endsWith(':field.reservation_tracking_number'),
        )!;
        const { rows: reserved } = await f.pool.query<{ id: string }>(
          `UPDATE north_star_module."${kept.physicalTableName}" SET "${lot.physicalName}"=NULL
            WHERE record_id<>ALL($1::uuid[]) RETURNING record_id::text AS id`,
          [before.rows.map((row) => row.id)],
        );
        assert.equal(reserved.length, 1);
        await hold({ lot: 'X' });
        // Ten are here and four are reserved, yet only the four of Y can go.
        assert.match(
          await refused(post('adjustment', [[paint, 'Y', '-1', home, null]])),
          /would be missing for a reservation/u,
        );
        // More of the held lot helps nobody; more of the other one does.
        await post('adjustment', [[paint, 'X', '1', null, home]]);
        await post('adjustment', [[paint, 'Y', '1', null, home]]);
        await post('adjustment', [[paint, 'Y', '-1', home, null]]);
        // The order itself takes what is reserved for it.
        const slip = await f.create(
          'shipment',
          {
            state: `${ns}:option.shipment_state_draft`,
            kind: `${ns}:option.shipment_kind_initial`,
            effective_at: new Date().toISOString(),
            location_id: home,
            ...SHIP_TO,
            reason_code: 'SHIP',
            reason_narrative: 'Arranged',
            shipping_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
            shipping_reference: 'TRK-2',
          },
          { order: sale.orderId },
        );
        await f.create(
          'shipment_line',
          {
            line_number: '1',
            item_id: paint,
            quantity: '4',
            unit_id: 'EA',
            reversal_of_movement_id: null,
            tracking_number: 'Y',
          },
          {
            shipment: slip.recordId,
            order_line: line,
            reservation: reserved[0]!.id,
          },
        );
        await w.operate('shipment_post', slip);
        const left = await w.stock(paint);
        assert.equal(left.X, '7');
        assert.ok(!left.Y || left.Y === '0', JSON.stringify(left));
        await release();
        await post('adjustment', [[paint, 'Y', '3', null, home]]);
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
        // Out of a held place goods go only to a place that is held as well.
        await hold({ place: OTHER_PLACE });
        await post('transfer', [[rag, null, '2', home, OTHER_PLACE]]);
        assert.match(
          await refused(
            post('transfer', [[rag, null, '1', OTHER_PLACE, home]]),
          ),
          /It may be moved only to a place that is held as well/u,
        );
        await hold({ place: home });
        await post('transfer', [[rag, null, '2', OTHER_PLACE, home]]);
        await release();
        // A number that may go back to the supplier does not leave a place
        // that lets nothing go back: it would be held less than it was.
        const glaze = await w.item('batch', 'Glaze');
        await post('adjustment', [[glaze, 'G', '2', null, home]]);
        await hold({ place: home });
        await hold({ item: glaze, lot: 'G' }, true);
        const out = [[glaze, 'G', '1', home, OTHER_PLACE]] as const;
        // The other place lies inside the held one: it is held there as well.
        await post('transfer', out);
        await f.pool.query(
          `UPDATE north_star_module."${entity.physicalTableName}" SET "${inside.relationColumn.physicalName}"=NULL WHERE record_id=$1`,
          [OTHER_PLACE],
        );
        assert.match(
          await refused(post('transfer', out)),
          /It may be moved only to a place that is held as well/u,
        );
        await hold({ item: glaze, lot: 'G' });
        await post('transfer', out);
        await release();
        await post('adjustment', [[rag, null, '-1', home, null]]);
      },
    );

    await t.test(
      'a customer who sent some of it back, or all of it, stays in the trace with how much',
      async () => {
        await release();
        const primer = await w.item('batch', 'Primer');
        await post('adjustment', [[primer, 'P', '20', null, home]]);
        const sold = async (quantity: string, back: string) => {
          const sale = await w.sell([[primer, quantity]]);
          const line = sale.lines[0]!;
          await (
            await w.task(w.salesPage(sale.orderId), 'ship_lines', {
              ship_lines_location: home,
              ship_lines_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
              ship_lines_reference: 'TRK-3',
              [`ship_lines_quantity@${line}`]: quantity,
              [`ship_lines_numbers@${line}~P`]: quantity,
            })
          ).confirm();
          const shipped = await w.lastShipment(sale.orderId);
          const [from] = await w.movementsOf(shipped.shipmentId);
          const slip = await f.create(
            'shipment',
            {
              state: `${ns}:option.shipment_state_draft`,
              kind: `${ns}:option.shipment_kind_correction`,
              effective_at: new Date().toISOString(),
              location_id: home,
              reason_code: 'CORRECT',
              reason_narrative: 'Came back',
            },
            { order: sale.orderId, supersedes: shipped.shipmentId },
          );
          await f.create(
            'shipment_line',
            {
              line_number: '1',
              item_id: primer,
              quantity: back,
              unit_id: 'EA',
              reversal_of_movement_id: from!.id,
              tracking_number: 'P',
            },
            {
              shipment: slip.recordId,
              order_line: line,
              reservation: shipped.reservations.get(from!.line)!,
            },
          );
          await w.operate('shipment_post', slip);
        };
        await sold('5', '2');
        await sold('4', '4');
        const db = await f.pool.connect();
        try {
          await db.query('BEGIN');
          await db.query('SET LOCAL ROLE north_star_module_runtime');
          await db.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
            [scope.tenantId, scope.environmentId, manager],
          );
          const { steps } = await traceGoods(db, w.target, f.scope, [
            { itemId: primer, number: 'P' },
          ]);
          const unit = 10n ** 18n;
          assert.deepEqual(
            steps
              .filter(({ way }) => way === 'forward')
              .map(({ happened, move, party }) => [
                happened,
                Number((move.back - move.quantity) / unit),
                Number(move.back / unit),
                move.backOn !== null,
                party?.recordId === f.customer,
              ]),
            [
              ['went', 5, 2, true, true],
              ['all_back', 4, 4, true, true],
            ],
          );
        } finally {
          await db.query('ROLLBACK');
          db.release();
        }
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
        await tick('holds_stock', false);
        await assert.rejects(hold({ lot: 'X' }), /stockHold\.denied/u);
        await tick('holds_stock', true);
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
