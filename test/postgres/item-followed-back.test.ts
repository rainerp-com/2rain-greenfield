// postgres-suite: postgres-869 (estimate 150 s)
/**
 * PARTS-2-FOLLOWED: goods left while their item was only counted, and come back
 * after the company began to follow it by batch; and the other way round. The
 * record type is one that an owner built; the parts are made up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  offerTakeQuantities,
  takeQuantities,
  takeQuantityProblems,
} from '../../apps/web/src/take-quantities.js';
import type { SurfaceComposition } from '../../packages/canonical-model/src/index.js';
import { slipStockPositionRead } from '../../packages/postgres-provider/src/line-stock-position-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  adjusted,
  BATCHES,
  followedWorld,
  PIECES,
  said,
} from '../helpers/followed-world.js';
import {
  MANAGER,
  NS,
  prepareLineStockWorld,
  SLIP,
  TAKE,
} from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { putBackSteps } from '../helpers/put-back-steps.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { itemsOf, ledger } from '../helpers/tracked-documents.js';

const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';

test(
  'PARTS-2-FOLLOWED: a return across a start names a number, across an end it has none',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'item-followed-back',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'item-followed-back',
          { member: { partReturns: true } },
        );
        try {
          const scope = {
            tenantId: w.app.runtime.identity.tenantId,
            environmentId: w.app.runtime.identity.environmentId,
          };
          const seat = await seatStaffAccount(pool, scope, 'staff-owner');
          await switchStockTracking(pool, scope, seat, COMPANY);
          const follow = followedWorld(pool, scope, seat);
          const wax = await itemsOf(w)('none', 'WAX');
          await adjusted(w.world, COMPANY, wax, w.van, [[null, '10']]);
          const { confirmBack } = await putBackSteps(w);
          const taken = async (name: string, qty: string, number?: string) => {
            const order = await w.order(name, [
              { description: 'Wax', qty, item: wax },
            ]);
            const lineId = order.lineIds[0]!;
            w.succeeded(
              await w.world.invoke(TAKE, {
                recordId: order.recordId,
                quantities: [
                  {
                    lineId,
                    quantity: qty,
                    ...(number && { trackingNumber: number }),
                  },
                ],
              }),
            );
            const slip = (await w.slips(order.recordId))[0]!;
            w.succeeded(await w.post(await w.review(slip.id)));
            const { rows } = await pool.query<{ line: string }>(
              'SELECT source_line_id::text AS line FROM platform.inventory_movement_facts WHERE source_record_id=$1',
              [slip.id],
            );
            return { slip: slip.id, line: rows[0]!.line };
          };
          const putBack = (
            of: { slip: string; line: string },
            quantity: string,
            trackingNumber?: string,
          ) =>
            w.world.invoke(PUT_BACK, {
              recordId: of.slip,
              quantities: [
                {
                  lineId: of.line,
                  quantity,
                  ...(trackingNumber && { trackingNumber }),
                },
              ],
              sendAgain: false,
            } as Record<string, ImmutableJsonValue>);

          // Friday: only counted. 4 are out.
          const before = await taken('BEFORE', '4');
          assert.deepEqual(await ledger(pool, wax, w.van), { '-': '6' });

          // Monday: what lies there is written over to a batch, and it begins.
          await follow.declare();
          await follow.carry();
          await adjusted(w.world, COMPANY, wax, w.van, [[null, '-6']]);
          await follow.begin(COMPANY, BATCHES, wax);
          assert.equal((await follow.of(COMPANY, wax)).mode, 'batch');
          await adjusted(w.world, COMPANY, wax, w.van, [['L-1', '6']]);
          assert.match(
            await said(adjusted(w.world, COMPANY, wax, w.van, [[null, '1']])),
            /INVENTORY_TRACKING_NUMBER_REQUIRED/u,
          );

          // The form of the button asks for it, and says so when it is left out.
          const { queryGateway, stockNumbers } = w.app.runtime;
          const read = {
            slipStockPosition: slipStockPositionRead(queryGateway),
          };
          const formOf = (of: { slip: string }) =>
            w.app.runtime.entry.run(MANAGER, async (view) => {
              const record = { entityId: SLIP, recordId: of.slip };
              const offered = await offerTakeQuantities(
                view,
                read,
                {
                  description: 'Put back',
                  inputs: [],
                  steps: [
                    { operation: { targetId: `${NS}operation.${PUT_BACK}` } },
                  ],
                } as unknown as SurfaceComposition['actions'][number],
                COMPANY,
                record,
                () => Promise.resolve([]),
                stockNumbers as never,
              );
              assert.ok(offered);
              return {
                ...offered,
                problems: (typed: Record<string, string>) =>
                  takeQuantityProblems(
                    view,
                    read,
                    offered.action,
                    COMPANY,
                    record,
                    typed,
                  ),
              };
            });
          const form = await formOf(before);
          const asked = form.action.inputs.find(({ label }) =>
            label.includes('the batch it comes in as'),
          );
          assert.ok(asked, form.action.inputs.map((i) => i.label).join(' | '));
          assert.deepEqual(
            takeQuantities(form.action, {
              ...form.inputs,
              [asked.inputId]: ' L-1 ',
            }),
            [{ lineId: before.line, quantity: '4', trackingNumber: 'L-1' }],
          );
          assert.match(
            (
              await w.app.runtime.entry.run(MANAGER, () =>
                form.problems(form.inputs),
              )
            ).get(asked.inputId) ?? '',
            /Say under which number/u,
          );

          // Back across the start: a number has to be said, and is kept.
          assert.match(
            await said(putBack(before, '1')),
            /went out before its item was followed by batch.*Batch not known/u,
          );
          await confirmBack(
            w.succeeded(await putBack(before, '1', 'L-1')).recordId,
          );
          await confirmBack(
            w.succeeded(await putBack(before, '2', 'Batch not known')).recordId,
          );
          assert.deepEqual(await ledger(pool, wax, w.van), {
            'BATCH NOT KNOWN': '2',
            'L-1': '7',
          });

          // Taken after the start it comes back as it went, and as nothing else.
          const after = await taken('AFTER', '3', 'L-1');
          assert.ok(
            (await formOf(after)).action.inputs.every(
              ({ label }) => !label.includes('it comes in as'),
            ),
            'nothing more is asked of what left after the start',
          );
          assert.match(
            await said(putBack(after, '1', 'L-2')),
            /took L-1, not L-2/u,
          );
          await confirmBack(w.succeeded(await putBack(after, '1')).recordId);
          assert.deepEqual(await ledger(pool, wax, w.van), {
            'BATCH NOT KNOWN': '2',
            'L-1': '5',
          });

          // The end: what lies there loses its number, and so does what comes back.
          await adjusted(w.world, COMPANY, wax, w.van, [
            ['L-1', '-5'],
            ['Batch not known', '-2'],
          ]);
          await follow.end(COMPANY, BATCHES, wax);
          await adjusted(w.world, COMPANY, wax, w.van, [[null, '7']]);
          assert.match(
            await said(putBack(after, '1', 'L-1')),
            /not followed by number any more/u,
          );
          await confirmBack(w.succeeded(await putBack(after, '1')).recordId);
          // And what left before both, too.
          await confirmBack(w.succeeded(await putBack(before, '1')).recordId);
          assert.deepEqual(await ledger(pool, wax, w.van), { '-': '9' });

          // Each piece by its own number: one at a time, and nobody may not know it.
          const last = await taken('PIECES', '2');
          await adjusted(w.world, COMPANY, wax, w.van, [[null, '-7']]);
          await follow.begin(COMPANY, PIECES, wax);
          assert.match(
            await said(putBack(last, '1')),
            /Give the number of the piece/u,
          );
          assert.match(
            await said(putBack(last, '2', 'P-1')),
            /P-1 is one piece/u,
          );
          await confirmBack(
            w.succeeded(await putBack(last, '1', 'P-1')).recordId,
          );
          assert.match(
            await said(
              putBack(last, '1', 'P-1').then((drafted) =>
                confirmBack(w.succeeded(drafted).recordId),
              ),
            ),
            /INVENTORY_TRACKING_UNIT_DUPLICATE|more than once/u,
          );
          assert.deepEqual(await ledger(pool, wax, w.van), { 'P-1': '1' });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
