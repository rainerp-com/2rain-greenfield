// postgres-suite: postgres-457 (estimate 291 s)
/**
 * LOT-SERIAL-2: lot and serial numbers on the stock documents an owner builds
 * in Customize, over the application's own pages: received, taken for a
 * record (several numbers of one line) and put back whole.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  draftLinkedDocument,
} from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { firstPartyAuthored } from '../helpers/customization-fixture.js';
import { ent, hostChange } from '../helpers/line-stock-fixture.js';
import {
  ISSUE,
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
import { itemsOf, ledger, refused } from '../helpers/tracked-documents.js';
import { words } from '../helpers/tracked-stock-world.js';

const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = `${NS}operation.custom_repair_order_lines_stock_return_put_back`;
const RECEIPT = 'custom_arrival';
const RECEIVE = `${NS}operation.${RECEIPT}_action_receive_stock`;
const move = (local: string) =>
  `${NS}operation.custom_repair_order_action_${local}`;
test(
  'LOT-SERIAL-2 documents: received, taken and put back by number on records an owner built',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'stock-tracking-documents',
      async ({ connection, pool }) => {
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
              headerReference: {
                label: 'For order',
                target: ent('repair_order'),
              },
              reference: { label: 'Product', target: `${NS}entity.item` },
              stock: 'receive',
            },
          ),
        );
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'stock-tracking-documents',
          {
            before: [arrival],
            hold: {
              on: [move('parts_used')],
              releaseOn: [move('cancel'), move('invoice')],
            },
          },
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
          const item = itemsOf(w);
          const drill = await item('unit', 'DRILL');
          const paint = await item('batch', 'PAINT');
          const held = (id: string) => ledger(pool, id, w.van);

          const cause = await w.order('RP-0', []);
          const field = (name: string) => `${NS}field.${RECEIPT}_${name}`;
          const link = (name: string) => `${NS}relation.${RECEIPT}_${name}`;
          const arrive = async (
            lines: readonly (readonly [string, string, string | null])[],
          ) => {
            const recordId = randomUUID();
            w.succeeded(
              await w.world.invoke(`${RECEIPT}_create`, {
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
            for (const [index, [itemId, quantity, number]] of lines.entries())
              w.succeeded(
                await w.world.invoke(`${RECEIPT}_lines_create`, {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {
                    [field('lines_line_number')]: String(index + 1),
                    [field('lines_description')]: 'Came in',
                    [field('lines_quantity')]: quantity,
                    [field('lines_unit')]: w.baseUnit,
                    ...(number === null
                      ? {}
                      : { [field('lines_lot_or_serial')]: number }),
                  },
                  relations: {
                    [link('lines_parent')]: recordId,
                    [link('lines_product')]: itemId,
                    [link('lines_stock_location')]: w.van,
                  },
                }),
              );
            w.succeeded(
              await w.world.invoke(`${RECEIPT}_action_mark_ready`, {
                recordId,
                expectedRevision: 1,
              }),
            );
            return recordId;
          };

          await t.test(
            'LOT-SERIAL-2 documents receive: a line without its number moves nothing',
            async () => {
              const without = await arrive([[drill, '1', null]]);
              assert.match(
                await refused(
                  w
                    .review(without, RECEIVE)
                    .then((read) => w.post(read, RECEIVE)),
                ),
                /goes into stock with its own number/u,
              );
              assert.deepEqual(await held(drill), {});
            },
          );

          await t.test(
            'LOT-SERIAL-2 documents receive: each line brings in its lot or serial',
            async () => {
              const id = await arrive([
                [drill, '1', 'd-1'],
                [drill, '1', 'D-2'],
                [drill, '1', 'D-3'],
                [paint, '12', 'P-7'],
                [paint, '8', 'P-8'],
              ]);
              const review = await w.review(id, RECEIVE);
              assert.ok(review.review.columns.includes('Lot or serial'));
              assert.ok(review.review.rows.some((r) => r.includes('P-8')));
              w.succeeded(await w.post(review, RECEIVE));
              assert.deepEqual(await held(drill), {
                'D-1': '1',
                'D-2': '1',
                'D-3': '1',
              });
              assert.deepEqual(await held(paint), { 'P-7': '12', 'P-8': '8' });
            },
          );

          const order = await w.order('RP-1', [
            { description: 'Drills', qty: '2', item: drill },
            { description: 'Paint', qty: '15', item: paint },
          ]);
          const [drills, paints] = order.lineIds as [string, string];
          const take = (quantities: unknown) =>
            w.world.invoke(TAKE, {
              recordId: order.recordId,
              ...(quantities === undefined ? {} : { quantities }),
            } as Record<string, ImmutableJsonValue>);

          await t.test(
            'LOT-SERIAL-2 documents take: a followed item is never taken without a word about its number',
            async () => {
              const cases: [unknown, RegExp][] = [
                [undefined, /Line 1: DRILL is followed by lot or serial/u],
                [
                  [{ lineId: paints, quantity: '3' }],
                  /Line 2: PAINT is followed by lot number\. Choose/u,
                ],
                [
                  [{ lineId: drills, quantity: '2', trackingNumber: 'D-1' }],
                  /serial D-1 is one piece/u,
                ],
                [
                  [
                    { lineId: paints, quantity: '1', trackingNumber: 'P-7' },
                    { lineId: paints, quantity: '1', trackingNumber: 'p-7' },
                  ],
                  /named twice for one line/u,
                ],
                [
                  [
                    { lineId: paints, quantity: '10', trackingNumber: 'P-7' },
                    { lineId: paints, quantity: '6', trackingNumber: 'P-8' },
                  ],
                  /only 15 is left to take, not 16/u,
                ],
              ];
              for (const [quantities, sentence] of cases)
                assert.match(await refused(take(quantities)), sentence);
              assert.deepEqual(await w.slips(order.recordId), []);
            },
          );

          // The record's page, as a browser without scripts posts it.
          const at = `/?${new URLSearchParams({
            surface: `${NS}surface.custom_repair_order_detail`,
            record: order.recordId,
            [`${NS}parameter.custom_repair_order_get_legal_entity_scope`]:
              COMPANY,
          }).toString()}`;
          const page = async (form?: Record<string, string>) =>
            (
              await fetch(w.app.baseUrl + at, {
                headers: {
                  ...MANAGER.headers,
                  ...(form && { origin: w.app.baseUrl }),
                },
                ...(form && {
                  method: 'POST',
                  body: new URLSearchParams(form),
                }),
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
          const confirmSlip = async () => {
            const slip = (await w.slips(order.recordId)).find((s) =>
              s.state.endsWith('_ready'),
            );
            assert.ok(slip, 'no slip waits');
            w.succeeded(await w.post(await w.review(slip.id, ISSUE), ISSUE));
            return slip.id;
          };

          await t.test(
            'LOT-SERIAL-2 documents take: the page offers what is on hand there, several lots of one line',
            async () => {
              const compositionAction = `${NS}action.${TAKE}`;
              const opened = await page({ compositionAction });
              assert.match(words(opened), /serial D-3 · enter 1 to take it/u);
              assert.match(words(opened), /lot P-8 · 8 EA free/u);
              const typed = {
                compositionAction,
                taskToken: hidden(opened, 'taskToken'),
              };
              const box = (line: string, number: string) =>
                `take-quantity.${line}~${number}`;
              const chosen = {
                [box(drills, 'D-1')]: '1',
                [box(paints, 'P-7')]: '10',
                [box(paints, 'P-8')]: '3',
              };
              const over = await page({
                ...typed,
                taskStage: 'prepare',
                ...chosen,
                [box(paints, 'P-8')]: '6',
              });
              assert.match(words(over), /add up to 16, and only 15 is left/u);
              const review = await page({
                ...typed,
                taskStage: 'prepare',
                ...chosen,
              });
              await page({
                ...typed,
                taskStage: 'confirm',
                preparedId: hidden(review, 'preparedId'),
              });
              const waiting = (await w.slips(order.recordId))[0];
              assert.ok(waiting, words(review).slice(-900));
              assert.deepEqual(
                (await w.slipLines(waiting.id)).map((l) => l.quantity),
                ['1', '10', '3'],
              );
              const reviewed = await w.review(waiting.id, ISSUE);
              assert.ok(reviewed.review.rows.some((r) => r.includes('P-7')));
              await confirmSlip();
              assert.deepEqual(await held(drill), { 'D-2': '1', 'D-3': '1' });
              assert.deepEqual(await held(paint), { 'P-7': '2', 'P-8': '5' });
            },
          );

          await t.test(
            'LOT-SERIAL-2 documents take: a serial that is out, or never came in, does not leave again',
            async () => {
              for (const trackingNumber of ['D-1', 'D-9'])
                assert.match(
                  await refused(
                    take([{ lineId: drills, quantity: '1', trackingNumber }]),
                  ),
                  new RegExp(
                    `number ${trackingNumber} is not on hand where this line takes from`,
                    'u',
                  ),
                );
              // Two drafts name one serial: the books let it leave once.
              const waiting = async (recordId: string) => {
                const slip = (await w.slips(recordId)).find((s) =>
                  s.state.endsWith('_ready'),
                );
                assert.ok(slip, 'no slip waits');
                return slip;
              };
              w.succeeded(
                await take([
                  { lineId: drills, quantity: '1', trackingNumber: 'D-2' },
                ]),
              );
              const late = await waiting(order.recordId);
              const other = await w.order('RP-D2', [
                { description: 'Drills', qty: '1', item: drill },
              ]);
              w.succeeded(
                await w.world.invoke(TAKE, {
                  recordId: other.recordId,
                  quantities: [
                    {
                      lineId: other.lineIds[0]!,
                      quantity: '1',
                      trackingNumber: 'D-2',
                    },
                  ],
                }),
              );
              const first = await waiting(other.recordId);
              w.succeeded(await w.post(await w.review(first.id, ISSUE), ISSUE));
              assert.match(
                await refused(
                  (async () => w.post(await w.review(late.id, ISSUE), ISSUE))(),
                ),
                /INVENTORY_(?:NEGATIVE|TRACKING|INSUFFICIENT|STOCK)/u,
              );
              w.succeeded(
                await w.world.invoke(
                  'custom_repair_order_lines_stock_slip_action_discard',
                  { recordId: late.id, expectedRevision: 2 },
                ),
              );
              const back = w.succeeded(
                await w.world.invoke(PUT_BACK, { recordId: first.id }),
              );
              w.succeeded(
                await w.post(await w.review(back.recordId, RETURN), RETURN),
              );
              assert.deepEqual(await held(drill), { 'D-2': '1', 'D-3': '1' });
            },
          );

          await t.test(
            'LOT-SERIAL-2 documents put back: the numbers that left come back, and nobody types them',
            async () => {
              const taken = (await w.slips(order.recordId)).find((s) =>
                s.state.endsWith('_taken'),
              )!;
              const back = w.succeeded(
                await w.world.invoke(PUT_BACK, { recordId: taken.id }),
              );
              const review = await w.review(back.recordId, RETURN);
              assert.ok(review.review.rows.some((r) => r.includes('D-1')));
              w.succeeded(await w.post(review, RETURN));
              assert.deepEqual(await held(drill), {
                'D-1': '1',
                'D-2': '1',
                'D-3': '1',
              });
              assert.deepEqual(await held(paint), { 'P-7': '12', 'P-8': '8' });
            },
          );

          await t.test(
            'LOT-SERIAL-2 documents hold: a step that holds a quantity refuses numbered stock in words',
            async () => {
              const numbered = await w.order('RP-9', [
                { description: 'Drills', qty: '1', item: drill },
              ]);
              assert.match(
                await refused(
                  w.world.invoke('custom_repair_order_action_parts_used', {
                    recordId: numbered.recordId,
                    expectedRevision: 1,
                  }),
                ),
                /Line 1: DRILL is followed by lot or serial number, and this step cannot hold numbered stock yet\. Nothing was held/u,
              );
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
