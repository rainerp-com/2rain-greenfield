/**
 * DAILY-STEP: the PostgreSQL side of `daily-work.ts` (migration
 * `0255_daily_items.sql`) and the host that would carry it.
 *
 * Switched off. Two product files build a `DailyWork` (`prepared-bills.ts` and
 * `repeating-journal-run.ts`) and one calls `startDailyRun`: `prepared-bills.ts`, for the local demo, and only when `NORTH_STAR_PREPARE_BILLS`
 * says so. Nothing sets `NORTH_STAR_DAILY_RUN`. The host refuses to start in
 * a store people sign in to until `NORTH_STAR_DAILY_RUN_SIGN_IN_ITEM_1` says that
 * ADR-0073's condition is closed. It is open (docs/execution/packets/DAILY-STEP.md).
 */
import {
  AuthenticatedRequestEntryAdapter,
  type StandingAuthorityClaim,
  type TrustedRequestContext,
} from '@north-star/runtime';
import {
  assertRequestRuntimeView,
  AuthenticatedRequestRuntimeEntryAdapter,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
} from '@north-star/runtime/request-runtime-view';
import pg, { type Pool } from 'pg';

import {
  DAILY_LIST_LIMIT_MS,
  DailyWorkRefusal,
  dailyListing,
  drainDailyItems,
  type ClaimedItem,
  type DailyAct,
  type DailyDrainOptions,
  type DailyItemsPort,
  type ItemEnd,
} from '../../runtime/src/daily-work.js';
import { personFacingRefusal } from '../../runtime/src/refusal-sentences.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import {
  scheduleRecurrenceFrom,
  type ClaimedOccurrence,
  type ScheduleRecurrence,
  type ScheduleScope,
} from '../../runtime/src/schedule-work.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { calendarRecurrence } from '../../canonical-model/src/calendar-recurrence.js';
import { PostgresRequestRuntimeViewService } from './request-runtime-view-service.js';
import { PostgresSchedules, scheduleWorkRegistration } from './schedules.js';
import {
  PostgresStandingAuthorities,
  standingRunIdentity,
  type StandingAuthorityEntry,
} from './standing-authority.js';
import {
  superviseWorkerPolls,
  type ScheduledWorker,
} from './worker-scheduler.js';
import { workerScopes, withWorkflowTransaction } from './workflow-consumer.js';

/** SCHED-1's own dates, as the schedule store asks for them. */
export const calendarDays: ScheduleRecurrence = scheduleRecurrenceFrom(
  calendarRecurrence,
  (date) => date.toISOString(),
  (instant) => new Date(instant),
);

/** Well inside an item's lease of five minutes. */
const ITEM_LIMIT_MS = 60_000;

const isItem = (work: ClaimedOccurrence | ClaimedItem): work is ClaimedItem =>
  'itemId' in work;

const workerRow = async <R extends object>(
  workerPool: Pool,
  scope: ScheduleScope,
  sql: string,
  values: readonly unknown[],
) =>
  withWorkflowTransaction(
    workerPool,
    { tenant_id: scope.tenantId, environment_id: scope.environmentId },
    async (client) => (await client.query<R>(sql, [...values])).rows[0],
  );

/** Whom a leased run or item acts as and for, read now; null when nobody. */
export async function dailyWorkIdentity(
  workerPool: Pool,
  work: ClaimedOccurrence | ClaimedItem,
): ReturnType<typeof standingRunIdentity> {
  if (!isItem(work)) return standingRunIdentity(workerPool, work);
  const row = await workerRow<{
    authority_id: string;
    executor_principal_id: string;
    executor: StandingAuthorityClaim['executor'];
    holder_principal_id: string;
    company_id: string;
    work: string;
  }>(
    workerPool,
    work.scope,
    'SELECT * FROM platform.daily_item_authority($1, $2)',
    [work.itemId, work.leaseToken],
  );
  return row
    ? {
        ...work.scope,
        principalId: row.executor_principal_id,
        standing: {
          authorityId: row.authority_id,
          holderId: row.holder_principal_id,
          companyId: row.company_id,
          work: row.work,
          leaseToken: work.leaseToken,
          executor: row.executor,
        },
      }
    : null;
}

