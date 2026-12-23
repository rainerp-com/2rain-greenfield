import pg from 'pg';
import { survivePoolClientErrors } from '@north-star/postgres-provider/pool-client-errors';
import { discussionInboxPort } from '@north-star/postgres-provider/personal-inbox';
import {
  deferredReversalLine,
  heldReversalLine,
  postDueReversals,
} from '@north-star/postgres-provider/ledger-scheduled-reversals';
import {
  withWorkflowTransaction,
  type WorkflowScope,
} from '../../../packages/postgres-provider/src/workflow-consumer.js';
import { reconcileNextDiscussionNotice } from '../../../packages/runtime/src/discussion-inbox.js';
import { assertExactLogin } from './staff-publisher.js';
import type { StaffRealm } from './staff-protocol.js';

/**
 * SIGNIN-CARE-1: housekeeping without a press, for this deployment's own
 * company realm only. `STAFF_WORKER_HOUSEKEEPING` names each job the staff
 * worker runs and the owner's ruling that opened it, as
 * `reversals@2026-12-23/9` (the date and the number of the answer); absent or
 * empty, none runs and no connection is opened.
 * - `bookings` (answer 8): a hold past its deadline and a booking past its end
 *   are ended. The first pass only prints how many wait. If any do, nothing is
 *   ended until the deployment also names `bookingBacklog` (without a ruling:
 *   it only accepts the number printed).
 * - `discussionNotices` (answer 8): mentions and replies reach the inbox.
 * - `reversals` (answer 9): a journal a person posted with a reverse-on date
 *   gets its exact mirror on that day, once (REVERSE-1). It posts to the books.
 * An unknown or repeated name stops the worker at start. A known job without
 * its ruling is refused by itself: it does not start, and all else runs.
 */
const ANSWERS = { bookings: 8, discussionNotices: 8, reversals: 9 } as const;
export type StaffHousekeepingJob = keyof typeof ANSWERS;
const BACKLOG = 'bookingBacklog';

export interface StaffHousekeeping {
  readonly jobs: readonly {
    readonly job: StaffHousekeepingJob;
    readonly rulingDate: string;
    readonly answer: number;
  }[];
  readonly acceptsBacklog: boolean;
  readonly refused: readonly {
    readonly work: StaffHousekeepingJob;
    readonly reason: string;
  }[];
}

const isDay = (value: string) => {
  const day = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(value);
};

export function staffHousekeeping(
  value: string | undefined,
): StaffHousekeeping {
  const entries =
    value === undefined || value.trim() === ''
      ? []
      : value.split(',').map((entry) => entry.trim());
  const names = entries.map((entry) => entry.split('@')[0]!);
  if (
    new Set(names).size !== names.length ||
    !names.every((name) => Object.hasOwn(ANSWERS, name) || name === BACKLOG) ||
    entries.some((entry) => entry.startsWith(BACKLOG + '@'))
  )
    throw new Error(
      'STAFF_WORKER_HOUSEKEEPING lists an unknown or repeated name; it takes ' +
        Object.entries(ANSWERS)
          .map(([job, answer]) => `${job}@<date>/${String(answer)}`)
          .join(', ') +
        ' and ' +
        BACKLOG,
    );
  if (names.includes(BACKLOG) && !names.includes('bookings'))
    throw new Error(
      'STAFF_WORKER_HOUSEKEEPING names bookingBacklog without bookings',
    );
  const jobs: StaffHousekeeping['jobs'][number][] = [];
  const refused: StaffHousekeeping['refused'][number][] = [];
  for (const [index, name] of names.entries()) {
    if (name === BACKLOG) continue;
    const job = name as StaffHousekeepingJob;
    const ruling = /^[^@]+@(\d{4}-\d{2}-\d{2})\/(\d{1,3})$/u.exec(
      entries[index]!,
    );
    if (ruling && isDay(ruling[1]!) && Number(ruling[2]) === ANSWERS[job])
      jobs.push({ job, rulingDate: ruling[1]!, answer: ANSWERS[job] });
    else
      refused.push({
        work: job,
        reason: `it does not name the owner's ruling that opens it; write ${job}@<date of the ruling>/${String(ANSWERS[job])}`,
      });
  }
  return { jobs, acceptsBacklog: names.includes(BACKLOG), refused };
}

