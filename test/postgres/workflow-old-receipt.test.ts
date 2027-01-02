// postgres-suite: postgres-142 (estimate 300 s)
/**
 * BUILT-IN-OUT-1, end to end: a company made workflows on the goods receipt the
 * application once had, and then takes the version that has none. Company code
 * never stops an upgrade (the rule of CODE-FLOW-1): one that nothing starts any
 * more, and one that also reads the old receipt, both stay, rest, and say so;
 * the company goes on changing its design.
 */
import { ordersDesign } from '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  provisionLocalDemoAuthorization,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const APP = 'northstar.app';
const EXPECTED = `${APP}:query.expected_receipt_list`;
const ASKED = {
  [`${APP}:parameter.expected_receipt_list_legal_entity_scope`]: COMPANY,
};
const receipt = {
  type: 'goodsReceiptPosted',
  eventId: randomUUID(),
  receiptId: randomUUID(),
  legalEntityId: COMPANY,
};
const WAITS = {
  workflowId: 'after-receiving',
  grants: { queries: [], operations: [] },
  body: 'sdk.sleep(10);',
  effects: [{ call: { kind: 'sleep', milliseconds: 10 }, result: null }],
};
const READS = {
  workflowId: 'reads-the-receipt',
  grants: { queries: [EXPECTED], operations: [] },
  body: `sdk.query(${JSON.stringify(EXPECTED)}, ${JSON.stringify(ASKED)});`,
  effects: [
    {
      call: { kind: 'query', id: EXPECTED, input: ASKED },
      result: { outcome: 'exact', records: [] },
    },
  ],
};

type Row = Record<string, unknown>;
/**
 * The next version as a database can take it: nothing posts a receipt any more
 * and the list of what is still to come in is gone. (The one that ships has no
 * tables for them either, so a database with them is set up again.)
 */
function withoutReceiving(): Row {
  const design = ordersDesign();
  const POST = `${APP}:operation.goods_receipt_post`;
  const PAGE = `${APP}:surface.expected_receipt_list`;
  const rows = (of: unknown) => of as Row[];
  const without = (of: unknown, id: string) =>
    rows(of).filter((row) => !JSON.stringify(row).includes(`"${id}"`));
  design.operations = without(design.operations, POST);
  design.queries = without(design.queries, EXPECTED);
  design.surfaces = rows(design.surfaces).filter(
    ({ surfaceId }) => surfaceId !== PAGE,
  );
  for (const surface of rows(design.surfaces)) {
    const launcher = surface.launcher as Row | undefined;
    if (launcher) launcher.tiles = without(launcher.tiles, PAGE);
    if (surface.surfaceId !== `${APP}:surface.purchase_order_detail`) continue;
    const page = surface.composition as {
      actions: Row[];
      presentation: { progression: { next: Row[] } };
    };
    const kept = without(page.actions, POST);
    const { progression } = page.presentation;
    progression.next = progression.next.filter(
      ({ action }) =>
        !page.actions.some(
          (one) => one.actionId === action && !kept.includes(one),
        ),
    );
    page.actions = kept;
  }
  return design;
}

