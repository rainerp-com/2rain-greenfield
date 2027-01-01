/**
 * CODE-FLOW-1 on PostgreSQL: one company with both made-up trades, a workflow
 * made live through Customize as any is, the worker with a clock of its own,
 * and the people who answer what it proposes.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient, PoolConfig } from 'pg';

import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import {
  type ComposedApplicationRuntime,
  provisionLocalDemoAuthorization,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { catalogueReads } from '../../packages/postgres-provider/src/workflow-engine-reads.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import type { WorkflowAnswers } from '../../packages/postgres-provider/src/workflow-answers.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowExecution } from '../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import {
  documentAttachPermission,
  DOCUMENT_PERMISSIONS,
} from '../../packages/canonical-model/src/documents.js';
import { DEMO_DOCUMENT_SCANNER } from '../../packages/postgres-provider/src/document-content.js';
import {
  WorkflowPapers,
  type PaperReaderServices,
} from '../../packages/postgres-provider/src/workflow-papers.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { worldOver } from '../agent/agent-world.js';
import { entity, flowRelease, type FlowMade } from './workflow-flow-world.js';

export type { FlowMade } from './workflow-flow-world.js';
export type Actor = 'manager' | 'buyer';
/** Types of ours that these tests need a right on, beside the company's own. */
const OURS = new Set(['party', 'inventory_movement']);
const rightOf = (type: string, action: string, on = type) => ({
  action,
  permissionId: `northstar.app:permission.${OURS.has(type) ? '' : 'custom_'}${type}_${action}`,
  resourceId: OURS.has(on) ? `northstar.app:entity.${on}` : entity(on),
});

export async function flowDesk(
  connection: PoolConfig,
  pool: Pool,
  tenantSlug: string,
  types: readonly string[],
  /** What this company has besides: its own roles, and what is kept from them. */
  more: readonly unknown[] = [],
  /** The design of a company that has another trade as well. */
  release: typeof flowRelease = flowRelease,
  /** BILL-IN-1: a scripted reader of papers for the worker. */
  reader?: PaperReaderServices,
  /** What its server has besides. */
  has: {
    readonly documentDemoScanner?: true;
    readonly migrationsDirectory?: string;
  } = {},
) {
  const { user, host, port, database } = connection;
  const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
  const installed = {
    compiledApplication: release(more).compiled as never,
    databaseUrl,
    tenantSlug,
    ...(has.migrationsDirectory && {
      migrationsDirectory: has.migrationsDirectory,
    }),
  };
  const runtime = await openComposedApplicationRuntime({
    ...installed,
    ...has,
  });
  return deskOver(
    runtime,
    installed,
    connection,
    pool,
    types,
    (before) => release([...more, ...before]),
    reader,
  );
}

