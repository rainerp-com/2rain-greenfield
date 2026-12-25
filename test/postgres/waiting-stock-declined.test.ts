// postgres-suite: postgres-530 (estimate 200 s)
/**
 * WAITING-STOCK-1 on PostgreSQL, round 2: a declined approval lets go what its
 * record held, and the approved move will hold all of it again. Until that is
 * answered it is given to nobody, and the record gets no part of an arrival.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  changed,
  entity,
  JOB,
  ns,
  relation,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

test(
  'WAITING-STOCK-1: what a declined approval lets go stays for that record',
  { timeout: 900_000 },
  async () => {
    const start = `${ns}operation.${JOB}_action_start`;
    const lines = relation(`${JOB}_lines_parent`);
    const authored = changed(withOrderingFor(true), {
      kind: 'changeSet',
      patches: [
        {
          kind: 'extendLifecycle',
          entity: entity(JOB),
          states: [{ label: 'Working' }],
          transitions: [
            { label: 'Start', from: 'Open', to: 'Working' },
            { label: 'Drop', from: 'Working', to: 'Cancelled', cancels: true },
          ],
        },
        {
          kind: 'requireApproval',
          entity: entity(JOB),
          action: 'Start',
          requesterMayDecide: true,
        },
        {
          kind: 'extendLifecycle',
          entity: entity(JOB),
          states: [],
          transitions: [],
          stock: {
            lines,
            takeIn: ['Working'],
            beforeApproval: { take: [], hold: ['Open'] },
            waitsFrom: 'Draft',
          },
        },
      ],
    });
    await withEphemeralPostgres(
      'waiting-stock-declined',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'waiting-stock-declined',
          connection,
          pool,
        );
        const { bring, held } = waitingSteps(w);
        try {
          const pump = await w.item('PUMP');
          await bring(pump, '4');
          const k = await w.job('Asks to start', [[pump, '4']]);
          const l = await w.job('Waits', [[pump, '3']], true);
          assert.deepEqual(await held(k, l), [4, 0]);
          const as = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
            w.runtime.entry.run(w.manager, work);
          const { revision } = await w.world.read(JOB, k.recordId);
          const approval = await as((view) =>
            w.runtime.recordApprovals.submit(
              view,
              start,
              { recordId: k.recordId, expectedRevision: revision },
              COMPANY,
            ),
          );
          await as((view) =>
            w.runtime.recordApprovals.decide(
              view,
              approval,
              'DECLINED',
              'Not yet',
            ),
          );
          // Its approved Start will hold all 4 again, so nobody is given them.
          assert.deepEqual(
            await held(k, l),
            [0, 0],
            'what a declined approval let go was given away',
          );
          // 5 come: K is older, but its approval answers for it, all or none.
          await bring(pump, '5');
          assert.deepEqual(
            await held(k, l),
            [0, 3],
            'a record with a declined approval holds a part of what it needs',
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
