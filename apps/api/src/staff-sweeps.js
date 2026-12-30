import pg from 'pg';
import { rolePool } from '@north-star/postgres-provider/composed-application-runtime';
import { registerConfirmationGrantSweep } from '../../../packages/postgres-provider/src/confirmation-grant-store.js';
import { registerDocumentEmailWork } from '../../../packages/postgres-provider/src/document-email.js';
import { registerTaskJournalSweep } from '../../../packages/postgres-provider/src/task-journal.js';
import { NO_MAIL_SERVICE } from '../../../packages/runtime/src/mail-sender.js';
import { assertExactLogin } from './staff-publisher.js';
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
export async function openStaffSweeps(publishingUrl, workflowWorkerUrl) {
    const pool = workflowWorkerUrl
        ? new pg.Pool({ connectionString: workflowWorkerUrl, max: 1 })
        : rolePool(publishingUrl, 'north_star_workflow_worker', 1);
    pool.on('error', () => undefined);
    try {
        await assertExactLogin(pool, 'north_star_workflow_worker');
    }
    catch (error) {
        await pool.end();
        throw error;
    }
    const grants = registerConfirmationGrantSweep(pool);
    const journals = registerTaskJournalSweep(pool);
    // SEND-MAIL-1: hands approved emails over; no mail service is set up.
    const emails = registerDocumentEmailWork(NO_MAIL_SERVICE)(pool);
    return {
        /** One bounded batch of each sweep, at most once a minute each. */
        async poll(report) {
            for (const [name, sweep] of [
                ['confirmationGrants', () => grants.poll()],
                ['taskJournals', () => journals.poll()],
                ['documentEmails', () => emails.poll()],
            ])
                try {
                    const swept = await sweep();
                    if (typeof swept === 'number' && swept > 0)
                        report('STAFF_SWEEP ' + JSON.stringify({ [name]: swept }) + '\n');
                }
                catch (error) {
                    report('STAFF_SWEEP_FAILED ' +
                        JSON.stringify({
                            sweep: name,
                            reason: error instanceof Error ? error.message : String(error),
                        }) +
                        '\n');
                }
        },
        close: () => pool.end(),
    };
}
/**
 * BATCH-249B: the sweeps, or none. A workflow worker login that cannot connect
 * (or is not exactly that role) is reported once as `STAFF_SWEEPS_UNAVAILABLE`
 * with the reason; the worker's activation pass runs on without the sweeps,
 * and the next worker start tries the login again.
 */
export async function openStaffSweepsOrNone(publishingUrl, workflowWorkerUrl, report, open = openStaffSweeps) {
    try {
        return await open(publishingUrl, workflowWorkerUrl);
    }
    catch (error) {
        report('STAFF_SWEEPS_UNAVAILABLE ' +
            JSON.stringify({
                reason: 'the retention sweeps of confirmation grants and Task journals do not run: the workflow worker login could not be opened (' +
                    (error instanceof Error ? error.message : String(error)) +
                    '); the activation worker runs on',
            }) +
            '\n');
        return { poll: async () => undefined, close: async () => undefined };
    }
}
