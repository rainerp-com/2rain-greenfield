/**
 * SCHED-2a: the PostgreSQL side of the shared scheduler (migration
 * `0143_schedule_store.sql`; design note §3, §5). The runtime saves and reads a
 * person's own schedules through definers bound to their live membership in the
 * company; the worker claims, advances and finishes through definers bound to
 * the trusted scope. Occurrence keys travel as `YYYY-MM-DD` text, never as a
 * JavaScript Date, so no process zone touches a civil date.
 *
 * Registration (amendment 22): `scheduleWorkRegistration(options)` returns what
 * `startWorkflowScheduler` accepts, a function of the worker pool. A kind that
 * needs the runtime pool receives it in its own closure when the host builds the
 * kind list (as `startWorkflowScheduler` builds its runtime pool); the
 * registration itself never holds a runtime connection. No host registers it in
 * SCHED-2a (amendment 25): SCHED-3a does, with the authority a run acts under.
 */
import type { Pool, PoolClient } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';

import {
  isScheduleRefusal,
  runSchedulePass,
  scheduleLanes,
  ScheduleRefusal,
  scheduleKindPolicy,
  scheduleNextFrom,
  scheduleOccurrencesThrough,
  type ClaimedOccurrence,
  type ScheduleKindPolicy,
  type ScheduleNext,
  type ScheduleCalendarVersion,
  type ScheduleRecurrence,
  type ScheduleScope,
  type ScheduleWorkOptions,
  type ScheduleWorkPort,
} from '../../runtime/src/schedule-work.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type { ScheduledWorker } from './worker-scheduler.js';
import { workerScopes, withWorkflowTransaction } from './workflow-consumer.js';

interface CalendarRow {
  calendar_id: string;
  version: number;
  effective_from: Date | null;
  time_zone: string;
  business_day_boundary: string;
  week_start: number;
}

const calendarOf = (rows: readonly CalendarRow[]): ScheduleCalendarVersion[] =>
  rows.map((row) => ({
    calendarId: row.calendar_id,
    version: row.version,
    // SCHED-1's CalendarVersion takes an ISO instant; a Date is refused there.
    effectiveFrom: row.effective_from?.toISOString() ?? null,
    timeZone: row.time_zone,
    businessDayBoundary: row.business_day_boundary,
    weekStart: row.week_start,
  }));

const CALENDAR_COLUMNS =
  "calendar_id, version, nullif(effective_from, '-infinity') AS effective_from, time_zone, business_day_boundary::text AS business_day_boundary, week_start";

/** The calendar of a company, read as a member of it. */
export const companyCalendar = async (
  client: PoolClient,
  companyId: string,
): Promise<readonly ScheduleCalendarVersion[]> =>
  calendarOf(
    (
      await client.query<CalendarRow>(
        `SELECT ${CALENDAR_COLUMNS} FROM platform.schedule_calendar($1)`,
        [companyId],
      )
    ).rows,
  );

