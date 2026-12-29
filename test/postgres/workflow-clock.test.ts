// postgres-suite: postgres-843 (estimate 120 s)
/**
 * START-1 on PostgreSQL: a clock of the company starts its own workflow, once,
 * whoever looks, whatever stops and however late. On a made-up record type.
 */
import test from 'node:test';

import { clockScenarios } from '../helpers/workflow-clock-scenarios.js';
import { clockDesk, threeTallies } from '../helpers/workflow-clock-desk.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'a clock starts a workflow of the company once, and says what became of each time',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-clock',
      async ({ connection, pool }) => {
        const desk = await clockDesk(connection, pool, 'clocks');
        try {
          await desk.automate(threeTallies());
          await clockScenarios(t, desk);
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
