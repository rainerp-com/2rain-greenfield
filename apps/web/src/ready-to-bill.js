import { createHash } from 'node:crypto';
import { RUNNING_CHARGE_PAGE_LIMIT, } from '../../../packages/canonical-model/src/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { declaredListArguments, moneyText, readDeclaredListState, } from './list-declaration.js';
import { withheldListNames } from './withheld-names.js';
/**
 * BILL-AT-CAP-1, "Ready to bill": beside the list of any record type a price
 * rule bills, the records on which something is due now, why and since when,
 * and one press that makes the invoices of the rows picked. The amounts are
 * the charge so far's own and each invoice is the record's own Generate; this
 * page only picks. It is no design of its own: it exists wherever a price
 * rule drafts charges, for whoever may see the prices and the invoices.
 */
export const READY_TO_BILL = 'ready';
export const PICK = 'bill_';
/** The records a page before this one had no time left for. */
export const REST = 'rest';
const MOST = RUNNING_CHARGE_PAGE_LIMIT;
/** The rows this page did not get to: the next look begins with them. */
export const leftOver = (page) => page.rows.flatMap(({ recordId, charge }) => charge.status === 'refused' && charge.kind === 'later' ? [recordId] : []);
/** One page of the record list with what is due on each record. */
export async function readReadyPage(view, input, queryGateway, gateway) {
    // The records and their names only: no saved view, no figures, no filter,
    // so that no record is left out unsaid.
    const list = {
        kind: input.list.kind,
        schemaVersion: input.list.schemaVersion,
        pageSize: Math.min(MOST, input.list.pageSize),
        columns: input.list.columns,
        defaultSort: input.list.defaultSort,
        views: [],
        filters: [],
    };
    const state = readDeclaredListState(list, input.url);
    const withoutLabels = await withheldListNames(view, queryGateway, list, [
        input.company,
    ]);
    const readAt = (page) => queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: input.queryId,
        arguments: declaredListArguments(list, { ...state, page, sort: [], includeArchived: false }, {
            mode: 'page',
            now: input.now,
            pageOffset: (page - 1) * list.pageSize,
            queryId: input.queryId,
            scopeArguments: input.scopeArguments,
            viewId: null,
            withoutLabels,
        }),
    });
    let { page } = state;
    let result = await readAt(page);
    const total = result.listCoverage?.totalCount ?? result.records.length;
    if (!result.records.length && total && page > 1) {
        page = Math.ceil(total / list.pageSize);
        result = await readAt(page);
    }
    const asked = new Set(input.url.searchParams.get(REST)?.split(','));
    const rest = result.records.filter((r) => asked.has(r.recordId));
    const records = rest.length ? rest : result.records;
    const read = await gateway.read(view, {
        quoteQueryId: input.quoteQueryId,
        records: records.map(({ recordId, revision }) => ({ recordId, revision })),
        company: input.company,
        due: true,
    });
    const title = list.columns.find((column) => column.role === 'title');
    if (read.status !== 'read')
        return {
            overBilled: records
                .filter(({ recordId }) => read.overBilled?.includes(recordId))
                .map((record) => ({
                recordId: record.recordId,
                name: readyName(record, title?.field),
            })),
        };
    return {
        page,
        from: (page - 1) * list.pageSize,
        total,
        rest: rest.length > 0,
        rows: records.flatMap((record) => {
            const charge = read.cells[record.recordId];
            return charge
                ? [
                    {
                        recordId: record.recordId,
                        revision: record.revision,
                        name: readyName(record, title?.field),
                        customer: customerOf(record, charge),
                        charge,
                    },
                ]
                : [];
        }),
    };
}
export const readyName = (record, field) => {
    const value = field === undefined ? undefined : record.values[field];
    return typeof value === 'string' && value ? value : 'Record without a name';
};
/** The billed customer by the name the list itself shows for it. */
function customerOf(record, charge) {
    const id = charge.status === 'charge' ? charge.due?.customerId : undefined;
    const link = Object.values(record.relationLabels ?? {}).find((label) => label.recordId === id);
    return link?.label ?? 'See the record';
}
export const isDue = (charge) => charge.status === 'charge' && !/^0+\.0+$/u.test(charge.unbilled);
/** What one record's press may do with the amount the person saw: bill it, or
 * the sentence to show instead. Generate asks all of it again, under a lock. */
export function pressRefusal(charge, shown, again) {
    if (!charge)
        return 'It cannot be read in this company now. Open the list again.';
    if (charge.status === 'refused')
        return charge.reason;
    if (charge.due?.touched)
        return charge.due.touched;
    if (!isDue(charge))
        return 'Nothing is due on it any more: it was billed already.';
    if (charge.due?.hold && !again)
        return charge.due.hold;
    if (charge.unbilled !== shown)
        return `The amount is ${charge.currency} ${moneyText(charge.unbilled)} now. Look at it again.`;
    return null;
}
/** The same press of the same page for the same record is one request. */
export function pressKey(page, recordId) {
    const hex = createHash('sha256')
        .update(`ready-to-bill ${page} ${recordId}`)
        .digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
