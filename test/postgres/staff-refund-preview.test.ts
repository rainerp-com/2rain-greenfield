// postgres-suite: postgres-203 (estimate 105 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { ownerSession } from '../helpers/staff-preview-client.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  grantPreview,
  withoutSeatAuthor,
  staffPreviewSnapshot as snapshot,
} from '../helpers/staff-builder-preview.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { staffRefundActivePreview } from '../../packages/postgres-provider/src/staff-field-preview.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import {
  composeServingGateways,
  loadServingRelease,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { ObservabilityMetrics } from '../../packages/observability/src/index.js';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../packages/platform-runtime/src/index.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { AuthenticatedRequestRuntimeEntryAdapter } from '../../packages/runtime/src/request-runtime-view.js';

// BUILDER-REFUND-ACTIVE-1: the refund preview reads only the active, verified
// release the issued staff view pins, for a live environment author, over a
// paired Builder and record surface. It returns display fields and saves nothing.
test('staff refund preview reads the active release for a live author over a paired target and saves nothing', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const pool = f.review.runtime;
      const { tenantId, environmentId } = f.realm;
      const handle = await ownerSession(f);
      await withoutSeatAuthor(f);
      const { entry, queryGateway } = await staffDocumentGateway(f, handle);
      const preview = staffRefundActivePreview(pool, queryGateway);
      const app = 'northstar.app:';
      const target = {
        recordSurfaceId: app + 'surface.location_detail',
        builderSurfaceId: app + 'surface.location_detail_preview',
        queryId: app + 'query.location_get',
        entityId: app + 'entity.location',
      };
      // As in the web host, one read snapshot holds each request's reads.
      const run = (t: typeof target, refund?: unknown) =>
        withReadSnapshot(pool, () =>
          entry.run({}, (view) => preview(view, t, refund)),
        );
      const ready = { status: 'ready', entityLabel: 'Location', choices: [] };

      assert.equal(await run(target), null, 'non-author saw a refund preview');
      const grant = await grantPreview(f, f.company);
      assert.equal(
        await run(target),
        null,
        'company-only author grant opened a refund preview',
      );
      assert.equal((await grant.widen()).rowCount, 1);
      const before = await snapshot(f);
      const shown = await run(target);
      assert.deepEqual(shown, ready, 'live author was refused the preview');
      assert.equal(
        await entry.run({}, (view) => preview(view, target)),
        null,
        'refund preview read outside a request snapshot',
      );
      assert.doesNotMatch(
        JSON.stringify(shown),
        /change|patch|desired_state|definition/u,
      );
      // A choice of credit outside the release's readable credits is refused
      // and shows no refund terms.
      assert.deepEqual(
        await run(target, {
          credit: app + 'entity.location',
          label: 'Refund',
          applicationLabel: 'Refund application',
          prefix: 'RF',
        }),
        { status: 'invalid', entityLabel: 'Location', choices: [] },
        'refund of an unavailable credit was previewed',
      );
      for (const [reason, mismatched] of [
        [
          'swapped surfaces',
          {
            ...target,
            recordSurfaceId: target.builderSurfaceId,
            builderSurfaceId: target.recordSurfaceId,
          },
        ],
        [
          'record surface only',
          { ...target, builderSurfaceId: target.recordSurfaceId },
        ],
        [
          'unknown builder',
          { ...target, builderSurfaceId: app + 'surface.other' },
        ],
        ['other query', { ...target, queryId: app + 'query.item_get' }],
        ['other entity', { ...target, entityId: app + 'entity.item' }],
      ] as const)
        assert.equal(
          await run(mismatched),
          null,
          'refund preview accepted a mismatched target: ' + reason,
        );
      assert.deepEqual(
        await snapshot(f),
        before,
        'refund preview changed persistent business, grant or release rows',
      );
      // A service request, not a signed-in staff member, is refused before
      // any release read, even when its principal holds a live author grant.
      const serviceRole = [tenantId, environmentId, randomUUID()];
      await f.pool.query(
        "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'service-author')",
        serviceRole,
      );
      await f.pool.query(
        `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id,legal_entity_id)
          VALUES($1,$2,$3,gen_random_uuid(),$4,NULL)`,
        [...serviceRole, SYSTEM_EXECUTION_PRINCIPAL.principalId],
      );
      await f.pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES($1,$2,$3,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application')`,
        serviceRole,
      );
      const granted = await snapshot(f);
      const service = await new AuthenticatedRequestEntryAdapter(async () => ({
        tenantId,
        environmentId,
        principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
      })).enter({});
      const pointer = await readVerifiedServing(pool, service);
      assert.ok(pointer);
      const serving = await loadServingRelease(
        pool,
        service,
        pointer.releaseId,
      );
      const { policy } = composeServingGateways(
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
      const serviceEntry = new AuthenticatedRequestRuntimeEntryAdapter(
        new AuthenticatedRequestEntryAdapter(async () => ({
          tenantId,
          environmentId,
          principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
        })),
        new PostgresRequestRuntimeViewService(pool),
        policy,
      );
      assert.equal(
        await withReadSnapshot(pool, () =>
          serviceEntry.run({}, (view) => preview(view, target)),
        ),
        null,
        'a non-staff request saw a refund preview',
      );
      assert.deepEqual(await snapshot(f), granted);

      // A withheld author grant or a retired membership closes the preview.
      assert.equal((await grant.revoke()).rowCount, 1);
      assert.equal(
        await run(target),
        null,
        'revoked author saw a refund preview',
      );
      const restore = (table: string) =>
        f.pool.query(
          `UPDATE platform.${table} AS g SET revoked_at=NULL
             FROM platform.current_policy_roles AS r
            WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2
              AND r.role_key='preview-author'`,
          [tenantId, environmentId],
        );
      assert.equal(
        (await restore('current_policy_permission_grants')).rowCount,
        1,
      );
      assert.deepEqual(await run(target), ready);
      assert.equal((await grant.retireMembership()).rowCount, 1);
      assert.equal(
        await run(target),
        null,
        'retired author membership saw a refund preview',
      );
      assert.equal((await restore('current_policy_memberships')).rowCount, 1);
      assert.deepEqual(await run(target), ready);

      // The view pins the pointer fence it was issued at. Once the pointer
      // moves on, that view has no active release left to preview.
      let issued: Parameters<typeof preview>[0] | undefined;
      await withReadSnapshot(pool, () =>
        entry.run({}, (view) => {
          issued = view;
        }),
      );
      assert.ok(issued);
      assert.deepEqual(
        await withReadSnapshot(pool, () => preview(issued!, target)),
        ready,
      );
      await f.pool.query(
        'ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap',
      );
      try {
        const moved = await f.pool.query(
          `UPDATE platform.active_release_pointers SET fence = fence + 1
            WHERE tenant_id = $1 AND environment_id = $2`,
          [tenantId, environmentId],
        );
        assert.equal(moved.rowCount, 1);
      } finally {
        await f.pool.query(
          'ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap',
        );
      }
      assert.equal(
        await withReadSnapshot(pool, () => preview(issued!, target)),
        null,
        'refund preview read a stale release',
      );
    },
    { drafts: true },
  );
});
