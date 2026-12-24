// postgres-suite: postgres-267 (estimate 140 s)
/**
 * LOT-SERIAL-2, review round 1. What fixes an item's Tracking is stock. A
 * record that only names the item, here a line an owner built and a bookable
 * unit, fixes nothing. A unit conversion: stock-tracking-binding.test.ts. A
 * drafted stock slip, which does fix it: stock-tracking-take.test.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { draftStockedBooking } from '../../packages/customization/src/index.js';
import { ITEM_TRACKING_NOTES } from '../../packages/postgres-provider/src/stock-tracking-screens.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { itemsOf } from '../helpers/tracked-documents.js';

test('LOT-SERIAL-2 history', { timeout: 600_000 }, async (t) => {
  const booking = draftStockedBooking(firstPartyAuthored, 'Visit', {
    record: 'Tool',
    itemLink: 'Stock item',
    homeLink: 'Kept at',
    outLink: 'Out at',
  });
  assert.ok(booking);
  await withEphemeralPostgres(
    'stock-tracking-history',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'stock-tracking-history',
        { before: [booking], lineStock: false },
      );
      try {
        const scope = {
          tenantId: w.app.runtime.identity.tenantId,
          environmentId: w.app.runtime.identity.environmentId,
        };
        await switchStockTracking(
          pool,
          scope,
          await seatStaffAccount(pool, scope, 'staff-owner'),
          COMPANY,
        );
        const make = itemsOf(w);
        const follow = async (item: string, mode: 'batch' | 'unit') => {
          const { revision } = await w.world.read('item', item);
          return w.world.invoke('item_update', {
            recordId: item,
            expectedRevision: revision,
            patch: {
              [`${NS}field.item_tracking`]: `${NS}option.item_tracking_${mode}`,
            },
          } as Record<string, ImmutableJsonValue>);
        };
        const note = (item: string) =>
          w.app.runtime.entry.run(MANAGER, async (view) => {
            const { values } = await w.world.read('item', item);
            return w.app.runtime.stockTracking.itemNote(view, {
              entityId: `${NS}entity.item`,
              recordId: item,
              values,
            });
          });
        const named = async (item: string, why: string) => {
          assert.equal(await note(item), ITEM_TRACKING_NOTES.chooseFirst, why);
          assert.equal(
            (await follow(item, 'batch')).outcome,
            'succeeded',
            `${why} stopped an item that never moved`,
          );
        };

        await t.test(
          'LOT-SERIAL-2 history: a line of an owner-built order names the item and fixes nothing',
          async () => {
            const item = await make('none', 'QUOTED');
            await w.order('RP-Q', [{ description: 'Quoted', qty: '3', item }]);
            await named(item, 'an owner-built order line');
          },
        );
        await t.test(
          'LOT-SERIAL-2 history: a bookable unit names the item and fixes nothing',
          async () => {
            const item = await make('none', 'BOOKED');
            w.succeeded(
              await w.world.invoke('custom_tool_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: { [`${NS}field.custom_tool_name`]: 'Tool 1' },
                relations: {
                  [`${NS}relation.custom_tool_stock_item`]: item,
                  [`${NS}relation.custom_tool_kept_at`]: w.van,
                  [`${NS}relation.custom_tool_out_at`]: w.van,
                },
              }),
            );
            await named(item, 'a bookable unit');
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
