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
  runSchedulePass,
  ScheduleRefusal,
  scheduleNextFrom,
  type ClaimedOccurrence,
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

export function postgresScheduleWorkPort(pool: Pool): ScheduleWorkPort {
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
    claim(scope, at, decideNext) {
      return withWorkflowTransaction(
        pool,
        workflowScope(scope),
        async (client) => {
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
            advance: boolean;
          }>(
            `SELECT company_id, schedule_id, kind, revision, recurrence, payload, occurrence_key::text AS occurrence_key,
                  due_at, lease_token, attempts, advance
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
            advance: row.advance,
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
              await advance(
                client,
                occurrence,
                decideNext(occurrence, calendar),
              );
              await client.query('RELEASE SAVEPOINT schedule_advance');
              settled.push(occurrence);
            } catch (error) {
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

async function advance(
  client: PoolClient,
  occurrence: ClaimedOccurrence,
  next: ReturnType<typeof scheduleNextFrom>,
) {
  await client.query(
    'SELECT platform.schedule_advance($1, $2, $3::date, $4::date, $5, $6)',
    [
      occurrence.companyId,
      occurrence.scheduleId,
      occurrence.occurrenceKey,
      next.next?.key ?? null,
      next.next?.dueAt ?? null,
      next.next ? null : next.unarmed,
    ],
  );
}

/** The registration `startWorkflowScheduler` takes (a function of the worker pool). */
export function scheduleWorkRegistration(
  options: ScheduleWorkOptions,
): (workerPool: Pool) => ScheduledWorker {
  return (workerPool) => {
    const port = postgresScheduleWorkPort(workerPool);
    return {
      async poll() {
        await runSchedulePass(port, options);
      },
    };
  };
}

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

/** The runtime's schedule store: a person's own schedules in one company. */
export class PostgresSchedules {
  private readonly kinds: ReadonlySet<string>;
  /**
   * @param clock The instant the first occurrence is computed after; timing
   *   tests inject it (AGENTS §5). It can push the arming later, never earlier:
   *   the save's own transaction instant is the floor, and `schedule_save`
   *   refuses any first occurrence at or before it.
   */
  constructor(
    private readonly pool: Pool,
    private readonly recurrence: ScheduleRecurrence,
    kinds: readonly string[],
    private readonly clock?: () => Date,
  ) {
    this.kinds = new Set(kinds);
  }

  /** Create or revise; armed at the save's own transaction instant (no back-firing). */
  save(person: TrustedRequestContext, input: ScheduleSaveInput) {
    if (!this.kinds.has(input.kind))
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
      return (
        await client.query<{ revision: number }>(
          'SELECT platform.schedule_save($1, $2, $3, $4, $5, $6, $7::date, $8, $9) AS revision',
          [
            input.companyId,
            input.scheduleId,
            input.kind,
            JSON.stringify(input.rule),
            JSON.stringify(input.payload),
            input.expectedRevision,
            next.next?.key ?? null,
            next.next?.dueAt ?? null,
            next.next ? null : next.unarmed,
          ],
        )
      ).rows[0]!.revision;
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
