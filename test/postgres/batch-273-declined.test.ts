// postgres-suite: postgres-900 (estimate 150 s)
/**
 * BATCH-273, joined tests on PostgreSQL: while a declined approval waits,
 * nothing is held for its record by any door, an arrival and a put-back
 * included, and nobody else is given its goods. The approved move then holds
 * for every line, not only where nothing came in between.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  START,
  STOCK,
  waitingAndSaved,
} from '../helpers/batch-273-waiting-design.js';
import { JOB } from '../helpers/part-for-record-designs.js';
import { savedSteps } from '../helpers/batch-273-steps.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

test(
  'BATCH-273: what comes while a declined approval waits is held by the approved move',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres(
      'batch-273-declined',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          waitingAndSaved('approval'),
          'batch-273-declined',
          connection,
          pool,
        );
        const { bring } = waitingSteps(w);
        const { job, held } = savedSteps(w);
        const as = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
          w.runtime.entry.run(w.manager, work);
        const answer = async (
          recordId: string,
          decision: 'APPROVED' | 'DECLINED',
        ) => {
          const { revision } = await w.world.read(JOB, recordId);
          const approval = await as((view) =>
            w.runtime.recordApprovals.submit(
              view,
              START,
              { recordId, expectedRevision: revision },
              COMPANY,
            ),
          );
          await as((view) =>
            w.runtime.recordApprovals.decide(view, approval, decision, 'Said'),
          );
        };
        const start = async (recordId: string) => {
          await answer(recordId, 'APPROVED');
          await w.move(JOB, recordId, 'start');
        };
        try {
          await t.test(
            'goods ordered for one line arrive while a declined approval waits: the approved start holds every line',
            async () => {
              const [strap, bolt] = [
                await w.item('STRAP'),
                await w.item('BOLT'),
              ];
              await bring(strap, '2');
              await bring(bolt, '3');
              const j = await job(
                'Declined',
                [
                  [strap, '2'],
                  [bolt, '3'],
                ],
                'open',
              );
              assert.deepEqual(await held(...j.lines), [2, 3]);
              await answer(j.recordId, 'DECLINED');
              assert.deepEqual(await held(...j.lines), [0, 0]);
              const next = await job('Next in line', [[strap, '4']], 'open');
              assert.deepEqual(await held(...next.lines), [2]);
              const order = await w.order('For the straps', [
                { item: strap, quantity: '2', for: j.lines[0]! },
              ]);
              await w.receive(
                await w.arrival('Straps', order.recordId, [
                  {
                    item: strap,
                    quantity: '2',
                    origin: order.lines[0]!,
                    cost: '2',
                  },
                ]),
              );
              assert.deepEqual(
                await held(...j.lines, ...next.lines),
                [0, 0, 2],
                'goods that came while a declined approval waits were held, or went to another record',
              );
              await start(j.recordId);
              assert.deepEqual(
                await held(...j.lines),
                [2, 3],
                'the approved start did not hold for every line',
              );
            },
          );

          await t.test(
            'parts put back while a declined approval waits: the approved start holds every line',
            async () => {
              const [belt, disc] = [await w.item('BELT'), await w.item('DISC')];
              await bring(belt, '2');
              await bring(disc, '1');
              const j = await job(
                'Put back',
                [
                  [belt, '2'],
                  [disc, '1'],
                ],
                'open',
              );
              await start(j.recordId);
              const { recordId: slip } = w.succeeded(
                await w.press(STOCK.takeOperationId, {
                  recordId: j.recordId,
                  quantities: [{ lineId: j.lines[0]!, quantity: '2' }],
                }),
              );
              await w.confirmTake(slip);
              await w.move(JOB, j.recordId, 'step_back');
              assert.deepEqual(await held(...j.lines), [0, 1]);
              await answer(j.recordId, 'DECLINED');
              assert.deepEqual(await held(...j.lines), [0, 0]);
              const { recordId } = w.succeeded(
                await w.press(STOCK.putBackOperationId, {
                  recordId: slip,
                  sendAgain: true,
                }),
              );
              await w.posted(STOCK.returnOperationId, recordId);
              assert.deepEqual(
                await held(...j.lines),
                [0, 0],
                'a part put back while a declined approval waits was held',
              );
              await start(j.recordId);
              assert.deepEqual(
                await held(...j.lines),
                [2, 1],
                'the approved start did not hold for every line',
              );
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
