/**
 * START-1: the clocks of a company as a person looks after them: what there is
 * (`workflow_standing`), setting one, pausing, going on, ending, "Start now", and
 * whose a workflow is. A clock is a row of the shared schedule store and is made
 * and ended by the store's own calls; who may, the database asks (`workflow_clock`).
 *
 * A clock belongs to who set it last: setting one ends the one before it and
 * begins a new one, in one transaction, so there is never none and never two.
 */
import type { Pool, PoolClient } from 'pg';

import {
  calendarRecurrencePreview,
  type CalendarRecurrenceRule,
} from '../../canonical-model/src/calendar-recurrence.js';
import { zoneOffsetSeconds } from '../../canonical-model/src/date-time-field.js';
import {
  CLOCK_STARTS_WORKFLOW,
  type ClockOverlap,
  type ClockPayload,
} from '../../canonical-model/src/clock-start.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  scheduleNextFrom,
  type ScheduleCalendarVersion,
} from '../../runtime/src/schedule-work.js';
import { calendarDays } from './daily-items.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { companyCalendar, PostgresSchedules } from './schedules.js';
import { workflowRoles } from './workflow-roles.js';

/** "Leave it out": one that comes later than this is not started. */
export const CLOCK_LATE_MINUTES = 60;

export interface ClockStanding {
  readonly workflowId: string;
  /** A clock may start it. */
  readonly byClock: boolean;
  /** The type of the records it starts a run for. */
  readonly eachType: string | null;
  readonly ownerId: string | null;
  readonly ownerName: string | null;
  readonly clock: {
    readonly clockId: string;
    readonly ownerId: string;
    readonly ownerName: string | null;
    readonly state: 'active' | 'paused' | 'suspended';
    readonly why: string | null;
    readonly rule: unknown;
    readonly overlap: ClockOverlap;
    readonly leavesOut: boolean;
    readonly nextAt: string | null;
  } | null;
  /** What became of the last time, a press of "Start now" with it. */
  readonly last: {
    readonly day: string;
    readonly at: string;
    readonly state: string;
    readonly why: string | null;
    readonly late: boolean;
    readonly started: number;
    readonly waiting: number;
    readonly dropped: number;
  } | null;
  /** How many of its runs by the clock wait for somebody's yes. */
  readonly asking: number;
  /** It asks for a yes that nobody here could give but the person who looks:
   * and if it were their clock, not they either. */
  readonly onlyThey: boolean;
  readonly maySet: boolean;
  /** Whom this person may give it to; null: they may give it to nobody. */
  readonly mayOwn:
    readonly { readonly id: string; readonly name: string }[] | null;
  /** MAIL-2: an email may start it, and at which mailbox it does; the start is
   * `clock`, without a time. */
  readonly byMail: boolean;
  /** BILL-IN-1: a file that somebody hands in may start it. */
  readonly byFile: boolean;
  /** What the emails, or the files, did that start it. */
  readonly mail: {
    readonly of: 'mail' | 'file';
    /** Null: a mailbox this person does not read, which is not named to them. */
    readonly address: string | null;
    readonly lastAt: string | null;
    /** Of the last seven days. */
    readonly started: number;
    readonly waiting: number;
    readonly failed: number;
  } | null;
  /** How many files of the last seven days started nothing, by the reason; also
   * those of a start that ended or was replaced before their turn. Of mail none
   * is told here. */
  readonly filesLost: Readonly<Partial<Record<FileLost, number>>>;
  /** The mailboxes this person reads. */
  readonly mailboxes: readonly {
    readonly id: string;
    readonly address: string;
  }[];
}

/** Why a file that was handed in started nothing. */
export type FileLost = 'paused' | 'ended' | 'gone' | 'otherVersion';

/** `changed`: somebody was there first. */
export type ClockAnswer = 'done' | 'changed' | 'notAllowed' | 'noCalendar';

