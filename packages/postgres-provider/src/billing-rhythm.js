import { readRhythm, rhythmWords, } from '../../canonical-model/src/billing-rhythm.js';
import { withRhythm, } from '../../canonical-model/src/billing.js';
import { BillingReviewRefusal } from '../../canonical-model/src/billing-evidence.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { pageBatchedRead, rowRead } from './charge-page.js';
import { withTrustedRequestRead } from './request-context.js';
import { mayRead } from './supplied-line-words.js';
const keyOf = (record, customer) => `${record} ${customer}`;
/** The first of the records asked that says something; null: the company. */
export function firstToSay(rhythm, says) {
    const asked = [...rhythm.records, rhythm.customer];
    if (says.length !== asked.length)
        throw new Error('A rhythm was not read of everybody asked');
    for (const [at, by] of asked.entries()) {
        const read = readRhythm(says[at]);
        if (read.status === 'refused')
            throw new BillingReviewRefusal('billing.rhythmUnclear', 'A record says two things about how often it is billed, or none that holds', `The ${by.name} ${read.why}.`);
        if (read.status === 'said')
            return { answer: read.answer, by };
    }
    return null;
}
/** The plan as this record is billed under it. A plan nobody but the company
 * answers for is the very same object, and nothing is read. */
export async function planByRhythm(pool, view, plan, 
/** The canonical text of its pricing plan, as the terms are asked by. */
pricing, of) {
    const rhythm = plan.bindings?.rhythm;
    if (!rhythm)
        return { plan, said: null };
    const key = keyOf(of.recordId, of.customerId);
    const read = (keys) => withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => {
        const pairs = keys.map((one) => one.split(' '));
        const { rows } = await client.query('SELECT record::text, customer::text, says FROM platform.billing_rhythm_said($1,$2,$3,$4,$5)', [
            view.release.releaseId,
            of.company,
            pricing,
            pairs.map(([record]) => record),
            pairs.map(([, customer]) => customer),
        ]);
        return new Map(rows.map((row) => [keyOf(row.record, row.customer), row.says]));
    });
    const scope = `billing-rhythm:${view.requestId}:${view.release.releaseId}:${of.company}:${pricing}`;
    const says = await rowRead(`${scope}:${key}`, () => pageBatchedRead(scope, key, read, async () => (await read([key])).get(key)));
    const said = firstToSay(rhythm, says);
    return { plan: said ? withRhythm(plan, said.answer) : plan, said };
}
/** Whether a person may read where an answer stands. */
export const mayReadRhythm = async (view, queries, company, by) => 'previewEligibility' in queries &&
    mayRead(view, queries, company, 
    // Asked by its record type alone.
    { entityId: by.entityId }, [by.daysFieldId, by.dayFieldId, by.doneFieldId]);
/** "Billed every 28 days, as the Customer says." Without the right to read who
 * said it, only how often. */
export const rhythmSaidWords = ({ answer, by }, mayRead) => `Billed ${rhythmWords(answer)}${mayRead ? `, as the ${by.name} says` : ''}.`;
