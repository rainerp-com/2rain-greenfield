import { readFile } from 'node:fs/promises';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import type { DraftingModel } from '../../packages/customization/src/index.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

// BUILDER-SUPPLIER-CONFIRM-1: a second customization service on the staff
// browser fixture's database, used to seed AI-channel saves (optionally with
// a scripted drafting model). It never calls a live model.
export async function openWriter(f: { pool: unknown }, model?: DraftingModel) {
  const authoredPath = 'apps/web/release/app.authored.json';
  const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as {
    package: { packageId: string };
  };
  const port = (f.pool as { options: { port: number } }).options.port;
  return openCustomizationService({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      authored.package.packageId,
    ),
    firstPartyAuthored: authored,
    compiledApplication: readCompiledRelease('apps/web/release/app.compiled'),
    databaseUrl: `postgresql://postgres@127.0.0.1:${String(port)}/postgres`,
    tenantSlug: 'staff-browser',
    migrationsDirectory: 'db/migrations',
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
    ...(model && { draftingModel: () => Promise.resolve(model) }),
  });
}