export function postgresDailyItemsPort(
  runtimePool: Pool,
  workerPool: Pool,
  policy: CurrentPolicyGateway,
): DailyItemsPort {
  const one = <R extends object>(
    scope: ScheduleScope,
    sql: string,
    values: readonly unknown[],
  ) => workerRow<R>(workerPool, scope, sql, values);
  const views = new PostgresRequestRuntimeViewService(runtimePool);
  return {
    async scopes() {
      return (await workerScopes(workerPool)).map((scope) => ({
        tenantId: scope.tenant_id,
        environmentId: scope.environment_id,
      }));
    },
    asRun(work, run) {
      const entry = new AuthenticatedRequestRuntimeEntryAdapter(
        new AuthenticatedRequestEntryAdapter(() =>
          dailyWorkIdentity(workerPool, work),
        ),
        views,
        policy,
      );
      const until =
        performance.now() +
        (isItem(work) ? ITEM_LIMIT_MS : DAILY_LIST_LIMIT_MS);
      return requestDeadline.run(
        () => {
          const left = Math.ceil(until - performance.now());
          if (left <= 0)
            throw Object.assign(new Error('daily.itemDeadline'), {
              code: '57014',
            });
          return left;
        },
        () => entry.run({}, run),
      );
    },
    async list(occurrence, operationId, records, looked) {
      return (await one<{
        already: number;
        total: number;
        last: string | null;
      }>(
        occurrence.scope,
        'SELECT already, total, last FROM platform.daily_items_list($1, $2, $3::date, $4, $5, $6, $7)',
        [
          occurrence.companyId,
          occurrence.scheduleId,
          occurrence.occurrenceKey,
          occurrence.leaseToken,
          operationId,
          JSON.stringify(
            records.map(({ recordId, because }) => ({ recordId, because })),
          ),
          looked,
        ],
      ))!;
    },
    async rest({ scope, companyId, scheduleId, occurrenceKey, leaseToken }) {
      await one(scope, 'SELECT platform.daily_run_rest($1, $2, $3::date, $4)', [
        companyId,
        scheduleId,
        occurrenceKey,
        leaseToken,
      ]);
    },
    async claim(scope, at) {
      const row = await one<
        Omit<ClaimedItem, 'scope' | 'request'> & {
          request: ImmutableJsonValue;
        }
      >(
        scope,
        `SELECT company_id AS "companyId", schedule_id AS "scheduleId", kind, payload, occurrence_key::text AS day,
                record_id AS "recordId", step, because, request, receipt, item_id AS "itemId", lease_token AS "leaseToken", attempts
           FROM platform.daily_item_claim($1)`,
        [at],
      );
      return row ? { scope, ...row } : null;
    },
    async request(item, input, requestKey) {
      return (
        (
          await one<{ request: ImmutableJsonValue }>(
            item.scope,
            'SELECT platform.daily_item_request($1, $2, $3, $4) AS request',
            [item.itemId, item.leaseToken, JSON.stringify(input), requestKey],
          )
        )?.request ?? null
      );
    },
    async finish(item, end) {
      return (await one<{ ended: ItemEnd['state'] | null }>(
        item.scope,
        'SELECT platform.daily_item_finish($1, $2, $3, $4, $5) AS ended',
        [
          item.itemId,
          item.leaseToken,
          end.state,
          end.reason,
          end.result && JSON.stringify(end.result),
        ],
      ))!.ended;
    },
    async lapse(work, unsure) {
      const row = isItem(work)
        ? await one<{ code: string | null }>(
            work.scope,
            'SELECT platform.daily_item_lapse($1, $2, $3) AS code',
            [work.itemId, work.leaseToken, unsure],
          )
        : await one<{ code: string | null }>(
            work.scope,
            'SELECT platform.daily_run_lapse($1, $2, $3::date, $4) AS code',
            [
              work.companyId,
              work.scheduleId,
              work.occurrenceKey,
              work.leaseToken,
            ],
          );
      return row!.code;
    },
  };
}

/** The application's own operation gateway, and never a confirmation. */
export function dailyAct(
  gateway: Pick<SemanticOperationGateway, 'invoke'>,
  mediation: Pick<SemanticOperationMediationAuthority, 'issueInvocation'>,
): DailyAct {
  return async (view, { operationId, input, idempotencyKey }) => {
    assertRequestRuntimeView(view);
    const { outcome, readBack, trust } = await gateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey,
        confirmationGrant: null,
      },
      mediation.issueInvocation(view, 'SYSTEM'),
    );
    return {
      succeeded: outcome === 'succeeded',
      result: {
        ...(readBack ? { recordId: readBack.recordId } : {}),
        ...(trust ? { invocationId: trust.invocationId } : {}),
      },
    };
  };
}

/**
 * Why one record's step was refused, in words. A known refusal keeps its own
 * sentence; anything else names only the kind of refusal, never its text, which
 * may quote the record.
 */
export function dailyRefusalWords(error: unknown): string {
  const known = personFacingRefusal(error)?.sentence;
  if (known) return known;
  const name = error instanceof Error ? error.name : '';
  if (name === 'SemanticOperationConfirmationRequiredError')
    return 'This step needs a person to confirm it.';
  if (name === 'SemanticOperationPolicyDeniedError')
    return 'This step is not allowed for this record.';
  const code = (error as { code?: unknown } | null)?.code;
  return `The app refused this step (${typeof code === 'string' && /^[A-Za-z0-9_.]{1,64}$/u.test(code) ? code : name || 'unknown'}).`;
}

export interface DailyWorkOptions extends Pick<
  DailyDrainOptions,
  'works' | 'act' | 'clock' | 'monotonic' | 'maxItemsPerPass' | 'passBudgetMs'
> {
  readonly policy: CurrentPolicyGateway;
  readonly recurrence: ScheduleRecurrence;
}

