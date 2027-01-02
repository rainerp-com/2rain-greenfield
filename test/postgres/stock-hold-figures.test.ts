// postgres-suite: postgres-777 (estimate 120 s)
/**
 * LOT-TRACE-1: every page that says what is free leaves held stock out, and
 * says the same. Paint has 6 of lot X and 4 of lot Y; X is held, then the whole
 * place. What decides what is bought (the buying list) counts what can be used.
 * And before anybody confirms: a review names what is held, and what leaves a
 * place that is only marked.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { holdsBy } from '../helpers/stock-hold-world.js';
import {
  trackedStockWorld,
  OTHER_PLACE,
  words,
} from '../helpers/tracked-stock-world.js';
import { visibleText } from '../helpers/visible-text.js';

const ns = 'northstar.app';

test('LOT-TRACE-1 figures', { timeout: 600_000 }, async (t) => {
  await withOrderEntryFixture(async (f) => {
    const w = await trackedStockWorld(f);
    const { tenantId, environmentId } = f.app.runtime.identity;
    const principal = await f.app.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) => Promise.resolve(view.principalId),
    );
    const { hold, release } = await holdsBy(f.pool, {
      tenant: tenantId,
      environment: environmentId,
      principal,
      company: f.scope,
    });
    const home = f.location;
    const paint = await w.item('batch', 'Paint');
    const order = await w.buy([[paint, '10', '3']]);
    await (
      await w.task(w.purchasePage(order.orderId), 'receive_lines_known', {
        receive_lines_location: home,
        receive_lines_currency: 'CAD',
        [`receive_lines_quantity@${order.lines[0]!}`]: '10',
        [`receive_lines_cost@${order.lines[0]!}`]: '3',
        [`receive_lines_numbers@${order.lines[0]!}`]: 'X = 6\nY = 4',
      })
    ).confirm();
    const item = w.target.entities.find(
      ({ entityId }) => entityId === `${ns}:entity.item`,
    )!;
    const column = (local: string) =>
      item.columns.find(
        ({ canonicalFieldId }) => canonicalFieldId === `${ns}:field.${local}`,
      )!.physicalName;
    // Bought again at 5, up to 20.
    await f.pool.query(
      `UPDATE north_star_module."${item.physicalTableName}" SET "${column('item_reorder_point')}"=5,"${column('item_reorder_up_to')}"=20 WHERE record_id=$1`,
      [paint],
    );
    const sale = await w.sell([[paint, '2']]);
    const list = async (surface: string) => {
      const { html } = await w.page(w.pageOf(surface, surface, {}));
      const row = new RegExp(
        `<tr data-compact-card="true" data-record-id="${paint}">([\\s\\S]*?)</tr>`,
        'u',
      ).exec(html)?.[1];
      return row
        ? Object.fromEntries(
            [
              ...row.matchAll(
                /<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu,
              ),
            ].map((cell) => [cell[1]!, visibleText(cell[2]!).trim()]),
          )
        : null;
    };
    /** What each page says is free of the paint. */
    const free = async () => {
      const stock = (await list('item_stock_list'))!;
      const freeNow = /Free stock now ([\d.]+)/u.exec(
        words((await w.page(w.salesPage(sale.orderId))).html),
      )?.[1];
      return {
        onHand: stock['On hand'],
        usable: stock.Usable,
        available: stock.Available,
        order: freeNow,
        buy:
          Object.entries((await list('item_buying_list')) ?? {}).find(
            ([label]) => label.startsWith('Suggested'),
          )?.[1] ?? null,
      };
    };

    await t.test('nothing held: every page says ten', async () => {
      assert.deepEqual(await free(), {
        onHand: '10',
        usable: '10',
        available: '10',
        order: '10',
        buy: null,
      });
    });

    await t.test(
      'a held lot is on hand and not free, and more is bought for it',
      async () => {
        await hold({ item: paint, lot: 'X' });
        assert.deepEqual(await free(), {
          onHand: '10',
          usable: '4',
          available: '4',
          order: '4',
          // 20 less the 4 that can be used, and the 2 that are ordered of them.
          buy: '18',
        });
      },
    );

    await t.test(
      'a held place is never less than nothing, whatever is reserved there',
      async () => {
        const id = `${ns}:dataset.fulfillment_lines`;
        const line = sale.lines[0]!;
        const at = new URL(w.salesPage(sale.orderId));
        at.searchParams.set('dataset', id);
        at.searchParams.set('selected', line);
        at.searchParams.set(`select:${id}`, line);
        await (
          await w.task(at.href, 'reserve_stock', {
            quantity: '2',
            location: home,
            reserve_number: 'Y',
          })
        ).confirm();
        assert.equal((await free()).available, '2');
        await hold({ place: home });
        const held = await free();
        assert.deepEqual(
          [held.onHand, held.usable, held.available],
          ['10', '0', '0'],
        );
        await release();
        assert.equal((await free()).available, '8');
      },
    );

    await t.test(
      'a held number that was reserved is not counted twice: what can be used, and what is bought',
      async () => {
        // X 6 and Y 4. An order for 4 has X reserved; the 2 of Y are let go
        // with their order.
        const reserve = await w.sell([[paint, '4']]);
        const id = `${ns}:dataset.fulfillment_lines`;
        const line = reserve.lines[0]!;
        const at = new URL(w.salesPage(reserve.orderId));
        at.searchParams.set('dataset', id);
        at.searchParams.set('selected', line);
        at.searchParams.set(`select:${id}`, line);
        const list = async () => {
          const { html } = await w.page(
            w.pageOf('sales_order_list', 'sales_order_list', {}),
          );
          return new RegExp(
            `<tr[^>]*data-record-id="${reserve.orderId}"[^>]*>([\\s\\S]*?)</tr>`,
            'u',
          ).exec(html)![1]!;
        };
        await (
          await w.task(at.href, 'reserve_stock', {
            quantity: '4',
            location: home,
            reserve_number: 'X',
          })
        ).confirm();
        assert.doesNotMatch(await list(), /on hold/u);
        const before = await free();
        await hold({ item: paint, lot: 'X' });
        const held = await free();
        // Y is 4, of which the first order keeps 2.
        assert.deepEqual(
          [before.usable, before.available, held.usable, held.available],
          ['10', '4', '4', '2'],
        );
        // 20 less the 4 of Y, and the 2 and the 4 that are ordered.
        assert.equal(held.buy, '22');
        // The order reads as covered: it says that it is not.
        assert.match(
          visibleText(await list()),
          /4 of 4 kept for it are on hold/u,
        );
        assert.match(
          words((await w.page(w.salesPage(reserve.orderId))).html),
          /4 of 4 kept for this are on hold \(X\)\..*so this is not covered/u,
        );
        assert.doesNotMatch(
          words((await w.page(w.salesPage(sale.orderId))).html),
          /kept for this/u,
        );
        await release();
        assert.doesNotMatch(await list(), /on hold/u);
      },
    );

    const paper = async (type: 'adjustment' | 'transfer', lot: string) => {
      const recordId = randomUUID();
      const at = new Date().toISOString();
      await f.create(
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
      await f.create(
        'inventory_transaction_line',
        {
          item_id: paint,
          from_location_id: home,
          ...(type === 'transfer' && { to_location_id: OTHER_PLACE }),
          line_number: '1',
          quantity: type === 'transfer' ? '1' : '-1',
          unit_id: 'EA',
          tracking_number: lot,
        },
        { transaction: recordId },
      );
      const page = await w.page(
        w.pageOf('inventory_transaction_detail', 'inventory_transaction_get', {
          record: recordId,
        }),
        { compositionAction: `${ns}:action.inventory_post_${type}` },
      );
      return words(page.html);
    };

    await t.test(
      'the review of a move by hand names the hold, before the yes',
      async () => {
        await hold({ item: paint, lot: 'X' });
        assert.match(
          await paper('transfer', 'X'),
          /X is on hold since \d{4}-\d\d-\d\d: “Cracked seals”\. Only somebody who may hold stock moves it/u,
        );
        assert.doesNotMatch(await paper('transfer', 'Y'), /on hold since/u);
        await release();
        assert.doesNotMatch(await paper('transfer', 'X'), /on hold since/u);
      },
    );

    await t.test(
      'a place that is only marked: its page and the review say it stops nothing, and nothing is refused',
      async () => {
        const said = /does not stop anything from leaving/u;
        const page = async () =>
          words(
            (
              await w.page(
                w.pageOf('location_detail', 'location_get', { record: home }),
              )
            ).html,
          );
        assert.doesNotMatch(await page(), said);
        assert.doesNotMatch(await paper('adjustment', 'Y'), said);
        const place = w.target.entities.find(
          ({ entityId }) => entityId === `${ns}:entity.location`,
        )!;
        const status = place.columns.find(
          ({ canonicalFieldId }) =>
            canonicalFieldId === `${ns}:field.location_status`,
        )!.physicalName;
        await f.pool.query(
          `UPDATE north_star_module."${place.physicalTableName}" SET "${status}"=$1 WHERE record_id=$2`,
          [`${ns}:option.location_status_quarantine`, home],
        );
        assert.match(
          await page(),
          /This status alone does not stop anything from leaving/u,
        );
        assert.match(
          await paper('adjustment', 'Y'),
          /is not marked as usable\. That alone does not stop anything from leaving; only holding the place does\./u,
        );
      },
    );
  });
});
