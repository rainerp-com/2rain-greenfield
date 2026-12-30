import { registeredQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { calledByNumber } from '../../canonical-model/src/called-by-number.js';
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
/**
 * UI-GAPS-1: what a review shows for a linked record, for any record type.
 * The name is the type's declared title (its resolve query's advisory key)
 * with its code (the identifier key) when it has one, read as the person
 * through the type's own registered get under current policy. A record the
 * person may not read, or whose title and code they may not see, is "a
 * record you cannot open" -- never its id and never a name. Display only:
 * nothing here is bound by a digest or a grant. A readable record with no
 * title or code is "a record with no title".
 */
export const UNOPENABLE_RECORD = 'a record you cannot open';
/** A readable record whose type declares, or whose row holds, no title. */
export const UNTITLED_RECORD = 'a record with no title';
const isRow = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
function pinnedQueries(view) {
    const payload = view.projections.query.payload;
    return (isRow(payload) && Array.isArray(payload.queries) ? payload.queries : []).filter(isRow);
}
/** The type's declared title and code, from its one active resolve query. */
export function recordLabelFields(view, entityId) {
    const resolves = pinnedQueries(view).filter((q) => q.sourceEntityId === entityId &&
        q.queryType === 'resolve' &&
        q.lifecycle === 'active');
    const keys = resolves.length === 1 && Array.isArray(resolves[0].resolveMatchKeys)
        ? resolves[0].resolveMatchKeys.filter(isRow)
        : [];
    const first = (authority) => keys
        .filter((k) => k.authority === authority && typeof k.fieldId === 'string')
        .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))[0]?.fieldId;
    const name = calledByNumber(view.projections.query.payload, entityId)?.nameFieldId;
    return {
        title: first('advisory'),
        code: first('identifier'),
        ...(name && { name }),
    };
}
const shown = (row, field) => {
    if (!field || row.withheldFieldIds?.includes(field))
        return undefined;
    const value = row.displayValues?.[field] ?? row.values[field];
    return typeof value === 'string' && value.trim() !== ''
        ? value.trim()
        : undefined;
};
/** "Title (CODE)", "Title", "CODE", untitled, or a record you cannot open. */
export function recordLabel(row, fields) {
    if (!row)
        return UNOPENABLE_RECORD;
    const title = shown(row, fields.title) ?? shown(row, fields.name), code = shown(row, fields.code);
    if (title && code && title !== code)
        return `${title} (${code})`;
    if (title ?? code)
        return (title ?? code);
    const withheld = [fields.title, fields.code].some((f) => f !== undefined && row.withheldFieldIds?.includes(f));
    return withheld ? UNOPENABLE_RECORD : UNTITLED_RECORD;
}
/**
 * "CODE · Title": what a person checks a record by before a yes. Only what they
 * may see; `null` where that is neither. A type without a declared title and
 * code is read by the ends of its field names.
 */
export function recordNumberAndName(row, fields) {
    const ending = (...ends) => ends.flatMap((end) => {
        const id = Object.keys(row.values).find((key) => key.endsWith(end));
        return shown(row, id) ?? [];
    })[0];
    const parts = [
        shown(row, fields.code) ?? ending('_number', '_code', '_sku'),
        shown(row, fields.title) ?? ending('_name'),
        shown(row, fields.name),
    ].filter((part) => part !== undefined);
    return [...new Set(parts)].join(' · ') || null;
}
/**
 * The plain active get that states the type's title or code: the type's own
 * read (READ-RIGHT-1; a booked type's bookings query shows the title too),
 * else the only one there is.
 */
