// postgres-suite: postgres-185 (estimate 200 s)
/**
 * ROLLBACK-DRIFT-1 on PostgreSQL, through the Customize service a person uses:
 * the two cases BATCH-251 found. A text field goes live, the owner presses
 * "Roll back the latest change" and adds a text field with another label; a
 * rate plan that drafts invoices is bound, rolled back, and a field is added.
 * Both were refused CATALOG_DRIFT.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

type Json = Record<string, unknown>;
const example = JSON.parse(
  readFileSync('apps/api/scripts/examples/service-billing.json', 'utf8'),
) as { kind: 'changeSet'; patches: Json[] };
const bindPlan = example.patches.at(-1)!;
const textField = (label: string): Json => ({
  kind: 'addField',
  entity: 'northstar.app:entity.custom_service_order',
  field: { label, type: 'text' },
});

test(
  'ROLLBACK-DRIFT-1: after Roll back the next change goes live, for a text field and for a rate plan',
  { timeout: 1_200_000 },
  async () => {
    await withEphemeralPostgres(
      'customize-after-roll-back',
      async ({ connection }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'customize-after-roll-back',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        const { service } = opened;
        try {
          const ship = async (change: unknown, refused: string) => {
            const drafted = await service.draft(change, 'visualBuilder');
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await service.approve(drafted.patchId);
            const activated = await service
              .activate(drafted.patchId)
              .catch((error: unknown) => {
                assert.fail(`${refused}: ${String((error as Error).message)}`);
              });
            assert.equal(activated.status, 'activated', refused);
          };
          const rolledBack = async () =>
            assert.equal((await service.rollback()).status, 'rolledBack');
          await ship(
            { kind: 'changeSet', patches: example.patches.slice(0, -1) },
            'the record types and the plan did not go live',
          );

          await ship(textField('Gate code'), 'the first field');
          await rolledBack();
          await ship(
            textField('Door note'),
            'a rolled back text field refused the next one',
          );

          await ship(bindPlan, 'the rate plan');
          await rolledBack();
          await ship(
            textField('Yard note'),
            'a rolled back rate plan refused the next field',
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
