/**
 * ATOMIC-TASK S1 -- the Task coordinator (docs/design-notes/ATOMIC-TASK.md §4).
 *
 * A Task declared `commit: 'together'` runs every step on ONE connection in
 * ONE transaction and commits once: either every step happens or none does.
 *
 *  1. BEGIN read committed; lock_timeout; runtime login; trusted identity.
 *  2. Every planned stock identity lock, ascending, before any savepoint or
 *     row lock (an empty plan takes none). The connection is registered as a
 *     Task's, so any later stock acquisition on it ASSERTS, never locks.
 *  3. The Task's own request key and receipt (the trust service, on this
 *     connection): a stored Task receipt replays and no step runs.
 *  4. The steps, each joining the held transaction (record writer helpers).
 *  5. SET CONSTRAINTS ALL IMMEDIATE; no stock fact written outside an
 *     enlisted posting; the Task receipt; COMMIT.
 *  6. Any error: ROLLBACK. A deadlock or lock timeout retries 1-5 once.
 *  7. finally: RESET ROLE, RESET ALL, release -- here only, never in a step.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import type { TrustedRequestContext } from '@north-star/runtime';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import type { TrustedActorEnvelope } from '../../platform-runtime/src/trust/contracts.js';
import {
  TaskCommitUncertainError,
  TaskForeignStockWriteError,
  TaskKeyReusedError,
} from './atomic-task-errors.js';
// The kernel's own wait (owner setting `stockWaitSeconds`, default 15 s, note §13 C).
import { inventoryPostingLockTimeoutMilliseconds } from './inventory-posting-service.js';
import { runHeldTask, type HeldTask } from './record-writer-transaction.js';
import {
  assertRuntimeLoginRole,
  setTransactionDeadline,
  setTrustedIdentity,
  withoutReadSnapshot,
  withTrustedRequestTransaction,
} from './request-context.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import {
  acquireTaskStockLocks,
  releaseTaskStockLocks,
  type ScopedStockIdentityV1,
} from './stock-serializer.js';
import {
  PostgresTrustService,
  TrustEvidenceError,
  type AcceptedMutationReceipt,
} from './trust/postgres-trust-service.js';

export {
  TaskCommitUncertainError,
  TaskForeignStockWriteError,
  TaskKeyReusedError,
  TaskStepAlreadyCommittedError,
} from './atomic-task-errors.js';

/** What one Task run commits as its own receipt. */
export interface TaskRunResult {
  readonly steps: readonly {
    readonly stepId: string;
    readonly skipped: boolean;
    readonly invocationId: string | null;
    readonly recordId: string | null;
  }[];
}

export interface TaskRun {
  readonly pool: Pool;
  readonly context: TrustedRequestContext;
  readonly actor: TrustedActorEnvelope;
  readonly actionId: string;
  readonly idempotencyKey: string;
  readonly inputDigest: string;
  readonly release: {
    readonly releaseId: string;
    readonly contentHash: string;
    readonly pointerId: string;
    readonly fence: number;
  };
  readonly channel: 'UI' | 'AGENT' | 'API';
  readonly policyVersion: string;
  readonly policyEvaluatorVersion: string;
  /** The record the Task is about (its change document names it). */
  readonly record: { readonly entityId: string; readonly recordId: string };
  /** Every stock identity of every kernel step, from the reviewed plan. */
  readonly identities: readonly ScopedStockIdentityV1[];
}

export interface TaskOutcome {
  readonly replayed: boolean;
  readonly receipt: AcceptedMutationReceipt<TaskRunResult>;
}

/** Test seam for the expected-red controls; product code never sets it. */
export const taskCoordinatorHooks: {
  afterStep?: (stepId: string, client: PoolClient) => Promise<void>;
} = {};

const RETRYABLE = new Set(['40P01', '55P03']);

function sqlState(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const direct = (error as { code?: unknown }).code;
  if (typeof direct === 'string' && /^[0-9A-Z]{5}$/u.test(direct))
    return direct;
  const meta = (error as { providerMetadata?: { sqlstate?: unknown } })
    .providerMetadata?.sqlstate;
  if (typeof meta === 'string') return meta;
  const cause = (error as { cause?: unknown }).cause;
  return cause ? sqlState(cause) : undefined;
}

/** True when the error is the one retry this coordinator owns. */
export function isTaskRetryable(error: unknown): boolean {
  const state = sqlState(error);
  return state !== undefined && RETRYABLE.has(state);
}

async function factCounters(
  client: PoolClient,
): Promise<ReadonlyMap<string, bigint>> {
  const result = await client.query<{ relname: string; written: string }>(
    `SELECT relname, (n_tup_ins + n_tup_upd + n_tup_del)::text AS written
       FROM pg_catalog.pg_stat_xact_user_tables
      WHERE schemaname = 'north_star_module'`,
  );
  return new Map(result.rows.map((r) => [r.relname, BigInt(r.written)]));
}