export function postgresScheduleWorkPort(
  pool: Pool,
  /** Only these are claimed; without it every kind of the store. */
  only?: readonly string[],
): ScheduleWorkPort {
  const workflowScope = (scope: ScheduleScope) => ({
    tenant_id: scope.tenantId,
    environment_id: scope.environmentId,
  });
  return {
    async scopes() {
      return (await workerScopes(pool)).map((scope) => ({
        tenantId: scope.tenant_id,
        environmentId: scope.environment_id,
      }));
    },
    claim(scope, at, decideNext, busy) {
      return withWorkflowTransaction(
        pool,
        workflowScope(scope),
        async (client) => {
          if (only)
            await client.query(
              "SELECT set_config('north_star.schedule_kinds', $1, true)",
              [only.join(',')],
            );
          if (busy?.length)
            await client.query(
              "SELECT set_config('north_star.schedule_busy', $1, true)",
              [busy.join(',')],
            );
          const { rows } = await client.query<{
            company_id: string;
            schedule_id: string;
            kind: string;
            revision: number;
            recurrence: unknown;
            payload: unknown;
            occurrence_key: string;
            due_at: Date;
            lease_token: string | null;
            attempts: number;
            retries: number;
            advance: boolean;
            decided_at: Date;
          }>(
            `SELECT company_id, schedule_id, kind, revision, recurrence, payload, occurrence_key::text AS occurrence_key,
                  due_at, lease_token, attempts, retries, advance, decided_at
             FROM platform.schedule_claim_due(1, $1)`,
            [at],
          );
          const claimed: ClaimedOccurrence[] = rows.map((row) => ({
            scope,
            companyId: row.company_id,
            scheduleId: row.schedule_id,
            kind: row.kind,
            revision: row.revision,
            recurrence: row.recurrence,
            payload: row.payload,
            occurrenceKey: row.occurrence_key,
            dueAt: row.due_at,
            leaseToken: row.lease_token,
            attempts: row.attempts,
            retries: row.retries,
            advance: row.advance,
            decidedAt: row.decided_at,
          }));
          const settled: ClaimedOccurrence[] = [];
          for (const occurrence of claimed) {
            if (!occurrence.advance) {
              settled.push(occurrence);
              continue;
            }
            // Its own savepoint: a schedule whose next occurrence cannot be
            // decided or stored is failed and stepped past, never left the
            // earliest due row of its scope (it would starve every later one).
            await client.query('SAVEPOINT schedule_advance');
            try {
              const calendar = calendarOf(
                (
                  await client.query<CalendarRow>(
                    `SELECT ${CALENDAR_COLUMNS} FROM platform.schedule_worker_calendar($1)`,
                    [occurrence.companyId],
                  )
                ).rows,
              );
              // The recurrence is pure: whatever it throws is a decided answer.
              let next: ScheduleNext;
              try {
                next = decideNext(occurrence, calendar);
              } catch (error) {
                throw error instanceof ScheduleRefusal
                  ? error
                  : new ScheduleRefusal('schedule.recurrenceThrew');
              }
              const run = await advance(client, occurrence, next);
              await client.query('RELEASE SAVEPOINT schedule_advance');
              // Catch-up may skip the claimed occurrence and run a later one.
              settled.push(
                run
                  ? { ...occurrence, ...run }
                  : { ...occurrence, leaseToken: null },
              );
            } catch (error) {
              // Confirm item 13: only a refusal steps past; a transient error
              // (a timeout, a lost connection) rolls the whole claim back and
              // the schedule is simply claimed again on a later pass.
              if (!isScheduleRefusal(error)) throw error;
              await client.query('ROLLBACK TO SAVEPOINT schedule_advance');
              await client.query(
                'SELECT platform.schedule_step_past($1, $2, $3::date, $4, $5)',
                [
                  occurrence.companyId,
                  occurrence.scheduleId,
                  occurrence.occurrenceKey,
                  occurrence.leaseToken,
                  stepPastCode(error),
                ],
              );
              settled.push({ ...occurrence, leaseToken: null });
            }
          }
          return settled;
        },
      );
    },
    async finish(occurrence, outcome) {
      if (occurrence.leaseToken === null) return false;
      return withWorkflowTransaction(
        pool,
        workflowScope(occurrence.scope),
        async (client) =>
          (
            await client.query<{ finished: boolean }>(
              'SELECT platform.schedule_finish($1, $2, $3::date, $4, $5, $6) AS finished',
              [
                occurrence.companyId,
                occurrence.scheduleId,
                occurrence.occurrenceKey,
                occurrence.leaseToken,
                outcome.state,
                JSON.stringify(outcome.outcome),
              ],
            )
          ).rows[0]!.finished,
      );
    },
  };
}

/** The recorded reason a schedule was stepped past: a refusal code, never free text. */
function stepPastCode(error: unknown): string {
  if (error instanceof ScheduleRefusal) return error.code;
  const message = error instanceof Error ? error.message : '';
  return /^schedule\.[a-zA-Z]{1,55}$/u.exec(message)?.[0] ?? 'advance.threw';
}

/**
 * Store the next occurrence and the backlog (SCHED-2b catch-up); returns the
 * occurrence to run now, if any (the claimed one, or a later one when catch-up
 * skipped it).
 */
async function advance(
  client: PoolClient,
  occurrence: ClaimedOccurrence,
  next: ScheduleNext,
): Promise<Pick<
  ClaimedOccurrence,
  'occurrenceKey' | 'dueAt' | 'leaseToken' | 'attempts'