const NOTICES_PER_PASS = 50;
const DIARIES_PER_CALL = 16;
const CALLS_PER_PASS = 20;
const REVERSALS_PER_PASS = 100;

type Report = (line: string) => void;
const say = (report: Report, event: string, facts: object) =>
  report(event + ' ' + JSON.stringify(facts) + '\n');

/** One pass of each piece; each stops between two items once `stopped`. */
function pieces(
  pool: pg.Pool,
  scope: WorkflowScope,
  asked: StaffHousekeeping,
  report: Report,
  stopped: () => boolean,
) {
  let counted = false;
  const overdue = () => readOnly<object>(pool, scope, OVERDUE);
  let bookings: 'uncounted' | 'waits' | 'runs' = 'uncounted';
  const number = (sql: string, values: unknown[] = []) =>
    withWorkflowTransaction(pool, scope, async (client) =>
      Number((await client.query<{ n: string }>(sql, values)).rows[0]!.n),
    );
  const work = {
    async bookings() {
      if (bookings === 'uncounted') {
        const waiting = await number(
          'SELECT platform.booking_due_count()::text AS n',
        );
        bookings = waiting === 0 || asked.acceptsBacklog ? 'runs' : 'waits';
        say(report, 'STAFF_HOUSEKEEPING_BOOKINGS_WAITING', {
          waiting,
          next:
            bookings === 'runs'
              ? 'ended from the next pass on'
              : 'none is ended; to end them, name bookingBacklog in STAFF_WORKER_HOUSEKEEPING too and start the worker again',
        });
        return 0;
      }
      if (bookings === 'waits') return 0;
      let ended = 0;
      for (let call = 0; call < CALLS_PER_PASS && !stopped(); call++) {
        const diaries = await number(
          'SELECT platform.booking_sweep_environment($1)::text AS n',
          [DIARIES_PER_CALL],
        );
        ended += diaries;
        if (diaries < DIARIES_PER_CALL) break;
      }
      return ended;
    },
    async discussionNotices() {
      const port = discussionInboxPort(pool, scope);
      let done = 0;
      let more = true;
      while (more && done < NOTICES_PER_PASS && !stopped()) {
        await reconcileNextDiscussionNotice({
          ...port,
          async claimOne(channel) {
            const claim = await port.claimOne(channel);
            more = claim !== null;
            return claim;
          },
        });
        if (more) done++;
      }
      return done;
    },
    async reversals() {
      if (!counted) {
        // Never a pile unseen: the number and the total stand in the log
        // before the first of them is posted.
        say(report, 'STAFF_HOUSEKEEPING_REVERSALS_OVERDUE', await overdue());
        counted = true;
      }
      let posted = 0;
      for (let n = 0; n < REVERSALS_PER_PASS && !stopped(); n++) {
        const [outcome] = await postDueReversals(pool, scope, 1);
        if (!outcome) break;
        if (outcome.state === 'posted') posted++;
        else if (outcome.state === 'held') report(heldReversalLine(outcome));
        else if (outcome.state === 'deferred')
          report(deferredReversalLine(outcome));
        if (!outcome.originalEntryId) break;
      }
      return posted;
    },
  };
  return asked.jobs.map(({ job, rulingDate, answer }) => ({
    name: job,
    async run() {
      // Written first: pages say what runs here from this row. Bookings that
      // are only counted are not open.
      if (job === 'bookings' && bookings !== 'runs') return work[job]();
      await withWorkflowTransaction(pool, scope, (client) =>
        client.query('SELECT platform.staff_housekeeping_ran($1,$2,$3)', [
          job,
          rulingDate,
          answer,
        ]),
      );
      return work[job]();
    },
  }));
}

/** The worker's login: its own, or the role derived from the publishing login,
 * as the clean-ups do (staff-sweeps.ts). Every statement has a time limit. */
