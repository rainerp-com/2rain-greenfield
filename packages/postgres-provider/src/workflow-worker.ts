import { selectLocalDemoWorkflowThread } from './workflow-isolate-mode.js';
export { selfTestWorkflowIsolate } from './workflow-isolate.js';
import type { TrustedRequestContext } from '@north-star/runtime';
import pg, { type Pool } from 'pg';
import {
  superviseWorkerPolls,
  type ScheduledWorker,
} from './worker-scheduler.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  PostgresWorkflowConsumer,
  withWorkflowTransaction,
} from './workflow-consumer.js';
import {
  PostgresWorkflowExecution,
  WorkflowRemedyRefused,
  type WorkflowBusinessClock,
} from './workflow-execution.js';
import { PostgresWorkflowGateway } from './workflow-gateway.js';
import type { ModuleWriteInvariantProvider } from './module-write-invariants.js';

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

  async worklist(operator: TrustedRequestContext) {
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

  decide(
    operator: TrustedRequestContext,
    selection: { runId: string; cursor: number; fence: string; digest: string },
    decision: 'APPROVED' | 'DECLINED',
  ) {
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
  localDemoStoreUrl?: string,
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
  const ready =
    localDemoStoreUrl === undefined
      ? Promise.resolve()
      : (async () => {
          const installer = new pg.Pool({
            connectionString: localDemoStoreUrl,
            max: 1,
          });
          try {
            await selectLocalDemoWorkflowThread(
              installer,
              workerPool,
              runtimePool,
            );
          } finally {
            await installer.end();
          }
        })();
  const stop = ready.then(() =>
    superviseWorkerPolls(
      [...registrations.map((register) => register(workerPool)), worker],
      reportFailure,
    ),
  );
  void stop.catch(reportFailure);
  return {
    ready,
    worker,
    async close() {
      await (
        await stop.catch(() => undefined)
      )?.();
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
