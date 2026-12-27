// postgres-suite: postgres-706 (estimate 150 s)
/**
 * CODE-FLOW-1: somebody of whom the company keeps records or values is told
 * nothing by a workflow that rests on them, and never says yes to them.
 */
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import {
  KEPT_ROLES,
  keptScenarios,
  nameAndWeigh,
  zibbetCarries,
} from '../helpers/workflow-flow-kept.js';
import { levyOver250 } from '../helpers/workflow-flow-levy.js';

test(
  'nobody reads or agrees to what the company keeps from them',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-proposals-kept',
      async ({ connection, pool }) => {
        const desk = await flowDesk(
          connection,
          pool,
          'flows',
          ['outing', 'zibbet', 'levy', 'quillon'],
          KEPT_ROLES,
        );
        try {
          await desk.automate(levyOver250());
          await desk.automate(nameAndWeigh());
          await desk.automate(zibbetCarries());
          await keptScenarios(t, desk);
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
