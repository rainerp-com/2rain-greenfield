// postgres-suite: postgres-563 (estimate 240 s)
/**
 * BATCH-273, joined tests on PostgreSQL: while a declined approval waits,
 * nothing that arrives is held for its record, and nobody else is given its goods. The approved move then holds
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
        const { bring, take } = waitingSteps(w);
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
              await answer(j.recordId, 'APPROVED');
              await w.move(JOB, j.recordId, 'start');
              assert.deepEqual(
                await held(...j.lines),
                [2, 3],
                'the approved start did not hold for every line',
              );
            },
          );

          await t.test(
            'a part cannot come back in between: its return is confirmed or discarded before the record can ask again',
            async () => {
              const belt = await w.item('BELT');
              await bring(belt, '2');
              const j = await job('Put back', [[belt, '2']], 'open');
              await answer(j.recordId, 'APPROVED');
              await w.move(JOB, j.recordId, 'start');
              const slip = await take(j.recordId);
              const { recordId } = w.succeeded(
                await w.press(STOCK.putBackOperationId, {
                  recordId: slip,
                  sendAgain: true,
                }),
              );
              await assert.rejects(
                w.move(JOB, j.recordId, 'step_back'),
                /is waiting\. Take or discard it before this move/u,
              );
              await w.posted(STOCK.returnOperationId, recordId);
              await w.move(JOB, j.recordId, 'step_back');
              assert.deepEqual(await held(...j.lines), [2]);
              await answer(j.recordId, 'DECLINED');
              assert.deepEqual(await held(...j.lines), [0]);
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
