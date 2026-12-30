import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { callTrustedDefiner, staffSessionHandleParameter, withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
/** A refusal of the journal itself (size, the per-person cap, the database). */
export class TaskJournalRefusal extends Error {
    reason;
    name = 'TaskJournalRefusal';
    constructor(reason) {
        super(`task journal ${reason}`);
        this.reason = reason;
    }
}
function refusal(error) {
    const message = error instanceof Error ? error.message : '';
    return new TaskJournalRefusal(message === 'taskJournal.tooLarge'
        ? 'tooLarge'
        : message === 'taskJournal.limit'
            ? 'limit'
            : message === 'taskJournal.started'
                ? 'started'
                : message === 'taskJournal.running'
                    ? 'running'
                    : message === 'taskJournal.refused'
                        ? 'refused'
                        : 'unavailable');
}
export function journalStatus(row) {
    return {
        journalId: row.journal_id,
        actionId: row.action_id,
        label: row.task_label,
        starterName: row.starter_name,
        startedByMe: row.started_by_me,
        startedAt: new Date(row.started_at),
        releaseId: row.release_id,
        fence: Number(row.fence),
        runLabels: row.run_labels,
        nextRun: row.next_run,
        runCount: row.run_count,
        uncertain: row.uncertain,
        started: row.started,
        running: row.running,
        refusedReason: typeof row.refused_reason === 'string' ? row.refused_reason : null,
    };
}
export function createTaskJournal(pool) {
    /**
     * BATCH-249D: the record's unfinished Tasks as the statement that finished
     * a Task returned them, for the rest of that one request (its page).
     */
    const answered = new WeakMap();
    const write = async (view, sql, parameters) => {
        const context = trustedContextForRequestRuntimeView(view);
        try {
            return await withTrustedRequestTransaction(pool, context, async (client) => (await client.query(sql, parameters(context))).rows[0]
                ?.value);
        }
        catch (error) {
            throw refusal(error);
        }
    };
    const handle = (view) => staffSessionHandleParameter(trustedContextForRequestRuntimeView(view));
    return Object.freeze({
        /**
         * BATCH-249D: one boundary, one statement (`task_journal_write`), outside
         * any transaction of its own: the function checks the login and the
         * person itself. Returns the next run's input as stored (null at the end).
         */
        async write(view, token, boundary) {
            const { opening, done, next, finish } = boundary;
            if (opening && next?.run !== 0)
                throw new TaskJournalRefusal('refused');
            let row;
            try {
                row = await callTrustedDefiner(pool, trustedContextForRequestRuntimeView(view), 'SELECT platform.task_journal_write($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9::jsonb,$10,$11::jsonb,$12,$13::uuid) AS value', [
                    token,
                    opening
                        ? JSON.stringify({
                            releaseId: view.release.releaseId,
                            fence: view.pointer.fence,
                            surfaceId: opening.surfaceId,
                            actionId: opening.actionId,
                            recordId: opening.recordId,
                            label: opening.label,
                            runLabels: opening.runLabels,
                            frame: opening.frame,
                        })
                        : null,
                    done?.run ?? null,
                    done && done.produced !== null
                        ? JSON.stringify(done.produced)
                        : null,
                    finish ? null : (next?.run ?? null),
                    finish || !next ? null : JSON.stringify(next.input),
                    finish === true,
                    finish || !next ? null : next.attempt,
                ]);
            }
            catch (error) {
                throw refusal(error);
            }
            const stored = row?.value ?? null;
            if (finish) {
                const end = stored;
                if (typeof end?.recordId === 'string' && Array.isArray(end.journals))
                    answered.set(view, {
                        recordId: end.recordId,
                        rows: end.journals.map(journalStatus),
                    });
                return null;
            }
            if (next && stored === null)
                throw new TaskJournalRefusal('refused');
            return stored;
        },
        async claim(view, token) {
            const context = trustedContextForRequestRuntimeView(view);
            try {
                // Read-write on purpose (TASKS-SURVIVE-3, B3): a staff journal's
                // owner check verifies the live session, which publishes a database
                // clock observation (setval); a request's read-only snapshot refuses
                // it.
                return await withTrustedRequestTransaction(pool, context, async (client) => (await client.query('SELECT platform.task_journal_claim($1,$2) AS value', [token, handle(view)])).rows[0]?.value ?? null);
            }
            catch (error) {
                throw refusal(error);
            }
        },
        async committed(view, token, key) {
            const context = trustedContextForRequestRuntimeView(view);
            try {
                return await withTrustedRequestTransaction(pool, context, async (client) => (await client.query('SELECT platform.task_journal_committed($1,$2,$3) AS value', [
                    token,
                    staffSessionHandleParameter(context),
                    key,
                ])).rows[0]?.value ?? null);
            }
            catch (error) {
                throw refusal(error);
            }
        },
        /**
         * BATCH-249E: the door of the step `attempt` wrote refused it. The
         * database records it only when the refusal is certain (that attempt is
         * the last writer, the step's door writes its receipt with its business
         * write, and no receipt under its key exists); false otherwise, and the
         * journal stays unknown.
         */
        async refused(view, token, run, attempt, reason) {
            return ((await write(view, 'SELECT platform.task_journal_refused($1,$2,$3,$4::uuid,$5) AS value', (context) => [
                token,
                staffSessionHandleParameter(context),
                run,
                attempt,
                reason,
            ])) === true);
        },
        async close(view, token) {
            await write(view, 'SELECT platform.task_journal_close($1,$2) AS value', (context) => [token, staffSessionHandleParameter(context)]);
        },
        /**
         * TASKS-SURVIVE-3 (M3): the starter, or a person the caller found may
         * edit the record, dismisses an unfinished Task. Null when there is no
         * such unfinished journal or the person may not dismiss it. Throws a
         * `TaskJournalRefusal('running')` while the Task may still be running.
         * BATCH-249F: `refusedOnly` (the starter's restart) dismisses only a
         * journal the database holds refused at that moment; null otherwise.
         */
        async dismiss(view, journalId, mayEdit, dismisserName, refusedOnly = false) {
            return ((await write(view, 'SELECT platform.task_journal_dismiss($1,$2,$3,$4,$5) AS value', (context) => [
                journalId,
                staffSessionHandleParameter(context),
                mayEdit,
                dismisserName,
                refusedOnly,
            ])) ?? null);
        },
        async onRecord(view, recordId) {
            const known = answered.get(view);
            if (known?.recordId === recordId)
                return known.rows;
            const context = trustedContextForRequestRuntimeView(view);
            // BATCH-249D: asked once per read snapshot (its memo), so a page and a
            // task step read the record's journals once; a write ends the snapshot,
            // so a read after it is fresh.
            const load = async (client) => (await client.query('SELECT * FROM platform.task_journal_on_record($1)', [recordId])).rows;
            const rows = await withTrustedRequestRead(pool, context, (client, held) => held
                ? held.memo(`task-journal-on-record:${recordId}`, () => load(client))
                : load(client));
            return rows.map(journalStatus);
        },
    });
}
/**
 * TASKS-SURVIVE-3 (M4): the Task journal's retention sweep, on the workflow
 * worker login, at most once a minute, in bounded batches. The staff worker
 * calls it beside the confirmation grant sweep; it returns only a count.
 */
export function registerTaskJournalSweep(workerPool) {
    let next = 0;
    return {
        async poll() {
            if (Date.now() < next)
                return null;
            next = Date.now() + 60_000;
            const result = await workerPool.query('SELECT platform.task_journal_sweep(500) AS swept');
            return result.rows[0]?.swept ?? 0;
        },
    };
}
