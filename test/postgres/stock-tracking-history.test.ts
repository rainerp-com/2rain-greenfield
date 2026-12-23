// postgres-suite: postgres-253 (estimate 180 s)
/**
 * LOT-SERIAL-2, review round 1. What fixes an item's Tracking is stock: a
 * movement, a hold, or a line of a stock document or count. A record that only
 * names the item (a line an owner built, a bookable unit; the unit conversion
 * is in stock-tracking-binding.test.ts) fixes nothing. And Take on a record an owner built reaches every number at
 * the place, however many there are.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftLinkedDocument,
  draftStockedBooking,
} from '../../packages/customization/src/index.js';
import { ITEM_TRACKING_NOTES } from '../../packages/postgres-provider/src/stock-tracking-screens.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { ent, hostChange } from '../helpers/line-stock-fixture.js';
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

test('LOT-SERIAL-2 history', { timeout: 600_000 }, async (t) => {
  const host = applyCustomizationPatches(firstPartyAuthored, [
    CustomizationPatchSchema.parse(hostChange()),
  ]);
  assert.ok(host.status === 'applied');
  const arrival = CustomizationPatchSchema.parse(
    draftLinkedDocument(
      host.authored,
      `${NS}entity.location`,
      'Arrival',
      'exactDecimal',
      {
        linesLabel: 'Lines',
        valueLabel: 'Quantity',
        columns: [],
        headerReference: { label: 'For order', target: ent('repair_order') },
        reference: { label: 'Product', target: `${NS}entity.item` },
        stock: 'receive',
      },
    ),
  );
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
        { before: [booking, arrival] },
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
        await t.test(
          'LOT-SERIAL-2 history: a drafted line of an owner-built stock document does fix it',
          async () => {
            const item = await make('none', 'ARRIVING');
            const cause = await w.order('RP-A', []);
            const recordId = randomUUID();
            const field = (name: string) => `${NS}field.custom_arrival_${name}`;
            const link = (name: string) =>
              `${NS}relation.custom_arrival_${name}`;
            w.succeeded(
              await w.world.invoke('custom_arrival_create', {
                recordId,
                legalEntityId: COMPANY,
                values: {
                  [field('name')]: 'Arrival',
                  [field('received_at')]: {
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil:
                      new Date(Date.now() - 86_400_000)
                        .toISOString()
                        .slice(0, 10) + 'T12:00',
                  },
                },
                relations: {
                  [link('location')]: w.van,
                  [link('for_order')]: cause.recordId,
                },
              }),
            );
            w.succeeded(
              await w.world.invoke('custom_arrival_lines_create', {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [field('lines_line_number')]: '1',
                  [field('lines_description')]: 'Coming in',
                  [field('lines_quantity')]: '2',
                  [field('lines_unit')]: w.baseUnit,
                },
                relations: {
                  [link('lines_parent')]: recordId,
                  [link('lines_product')]: item,
                  [link('lines_stock_location')]: w.van,
                },
              }),
            );
            assert.equal(await note(item), ITEM_TRACKING_NOTES.fixedNone);
            assert.match(
              await refused(follow(item, 'batch')),
              /Tracking cannot change once the item has stock movements/u,
            );
          },
        );

        await t.test(
          'LOT-SERIAL-2 many on Take: a number past the list is typed and taken; an absent one is named',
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