> | null> {
  const missed = next.missed ?? [];
  const { rows } = await client.query<{
    occurrence_key: string;
    due_at: Date;
    lease_token: string;
    attempts: number;
  }>(
    `SELECT occurrence_key::text AS occurrence_key, due_at, lease_token, attempts
       FROM platform.schedule_advance($1, $2, $3::date, $4, $5::date[], $6::timestamptz[], $7, $8::date, $9, $10)`,
    [
      occurrence.companyId,
      occurrence.scheduleId,
      occurrence.occurrenceKey,
      occurrence.leaseToken,
      missed.map((o) => o.key),
      missed.map((o) => o.dueAt),
      next.notListed ?? 0,
      next.next?.key ?? null,
      next.next?.dueAt ?? null,
      next.next ? null : next.unarmed,
    ],
  );
  const row = rows[0];
  return row
    ? {
        occurrenceKey: row.occurrence_key,
        dueAt: row.due_at,
        leaseToken: row.lease_token,
        attempts: row.attempts,
      }
    : null;
}

/** The registration `startWorkflowScheduler` takes (a function of the worker pool). */
export function scheduleWorkRegistration(
  options: ScheduleWorkOptions,
): (workerPool: Pool) => ScheduledWorker {
  return (workerPool) => {
    const port = postgresScheduleWorkPort(
      workerPool,
      options.ownKindsOnly ? options.kinds.map(({ id }) => id) : undefined,
    );
    return {
      async poll() {
        await runSchedulePass(port, options);
      },
    };
  };
}

/** The same for work that may take long: a few companies side by side. */
export const scheduleLanesRegistration =
  (
    options: Parameters<typeof scheduleLanes>[1],
    how: Parameters<typeof scheduleLanes>[2],
  ) =>
  (workerPool: Pool): ScheduledWorker =>
    scheduleLanes(
      postgresScheduleWorkPort(
        workerPool,
        options.ownKindsOnly ? options.kinds.map(({ id }) => id) : undefined,
      ),
      options,
      how,
    );

export interface ScheduleSaveInput {
  readonly companyId: string;
  readonly scheduleId: string;
  readonly kind: string;
  readonly rule: Readonly<Record<string, unknown>>;
  readonly payload: Readonly<Record<string, unknown>>;
  /** 0 to create; the stored revision to revise. */
  readonly expectedRevision: number;
}

export interface ScheduleSummary {
  readonly scheduleId: string;
  readonly kind: string;
  readonly revision: number;
  readonly state: 'active' | 'paused' | 'ended' | 'suspended';
  readonly suspendedReason: string | null;
  readonly nextKey: string | null;
  readonly nextDueAt: Date | null;
}

/** Schedule history, newest first. Only a worker catch-up count has no actor. */
export interface ScheduleAction {
  readonly action: 'pause' | 'resume' | 'end' | 'retry' | 'catchUp';
  readonly actorPrincipalId: string | null;
  readonly occurrenceKey: string | null;
  readonly retryNumber: number | null;
  readonly previousState: string;
  readonly previousOutcome: unknown;
  readonly skipped: number;
  readonly notListed: number;
}

/** The runtime's schedule store: a person's own schedules in one company. */
export class PostgresSchedules {
  private readonly kinds: ReadonlyMap<
    string,
    ReturnType<typeof scheduleKindPolicy>
  >;
  /**
   * @param clock The instant the first occurrence is computed after; timing
   *   tests inject it (AGENTS §5). It can push the arming later, never earlier:
   *   the save's own transaction instant is the floor, and `schedule_save`
   *   refuses any first occurrence at or before it.
   */
  constructor(
    private readonly pool: Pool,
    private readonly recurrence: ScheduleRecurrence,
    kinds: readonly (string | ScheduleKindPolicy)[],
    private readonly clock?: () => Date,
  ) {
    this.kinds = new Map(
      kinds.map((kind) => {
        const policy = scheduleKindPolicy(kind);
        return [policy.id, policy];
      }),
    );
  }

  /** The instant a save or resume arms after: its transaction, or a later injected clock. */
  private async armedAfter(client: PoolClient): Promise<Date> {
    const armed = (
      await client.query<{ armed: Date }>(
        'SELECT transaction_timestamp() AS armed',
      )
    ).rows[0]!.armed;
    const injected = this.clock?.().getTime() ?? Number.NEGATIVE_INFINITY;
    return new Date(Math.max(armed.getTime(), injected));
  }