test(
  'two workflows on the old goods receipt rest, say so, and stop nothing',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'workflow-old-receipt',
      async ({ connection, pool }) => {
        const before = readCompiledRelease('apps/web/release/app.compiled');
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'old-receipt',
          compiledApplication: before,
        };
        const first = await openComposedApplicationRuntime(options);
        const { tenantId, environmentId } = first.identity;
        const older = await openCustomizeService(options);
        const runtimePool = rolePool(
          options.databaseUrl,
          'north_star_runtime',
          3,
        );
        try {
          const operator = await trustedContext({
            tenantId,
            environmentId,
            principalId: (
              await pool.query<{ id: string }>(
                'SELECT approving_human_id AS id FROM platform.release_approvals WHERE tenant_id=$1 AND approving_human_id IS NOT NULL LIMIT 1',
                [tenantId],
              )
            ).rows[0]!.id,
          });
          const reads = [
            {
              action: 'read',
              permissionId: `${APP}:permission.purchase_order_read`,
              resourceId: `${APP}:entity.purchase_order`,
            },
          ];
          await provisionLocalDemoAuthorization(pool, operator, reads, 'asks');
          const gateway = new PostgresWorkflowGateway(
            runtimePool,
            INVENTORY_WRITE_INVARIANTS,
            undefined,
            true,
          );
          for (const { workflowId, grants, body, effects } of [WAITS, READS]) {
            await provisionLocalDemoAuthorization(
              pool,
              {
                tenantId,
                environmentId,
                principalId: workflowAutomationPrincipal(
                  tenantId,
                  environmentId,
                  workflowId,
                ),
              },
              reads,
              workflowId,
            );
            const sdk = generateWorkflowSdk(
              await gateway.loadView(operator),
              grants,
            );
            const bodyDigest = await withTrustedRequestTransaction(
              runtimePool,
              operator,
              (client) =>
                storeWorkflowBundle(client, operator, {
                  body,
                  executable: compileWorkflowBody(body, sdk).executable,
                  authoredBy: operator.principalId,
                  fixtures: [{ event: receipt, effects }] as never,
                }),
            );
            const draft = await older.service.draft(
              {
                kind: 'saveWorkflow',
                workflow: {
                  schemaVersion: 'v6',
                  workflowId,
                  trigger: 'goodsReceiptPosted',
                  bodyDigest,
                  grants,
                },
              },
              'conversationalAi',
            );
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            await older.service.approve(
              draft.patchId,
              draft.workflowReviewDigest,
            );
            await older.service.activate(draft.patchId);
          }
          const live = await older.service.workflows();
          assert.deepEqual(
            live.map((one) => [one.workflowId, 'idle' in one, 'rests' in one]),
            [
              [WAITS.workflowId, false, false],
              [READS.workflowId, false, false],
            ],
          );
        } finally {
          await older.close();
          await first.close();
        }

        const newer = {
          ...options,
          compiledApplication: nextPlatformRelease(before, withoutReceiving()),
        };
        const runtime = await openComposedApplicationRuntime(newer);
        const { service, close } = await openCustomizeService(newer);
        const worker = rolePool(
          options.databaseUrl,
          'north_star_workflow_worker',
          2,
        );
        try {
          const prepared = runtime.customizationUpgrade;
          assert.ok(
            prepared?.status === 'drafted',
            `a workflow of the company stopped the new version: ${JSON.stringify(prepared)}`,
          );
          await service.approve(prepared.upgradeId);
          const moved = await service.activate(prepared.upgradeId);
          assert.equal(moved.status, 'activated', JSON.stringify(moved));
          // Whoever approves it reads which one loses what it reads.
          assert.match(
            prepared.renderedDiff,
            /The workflow “reads-the-receipt” rests from now on: nothing starts it\./u,
          );
          const [waits, reads, ...more] = await service.workflows();
          assert.deepEqual(more, []);
          assert.deepEqual(
            [waits?.workflowId, waits && 'idle' in waits && waits.idle],
            [WAITS.workflowId, true],
          );
          assert.equal(reads?.workflowId, READS.workflowId);
          assert.match(
            String('rests' in reads && reads.rests),
            /an action or list it uses, is not there any more/u,
          );
          assert.match(reads.trigger, /^Nothing here starts it/u);
          assert.equal(reads.body.includes(EXPECTED), true, 'its code is lost');
          assert.equal(
            await new PostgresWorkflowConsumer(worker).claim({
              tenant_id: tenantId,
              environment_id: environmentId,
            }),
            0,
          );
          const next = await service.draft(
            {
              kind: 'addRecordType',
              label: 'Crate',
              fields: [{ label: 'Name', type: 'text', required: true }],
            },
            'visualBuilder',
          );
          assert.ok(next.status === 'drafted', JSON.stringify(next));
          await service.approve(next.patchId);
          const saved = await service.activate(next.patchId);
          assert.equal(saved.status, 'activated', JSON.stringify(saved));
        } finally {
          await worker.end();
          await close();
          await runtime.close();
          await runtimePool.end();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
