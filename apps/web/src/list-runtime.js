import { requireSharedListResult } from '../../../packages/runtime/src/list-behavior/index.js';
export function sharedListView(result) {
    const shared = requireSharedListResult(result);
    const fieldIds = orderedKeys(shared.records.flatMap((record) => Object.keys(record.displayValues ?? {})));
    const relationIds = orderedKeys(shared.records.flatMap((record) => Object.keys(record.relationLabels ?? {})));
    const columns = Object.freeze([
        ...fieldIds.map((columnId) => Object.freeze({ columnId, kind: 'field' })),
        ...relationIds.map((columnId) => Object.freeze({ columnId, kind: 'relation' })),
    ]);
    const rows = Object.freeze(shared.records.map((record) => Object.freeze({
        archived: record.archived,
        cells: Object.freeze(Object.fromEntries([
            ...fieldIds.map((fieldId) => [
                fieldId,
                record.displayValues?.[fieldId] ?? null,
            ]),
            ...relationIds.map((relationId) => [
                relationId,
                record.relationLabels?.[relationId]?.label ?? null,
            ]),
        ])),
        record,
    })));
    return Object.freeze({
        columns,
        records: shared.records,
        result,
        rows,
        listCoverage: shared.listCoverage,
    });
}
function orderedKeys(values) {
    return Object.freeze([...new Set(values)].sort());
}
