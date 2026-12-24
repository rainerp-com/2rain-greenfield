// postgres-suite: postgres-104 (estimate 120 s)
/**
 * GENERATE-POOL-1: two people approve a change at one moment. The first holds
 * the release lock on one admin connection, the second waits for that lock on
 * the other. Everything the first still has to ask is asked on the connection
 * it holds: the pool has none left to give, and the second gives its own back
 * only after the first is done.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { pressedTogether } from '../helpers/pool-of-one.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'two approvals at one moment both finish',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'approve-together',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'approve-together',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const draft = await opened.service.draft(
            {
              fields: [{ label: 'Name', required: true, type: 'text' }],
              kind: 'addRecordType',
              label: 'Vehicle',
            },
            'declarativeEditor',
          );
          assert.ok(draft.status === 'drafted', JSON.stringify(draft));
          const approved = await pressedTogether(
            'Approving a change',
            () =>
              [1, 2].map(() =>
                opened.service.approve(draft.patchId).then(
                  () => 'approved',
                  (error: Error) => `${error.name} ${error.message}`,
                ),
              ),
            { login: String(connection.user), limit: 120_000 },
          );
          assert.equal(approved[0], 'approved');
          assert.ok(
            approved[1] === 'approved' ||
              approved[1]!.startsWith('CustomizationServiceRefusal'),
            approved[1],
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
