import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows, target } from './record-fact.js';
/** RUNNING-CHARGE-2 and EVERY-LINKED-1 as others may list them: what a record
 * has been charged so far, and what the bills of its lines charge of each. */
export const CHARGE_SOURCE = 'northstar.billing:source.charge_so_far';
export const OVER_BILLED_SOURCE = 'northstar.billing:source.over_billed';
export const SHARES_SOURCE = 'northstar.billing:source.billed_shares';
export const CHARGE_COLUMNS = toldColumns('northstar.billing', [
    ['billed', 'Already on an invoice, drafts included', 'money'],
    ['unbilled', 'Not yet billed', 'money'],
    ['total', 'Charge so far', 'money'],
    ['currency', 'Currency'],
]);
export const CREDIT_WAY = 'northstar.billing:way.credit';
export const OVER_BILLED_COLUMNS = toldColumns('northstar.billing', [
    ['said', 'In words'],
]);
export const SHARES_COLUMNS = toldColumns('northstar.billing', [
    ['line', 'Line'],
    ['said', 'In words'],
]);
registerEngineSourceProvider({
    provider: 'northstar.billing',
    sources: (revision) => {
        const quotes = new Set(rows(revision, 'billingPlans').map((plan) => String(plan.bindings?.quoteQueryId)));
        const priced = new Set(rows(revision, 'queries').flatMap((query) => quotes.has(String(query.queryId)) ? [target(query.sourceEntity)] : []));
        // A line that is priced is billed, and told, with its record.
        for (const relation of rows(revision, 'relations'))
            if (active(relation) &&
                relation.ownership === 'parentScopedChild' &&
                priced.has(target(relation.sourceEntity)))
                priced.add(target(relation.targetEntity));
        const shared = rows(revision, 'documentGenerations').flatMap((button) => {
            const lines = button.target?.lines;
            return lines?.kind === 'relation' && lines.share
                ? [String(button.sourceEntityId)]
                : [];
        });
        return [
            ...sourceOfOneRecord(revision, {
                sourceId: CHARGE_SOURCE,
                label: 'Charge so far',
                row: 'What this record has been charged up to now, before tax.',
                columns: CHARGE_COLUMNS,
                ways: [{ wayId: CREDIT_WAY, label: 'Open the drafted credit' }],
                typeIds: [...priced],
            }),
            ...sourceOfOneRecord(revision, {
                sourceId: OVER_BILLED_SOURCE,
                label: 'Billed too much so far',
                row: 'That more is billed than the time costs, for who may not see the amounts.',
                columns: OVER_BILLED_COLUMNS,
                typeIds: [...priced],
            }),
            ...sourceOfOneRecord(revision, {
                sourceId: SHARES_SOURCE,
                label: 'Billed so far',
                row: 'One line that is billed in shares, with what its bills charge.',
                columns: SHARES_COLUMNS,
                typeIds: shared,
            }),
        ];
    },
});
