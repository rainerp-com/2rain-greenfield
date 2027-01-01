import { PART_NOT_THERE } from '../../canonical-model/src/run-ends.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import {
  LEGACY_WORKFLOW_SDK_VERSION,
  supportsWorkflowSdk,
} from './workflow-sdk-version.js';
import { createHash } from 'node:crypto';

import { canonicalize } from '@north-star/canonical-model';
import {
  AuthenticatedRequestEntryAdapter,
  assertTrustedRequestContext,
  type TrustedRequestContext,
} from '@north-star/runtime';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import { startedForPerson, type MailOfRun } from './workflow-person-run.js';
import type { Pool, PoolClient } from 'pg';

import { RECEIPT_POSTED_EVENT } from '../../domain/src/retired-order-bindings.js';
import {
  CanonicalIdSchema,
  ClockTriggerSchema,
  FileTriggerSchema,
  MailTriggerSchema,
  ConditionOnRecordTriggerSchema,
  ScheduledOnFieldTriggerSchema,
  type WorkflowTrigger,
} from '../../canonical-model/src/schemas.js';
import {
  operationFaultOf,
  passingCauseOf,
} from '../../runtime/src/operation-fault.js';
import { CompanyCodeNoRoom } from './company-code-place.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  lockWorkflowPointer,
  verifiedWorkflowWatermark,
  withWorkflowTransaction,
  type WorkflowPointer,
  type WorkflowScope,
} from './workflow-consumer.js';
import {
  MAXIMUM_WORKFLOW_EFFECT_BYTES,
  WorkflowWatchdogExpired,
} from './workflow-isolate.js';
import {
  InMemoryWorkflowRun,
  WorkflowGuestError,
  WorkflowCpuLimit,
  retryWorkflowStep,
} from './workflow-run.js';
import {
  flowFirstMet,
  flowPast,
  flowTwin,
  isFlowCallKind,
  type FlowStanding,
  type FlowTicket,
} from '../../canonical-model/src/workflow-flow.js';
import {
  actedType,
  generateWorkflowSdk,
  grantedRecordRead,
  recordsRead,
  type WorkflowCall,
  type WorkflowEvent,
  type WorkflowGrants,
} from './workflow-sdk.js';

/** Why a run stands still that sent something of a part that is away, or null. */
const partNotThere = (error: unknown): string | undefined =>
  error instanceof ModuleRuntimeInterpreterError && error.details.part
    ? `${PART_NOT_THERE}${error.message}`.slice(0, 500)
    : undefined;

export const WORKFLOW_ENGINE_BUILD = 'quickjs-emscripten@0.32.0';
export const WORKFLOW_HOST_VERSION = 'northstar.workflow-host/v1';
export { WORKFLOW_SDK_VERSION } from './workflow-sdk-version.js';

type EffectCall = Extract<
  WorkflowCall,
  { kind: 'query' | 'operation' | 'readPaper' }
>;
type FlowWorkflowCall = Extract<
  WorkflowCall,
  { kind: 'propose' | 'withdraw' | 'waitFor' }
>;
const isFlow = (call: WorkflowCall): call is FlowWorkflowCall =>
  isFlowCallKind(call.kind);
/** What a flow call needs to know of the release and of records, read before
 * the run is locked: the act's record type, the records the body has read, and
 * for each branch on a record whether it has changed as this run may read it. */
interface FlowFacts {
  readonly actedType: string | null;
  readonly seen: ReturnType<typeof recordsRead>;
  readonly changed: readonly boolean[];
}
/** One customer's runs take this long of a pass; the others then have a turn. */
const PASS_MS = 10_000;
/** START-1: so often is a step tried that ends on a fault nothing explains. */
export const MOST_TRIES = 10;
/** Whose clock began a run may not do any more what it needs. */
export const CLOCK_NO_RIGHT = 'clock-person-no-right';
/** WAIT-DAY-1: it waits for a day, and nobody can say which day it is there. */
export const NO_CALENDAR = 'WAITS_FOR_DAY_NO_CALENDAR';
const LONGEST_PAUSE_S = 900;
const TRY_FAILED = 'try-failed';
/** Of the run `r`: the failed tries since its last step, or since a person let it
 * go on. The journal keeps them; the run has no counter to go wrong. */
const TRIES = `SELECT count(*)::integer AS tries, max(f.recorded_at) AS last
  FROM platform.workflow_journal AS f
 WHERE (f.tenant_id, f.environment_id, f.run_id, f.kind) = (r.tenant_id, r.environment_id, r.run_id, 'CONTROL')
   AND convert_from(f.canonical_bytes, 'UTF8')::jsonb->>'reason' = '${TRY_FAILED}'
   AND f.recorded_at > coalesce((SELECT max(p.recorded_at) FROM platform.workflow_journal AS p
     WHERE (p.tenant_id, p.environment_id, p.run_id) = (r.tenant_id, r.environment_id, r.run_id)
       AND (p.kind <> 'CONTROL' OR convert_from(p.canonical_bytes, 'UTF8')::jsonb->>'reason' IN ('goes-on', 'same-pin-retry'))), '-infinity')`;
/** So many waits are looked at in one pass, in turns (0394). */
const WAITS_A_PASS = 200;

interface WorkflowUnattendedProof {
  readonly releaseRoot: string;
  readonly operationDigest: string;
  readonly inputContractDigest: string;
  readonly reachableWriteEntities: readonly string[];
  readonly tierBIntersections: readonly string[];
}

/**
 * The trigger scope a run acts in, re-derived from the source rows on every
 * load: the receipt event chain, or one record-creation occurrence chain.
 */
interface TriggerScope {
  readonly trigger_principal_id: string;
  readonly legal_entity_id: string;
  /** Null for a run that a clock started without a record. */
  readonly trigger_record_id: string | null;
  readonly record_type: string | null;
  readonly event_id: string;
  /** 'created', 'transitioned' or 'engineFact' for an occurrence; null for a receipt. */
  readonly kind: string | null;
  readonly from_state: string | null;
  readonly to_state: string | null;
  /** An engine fact's ID and subject; null otherwise. */
  readonly fact_id: string | null;
  readonly subject_id: string | null;
  /** A schedule's field, its stored anchor and the instant it fired for. */
  readonly field_id?: string | null;
  readonly anchor?: string | null;
  readonly due_at?: string | null;
  /** A condition edge's generation and the revision it turned true at. */
  readonly edge_generation?: number | null;
  readonly edge_revision?: string | null;
}

export interface WorkflowRunPin extends WorkflowScope, TriggerScope {
  readonly run_id: string;
  readonly instance_id: string;
  readonly pointer_id: string;
  readonly release_id: string;
  readonly release_root: string;
  readonly initial_fence: string;
  readonly execution_fence: string;
  readonly automation_principal_id: string;
  readonly approver_id: string;
  readonly grants: WorkflowGrants;
  readonly unattended_operations: Readonly<
    Record<string, WorkflowUnattendedProof>
  >;
  readonly approver_grants: readonly [
    permission: string,
    resource: string,
    company: string | null,
    role: string,
  ][];
}

interface Run extends Omit<WorkflowRunPin, keyof TriggerScope> {
  readonly trigger_scope: TriggerScope | null;
  readonly definition_record_type: string | null;
  readonly definition_to_state: string | null;
  readonly definition_from_state: string | null;
  readonly definition_fact_id: string | null;
  readonly definition_field_id: string | null;
  readonly definition_schedule: {
    readonly fieldContract: unknown;
    readonly offset: unknown;
  } | null;
  readonly definition_condition: {
    readonly condition: unknown;
    readonly rearm: unknown;
  } | null;
  readonly definition_clock: { readonly each?: unknown } | null;
  readonly definition_mail: { readonly where?: unknown } | null;
  /** MAIL-2: read anew at every look, and never written down here. */
  readonly mail: MailOfRun | null;
  /** BILL-IN-1: why the file it began with is not to be had; null: no such run. */
  readonly file: { readonly why?: string } | null;
  readonly retry_authorized: boolean;
  readonly workflow_id: string;
  readonly status:
    | 'RUNNABLE'
    | 'CAPACITY_WAIT'
    | 'WAITING'
    | 'COMPLETED'
    | 'CANCELLED'
    | 'SUSPENDED'
    | 'QUARANTINED';
  readonly reason: string | null;
  readonly executable: Buffer;
  readonly verified_digest: string | null;
  readonly sdk_digest: string;
  /** PROGRAMS-ROLE-1: the role that an owner signed for it is gone. */
  readonly role_gone: boolean;
  /** The words behind that digest, as the release was made with them. */
  readonly sdk_words: string | null;
  readonly engine_build: string;
  readonly host_version: string;
  readonly sdk_version: string;
}

