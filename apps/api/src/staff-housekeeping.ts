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
 * company realm only. `STAFF_WORKER_HOUSEKEEPING` names each piece the staff
 * worker runs; absent or empty, none runs and no connection is opened.
 * - `bookings`: a hold past its deadline and a booking past its end are ended.
 *   The first pass only prints how many wait. If any do, nothing is ended
 *   until the deployment also names `bookingBacklog`.
 * - `discussionNotices`: mentions and replies reach the person's inbox.
 * - `reversals`: a journal a person posted with a reverse-on date gets its
 *   exact mirror on that day, once (REVERSE-1). It posts to the books.
 * An unknown or repeated name stops the worker at start.
 */
export const STAFF_HOUSEKEEPING = [
  'bookings',
  'bookingBacklog',
  'discussionNotices',
  'reversals',
] as const;
export type StaffHousekeepingName = (typeof STAFF_HOUSEKEEPING)[number];

export function staffHousekeeping(
  value: string | undefined,
): readonly StaffHousekeepingName[] {
  if (value === undefined || value.trim() === '') return [];
  const names = value.split(',').map((name) => name.trim());
  if (
    new Set(names).size !== names.length ||
    !names.every((name) => STAFF_HOUSEKEEPING.some((known) => known === name))
  )
    throw new Error(
      'STAFF_WORKER_HOUSEKEEPING lists an unknown or repeated name; it takes ' +
        STAFF_HOUSEKEEPING.join(', '),
    );
  if (names.includes('bookingBacklog') && !names.includes('bookings'))
    throw new Error(
      'STAFF_WORKER_HOUSEKEEPING names bookingBacklog without bookings',
    );
  return names as StaffHousekeepingName[];
}

const NOTICES_PER_PASS = 50;
const DIARIES_PER_CALL = 16;
const CALLS_PER_PASS = 20;

type Report = (line: string) => void;
const say = (report: Report, event: string, facts: object) =>
  report(event + ' ' + JSON.stringify(facts) + '\n');

/** One pass of each piece; each stops between two items once `stopped`. */
function pieces(
  pool: pg.Pool,
  scope: WorkflowScope,
  names: readonly StaffHousekeepingName[],
  report: Report,
  stopped: () => boolean,
) {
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
        bookings =
          waiting === 0 || names.includes('bookingBacklog') ? 'runs' : 'waits';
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
      let posted = 0;
      for (const outcome of await postDueReversals(pool, scope))
        if (outcome.state === 'posted') posted++;
        else if (outcome.state === 'held') report(heldReversalLine(outcome));
        else if (outcome.state === 'deferred')
          report(deferredReversalLine(outcome));
      return posted;
    },
  };
  return (Object.keys(work) as (keyof typeof work)[])
    .filter((name) => names.includes(name))
    .map((name) => ({ name, run: work[name] }));
}

/**
 * Each piece runs on its own: a refused, failing or slow one is reported and
 * leaves the others, and the worker never waits for any of them. `start`
 * returns at once; a pass that is still running is not started again. Every
 * statement has a time limit, so a lock cannot hold a pass for ever.
 */
export function openStaffHousekeeping(
  names: readonly StaffHousekeepingName[],
  realm: Pick<StaffRealm, 'tenantId' | 'environmentId'>,
  publishingUrl: string,
  workflowWorkerUrl: string | undefined,
  report: Report,
  detail: (error: unknown) => unknown,
  everyMilliseconds = 60_000,
) {
  // A login of its own, or the role derived from the publishing login, as the
  // clean-ups do (staff-sweeps.ts).
  let connectionString = workflowWorkerUrl;
  if (!connectionString) {
    const derived = new URL(publishingUrl);
    derived.username = 'north_star_workflow_worker';
    derived.password = '';
    connectionString = derived.href;
  }
  const pool = survivePoolClientErrors(
    new pg.Pool({
      connectionString,
      max: 1,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 10_000,
      lock_timeout: 3_000,
    }),
  );
  let stopping = false;
  let checked = false;
  let next = 0;
  let running: Promise<void> | undefined;
  const all = pieces(
    pool,
    { tenant_id: realm.tenantId, environment_id: realm.environmentId },
    names,
    report,
    () => stopping,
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
      stopping = true;
      await running;
      await pool.end();
    },
  };
}