interface Row {
  readonly workflow_id: string;
  readonly by_clock: boolean;
  readonly each_type: string | null;
  readonly owner_id: string | null;
  readonly owner_name: string | null;
  readonly clock_id: string | null;
  readonly clock_owner: string;
  readonly clock_owner_name: string | null;
  readonly state: 'active' | 'paused' | 'suspended';
  readonly suspended_reason: string | null;
  readonly recurrence: unknown;
  readonly overlap: ClockOverlap;
  readonly leaves_out: boolean;
  readonly next_due_at: Date | null;
  readonly last_day: string | null;
  readonly last_due_at: Date;
  readonly last_state: string;
  readonly last_reason: string | null;
  readonly last_late: boolean | null;
  readonly started: number;
  readonly waiting: number;
  readonly dropped: number;
  readonly asking: number;
  readonly only_they: boolean;
  readonly may_set: boolean;
  readonly may_own:
    readonly { readonly id: string; readonly name: string }[] | null;
  readonly by_mail: boolean;
  readonly mailbox: string | null;
  readonly mailbox_read: boolean;
  readonly mailboxes:
    readonly { readonly id: string; readonly address: string }[] | null;
  readonly mail_last_at: Date | null;
  readonly mail_started: number;
  readonly mail_waiting: number;
  readonly mail_failed: number;
  readonly by_file: boolean;
  readonly at_files: boolean;
  readonly files_lost: Readonly<Partial<Record<FileLost, number>>>;
}

/** The company's own zone at a moment, and its day and time there. */
function wallIn(calendar: readonly ScheduleCalendarVersion[], at: Date) {
  const zone = calendar.findLast(
    ({ effectiveFrom }) =>
      effectiveFrom === null || Date.parse(effectiveFrom) <= at.getTime(),
  )?.timeZone;
  if (!zone) return null;
  const wall = new Date(
    at.getTime() + zoneOffsetSeconds(zone, at.getTime()) * 1_000,
  ).toISOString();
  return { zone, day: wall.slice(0, 10), time: wall.slice(11, 16) };
}

const ANSWERS: Readonly<Record<string, ClockAnswer>> = {
  'schedule.notActive': 'changed',
  'schedule.conflict': 'changed',
  'schedule.unavailable': 'notAllowed',
  // The live version no longer says that a clock may start it.
  'schedule.startRefused': 'changed',
};
const answerOf = (error: unknown): ClockAnswer => {
  const { code, message } = error as { code?: string; message?: string };
  const known =
    // Another clock for the same workflow, or this very press, was first.
    code === '23505' ? 'changed' : ANSWERS[message ?? ''];
  if (!known) throw error;
  return known;
};

