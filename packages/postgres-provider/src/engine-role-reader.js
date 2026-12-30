import { SavedDateTimeSchema } from '../../canonical-model/src/date-time-field.js';
import { MAXIMUM_RELATION_TARGETS, registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
export class EngineRoleSourceError extends Error {
    code = 'ENGINE_ROLE_SOURCE_INCOMPLETE';
    constructor(message) {
        super(message);
        this.name = 'EngineRoleSourceError';
    }
}
async function readOne(gateway, view, queryId, recordId, company, relationTargets) {
    const query = registeredSemanticQueryFromPinnedView(view, queryId);
    if (query?.queryType !== 'get' ||
        query.readModel ||
        query.legalEntityScope?.cardinality !== 'exactlyOne' ||
        relationTargets.length > MAXIMUM_RELATION_TARGETS)
        throw new EngineRoleSourceError('An engine role is read through a company-scoped exact get');
    const read = await gateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
            recordId,
            [query.legalEntityScope.operand.parameterId]: company,
            ...(relationTargets.length > 0 && {
                relationTargets: [...relationTargets],
            }),
        },
    });
    const row = read.records[0];
    if (read.outcome !== 'exact' ||
        read.records.length !== 1 ||
        row?.recordId !== recordId ||
        row.entityId !== query.sourceEntityId ||
        row.archived)
        throw new EngineRoleSourceError('An engine role source is incomplete');
    return row;
}
export function engineRoleValue(row, source) {
    if (source.read === 'linkTarget')
        return { value: row.relationLabels?.[source.sourceId]?.recordId ?? null };
    // A field the read did not return (or withheld) is refused, never read as
    // null: to an arrears plan a null end means "no end".
    if (!Object.hasOwn(row.values, source.sourceId))
        throw new EngineRoleSourceError('An engine role field is not in its read');
    const stored = row.values[source.sourceId] ?? null;
    if (source.read === 'value' || stored === null)
        return { value: stored };
    // A logical dateTime reads as its stored UTC instant, never its civil
    // wall time; the engine decides what its captured zone must be.
    const saved = SavedDateTimeSchema.safeParse(stored);
    if (!saved.success)
        throw new EngineRoleSourceError('A logical dateTime role is malformed');
    return { value: saved.data.instant, zone: saved.data.zone };
}
export async function readEngineRoles(gateway, view, subject, roles) {
    const entries = Object.entries(roles).filter((entry) => Boolean(entry[1]));
    const parents = new Map(entries
        .filter(([, s]) => s.parent)
        .map(([, s]) => [
        `${s.parent.relationId} ${s.parent.queryId}`,
        s.parent,
    ]));
    if (parents.size > 1)
        throw new EngineRoleSourceError('An engine reads one parent');
    const parent = [...parents.values()][0];
    const links = (onParent) => [
        ...new Set(entries
            .filter(([, s]) => s.read === 'linkTarget' && Boolean(s.parent) === onParent)
            .map(([, s]) => s.sourceId)),
    ].sort();
    const record = await readOne(gateway, view, subject.queryId, subject.recordId, subject.company, [...links(false), ...(parent ? [parent.relationId] : [])]);
    let parentRow;
    if (parent) {
        const parentId = record.relationLabels?.[parent.relationId]?.recordId;
        if (typeof parentId !== 'string')
            throw new EngineRoleSourceError('An engine role names no parent');
        parentRow = await readOne(gateway, view, parent.queryId, parentId, subject.company, links(true));
    }
    const values = Object.fromEntries(entries.map(([role, source]) => [
        role,
        engineRoleValue(source.parent ? parentRow : record, source),
    ]));
    return {
        record,
        ...(parent &&
            parentRow && { parent: { queryId: parent.queryId, record: parentRow } }),
        values,
    };
}