interface JournalRow {
  readonly cursor: number;
  readonly kind: 'REQUEST' | 'RESULT';
  readonly canonical_bytes: Buffer;
  readonly idempotency_key: string | null;
  readonly approval_status: 'APPROVED' | 'DECLINED' | null;
  readonly approval_fence: string | null;
}

export interface WorkflowGateway {
  loadView(principal: TrustedRequestContext): Promise<RequestRuntimeView>;
  dispatch(
    run: WorkflowRunPin,
    call: EffectCall,
    idempotencyKey: string,
  ): Promise<ImmutableJsonValue>;
  withRemedyAuthority<T>(
    operator: TrustedRequestContext,
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T>;
}

export class WorkflowEffectRefusal extends Error {
  override readonly name = 'WorkflowEffectRefusal';
}

export class WorkflowPermanentEffectFailure extends Error {
  override readonly name = 'WorkflowPermanentEffectFailure';
}

/** The effect was not needed: the run goes on and says why (`reason`). */
export class WorkflowEffectSkipped extends Error {
  override readonly name = 'WorkflowEffectSkipped';
}

/** Not now: what stands in the way passes by itself. The step waits for a later
 * pass, and is not counted as a try. */
export class WorkflowTryLater extends Error {
  override readonly name = 'WorkflowTryLater';
}
/**
 * Whether a fault passes by itself: a lost connection, a server that stops or
 * starts, two writes in each other's way, a lock that is taken, no room for a
 * company's program (CODE-ROOM-1: nothing ran, so it costs no try). A statement
 * that took too long would take too long again, so that is counted.
 */
export const passes = (error: unknown): boolean =>
  error instanceof WorkflowTryLater ||
  error instanceof CompanyCodeNoRoom ||
  (operationFaultOf(error) === 'passing' && passingCauseOf(error) !== 'time');

export class WorkflowRemedyRefused extends Error {
  override readonly name = 'WorkflowRemedyRefused';
}

type WorkflowRemedyOutcome = 'retried' | 'cancelled' | 'ineligible' | 'refused';

type Dispatch = {
  readonly run: Run;
  readonly cursor: number;
  readonly call: EffectCall;
  readonly idempotencyKey: string;
};

type Journal = Awaited<ReturnType<typeof loadJournal>>;
type RunKey = Pick<Run, 'tenant_id' | 'environment_id' | 'run_id'>;
export type WorkflowBusinessClock = (
  client: PoolClient,
) => Date | Promise<Date>;

async function transactionTime(client: PoolClient): Promise<Date> {
  const result = await client.query<{ instant: Date }>(
    'SELECT transaction_timestamp() AS instant',
  );
  return result.rows[0]!.instant;
}

export class PostgresWorkflowExecution {
  constructor(
    private readonly workerPool: Pool,
    private readonly runtimePool: Pool,
    private readonly gateway: WorkflowGateway,
    private readonly afterOperationCommit?: () => Promise<void>,
    private readonly businessClock: WorkflowBusinessClock = transactionTime,
  ) {}

  async tick(scope: WorkflowScope): Promise<void> {
    await this.#wakeWaiting(scope);
    const candidates = await withWorkflowTransaction(
      this.workerPool,
      scope,
      async (client) =>
        (
          await client.query<{ run_id: string }>(
            // START-1: one that failed for no known reason is tried again at
            // once, and then waits longer after each try; a step that was made
            // begins the count anew.
            `WITH batch AS MATERIALIZED (
               SELECT run_id, poll_order, created_at FROM platform.workflow_runs AS r
                WHERE tenant_id = $1 AND environment_id = $2 AND status = 'RUNNABLE'
                  AND NOT EXISTS (SELECT FROM (${TRIES}) AS t
                    WHERE t.tries > 0 AND t.last + least(power(2, t.tries - 1) - 1, $3) * interval '1 second' > $4)
                ORDER BY poll_order, created_at, run_id LIMIT 16 FOR UPDATE SKIP LOCKED
             ), rotated AS (
               UPDATE platform.workflow_runs AS r
                  SET poll_order = nextval('platform.workflow_run_poll_order')
                 FROM batch
                WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.run_id = batch.run_id
             )
             SELECT run_id FROM batch ORDER BY poll_order, created_at, run_id`,
            [
              scope.tenant_id,
              scope.environment_id,
              LONGEST_PAUSE_S,
              await this.businessClock(client),
            ],
          )
        ).rows,
    );
    const failures: unknown[] = [];
    const over = performance.now() + PASS_MS;
    for (const { run_id } of candidates) {
      if (performance.now() >= over) break;
      try {
        await this.step(scope, run_id);
      } catch (error) {
        if (error instanceof WorkflowTryLater) continue;
        failures.push(error);
        if (passes(error)) continue;
        try {
          await this.#tried(scope, run_id);
        } catch (unwritten) {
          failures.push(unwritten);
        }
      }
    }
    if (failures.length)
      throw new AggregateError(failures, 'Workflow run batch failed');
  }

  /**
   * START-1: a step ended on a fault that nothing explains. It is written down
   * and tried again later, a limited number of times: then the run has failed,
   * is told as such, and keeps its place for a person to let it go on.
   */
  async #tried(scope: WorkflowScope, runId: string): Promise<void> {
    await withWorkflowTransaction(this.workerPool, scope, async (client) => {
      const key = [scope.tenant_id, scope.environment_id, runId];
      const run = (
        await client.query<RunKey & Pick<Run, 'execution_fence'>>(
          `SELECT tenant_id, environment_id, run_id, execution_fence FROM platform.workflow_runs
            WHERE (tenant_id, environment_id, run_id, status) = ($1, $2, $3, 'RUNNABLE') FOR UPDATE SKIP LOCKED`,
          key,
        )
      ).rows[0];
      if (!run) return;
      await recordControl(client, run, TRY_FAILED, null);
      const { rows } = await client.query<{ tries: number }>(
        `SELECT t.tries FROM platform.workflow_runs AS r CROSS JOIN LATERAL (${TRIES}) AS t
          WHERE (r.tenant_id, r.environment_id, r.run_id) = ($1, $2, $3)`,
        key,
      );
      if (rows[0]!.tries >= MOST_TRIES)
        await setStatus(client, run, 'QUARANTINED', 'kept-failing');
    });
  }