/** §4.3 item 6: every stock fact row this transaction wrote was written by
 * an enlisted posting; nothing else may write the ledger inside a Task. */
async function assertNoForeignFactWrites(
  client: PoolClient,
  baseline: ReadonlyMap<string, bigint>,
  task: HeldTask,
  factRelations: ReadonlySet<string>,
): Promise<void> {
  const current = await factCounters(client);
  const foreign: string[] = [];
  for (const relation of new Set([...factRelations, ...task.factRelations])) {
    const total =
      (current.get(relation) ?? 0n) - (baseline.get(relation) ?? 0n);
    if (total !== (task.kernelWrites.get(relation) ?? 0n))
      foreign.push(relation);
  }
  if (foreign.length) throw new TaskForeignStockWriteError(foreign.sort());
}

/**
 * The stock fact relations in this database, read from the catalog the
 * materializer installs (so a Task with no kernel step is checked too): every
 * movement table (it carries the effect-reservation and fact-immutability
 * triggers), the reservation companion and the posted balance (named in the
 * arguments of the movement table's two AFTER INSERT triggers).
 */
async function storedFactRelations(client: PoolClient): Promise<Set<string>> {
  const result = await client.query<{ relname: string }>(
    `WITH fact_triggers AS (
       SELECT c.relname, p.proname, t.tgargs
         FROM pg_catalog.pg_trigger t
         JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
         JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
         JOIN pg_catalog.pg_proc p ON p.oid = t.tgfoid
        WHERE n.nspname = 'north_star_module'
          AND p.proname IN ('reserve_inventory_movement_effect',
                            'reject_inventory_fact_mutation',
                            'nsm_posted_stock_balance_v1'))
     SELECT relname FROM fact_triggers
      WHERE proname <> 'reject_inventory_fact_mutation'
     UNION
     SELECT regexp_replace(split_part(encode(tgargs, 'escape'), '\\000', 1),
                           '^north_star_module\\.', '')
       FROM fact_triggers
      WHERE proname IN ('reserve_inventory_movement_effect', 'nsm_posted_stock_balance_v1')`,
  );
  return new Set(result.rows.map((r) => r.relname));
}

/**
 * Run `steps` as one Task. `steps` runs inside the held transaction and
 * returns the per-step summary the Task receipt records; it must throw on
 * any refusal (a non-succeeded step result is a refusal, note §4.1 step 7).
 */
export async function runTaskTogether(
  run: TaskRun,
  steps: () => Promise<TaskRunResult>,
): Promise<TaskOutcome> {
  return withoutReadSnapshot(() => runTaskAttempts(run, steps));
}

async function runTaskAttempts(
  run: TaskRun,
  steps: () => Promise<TaskRunResult>,
): Promise<TaskOutcome> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await attemptTask(run, steps);
    } catch (error) {
      if (attempt === 0 && isTaskRetryable(error)) continue;
      throw error;
    }
  }
}

