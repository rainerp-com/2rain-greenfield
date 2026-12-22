import type { TrustedRequestContext } from '@north-star/runtime';
import pg, { type Pool } from 'pg';
import {
  superviseWorkerPolls,
  type ScheduledWorker,
} from './worker-scheduler.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  PostgresWorkflowConsumer,
  WorkflowDateRowsDeferred,
  withWorkflowTransaction,
} from './workflow-consumer.js';
import {
  PostgresWorkflowExecution,
  WorkflowRemedyRefused,
  type WorkflowBusinessClock,
} from './workflow-execution.js';
import { PostgresWorkflowGateway } from './workflow-gateway.js';
import type { ModuleWriteInvariantProvider } from './module-write-invariants.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { registeredQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';

const ownerBuilt = (id: string | null) =>
  (id?.split(':')[1] ?? '').split('.')[1]?.startsWith('custom_') === true;

/** One scheduler pass. Separate pools keep enumeration off the request role. */
export class PostgresWorkflowWorker {
  readonly #consumer: PostgresWorkflowConsumer;
  readonly #execution: PostgresWorkflowExecution;
  readonly #gateway: PostgresWorkflowGateway;

  constructor(
    private readonly workerPool: Pool,
    private readonly runtimePool: Pool,
    writeInvariants: readonly ModuleWriteInvariantProvider[],
    businessClock?: WorkflowBusinessClock,
  ) {
    this.#consumer = new PostgresWorkflowConsumer(workerPool);
    this.#gateway = new PostgresWorkflowGateway(runtimePool, writeInvariants);
    this.#execution = new PostgresWorkflowExecution(
      workerPool,
      runtimePool,
      this.#gateway,
      undefined,
      businessClock,
    );
  }

  async poll(): Promise<void> {
    const failures: unknown[] = [];
    for (const scope of await this.#consumer.scopes()) {
      try {
        await this.#consumer.claim(scope);
      } catch (error) {
        failures.push(error);
        // X4-check 5: the claim committed and only some date rows were
        // deferred (surfaced above); running runs still advance.
        if (!(error instanceof WorkflowDateRowsDeferred)) continue;
      }
      try {
        await this.#execution.tick(scope);
      } catch (error) {
        failures.push(error);
      }
    }
    if (failures.length)
      throw new AggregateError(failures, 'Workflow scheduler pass failed');
  }

  remedy(
    operator: TrustedRequestContext,
    runIds: readonly string[],
    action: 'retry' | 'cancel',
  ) {
    return this.#execution.remedy(operator, runIds, action);
  }

  /**
   * BATCH-250A (LABOUR-COST-1 trace, workflow approval tasks): the waiting
   * steps whose operation writes an owner-built record the operator may not
   * read, by run. The operation gateway would ask for that read when the run
   * executes (its read-back); the worklist asks the same before showing the
   * step's exact inputs, and Approve is refused for them (review M2 ruling:
   * whoever may not read a record cannot approve a change to it).
   */
  async #unreadable(
    operator: TrustedRequestContext,
    approvals: readonly {
      runId: string;
      operationId: string;
      companyId: string | null;
    }[],
  ): Promise<ReadonlySet<string>> {
    const hidden = new Set<string>();
    if (!approvals.some(({ operationId }) => ownerBuilt(operationId)))
      return hidden;
    const view = await this.#gateway.loadView(operator);
    const operations = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    for (const approval of approvals) {
      const operation = operations.find(
        (candidate) => candidate.operationId === approval.operationId,
      );
      if (!operation) {
        hidden.add(approval.runId);
        continue;
      }
      const entity =
        operation.effect.kind === 'registeredCapabilityEffect'
          ? null
          : operation.effect.entity.targetId;
      if (!ownerBuilt(entity)) continue;
      const read = registeredQueryFromPinnedView(
        view,
        operation.readBackQueryId,
      )?.permissionId;
      if (!read || read === operation.permissionId) continue;
      const held = await withTrustedRequestTransaction(
        this.runtimePool,
        operator,
        async (client) =>
          (
            await client.query<{ held: boolean }>(
              `SELECT EXISTS (SELECT FROM platform.current_policy_memberships m
                 JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
                 JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
                WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
                  AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
                  AND g.permission_id = $4
                  AND (m.legal_entity_id IS NULL OR m.legal_entity_id = $5::uuid)) AS held`,
              [
                operator.tenantId,
                operator.environmentId,
                operator.principalId,
                read,
                approval.companyId,
              ],
            )
          ).rows[0]!.held,
      );
      if (!held) hidden.add(approval.runId);
    }
    return hidden;
  }

  async #approvals(operator: TrustedRequestContext) {
    const approvals = await withTrustedRequestTransaction(
      this.runtimePool,
      operator,
      async (client) =>
        (
          await client.query<{
            runId: string;
            cursor: number;
            fence: string;
            digest: string;
            companyId: string | null;
            summary: string;
            operationId: string;
            input: unknown;
          }>(
            `SELECT run_id AS "runId", cursor, fence::text, plan_digest AS digest,
                  approval.company_id AS "companyId",
                  plan.value #>> '{request,summary}' AS summary,
                  plan.value #>> '{request,operationId}' AS "operationId",
                  plan.value #> '{request,input}' AS input
             FROM platform.workflow_approval_worklist() AS approval
            CROSS JOIN LATERAL (SELECT convert_from(approval.plan, 'UTF8')::jsonb AS value) AS plan`,
          )
        ).rows,
    );
    const hidden = await this.#unreadable(operator, approvals);
    return approvals.map((approval) =>
      hidden.has(approval.runId)
        ? { ...approval, input: null, valuesHidden: true as const }
        : approval,
    );
  }

  async worklist(operator: TrustedRequestContext) {
    const approvals = await this.#approvals(operator);
    const capacity = await this.#gateway
      .withRemedyAuthority(operator, () =>
        withWorkflowTransaction(
          this.workerPool,
          {
            tenant_id: operator.tenantId,
            environment_id: operator.environmentId,
          },
          async (client) => ({
            suspended: (
              await client.query<{
                runId: string;
                workflowId: string;
                reason: string;
              }>(
                `SELECT run_id AS "runId", workflow_id AS "workflowId", reason
             FROM platform.workflow_runs
            WHERE tenant_id = $1 AND environment_id = $2 AND status = 'SUSPENDED'
            ORDER BY created_at, run_id LIMIT 100`,
                [operator.tenantId, operator.environmentId],
              )
            ).rows,
            waitingStarts: (
              await client.query<{
                instanceId: string;
                workflowId: string;
                disposition: string;
                notBefore: Date;
              }>(`SELECT instance_id AS "instanceId",workflow_id AS "workflowId",disposition,not_before AS "notBefore"
                   FROM platform.workflow_waiting_starts()`)
            ).rows,
          }),
        ),
      )
      .catch((error: unknown) => {
        if (error instanceof WorkflowRemedyRefused)
          return { suspended: [], waitingStarts: [] };
        throw error;
      });
    return { approvals, ...capacity };
  }

  async decide(
    operator: TrustedRequestContext,
    selection: { runId: string; cursor: number; fence: string; digest: string },
    decision: 'APPROVED' | 'DECLINED',
  ) {
    if (
      decision === 'APPROVED' &&
      (await this.#approvals(operator)).some(
        (approval) =>
          approval.runId === selection.runId && 'valuesHidden' in approval,
      )
    )
      return false;
    return withTrustedRequestTransaction(
      this.runtimePool,
      operator,
      async (client) =>
        (
          await client.query<{ decided: boolean }>(
            'SELECT platform.workflow_decide_approval($1, $2, $3, $4, $5) AS decided',
            [
              selection.runId,
              selection.cursor,
              selection.fence,
              selection.digest,
              decision,
            ],
          )
        ).rows[0]!.decided,
    );
  }
}

