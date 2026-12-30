// postgres-suite: postgres-845 (estimate 560 s)
/**
 * CODE-FLOW-1 in Chromium: the part "Waits for you", its buttons and "What our
 * workflows did" are put on the pages of two made-up types in Customize alone,
 * and the shop answers there: the move is done once, the levy is declined, and
 * the run is told in words. AI-JOIN-1: with the workflow off the parts are gone,
 * and what else is asked of a person stays in the company's list.
 */
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowClicks } from '../helpers/workflow-flow-clicks.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { levyOver250 } from '../helpers/workflow-flow-levy.js';
import { workflowOffAndBack } from '../helpers/workflow-off-and-back.js';
import { flowRelease } from '../helpers/workflow-flow-world.js';

test(
  'an owner shows what a workflow asks by clicking, and the shop answers it on the page',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-proposals-clicks',
      async ({ connection, pool }) => {
        const desk = await flowDesk(connection, pool, 'flows', [
          'outing',
          'zibbet',
          'levy',
        ]);
        try {
          const made = levyOver250();
          await desk.automate(made);
          const app = await startComposedApplication({
            databaseUrl: `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'flows',
            port: 0,
            compiledApplication: flowRelease().compiled as never,
          });
          try {
            const { workflowId, trigger, grants } = made;
            await flowClicks(t, desk, app.baseUrl, {
              kind: 'saveWorkflow',
              workflow: {
                schemaVersion: 'v6',
                workflowId,
                trigger,
                // Only the pages of this design are used, never its body.
                bodyDigest: 'a'.repeat(64),
                grants,
              },
            });
          } finally {
            await app.close();
          }
          await workflowOffAndBack(t, desk, connection);
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
