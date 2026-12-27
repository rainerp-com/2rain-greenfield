// postgres-suite: postgres-627 (estimate 150 s)
/**
 * CODE-FLOW-1: who is told what a workflow proposes and did, in the general rows
 * and buttons, and what changes while a person presses.
 */
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { levyOver250 } from '../helpers/workflow-flow-levy.js';
import { toldScenarios } from '../helpers/workflow-flow-walls.js';

test(
  'who is told what a workflow proposes and did, and no more',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-proposals-told',
      async ({ connection, pool }) => {
        const desk = await flowDesk(connection, pool, 'flows', [
          'outing',
          'zibbet',
          'levy',
        ]);
        try {
          await desk.automate(levyOver250());
          await toldScenarios(t, desk);
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