export function createWorkflowClocks(pool: Pool) {
  const schedules = new PostgresSchedules(pool, calendarDays, [
    CLOCK_STARTS_WORKFLOW,
  ]);
  const as = <T>(
    view: RequestRuntimeView,
    work: (client: PoolClient) => Promise<T>,
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      work,
      'read committed',
    );
  const now = async (client: PoolClient): Promise<Date> =>
    (await client.query<{ at: Date }>('SELECT transaction_timestamp() AS at'))
      .rows[0]!.at;
  const create = (
    client: PoolClient,
    clock: {
      readonly company: string;
      readonly clockId: string;
      readonly rule: unknown;
      readonly payload: ClockPayload;
      readonly key: string;
      readonly dueAt: Date;
      readonly leavesOut: boolean;
    },
  ) =>
    client.query(
      "SELECT platform.schedule_create($1, $2, $3, $4, $5, $6::date, $7, NULL, 'latestOnly', $8::integer * interval '1 minute', 1)",
      [
        clock.company,
        clock.clockId,
        CLOCK_STARTS_WORKFLOW,
        JSON.stringify(clock.rule),
        JSON.stringify(clock.payload),
        clock.key,
        clock.dueAt,
        clock.leavesOut ? CLOCK_LATE_MINUTES : null,
      ],
    );

  return Object.freeze({
    /** PROGRAMS-ROLE-1: the role of each that a record starts. */
    roles: workflowRoles(pool),

    async standing(
      view: RequestRuntimeView,
      company: string,
    ): Promise<readonly ClockStanding[]> {
      const rows = await as(
        view,
        async (client) =>
          (
            await client.query<Row>(
              'SELECT *, last_day::text AS last_day FROM platform.workflow_standing($1)',
              [company],
            )
          ).rows,
      );
      return rows.map((row) => ({
        workflowId: row.workflow_id,
        byClock: row.by_clock,
        eachType: row.each_type,
        ownerId: row.owner_id,
        ownerName: row.owner_name,
        clock: row.clock_id
          ? {
              clockId: row.clock_id,
              ownerId: row.clock_owner,
              ownerName: row.clock_owner_name,
              state: row.state,
              why: row.suspended_reason,
              rule: row.recurrence,
              overlap: row.overlap,
              leavesOut: row.leaves_out,
              nextAt:
                row.state === 'active'
                  ? (row.next_due_at?.toISOString() ?? null)
                  : null,
            }
          : null,
        last: row.last_day
          ? {
              day: row.last_day,
              at: row.last_due_at.toISOString(),
              state: row.last_state,
              why: row.last_reason,
              late: row.last_late === true,
              started: row.started,
              waiting: row.waiting,
              dropped: row.dropped,
            }
          : null,
        asking: row.asking,
        onlyThey: row.only_they,
        maySet: row.may_set,
        mayOwn: row.may_own,
        byMail: row.by_mail,
        byFile: row.by_file,
        // A start without a rule is one at a mailbox, or by a file.
        mail:
          row.clock_id && Object.keys(row.recurrence ?? {}).length === 0
            ? {
                of: row.at_files ? 'file' : 'mail',
                address: row.mailbox,
                lastAt: row.mail_last_at?.toISOString() ?? null,
                started: row.mail_started,
                waiting: row.mail_waiting,
                failed: row.mail_failed,
              }
            : null,
        filesLost: row.files_lost,
        mailboxes: row.mailboxes ?? [],
      }));
    },

    /** Today in the company, and how a moment reads there; null: it has no time
     * zone yet. */
    async today(view: RequestRuntimeView, company: string) {
      return as(view, async (client) => {
        const calendar = await companyCalendar(client, company);
        const at = await now(client);
        const wall = wallIn(calendar, at);
        return (
          wall && {
            ...wall,
            /** What the clocks of the company show at a moment. */
            timeAt: (moment: string) =>
              wallIn(calendar, new Date(moment))?.time ?? null,
            next: (rule: CalendarRecurrenceRule) =>
              calendarRecurrencePreview(rule, calendar, at.toISOString()),
          }
        );
      });
    },

    /** Whether a form with this key did its work: its clock or its start stands
     * under the form's own key. */
    async did(
      view: RequestRuntimeView,
      company: string,
      key: string,
    ): Promise<boolean> {
      const found = await schedules.list(
        trustedContextForRequestRuntimeView(view),
        company,
      );
      return found.some(({ scheduleId }) => scheduleId === key);
    },

    /** `instead`: the clock that was shown, which this one takes the place of. */
    async set(
      view: RequestRuntimeView,
      company: string,
      clock: {
        readonly key: string;
        readonly workflowId: string;
        readonly rule: CalendarRecurrenceRule;
        readonly overlap: ClockOverlap;
        readonly leavesOut: boolean;
        readonly instead: string | null;
      },
    ): Promise<ClockAnswer> {
      try {
        return await as(view, async (client) => {
          const calendar = await companyCalendar(client, company);
          const next = scheduleNextFrom(
            calendarDays(clock.rule, calendar, null, await now(client)),
          );
          if (!next.next) return next.unarmed ? 'noCalendar' : 'changed';
          if (clock.instead)
            await client.query('SELECT platform.schedule_end($1, $2)', [
              company,
              clock.instead,
            ]);
          await create(client, {
            company,
            clockId: clock.key,
            rule: clock.rule,
            payload: {
              starts: { kind: 'workflow', id: clock.workflowId },
              overlap: clock.overlap,
            },
            key: next.next.key,
            dueAt: next.next.dueAt,
            leavesOut: clock.leavesOut,
          });
          return 'done';
        });
      } catch (error) {
        return answerOf(error);
      }
    },

    /** One start, once for each press: a schedule of one day under the key of
     * the press, which the same worker takes up. */
    async startNow(
      view: RequestRuntimeView,
      company: string,
      {
        key,
        workflowId,
      }: { readonly key: string; readonly workflowId: string },
    ): Promise<ClockAnswer> {
      try {
        return await as(view, async (client) => {
          const at = await now(client);
          const wall = wallIn(await companyCalendar(client, company), at);
          if (!wall) return 'noCalendar';
          await create(client, {
            company,
            clockId: key,
            rule: {
              pattern: {
                kind: 'weekly',
                weekdays: [1, 2, 3, 4, 5, 6, 7],
                everyWeeks: 1,
              },
              at: wall.time,
              start: wall.day,
              end: { count: 1 },
            },
            payload: {
              starts: { kind: 'workflow', id: workflowId },
              overlap: 'beside',
              press: true,
            },
            key: wall.day,
            dueAt: new Date(at.getTime() + 1_000),
            leavesOut: false,
          });
          return 'done';
        });
      } catch (error) {
        return answerOf(error);
      }
    },

    /** MAIL-2: at which mailbox a workflow begins, for the person who says it;
     * without a mailbox their own goes on. */
    async atMailbox(
      view: RequestRuntimeView,
      company: string,
      start: {
        readonly key: string;
        readonly workflowId: string;
        readonly mailbox: string | null;
        readonly instead: string | null;
      },
    ): Promise<ClockAnswer> {
      try {
        await as(view, (client) =>
          client.query('SELECT platform.mail_start_put($1, $2, $3, $4, $5)', [
            company,
            start.workflowId,
            start.key,
            start.mailbox,
            start.instead,
          ]),
        );
        return 'done';
      } catch (error) {
        return answerOf(error);
      }
    },

    /** BILL-IN-1: from now on a handed-in file starts it, for the person who says
     * so; `goesOn`: their own, which was paused. */
    async byFiles(
      view: RequestRuntimeView,
      company: string,
      start: {
        readonly key: string;
        readonly workflowId: string;
        readonly instead: string | null;
        readonly goesOn: boolean;
      },
    ): Promise<ClockAnswer> {
      try {
        await as(view, (client) =>
          client.query('SELECT platform.file_start_put($1, $2, $3, $4, $5)', [
            company,
            start.workflowId,
            start.key,
            start.instead,
            start.goesOn,
          ]),
        );
        return 'done';
      } catch (error) {
        return answerOf(error);
      }
    },

    async hold(
      view: RequestRuntimeView,
      company: string,
      clockId: string,
      what: 'pause' | 'goOn' | 'end',
    ): Promise<ClockAnswer> {
      const person = trustedContextForRequestRuntimeView(view);
      try {
        await (what === 'pause'
          ? schedules.pause(person, company, clockId)
          : what === 'end'
            ? schedules.end(person, company, clockId)
            : schedules.resume(person, company, clockId));
        return 'done';
      } catch (error) {
        return answerOf(error);
      }
    },

    own: (
      view: RequestRuntimeView,
      company: string,
      workflowId: string,
      person: string,
    ): Promise<boolean> =>
      as(
        view,
        async (client) =>
          (
            await client.query<{ owned: boolean }>(
              'SELECT platform.workflow_own($1, $2, $3) AS owned',
              [company, workflowId, person],
            )
          ).rows[0]!.owned,
      ),
  });
}
export type WorkflowClocks = ReturnType<typeof createWorkflowClocks>;
