import pg from 'pg';
import { rolePool } from '@north-star/postgres-provider/composed-application-runtime';
import { registerConfirmationGrantSweep } from '../../../packages/postgres-provider/src/confirmation-grant-store.js';
import { registerDocumentEmailWork } from '../../../packages/postgres-provider/src/document-email.js';
import { endOutsideSessions } from '../../../packages/postgres-provider/src/outside-door.js';
import { makeOutsidePicture } from '../../../packages/postgres-provider/src/outside-pictures.js';
import { registerTaskJournalSweep } from '../../../packages/postgres-provider/src/task-journal.js';
import { NO_MAIL_SERVICE } from '../../../packages/runtime/src/mail-sender.js';
import { assertExactLogin } from './staff-publisher.js';

/** OUTSIDE-1: how often sessions of the login for people outside are looked at.
 * What stands open too long is so ended at most this much later. */
export const OUTSIDE_SESSIONS_EVERY_MILLISECONDS = 5_000;

/**
 * OUTSIDE-1: ends such sessions, on a connection and a clock of its own, for a
 * pass of the worker can take minutes. A look that fails is reported once until
 * one succeeds, and never stops the worker.
 */
export function watchOutsideSessions(
  pool: pg.Pool,
  report: (line: string) => void,
  every = OUTSIDE_SESSIONS_EVERY_MILLISECONDS,
) {
  let looking: Promise<void> | undefined;
  let failed = false;
  const look = async () => {
    try {
      const ended = await endOutsideSessions(pool);
      failed = false;
      if (ended > 0)
        report('STAFF_OUTSIDE_SESSIONS_ENDED ' + String(ended) + '\n');
    } catch (error) {
      if (!failed)
        report(
          'STAFF_OUTSIDE_SESSIONS_FAILED ' +
            JSON.stringify({
              reason: error instanceof Error ? error.message : String(error),
            }) +
            '\n',
        );
      failed = true;
    }
  };
  const timer = setInterval(() => {
    looking ??= look().finally(() => {
      looking = undefined;
    });
  }, every);
  return {
    async close() {
      clearInterval(timer);
      await looking;
    },
  };
}

/** OUTSIDE-1: how often the small copies of pictures are looked at. One look
 * takes away what nobody may see any more and makes one copy, which takes at
 * most forty seconds, so a copy nobody may see is gone within a minute. */
export const OUTSIDE_PICTURES_EVERY_MILLISECONDS = 5_000;

/**
 * OUTSIDE-1: makes those copies, one after the other, on a connection and a
 * clock of its own. A failure is reported once until one look succeeds; a
 * picture that cannot be made small is none.
 */
export function watchOutsidePictures(
  pool: pg.Pool,
  report: (line: string) => void,
  every = OUTSIDE_PICTURES_EVERY_MILLISECONDS,
  make: typeof makeOutsidePicture = makeOutsidePicture,
) {
  const stopped = new AbortController();
  let looking: Promise<void> | undefined;
  let failed = false;
  const look = async () => {
    try {
      while (!stopped.signal.aborted && (await make(pool, stopped.signal)));
      failed = false;
    } catch (error) {
      if (!failed && !stopped.signal.aborted)
        report(
          'STAFF_OUTSIDE_PICTURES_FAILED ' +
            JSON.stringify({
              reason: error instanceof Error ? error.message : String(error),
            }) +
            '\n',
        );
      failed = true;
    }
  };
  const timer = setInterval(() => {
    looking ??= look().finally(() => {
      looking = undefined;
    });
  }, every);
  return {
    async close() {
      clearInterval(timer);
      stopped.abort();
      await looking;
    },
  };
}

/**
 * TASKS-SURVIVE-3 (M4): the retention sweeps of a staff deployment. The staff
 * worker (`staff worker`, started by `staff services`) runs them beside its
 * activation pass, on the workflow worker login: confirmation grant rows a
 * day after they expire, Task journals that never started or whose first
 * step provably never committed. The staff ERP process gets no other login.
 * `STAFF_WORKFLOW_WORKER_DATABASE_URL` gives the login its own credential;
 * without it the role is derived from the publishing URL, as the worker's
 * other derived logins are. Each sweep is bounded and caught on its own: a
 * failing sweep is reported and never stalls the activation pass.
 */
export async function openStaffSweeps(
  publishingUrl: string,
  workflowWorkerUrl: string | undefined,
  report: (line: string) => void = () => undefined,
) {
  // One connection for the sweeps, one for the sessions from outside and one
  // for the small copies of pictures.
  const pool = workflowWorkerUrl
    ? new pg.Pool({ connectionString: workflowWorkerUrl, max: 3 })
    : rolePool(publishingUrl, 'north_star_workflow_worker', 3);
  pool.on('error', () => undefined);
  try {
    await assertExactLogin(pool, 'north_star_workflow_worker');
  } catch (error) {
    await pool.end();
    throw error;
  }
  const outside = watchOutsideSessions(pool, report);
  const pictures = watchOutsidePictures(pool, report);
  const grants = registerConfirmationGrantSweep(pool);
  const journals = registerTaskJournalSweep(pool);
  // SEND-MAIL-1: hands approved emails over; no mail service is set up.
  const emails = registerDocumentEmailWork(NO_MAIL_SERVICE)(pool);
  return {
    /** One bounded batch of each sweep, at most once a minute each. */
    async poll(report: (line: string) => void) {
      for (const [name, sweep] of [
        ['confirmationGrants', () => grants.poll()],
        ['taskJournals', () => journals.poll()],
        ['documentEmails', () => emails.poll()],
      ] as const)
        try {
          const swept = await sweep();
          if (typeof swept === 'number' && swept > 0)
            report('STAFF_SWEEP ' + JSON.stringify({ [name]: swept }) + '\n');
        } catch (error) {
          report(
            'STAFF_SWEEP_FAILED ' +
              JSON.stringify({
                sweep: name,
                reason: error instanceof Error ? error.message : String(error),
              }) +
              '\n',
          );
        }
    },
    async close() {
      await Promise.all([outside.close(), pictures.close()]);
      await pool.end();
    },
  };
}

/**
 * BATCH-249B: the sweeps, or none. A workflow worker login that cannot connect
 * (or is not exactly that role) is reported once as `STAFF_SWEEPS_UNAVAILABLE`
 * with the reason; the worker's activation pass runs on without the sweeps,
 * and the next worker start tries the login again.
 */
export async function openStaffSweepsOrNone(
  publishingUrl: string,
  workflowWorkerUrl: string | undefined,
  report: (line: string) => void,
  open: typeof openStaffSweeps = openStaffSweeps,
): Promise<
  Pick<Awaited<ReturnType<typeof openStaffSweeps>>, 'poll' | 'close'>
> {
  try {
    return await open(publishingUrl, workflowWorkerUrl, report);
  } catch (error) {
    report(
      'STAFF_SWEEPS_UNAVAILABLE ' +
        JSON.stringify({
          reason:
            'the retention sweeps of confirmation grants and Task journals do not run, long sessions from outside are not ended, and no small copies of pictures for outside are made or taken away: the workflow worker login could not be opened (' +
            (error instanceof Error ? error.message : String(error)) +
            '); the activation worker runs on',
        }) +
        '\n',
    );
    return { poll: async () => undefined, close: async () => undefined };
  }
}
