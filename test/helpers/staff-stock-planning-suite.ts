/**
 * CI-SPEED-1: the shared world of ../postgres/staff-stock-planning.test.ts's parts,
 * moved here unchanged when the file was split by top-level test
 * (scripts/split-test-file.mjs). Importing it registers the suite's hooks.
 */
import assert from 'node:assert/strict';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { ObservabilityMetrics } from '../../packages/observability/src/index.js';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../packages/platform-runtime/src/index.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { AuthenticatedRequestRuntimeEntryAdapter } from '../../packages/runtime/src/request-runtime-view.js';
import {
  composeServingGateways,
  loadServingRelease,
  readVerifiedServing,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { readPublishedStockAccess } from '../../packages/postgres-provider/src/published-stock-access-read.js';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';

// The staff document gateways composed as `staffDocumentGateway` composes
// them, keeping the serving release's current-policy evaluator. The stock
// access read takes each view from the same signed-in entry.
export async function stockAccessReader(
  f: BrowserStaffFixture,
  handle: string,
) {
  assert.ok(f.review);
  const pool = f.review.runtime;
  const { tenantId, environmentId } = f.realm;
  const service = await new AuthenticatedRequestEntryAdapter(async () => ({
    tenantId,
    environmentId,
    principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
  })).enter({});
  const pointer = await readVerifiedServing(pool, service);
  assert.ok(pointer);
  const serving = await loadServingRelease(pool, service, pointer.releaseId);
  const { policy, operationGateway } = composeServingGateways(
    pool,
    pool,
    service,
    serving,
    new ObservabilityMetrics(),
    {
      approvalPool: f.review.approvals,
      capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
      providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
      writeInvariants: INVENTORY_WRITE_INVARIANTS,
    },
  );
  const entry = new AuthenticatedRequestRuntimeEntryAdapter(
    staffRequestEntry(pool, () => ({
      tenantId,
      environmentId,
      digest: digest(handle),
      foreground: false,
    })),
    new PostgresRequestRuntimeViewService(pool),
    policy,
  );
  return {
    servingReleaseId: serving.releaseId,
    // A fresh signed-in view per read: a view issued before a policy change
    // is stale by design.
    read: (operationId: string, legalEntityId: string) =>
      entry.run({}, (view) =>
        readPublishedStockAccess(
          { pool, currentPolicy: policy, operations: operationGateway },
          view,
          operationId,
          legalEntityId,
        ),
      ),
  };
}