  /** Create or revise; armed at the save's own transaction instant (no back-firing). */
  save(person: TrustedRequestContext, input: ScheduleSaveInput) {
    const policy = this.kinds.get(input.kind);
    if (!policy)
      return Promise.reject(new ScheduleRefusal('schedule.kindUnknown'));
    return withTrustedRequestTransaction(this.pool, person, async (client) => {
      const armed = (
        await client.query<{ armed: Date }>(
          'SELECT transaction_timestamp() AS armed',
        )
      ).rows[0]!.armed;
      const calendar = calendarOf(
        (
          await client.query<CalendarRow>(
            `SELECT ${CALENDAR_COLUMNS} FROM platform.schedule_calendar($1)`,
            [input.companyId],
          )
        ).rows,
      );
      const injected = this.clock?.().getTime() ?? Number.NEGATIVE_INFINITY;
      const after = new Date(Math.max(armed.getTime(), injected));
      const next = scheduleNextFrom(
        this.recurrence(input.rule, calendar, null, after),
      );
      const definition = [
        input.companyId,
        input.scheduleId,
        input.kind,
        JSON.stringify(input.rule),
        JSON.stringify(input.payload),
      ];
      const first = [
        next.next?.key ?? null,
        next.next?.dueAt ?? null,
        next.next ? null : next.unarmed,
      ];
      // Store the initial catch-up policy even for an already exhausted rule.
      const saved =
        input.expectedRevision === 0
          ? await client.query<{ revision: number }>(
              "SELECT platform.schedule_create($1, $2, $3, $4, $5, $6::date, $7, $8, $9, $10::integer * interval '1 minute', $11) AS revision",
              [
                ...definition,
                ...first,
                policy.catchUp,
                policy.staleAfterMinutes,
                policy.backlogLimit,
              ],
            )
          : await client.query<{ revision: number }>(
              'SELECT platform.schedule_save($1, $2, $3, $4, $5, $6, $7::date, $8, $9) AS revision',
              [...definition, input.expectedRevision, ...first],
            );
      return saved.rows[0]!.revision;
    });
  }

  /** SCHED-2b: nothing of a paused schedule fires; what was waiting is skipped. */
  pause(person: TrustedRequestContext, companyId: string, scheduleId: string) {
    return this.act(person, 'schedule_pause', companyId, scheduleId);
  }

  /** SCHED-2b: final; an ended schedule is never saved, resumed or run again. */
  end(person: TrustedRequestContext, companyId: string, scheduleId: string) {
    return this.act(person, 'schedule_end', companyId, scheduleId);
  }

  /**
   * SCHED-2b: armed again now; the dates that fell while it was paused (or
   * suspended) are recorded skipped and never fire (GL amendment 30, D8).
   */
  resume(person: TrustedRequestContext, companyId: string, scheduleId: string) {
    return withTrustedRequestTransaction(this.pool, person, async (client) => {
      const after = await this.armedAfter(client);
      const stored = (
        await client.query<{
          recurrence: unknown;
          next_key: string | null;
          next_due_at: Date | null;
        }>(
          `SELECT recurrence, next_key::text AS next_key, next_due_at
             FROM platform.schedule_list($1) WHERE schedule_id = $2`,
          [companyId, scheduleId],
        )
      ).rows[0];
      if (!stored) throw new ScheduleRefusal('schedule.unavailable');
      const calendar = calendarOf(
        (
          await client.query<CalendarRow>(
            `SELECT ${CALENDAR_COLUMNS} FROM platform.schedule_calendar($1)`,
            [companyId],
          )
        ).rows,
      );
      const passed =
        stored.next_key !== null && stored.next_due_at !== null
          ? scheduleOccurrencesThrough(
              this.recurrence,
              stored.recurrence,
              calendar,
              { key: stored.next_key, dueAt: stored.next_due_at },
              after,
            )
          : {
              listed: [],
              notListed: 0,
              next: scheduleNextFrom(
                this.recurrence(stored.recurrence, calendar, null, after),
              ),
            };
      await client.query(
        `SELECT platform.schedule_resume($1, $2, $3::date, $4::date[], $5::timestamptz[], $6, $7::date, $8, $9)`,
        [
          companyId,
          scheduleId,
          stored.next_key,
          passed.listed.map((o) => o.key),
          passed.listed.map((o) => o.dueAt),
          passed.notListed,
          passed.next.next?.key ?? null,
          passed.next.next?.dueAt ?? null,
          passed.next.next ? null : passed.next.unarmed,
        ],
      );
    });
  }

