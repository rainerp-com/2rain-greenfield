// postgres-suite: postgres-307 (estimate 86 s)
/**
 * OO-2a fix round 2 on PostgreSQL: the composed runtime installs a release
 * declaring a carry-in (the activation parity check honours the release's
 * declared withholding marker), while the assistant still cannot see or plan
 * the carry-in: the live agent discovery withholds it by name and reason and
 * the live operation catalog keeps it. Control oo-2a-withheld-marker (unit)
 * names the marker; open-item-carry-in-customize.test.ts is the Customize path.
 */
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES } from '../../packages/postgres-provider/src/open-item-capability-executor.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { migrationsDirectory } from '../helpers/customization-fixture.js';
import { assertWithheldFromAssistant } from '../helpers/open-item-carry-in-live.js';
import { openItemApplication } from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'OO-2a: the composed runtime installs a release declaring a carry-in; the assistant is not offered it',
  { timeout: 1_200_000 },
  async () => {
    await withEphemeralPostgres(
      'open-item-carry-in-install',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'open-item-carry-in';
        const runtime = await createComposedApplicationRuntime({
          capabilityOperationExecutorFactories: [
            INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
          ],
          compiledApplication: openItemApplication({
            posting: true,
            carryIn: true,
          }),
          databaseUrl,
          tenantSlug,
          migrationsDirectory,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          localDemoIdentity: true,
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
        });
        try {
          await assertWithheldFromAssistant(pool, tenantSlug);
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
