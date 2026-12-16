// postgres-suite: postgres-109 (estimate 420 s)
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { canonicalAuthoredProjection } from '../../packages/canonical-model/src/index.js';
import {
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  DRAFT_CUSTOMIZATION_TOOL,
  matchesCustomerCreditRefund,
  type DraftingModel,
} from '../../packages/customization/src/index.js';
import { openCustomizationService } from '../../packages/postgres-provider/src/customization-service.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import {
  withReadSnapshot,
  withTrustedRequestRead,
} from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { publishCustomerCredit } from '../helpers/staff-customer-credit.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';

// BUILDER-AI-REVIEW-1: can a saved guided AI refund cross into the signed-in
// staff review route? A signed-in author drafts a listed customer refund in
// plain English through the real service (scripted model), then submits the
// saved patch through the same service call the signed-in "Send for review"
// uses (prepareStaffReview), with the generation read from the author's own
// issued view. The route admits only Builder-saved patches today, so the AI
// proposal is refused: nothing is prepared, approved or activated. The
// smallest missing link is in docs/execution/audits/BUILDER-AI-REVIEW-1-boundary.md.
test('a saved guided AI refund is refused by the signed-in staff review route, and nothing is prepared or published', async () => {
  await withStaffBrowser(
    async (f) => {
      assert.ok(f.review);
      const pool = f.review.runtime;
      const { tenantId, environmentId } = f.realm;
      const ns = 'northstar.app:';
      const credit = ns + 'entity.custom_customer_receipt';
      const { session, paid } = await publishCustomerCredit(f);
      const { entry, queryGateway } = await staffDocumentGateway(
        f,
        session.handle,
      );

      // The scripted model: choose the open-item kinds, then send the listed
      // refund selection. It never writes a member or an unlisted ID.
      const answers = [
        {
          name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
          input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
        },
        {
          name: DRAFT_CUSTOMIZATION_TOOL,
          input: {
            kind: 'changeSet',
            selection: {
              kind: 'customerCreditRefund',
              credit,
              label: 'Guided refund',
              applicationLabel: 'Guided refund application',
              prefix: 'GR',
            },
          },
        },
      ];
      let turn = 0;
      const model: DraftingModel = {
        modelId: 'guided-refund-review',
        next() {
          const answer = answers[turn];
          turn += 1;
          assert.ok(answer, 'the drafter asked the model once too often');
          return Promise.resolve({
            text: '',
            toolCalls: [{ id: `t${String(turn)}`, ...answer }],
          });
        },
      };
      const authoredPath = 'apps/web/release/app.authored.json';
      const authored = JSON.parse(await readFile(authoredPath, 'utf8')) as {
        package: { packageId: string };
      };
      const port = (f.pool as unknown as { options: { port: number } }).options
        .port;
      const opened = await openCustomizationService({
        acknowledgement: readUnboundPermissionAcknowledgementFor(
          authoredPath,
          authored.package.packageId,
        ),
        firstPartyAuthored: authored,
        compiledApplication: JSON.parse(
          await readFile('apps/web/release/app.compiled.json', 'utf8'),
        ),
        databaseUrl: `postgresql://postgres@127.0.0.1:${String(port)}/postgres`,
        tenantSlug: 'staff-browser',
        migrationsDirectory: 'db/migrations',
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
        draftingModel: () => Promise.resolve(model),
      });
      try {
        const preparations = async () =>
          (
            await f.pool.query(
              `SELECT count(*)::int AS n FROM platform.release_activation_preparations
                WHERE tenant_id=$1 AND environment_id=$2`,
              [tenantId, environmentId],
            )
          ).rows[0].n as number;
        const approvals = async () =>
          (
            await f.pool.query(
              `SELECT count(*)::int AS n FROM platform.release_approvals
                WHERE tenant_id=$1 AND environment_id=$2`,
              [tenantId, environmentId],
            )
          ).rows[0].n as number;
        const prepared = await preparations();
        const approved = await approvals();

        // 1. The signed-in author's guided AI draft is saved.
        const drafted = await entry.run({}, (view) =>
          opened.service.draftFromRequest(
            'Refund a customer their available credit in cash',
            undefined,
            trustedContextForRequestRuntimeView(view),
            { view, queries: queryGateway },
          ),
        );
        assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
        assert.ok(drafted.status === 'drafted');
        const saved = (
          await f.pool.query(
            `SELECT channel, authored_by, patch_kind, convert_from(payload,'UTF8') AS payload
               FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`,
            [tenantId, environmentId, drafted.patchId],
          )
        ).rows[0] as {
          channel: string;
          authored_by: string;
          patch_kind: string;
          payload: string;
        };
        assert.equal(saved.channel, 'conversationalAi');
        assert.equal(saved.authored_by, session.actor.principalId);
        assert.equal(saved.patch_kind, 'changeSet');
        const parent = canonicalAuthoredProjection(
          (await session.active()).definition,
        ) as unknown as Record<string, unknown>;
        // The saved proposal is exactly a refund staff review would replay.
        assert.ok(
          matchesCustomerCreditRefund(parent, JSON.parse(saved.payload)),
          'the guided refund would not pass the staff review replay',
        );

        // 2. The author submits it through the staff review service call,
        // with the generation their own issued view and read snapshot give.
        const submit = () =>
          entry.run({}, async (view) => {
            const actor = trustedContextForRequestRuntimeView(view);
            const policyEpoch = await withReadSnapshot(pool, () =>
              withTrustedRequestRead(pool, actor, (_client, snapshot) =>
                Promise.resolve(snapshot?.policyVersion),
              ),
            );
            assert.ok(policyEpoch, 'no policy epoch for the signed-in view');
            return f.review!.prepare(drafted.patchId, actor, {
              pointerId: view.pointer.pointerId,
              releaseId: view.release.releaseId,
              fence: view.pointer.fence,
              policyEpoch,
            });
          });
        await assert.rejects(
          submit(),
          (error: unknown) => {
            assert.ok(
              error instanceof Error &&
                'code' in error &&
                error.code === 'CUSTOMIZE_CHANGE_NOT_FOUND',
              'review: the guided AI refund crossed into staff review',
            );
            return true;
          },
          'review: the guided AI refund crossed into staff review',
        );

        // 3. Nothing was prepared, approved or published.
        assert.equal(await preparations(), prepared, 'a review was prepared');
        assert.equal(await approvals(), approved, 'an approval was recorded');
        assert.equal(
          (await session.active()).release,
          paid.release,
          'the guided refund was published',
        );
      } finally {
        await opened.close();
      }
    },
    { drafts: true },
  );
});