  /**
   * SCHED-2b (amendment 14): run a failed occurrence, or one held back after a
   * gap, again under the same key (its effect is never repeated). At most three
   * retries per occurrence; each is recorded. Returns the retry number.
   */
  retry(
    person: TrustedRequestContext,
    companyId: string,
    scheduleId: string,
    occurrenceKey: string,
  ) {
    return withTrustedRequestTransaction(
      this.pool,
      person,
      async (client) =>
        (
          await client.query<{ retry: number }>(
            'SELECT platform.schedule_retry($1, $2, $3::date) AS retry',
            [companyId, scheduleId, occurrenceKey],
          )
        ).rows[0]!.retry,
    );
  }

  /** SCHED-2b: the owner changes how missed occurrences are caught up. */
  setCatchUp(
    person: TrustedRequestContext,
    companyId: string,
    scheduleId: string,
    policy: Omit<ScheduleKindPolicy, 'id'>,
  ) {
    const full = scheduleKindPolicy({ id: 'owner.setting', ...policy });
    return withTrustedRequestTransaction(this.pool, person, async (client) => {
      await client.query(
        "SELECT platform.schedule_set_catch_up($1, $2, $3, $4::integer * interval '1 minute', $5)",
        [
          companyId,
          scheduleId,
          full.catchUp,
          full.staleAfterMinutes,
          full.backlogLimit,
        ],
      );
    });
  }

  /** SCHED-2b: who paused, resumed, ended or retried it, and what each retry replaced. */
  history(
    person: TrustedRequestContext,
    companyId: string,
    scheduleId: string,
  ): Promise<ScheduleAction[]> {
    return withTrustedRequestTransaction(this.pool, person, async (client) =>
      (
        await client.query<{
          action: ScheduleAction['action'];
          actor_principal_id: string | null;
          occurrence_key: string | null;
          retry_number: number | null;
          previous_state: string;
          previous_outcome: unknown;
          skipped: number;
          not_listed: number;
        }>(
          `SELECT action, occurrence_key::text AS occurrence_key, retry_number, previous_state, previous_outcome,
                  skipped, not_listed, actor_principal_id
             FROM platform.schedule_history($1, $2)`,
          [companyId, scheduleId],
        )
      ).rows.map((row) => ({
        action: row.action,
        actorPrincipalId: row.actor_principal_id,
        occurrenceKey: row.occurrence_key,
        retryNumber: row.retry_number,
        previousState: row.previous_state,
        previousOutcome: row.previous_outcome,
        skipped: row.skipped,
        notListed: row.not_listed,
      })),
    );
  }

  private act(
    person: TrustedRequestContext,
    definer: 'schedule_pause' | 'schedule_end',
    companyId: string,
    scheduleId: string,
  ) {
    return withTrustedRequestTransaction(this.pool, person, async (client) => {
      await client.query(`SELECT platform.${definer}($1, $2)`, [
        companyId,
        scheduleId,
      ]);
    });
  }

  list(
    person: TrustedRequestContext,
    companyId: string,
  ): Promise<ScheduleSummary[]> {
    return withTrustedRequestTransaction(this.pool, person, async (client) =>
      (
        await client.query<{
          schedule_id: string;
          kind: string;
          revision: number;
          state: ScheduleSummary['state'];
          suspended_reason: string | null;
          next_key: string | null;
          next_due_at: Date | null;
        }>(
          `SELECT schedule_id, kind, revision, state, suspended_reason, next_key::text AS next_key, next_due_at
             FROM platform.schedule_list($1)`,
          [companyId],
        )
      ).rows.map((row) => ({
        scheduleId: row.schedule_id,
        kind: row.kind,
        revision: row.revision,
        state: row.state,
        suspendedReason: row.suspended_reason,
        nextKey: row.next_key,
        nextDueAt: row.next_due_at,
      })),
    );
  }

  occurrences(
    person: TrustedRequestContext,
    companyId: string,
    scheduleId: string,
  ) {
    return withTrustedRequestTransaction(this.pool, person, async (client) =>
      (
        await client.query<{
          occurrence_key: string;
          due_at: Date;
          state: string;
          skip_reason: string | null;
          attempts: number;
          outcome: unknown;
        }>(
          `SELECT occurrence_key::text AS occurrence_key, due_at, state, skip_reason, attempts, outcome
             FROM platform.schedule_occurrence_list($1, $2)`,
          [companyId, scheduleId],
        )
      ).rows.map((row) => ({
        occurrenceKey: row.occurrence_key,
        dueAt: row.due_at,
        state: row.state,
        skipReason: row.skip_reason,
        attempts: row.attempts,
        outcome: row.outcome,
      })),
    );
  }
}
