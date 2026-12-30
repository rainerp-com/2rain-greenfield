import { pinnedRecordReadQuery } from './record-read-state.js';
import { registeredQueryFromPinnedView, MalformedLegalEntityScopeArgumentError, SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from './semantic-query-gateway.js';
export const NAMED_TEXT_MAXIMUM_LENGTH = 120;
/** Reads at a time, for one text. */
const AT_ONCE = 4;
const rows = (value) => Array.isArray(value) ? value : [];
const target = (value) => String(value?.targetId ?? value);
/** The types that have a page, and the types that are another name of one. */
function pagesOf(view) {
    const surfaces = rows(view.projections.surface.payload.surfaces).filter((surface) => surface.lifecycle !== 'retired');
    const typeOf = (queryId) => registeredQueryFromPinnedView(view, String(queryId))?.sourceEntityId;
    const pages = new Set();
    const nameOf = new Map();
    for (const surface of surfaces) {
        const type = typeOf(surface.dataSourceQueryId);
        if (!type)
            continue;
        if (surface.surfaceRole === 'record')
            pages.add(type);
        const list = surface.list;
        for (const child of rows(list?.searchChildren)) {
            const other = typeOf(target(child.query));
            if (other && other !== type)
                nameOf.set(other, { parent: type, relation: target(child.relation) });
        }
    }
    return { pages, nameOf };
}
function resolvesOf(view) {
    return rows(view.projections.query.payload.queries).flatMap((query) => {
        const definition = query.queryType === 'resolve'
            ? registeredQueryFromPinnedView(view, String(query.queryId))
            : undefined;
        return definition?.lifecycle === 'active' &&
            definition.resolveMatchKeys?.length
            ? [definition]
            : [];
    });
}
/** What this person is not to know, or what is of no company here. */
const passedOver = (error) => {
    if (error instanceof SemanticQueryPolicyDeniedError ||
        error instanceof MalformedLegalEntityScopeArgumentError)
        return undefined;
    throw error;
};
const fold = (value) => typeof value === 'string' ? value.trim().toLowerCase() : null;
function labelOf(record, resolve) {
    const shown = (authority) => {
        for (const key of resolve?.resolveMatchKeys ?? []) {
            if (key.authority !== authority)
                continue;
            if (record?.withheldFieldIds?.includes(key.fieldId))
                continue;
            const value = record?.displayValues?.[key.fieldId] ?? record?.values[key.fieldId];
            if (typeof value === 'string' && value.trim())
                return value.trim();
        }
        return null;
    };
    const name = shown('advisory');
    const number = shown('identifier');
    return name && number && name !== number
        ? `${name} (${number})`
        : (name ?? number);
}
export async function recordsNamed(ask, text) {
    const { view, company, queries } = ask;
    const said = text.trim();
    if (!said || said.length > NAMED_TEXT_MAXIMUM_LENGTH)
        return { records: [], nameOnly: false };
    const { pages, nameOf } = pagesOf(view);
    const resolves = resolvesOf(view);
    const resolveOf = (entityId) => resolves.find((one) => one.sourceEntityId === entityId);
    const found = new Map();
    const keep = (one) => {
        const key = `${one.entityId} ${one.recordId} ${one.trackingNumber ?? ''}`;
        if (pages.has(one.entityId) && !found.has(key))
            found.set(key, one);
    };
    /** The record through its type's own read; undefined: not for this person. */
    const readOne = async (entityId, recordId) => {
        const read = pinnedRecordReadQuery(view, entityId);
        const scope = read?.legalEntityScope?.operand.parameterId;
        if (!read || (scope && !company))
            return undefined;
        try {
            const { records } = await queries.invoke(view, {
                arguments: {
                    recordId,
                    includeArchived: true,
                    ...(scope ? { [scope]: company } : {}),
                },
                queryId: read.queryId,
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            });
            return records.length === 1 && records[0].recordId === recordId
                ? records[0]
                : undefined;
        }
        catch (error) {
            return passedOver(error);
        }
    };
    const coded = ask.only === 'numbers' ? [] : await ask.codes?.find(view, company, text);
    for (const one of coded ?? []) {
        const read = await readOne(one.entityId, one.recordId);
        keep({
            ...one,
            label: labelOf(read, resolveOf(one.entityId)),
            archived: read?.archived === true,
        });
    }
    if (ask.only === 'codes')
        return { records: [...found.values()], nameOnly: false };
    let nameOnly = false;
    const one = async (query) => {
        const scope = query.legalEntityScope?.operand.parameterId;
        if (scope && !company)
            return [];
        let result;
        try {
            // Asked first without reading: a type the person may not read leaves no
            // refusal behind for every scan.
            if ((await queries.previewEligibility(view, query.queryId, company)) !==
                'eligible')
                return [];
            result = await queries.invoke(view, {
                arguments: {
                    includeArchived: false,
                    limit: query.maximumResultCount,
                    text: said,
                    ...(scope ? { [scope]: company } : {}),
                },
                queryId: query.queryId,
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            });
        }
        catch (error) {
            return passedOver(error) ?? [];
        }
        const numbers = query
            .resolveMatchKeys.filter((key) => key.authority === 'identifier')
            .map((key) => key.fieldId);
        // `exact` also when a merged duplicate had the number: the kept record.
        const exact = result.outcome === 'exact' && result.records.length === 1;
        const matched = result.records.filter((record) => exact ||
            numbers.some((field) => fold(record.values[field]) === fold(said)));
        if (matched.length < result.records.length)
            nameOnly = true;
        return matched;
    };
    const asked = resolves.filter((query) => (pages.has(query.sourceEntityId) || nameOf.has(query.sourceEntityId)) &&
        (ask.shared !== false || query.legalEntityScope !== undefined));
    const atOnce = ask.inOrder ? 1 : AT_ONCE;
    for (let at = 0; at < asked.length; at += atOnce) {
        const batch = asked.slice(at, at + atOnce);
        const answers = await Promise.all(batch.map(one));
        for (const [index, records] of answers.entries()) {
            const query = batch[index];
            const named = nameOf.get(query.sourceEntityId);
            for (const record of records) {
                if (!named) {
                    keep({
                        entityId: query.sourceEntityId,
                        recordId: record.recordId,
                        trackingNumber: null,
                        label: labelOf(record, query),
                        archived: record.archived,
                    });
                    continue;
                }
                // Another name of a record: the record itself is meant.
                const recordId = record.values[named.relation];
                const read = typeof recordId === 'string'
                    ? await readOne(named.parent, recordId)
                    : undefined;
                if (read && !read.archived)
                    keep({
                        entityId: named.parent,
                        recordId: read.recordId,
                        trackingNumber: null,
                        label: labelOf(read, resolveOf(named.parent)),
                        archived: false,
                    });
            }
        }
    }
    return { records: [...found.values()], nameOnly };
}