/** Two workers for `superviseWorkerPolls`: one lists, the other carries out. */
export function dailyWorkRegistration(
  options: DailyWorkOptions,
): (workerPool: Pool, runtimePool: Pool) => readonly ScheduledWorker[] {
  return (workerPool, runtimePool) => {
    const port = postgresDailyItemsPort(
      runtimePool,
      workerPool,
      options.policy,
    );
    return [
      scheduleWorkRegistration({
        ...options,
        ownKindsOnly: true,
        // Above the run's own limit, which ends its statements first.
        handlerLimitMs: DAILY_LIST_LIMIT_MS + 15_000,
        kinds: options.works.map((work) =>
          dailyListing(work, port, dailyRefusalWords),
        ),
      })(workerPool),
      {
        async poll() {
          await drainDailyItems(port, { ...options, words: dailyRefusalWords });
        },
      },
    ];
  };
}

/** One schedule a day in one company, and the permission it needs, prepared for
 * its owner to sign (`STANDING_AUTHORITY_DECISION`). Until then nothing runs. */
export async function setUpDailyRun(
  pool: Pool,
  owner: TrustedRequestContext,
  input: {
    readonly kind: string;
    readonly payload: Readonly<Record<string, unknown>>;
    readonly allowed: readonly StandingAuthorityEntry[];
    readonly companyId: string;
    readonly scheduleId: string;
    /** The company's wall clock, `HH:MM`. */
    readonly at: string;
    /** The first day, `YYYY-MM-DD`. */
    readonly start: string;
  },
): Promise<string> {
  const { kind, payload, allowed, companyId, scheduleId, at, start } = input;
  const scheduleRevision = await new PostgresSchedules(pool, calendarDays, [
    kind,
  ]).save(owner, {
    companyId,
    scheduleId,
    kind,
    rule: {
      pattern: {
        kind: 'weekly',
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        everyWeeks: 1,
      },
      at,
      start,
    },
    payload,
    expectedRevision: 0,
  });
  return new PostgresStandingAuthorities(pool).prepare(owner, {
    companyId,
    scheduleId,
    scheduleRevision,
    allowed,
  });
}

export interface DailyRunConfig {
  readonly workerDatabaseUrl: string;
  readonly runtimeDatabaseUrl: string;
  readonly signInItem1Closed: boolean;
}

function loginUrl(url: string | undefined, role: string): string {
  let user: string | undefined;
  try {
    user = new URL(url ?? '').username;
  } catch {
    // Said below; the URL itself may hold a password.
  }
  if (!url || user !== role)
    throw new Error(`The daily run needs a database URL for ${role}`);
  return url;
}

/** Off unless the one setting says exactly "on". */
export function dailyRunConfig(
  env: Readonly<Record<string, string | undefined>>,
): DailyRunConfig | undefined {
  const enabled = env.NORTH_STAR_DAILY_RUN;
  if (enabled === undefined || enabled === 'off') return undefined;
  if (enabled !== 'on')
    throw new Error('NORTH_STAR_DAILY_RUN must be on or off');
  return {
    workerDatabaseUrl: loginUrl(
      env.NORTH_STAR_DAILY_RUN_WORKER_DATABASE_URL,
      'north_star_workflow_worker',
    ),
    runtimeDatabaseUrl: loginUrl(
      env.NORTH_STAR_DAILY_RUN_RUNTIME_DATABASE_URL,
      'north_star_runtime',
    ),
    signInItem1Closed: env.NORTH_STAR_DAILY_RUN_SIGN_IN_ITEM_1 === 'closed',
  };
}

/** The process of its own (BILL-RUN read, change 24), with its own two logins. */
export async function startDailyRun(
  config: DailyRunConfig,
  options: (runtimePool: Pool) => DailyWorkOptions,
  reportFailure: () => void,
): Promise<{ close(): Promise<void> }> {
  const pool = (connectionString: string, max: number) => {
    const opened = new pg.Pool({
      connectionString,
      connectionTimeoutMillis: 5_000,
      // A network that goes silent never answers: without these the one worker
      // would wait for ever. Longer than any statement the run is allowed, and
      // well inside an item's lease of five minutes.
      keepAlive: true,
      max,
      query_timeout: 60_000,
    });
    opened.on('error', reportFailure);
    return opened;
  };
  const workerPool = pool(config.workerDatabaseUrl, 2);
  const runtimePool = pool(config.runtimeDatabaseUrl, 4);
  const close = async () => {
    await Promise.all([workerPool.end(), runtimePool.end()]);
  };
  try {
    const { rows } = await workerPool.query<{ signed: boolean }>(
      'SELECT platform.daily_items_signed_in_store() AS signed',
    );
    if (rows[0]?.signed !== false && !config.signInItem1Closed)
      throw new DailyWorkRefusal('daily.signInItem1Open');
    const workers = dailyWorkRegistration(options(runtimePool))(
      workerPool,
      runtimePool,
    );
    const stop = superviseWorkerPolls(workers, reportFailure);
    return {
      async close() {
        await stop();
        await close();
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}
