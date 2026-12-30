import { workerScopes, withWorkflowTransaction, } from './workflow-consumer.js';
/** At most this many obligations settle per environment in one pass. */
const REVERSALS_PER_PASS = 100;
/**
 * REVERSE-1: settle due reversals, one obligation per transaction (the
 * ledger's one-entry-per-transaction rule). The definer takes no business
 * input; it picks the next due obligation itself, posts the original's exact
 * mirror on the obligation's date, or holds it with the ledger's refusal.
 */
export async function postDueReversals(pool, scope, limit = REVERSALS_PER_PASS) {
    const outcomes = [];
    while (outcomes.length < limit) {
        const outcome = await withWorkflowTransaction(pool, scope, async (client) => (await client.query('SELECT platform.ledger_post_next_reversal() AS outcome')).rows[0]?.outcome ?? null);
        if (!outcome)
            break;
        outcomes.push(outcome);
        if (!outcome.originalEntryId)
            break;
    }
    return outcomes;
}
/** One line per obligation a pass held; the row keeps the reason for the read. */
export function heldReversalLine(outcome) {
    return `LEDGER_REVERSAL_HELD company=${outcome.companyId} original=${outcome.originalEntryId} reason=${JSON.stringify(outcome.reason ?? '')}\n`;
}
/** One line per transient fault; the obligation stays due and is retried. */
export function deferredReversalLine(outcome) {
    return `LEDGER_REVERSAL_DEFERRED company=${outcome.companyId} original=${outcome.originalEntryId ?? '-'} reason=${JSON.stringify(outcome.reason ?? '')}\n`;
}
export function registerScheduledReversalWork(pool, report = (line) => process.stderr.write(line), 
// SIGNIN-CARE-1: a host whose pages show journals says that it runs the job,
// before it posts, so no page there tells people to reverse by hand.
ruling) {
    return {
        async poll() {
            const failures = [];
            for (const scope of await workerScopes(pool)) {
                try {
                    if (ruling)
                        await withWorkflowTransaction(pool, scope, (client) => client.query('SELECT platform.staff_housekeeping_ran($1,$2,$3)', [
                            'reversals',
                            ruling.date,
                            ruling.answer,
                        ]));
                    for (const outcome of await postDueReversals(pool, scope))
                        if (outcome.state === 'held')
                            report(heldReversalLine(outcome));
                        else if (outcome.state === 'deferred')
                            report(deferredReversalLine(outcome));
                }
                catch (error) {
                    failures.push(error);
                }
            }
            if (failures.length)
                throw new AggregateError(failures, 'Scheduled reversal poll failed');
        },
    };
}