function workerPool(
  publishingUrl: () => string,
  workflowWorkerUrl: string | undefined,
) {
  let connectionString = workflowWorkerUrl;
  if (!connectionString) {
    const derived = new URL(publishingUrl());
    derived.username = 'north_star_workflow_worker';
    derived.password = '';
    connectionString = derived.href;
  }
  return survivePoolClientErrors(
    new pg.Pool({
      connectionString,
      max: 1,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 10_000,
      lock_timeout: 3_000,
    }),
  );
}

const readOnly = async <T>(
  pool: pg.Pool,
  scope: WorkflowScope,
  sql: string,
): Promise<T> =>
  withWorkflowTransaction(pool, scope, async (client) => {
    await client.query('SET TRANSACTION READ ONLY');
    return (await client.query<{ answer: T }>(sql)).rows[0]!.answer;
  });
const OVERDUE = 'SELECT platform.ledger_reversals_overdue_total() AS answer';

/**
 * `staff housekeeping`: what each job would find, before it is opened. It
 * reads in a read-only transaction and changes nothing.
 */
export async function reportStaffHousekeeping(
  realm: Pick<StaffRealm, 'tenantId' | 'environmentId'>,
  publishingUrl: () => string,
  workflowWorkerUrl: string | undefined,
) {
  const pool = workerPool(publishingUrl, workflowWorkerUrl);
  const scope = {
    tenant_id: realm.tenantId,
    environment_id: realm.environmentId,
  };
  try {
    await assertExactLogin(pool, 'north_star_workflow_worker');
    return {
      reversals: await readOnly<object>(pool, scope, OVERDUE),
      bookings: {
        waiting: await readOnly<number>(
          pool,
          scope,
          'SELECT platform.booking_due_count()::int AS answer',
        ),
      },
    };
  } finally {
    await pool.end();
  }
}

/**
 * Each piece runs on its own: a refused, failing or slow one is reported and
 * leaves the others, and the worker never waits for any of them. `start`
 * returns at once; a pass that is still running is not started again. Every
 * statement has a time limit, so a lock cannot hold a pass for ever.
 */
export function openStaffHousekeeping(
  asked: StaffHousekeeping,
  realm: Pick<StaffRealm, 'tenantId' | 'environmentId'>,
  publishingUrl: string,
  workflowWorkerUrl: string | undefined,
  report: Report,
  detail: (error: unknown) => unknown,
  everyMilliseconds = 60_000,
) {
  const pool = workerPool(() => publishingUrl, workflowWorkerUrl);
  let stopping = false;
  let checked = false;
  let next = 0;
  let running: Promise<void> | undefined;
  const all = pieces(
    pool,
    { tenant_id: realm.tenantId, environment_id: realm.environmentId },
    asked,
    report,
    () => stopping,
  );
  say(
    report,
    'STAFF_HOUSEKEEPING_OPEN',
    Object.fromEntries(
      asked.jobs.map(({ job, rulingDate, answer }) => [
        job,
        `ruling of ${rulingDate}, answer ${String(answer)}`,
      ]),
    ),
  );
  const pass = async () => {
    for (const { name, run } of all) {
      if (stopping) return;
      try {
        if (!checked) {
          await assertExactLogin(pool, 'north_star_workflow_worker');
          checked = true;
        }
        const done = await run();
        if (done > 0) say(report, 'STAFF_HOUSEKEEPING', { [name]: done });
      } catch (error) {
        say(report, 'STAFF_HOUSEKEEPING_FAILED', {
          work: name,
          reason: detail(error),
        });
      }
    }
  };
  return {
    start(): void {
      if (running || stopping || Date.now() < next) return;
      next = Date.now() + everyMilliseconds;
      running = pass().finally(() => {
        running = undefined;
      });
    },
    /** Resolves when no pass is running. */
    idle: () => running ?? Promise.resolve(),
    async close() {
      if (stopping) return;
      stopping = true;
      await running;
      await pool.end();
    },
  };
}