function labelQuery(view, entityId, fields) {
    const candidates = pinnedQueries(view).filter((q) => q.sourceEntityId === entityId &&
        q.queryType === 'get' &&
        q.lifecycle === 'active' &&
        q.readModel === undefined &&
        Array.isArray(q.selections) &&
        q.selections.some((s) => isRow(s) && (s.fieldId === fields.title || s.fieldId === fields.code)));
    const own = recordReadQuery({
        operations: view.projections.operation.payload.operations,
        queries: candidates,
    }, entityId);
    const only = own ?? (candidates.length === 1 ? candidates[0] : undefined);
    try {
        return only && typeof only.queryId === 'string'
            ? registeredQueryFromPinnedView(view, only.queryId)
            : undefined;
    }
    catch {
        return undefined;
    }
}
/** The query that reads one record of the type, with its title or code. */
export const typeReadQuery = (view, entityId) => labelQuery(view, entityId, recordLabelFields(view, entityId));
/**
 * SHOP-RESULT-1B: whether this person may read every record of a type in the
 * company, and not only names or their own. Asked without reading any.
 */
export async function mayReadWholeList(gateway, view, read, company) {
    return (read !== undefined &&
        (await gateway.previewEligibility(view, read.queryId, read.legalEntityScope ? company : null)) === 'eligible' &&
        !(await gateway.previewOwnRecordsOnly(view, read.queryId, [company])));
}
/**
 * MERGE-RECORDS-1: the title and code this person may read, asked through one
 * record. A field withheld from the person is left out, so nothing they are
 * shown rests on it. Nothing is readable when the record is not.
 */
export async function readableLabelFields(gateway, view, entityId, id, company) {
    const fields = recordLabelFields(view, entityId);
    const query = labelQuery(view, entityId, fields);
    // A read that is refused shows nothing.
    const row = query &&
        (await readLabelRow(gateway, view, query, id, company).catch(() => undefined));
    return readableOf(row, fields);
}
/** The fields of `fields` that one read of a record really showed. */
export function readableOf(row, fields) {
    const may = (field) => field &&
        row &&
        field in row.values &&
        !row.withheldFieldIds?.includes(field)
        ? field
        : undefined;
    const name = may(fields.name);
    return {
        title: may(fields.title),
        code: may(fields.code),
        ...(name && { name }),
    };
}
async function readLabelRow(gateway, view, query, id, company, includeArchived = false, 
/** SHARED-NAMES-1: a person who may read names only gets just those. */
acceptNamesOnly = false) {
    const scope = query.legalEntityScope;
    const result = await gateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
            recordId: id,
            ...(includeArchived ? { includeArchived: true } : {}),
            ...(scope
                ? {
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne' ? company : [company],
                }
                : {}),
        },
    }, ...(acceptNamesOnly ? [{ acceptNamesOnly }] : []));
    return result.outcome === 'exact'
        ? result.records.find((r) => r.recordId === id)
        : undefined;
}
/** One record's label through the type's get, read as the person. */
export async function readRecordLabel(gateway, view, query, fields, id, company, includeArchived = false) {
    try {
        // SHARED-NAMES-1: only the title and the code are read from the answer,
        // and `recordLabel` leaves out one that is not there.
        return recordLabel(await readLabelRow(gateway, view, query, id, company, includeArchived, true), fields);
    }
    catch {
        return UNOPENABLE_RECORD;
    }
}
/**
 * Each id's label, read as the person. Any refusal, absence or failure of
 * the read is "a record you cannot open": a label never decides whether the
 * review itself proceeds.
 */
export async function readRecordLabels(gateway, view, entityId, ids, company, includeArchived = false, 
/** The document's own number, for a type that has no code of its own. */
numberFieldId) {
    const declared = recordLabelFields(view, entityId);
    const fields = { ...declared, code: declared.code ?? numberFieldId };
    const labels = new Map();
    const query = fields.title || fields.code
        ? labelQuery(view, entityId, fields)
        : undefined;
    for (const id of new Set(ids))
        labels.set(id, query
            ? await readRecordLabel(gateway, view, query, fields, id, company, includeArchived)
            : UNTITLED_RECORD);
    return labels;
}