async function attemptTask(
  run: TaskRun,
  steps: () => Promise<TaskRunResult>,
): Promise<TaskOutcome> {
  const { pool, context } = run;
  const client = await pool.connect();
  // A connection lost mid-Task (crash, termination) must not crash the
  // process: it is recorded, the Task fails, and the connection is destroyed.
  let broken: Error | undefined;
  const onError = (error: Error) => {
    broken = error;
  };
  client.on('error', onError);
  let open = false;
  let ranSteps = false;
  try {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    open = true;
    await client.query("SELECT set_config('lock_timeout', $1::text, true)", [
      `${String(inventoryPostingLockTimeoutMilliseconds)}ms`,
    ]);
    const remaining = requestDeadline.getStore();
    if (remaining) await setTransactionDeadline(client, remaining);
    await assertRuntimeLoginRole(client, 'north_star_runtime');
    await setTrustedIdentity(client, context);
    const baseline = await factCounters(client);
    await acquireTaskStockLocks(client, run.identities);
    const task: HeldTask = {
      client,
      stepsRunning: false,
      kernelWrites: new Map(),
      factRelations: new Set(),
    };
    const trust = new PostgresTrustService(pool);
    let receipt: AcceptedMutationReceipt<TaskRunResult>;
    try {
      receipt = await runHeldTask(pool, context, task, () =>
        trust.executeTaskOn<TaskRunResult>(
          client,
          context,
          run.actor,
          {
            actionId: run.actionId,
            idempotencyKey: run.idempotencyKey,
            inputDigest: run.inputDigest,
            releaseContentHash: run.release.contentHash,
            releaseId: run.release.releaseId,
            pointerId: run.release.pointerId,
            fence: run.release.fence,
          },
          async () => {
            ranSteps = true;
            task.stepsRunning = true;
            const result = await steps();
            task.stepsRunning = false;
            const metadata = {
              steps: {
                classification: 'INTERNAL' as const,
                value: JSON.stringify(result.steps.map((s) => s.stepId)),
              },
            };
            return {
              mutationResult: result,
              command: {
                actionId: run.actionId,
                causationId: null,
                channel: run.channel,
                correlationId: randomUUID(),
                invocationId: randomUUID(),
                metadata,
                releaseContentHash: run.release.contentHash,
                releaseId: run.release.releaseId,
                policy: {
                  decision: 'ALLOW' as const,
                  evaluatorVersion: run.policyEvaluatorVersion,
                  policyVersion: run.policyVersion,
                  relevantInputs: metadata,
                  schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
                },
                change: {
                  changeDocumentId: randomUUID(),
                  recordId: run.record.recordId,
                  recordType: run.record.entityId,
                  revision: 1,
                  changes: [
                    {
                      classification: 'INTERNAL' as const,
                      fieldId: 'atomic_task',
                      oldState: { state: 'ABSENT' as const },
                      newState: {
                        state: 'VALUE' as const,
                        value: run.actionId,
                      },
                    },
                  ],
                },
                event: {
                  eventId: randomUUID(),
                  eventSchemaVersion: 'northstar.atomic-task-event/v1',
                  eventType: 'northstar.runtime:event.task_done',
                  payload: metadata,
                },
                outbox: {
                  outboxId: randomUUID(),
                  deduplicationKey: `${run.actionId}:${context.principalId}:${run.idempotencyKey}`,
                },
              },
            };
          },
        ),
      );
    } catch (error) {
      if (
        error instanceof TrustEvidenceError &&
        error.code === 'SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT' &&
        !ranSteps
      )
        throw new TaskKeyReusedError();
      throw error;
    }
    // Deferred checks fire now (after the Task receipt's own deferred trust
    // rows exist), then the stock fact observation, then COMMIT (§4.3 item 6).
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    await assertNoForeignFactWrites(
      client,
      baseline,
      task,
      await storedFactRelations(client),
    );
    try {
      await client.query('COMMIT');
    } catch (error) {
      open = false;
      // A server answer with a SQLSTATE means it did not commit; no answer
      // at all (the connection was lost) leaves it unknown (note §4.1 step 9).
      if (sqlState(error) === undefined)
        throw new TaskCommitUncertainError(error);
      throw error;
    }
    open = false;
    return { replayed: !ranSteps, receipt };
  } catch (error) {
    if (open && !broken) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        throw new AggregateError(
          [error, rollbackError],
          'task and its rollback both failed',
        );
      }
    }
    throw error;
  } finally {
    releaseTaskStockLocks(client);
    try {
      if (!broken) {
        await client.query('RESET ROLE');
        await client.query('RESET ALL');
      }
    } catch (error) {
      broken = error instanceof Error ? error : new Error(String(error));
    } finally {
      client.off('error', onError);
      client.release(broken ?? undefined);
    }
  }
}

/** §4.1 step 1: the committed Task receipt for `K`, read before any
 * pre-check can word a refusal. A short read; the authority is the locked
 * lookup inside the Task. */
export async function findTaskReceipt(
  pool: Pool,
  context: TrustedRequestContext,
  actionId: string,
  idempotencyKey: string,
): Promise<{
  readonly inputDigest: string;
  readonly principalId: string;
  readonly steps: TaskRunResult['steps'];
  readonly trust: {
    readonly invocationId: string;
    readonly changeDocumentId: string;
    readonly domainEventId: string;
    readonly outboxId: string;
  };
} | null> {
  return withoutReadSnapshot(() =>
    withTrustedRequestTransaction(pool, context, async (client) => {
      const { rows } = await client.query<{
        principal_id: string;
        input_digest: string;
        mutation_result: TaskRunResult;
        invocation_id: string;
        change_document_id: string;
        domain_event_id: string;
        outbox_id: string;
      }>(
        `SELECT principal_id::text, input_digest, mutation_result, invocation_id::text,
                change_document_id::text, domain_event_id::text, outbox_id::text
           FROM platform.semantic_operation_receipts
          WHERE tenant_id = $1 AND environment_id = $2
            AND action_id = $3 AND idempotency_key = $4`,
        [context.tenantId, context.environmentId, actionId, idempotencyKey],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        inputDigest: row.input_digest,
        principalId: row.principal_id,
        steps: row.mutation_result.steps,
        trust: {
          invocationId: row.invocation_id,
          changeDocumentId: row.change_document_id,
          domainEventId: row.domain_event_id,
          outboxId: row.outbox_id,
        },
      };
    }),
  );
}
