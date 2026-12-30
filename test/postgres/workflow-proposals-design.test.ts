// postgres-suite: postgres-822 (estimate 300 s)
/**
 * CODE-FLOW-1: a change of the design stops what waits and says so; the second
 * trade waits for a record to be saved, and proposes an edit of it.
 */
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { levyOver250 } from '../helpers/workflow-flow-levy.js';
import { designScenarios } from '../helpers/workflow-flow-walls.js';

test(
  'a changed design stops what waits, and a record is waited for',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-proposals-design',
      async ({ connection, pool }) => {
        const desk = await flowDesk(connection, pool, 'flows', [
          'outing',
          'zibbet',
          'levy',
          'quillon',
          'probe',
        ]);
        try {
          await desk.automate(levyOver250());
          await designScenarios(t, desk);
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