  async #wakeWaiting(scope: WorkflowScope): Promise<void> {
    await withWorkflowTransaction(this.workerPool, scope, async (client) => {
      const pointer = await lockWorkflowPointer(client);
      const scopeKey = [scope.tenant_id, scope.environment_id];
      const stale = await client.query<RunKey & Pick<Run, 'execution_fence'>>(
        `SELECT tenant_id, environment_id, run_id, execution_fence
           FROM platform.workflow_runs
          WHERE tenant_id = $1 AND environment_id = $2 AND status = 'WAITING'
            AND (pointer_id, release_id, execution_fence) IS DISTINCT FROM ($3::uuid, $4::uuid, $5::bigint)
          ORDER BY created_at, run_id LIMIT 16 FOR UPDATE SKIP LOCKED`,
        [...scopeKey, pointer?.pointer_id, pointer?.release_id, pointer?.fence],
      );
      for (const run of stale.rows)
        await setStatus(client, run, 'SUSPENDED', 'stale-release-pin');
      if (!pointer) return;

      const now = await this.businessClock(client);
      await client.query('SELECT platform.workflow_wake_waits($1,$2)', [
        now,
        WAITS_A_PASS,
      ]);
      await client.query(
        `WITH ready AS (
           SELECT r.run_id FROM platform.workflow_timers AS timer
           JOIN platform.workflow_runs AS r USING (tenant_id, environment_id, run_id)
            WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.status = 'WAITING'
              AND (r.pointer_id, r.release_id, r.execution_fence) = ($3, $4, $5)
              AND timer.due_at <= $6
              AND NOT EXISTS (
                SELECT 1 FROM platform.workflow_journal AS j
                 WHERE (j.tenant_id, j.environment_id, j.run_id, j.cursor) =
                       (timer.tenant_id, timer.environment_id, timer.run_id, timer.cursor)
                   AND j.kind = 'RESULT'
              )
            ORDER BY timer.due_at, r.run_id, timer.cursor
            LIMIT 16 FOR UPDATE OF r SKIP LOCKED
         )
         SELECT platform.workflow_set_worker_status(ready.run_id, $5, 'RUNNABLE', NULL) FROM ready`,
        [
          ...scopeKey,
          pointer.pointer_id,
          pointer.release_id,
          pointer.fence,
          now,
        ],
      );
    });
  }

  async step(scope: WorkflowScope, runId: string): Promise<void> {
    // Read and replay without holding the pointer or run lock. The short
    // transaction below validates the snapshot before recording its decision.
    const snapshot = await this.#snapshot(scope, runId);
    if (!snapshot || snapshot.run.status !== 'RUNNABLE') return;
    const { run, journal } = snapshot;
    const scopedRun = run.trigger_scope && { ...run, ...run.trigger_scope };
    // START-1: asked before every step of a run by the clock, whatever it is.
    const personGone =
      scopedRun !== null &&
      startedForPerson(scopedRun) &&
      scopedRun.to_state !== null;
    // MAIL-2: so is the email it began with: its words may be taken away, its
    // mailbox ended, or the right to read it lost.
    const mailGone =
      scopedRun?.kind === 'mail'
        ? !run.mail
          ? 'mail-gone'
          : 'why' in run.mail
            ? run.mail.why
            : null
        : // BILL-IN-1: so is the file it began with.
          scopedRun?.kind === 'file'
          ? run.file
            ? (run.file.why ?? null)
            : 'file-gone'
          : null;
    const pending = run.retry_authorized ? pendingDispatch(run, journal) : null;
    const recovered = pending && (await this.#readReceipt(pending));
    const attempts: string[] = [];
    const decision =
      !run.retry_authorized ||
      journal.invalid ||
      recovered ||
      !scopedRun ||
      personGone ||
      run.role_gone ||
      mailGone !== null ||
      !matchesPin(run, snapshot.pointer)
        ? null
        : await this.#replay(scopedRun, journal, attempts);
    const dispatch = await this.#withCurrent(
      run,
      journal,
      async (client, current, pointer) => {
        if (!current.retry_authorized) {
          await setStatus(
            client,
            current,
            'SUSPENDED',
            'retry-decision-missing',
          );
          return null;
        }
        if (journal.invalid) {
          await setStatus(client, current, 'QUARANTINED', journal.invalid);
          return null;
        }
        if (pending && recovered) {
          await persistEffectResult(client, current, pending, recovered);
          return null;
        }
        if (!matchesPin(current, pointer)) {
          await setStatus(client, current, 'SUSPENDED', 'stale-release-pin');
          return null;
        }
        if (!scopedRun) {
          if (matchesPin(run, snapshot.pointer))
            await setStatus(
              client,
              current,
              'SUSPENDED',
              'unavailable-receipt-source',
            );
          return null;
        }
        if (personGone) {
          await setStatus(client, current, 'SUSPENDED', CLOCK_NO_RIGHT);
          return null;
        }
        // PROGRAMS-ROLE-1: asked before every step, also one that asks no right.
        if (run.role_gone) {
          await setStatus(
            client,
            current,
            'SUSPENDED',
            'current-policy-refused',
          );
          return null;
        }
        if (mailGone !== null) {
          await setStatus(client, current, 'SUSPENDED', mailGone);
          return null;
        }
        if (!decision) return null;
        for (const reason of attempts)
          await insertJournal(
            client,
            current,
            journal.prefix.length,
            'CONTROL',
            { fence: current.execution_fence, reason },
          );
        if (decision.kind === 'SUSPENDED' || decision.kind === 'QUARANTINED') {
          await setStatus(client, current, decision.kind, decision.reason);
          return null;
        }
        if (decision.kind !== 'quarantined' && journal.renewApproval) {
          const { cursor, call } = journal.renewApproval;
          await stageApproval(
            client,
            current,
            scopedRun.legal_entity_id,
            cursor,
            call,
            true,
          );
          return null;
        }
        if (decision.kind === 'done') {
          await setStatus(client, current, 'COMPLETED', null);
          return null;
        }
        if (decision.kind === 'quarantined') {
          await setStatus(
            client,
            current,
            'QUARANTINED',
            `${decision.reason}:${decision.cursor}`,
          );
          return null;
        }
        const { call, cursor } = decision;
        if (call.kind === 'now') {
          const now = await this.businessClock(client);
          await insertJournal(client, current, cursor, 'REQUEST', call);
          await insertJournal(
            client,
            current,
            cursor,
            'RESULT',
            now.toISOString(),
          );
          return null;
        }
        if (call.kind === 'sleep') {
          const now = await this.businessClock(client);
          if (!journal.pending) {
            await insertJournal(client, current, cursor, 'REQUEST', call);
            await client.query(
              `INSERT INTO platform.workflow_timers
                 (tenant_id, environment_id, run_id, cursor, due_at)
               VALUES ($1, $2, $3, $4, $5::timestamptz + $6::double precision * INTERVAL '1 millisecond')`,
              [...runKey(current), cursor, now, call.milliseconds],
            );
          }
          const timer = await client.query<{ due: boolean }>(
            `SELECT due_at <= $5 AS due FROM platform.workflow_timers
              WHERE tenant_id = $1 AND environment_id = $2 AND run_id = $3 AND cursor = $4`,
            [...runKey(current), cursor, now],
          );
          if (!timer.rows[0])
            await setStatus(client, current, 'QUARANTINED', 'missing-timer');
          else if (timer.rows[0].due)
            await insertJournal(client, current, cursor, 'RESULT', null);
          else await setStatus(client, current, 'WAITING', null);
          return null;
        }
        if (call.kind === 'requestApproval') {
          await stageApproval(
            client,
            current,
            scopedRun.legal_entity_id,
            cursor,
            call,
            !!journal.pending,
          );
          return null;
        }
        if (isFlow(call)) {
          await this.#flow(
            client,
            scopedRun,
            journal,
            cursor,
            call,
            (decision as { readonly flow?: FlowFacts }).flow,
          );
          return null;
        }
        if (!isEffect(call)) {
          await setStatus(
            client,
            current,
            'SUSPENDED',
            'durable-call-unavailable',
          );
          return null;
        }
        if (pending) return { ...pending, run: scopedRun, call };
        const requestId = await insertJournal(
          client,
          current,
          cursor,
          'REQUEST',
          call,
        );
        await client.query(
          `INSERT INTO platform.workflow_effect_outbox (
           tenant_id, environment_id, run_id, cursor, request_journal_id, idempotency_key
         ) VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            ...runKey(current),
            cursor,
            requestId,
            workflowEffectId(current.instance_id, cursor),
          ],
        );
        return null;
      },
    );
    if (!dispatch) return;
    await this.#dispatch(dispatch, journal);
  }

  /**
   * CODE-FLOW-1: a proposal, its withdrawal, or a wait, with the run locked.
   * The database makes the plan and answers for the proposals; nothing here
   * does an act or says that one was done.
   */
  async #flow(
    client: PoolClient,
    run: Run & TriggerScope,
    journal: Journal,
    cursor: number,
    call: FlowWorkflowCall,
    flow: FlowFacts | undefined,
  ): Promise<void> {
    if (!flow) throw new Error('A flow call without its facts');
    const answer = (value: unknown) =>
      insertJournal(client, run, cursor, 'RESULT', value);
    if (!journal.pending)
      await insertJournal(client, run, cursor, 'REQUEST', call);
    if (call.kind === 'propose') {
      const twin = flowTwin(call, flowPast(finishedCalls(journal)));
      if (twin === null) {
        const { rows } = await client.query<{ opened: boolean }>(
          'SELECT platform.workflow_open_proposal($1,$2,$3,$4,$5) AS opened',
          [
            run.run_id,
            cursor,
            workflowProposalId(run.instance_id, cursor),
            flow.actedType,
            JSON.stringify(flow.seen),
          ],
        );
        // The record is not there, is archived or is of another company: the
        // body is told what it is told of any proposal nobody can answer.
        if (!rows[0]?.opened)
          await recordControl(client, run, 'proposal-not-possible', null);
      }
      await answer(twin ?? cursor);
      return;
    }
    if (call.kind === 'withdraw') {
      const { rows } = await client.query<{ answer: string | null }>(
        'SELECT platform.workflow_withdraw_proposal($1,$2) AS answer',
        [run.run_id, call.ticket],
      );
      await answer(rows[0]?.answer ?? 'lapsed');
      return;
    }
    const now = await this.businessClock(client);
    const key = [...runKey(run), cursor];
    if (!journal.pending) {
      const times = call.branches.flatMap((one) =>
        'milliseconds' in one ? [one.milliseconds] : [],
      );
      const days = call.branches
        .flatMap((one) => ('day' in one ? [one.day] : []))
        .sort();
      await client.query(
        'SELECT platform.workflow_begin_wait($1,$2,$3,$4,$5,$6)',
        [
          run.run_id,
          cursor,
          now,
          times.length ? new Date(now.getTime() + Math.min(...times)) : null,
          days[0] ?? null,
          JSON.stringify(call.branches.filter((one) => 'recordId' in one)),
        ],
      );
    }
    const wait = await client.query<{ began_at: Date; today: string | null }>(
      `SELECT began_at, platform.workflow_wait_day(run_id,$5)::text AS today FROM platform.workflow_waits
        WHERE (tenant_id,environment_id,run_id,cursor) = ($1,$2,$3,$4)`,
      [...key, now],
    );
    const began = wait.rows[0];
    if (!began) {
      await setStatus(client, run, 'QUARANTINED', 'missing-wait');
      return;
    }
    const tickets = new Map(
      (
        await client.query<{
          cursor: number;
          status: FlowTicket['answer'];
          made_id: string | null;
        }>(
          `SELECT cursor, status, made_id FROM platform.workflow_proposals
            WHERE (tenant_id,environment_id,run_id) = ($1,$2,$3)`,
          runKey(run),
        )
      ).rows.map((row) => [row.cursor, row] as const),
    );
    const met = flowFirstMet(
      call.branches.map((branch, at): FlowStanding => {
        if ('ticket' in branch) {
          const found = tickets.get(branch.ticket);
          return {
            ticket: {
              ticket: branch.ticket,
              answer: found?.status ?? 'lapsed',
              recordId: found?.status === 'done' ? found.made_id : null,
            },
          };
        }
        if ('milliseconds' in branch)
          return {
            met:
              now.getTime() >= began.began_at.getTime() + branch.milliseconds,
          };
        if ('day' in branch)
          return { met: began.today !== null && began.today >= branch.day };
        return { met: flow.changed[at] === true };
      }),
    );
    if (!met) {
      // A day that nobody can name never comes. Where something else is waited
      // for too, that still can: such a run waits on, and can be answered.
      if (began.today === null && call.branches.every((one) => 'day' in one))
        await setStatus(client, run, 'SUSPENDED', NO_CALENDAR);
      else await setStatus(client, run, 'WAITING', null);
      return;
    }
    await answer(met);
    await client.query('SELECT platform.workflow_end_wait($1,$2)', [
      run.run_id,
      cursor,
    ]);
  }

  /** Read before the run is locked. A record this run may not read, or no
   * longer, has not changed as far as the body is ever told. */
  async #flowFacts(
    run: Run & TriggerScope,
    view: RequestRuntimeView,
    journal: Journal,
    cursor: number,
    call: FlowWorkflowCall,
  ): Promise<FlowFacts> {
    const changed: boolean[] = [];
    for (const branch of call.kind === 'waitFor' ? call.branches : []) {
      const read =
        'recordId' in branch
          ? grantedRecordRead(
              view,
              run.grants,
              branch.recordTypeId,
              branch.recordId,
              run.legal_entity_id,
            )
          : null;
      if (!read || !('after' in branch)) {
        changed.push(false);
        continue;
      }
      const found = await this.gateway
        .dispatch(run, read, workflowEffectId(run.instance_id, cursor))
        .catch((error: unknown) => {
          // For a run by the clock a lost right is no "not yet": it stops.
          if (error instanceof WorkflowEffectRefusal && !startedForPerson(run))
            return null;
          throw error;
        });
      const record = (
        found as {
          readonly records?: readonly { readonly revision: number }[];
        } | null
      )?.records?.[0];
      changed.push(!!record && record.revision > branch.after);
    }
    return {
      actedType:
        call.kind === 'propose'
          ? actedType(view, call.act, call.input as ImmutableJsonValue)
          : null,
      seen:
        call.kind === 'propose'
          ? recordsRead(view, finishedCalls(journal))
          : [],
      changed,
    };
  }

  async #dispatch(
    dispatch: Dispatch & { readonly run: Run & TriggerScope },
    journal: Journal,
  ): Promise<void> {
    const { run, call, idempotencyKey } = dispatch;
    let result: ImmutableJsonValue;
    let skipped: string | null = null;
    try {
      result = await this.gateway
        .dispatch(run, call, idempotencyKey)
        .catch((error: unknown) => {
          if (!(error instanceof WorkflowEffectSkipped)) throw error;
          skipped = error.message;
          // The answer every body already has to expect when nothing is made.
          return { outcome: 'unsupported', readBack: null };
        });
    } catch (error) {
      if (!(
        error instanceof WorkflowEffectRefusal ||
        error instanceof WorkflowPermanentEffectFailure
      ))
        throw error;
      const recovered = await this.#readReceipt(dispatch);
      await this.#withCurrent(
        run,
        journal,
        async (client, current, pointer) => {
          if (recovered)
            await persistEffectResult(client, current, dispatch, recovered);
          else
            await setStatus(
              client,
              current,
              error instanceof WorkflowPermanentEffectFailure &&
                matchesPin(current, pointer)
                ? 'QUARANTINED'
                : 'SUSPENDED',
              matchesPin(current, pointer)
                ? error.message
                : 'stale-release-pin',
            );
        },
      );
      return;
    }
    if (call.kind === 'operation') await this.afterOperationCommit?.();
    await this.#withCurrent(run, journal, async (client, current, pointer) => {
      if (call.kind === 'query' && !matchesPin(current, pointer)) {
        await setStatus(client, current, 'SUSPENDED', 'stale-release-pin');
        return;
      }
      if (skipped !== null) await recordControl(client, current, skipped, null);
      await persistEffectResult(client, current, dispatch, result);
    });
  }

  async remedy(
    operator: TrustedRequestContext,
    runIds: readonly string[],
    action: 'retry' | 'cancel',
  ): Promise<
    readonly {
      runId: string;
      outcome: WorkflowRemedyOutcome;
    }[]
  > {
    assertTrustedRequestContext(operator);
    if (runIds.length > 100)
      throw new RangeError('Select at most 100 workflow runs');
    const scope = {
      tenant_id: operator.tenantId,
      environment_id: operator.environmentId,
    };
    const results: {
      runId: string;
      outcome: WorkflowRemedyOutcome;
    }[] = [];
    for (const runId of new Set(runIds)) {
      const snapshot = await this.#snapshot(scope, runId);
      const pending =
        snapshot?.run.status === 'SUSPENDED' &&
        snapshot.run.reason !== 'oversized-effect-result'
          ? pendingDispatch(snapshot.run, snapshot.journal)
          : null;
      const recovered = pending && (await this.#readReceipt(pending));
      // Hold current operator authority through each committed transition.
      const outcome = await this.gateway
        .withRemedyAuthority(operator, async (authority) => {
          if (!snapshot) return 'ineligible' as const;
          const applied = await this.#withCurrent(
            snapshot.run,
            snapshot.journal,
            async (client, run, pointer) => {
              if (run.status !== 'SUSPENDED') {
                await recordControl(
                  client,
                  run,
                  `${action}-ineligible`,
                  operator.principalId,
                );
                return 'ineligible' as const;
              }
              const parked =
                pending &&
                recovered &&
                (await persistEffectResult(client, run, pending, recovered));
              const watermark =
                pointer &&
                (await verifiedWorkflowWatermark(client, scope, pointer));
              const canRetry =
                !parked &&
                pointer?.pointer_id === run.pointer_id &&
                pointer.release_id === run.release_id &&
                watermark?.release_root === run.release_root &&
                run.verified_digest !== null &&
                watermark.definition_bindings[run.workflow_id]?.digest ===
                  run.verified_digest &&
                canonicalize(
                  watermark.definition_bindings[run.workflow_id]
                    ?.unattendedOperations,
                ) === canonicalize(run.unattended_operations) &&
                runtimeAvailable(run) &&
                run.reason === 'stale-release-pin';
              if (action === 'retry' && !canRetry) {
                await recordControl(
                  client,
                  run,
                  'retry-ineligible',
                  operator.principalId,
                );
                return 'ineligible' as const;
              }
              return {
                fence: pointer?.fence ?? null,
                journalCount:
                  snapshot.journal.rowCount +
                  (pending && recovered && !parked ? 1 : 0),
              };
            },
          );
          if (!applied || applied === 'ineligible')
            return 'ineligible' as const;
          const { rows } = await authority.query<{ applied: boolean }>(
            'SELECT platform.workflow_apply_remedy($1, $2, $3, $4, $5) AS applied',
            [
              runId,
              snapshot.run.execution_fence,
              applied.fence,
              action,
              applied.journalCount,
            ],
          );
          return rows[0]?.applied
            ? action === 'retry'
              ? ('retried' as const)
              : ('cancelled' as const)
            : ('ineligible' as const);
        })
        .catch(async (error: unknown) => {
          if (!(error instanceof WorkflowRemedyRefused)) throw error;
          if (snapshot)
            await this.#withCurrent(
              snapshot.run,
              snapshot.journal,
              (client, run) =>
                recordControl(
                  client,
                  run,
                  `${action}-refused`,
                  operator.principalId,
                ),
            );
          return 'refused' as const;
        });
      results.push({ runId, outcome });
    }
    return results;
  }

  async #snapshot(scope: WorkflowScope, runId: string) {
    return withWorkflowTransaction(this.workerPool, scope, async (client) => {
      const pointer =
        (
          await client.query<WorkflowPointer>(
            'SELECT * FROM platform.workflow_read_pointer()',
          )
        ).rows[0] ?? null;
      const run = await loadRun(client, scope, runId);
      return run && { pointer, run, journal: await loadJournal(client, run) };
    });
  }

  async #withCurrent<T>(
    snapshot: Run,
    journal: Journal,
    work: (
      client: PoolClient,
      run: Run,
      pointer: WorkflowPointer | null,
    ) => Promise<T>,
  ): Promise<T | null> {
    return withWorkflowTransaction(
      this.workerPool,
      snapshot,
      async (client) => {
        const pointer = await lockWorkflowPointer(client);
        const { rows } = await client.query<
          Pick<Run, 'status' | 'reason' | 'execution_fence'>
        >(
          `SELECT status, reason, execution_fence
           FROM platform.workflow_runs
          WHERE tenant_id = $1 AND environment_id = $2 AND run_id = $3 FOR UPDATE SKIP LOCKED`,
          runKey(snapshot),
        );
        // CODE-FLOW-1: a person who answers one of its proposals holds the run
        // to the end of their press. It is looked at again in the next pass.
        const run = rows[0];
        if (
          !run ||
          run.status !== snapshot.status ||
          run.reason !== snapshot.reason ||
          run.execution_fence !== snapshot.execution_fence
        )
          return null;
        // Requests and results are immutable and appended at contiguous cursors.
        const { rows: counts } = await client.query<{
          count: number;
          decisions: number;
        }>(
          `SELECT
            (SELECT count(*)::int FROM platform.workflow_journal
              WHERE tenant_id = $1 AND environment_id = $2 AND run_id = $3
                AND kind IN ('REQUEST', 'RESULT')) AS count,
            (SELECT count(*)::int FROM platform.workflow_pending_approvals
              WHERE tenant_id = $1 AND environment_id = $2 AND run_id = $3
                AND fence = $4 AND decision_request_id IS NOT NULL
                AND status IN ('APPROVED', 'DECLINED')) AS decisions`,
          [...runKey(snapshot), snapshot.execution_fence],
        );
        if (
          counts[0]?.count !== journal.rowCount ||
          counts[0]?.decisions !== journal.decisionsAtFence
        )
          return null;
        return work(client, snapshot, pointer);
      },
    );
  }

  async #replay(run: Run & TriggerScope, journal: Journal, attempts: string[]) {
    try {
      if (!run.verified_digest)
        throw new WorkflowEffectRefusal('unverified-definition');
      if (!runtimeAvailable(run))
        throw new WorkflowEffectRefusal('unavailable-runtime-version');
      const view = await this.gateway.loadView(await automationContext(run));
      if (
        view.release.releaseId !== run.release_id ||
        view.release.contentHash !== run.release_root ||
        String(view.pointer.fence) !== run.execution_fence ||
        view.pointer.pointerId !== run.pointer_id
      ) {
        throw new WorkflowEffectRefusal('runtime-release-pin-mismatch');
      }
      let sdk: ReturnType<typeof generateWorkflowSdk>;
      try {
        if (!supportsWorkflowSdk(run.sdk_version))
          throw new Error('Unsupported workflow SDK pin');
        sdk = generateWorkflowSdk(
          view,
          run.grants,
          run.sdk_version,
          false,
          runTrigger(run),
        );
        if (
          run.sdk_version === LEGACY_WORKFLOW_SDK_VERSION &&
          sha256(sdk.declarations) !== run.sdk_digest
        )
          sdk = generateWorkflowSdk(
            view,
            run.grants,
            run.sdk_version,
            true,
            runTrigger(run),
          );
      } catch (cause) {
        throw new WorkflowEffectRefusal('unavailable-sdk-artifact', { cause });
      }
      // PROGRAMS-SIGNED-1: a line of ours that changed since is no reason to
      // stand still. The program goes on with the words it was made with, which
      // the approved digest names; a call is still judged as it is made.
      if (sha256(sdk.declarations) !== run.sdk_digest) {
        if (run.sdk_words === null || sha256(run.sdk_words) !== run.sdk_digest)
          throw new WorkflowEffectRefusal('unavailable-sdk-artifact');
        sdk = Object.freeze({ ...sdk, declarations: run.sdk_words });
      }
      const recordId = run.trigger_record_id ?? '';
      const event: WorkflowEvent =
        run.kind === 'clock'
          ? {
              type: 'clock',
              eventId: run.event_id,
              clockId: run.subject_id!,
              day: run.anchor!,
              dueAt: new Date(run.due_at!).toISOString(),
              late: run.edge_generation === 1 ? 'true' : 'false',
              recordTypeId: run.record_type ?? '',
              recordId,
              legalEntityId: run.legal_entity_id,
            }
          : run.kind === 'mail'
            ? {
                ...(run.mail as Exclude<MailOfRun, { readonly why: string }>),
                type: 'mail',
                eventId: run.event_id,
                legalEntityId: run.legal_entity_id,
              }
            : run.kind === 'file'
              ? {
                  type: 'file',
                  eventId: run.event_id,
                  recordTypeId: run.record_type!,
                  recordId,
                  fieldId: run.field_id!,
                  handedInAt: new Date(run.due_at!).toISOString(),
                  legalEntityId: run.legal_entity_id,
                }
              : run.record_type
                ? run.kind === 'condition'
                  ? {
                      type: 'conditionOnRecord',
                      eventId: run.event_id,
                      recordTypeId: run.record_type,
                      recordId,
                      edgeGeneration: String(run.edge_generation),
                      revision: String(run.edge_revision),
                      legalEntityId: run.legal_entity_id,
                    }
                  : run.kind === 'scheduled'
                    ? {
                        type: 'scheduledOnField',
                        eventId: run.event_id,
                        recordTypeId: run.record_type,
                        recordId,
                        fieldId: run.field_id!,
                        anchor: run.anchor!,
                        dueAt: new Date(run.due_at!).toISOString(),
                        legalEntityId: run.legal_entity_id,
                      }
                    : run.kind === 'engineFact'
                      ? {
                          type: 'engineFactChanged',
                          eventId: run.event_id,
                          factId: run.fact_id!,
                          recordTypeId: run.record_type,
                          recordId,
                          subjectId: run.subject_id!,
                          fromValueId: run.from_state!,
                          toValueId: run.to_state!,
                          legalEntityId: run.legal_entity_id,
                        }
                      : run.kind === 'transitioned'
                        ? {
                            type: 'recordTransitioned',
                            eventId: run.event_id,
                            recordTypeId: run.record_type,
                            recordId,
                            fromStateId: run.from_state!,
                            toStateId: run.to_state!,
                            legalEntityId: run.legal_entity_id,
                          }
                        : {
                            type: 'recordCreated',
                            eventId: run.event_id,
                            recordTypeId: run.record_type,
                            recordId,
                            legalEntityId: run.legal_entity_id,
                          }
                : {
                    type: 'goodsReceiptPosted',
                    eventId: run.event_id,
                    legalEntityId: run.legal_entity_id,
                    receiptId: recordId,
                  };
      const workflow = { executable: run.executable.toString(), sdk };
      const room = { company: run.tenant_id };
      const base = new InMemoryWorkflowRun(workflow, event, undefined, room);
      const decision = await retryWorkflowStep(
        () =>
          new InMemoryWorkflowRun(
            workflow,
            event,
            { ...base.snapshot(), prefix: journal.prefix },
            room,
          ).step(),
        (reason) => attempts.push(reason),
      );
      if (
        journal.pending &&
        (decision.kind !== 'call' ||
          decision.cursor !== journal.pending.cursor ||
          canonicalize(decision.call) !== canonicalize(journal.pending.call))
      ) {
        return {
          kind: 'QUARANTINED' as const,
          reason: 'changed-pending-request',
        };
      }
      if (decision.kind === 'call' && isFlow(decision.call))
        return {
          ...decision,
          flow: await this.#flowFacts(
            run,
            view,
            journal,
            decision.cursor,
            decision.call,
          ),
        };
      return decision;
    } catch (error) {
      if (error instanceof WorkflowEffectRefusal)
        return { kind: 'SUSPENDED' as const, reason: error.message };
      if (
        error instanceof WorkflowGuestError ||
        error instanceof WorkflowWatchdogExpired
      )
        return {
          kind: 'QUARANTINED' as const,
          reason:
            // PARTS-1: it still sends what the company put away. Named, for a
            // failed program is looked into, and this one did nothing wrong.
            partNotThere(error.cause) ??
            (error instanceof WorkflowCpuLimit
              ? 'cpu-limit-exceeded'
              : error instanceof WorkflowWatchdogExpired
                ? 'host-watchdog-expired'
                : 'permanent-guest-failure'),
        };
      throw error;
    }
  }

  async #readReceipt({
    run,
    call,
    idempotencyKey,
  }: Dispatch): Promise<ImmutableJsonValue | null> {
    if (call.kind !== 'operation') return null;
    const receipt = await withTrustedRequestTransaction(
      this.runtimePool,
      await automationContext(run),
      async (runtime) =>
        (
          await runtime.query<{
            mutation_result: ImmutableJsonValue;
            input_digest: string;
          }>(
            `SELECT mutation_result, input_digest FROM platform.semantic_operation_receipts
          WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
            AND release_id = $4 AND release_content_hash = $5 AND action_id = $6 AND idempotency_key = $7`,
            [
              run.tenant_id,
              run.environment_id,
              run.automation_principal_id,
              run.release_id,
              run.release_root,
              call.id,
              idempotencyKey,
            ],
          )
        ).rows[0],
    );
    if (!receipt) return null;
    if (receipt.input_digest !== sha256(canonicalize(call.input)))
      throw new Error('Workflow operation receipt input digest mismatch');
    return { outcome: 'succeeded', readBack: receipt.mutation_result };
  }
}

async function stageApproval(
  client: PoolClient,
  current: Run,
  companyId: string,
  cursor: number,
  call: Extract<WorkflowCall, { kind: 'requestApproval' }>,
  alreadyRecorded: boolean,
): Promise<void> {
  if (
    !('operationId' in call) ||
    (typeof call.input === 'object' &&
      call.input !== null &&
      'legalEntityId' in call.input &&
      call.input.legalEntityId !== companyId)
  ) {
    await setStatus(
      client,
      current,
      'SUSPENDED',
      'approval-action-or-company-refused',
    );
    return;
  }
  const plan = canonicalize({
    request: call,
    companyId: companyId,
    cursor,
    fence: current.execution_fence,
    pointerId: current.pointer_id,
    releaseId: current.release_id,
    releaseRoot: current.release_root,
    runId: current.run_id,
  });
  if (!alreadyRecorded)
    await insertJournal(client, current, cursor, 'REQUEST', call);
  await client.query(
    `INSERT INTO platform.workflow_pending_approvals
       (tenant_id, environment_id, run_id, cursor, fence, plan, plan_digest)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (tenant_id, environment_id, run_id, cursor, fence) DO NOTHING`,
    [
      ...runKey(current),
      cursor,
      current.execution_fence,
      Buffer.from(plan),
      sha256(plan),
    ],
  );
  await setStatus(client, current, 'WAITING', null);
}

async function persistEffectResult(
  client: PoolClient,
  run: Run,
  dispatch: Dispatch,
  value: ImmutableJsonValue,
): Promise<boolean> {
  if (Buffer.byteLength(canonicalize(value)) <= MAXIMUM_WORKFLOW_EFFECT_BYTES) {
    await insertJournal(client, run, dispatch.cursor, 'RESULT', value);
    return false;
  }
  const reason = 'oversized-effect-result';
  // CODE-FLOW-1: to a body that waits for people, a limit is an answer: it can
  // say so to somebody. It never tries for ever, and is not stopped for good.
  if (dispatch.call.kind === 'query' && run.grants.proposes) {
    await recordControl(client, run, reason, null);
    await insertJournal(client, run, dispatch.cursor, 'RESULT', {
      outcome: 'unsupported',
      records: [],
    });
    return false;
  }
  await setStatus(client, run, 'SUSPENDED', reason);
  if (dispatch.call.kind === 'operation') {
    await insertJournal(client, run, dispatch.cursor, 'CONTROL', {
      reason,
      receipt: {
        actionId: dispatch.call.id,
        idempotencyKey: dispatch.idempotencyKey,
        principalId: run.automation_principal_id,
        releaseId: run.release_id,
        releaseRoot: run.release_root,
      },
    });
  }
  return true;
}

function runTrigger(
  run: Pick<
    Run,
    | 'definition_record_type'
    | 'definition_to_state'
    | 'definition_from_state'
    | 'definition_fact_id'
    | 'definition_field_id'
    | 'definition_schedule'
    | 'definition_condition'
    | 'definition_clock'
    | 'definition_mail'
  >,
): WorkflowTrigger {
  if (run.definition_clock)
    return ClockTriggerSchema.parse({
      kind: 'clock',
      triggerVersion: 'v1',
      ...run.definition_clock,
    });
  if (run.definition_mail)
    return MailTriggerSchema.parse({
      kind: 'mail',
      triggerVersion: 'v1',
      ...run.definition_mail,
    });
  if (!run.definition_record_type) return 'goodsReceiptPosted';
  const recordTypeId = CanonicalIdSchema.parse(run.definition_record_type);
  if (run.definition_condition !== null)
    return ConditionOnRecordTriggerSchema.parse({
      kind: 'conditionOnRecord',
      triggerVersion: 'v1',
      recordTypeId,
      condition: run.definition_condition.condition,
      rearm: run.definition_condition.rearm,
    });
  if (run.definition_field_id !== null && run.definition_schedule === null)
    return FileTriggerSchema.parse({
      kind: 'file',
      triggerVersion: 'v1',
      recordTypeId,
      fieldId: run.definition_field_id,
    });
  if (run.definition_field_id !== null)
    return ScheduledOnFieldTriggerSchema.parse({
      kind: 'scheduledOnField',
      triggerVersion: 'v1',
      recordTypeId,
      fieldId: run.definition_field_id,
      fieldContract: run.definition_schedule?.fieldContract,
      offset: run.definition_schedule?.offset,
    });
  // E4: an engine fact is told by its fact ID, never by having a target.
  if (run.definition_fact_id !== null)
    return {
      kind: 'engineFactChanged',
      triggerVersion: 'v1',
      factId: CanonicalIdSchema.parse(run.definition_fact_id),
      recordTypeId,
      toValueId: CanonicalIdSchema.parse(run.definition_to_state),
      ...(run.definition_from_state === null
        ? {}
        : { fromValueId: CanonicalIdSchema.parse(run.definition_from_state) }),
    };
  if (run.definition_to_state === null)
    return { kind: 'recordCreated', triggerVersion: 'v1', recordTypeId };
  return {
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId,
    toStateId: CanonicalIdSchema.parse(run.definition_to_state),
    ...(run.definition_from_state === null
      ? {}
      : { fromStateId: CanonicalIdSchema.parse(run.definition_from_state) }),
  };
}

async function loadRun(
  client: PoolClient,
  scope: WorkflowScope,
  runId: string,
): Promise<Run | null> {
  // The worker's active-fence policy can hide historical source rows. Keep the
  // run visible so it can suspend or reconcile an already committed effect.
  return (
    (
      await client.query<Run>(
        `SELECT r.*, d.record_type AS definition_record_type, d.to_state AS definition_to_state,
             d.from_state AS definition_from_state, d.fact_id AS definition_fact_id,
             d.field_id AS definition_field_id, d.schedule AS definition_schedule,
             d.condition AS definition_condition, d.clock AS definition_clock, d.mail AS definition_mail,
             CASE WHEN i.mail_id IS NOT NULL THEN platform.mail_of_run(r.run_id) END AS mail,
             CASE WHEN i.file_id IS NOT NULL THEN platform.file_of_run(r.run_id) END AS file, d.executable, d.sdk_digest, d.sdk_words, d.grants, d.engine_build, d.host_version, d.sdk_version,
             d.automation_principal_id, platform.workflow_role_gone(r.run_id) AS role_gone,
             (r.execution_fence = r.initial_fence OR retry.fence IS NOT NULL) AS retry_authorized,
             CASE WHEN change.record_id IS NOT NULL THEN jsonb_build_object(
               'legal_entity_id', event.payload #>> '{legalEntityId,value}',
               'trigger_record_id', change.record_id,
               'record_type', NULL,
               'event_id', event.domain_event_id,
               'trigger_principal_id', change.execution_principal_id,
               'kind', NULL, 'from_state', NULL, 'to_state', NULL,
               'fact_id', NULL, 'subject_id', NULL,
               'field_id', NULL, 'anchor', NULL, 'due_at', NULL,
               'edge_generation', NULL, 'edge_revision', NULL
             ) WHEN created.event_id IS NOT NULL THEN jsonb_build_object(
               'legal_entity_id', created.legal_entity_id,
               'trigger_record_id', created.trigger_record_id,
               'record_type', created.record_type,
               'event_id', created.event_id,
               'trigger_principal_id', created.trigger_principal_id,
               'kind', created.kind,
               'from_state', created.from_state,
               'to_state', created.to_state,
               'fact_id', created.fact_id,
               'subject_id', created.subject_id,
               'field_id', created.field_id,
               'anchor', created.anchor,
               'due_at', created.due_at,
               'edge_generation', created.edge_generation,
               'edge_revision', created.edge_revision::text
             ) END AS trigger_scope,
             w.approver_id, w.approver_grants,
             CASE WHEN w.verified_approval_binding AND active.verified_approval_binding
                    AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)
                    AND active.definition_bindings->d.workflow_id->>'digest' = w.definition_bindings->d.workflow_id->>'digest'
                  THEN w.definition_bindings->d.workflow_id->>'digest' END AS verified_digest,
             COALESCE(active.definition_bindings->d.workflow_id->'unattendedOperations', '{}'::jsonb) AS unattended_operations
        FROM platform.workflow_runs AS r
        JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id, workflow_id)
        JOIN platform.workflow_definitions AS d USING (tenant_id, environment_id, release_id, workflow_id)
        LEFT JOIN platform.workflow_retry_decisions AS retry
          ON (retry.tenant_id, retry.environment_id, retry.run_id, retry.fence) =
             (r.tenant_id, r.environment_id, r.run_id, r.execution_fence)
        LEFT JOIN platform.trust_domain_events AS event
          ON (event.tenant_id, event.environment_id, event.domain_event_id, event.outbox_id) =
             (r.tenant_id, r.environment_id, i.event_id, i.outbox_id)
         AND (event.release_id, event.release_content_hash) = (r.release_id, r.release_root)
         AND event.event_type = $4 AND event.event_type = d.event_type
         AND event.action_id = $5 AND event.event_schema_version = $6
         AND event.payload #>> '{legalEntityId,representation}' = 'VALUE'
         AND event.payload #>> '{legalEntityId,value}' IS NOT NULL
        LEFT JOIN platform.trust_business_change_documents AS change
          ON (change.tenant_id, change.environment_id, change.change_document_id) =
             (event.tenant_id, event.environment_id, event.change_document_id)
         AND (change.invocation_id, change.outbox_id, change.domain_event_id) =
             (event.invocation_id, event.outbox_id, event.domain_event_id)
         AND (change.release_id, change.release_content_hash, change.action_id) =
             (event.release_id, event.release_content_hash, event.action_id)
         AND change.record_type = $7
        LEFT JOIN LATERAL platform.workflow_record_trigger_scope(i.instance_id) AS created
          ON (created.release_id, created.release_content_hash) = (r.release_id, r.release_root)
         AND created.record_type IS NOT DISTINCT FROM coalesce(d.record_type, d.clock #>> '{each,recordTypeId}')
        JOIN platform.workflow_activation_watermarks AS w
          ON w.tenant_id = r.tenant_id AND w.environment_id = r.environment_id
         AND w.pointer_id = r.pointer_id AND w.fence = r.initial_fence
        JOIN platform.workflow_activation_watermarks AS active
          ON (active.tenant_id, active.environment_id, active.pointer_id, active.fence, active.release_id, active.release_root) =
             (r.tenant_id, r.environment_id, r.pointer_id, r.execution_fence, r.release_id, r.release_root)
       WHERE r.tenant_id = $1 AND r.environment_id = $2 AND r.run_id = $3`,
        [
          scope.tenant_id,
          scope.environment_id,
          runId,
          RECEIPT_POSTED_EVENT.eventType,
          RECEIPT_POSTED_EVENT.postingAction,
          RECEIPT_POSTED_EVENT.schemaVersion,
          RECEIPT_POSTED_EVENT.recordType,
        ],
      )
    ).rows[0] ?? null
  );
}

async function loadJournal(
  client: PoolClient,
  run: Run,
): Promise<{
  prefix: { request: string; result: string }[];
  pending: {
    cursor: number;
    call: WorkflowCall;
    idempotencyKey: string | null;
  } | null;
  rowCount: number;
  decisionsAtFence: number;
  renewApproval: {
    cursor: number;
    call: Extract<WorkflowCall, { kind: 'requestApproval' }>;
  } | null;
  invalid: string | null;
}> {
  const journal = await client.query<JournalRow>(
    `SELECT j.cursor, j.kind, j.canonical_bytes, e.idempotency_key, a.status AS approval_status, a.fence AS approval_fence
       FROM platform.workflow_journal AS j
       LEFT JOIN platform.workflow_effect_outbox AS e
         ON e.tenant_id = j.tenant_id AND e.environment_id = j.environment_id
        AND e.run_id = j.run_id AND e.cursor = j.cursor AND e.request_journal_id = j.journal_id
       LEFT JOIN LATERAL (
         SELECT a.status, a.fence
           FROM platform.workflow_pending_approvals AS a
          WHERE (a.tenant_id, a.environment_id, a.run_id, a.cursor) =
                (j.tenant_id, j.environment_id, j.run_id, j.cursor)
            AND a.fence <= $4 AND j.kind = 'REQUEST'
            AND convert_from(a.plan, 'UTF8')::jsonb->'request' = convert_from(j.canonical_bytes, 'UTF8')::jsonb
            AND a.decision_request_id IS NOT NULL AND a.status IN ('APPROVED', 'DECLINED')
          ORDER BY a.fence DESC LIMIT 1
       ) AS a ON true
      WHERE j.tenant_id = $1 AND j.environment_id = $2 AND j.run_id = $3 AND j.kind <> 'CONTROL'
      ORDER BY j.cursor, j.kind`,
    [...runKey(run), run.execution_fence],
  );
  const prefix: { request: string; result: string }[] = [];
  const state = {
    prefix,
    rowCount: journal.rows.length,
    decisionsAtFence: journal.rows.filter(
      (row) => row.approval_fence === run.execution_fence,
    ).length,
    renewApproval: null,
    pending: null,
    invalid: null,
  };
  // Older decisions explain their immutable journal results. Renew an
  // approval before an effect with the approved input that never committed.
  const superseded = new Map<
    number,
    Extract<WorkflowCall, { kind: 'requestApproval' }>
  >();
  const renewApproval = () => {
    const next = superseded.entries().next().value;
    return next ? { cursor: next[0], call: next[1] } : null;
  };
  for (let index = 0; index < journal.rows.length; index += 2) {
    const request = journal.rows[index]!;
    const result = journal.rows[index + 1];
    if (request.kind !== 'REQUEST' || request.cursor !== prefix.length)
      return { ...state, invalid: 'noncontiguous-journal-request' };

    const bytes = request.canonical_bytes.toString();
    let call: WorkflowCall;
    try {
      call = JSON.parse(bytes) as WorkflowCall;
      if (
        !call ||
        typeof call.kind !== 'string' ||
        canonicalize(call) !== bytes
      )
        return { ...state, invalid: 'invalid-journal-request' };
    } catch {
      return { ...state, invalid: 'invalid-journal-request' };
    }
    if (
      isEffect(call) &&
      request.idempotency_key !==
        workflowEffectId(run.instance_id, request.cursor)
    )
      return { ...state, invalid: 'invalid-effect-binding' };
    if (!result)
      return {
        ...state,
        renewApproval: renewApproval(),
        pending: {
          cursor: request.cursor,
          call,
          idempotencyKey: request.idempotency_key,
        },
      };
    if (result.kind !== 'RESULT' || result.cursor !== request.cursor)
      return { ...state, invalid: 'unpaired-journal-result' };
    // The journal can report an outcome but cannot grant human approval.
    if (call.kind === 'requestApproval') {
      if (!request.approval_status)
        return { ...state, invalid: 'approval-result-without-decision' };
      if (
        request.approval_status === 'APPROVED' &&
        request.approval_fence !== run.execution_fence
      )
        superseded.set(request.cursor, call);
    }
    if (call.kind === 'operation') {
      for (const [cursor, approval] of superseded) {
        if (
          'operationId' in approval &&
          approval.operationId === call.id &&
          canonicalize(approval.input) === canonicalize(call.input)
        )
          superseded.delete(cursor);
      }
    }
    prefix.push({
      request: bytes,
      result:
        call.kind === 'requestApproval'
          ? canonicalize(request.approval_status === 'APPROVED')
          : result.canonical_bytes.toString(),
    });
  }
  return { ...state, renewApproval: renewApproval() };
}

function pendingDispatch(run: Run, journal: Journal): Dispatch | null {
  const pending = journal.pending;
  if (!pending?.idempotencyKey || !isEffect(pending.call)) return null;
  return {
    run,
    cursor: pending.cursor,
    call: pending.call,
    idempotencyKey: pending.idempotencyKey,
  };
}

function isEffect(call: WorkflowCall): call is EffectCall {
  return ['query', 'operation', 'readPaper'].includes(call.kind);
}

async function insertJournal(
  client: PoolClient,
  run: RunKey,
  cursor: number,
  kind: JournalRow['kind'] | 'CONTROL',
  value: unknown,
): Promise<string> {
  const row = await client.query<{ journal_id: string }>(
    `INSERT INTO platform.workflow_journal (tenant_id, environment_id, run_id, cursor, kind, canonical_bytes)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING journal_id`,
    [...runKey(run), cursor, kind, Buffer.from(canonicalize(value))],
  );
  return row.rows[0]!.journal_id;
}

async function setStatus(
  client: PoolClient,
  run: RunKey & Pick<Run, 'execution_fence'>,
  status: Run['status'],
  reason: string | null,
): Promise<void> {
  const { rows } = await client.query<{ applied: boolean }>(
    'SELECT platform.workflow_set_worker_status($1, $2, $3, $4) AS applied',
    [run.run_id, run.execution_fence, status, reason],
  );
  if (!rows[0]?.applied)
    throw new Error('Workflow worker status transition refused');
  await recordControl(client, run, reason ?? status, null);
}

async function recordControl(
  client: PoolClient,
  run: RunKey & Pick<Run, 'execution_fence'>,
  reason: string,
  operator: string | null,
): Promise<void> {
  await insertJournal(client, run, 0, 'CONTROL', {
    fence: run.execution_fence,
    operator,
    reason,
  });
}

function matchesPin(run: Run, pointer: WorkflowPointer | null): boolean {
  return (
    pointer?.pointer_id === run.pointer_id &&
    pointer.release_id === run.release_id &&
    pointer.fence === run.execution_fence
  );
}

function runtimeAvailable(run: Run): boolean {
  return (
    run.engine_build === WORKFLOW_ENGINE_BUILD &&
    run.host_version === WORKFLOW_HOST_VERSION &&
    supportsWorkflowSdk(run.sdk_version)
  );
}

function runKey(run: RunKey): [string, string, string] {
  return [run.tenant_id, run.environment_id, run.run_id];
}

export function sha256(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

/** The finished calls of a journal with their results, by cursor. */
const finishedCalls = (journal: Journal) =>
  journal.prefix.map(({ request, result }) => ({
    call: JSON.parse(request) as unknown,
    result: JSON.parse(result) as unknown,
  }));

/** One ID for the life of a proposal, whoever presses and however often: it is
 * also the request key of the act, so an engine's own "did I do this?" and the
 * uniqueness of receipts stand behind the mark in the database. */
export const workflowProposalId = (
  instanceId: string,
  cursor: number,
): string =>
  derivedId(`northstar.workflow-proposal/v1:${instanceId}:${cursor}`);

export const workflowEffectId = (instanceId: string, cursor: number): string =>
  derivedId(`northstar.workflow-effect/v1:${instanceId}:${cursor}`);

function derivedId(name: string): string {
  const hash = sha256(name);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function automationContext(
  run: Pick<
    WorkflowRunPin,
    'tenant_id' | 'environment_id' | 'automation_principal_id'
  >,
): Promise<TrustedRequestContext> {
  return new AuthenticatedRequestEntryAdapter(async () => ({
    tenantId: run.tenant_id,
    environmentId: run.environment_id,
    principalId: run.automation_principal_id,
  })).enter({});
}