/** The same desk in a business that is open already. */
export async function deskOver(
  runtime: ComposedApplicationRuntime,
  installed: Parameters<typeof openCustomizeService>[0] & {
    readonly databaseUrl: string;
    readonly tenantSlug: string;
  },
  connection: PoolConfig,
  pool: Pool,
  types: readonly string[],
  /** Its design, with what is saved before something else. */
  release: (before: readonly unknown[]) => { readonly authored: unknown },
  reader?: PaperReaderServices,
) {
  const { databaseUrl, tenantSlug } = installed;
  const { database } = connection;
  const customization = await openCustomizeService(installed);
  const worker = rolePool(databaseUrl, 'north_star_workflow_worker', 3);
  const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 6);
  const { tenantId, environmentId } = runtime.identity;
  const scope = { tenant_id: tenantId, environment_id: environmentId };
  const world = worldOver(runtime, String(database), databaseUrl, tenantSlug);
  const service = customization.service;
  const approver = async () =>
    trustedContext({
      tenantId,
      environmentId,
      principalId: (
        await pool.query<{ id: string }>(
          'SELECT approving_human_id AS id FROM platform.release_approvals WHERE tenant_id=$1 AND approving_human_id IS NOT NULL LIMIT 1',
          [tenantId],
        )
      ).rows[0]!.id,
    });
  // The robot and its approver may read these types and make a probe.
  const bindings = types.flatMap((type) =>
    ['create', 'read'].map((action) => rightOf(type, action)),
  );
  // One that reads papers may put them on what it makes.
  if (reader)
    bindings.push(
      ...types
        .map((type) => rightOf(type, 'attach', type))
        .map((one) => ({
          ...one,
          permissionId: documentAttachPermission(one.resourceId),
        })),
      ...(['view', 'upload', 'download'] as const).map((action) => ({
        action,
        permissionId: DOCUMENT_PERMISSIONS[action],
        resourceId: 'northstar.documents:resource.attachments',
      })),
      {
        action: 'read',
        permissionId: 'northstar.runtime:permission.legal-entity-read-scope',
        resourceId: 'northstar.runtime:scope.legal-entity',
      },
    );
  const scans = rolePool(databaseUrl, 'north_star_document_scanner', 1);
  /** How far `later` moved the clock on. */
  let moved = 0;
  const papers =
    reader &&
    new WorkflowPapers(
      runtimePool,
      {
        files: { pool: scans, scanner: DEMO_DOCUMENT_SCANNER },
        ...reader,
      },
      () => performance.now() + moved,
    );
  const gateway = new PostgresWorkflowGateway(
    runtimePool,
    INVENTORY_WRITE_INVARIANTS,
    undefined,
    // As the local demo says: a company's own programs may run beside it.
    true,
    papers,
  );

  /** Saved, verified, approved and made live. Returns what was read. */
  const automate = async (made: FlowMade, before: readonly unknown[] = []) => {
    const operator = await approver();
    await provisionLocalDemoAuthorization(
      pool,
      operator,
      bindings,
      'flow-approver',
    );
    await provisionLocalDemoAuthorization(
      pool,
      {
        tenantId,
        environmentId,
        principalId: workflowAutomationPrincipal(
          tenantId,
          environmentId,
          made.workflowId,
        ),
      },
      bindings,
      `flow-${made.workflowId}`,
    );
    const sdk = generateWorkflowSdk(
      await gateway.loadView(operator),
      made.grants,
      undefined,
      undefined,
      made.trigger as never,
      // As Customize hands it in: the live design reads none of them yet.
      catalogueReads(engineCatalogue(release(before).authored)),
    );
    const bodyDigest = await withTrustedRequestTransaction(
      runtimePool,
      operator,
      (client) =>
        storeWorkflowBundle(client, operator, {
          body: made.body,
          executable: compileWorkflowBody(made.body, sdk).executable,
          authoredBy: operator.principalId,
          fixtures: made.fixtures as never,
        }),
    );
    const draft = await service.draft(
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6',
          workflowId: made.workflowId,
          trigger: made.trigger,
          bodyDigest,
          grants: made.grants,
          ...(made.wishes && { wishes: made.wishes }),
        },
      } as never,
      'conversationalAi',
    );
    assert.ok(draft.status === 'drafted', JSON.stringify(draft).slice(0, 3000));
    await service.approve(draft.patchId, draft.workflowReviewDigest);
    const live = await service.activate(draft.patchId);
    assert.equal(live.status, 'activated', JSON.stringify(live));
    return draft;
  };

  /** Any other change of the design, live as an owner makes it. */
  const publish = async (change: unknown) => {
    const draft = await service.draft(change as never, 'visualBuilder');
    assert.ok(draft.status === 'drafted', JSON.stringify(draft).slice(0, 3000));
    await service.approve(draft.patchId, draft.workflowReviewDigest);
    const live = await service.activate(draft.patchId);
    assert.equal(live.status, 'activated', JSON.stringify(live));
  };

  let now = new Date();
  const consumer = new PostgresWorkflowConsumer(worker);
  const execution = new PostgresWorkflowExecution(
    worker,
    runtimePool,
    gateway,
    undefined,
    () => now,
  );
  /** Passes of the worker until nothing is left to do. */
  const work = async () => {
    await consumer.claim(scope);
    for (let pass = 0; pass < 24; pass += 1) {
      await execution.tick(scope);
      await papers?.settled();
      const { rows } = await pool.query(
        "SELECT 1 FROM platform.workflow_runs WHERE tenant_id=$1 AND status='RUNNABLE' LIMIT 1",
        [tenantId],
      );
      if (!rows.length) return;
    }
    assert.fail('the worker never came to rest');
  };

  /** One request of a signed-in person of the demo. */
  const as = <T>(
    actor: Actor,
    act: (answers: WorkflowAnswers, view: RequestRuntimeView) => Promise<T>,
  ): Promise<T> =>
    runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) => act(runtime.workflowAnswers, view),
    );

  return {
    world,
    pool,
    runtimePool,
    worker,
    scope,
    tenantId,
    environmentId,
    service,
    execution,
    gateway,
    papers,
    automate,
    publish,
    work,
    /** What waits for its turn, or for the worker, begins. */
    claim: () => consumer.claim(scope),
    as,
    runtime,
    engines: runtime.engines,
    answers: runtime.workflowAnswers,
    queryGateway: runtime.queryGateway,
    /** Somebody with exactly these rights, in this company. */
    async person(
      name: string,
      /** `on`: the type the right is about, where it is another one. */
      rights: readonly (readonly [type: string, action: string, on?: string])[],
      /** The company's own role they hold; without one, no role of its. */
      staffRole?: string,
    ) {
      const principalId = randomUUID();
      await provisionLocalDemoAuthorization(
        pool,
        { tenantId, environmentId, principalId },
        rights.map(([type, action, on]) => rightOf(type, action, on)) as never,
        staffRole
          ? `staff-business:${staffRole}:${randomUUID()}`
          : `flow-person-${name}`,
      );
      return async <T>(
        act: (answers: WorkflowAnswers, view: RequestRuntimeView) => Promise<T>,
      ): Promise<T> =>
        act(
          runtime.workflowAnswers,
          await gateway.loadView({ tenantId, environmentId, principalId }),
        );
    },
    /** As who approves releases, through the same views as anybody. */
    async approver<T>(
      act: (answers: WorkflowAnswers, view: RequestRuntimeView) => Promise<T>,
    ): Promise<T> {
      return act(
        runtime.workflowAnswers,
        await gateway.loadView(await approver()),
      );
    },
    /** One yes-or-no question of the database, as who approves releases. */
    async asApprover(
      ask: (
        client: PoolClient,
      ) => Promise<{ readonly rows: { readonly ok: boolean }[] }>,
    ): Promise<boolean> {
      return withTrustedRequestTransaction(
        runtimePool,
        await approver(),
        async (client) => (await ask(client)).rows[0]!.ok,
        'read committed',
      );
    },
    /** As whoever approved the release: the one who may stop a run. */
    async stopAsApprover(runId: string) {
      return withTrustedRequestTransaction(
        runtimePool,
        await approver(),
        async (client) =>
          (
            await client.query<{ stopped: boolean }>(
              'SELECT platform.workflow_stop_run($1) AS stopped',
              [runId],
            )
          ).rows[0]!.stopped,
        'read committed',
      );
    },
    /** One transaction on the application's own login, for the walls. */
    async asDatabase<T>(
      who: Actor | 'robot',
      act: (client: PoolClient) => Promise<T>,
    ): Promise<T> {
      const principalId =
        who === 'robot'
          ? (
              await pool.query<{ id: string }>(
                'SELECT automation_principal_id AS id FROM platform.workflow_definitions WHERE tenant_id=$1 LIMIT 1',
                [tenantId],
              )
            ).rows[0]!.id
          : await runtime.entry.run(
              { headers: { cookie: `northstar-demo-actor=${who}` } },
              async (view) => view.principalId,
            );
      return withTrustedRequestTransaction(
        runtimePool,
        await trustedContext({ tenantId, environmentId, principalId }),
        act,
        'read committed',
      );
    },
    now: () => now.getTime(),
    /** The worker's own clock, moved on. */
    later(milliseconds: number) {
      now = new Date(now.getTime() + milliseconds);
      moved += milliseconds;
    },
    /** The runs a record started, with what each call gave. */
    async runs(recordId: string, workflowId?: string) {
      const { rows } = await pool.query<{
        run_id: string;
        status: string;
        reason: string | null;
        journal: { call: Record<string, unknown>; result: unknown }[];
      }>(
        `SELECT r.run_id, r.status, r.reason, coalesce((SELECT jsonb_agg(jsonb_build_object(
                  'call',convert_from(q.canonical_bytes,'UTF8')::jsonb,'result',convert_from(a.canonical_bytes,'UTF8')::jsonb) ORDER BY q.cursor)
                FROM platform.workflow_journal q JOIN platform.workflow_journal a USING (tenant_id,environment_id,run_id,cursor)
               WHERE q.run_id=r.run_id AND q.kind='REQUEST' AND a.kind='RESULT'),'[]'::jsonb) AS journal
           FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
          WHERE r.tenant_id=$1 AND ($3::text IS NULL OR r.workflow_id=$3) AND (SELECT s.trigger_record_id FROM platform.record_creation_occurrences o,
                  LATERAL (SELECT o.record_id AS trigger_record_id) s
                 WHERE o.occurrence_id=i.creation_occurrence_id)=$2::uuid
          ORDER BY r.created_at`,
        [tenantId, recordId, workflowId ?? null],
      );
      return rows;
    },
    async close() {
      await Promise.all([worker.end(), runtimePool.end(), scans.end()]);
      await customization.close();
      await runtime.close();
    },
  };
}
export type FlowDesk = Awaited<ReturnType<typeof flowDesk>>;
