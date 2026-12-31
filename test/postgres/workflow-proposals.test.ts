// postgres-suite: postgres-626 (estimate 200 s)
/**
 * CODE-FLOW-1 on PostgreSQL. A zibbet comes back with 260 hours: the company's
 * own workflow proposes its move to In service and a levy of 150.00, and waits
 * three days. A person reads what each does and answers each by itself. Done is
 * exactly what they said yes to, once, whoever presses and whatever stops.
 */
import test from 'node:test';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { levyOver250 } from '../helpers/workflow-flow-levy.js';
import {
  proposalScenarios,
  renamedZibbet,
} from '../helpers/workflow-flow-scenarios.js';

test(
  'a workflow proposes, a person reads and answers each act, and exactly that is done, once',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'workflow-proposals',
      async ({ connection, pool }) => {
        const desk = await flowDesk(
          connection,
          pool,
          'flows',
          ['outing', 'zibbet', 'levy'],
          [renamedZibbet()],
        );
        try {
          await desk.automate(levyOver250());
          await proposalScenarios(t, desk);
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
