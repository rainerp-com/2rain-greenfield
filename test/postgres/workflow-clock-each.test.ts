// postgres-suite: postgres-908 (estimate 420 s)
/**
 * START-1 on PostgreSQL: "it did not happen". A clock looks with a view of the
 * company and starts one run for each record it finds, once; and the lists that
 * Customize offers show the clocks, what failed, and tell a person of it once.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { oneListAway } from '../helpers/one-list-away.js';
import {
  clockDesk,
  COMPANY,
  notReported,
  readyClockLists,
} from '../helpers/workflow-clock-desk.js';
import { clockEachScenarios } from '../helpers/workflow-clock-each.js';
import { clockTellScenarios } from '../helpers/workflow-clock-tells.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'a clock starts a workflow for each record of a view, and a person is told of what did not start and of what failed',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-clock-each',
      async ({ connection, pool }) => {
        const desk = await clockDesk(connection, pool, 'clocks-each');
        try {
          await desk.automate(notReported());
          await desk.publish(readyClockLists([notReported()]));
          await clockEachScenarios(t, desk);
          await t.test(
            'the clocks rest on no list: without one, each in turn, they say the same',
            async () => {
              const ada = await desk.approver();
              const { asked } = await oneListAway({
                admin: pool,
                gateway: desk.queryGateway,
                run: async (work) => work(await desk.gateway.loadView(ada)),
                company: COMPANY,
                sources: ['northstar.clocks:source.clocks'],
              });
              assert.deepEqual(asked, ['northstar.clocks:source.clocks']);
            },
          );
          await clockTellScenarios(t, desk);
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
