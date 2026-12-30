import { SHARED_LIST_QUERY_VERSION } from './list-behavior/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION, registeredQueryFromPinnedView, } from './semantic-query-gateway.js';
/** Rows of a budget looked at for one statement: 400 accounts for a year. */
export const MOST_BUDGET_ROWS = 5000;
/**
 * Whether this person may read every row of the budget and the three fields.
 * Asked without reading, so nobody is recorded as refused for looking at an
 * income statement. Somebody who sees only their own records would be shown a
 * part of the budget as if it were all of it, so they see none.
 */
export async function readsWholeBudget({ gateway, view }, budget, company) {
    if ((await gateway.previewEligibility(view, budget.listQueryId, company)) !==
        'eligible' ||
        (await gateway.previewOwnRecordsOnly(view, budget.listQueryId, [company])))
        return false;
    const withheld = await gateway.previewWithheldFields(view, budget.listQueryId, [company]);
    return ![
        budget.accountFieldId,
        budget.monthFieldId,
        budget.amountFieldId,
    ].some((fieldId) => withheld.has(fieldId));
}
/**
 * The live rows from the first day on, newest month first, through the type's
 * own list; `null`: not readable for this person, `many`: too many to read.
 * A row without a month stands after all others, so where one can exist the
 * list is read to its end.
 */
export async function readBudgetRows(read, budget, company, from, pause = () => undefined) {
    const query = registeredQueryFromPinnedView(read.view, budget.listQueryId);
    if (!query?.legalEntityScope ||
        !(await readsWholeBudget(read, budget, company)))
        return null;
    const rows = [];
    const incomplete = [];
    const parts = [
        budget.accountFieldId,
        budget.monthFieldId,
        budget.amountFieldId,
    ];
    let cursor = null;
    let looked = 0;
    do {
        pause();
        const page = await read.gateway.invoke(read.view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: budget.listQueryId,
            arguments: {
                [query.legalEntityScope.operand.parameterId]: company,
                includeArchived: false,
                list: {
                    schemaVersion: SHARED_LIST_QUERY_VERSION,
                    cursor,
                    matchMode: 'substring',
                    pageSize: query.maximumResultCount,
                    search: '',
                    sort: [{ fieldId: budget.monthFieldId, direction: 'descending' }],
                    relationLabels: [],
                },
            },
        });
        if (page.outcome !== 'exact' || !page.listCoverage)
            return null;
        for (const row of page.records) {
            looked += 1;
            // Asked first: a value kept from the reader is not an empty one.
            if (parts.some((part) => row.withheldFieldIds?.includes(part) || !(part in row.values)))
                return null;
            const [account, day, amount] = parts.map((part) => row.values[part]);
            if (typeof day === 'string' && day < from) {
                if (budget.rowsWhole)
                    return { rows, incomplete };
                continue;
            }
            if (typeof account === 'string' &&
                account.trim() !== '' &&
                typeof day === 'string' &&
                typeof amount === 'string')
                rows.push({ recordId: row.recordId, account, day, amount });
            else
                incomplete.push(typeof day === 'string' ? day : null);
        }
        if (looked > MOST_BUDGET_ROWS)
            return 'many';
        const next = page.listCoverage.nextCursor;
        if (page.listCoverage.hasMore && (!page.records.length || next === cursor))
            return 'many';
        cursor = next;
    } while (cursor !== null);
    return { rows, incomplete };
}
