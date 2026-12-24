// postgres-suite: postgres-292 (estimate 130 s)
/**
 * BATCH-257, RETURN-PART-2 joined with LOT-SERIAL-2: five serials went out on
 * one order line, so the slip has five lines of one item. The form names each
 * by its serial, and only the one that was put back is in stock again.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { offerTakeQuantities } from '../../apps/web/src/take-quantities.js';
import type { SurfaceComposition } from '../../packages/canonical-model/src/index.js';
import {
  lineStockPositionRead,
  slipStockPositionRead,
} from '../../packages/postgres-provider/src/line-stock-position-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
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
import {
  comesIn,
  itemsOf,
  ledger,
  refused,
} from '../helpers/tracked-documents.js';

const SERIALS = ['S-1', 'S-2', 'S-3', 'S-4', 'S-5'];
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';

test(
  'BATCH-257: five serials out, S-3 put back',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'put-back-numbered',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'put-back-numbered',
          { member: { partReturns: true } },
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
          const drill = await itemsOf(w)('unit', 'DRILL');
          await comesIn(
            w.world,
            drill,
            w.van,
            SERIALS.map((serial) => [serial, '1'] as const),
          );
          const order = await w.order('FIVE', [
            { description: 'Drills', qty: '5', item: drill },
          ]);
          const line = order.lineIds[0]!;
          w.succeeded(
            await w.world.invoke(TAKE, {
              recordId: order.recordId,
              quantities: SERIALS.map((trackingNumber) => ({
                lineId: line,
                quantity: '1',
                trackingNumber,
              })),
            }),
          );
          const [slip] = await w.slips(order.recordId);
          w.succeeded(await w.post(await w.review(slip!.id)));
          assert.deepEqual(await ledger(pool, drill, w.van), {});

          const { queryGateway } = w.app.runtime;
          const read = {
            lineStockPosition: lineStockPositionRead(queryGateway),
            slipStockPosition: slipStockPositionRead(queryGateway),
          };
          const record = { entityId: SLIP, recordId: slip!.id };
          const offered = await w.app.runtime.entry.run(MANAGER, (view) =>
            offerTakeQuantities(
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
            ),
          );
          const labels = (offered?.action.inputs ?? [])
            .filter(({ inputId }) => inputId.startsWith('take-quantity.'))
            .map(({ label }) => label);
          assert.deepEqual(
            labels.map((label) => /number (S-\d)/u.exec(label)?.[1]),
            SERIALS,
            'the boxes of five serials cannot be told apart: ' +
              labels.join(' | '),
          );
          const figures = await w.app.runtime.entry.run(MANAGER, (view) =>
            read.slipStockPosition(view, COMPANY, record),
          );
          assert.ok(figures?.status === 'ready');
          const third = figures.lines.find(
            ({ trackingNumber }) => trackingNumber === 'S-3',
          )!;
          const putBack = (part: Record<string, string>) =>
            w.world.invoke(PUT_BACK, {
              recordId: slip!.id,
              quantities: [{ lineId: third.lineId, ...part }],
              sendAgain: false,
            } as Record<string, ImmutableJsonValue>);
          assert.match(
            await refused(putBack({ quantity: '0.5' })),
            /serial S-3 is one piece/u,
          );
          assert.match(
            await refused(putBack({ quantity: '1', trackingNumber: 'S-4' })),
            /took S-3, not S-4/u,
          );
          const { confirmBack, order: position } = await putBackSteps(w);
          await confirmBack(
            w.succeeded(await putBack({ quantity: '1' })).recordId,
          );
          assert.deepEqual(
            await ledger(pool, drill, w.van),
            { 'S-3': '1' },
            'another serial than the one put back is in stock',
          );
          // Ordered, taken, put back, not sent again, still owed.
          assert.deepEqual(await position(order.recordId, line), [
            '5',
            '5',
            '1',
            '1',
            '0',
          ]);
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
