// postgres-suite: postgres-400 (estimate 256 s)
/**
 * LOT-SERIAL-2, review round 1. Take on a record an owner built: its drafted
 * slip is a stock line, so it fixes the item's Tracking; and every number at
 * the place is reached, however many there are.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ITEM_TRACKING_NOTES } from '../../packages/postgres-provider/src/stock-tracking-screens.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
  TAKE,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { comesIn, itemsOf, refused } from '../helpers/tracked-documents.js';
import { words } from '../helpers/tracked-stock-world.js';

const MANY = 130;
const serial = (index: number) => `T-${String(index).padStart(3, '0')}`;

test('LOT-SERIAL-2 take', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres(
    'stock-tracking-take',
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(
        connection,
        pool,
        'stock-tracking-take',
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
        await t.test(
          'LOT-SERIAL-2 take: a drafted slip of an owner-built document fixes Tracking',
          async () => {
            const item = await make('none', 'SLIP');
            assert.equal(await note(item), ITEM_TRACKING_NOTES.chooseFirst);
            const order = await w.order('RP-S', [
              { description: 'Drafted', qty: '2', item },
            ]);
            w.succeeded(
              await w.world.invoke(TAKE, { recordId: order.recordId }),
            );
            assert.equal((await w.slips(order.recordId)).length, 1);
            assert.equal(await note(item), ITEM_TRACKING_NOTES.fixedNone);
            assert.match(
              await refused(follow(item, 'batch')),
              /Tracking cannot change once the item has stock movements/u,
            );
          },
        );
        await t.test(
          'LOT-SERIAL-2 take: a number past the list is typed and taken; an absent one is named',
          async () => {
            const item = await make('unit', 'METER');
            await comesIn(
              w.world,
              item,
              w.van,
              Array.from({ length: MANY }, (_, index) => [
                serial(index + 1),
                '1',
              ]),
            );
            const order = await w.order('RP-M', [
              { description: 'Meters', qty: '2', item },
            ]);
            const line = order.lineIds[0]!;
            const at = `${w.app.baseUrl}/?${new URLSearchParams({
              surface: `${NS}surface.custom_repair_order_detail`,
              record: order.recordId,
              [`${NS}parameter.custom_repair_order_get_legal_entity_scope`]:
                COMPANY,
            }).toString()}`;
            const page = async (form: Record<string, string>) =>
              (
                await fetch(at, {
                  method: 'POST',
                  headers: { ...MANAGER.headers, origin: w.app.baseUrl },
                  body: new URLSearchParams(form),
                })
              ).text();
            const hidden = (html: string, name: string) => {
              const value = new RegExp(
                `name="${name}" value="([^"]*)"`,
                'u',
              ).exec(html)?.[1];
              assert.ok(value, `no ${name}: ${words(html).slice(-900)}`);
              return value;
            };
            const compositionAction = `${NS}action.${TAKE}`;
            const opened = await page({ compositionAction });
            assert.match(
              words(opened),
              /100 of the 130 numbers here are listed\. Type any other one\./u,
            );
            const typed = {
              compositionAction,
              taskToken: hidden(opened, 'taskToken'),
              taskStage: 'prepare',
            };
            const absent = await page({
              ...typed,
              [`take-number.${line}`]: 'T-999',
            });
            assert.match(words(absent), /T-999 is not on hand here/u);
            const review = await page({
              ...typed,
              [`take-quantity.${line}~${serial(1)}`]: '1',
              [`take-number.${line}`]: 't-129',
            });
            await page({
              ...typed,
              taskStage: 'confirm',
              preparedId: hidden(review, 'preparedId'),
            });
            const [slip] = await w.slips(order.recordId);
            assert.ok(slip, words(review).slice(-900));
            const { review: slipReview } = await w.review(slip.id);
            assert.deepEqual(
              slipReview.rows
                .map((row) => row.find((cell) => /^T-/iu.test(String(cell))))
                .toSorted(),
              ['T-001', 't-129'],
            );
            // The assistant sends the same names and gets the same words.
            const second = await w.order('RP-N', [
              { description: 'Meters', qty: '2', item },
            ]);
            assert.match(
              await refused(
                w.world.invoke(TAKE, {
                  recordId: second.recordId,
                  quantities: [
                    {
                      lineId: second.lineIds[0]!,
                      quantity: '1',
                      trackingNumber: 'T-999',
                    },
                  ],
                }),
              ),
              /Line 1: number T-999 is not on hand where this line takes from/u,
            );
          },
        );
      } finally {
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