export interface WorkflowSchedulerConfig {
  readonly businessClock?: WorkflowBusinessClock;
  readonly workerDatabaseUrl: string;
  readonly runtimeDatabaseUrl: string;
}

export function workflowSchedulerConfig(
  env: NodeJS.ProcessEnv,
): WorkflowSchedulerConfig | undefined {
  const enabled = env.NORTH_STAR_WORKFLOW_SCHEDULER;
  if (enabled === undefined || enabled === 'off') return undefined;
  if (enabled !== 'on')
    throw new Error('NORTH_STAR_WORKFLOW_SCHEDULER must be on or off');
  const workerDatabaseUrl = env.NORTH_STAR_WORKFLOW_WORKER_DATABASE_URL;
  const runtimeDatabaseUrl = env.NORTH_STAR_WORKFLOW_RUNTIME_DATABASE_URL;
  validateRoleUrl(workerDatabaseUrl, 'north_star_workflow_worker');
  validateRoleUrl(runtimeDatabaseUrl, 'north_star_runtime');
  return { workerDatabaseUrl, runtimeDatabaseUrl };
}

function validateRoleUrl(
  url: string | undefined,
  role: string,
): asserts url is string {
  if (!url)
    throw new Error(`Workflow scheduler requires a database URL for ${role}`);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Invalid workflow scheduler database URL for ${role}`);
  }
  if (
    !['postgres:', 'postgresql:'].includes(parsed.protocol) ||
    parsed.username !== role
  )
    throw new Error(`Workflow scheduler requires a database URL for ${role}`);
}

export function startWorkflowScheduler(
  config: WorkflowSchedulerConfig,
  reportFailure: () => void,
  registrations: readonly ((pool: Pool) => ScheduledWorker)[],
  writeInvariants: readonly ModuleWriteInvariantProvider[],
) {
  validateRoleUrl(config.workerDatabaseUrl, 'north_star_workflow_worker');
  validateRoleUrl(config.runtimeDatabaseUrl, 'north_star_runtime');
  const workerPool = new pg.Pool({
    connectionString: config.workerDatabaseUrl,
    connectionTimeoutMillis: 5_000,
    max: 2,
  });
  const runtimePool = new pg.Pool({
    connectionString: config.runtimeDatabaseUrl,
    connectionTimeoutMillis: 5_000,
    max: 4,
  });
  workerPool.on('error', reportFailure);
  runtimePool.on('error', reportFailure);
  const worker = new PostgresWorkflowWorker(
    workerPool,
    runtimePool,
    writeInvariants,
    config.businessClock,
  );
  const stop = superviseWorkerPolls(
    [...registrations.map((register) => register(workerPool)), worker],
    reportFailure,
  );
  return {
    worker,
    async close() {
      await stop();
      await Promise.all([workerPool.end(), runtimePool.end()]);
    },
  };
}

export function superviseWorkflowPolls(
  worker: ScheduledWorker,
  reportFailure: () => void,
  interval?: number,
) {
  return superviseWorkerPolls([worker], reportFailure, interval);
}
