/** The installed application of `changes`, on one database. */
import type { ClientConfig } from 'pg';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { migrationsDirectory } from './customization-fixture.js';
import { rentalApplication } from './line-totals-fixture.js';
import { designed } from './many-makers-fixture.js';

export const startOn = (
  connection: ClientConfig,
  tenantSlug: string,
  changes: Parameters<typeof designed>[0],
) => {
  const authored = designed(changes);
  return createComposedApplicationRuntime({
    compiledApplication: rentalApplication(
      authored as never,
      customPermissionBindings(authored as never),
    ),
    databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
    tenantSlug,
    migrationsDirectory,
    inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
    localDemoIdentity: true,
    queryPolicyNarrowing: 'none',
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
  });
};
